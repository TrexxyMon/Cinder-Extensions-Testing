const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const script = fs.readFileSync(path.join(__dirname, "..", "thelastshelf.js"), "utf8");
const md5 = "1".repeat(32), hash = "2".repeat(40);
const alias = "aacid__test_files__20260103T000000Z__opaque_file";
const magnet = "magnet:?xt=urn:btih:" + hash;
const row = { md5, titulo: "Example: A/B", autor: "An Author", idiomas: "en,es", extension: "epub",
  tamano: 4000, en_torrent: true, solo_contenedor: false, seeders: 4, isbn: "9780000000000" };
const detail = { ...row, torrents: [{ btih: hash, obsoleto: false, contenedor: false }] };
const file = { btih: hash, archivos: 1, bytes: 4000, claves: [md5, alias], contenedor: false,
  piezas: false, magnet: magnet + "&tr=https://untrusted.invalid/announce" };

function harness(overrides = {}) {
  const calls = [];
  const client = {
    features: { debridFileSelector: true },
    async fetch(url, opts) {
      const u = new URL(url);
      assert.equal(u.origin, "https://catalog.thelastshelf.org");
      assert.equal(opts.headers.Authorization, undefined);
      assert.equal(u.pathname.split("/")[1], "api");
      const route = u.pathname.split("/")[2];
      calls.push({ u, opts, route });
      if (overrides.fetch) return overrides.fetch(route, opts, calls);
      const defaults = {
        info: { nombre: "The Last Shelf", registros: 15 },
        search: { resultados: [row] }, book: detail, plan: { trabajo: "test-123" },
        job: { estado: "listo", resultado: { torrents: [file] } }
      };
      const data = overrides[route] ?? defaults[route];
      assert.ok(data, "Unexpected request");
      return { status: 200, data: JSON.stringify(data) };
    }
  };
  const make = new Function("cinder", "setTimeout", '"use strict"; var __cinderExport;\n' + script + '\nreturn __cinderExport;');
  return { source: make(client, fn => { overrides.onWait?.(); fn(); }), calls, client };
}

test("catalog health, title search and paging only send the requested query", async () => {
  const { source, calls } = harness();
  assert.equal(source.debridSupport, "required");
  assert.equal(source.excludeFromDefaultMetadataProviders, true);
  assert.equal(source.capabilities.resolveOnDownload, true);
  assert.equal(await source.testConnection(), true);
  assert.deepEqual(await source.search("   "), []);
  const [book] = await source.search("  Ada &  west  ", 1);
  const p = calls[1].u.searchParams;
  assert.equal(p.get("pagina"), "2");
  assert.equal(p.get("q"), "Ada & west");
  assert.equal(p.get("formato"), "epub,pdf,cbz,cbr");
  assert.equal(book.id, md5);
  assert.equal(book.format, "epub");
  assert.equal(book.language, "en");
  assert.equal(book.seeders, 4);
  assert.equal(book.extra.bytes, 4000);
  assert.equal(book.url, "https://thelastshelf.org/search/#b=" + md5);
  await source.search("978-0-000-00000-0");
  assert.equal(calls[2].u.searchParams.get("isbn"), row.isbn);
  assert.deepEqual(calls.map(x => x.route), ["info", "search", "search"]);
});

test("only standalone editions in Cinder formats appear, with stable unique IDs", async () => {
  const invalid = [null, { md5: "invalid" }, { tamano: -10 }, { tamano: 1.2 }, { titulo: " " },
    { solo_contenedor: true }, { en_torrent: false }, { extension: "mp4" }, { extension: "zip" }];
  const valid = ["epub", "pdf", "cbz", "cbr"].map((extension,i) => ({ ...row, md5: String(i+1).repeat(32), extension }));
  const { source } = harness({ search: { resultados: [...invalid.map(x => x && ({ ...row, ...x })), ...valid, row] } });
  assert.deepEqual((await source.search("a")).map(r => r.format), ["epub","pdf","cbz","cbr"]);
  assert.deepEqual(await harness({ search:{ pagina:1, resultados:[row] } }).source.search("a", 2), []);
});

test("book links or digests look up only that record and never follow an arbitrary URL", async () => {
  const { source, calls } = harness();
  const url = "https://thelastshelf.org/search/#q=test&b=" + md5 + "&p=1";
  assert.equal((await source.search(url))[0].id, md5);
  assert.equal((await source.search(md5))[0].id, md5);
  assert.deepEqual(await source.search(url, 1), []);
  assert.deepEqual(await source.search("https://thelastshelf.org.example/search/#b=" + md5), []);
  assert.ok(calls.length === 2 && calls.every(x => x.u.pathname === "/api/book/" + md5));
});

test("one selected digest per plan and one sanitized magnet, filename and selector", async () => {
  const { source, calls } = harness();
  const [item] = await source.search("test");
  const resolved = await source.resolve(JSON.parse(JSON.stringify(item)));
  assert.deepEqual(calls.map(x => x.route), ["search","book","plan","job"]);
  assert.equal(calls[2].opts.method, "POST");
  assert.deepEqual(JSON.parse(calls[2].opts.body), {
    reglas: { incluir: [], excluir: [], siempre: [{ md5: [md5] }] }, contenedores: false, piezas: false
  });
  assert.equal(calls[3].u.pathname, "/api/job/test-123");
  assert.deepEqual(resolved.debridFileSelector, { filePath: alias, expectedMd5: md5, expectedSize: 4000 });
  assert.equal(resolved.debridLink, magnet);
  assert.equal(resolved.fileSize, row.tamano);
  assert.match(resolved.fileName, /^[^\\/:]+\.epub$/);
});

