const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { test } = require('node:test');

const root = path.resolve(__dirname, '..');
const app = process.env.CINDER_APP || [path.resolve(root, '../cinder'), path.resolve(root, '../..')]
  .find(dir => fs.existsSync(path.join(dir, 'src/extensions/HTMLParser.ts')));
if (!app) throw new Error('Set CINDER_APP to a Cinder checkout.');
const appRequire = createRequire(path.join(app, 'package.json'));
const ts = appRequire('typescript');
const parser = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(app, 'src/extensions/HTMLParser.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
}).outputText, { exports: parser.exports, require: appRequire });
const script = fs.readFileSync(path.join(root, 'releasebb_magazines.js'), 'utf8');

const issue = '/science-weekly-december-2026/';
const up = 'https://uploady.io/abc123/example.pdf';
const rg = 'https://rapidgator.net/file/00000000000000000000000000000001/example.pdf.html';
const cover = 'https://picimg.net/123.webp';
function load(data, status = 200) {
  const urls = [];
  const options = [];
  const context = vm.createContext({ cinder: { parseHTML: parser.exports.parseHTML,
    fetch: async (url, init) => { urls.push(url); options.push(init); return { data, status }; } } });
  vm.runInContext(script, context);
  return { source: context.__cinderExport, urls, options };
}

function article(links, category = 'magazines', listing = false, slug = issue) {
  const title = 'Science &amp; Nature: December 2026';
  return '<article class="category-tv-shows"><h1 class="entry-title">' + (listing
    ? '<a href="https://post.rlsbb.in' + slug + '">' + title + '</a>' : title) + '</h1>'
    + '<div class="entry-meta"><a href="https://rlsbb.to/category/' + category + '/" rel="category tag">Category</a></div>'
    + '<div class="' + (listing ? 'entry-summary' : 'entry-content') + '">'
    + '<p><img src="' + cover + '"><br>One issue about a forest.</p><p><strong>' + title + '</strong><br>'
    + 'English | 88 Pages | True PDF | 45.2 MB<br>Download: '
    + links.map(link => '<a href="' + link + '">Mirror</a>').join(' ') + '</p></div></article>';
}
function detail(links, category) {
  return '<link rel="canonical" href="https://post.rlsbb.to' + issue + '"><main>' +
    article(links, category) + '<div id="comments"><a href="' + up + '">unrelated</a></div></main>';
}

test('mixed search and discovery publish only issues with an editorial magazine category', async () => {
  const data = '<main>' + article([], 'offtopic', true, '/support-us/') + article([rg], 'magazines', true)
    + article([], 'movies', true, '/movie/') + article([up], 'magazines', true) + '</main>';
  const { source, urls, options } = load(data);
  assert.equal((await source.getDiscoverSections())[0].type, 'latest');
  assert.equal((await source.getDiscoverItems('latest', 2)).length, 1);
  assert.equal(urls.pop(), 'https://rlsbb.to/category/magazines/page/2/');
  const signal = new AbortController().signal;
  const result = await source.search('Science & Nature', 0, undefined, { signal });
  assert.equal(options.at(-1).signal, signal);
  assert.equal(urls.pop(), 'https://search.rlsbb.to/?s=Science%20%26%20Nature');
  assert.equal(result.length, 1);
  assert.equal(result[0].url, 'https://post.rlsbb.to' + issue);
  assert.equal(result[0].cover, cover);
  assert.equal(result[0].contentType, 'magazine');
  assert.equal(result[0].language, 'English');
  assert.equal(result[0].size, '45.2 MB');
  assert.equal(result[0].extra.pages, 88);
  assert.equal(result[0].description, 'One issue about a forest.');
  await source.search('Science', 2);
  assert.equal(urls.pop(), 'https://search.rlsbb.to/page/2/?s=Science');
  assert.equal((await source.getDiscoverItems('unknown', 1)).length, 0);
  assert.equal((await source.search('  ', 1)).length, 0);
  assert.equal(urls.length, 0);
});

test('resolution refreshes the issue and offers both debrid mirrors without a provider pin', async () => {
  const { source, urls } = load(detail([rg, up, up]));
  assert.equal((await source.getBookDetails(issue)).format, 'pdf');
  const result = await source.resolve({ id: issue, url: 'https://example.com/' });
  assert.equal(result.debridLink, up);
  assert.deepEqual(Array.from(result.debridLinks), [rg]);
  assert.equal(result.fileName, 'Science & Nature December 2026.pdf');
  assert.equal(result.debridProvider, undefined);
  assert.equal(result.url, undefined);
  assert.ok(urls.every(url => url === 'https://post.rlsbb.to' + issue));
});

test('handles one-host issues, rejects per-post archive backups, deceptive domains, and comments', async () => {
  const rar = rg.replace('.pdf.html', '.rar.html');
  const fake = up.replace('uploady.io', 'uploady.io.example.org');
  for (const mirror of [up, rg]) {
    const result = await load(detail([rar, fake, mirror])).source.resolve({ id: issue });
    assert.equal(result.debridLink, mirror);
    assert.equal(result.debridLinks.length, 0);
  }
  await assert.rejects(() => load(detail([rar, fake])).source.resolve({ id: issue }), /single-PDF/);
  await assert.rejects(() => load(detail([up, rg.replace('example.pdf','different.pdf')])).source.resolve({ id: issue }), /multiple different PDFs/);
});

test('legacy protected listings report an actionable error without fetching the wrapper', async () => {
  const { source, urls } = load(detail(['http://protected.to/f-ad123456']));
  await assert.rejects(() => source.resolve({ id: issue }), /protected link pages/);
  assert.deepEqual(urls, ['https://post.rlsbb.to' + issue]);
});

test('rejects wrong pages, unsafe issue paths and transient rate-limit shells', async () => {
  const { source, urls } = load(detail([up]));
  for (const id of ['https://post.rlsbb.to.example.org' + issue, '/%2e%2e/', '//elsewhere/file/',
    '/%2f%2Fevil/', '/category/magazines/', 'https://rlsbb.to@elsewhere' + issue]) {
    await assert.rejects(() => source.resolve({ id }), /valid ReleaseBB/);
  }
  assert.equal(urls.length, 0);
  await assert.rejects(() => source.resolve({ id: '/another-issue/' }), /selected magazine/);
  await assert.rejects(() => load(detail([up], 'movies')).source.resolve({ id: issue }), /selected magazine/);
  const busy = load('<main><h1 class="page-title">You have too many request in short time!</h1></main>');
  await assert.rejects(() => busy.source.search('news', 1), /too many requests/);
  assert.equal((await load('', 404).source.getDiscoverItems('latest', 99)).length, 0);
  await assert.rejects(() => load('', 503).source.search('news', 1), /503/);
});
