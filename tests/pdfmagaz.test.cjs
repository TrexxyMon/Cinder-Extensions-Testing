const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { test } = require('node:test');

const root = path.resolve(__dirname, '..');
const app = process.env.CINDER_APP || [path.resolve(root, '../cinder'), path.resolve(root, '../..')]
  .find(dir => fs.existsSync(path.join(dir, 'src/extensions/HTMLParser.ts')));
if (!app) throw new Error('Set CINDER_APP to a Cinder checkout to run the extension tests.');
const appRequire = createRequire(path.join(app, 'package.json'));
const ts = appRequire('typescript');
const parser = { exports: {} };
const parserSource = fs.readFileSync(path.join(app, 'src/extensions/HTMLParser.ts'), 'utf8');
vm.runInNewContext(ts.transpileModule(parserSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports: parser.exports, require: appRequire });
const script = fs.readFileSync(path.join(root, 'pdfmagaz.js'), 'utf8');

const base = 'https://pdfmagaz.in';
const issuePath = '/03283520-test-issue/';
const issueTitle = 'Test & Technology - December 2025';
const cover = base + '/wp-content/uploads/2025/12/test-issue.jpg';
const nova = 'https://nfile.cc/9j7O68bj';
const nitro = 'https://nitro.download/view/8CAF1BE27E314D3';

function load(html, options = {}) {
  const requests = [];
  const cinder = {
    parseHTML: parser.exports.parseHTML,
    store: { get: async key => options.settings?.[key] ?? null },
    fetch: async (url, init) => {
      requests.push({ url, method: init?.method || 'GET' });
      if (init?.method === 'HEAD' && options.head) return options.head(url);
      return { status: 200, data: html };
    },
    log() {},
    warn() {},
  };
  if (!options.legacy) cinder.resolveUrl = (value, baseUrl) => new URL(value, baseUrl).href;
  const context = vm.createContext({ cinder });
  vm.runInContext(script, context);
  return { source: context.__cinderExport, requests };
}

function card(href, title) {
  return '<div class="mag_item"><p><a href="' + href + '"><span></span><img src="' + cover
    + '" alt="' + title + '"></a></p><p><a href="' + href + '">' + title
    + '</a></p><p>Views: <strong>7</strong></p><p>Date: <strong>December 1, 2025</strong></p></div>';
}
const encodedTitle = 'Test &amp; Technology - December 2025';
const popularPath = '/01153312-popular-issue/';
const listing = '<div class="content_wrapper"><div class="content_block"><div class="content_corner">'
  + '<h1>Most recent magazines in pdf</h1><div class="mag_item_wrapper">'
  + card(issuePath, encodedTitle) + card(issuePath, encodedTitle) + card('/category/art/', 'Art')
  + card('https://example.org' + issuePath, 'Outside source') + '</div>'
  + '<h2>Most popular issues</h2><p class="p_text">Popular issues</p><div class="mag_item_wrapper">'
  + card(popularPath, 'Popular Issue') + '</div></div></div></div>';

function detail(mirrors, green = nova) {
  const links = mirrors.map(url => '<a class="dw" href="' + url
    + '"><div class="download"><span>via <strong>Download</strong></span></div></a>').join('');
  return '<html><head><meta property="og:image" content="' + cover + '"></head><body>'
    + '<div class="content_wrapper"><div class="content_block"><div class="content_corner"><h1>'
    + encodedTitle + '</h1><p class="mag_date">December 1, 2025</p>'
    + '<div class="mag_screens"><div><img src="' + cover + '">'
    + (green ? '<a class="dw_green" href="' + green + '"><img src="/wp-content/themes/pdfin/layout/images/pdf-green.png"></a>' : '')
    + '</div></div>'
    + '<div class="mag_details"><ul><li>Language: <strong><a href="/language/english/">English</a></strong></li>'
    + '<li>Pages: <strong>88</strong></li><li>Format: <strong>PDF</strong></li><li>Size: <strong>12.5Mb</strong></li>'
    + '<li>Category: <a rel="category tag" href="/category/computers/">Computers</a></li></ul>'
    + links + '</div><div class="related"><a class="dw" href="https://nfile.cc/Other123">Other issue</a></div>'
    + '</div></div></div></body></html>';
}

function issueId(item) {
  return new URL(item.id, base).pathname;
}

function assertSiteRequest(request) {
  const url = new URL(request.url);
  assert.equal(request.method.toUpperCase(), 'GET');
  assert.equal(url.protocol, 'https:');
  assert.match(url.hostname, /^(?:www\.)?pdfmagaz\.in$/);
  return url;
}

function assertNitro(url) {
  const actual = new URL(url);
  assert.match(actual.hostname, /^(?:www\.)?(?:nitroflare\.com|nitro\.download)$/);
  assert.equal(actual.protocol, 'https:');
  assert.equal(actual.pathname, new URL(nitro).pathname);
}

