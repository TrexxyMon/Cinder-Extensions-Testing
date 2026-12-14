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
const parser = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(app, 'src/extensions/HTMLParser.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
}).outputText, { exports: parser, require: appRequire });

const origin = 'https://xoxocomic.com';
const series = '/comic/red-and-blue';
const issue = series + '/issue-2';
const script = fs.readFileSync(path.join(root, 'xoxocomic.js'), 'utf8');
function load(doc, imageType = 'image/jpeg') {
  const calls = [];
  const context = { cinder: { parseHTML: parser.parseHTML, fetch: async (url, opts) => {
    calls.push({ url, opts });
    if (opts.method === 'HEAD') return { status: 200, headers: { 'Content-Type': imageType } };
    return { status: 200, data: typeof doc === 'function' ? doc(url) : doc };
  } } };
  vm.runInNewContext(script, context);
  return { source: context.__cinderExport, calls };
}

const card = '<h3><a href="' + origin + series + '">Red &amp; Blue</a></h3>' +
  '<img src="data:image/png;base64,x" data-original="/images/series/cover.jpg">';
const grid = '<div class="items"><figure>' + card + '</figure><figure>' + card + '</figure></div>';
test('search uses the first page, encodes terms, keeps series only and reads lazy covers', async () => {
  const { source, calls } = load(grid);
  assert.equal((await source.search(' ')).length, 0);
  const a = await source.search('Red & Blue', 0);
  assert.equal(a.length, 1);
  assert.equal(a[0].id, series);
  assert.equal(a[0].title, 'Red & Blue');
  assert.equal(a[0].cover, origin + '/images/series/cover.jpg');
  await source.search('Red & Blue', 2);
  assert.equal(calls[0].url, origin + '/search-comic?keyword=Red%20%26%20Blue');
  assert.equal(calls[1].url, calls[0].url + '&page=2');
  assert.equal((await load('<div class="items"><h2>Not Found!</h2></div>').source.search('nothing')).length, 0);
  await assert.rejects(load('<h1>Unexpected response</h1>').source.search('comic'), /listings/);
});

test('discovery handles the popular grid and daily update rows', async () => {
  const { source, calls } = load(url => url.includes('comic-update')
    ? '<div class="list-chapter"><li class="row">' + card + '</li></div>' : grid);
  assert.equal((await source.getDiscoverItems('popular', 1))[0].id, series);
  assert.equal((await source.getDiscoverItems('latest', 2))[0].id, series);
  assert.deepEqual(calls.map(c => c.url), [origin + '/hot-comic', origin + '/comic-update?page=2']);
});

test('loads metadata and follows issue pagination without mixing in recommendations', async () => {
  const chapter = i => '<li class="row"><div class="chapter"><a href="' + series + '/issue-' + i +
    '">Red &amp; Blue Issue #' + i + '</a></div><div class="col-xs-3">02/04/2025</div></li>';
  const detail = '<h1 class="title-detail">Red &amp; Blue Comic</h1><div class="detail-info">' +
    '<li class="author"><p class="col-xs-8">Example</p></li><div class="kind"><a>Action</a></div></div>' +
    '<div class="detail-content"><p>Story.</p></div>';
  const { source } = load(url => detail + '<div class="list-chapter">' +
    (url.endsWith('?page=2') ? chapter(2) + chapter(1) :
      chapter(3) + chapter(2) + '<ul class="pagination"><a rel="next" href="red-and-blue?page=2">2</a></ul>') +
    '</div>' + chapter(4));
  const info = await source.getMangaDetails(series);
  assert.equal(info.title, 'Red & Blue');
  assert.equal(info.author, 'Example');
  assert.equal(info.genres[0], 'Action');
  assert.equal(info.description, 'Story.');
  const chapters = await source.getChapters(series);
  assert.deepEqual(Array.from(chapters, c => c.chapterNumber), [1, 2, 3]);
  assert.equal(chapters[1].dateUploaded, '2025-02-04');
});

const image = n => '<div class="page-chapter"><img data-original="' + origin + issue + '/77/' + n + '.jpg"></div>';
const reader = '<img src="/ad.jpg"><div class="reading-detail">' + image(1) + image(2) + '</div>';
test('returns full reader pages in order with the issue referer and probes only the opening image', async () => {
  const { source, calls } = load(reader);
  const pages = await source.getPages(issue);
  assert.deepEqual(Array.from(pages, p => p.url), [origin + issue + '/77/1.jpg', origin + issue + '/77/2.jpg']);
  assert.equal(pages[0].headers.Referer, origin + issue + '/all');
  assert.equal(calls[0].url, pages[0].headers.Referer);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].opts.method, 'HEAD');
  await assert.rejects(load(reader, 'text/html; charset=UTF-8').source.getPages(issue), /first image/);
  await assert.rejects(load(reader.replace(origin + issue + '/77/2.jpg', 'https://other.test/2.jpg')).source.getPages(issue), /missing an image/);
});

test('rejects unrelated URLs and traversal before making requests', async () => {
  const { source, calls } = load('');
  await assert.rejects(source.getMangaDetails('https://other.test' + series), /valid/);
  await assert.rejects(source.getPages(series + '/..'), /valid/);
  await assert.rejects(source.getChapters('//other.test' + series), /valid/);
  assert.equal(calls.length, 0);
});
