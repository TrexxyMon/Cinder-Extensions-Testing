// Independent Cinder client. The Last Shelf serves metadata. Only Cinder handles debrid.
const catalog = "https://catalog.thelastshelf.org/api/";
const digest = /^[a-f0-9]{32}$/;
const infoHash = /^[a-f0-9]{40}$/;
const supported = /^(epub|pdf|cbz|cbr)$/;
const noMatch = "The Last Shelf could not identify one standalone file for this edition. Try another edition.";

function checkHost() {
  if (!cinder.features || cinder.features.debridFileSelector !== true) {
    throw new Error("Update Cinder to 1.2.5 or later with individual torrent file selection.");
  }
}

function checkCancelled(signal) {
  if (signal && signal.aborted) throw Object.assign(new Error("Cancelled"), { name: "AbortError" });
}

async function request(path, signal, body) {
  checkCancelled(signal);
  const headers = { Accept: "application/json", "User-Agent": "Cinder-TheLastShelf/0.1 (native catalog client)" };
  const options = { headers, signal, timeout: 12000 };
  if (body) {
    headers["Content-Type"] = "application/json";
    options.method = "POST";
    options.body = JSON.stringify(body);
  }
  const res = await cinder.fetch(catalog + path, options);
  checkCancelled(signal);
  if (res.status === 429) throw new Error("The Last Shelf request limit was reached. Try again later.");
  if (res.status === 403) throw new Error(path.startsWith("search?")
    ? "The Last Shelf requires verification. Search on its website and paste the book link here."
    : "The Last Shelf declined this request. Try again later.");
  if (res.status === 404) throw new Error("This catalog entry is unavailable. Search again.");
  if (res.status !== 200) throw new Error("The Last Shelf is unavailable. Try again later.");
  let data;
  try { data = typeof res.data === "string" ? JSON.parse(res.data) : res.data; } catch (_) {}
  if (!data || typeof data !== "object" || data.error) throw new Error("Invalid response from The Last Shelf.");
  return data;
}

function text(value, limit) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, limit) : "";
}

function edition(row) {
  if (!row || row.en_torrent !== true || row.solo_contenedor !== false ||
      typeof row.md5 !== "string" || !digest.test(row.md5) || /^0+$/.test(row.md5) ||
      !Number.isSafeInteger(row.tamano) || row.tamano <= 0) return null;
  const format = text(row.extension, 12).toLowerCase();
  const title = text(row.titulo, 400);
  if (!title || !supported.test(format)) return null;
  const isbn = text(row.isbn || row.isbn13, 200).split(/[,|;\s]+/)[0];
  const seeders = Number.isSafeInteger(row.seeders) && row.seeders >= 0 ? row.seeders : undefined;
  return {
    id: row.md5, title, author: text(row.autor, 300), format, contentType: "ebook",
    size: (row.tamano / 1048576).toFixed(2) + " MB", extra: { bytes: row.tamano },
    language: text(row.idiomas, 40).split(/[,|;\s]+/)[0] || undefined,
    isbn: /^(?:\d{13}|\d{9}[\dX])$/.test(isbn) ? isbn : undefined,
    description: text(row.descripcion, 2000) || undefined,
    seeders, availability: seeders, availabilityLabel: seeders === undefined ? undefined : "seeders",
    source: "The Last Shelf", url: "https://thelastshelf.org/search/#b=" + row.md5
  };
}