test('first search uses the root query and returns distinct issue cards from the source', async () => {
  const { source, requests } = load(listing);
  const results = await source.search('Test & Technology', 1);
  assert.equal(requests.length, 1);
  const url = assertSiteRequest(requests[0]);
  assert.equal(url.pathname, '/');
  assert.equal(url.searchParams.get('s'), 'Test & Technology');
  const first = results[0];
  assert.equal(first.title, issueTitle);
  assert.equal(issueId(first), issuePath);
  assert.equal(new URL(first.cover).pathname, new URL(cover).pathname);
  assert.equal(results.filter(item => issueId(item) === issuePath).length, 1);
  assert.ok(results.every(item => item.title !== 'Outside source' && item.title !== 'Art'));
});

test('second search page escapes the full query as one WordPress search path', async () => {
  const { source, requests } = load(listing);
  await source.search('Design & Art', 2);
  assert.equal(requests.length, 1);
  const url = assertSiteRequest(requests[0]);
  assert.equal(decodeURIComponent(url.pathname.replace(/\+/g, '%20')), '/search/Design & Art/page/2/');
});

test('latest and popular use their distinct homepage shelves, and only latest paginates', async () => {
  const { source, requests } = load(listing);
  const sections = await source.getDiscoverSections();
  for (const id of ['latest', 'popular']) assert.ok(sections.some(section => section.id === id));
  const latest = await source.getDiscoverItems('latest', 1);
  assert.deepEqual(Array.from(latest, issueId), [issuePath]);
  const popular = await source.getDiscoverItems('popular', 1);
  assert.deepEqual(Array.from(popular, issueId), [popularPath]);
  assert.ok(requests.length > 0);
  for (const request of requests) assert.ok(['/', '/start/'].includes(assertSiteRequest(request).pathname));
  assert.equal((await source.getDiscoverItems('popular', 2)).length, 0);
  await source.getDiscoverItems('latest', 2);
  assert.equal(assertSiteRequest(requests.at(-1)).pathname, '/page/2/');
});

test('issue details use the actual cover and issue metadata', async () => {
  const { source, requests } = load(detail([nova]));
  const book = await source.getBookDetails(issuePath);
  assert.equal(book.title, issueTitle);
  assert.equal(issueId(book), issuePath);
  assert.equal(new URL(book.cover).pathname, new URL(cover).pathname);
  assert.equal(book.language, 'English');
  const metadata = [book.description, book.format, book.size].filter(Boolean).join(' ');
  assert.match(metadata, /pdf/i);
  assert.match(metadata, /12\.5\s*mb/i);
  assert.equal(requests.length, 1);
  assert.equal(assertSiteRequest(requests[0]).pathname, issuePath);
});

function assertOnlyNova(resolved, expected = nova) {
  assert.equal(resolved.debridLink, expected);
  assert.equal(resolved.debridProvider, undefined);
  assert.equal(resolved.url, undefined);
  const candidates = [resolved.debridLink, ...(resolved.debridLinks || [])];
  assert.equal(new Set(candidates).size, candidates.length);
  for (const url of candidates) assert.match(new URL(url).hostname, /^(?:www\.)?(?:nfile\.cc|novafile\.(?:org|com))$/);
}

function assertRealDebridOnly(resolved) {
  assertNitro(resolved.debridLink);
  assert.equal(resolved.debridProvider, 'realdebrid');
  assert.equal(resolved.url, undefined);
  for (const alt of resolved.debridLinks || []) assertNitro(alt);
}

test('NovaFile wins in either mirror order and NitroFlare never enters unpinned candidates', async () => {
  for (const mirrors of [[nova, nitro, nitro], [nitro, nova, nova]]) {
    const { source, requests } = load(detail(mirrors.concat('https://example.org/advert'), null));
    const resolved = await source.resolve({ id: issuePath, title: 'Stale title' });
    assertOnlyNova(resolved);
    assert.match(resolved.fileName, /\.pdf$/i);
    assert.equal(assertSiteRequest(requests[0]).pathname, issuePath);
    assert.ok(requests.slice(1).every(request => request.url === nova && request.method === 'HEAD'));
  }
});

test('an issue without NovaFile uses only NitroFlare pinned to Real-Debrid', async () => {
  for (const legacy of [false, true]) {
    const { source, requests } = load(detail([nitro, nitro], null), { legacy });
    assertRealDebridOnly(await source.resolve({ id: issuePath }));
    assert.equal(requests.length, 1);
  }
});

