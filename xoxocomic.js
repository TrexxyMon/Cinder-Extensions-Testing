var XOXOComic = {
  id: "xoxocomic",
  name: "XOXOComic",
  version: "0.1.0-cinder",
  description: "Browse western comics and read available issues on XOXOComic.",
  BASE_URL: "https://xoxocomic.com",
  contentType: "comics",
  contentTypes: ["comic"],
  contentSubtypes: ["westernComic"],
  capabilities: { search: true, discover: true, manga: true, download: false, resolve: false }
};

XOXOComic._path = function (value, issue) {
  var path = String(value || "").trim().replace(/^https?:\/\/(?:www\.)?xoxocomic\.com(?=\/)/i, "")
    .replace(/[?#].*$/, "").replace(/\/$/, "");
  var parts = path.split("/");
  if (parts.length !== (issue ? 4 : 3) || parts[0] || parts[1] !== "comic") return "";
  for (var i = 2; i < parts.length; i++) {
    if (!/^[a-z0-9_-][a-z0-9_.-]*$/i.test(parts[i])) return "";
  }
  return path;
};

XOXOComic._image = function (node) {
  if (!node) return "";
  var src = node.attr("data-original") || node.attr("data-src") || node.attr("src") || "";
  if (/^\/[^/]/.test(src)) src = this.BASE_URL + src;
  if (/^\/\//.test(src)) src = "https:" + src;
  src = src.replace(/^http:/i, "https:");
  return /^https:\/\/(?:(?:www\.)?xoxocomic\.com|(?:[1-4]\.)?bp\.blogspot\.com|blogger\.googleusercontent\.com)\/[^\s\\]+$/i.test(src) ? src : "";
};

XOXOComic._headers = function (path) {
  return { Referer: this.BASE_URL + path, Accept: "image/webp,image/*,*/*;q=0.8" };
};

XOXOComic._document = async function (path, signal) {
  var r = await cinder.fetch(this.BASE_URL + path, {
    headers: { Accept: "text/html", Referer: this.BASE_URL + "/" }, timeout: 14000, signal: signal
  });
  if (!r || r.status !== 200 || !r.data) {
    throw new Error("XOXOComic did not return the requested page" + (r && r.status ? " (HTTP " + r.status + ")." : "."));
  }
  var doc = cinder.parseHTML(r.data);
  if (doc.querySelector("h1.error-title")) throw new Error("XOXOComic could not find this page.");
  return doc;
};

XOXOComic._list = function (doc, updates) {
  if (!doc.querySelector(updates ? ".list-chapter" : ".items")) {
    throw new Error("XOXOComic did not return its comic listings.");
  }
  var source = this, seen = {}, result = [];
  doc.querySelectorAll(updates ? ".list-chapter li.row" : ".items figure").forEach(function (item) {
    var link = item.querySelector("h3 a");
    var id = link && source._path(link.attr("href"));
    if (!id || seen[id] || !link.text()) return;
    seen[id] = true;
    result.push({
      id: id, title: link.text(), url: source.BASE_URL + id, cover: source._image(item.querySelector("img")),
      coverHeaders: source._headers(id), format: "comics", contentType: "comics"
    });
  });
  return result;
};

XOXOComic.search = async function (query, page, selection, context) {
  var term = String(query || "").trim();
  if (!term) return [];
  var n = Math.max(1, Math.floor(Number(page) || 1));
  var path = "/search-comic?keyword=" + encodeURIComponent(term) + (n > 1 ? "&page=" + n : "");
  return this._list(await this._document(path, context && context.signal), false);
};

XOXOComic.getDiscoverSections = function () {
  return [
    { id: "popular", title: "Popular Comics", type: "popular", icon: "flame" },
    { id: "latest", title: "Latest Updates", type: "updates", icon: "time" }
  ];
};

XOXOComic.getDiscoverItems = async function (section, page) {
  if (section !== "popular" && section !== "latest") return [];
  var n = Math.max(1, Math.floor(Number(page) || 1));
  var path = (section === "latest" ? "/comic-update" : "/hot-comic") + (n > 1 ? "?page=" + n : "");
  return this._list(await this._document(path), section === "latest");
};

XOXOComic.getMangaShareUrl = async function (value) {
  var id = this._path(value);
  return id ? this.BASE_URL + id : undefined;
};

XOXOComic.getMangaDetails = async function (value) {
  var id = this._path(value);
  if (!id) throw new Error("Select a valid XOXOComic series.");
  var doc = await this._document(id);
  function text(selector) {
    var node = doc.querySelector(selector);
    return node ? node.text().replace(/\s+/g, " ").trim() : "";
  }
  var title = text("h1.title-detail").replace(/\s+Comic$/i, "");
  if (!title) throw new Error("XOXOComic did not return the series details.");
  var status = text(".detail-info .status .col-xs-8").toLowerCase();
  return {
    id: id, title: title, url: this.BASE_URL + id, author: text(".detail-info .author .col-xs-8"),
    description: doc.querySelectorAll(".detail-content p").map(function (p) { return p.text(); }).join("\n\n").trim(),
    genres: doc.querySelectorAll(".detail-info .kind a").map(function (a) { return a.text(); }),
    status: /^(ongoing|completed|hiatus|cancelled)$/.test(status) ? status : undefined,
    cover: this._image(doc.querySelector(".detail-info .col-image img")), coverHeaders: this._headers(id),
    format: "comics", contentType: "comics"
  };
};
XOXOComic.getBookDetails = XOXOComic.getMangaDetails;

XOXOComic.getChapters = async function (value) {
  var id = this._path(value);
  if (!id) throw new Error("Select a valid XOXOComic series.");
  var source = this, chapters = [], seen = {}, page = 1;
  while (true) {
    var doc = await this._document(id + (page === 1 ? "" : "?page=" + page));
    var before = chapters.length;
    doc.querySelectorAll(".list-chapter li.row").forEach(function (row) {
      var link = row.querySelector(".chapter a");
      var path = link && source._path(link.attr("href"), true);
      if (!path || path.indexOf(id + "/") !== 0 || seen[path]) return;
      seen[path] = true;
      var title = link.text().replace(/\s+/g, " ").trim();
      var number = /(?:issue|chapter|annual)\s*#?\s*(\d+(?:\.\d+)?)/i.exec(title);
      var date = row.querySelector(".col-xs-3");
      var parts = date && /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date.text());
      chapters.push({
        id: path, title: title, chapterNumber: number ? Number(number[1]) : 0,
        dateUploaded: parts ? parts[3] + "-" + parts[1] + "-" + parts[2] : undefined
      });
    });
    if (before === chapters.length) throw new Error("XOXOComic did not return the expected issue list.");
    var next = doc.querySelector('.pagination a[rel="next"]');
    if (!next) break;
    var nextPage = /[?&]page=(\d+)(?:&|$)/.exec(next.attr("href") || "");
    if (!nextPage || Number(nextPage[1]) !== page + 1 || page >= 100) {
      throw new Error("XOXOComic returned an unexpected issue list link.");
    }
    page++;
  }
  // Preserve the site's placement of annuals and specials across page boundaries.
  return chapters.reverse();
};

XOXOComic.getPages = async function (value) {
  var id = this._path(value, true);
  if (!id) throw new Error("Select a valid XOXOComic issue.");
  var path = id + "/all", doc = await this._document(path);
  var pages = [], seen = {}, source = this;
  doc.querySelectorAll(".reading-detail .page-chapter img").forEach(function (img) {
    var url = source._image(img);
    if (!url) throw new Error("XOXOComic is missing an image for this issue.");
    if (seen[url]) return;
    seen[url] = true;
    pages.push({ url: url, headers: source._headers(path) });
  });
  if (!pages.length) throw new Error("XOXOComic did not return any pages for this issue.");
  // Some missing images are actually HTML error pages served with HTTP 200.
  // Check only the opening page. Keep all page positions intact for the reader.
  if (pages[0].url.indexOf(this.BASE_URL + "/comic/") === 0) {
    var probe = await cinder.fetch(pages[0].url, {
      method: "HEAD", headers: pages[0].headers, timeout: 5000
    }).catch(function () { return null; });
    var headers = (probe && probe.headers) || {};
    if (probe && probe.status === 200 && /^text\/html/i.test(headers["content-type"] || headers["Content-Type"] || "")) {
      throw new Error("XOXOComic returned an error page for the first image. Try another issue or retry later.");
    }
  }
  return pages;
};

XOXOComic.testConnection = async function (context) {
  return this._list(await this._document("/hot-comic", context && context.signal), false).length > 0;
};

__cinderExport = XOXOComic;
