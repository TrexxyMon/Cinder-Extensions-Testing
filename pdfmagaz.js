// Cinder extension. File-host account access belongs to Cinder's download manager.
var PDFMagaz = {
  id: "pdfmagaz",
  name: "PDFMagaz",
  version: "0.1.0-cinder",
  language: "Multilingual",
  contentType: "magazine",
  contentTypes: ["magazine"],
  icon: "newspaper-outline",
  description: "Browse magazine issues. Downloads require a connected debrid service that supports the issue's file host.",
  debridSupport: "required",
  debridDescription: "NovaFile is preferred. NitroFlare mirrors require a connected Real-Debrid account. TorBox lists NovaFile as unsupported.",
  excludeFromDefaultMetadataProviders: true,
  capabilities: { search: true, searchDownloads: true, discover: true, download: true, resolve: true, resolveOnDownload: true },
  _base: "https://www.pdfmagaz.in"
};

PDFMagaz.getSettings = function () {
  return [{ id: "realdebridMirror", type: "toggle", defaultValue: false,
    label: "Use NitroFlare via Real-Debrid",
    subtitle: "Enable to retry if your service rejects NovaFile. Applies only to issues that offer a NitroFlare mirror." }];
};

PDFMagaz._issuePath = function (value) {
  // Use the article path as the stable identity across www and bare-domain links.
  var path = String(value || "").trim().replace(/^https?:\/\/(?:www\.)?pdfmagaz\.in(?=\/)/i, "");
  var match = /^(\/\d{8}-[^\s/?#\\]+)\/?(?:[?#].*)?$/.exec(path);
  return match && !/%(?:2f|5c|00)/i.test(match[1]) ? match[1] + "/" : "";
};

PDFMagaz._page = async function (url, listing) {
  var response = await cinder.fetch(url, { headers: { Accept: "text/html" }, timeout: 12000 });
  if (listing && response && response.status === 404) return null;
  if (!response || response.status !== 200 || !response.data) {
    throw new Error("PDFMagaz could not load this " + (listing ? "listing" : "issue") +
      (response && response.status ? " (HTTP " + response.status + ")." : "."));
  }
  return cinder.parseHTML(response.data);
};

PDFMagaz._cover = function (image) {
  if (!image || !image.attr("src")) return undefined;
  var url = image.attr("src").trim();
  if (url.slice(0, 2) === "//") url = "https:" + url;
  else if (url.charAt(0) === "/") url = this._base + url;
  return /^https?:\/\/(?:www\.)?pdfmagaz\.in\//i.test(url) ? url.replace(/^http:/i, "https:") : undefined;
};

PDFMagaz._item = function (id, title, image) {
  return { id: id, url: this._base + id, title: title, cover: this._cover(image), format: "pdf",
    contentType: "magazine", contentTypes: ["magazine"], source: this.name };
};

PDFMagaz._list = function (doc, popular) {
  if (!doc) return [];
  var group = popular ? doc.querySelector("h2 ~ .mag_item_wrapper") : doc.querySelector(".mag_item_wrapper");
  if (!group || doc.querySelector(".mag_details")) return [];
  var cards = group.querySelectorAll(".mag_item"), results = [], seen = {};
  for (var i = 0; i < cards.length; i++) {
    var anchors = cards[i].querySelectorAll("p a");
    for (var j = 0; j < anchors.length; j++) {
      var path = this._issuePath(anchors[j].attr("href")), title = anchors[j].text().trim();
      if (!path || !title || seen[path]) continue;
      seen[path] = true;
      results.push(this._item(path, title, cards[i].querySelector("img")));
      break;
    }
  }
  return results;
};

PDFMagaz.search = async function (query, page) {
  var term = String(query || "").trim();
  if (!term) return [];
  var n = Math.max(1, Math.floor(Number(page) || 1));
  var encoded = encodeURIComponent(term);
  var path = n > 1 ? "/search/" + encoded + "/page/" + n + "/" : "/?s=" + encoded;
  return this._list(await this._page(this._base + path, true), false);
};

PDFMagaz.getDiscoverSections = async function () {
  return [{ id: "latest", title: "Latest Issues", type: "latest" },
    { id: "popular", title: "Most Popular Issues", type: "popular" }];
};

PDFMagaz.getDiscoverItems = async function (section, page) {
  var n = Math.max(1, Math.floor(Number(page) || 1));
  if ((section !== "latest" && section !== "popular") || (section === "popular" && n > 1)) return [];
  var path = n > 1 ? "/page/" + n + "/" : "/";
  return this._list(await this._page(this._base + path, true), section === "popular");
};

PDFMagaz._hostLink = function (value) {
  var href = String(value || "").trim();
  // Both NitroFlare domains use the same /view/ file identity, even with a filename suffix.
  var nitro = /^https?:\/\/(?:www\.)?(?:nitro\.download|nitroflare\.com)\/view\/([a-f0-9]{12,32})(?:\/[^?#\s\\]*)?(?:[?#].*)?$/i.exec(href);
  if (nitro) return "https://nitroflare.com/view/" + nitro[1];
  if (/^https?:\/\/(?:www\.)?(?:nfile\.cc\/[a-z0-9]{8}|novafile\.(?:com|org)\/(?:file\/)?[a-z0-9]{12})\/?$/i.test(href)) {
    return href.replace(/^http:/i, "https:").replace(/\/$/, "");
  }
  return "";
};

PDFMagaz._detail = async function (value) {
  var path = this._issuePath(value);
  if (!path) throw new Error("Invalid PDFMagaz issue. Select the issue again.");
  var doc = await this._page(this._base + path, false);
  var title = doc.querySelector("h1"), details = doc.querySelector(".mag_details");
  var canonical = doc.querySelector('link[rel="canonical"]');
  if (!title || !title.text().trim() || !details || (canonical && this._issuePath(canonical.attr("href")) !== path)) {
    throw new Error("PDFMagaz did not return the selected issue.");
  }
  var item = this._item(path, title.text().trim(), doc.querySelector(".mag_screens img"));
  var fields = details.querySelectorAll("li");
  for (var i = 0; i < fields.length; i++) {
    var field = /^(Language|Format|Size|Category|Pages):\s*(.+)$/i.exec(fields[i].text().trim());
    if (!field) continue;
    var key = field[1].toLowerCase(), text = field[2].trim();
    if (key === "language") item.language = text;
    if (key === "category") item.genres = [text];
    if (key === "pages" && /^\d+$/.test(text)) item.extra = { pages: Number(text) };
    if (key === "format") item.format = text.toLowerCase();
    if (key === "size") item.size = text.replace(/^(\d+(?:[.,]\d+)?)\s*([kmgt]?b)$/i, function (_, n, unit) {
      return n + " " + unit.toUpperCase();
    });
  }
  var date = doc.querySelector(".mag_date");
  if (date) item.date = date.text();
  var anchors = doc.querySelectorAll(".mag_details a.dw, .mag_screens a.dw_green");
  var nitroLinks = [], novaLinks = [];
  for (var a = 0; a < anchors.length; a++) {
    var url = this._hostLink(anchors[a].attr("href"));
    if (!url) continue;
    var target = /^https:\/\/nitroflare\.com\//i.test(url) ? nitroLinks : novaLinks;
    if (target.indexOf(url) < 0) target.push(url);
  }
  if (nitroLinks.length) item.description = novaLinks.length
    ? "Download host: NovaFile. This issue also offers NitroFlare via Real-Debrid."
    : "This issue offers NitroFlare via Real-Debrid.";
  else if (novaLinks.length) item.description = "This issue offers NovaFile only. TorBox lists NovaFile as unsupported.";
  return { item: item, nitro: nitroLinks, nova: novaLinks };
};

PDFMagaz.getBookDetails = async function (id) {
  return (await this._detail(id)).item;
};

PDFMagaz._novaCandidates = async function (nova, hasMirror) {
  var self = this;
  var groups = await Promise.all(nova.map(async function (link) {
    if (!hasMirror && !/^https:\/\/(?:www\.)?nfile\.cc\//i.test(link)) return [link];
    try {
      var response = await cinder.fetch(link, { method: "HEAD", timeout: 3500 });
      var finalLink = self._hostLink(response && response.url);
      var canonical = /^https:\/\/(?:www\.)?novafile\.(?:com|org)\//i.test(finalLink);
      // A public forbidden/timeout response does not determine what the debrid provider can access.
      if (hasMirror && response && (response.status === 404 || response.status === 410) &&
          (!response.url || finalLink === link || canonical)) return [];
      if (canonical && finalLink !== link) return [finalLink, link];
    } catch (_) { /* Retain the source URL for providers that resolve the shortcut themselves. */ }
    return [link];
  }));
  var result = [];
  groups.forEach(function (group) {
    group.forEach(function (url) { if (result.indexOf(url) < 0) result.push(url); });
  });
  return result;
};

PDFMagaz.resolve = async function (item) {
  var detail = await this._detail(item && (item.id || item.url));
  if (!detail.nova.length && !detail.nitro.length) throw new Error("PDFMagaz lists no recognized file-host link for this issue.");
  if (detail.item.format !== "pdf") throw new Error("This issue is listed as " + detail.item.format + " instead of PDF.");
  var hasMirror = detail.nitro.length > 0, preferMirror = false;
  if (hasMirror && detail.nova.length && cinder.store && cinder.store.get) {
    try { preferMirror = String(await cinder.store.get("realdebridMirror")) === "true"; } catch (_) { /* Default to NovaFile. */ }
  }
  var nova = preferMirror ? [] : await this._novaCandidates(detail.nova, hasMirror);
  var links = nova.length ? nova : detail.nitro;
  var name = detail.item.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim()
    .slice(0, 150).replace(/[. ]+$/, "").replace(/\.pdf$/i, "") || "Magazine";
  // Older Cinder versions apply the provider pin to every link in a result.
  // Keep the two host groups separate so NitroFlare can only be submitted to Real-Debrid.
  var result = { debridLink: links[0], debridLinks: links.slice(1), fileName: name + ".pdf" };
  if (!nova.length) result.debridProvider = "realdebrid";
  return result;
};

__cinderExport = PDFMagaz;
