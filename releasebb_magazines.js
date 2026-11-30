var ReleaseBBMagazines = {
  id: "releasebb-magazines",
  name: "ReleaseBB Magazines",
  version: "0.1.0-cinder",
  language: "Multilingual",
  contentType: "magazine",
  contentTypes: ["magazine"],
  icon: "newspaper-outline",
  description: "Browse and search ReleaseBB magazine issues and newspapers.",
  debridSupport: "required",
  debridDescription: "Download published PDF mirrors through a connected debrid service. Cinder tries Uploady first, then Rapidgator when available.",
  excludeFromDefaultMetadataProviders: true,
  capabilities: { search: true, searchDownloads: true, discover: true, download: true, resolve: true, resolveOnDownload: true }
};

ReleaseBBMagazines._path = function (value) {
  var path = String(value || "").trim().replace(/^https?:\/\/(?:post\.)?rlsbb\.(?:in|to)(?=\/)/i, "");
  var match = /^(\/([a-z0-9_-]|%[89a-f][a-f0-9])+)(?:\/)?$/i.exec(path);
  return match ? match[1] + "/" : "";
};

ReleaseBBMagazines._page = async function (url, listing, signal) {
  var response = await cinder.fetch(url, { headers: { Accept: "text/html" }, timeout: 12000, signal: signal });
  if (listing && response && response.status === 404) return null;
  if (!response || response.status !== 200 || !response.data) {
    throw new Error("ReleaseBB could not load the " + (listing ? "listing" : "issue") +
      (response && response.status ? " (HTTP " + response.status + ")." : "."));
  }
  var doc = cinder.parseHTML(response.data);
  var heading = doc.querySelector(".page-title");
  if (heading && /too many requests?/i.test(heading.text())) {
    throw new Error("ReleaseBB is receiving too many requests. Please try again shortly.");
  }
  if (!doc.querySelector("main")) throw new Error("ReleaseBB did not return its magazine page.");
  return doc;
};