async function search(query, page, selection, context) {
  checkHost();
  const q = text(query, 1000);
  if (!q) return [];
  const signal = context && context.signal;
  const index = Number.isInteger(page) && page > 0 ? page : 0;
  // Accept a copied book link without ever fetching a user-supplied URL.
  const link = /^https:\/\/thelastshelf\.org\/search\/#(?:[^#]*&)?b=([a-f0-9]{32})(?:&|$)/i.exec(q);
  if (link || digest.test(q.toLowerCase())) {
    if (index) return [];
    const id = (link ? link[1] : q).toLowerCase();
    const book = edition(await request("book/" + id, signal));
    return book && book.id === id ? [book] : [];
  }
  if (/^https?:\/\//i.test(q)) return [];
  const code = q.replace(/[\s-]/g, "");
  const term = /^(?:\d{13}|\d{9}[\dXx])$/.test(code) ? "isbn=" + code : "q=" + encodeURIComponent(q.slice(0, 200));
  // Same limited search tier the site provides for clients without its browser widget.
  const data = await request("search?" + term + "&formato=epub,pdf,cbz,cbr&pagina=" + (index + 1) + "&nocheck=1", signal);
  if (!Array.isArray(data.resultados)) throw new Error("Invalid search results from The Last Shelf.");
  if (data.pagina != null && Number(data.pagina) !== index + 1) return [];
  const seen = new Set();
  const books = [];
  for (const row of data.resultados.slice(0, 100)) {
    const item = edition(row);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    books.push(item);
  }
  return books;
}

async function singleFilePlan(id, signal) {
  const task = await request("plan", signal, {
    reglas: { incluir: [], excluir: [], siempre: [{ md5: [id] }] },
    contenedores: false, piezas: false
  });
  if (typeof task.trabajo !== "string" || !/^[\w-]{1,80}$/.test(task.trabajo)) throw new Error(noMatch);
  const until = Date.now() + 40000;
  for (let i = 0; i < 12 && Date.now() < until; i++) {
    checkCancelled(signal);
    await new Promise(done => setTimeout(done, i ? 2000 : 1000));
    const job = await request("job/" + task.trabajo, signal);
    if (job.estado === "error") throw new Error(noMatch);
    if (job.estado !== "listo") continue;
    const plan = job.resultado;
    if (!plan || (plan.resumen && plan.resumen.part) || !Array.isArray(plan.torrents) ||
        plan.torrents.length !== 1 || !plan.torrents[0]) throw new Error(noMatch);
    return plan.torrents[0];
  }
  throw new Error("The Last Shelf is still locating this file. Try again later.");
}

function selectionPath(file, id) {
  // Catalog keys may include both the edition digest and its opaque on-disk identifier.
  // Cinder checks this exact relative path and byte count before transfer, then verifies MD5.
  const keys = file.claves;
  if (!Array.isArray(keys) || !keys.includes(id) || keys.length > 2) throw new Error(noMatch);
  const aliases = keys.filter(key => key !== id);
  if (aliases.length && (typeof aliases[0] !== "string" ||
      !/^aacid__[A-Za-z0-9_]{1,100}__\d{8}T\d{6}Z__[A-Za-z0-9_]{1,160}$/.test(aliases[0]))) throw new Error(noMatch);
  const names = file.nombres;
  if (names != null && (!Array.isArray(names) || names.length > 1)) throw new Error(noMatch);
  if (names && names.length) {
    if (aliases.length || typeof names[0] !== "string" || !/^\d{1,24}$/.test(names[0])) throw new Error(noMatch);
    return names[0];
  }
  return aliases[0] || id;
}

async function resolve(item, context) {
  checkHost();
  const signal = context && context.signal;
  if (!item || typeof item.id !== "string" || !digest.test(item.id) || /^0+$/.test(item.id) || !item.extra ||
      !Number.isSafeInteger(item.extra.bytes) || item.extra.bytes <= 0) throw new Error("Search for this edition again.");
  const raw = await request("book/" + item.id, signal);
  const book = edition(raw);
  if (!book || book.id !== item.id || book.format !== item.format || raw.tamano !== item.extra.bytes ||
      !Array.isArray(raw.torrents)) throw new Error("The selected edition has changed. Search again.");
  const active = raw.torrents.filter(t => t && t.contenedor === false && t.obsoleto === false &&
    typeof t.btih === "string" && infoHash.test(t.btih) && !/^0+$/.test(t.btih));
  if (!active.length) throw new Error(noMatch);
  const file = await singleFilePlan(book.id, signal);
  if (file.archivos !== 1 || file.contenedor !== false || file.piezas !== false ||
      file.bytes !== raw.tamano || !active.some(t => t.btih === file.btih)) throw new Error(noMatch);
  const magnet = "magnet:?xt=urn:btih:" + file.btih;
  if (typeof file.magnet !== "string" || file.magnet.length > 8192 ||
      file.magnet.split("&")[0] !== magnet || /&xt=/i.test(file.magnet)) throw new Error(noMatch);
  const filePath = selectionPath(file, book.id);
  // Keep remote collection size distinct from bytes sent to the device.
  // If the two records disagree, let Cinder look up the torrent size itself.
  const selector = { filePath, expectedSize: file.bytes, expectedMd5: book.id };
  const matches = active.filter(t => t.btih === file.btih);
  if (Number.isSafeInteger(file.bytes_torrent) && file.bytes_torrent >= file.bytes &&
      matches.every(t => t.tamano === file.bytes_torrent)) {
    selector.torrentSize = file.bytes_torrent;
  }
  const name = book.title.replace(/[\x00-\x1f\\/:*?"<>|]/g, " ").slice(0, 64).trim() || "Book";
  return {
    debridLink: magnet, fileSize: file.bytes,
    fileName: name + "-" + book.id.slice(0, 10) + "." + book.format,
    debridFileSelector: selector
  };
}

__cinderExport = {
  id: "thelastshelf", name: "The Last Shelf", version: "0.1.1-cinder",
  description: "Requires Cinder 1.2.5 or later. Search The Last Shelf and download individual books through debrid.",
  icon: "library-outline", language: "Multilingual", contentType: "books", contentTypes: ["ebook"],
  debridSupport: "required", excludeFromDefaultMetadataProviders: true,
  capabilities: { search: true, searchDownloads: true, resolve: true, resolveOnDownload: true,
    discover: false, download: false, manga: false },
  testConnection: async function(context) {
    checkHost();
    const info = await request("info", context && context.signal);
    return info.nombre === "The Last Shelf" && info.registros > 0;
  },
  search, resolve
};