test("standalone digest names and numeric names keep the selected checksum", async () => {
  for (const name of [md5, "1234567"]) {
    const entry = { ...file, claves: [md5], nombres: name === md5 ? [] : [name] };
    const { source } = harness({ job: { estado: "listo", resultado: { torrents: [entry] } } });
    const sel = (await source.resolve((await source.search("test"))[0])).debridFileSelector;
    assert.equal(sel.filePath, name);
    assert.equal(sel.expectedMd5, md5);
  }
});

test("older builds fail before contacting the catalog", async () => {
  const { source, calls, client } = harness();
  delete client.features;
  await assert.rejects(source.search("a"), /Update Cinder/);
  await assert.rejects(source.resolve({}), /Update Cinder/);
  assert.equal(calls.length, 0);
});

test("changed or obsolete editions stop before a plan is requested", async () => {
  for (const change of [{ md5: "d".repeat(32) }, { tamano: 3999 }, { extension: "pdf" }, { torrents: [] },
    { torrents: [{ ...detail.torrents[0], obsoleto: true }] }, { torrents: [{ ...detail.torrents[0], contenedor: true }] }]) {
    const { source, calls } = harness({ book: { ...detail, ...change } });
    await assert.rejects(source.resolve((await source.search("a"))[0]));
    assert.equal(calls.length, 2);
  }
});

test("ambiguous plans, unsafe names, containers and inconsistent files never return a transfer", async () => {
  const badFiles = [{ archivos: 2 }, { bytes: 4010 }, { contenedor: true }, { piezas: true },
    { btih: "b".repeat(40) }, { magnet: "https://example.test" }, { magnet: magnet + "&xt=other" }, { claves: ["a".repeat(32)] },
    { claves: [md5, "../bad"] }, { claves: [md5, alias, alias] }, { claves: [md5], nombres: ["1", "2"] },
    { claves: [md5], nombres: ["../1"] }, { claves: [md5], nombres: ["movie.mp4"] }];
  for (const plan of [{ torrents: [] }, { torrents: [file, file] }, { torrents: [file], resumen: { part: true } },
    ...badFiles.map(change => ({ torrents: [{ ...file, ...change }] }))]) {
    const { source } = harness({ job: { estado: "listo", resultado: plan } });
    await assert.rejects(source.resolve((await source.search("a"))[0]), /standalone/);
  }
});

test("an active plan can finish, while pending plans have bounded retries", async () => {
  const wait = { estado: "calculando" };
  const h = harness({ job: wait });
  await assert.rejects(h.source.resolve((await h.source.search("a"))[0]), /still locating/);
  assert.equal(h.calls.filter(x => x.route === "job").length, 12);
  let n = 0;
  const { source } = harness({ job: wait, onWait: () => {
    if (++n === 2) Object.assign(wait, { estado: "listo", resultado: { torrents: [file] } });
  }});
  assert.equal((await source.resolve((await source.search("a"))[0])).debridLink, magnet);
  assert.equal(n, 2);
});

test("cancellation during polling stops the next network call", async () => {
  const controller = new AbortController();
  const { source, calls } = harness({ onWait: () => controller.abort() });
  const ctx = { signal: controller.signal };
  const [item] = await source.search("a", 0, undefined, ctx);
  await assert.rejects(source.resolve(item, ctx), { name: "AbortError" });
  await assert.rejects(source.search("a", 0, undefined, ctx), { name: "AbortError" });
  assert.ok(calls.every(x => x.opts.signal === controller.signal));
  assert.deepEqual(calls.map(x => x.route), ["search","book","plan"]);
});

test("rate limits, verification and unexpected responses stop without automatic retries", async () => {
  for (const [status, err] of [[403,/verification/], [429,/limit/], [503,/unavailable/], [200,/Invalid/]]) {
    const { source, calls } = harness({ fetch: () => ({ status, data: "<html>blocked</html>" }) });
    await assert.rejects(source.search("a"), err);
    assert.equal(calls.length, 1);
  }
});

test("only matching full torrent sizes from the selected torrent and plan reach Cinder", async () => {
  const total = 165221852942;
  const book = { ...detail, torrents: [{ ...detail.torrents[0], tamano: 50 },
    { ...detail.torrents[0], btih: "c".repeat(40), tamano: 80 }] };
  for (const [reported, planned, expected] of [[total, total, total], [total, 9000], [1, 1], [5000.5,5000.5], [null,null]]) {
    book.torrents[0].tamano = reported;
    const job = { estado: "listo", resultado: { torrents: [{ ...file, bytes_torrent: planned }] } };
    const { source } = harness({ book, job });
    const result = await source.resolve((await source.search("a"))[0]);
    assert.equal(result.debridFileSelector.torrentSize, expected);
    assert.equal(result.fileSize, 4000);
    assert.equal(result.debridFileSelector.expectedSize, 4000);
  }
});