ReleaseBBMagazines._issue = function (article, path, title, body) {
  if (!path || !title || !body) return null;
  // The upstream article classes also label magazines as TV or games. The editorial category is reliable.
  var categories = article.querySelectorAll('.entry-meta a[rel~="category"]');
  if (!categories.some(function (a) { return /\/category\/magazines\/?$/i.test(a.attr("href") || ""); })) return null;
  var item = { id: path, url: "https://post.rlsbb.to" + path, title: title, source: this.name,
    contentType: "magazine", contentTypes: ["magazine"] };
  var cover = body.querySelector("img");
  var src = cover && cover.attr("src");
  if (/^https?:\/\/(?:[a-z0-9-]+\.)*picimg\.net\//i.test(src || "")) item.cover = src.replace(/^http:/i, "https:");
  var paragraphs = body.querySelectorAll("p");
  var metadata = null;
  for (var i = 0; i < paragraphs.length && !metadata; i++) {
    // The mobile HTML parser omits line breaks in text(), joining the title and the language.
    var lines = paragraphs[i].html().split(/<br\b[^>]*>/i);
    for (var j = 0; j < lines.length && !metadata; j++) {
      if (lines[j].indexOf("|") < 0) continue;
      var line = cinder.parseHTML(lines[j]).text().trim();
      metadata = /^([a-z][a-z -]{0,30})\s*\|\s*(\d+)\s*pages?\s*\|\s*([^|\n]+?)\s*\|\s*([\d.,]+\s*[kmgt]b)\b/i.exec(line);
    }
  }
  if (metadata) {
    item.language = metadata[1].trim();
    item.extra = { pages: Number(metadata[2]) };
    if (/\bpdf\b/i.test(metadata[3])) item.format = "pdf";
    item.size = metadata[4];
  }
  if (paragraphs.length && !/\||Download\s*:/i.test(paragraphs[0].text())) {
    var synopsis = paragraphs[0].text().trim();
    if (synopsis && synopsis !== title) item.description = synopsis;
  }
  return item;
};

ReleaseBBMagazines._list = function (doc) {
  var result = [], seen = {};
  if (!doc) return result;
  var articles = doc.querySelectorAll("main article");
  for (var i = 0; i < articles.length; i++) {
    var title = articles[i].querySelector(".entry-title a");
    if (!title) continue;
    var path = this._path(title.attr("href"));
    var item = this._issue(articles[i], path, title.text().trim(), articles[i].querySelector(".entry-summary"));
    if (item && !seen[path]) { result.push(item); seen[path] = true; }
  }
  return result;
};

ReleaseBBMagazines.search = async function (query, page, selection, context) {
  var term = String(query || "").trim();
  if (!term) return [];
  var n = Math.max(1, Math.floor(Number(page) || 1));
  var url = "https://search.rlsbb.to/" + (n > 1 ? "page/" + n + "/" : "") + "?s=" + encodeURIComponent(term);
  return this._list(await this._page(url, true, context && context.signal));
};

ReleaseBBMagazines.getDiscoverSections = function () {
  return [{ id: "latest", title: "Latest Issues", type: "latest" }];
};

ReleaseBBMagazines.getDiscoverItems = async function (section, page) {
  if (section !== "latest") return [];
  var n = Math.max(1, Math.floor(Number(page) || 1));
  var url = "https://rlsbb.to/category/magazines/" + (n > 1 ? "page/" + n + "/" : "");
  return this._list(await this._page(url, true));
};

ReleaseBBMagazines._detail = async function (value) {
  var path = this._path(value);
  if (!path) throw new Error("Select a valid ReleaseBB magazine issue.");
  var doc = await this._page("https://post.rlsbb.to" + path, false);
  var canonical = doc.querySelector('link[rel="canonical"]');
  var article = doc.querySelector("main article");
  var title = article && article.querySelector(".entry-title");
  var body = article && article.querySelector(".entry-content");
  var item = article && title && this._issue(article, path, title.text().trim(), body);
  if (!item || (canonical && this._path(canonical.attr("href")) !== path)) {
    throw new Error("ReleaseBB did not return the selected magazine issue.");
  }
  return { item: item, body: body };
};

ReleaseBBMagazines.getBookDetails = async function (id) {
  return (await this._detail(id)).item;
};

ReleaseBBMagazines.resolve = async function (item) {
  var detail = await this._detail(item && (item.id || item.url));
  var anchors = detail.body.querySelectorAll("a[href]");
  var uploady = [], rapidgator = [], file, protectedLink = false;
  for (var i = 0; i < anchors.length; i++) {
    var href = (anchors[i].attr("href") || "").trim();
    if (/^https?:\/\/(?:www\.)?protected\.to\/f-/i.test(href)) protectedLink = true;
    // Keep PDFs separate from archive backups, ads and mirrors posted by commenters.
    var up = /^https?:\/\/(?:www\.)?uploady\.(?:io|to)\/[a-z0-9]+\/([^\s/?#\\]+\.pdf)(?:\.html)?(?:[?#][^\s\\]*)?$/i.exec(href);
    var rg = /^https?:\/\/(?:www\.)?rapidgator\.net\/file\/[a-f0-9]{32}\/([^\s/?#\\]+\.pdf)(?:\.html)?(?:[?#][^\s\\]*)?$/i.exec(href);
    var match = up || rg;
    if (!match) continue;
    var name = match[1].toLowerCase();
    if (file && file !== name) {
      throw new Error("This ReleaseBB post contains multiple different PDFs. Select a single-issue release.");
    }
    file = name;
    var links = up ? uploady : rapidgator;
    var url = href.replace(/^http:/i, "https:");
    if (links.indexOf(url) < 0) links.push(url);
  }
  var mirrors = uploady.concat(rapidgator);
  if (!mirrors.length && protectedLink) {
    throw new Error("ReleaseBB only publishes protected link pages for this issue. Choose another release with a public PDF mirror.");
  }
  if (!mirrors.length) throw new Error("This ReleaseBB issue has no supported single-PDF mirror on Uploady or Rapidgator.");
  var fileName = detail.item.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim()
    .slice(0, 150).replace(/[. ]+$/, "").replace(/\.pdf$/i, "") || "Magazine";
  // Cinder retries these mirrors under each configured provider, starting with the user's primary.
  return { debridLink: mirrors[0], debridLinks: mirrors.slice(1), fileName: fileName + ".pdf" };
};

__cinderExport = ReleaseBBMagazines;
