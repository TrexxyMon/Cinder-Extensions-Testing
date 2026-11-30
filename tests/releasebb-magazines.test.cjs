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
    fetch: async (url, init) => { urls.push(url); options.push(init); return { data: typeof data === 'function' ? data(url) : data, status }; } } });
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

const protectedHref = 'https://protected.to/f-e39683f8c71b88b1';
const computer = 'Computeractive - 2 December 2026';
const computerSlug = '/computeractive-2-december-2026/';
const actualName = 'bcomputeractive.2.december.2026.b.pdf';
const firstRapid = 'https://rapidgator.net/file/ceaf18dffee7fa2c5b7d521f521e973a/' + actualName + '.html';
const secondRapid = firstRapid.replace('ceaf18dffee7fa2c5b7d521f521e973a', '98b09c34edcef2cdb2c2f22a98795a0d');
const fileQ = 'https://fileq.net/crijknf9hmz7/' + actualName + '.html';
const comment = (title, href) => '<li class="comment"><div id="commentbody-1"><p>' + title +
  '<br>Download<br><a href="' + href + '">PDF</a></p></div></li>';
function computerPage(editorial, comments) {
  return '<main><div class="post-wrapper">' + article(editorial, 'magazines', false, computerSlug)
    .replaceAll('Science &amp; Nature: December 2026', computer)
    + '<ul class="commentList">' + comments + '</ul></div></main>';
}

test('same-edition public FileQ and Rapidgator PDFs work for Computeractive, with editorial mirrors preferred', async () => {
  const comments = comment('<b><b>' + computer + '</b></b>', firstRapid)
    + comment('<strong><br/>=======<br/> ➡ Bcomputeractive.2.December.2026.B<br/>41 MB', secondRapid)
    + comment('Bcomputeractive-<b>2</b>-<b>DECEMBER</b>-2026-b-Pdf', fileQ)
    + comment(computer, firstRapid.replace('.pdf', '.rar'));
  const h = load(computerPage([protectedHref, protectedHref], comments));
  const result = await h.source.resolve({ id: computerSlug });
  assert.equal(result.debridLink, fileQ);
  assert.deepEqual(Array.from(result.debridLinks), [firstRapid, secondRapid]);
  assert.equal(result.fileName, 'Computeractive - 2 December 2026.pdf');
  assert.equal(result.url, undefined);
  assert.match((await h.source.getBookDetails(computerSlug)).description, /FileQ and Rapidgator/);
  assert.ok(h.urls.every(url => url === 'https://post.rlsbb.to' + computerSlug));
  const preferred = await load(computerPage([protectedHref, up], comments)).source.resolve({ id: computerSlug });
  assert.equal(preferred.debridLink, up);
  assert.equal(preferred.debridLinks.length, 0);
});

test('both the comment heading and public PDF filename must match the whole edition', async () => {
  const comments = comment(computer.replace('2 December', '12 December'), firstRapid)
    + comment(computer, firstRapid.replace('2.december', '12.december'))
    + comment(computer, firstRapid.replace(actualName, 'computeractive.pdf'))
    + comment(computer, fileQ.replace('fileq.net/', 'fileq.net.fake.example/'))
    + comment(computer, fileQ.replace('.pdf', '.pdf.exe'))
    + comment(computer, firstRapid.replace('.pdf', '.bonus.pdf'))
    + '<li><p>' + computer + '<br/><a href="' + fileQ + '">advertisement</a></p></li>';
  const { source } = load(computerPage([protectedHref], comments));
  assert.match((await source.getBookDetails(computerSlug)).description, /Search Downloads/);
  await assert.rejects(() => source.resolve({ id: computerSlug }), /Search Downloads/);
});

function listed(links, count, slug) {
  return article(links, 'magazines', true, slug).replace('</article>',
    (count === undefined ? '' : '<span class="postComments"><a>' + count + ' Comments</a></span>') + '</article>');
}
const nextPage = '<nav class="pagination"><a class="next page-numbers" href="/page/2/">Next</a></nav>';

test('search and discovery retain issues for metadata without extra requests for host availability', async () => {
  const pages = [
    '<main>' + listed([protectedHref], 0, '/protected/') + nextPage + '</main>',
    '<main>' + listed([protectedHref], 4, '/may-have-mirrors/') + listed([], 0, '/truncated/')
      + listed([protectedHref, up], 0, '/mixed/') + listed([protectedHref], undefined, '/unknown/') + nextPage + '</main>',
    '<main>' + listed([rg], 0, '/next-real-issue/') + '</main>'
  ];
  const { source, urls } = load(url => pages[Number(/\/page\/(\d+)/.exec(url)?.[1] || 1) - 1]);
  for (const fn of [n => source.search('Science', n), n => source.getDiscoverItems('latest', n)]) {
    assert.deepEqual(Array.from(await fn(1), item => item.id), ['/protected/']);
    assert.deepEqual(Array.from(await fn(2), item => item.id), ['/may-have-mirrors/', '/truncated/', '/mixed/', '/unknown/']);
    assert.deepEqual(Array.from(await fn(3), item => item.id), ['/next-real-issue/']);
  }
  assert.equal(urls.length, 6);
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
