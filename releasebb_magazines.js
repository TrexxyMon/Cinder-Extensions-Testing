var ReleaseBBMagazines = {
  id: "releasebb-magazines",
  name: "ReleaseBB Magazines",
  version: "0.1.1-cinder",
  language: "Multilingual",
  contentType: "magazine",
  contentTypes: ["magazine"],
  icon: "newspaper-outline",
  description: "Browse and search ReleaseBB magazine issues and newspapers.",
  debridSupport: "required",
  debridDescription: "Use your connected debrid service with an available Uploady, Rapidgator or FileQ PDF mirror for the selected issue.",
  excludeFromDefaultMetadataProviders: false,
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
  return { item: item, body: body, comments: doc.querySelector("main .post-wrapper .commentList") };
};

ReleaseBBMagazines._mirror = function (anchor) {
  var href = (anchor.attr("href") || "").trim();
  var match = /^https?:\/\/(?:www\.)?uploady\.(?:io|to)\/[a-z0-9]+\/([^\s/?#\\]+\.pdf)(?:\.html)?(?:[?#][^\s\\]*)?$/i.exec(href);
  var host = "Uploady";
  if (!match) {
    host = "Rapidgator";
    match = /^https?:\/\/(?:www\.)?rapidgator\.net\/file\/[a-f0-9]{32}\/([^\s/?#\\]+\.pdf)(?:\.html)?(?:[?#][^\s\\]*)?$/i.exec(href);
  }
  if (!match) {
    host = "FileQ";
    match = /^https?:\/\/(?:www\.)?fileq\.net\/[a-z0-9]{12}\/([^\s/?#\\]+\.pdf)(?:\.html)?(?:[?#][^\s\\]*)?$/i.exec(href);
  }
  if (!match) return null;
  var name;
  try { name = decodeURIComponent(match[1]); } catch (_) { return null; }
  if (/[\/\\\x00-\x1f]/.test(name)) return null;
  return { host: host, name: name.toLowerCase(), url: href.replace(/^http:/i, "https:") };
};

ReleaseBBMagazines._editionKey = function (text) {
  return text.normalize("NFKC").toLowerCase().replace(/[\s_,.:;()+&'"’/\-\u2010-\u2015]+/g, " ").trim();
};

ReleaseBBMagazines._sameEdition = function (text, key) {
  var candidate = this._editionKey(text);
  // Some posters include literal b tags in the heading and filename of the issue.
  return candidate === key || candidate === "b" + key + " b";
};

ReleaseBBMagazines._commentTitle = function (p) {
  var lines = p.html().slice(0, 4096).split(/<br\b[^>]*>/i, 6);
  for (var i = 0; i < lines.length; i++) {
    if (/<a\b/i.test(lines[i])) return "";
    var title = cinder.parseHTML(lines[i]).text().replace(/^[\s=\-\u2192\u27a1\ufe0f]+/, "").trim();
    if (title) return title.replace(/(?:[\s._-]+pdf)$/i, "");
  }
  return "";
};

ReleaseBBMagazines._commentMirrors = function (detail) {
  var title = this._editionKey(detail.item.title);
  if (!detail.comments || !/(?:\b(?:19|20)\d{2}\b|\b(?:issue|volume|vol|no|number)\s+\d+\b)/.test(title)) return [];
  var matches = [];
  var bodies = detail.comments.querySelectorAll("li.comment div[id^='commentbody-']").slice(0, 100);
  for (var i = 0; i < bodies.length; i++) {
    var paragraphs = bodies[i].querySelectorAll("p").slice(0, 10);
    for (var j = 0; j < paragraphs.length; j++) {
      var paragraph = paragraphs[j];
      if (!this._sameEdition(this._commentTitle(paragraph), title)) continue;
      var anchors = paragraph.querySelectorAll("a[href]").slice(0, 20);
      for (var k = 0; k < anchors.length; k++) {
        var mirror = this._mirror(anchors[k]);
        if (!mirror) continue;
        if (!this._sameEdition(mirror.name.slice(0, -4), title)) continue;
        if (!matches.some(function (m) { return m.url === mirror.url; })) matches.push(mirror);
      }
    }
  }
  return matches;
};

ReleaseBBMagazines._downloads = function (detail) {
  var anchors = detail.body.querySelectorAll("a[href]");
  var mirrors = [], file, protectedLink = false;
  for (var i = 0; i < anchors.length; i++) {
    if (/^https?:\/\/(?:www\.)?protected\.to\/f-/i.test(anchors[i].attr("href") || "")) protectedLink = true;
    var mirror = this._mirror(anchors[i]);
    if (!mirror) continue;
    if (file && file !== mirror.name) return { error: "This ReleaseBB post contains multiple different PDFs. Select a single-issue release." };
    file = mirror.name;
    if (!mirrors.some(function (m) { return m.url === mirror.url; })) mirrors.push(mirror);
  }
  if (!mirrors.length) mirrors = this._commentMirrors(detail);
  if (!mirrors.length) {
    return { error: protectedLink ? "This ReleaseBB issue only has protected link pages and no public PDF mirror matching this edition. Use Search Downloads to check another provider."
      : "This ReleaseBB issue has no supported single-PDF mirror on Uploady, FileQ or Rapidgator." };
  }
  var order = ["Uploady", "FileQ", "Rapidgator"];
  return { mirrors: mirrors.sort(function (a, b) { return order.indexOf(a.host) - order.indexOf(b.host); }), fromComments: !file };
};

ReleaseBBMagazines.getBookDetails = async function (id) {
  var detail = await this._detail(id);
  var result = this._downloads(detail);
  var note = result.error;
  if (result.fromComments) {
    var hosts = result.mirrors.map(function (m) { return m.host; })
      .filter(function (host, index, all) { return all.indexOf(host) === index; });
    note = "This edition has a public PDF mirror through " + hosts.join(" and ") + ".";
  }
  if (note) detail.item.description = detail.item.description ? detail.item.description + "\n\n" + note : note;
  return detail.item;
};

ReleaseBBMagazines.resolve = async function (item) {
  var detail = await this._detail(item && (item.id || item.url));
  var downloads = this._downloads(detail);
  if (downloads.error) throw new Error(downloads.error);
  var mirrors = downloads.mirrors.map(function (m) { return m.url; });
  var fileName = detail.item.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim()
    .slice(0, 150).replace(/[. ]+$/, "").replace(/\.pdf$/i, "") || "Magazine";
  // Cinder retries these mirrors under each configured provider, starting with the user's primary.
  return { debridLink: mirrors[0], debridLinks: mirrors.slice(1), fileName: fileName + ".pdf" };
};

__cinderExport = ReleaseBBMagazines;