test('a 404 or 410 for every offered NovaFile source permits the Real-Debrid-only mirror', async () => {
  const second = 'https://nfile.cc/xx1234ab';
  for (const status of [404, 410]) {
    for (const finalUrl of [undefined, 'https://novafile.org/8k01c45zoem4']) {
      const { source, requests } = load(detail([nova, nitro, second]), {
        head: () => ({ status, url: finalUrl }),
      });
      assertRealDebridOnly(await source.resolve({ id: issuePath }));
      assert.deepEqual(new Set(requests.slice(1).map(r => r.url)), new Set([nova, second]));
      assert.ok(requests.slice(1).every(request => request.method === 'HEAD'));
    }
  }
});

test('an available second NovaFile survives a confirmed dead first link', async () => {
  const second = 'https://nfile.cc/xx1234ab';
  const { source } = load(detail([nova, nitro, second]), {
    head: url => ({ status: url === nova ? 410 : 200, url }),
  });
  const resolved = await source.resolve({ id: issuePath });
  assertOnlyNova(resolved, second);
  assert.ok(!(resolved.debridLinks || []).includes(nova));
});

test('temporary failures and unrelated redirects preserve NovaFile instead of switching providers', async () => {
  for (const head of [
    () => ({ status: 403 }),
    () => ({ status: 503, url: nova }),
    () => ({ status: 404, url: 'https://example.org/temporary-error' }),
    () => { throw Error('Timeout'); },
  ]) {
    const { source } = load(detail([nova, nitro]), { head });
    assertOnlyNova(await source.resolve({ id: issuePath }));
  }
});

test('opting into a Real-Debrid retry only changes issues that offer a NitroFlare mirror', async () => {
  for (const legacy of [false, true]) {
    const options = { legacy, settings: { realdebridMirror: 'true' } };
    const mixed = load(detail([nova, nitro]), options);
    assertRealDebridOnly(await mixed.source.resolve({ id: issuePath }));
    assert.equal(mixed.requests.length, 1);
    const novaOnly = load(detail([nova]), options);
    assertOnlyNova(await novaOnly.source.resolve({ id: issuePath }));
  }
});

test('trusted NovaFile shortcut redirects retain the original URL for provider fallback', async () => {
  const canonical = 'https://novafile.org/8k01c45zoem4';
  for (const status of [200, 403]) {
    const { source, requests } = load(detail([nova]), { head: () => ({ status, url: canonical }) });
    const resolved = await source.resolve({ id: issuePath });
    assert.equal(resolved.debridLink, canonical);
    assert.deepEqual(Array.from(resolved.debridLinks || []), [nova]);
    assert.ok(!resolved.url && !resolved.debridProvider);
    assert.equal(assertSiteRequest(requests[0]).pathname, issuePath);
    assert.deepEqual(requests.slice(1), [{ url: nova, method: 'HEAD' }]);
  }
});

test('untrusted redirects and unavailable shortcuts retain the original NovaFile host link', async () => {
  for (const head of [() => ({ status: 200, url: 'https://example.org/login' }), () => { throw Error('Timeout'); }]) {
    const { source, requests } = load(detail([nova]), { head });
    const resolved = await source.resolve({ id: issuePath });
    assert.equal(resolved.debridLink, nova);
    assert.ok(!resolved.url && !resolved.debridProvider);
    assert.deepEqual(requests.slice(1), [{ url: nova, method: 'HEAD' }]);
  }
});

test('NovaFile-only issues resolve on legacy bridge through the primary debridLink field', async () => {
  const { source, requests } = load(detail([nova]), { legacy: true });
  const resolved = await source.resolve({ url: base + issuePath });
  assert.equal(resolved.debridLink, nova);
  assert.ok(!resolved.url && !resolved.debridProvider);
  assert.match(resolved.fileName, /\.pdf$/i);
  assert.equal(assertSiteRequest(requests[0]).pathname, issuePath);
  assert.ok(requests.slice(1).every(request => request.url === nova && request.method === 'HEAD'));
});

test('invalid issue IDs never trigger a fetch', async () => {
  const { source, requests } = load(detail([nova]));
  for (const id of ['https://pdfmagaz.in.example.org' + issuePath, '//example.org' + issuePath,
    'https://pdfmagaz.in@example.org' + issuePath, '/category/computers/', 'javascript:void(0)']) {
    await assert.rejects(() => source.resolve({ id }));
  }
  assert.equal(requests.length, 0);
});

test('an issue with only unrelated links or untrusted host lookalikes cannot download', async () => {
  const { source, requests } = load(detail([
    'https://nfile.cc.example.org/Ab12345', 'https://nitro.download@example.org/view/8CAF1BE27E314D3',
    'javascript:void(0)', 'https://example.org/unrelated.pdf',
  ], 'https://example.org/promo'));
  await assert.rejects(() => source.resolve({ id: issuePath }));
  assert.equal(requests.length, 1);
  assert.equal(assertSiteRequest(requests[0]).pathname, issuePath);
});
