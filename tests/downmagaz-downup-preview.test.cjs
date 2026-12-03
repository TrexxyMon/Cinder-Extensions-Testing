const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { test, afterEach } = require('node:test');

const root = path.resolve(__dirname, '..');
const app = process.env.CINDER_APP || [path.resolve(root, '../cinder'), path.resolve(root, '../..')]
  .find(dir => fs.existsSync(path.join(dir, 'src/extensions/HTMLParser.ts')));
if (!app) throw new Error('Set CINDER_APP to the Cinder checkout to test its real HTML parser.');
const appRequire = createRequire(path.join(app, 'package.json'));
const ts = appRequire('typescript');
const parser = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(app, 'src/extensions/HTMLParser.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports: parser.exports, require: appRequire });
const script = fs.readFileSync(process.env.DOWNMAGAZ_SOURCE || path.join(root, 'downmagaz_downup_preview.js'), 'utf8');
const page = 'https://downmagaz.net/comics_magazine/487698-commando-no-6000.html';
const shortcut = 'https://dwp.la/d/hLZ';
const canonical = 'https://downup.me/ct75flrfkwsa/Commando_-_No._6000_downmagaz.net.pdf.html';
const fileName = 'Commando - No. 6000_downmagaz.net.pdf';
const formCanonical = 'https://downup.me/ct75flrfkwsa/' + encodeURIComponent(fileName) + '.html';
// Reduced from the live Commando 6000 Downup page, November 14, 2026.
// Both free and premium forms have empty actions; the file identity is in inputs.
function downloadForm({ action = '', id = 'ct75flrfkwsa', name = fileName, op = 'download1' } = {}) {
  return '<form method="POST"' + (action === null ? '' : ' action="' + action + '"') + '>'
    + '<input type="hidden" name="op" value="' + op + '">'
    + '<input type="hidden" name="id" value="' + id + '">'
    + '<input type="hidden" name="fname" value="' + name + '">'
    + '<button name="method_free" value="1">Free Download</button></form>';
}
const item = Object.freeze({ title: 'Commando', url: page, extra: Object.freeze({ articleUrl: page }) });
const ok = (data, extra = {}) => ({ status: 200, data, headers: {}, ...extra });
const article = (links = [shortcut]) => '<html><head><meta property="og:title" content="Commando - No. 6000"></head>'
  + '<body><div class="fullstory"><div class="full-text">'
  + links.map(url => '<a href="' + url + '">Download</a>').join('') + '</div></div></body></html>';
const plain = value => JSON.parse(JSON.stringify(value));

function load(options = {}) {
  const calls = [];
  const cinder = {
    parseHTML: parser.exports.parseHTML,
    store: options.store,
    normalizeText: value => String(value || '').trim(),
    resolveUrl: (url, base) => new URL(url, base).href,
    fetch: async (url, request) => {
      calls.push({ url, request });
      if (url === page) return ok(article(options.links));
      return options.host ? options.host(url, request) : ok('', { url: canonical });
    },
    fetchBrowser: async () => { throw Error('No browser work expected'); },
    verifyWebsite: options.verifyWebsite,
    features: { websiteVerification: !!options.verifyWebsite },
    log() {}, warn() {},
  };
  const context = vm.createContext({ cinder });
  vm.runInContext(script, context);
  return { source: context.__cinderExport, calls };
}

test('Commando 6000 resolves the shortcut with GET and sends the actual file page first', async () => {
  const h = load({ links: ['https://nfile.cc/jR70nbvQ', shortcut], host: (url, request) => {
    assert.equal(url, shortcut);
    assert.equal(request.method, 'GET');
    assert.equal(request.headers.Referer, page);
    assert.equal(request.timeout, 8000);
    return ok('', { url: canonical });
  } });
  const result = await h.source.resolve(item);
  assert.equal(result.debridLink, canonical);
  assert.deepEqual(plain(result.debridLinks), [canonical, shortcut]);
  assert.equal(result.debridProvider, 'debridlink');
  assert.equal(result.fileName, 'Commando - No. 6000.pdf');
  assert.equal(result.url, undefined, 'A .pdf.html landing page is not a PDF download');
  assert.deepEqual(h.calls.map(call => call.url), [page, shortcut]);
  assert.equal(item.title, 'Commando');
});

test('old clients without a final response URL use the matching download forms', async () => {
  const forms = '<form method="POST" action="' + canonical + '"></form>';
  const h = load({ host: () => ok(forms + forms) });
  assert.equal((await h.source.resolve(item)).debridLink, canonical);
  assert.equal(h.calls.length, 2);
});

for (const [label, url] of [['missing', undefined], ['original shortcut', shortcut]]) {
  test('actual empty-action form resolves when final URL is ' + label, async () => {
    const forms = downloadForm() + downloadForm().replace(/method_free/g, 'method_premium');
    const h = load({ host: () => ok(forms, { url }) });
    const result = await h.source.resolve(item);
    assert.equal(result.debridLink, formCanonical);
    assert.deepEqual(plain(result.debridLinks), [formCanonical, shortcut]);
    assert.equal(result.url, undefined);
    assert.equal(result.fileName, 'Commando - No. 6000.pdf');
    assert.equal(h.calls.length, 2, 'No form submission, HEAD probe, or extra request');
    assert.equal(h.calls[1].request.method, 'GET');
  });
}

for (const action of [null, '.', './', '/ct75flrfkwsa/Commando.pdf.html']) {
  test('accepts a download form with omitted or relative action: ' + action, async () => {
    const h = load({ host: () => ok(downloadForm({ action })) });
    const result = await h.source.resolve(item);
    assert.match(result.debridLink, /^https:\/\/downup\.me\/ct75flrfkwsa\//);
    assert.equal(result.url, undefined);
  });
}

test('keeps non-PDF filenames discoverable from the recovered form URL', async () => {
  const h = load({ host: () => ok(downloadForm({ name: 'Issue & special.cbz' })) });
  const result = await h.source.resolve(item);
  assert.equal(result.debridLink, 'https://downup.me/ct75flrfkwsa/Issue%20%26%20special.cbz.html');
  assert.equal(result.fileName, 'Commando - No. 6000.cbz');
});

test('treats absolute-action and empty-action forms for the same file as one candidate', async () => {
  const h = load({ host: () => ok(downloadForm({ action: canonical }) + downloadForm()) });
  assert.equal((await h.source.resolve(item)).debridLink, canonical);
});

for (const [label, data] of [
  ['unrelated login form', downloadForm({ op: 'login' })],
  ['malformed file id', downloadForm({ id: '../not-a-file' })],
  ['unrelated form target', downloadForm({ action: 'https://other.example/upload' })],
  ['different form file IDs', downloadForm() + downloadForm({ id: 'abcdefghijkl' })],
  ['conflicting action and input IDs', downloadForm({ action: canonical, id: 'abcdefghijkl' })],
  ['file inputs outside a form', '<input name="op" value="download1"><input name="id" value="ct75flrfkwsa">'],
]) {
  test('does not infer a file URL from ' + label, async () => {
    const h = load({ host: () => ok(data) });
    assert.equal((await h.source.resolve(item)).debridLink, shortcut);
  });
}

test('canonical URL already present in the article is not duplicated', async () => {
  const h = load({ links: [shortcut, canonical] });
  assert.deepEqual(plain((await h.source.resolve(item)).debridLinks), [canonical, shortcut]);
});

test('a shortcut file landing page ending in .pdf still goes through Debrid-Link', async () => {
  const landing = canonical.replace(/\.html$/, '');
  const h = load({ host: () => ok('<html>Download options</html>', {
    url: landing, headers: { 'content-type': 'text/html' },
  }) });
  const result = await h.source.resolve(item);
  assert.equal(result.debridLink, landing);
  assert.equal(result.url, undefined);
  assert.equal(h.calls.length, 2);
});

for (const [label, response] of [
  ['homepage', ok('<html>Home</html>', { url: 'https://downup.me/' })],
  ['login page', ok('', { url: 'https://downup.me/login' })],
  ['HTTP failure', { status: 503, data: '', url: canonical }],
  ['network failure', { status: 0, data: '' }],
  ['lookalike host', ok('', { url: canonical.replace('downup.me', 'downup.me.example') })],
  ['untrusted redirect with a file form', ok('<form action="' + canonical + '"></form>', { url: 'https://other.example/' })],
  ['ambiguous forms', ok('<form action="' + canonical + '"></form><form action="https://downup.me/abcdefghijkl/Other.pdf.html"></form>')],
  ['only non-file forms', ok('<form action="https://downup.me/login"></form>')],
]) {
  test('retains the original shortcut after ' + label + ' without a HEAD retry', async () => {
    const h = load({ host: () => response });
    const result = await h.source.resolve(item);
    assert.equal(result.debridLink, shortcut);
    assert.deepEqual(plain(result.debridLinks), [shortcut]);
    assert.equal(result.url, undefined);
    assert.equal(h.calls.length, 2);
  });
}

test('a thrown shortcut timeout preserves provider fallback', async () => {
  const h = load({ host: () => { throw Error('Timed out'); } });
  assert.equal((await h.source.resolve(item)).debridLink, shortcut);
  assert.equal(h.calls.length, 2);
});

test('existing full Downup links keep their current route with no shortcut request', async () => {
  const h = load({ links: [canonical], host: (url, request) => {
    assert.equal(url, canonical);
    assert.equal(request.method, 'HEAD');
    return ok('', { headers: { 'content-type': 'text/html' } });
  } });
  const result = await h.source.resolve(item);
  assert.equal(result.debridLink, canonical);
  assert.deepEqual(plain(result.debridLinks), [canonical]);
  assert.equal(result.url, undefined);
  assert.equal(h.calls.length, 2);
});

test('direct file links do not acquire an extra network request', async () => {
  const direct = 'https://files.example/issue.pdf?key=fixture';
  const h = load({ links: [direct] });
  const result = await h.source.resolve(item);
  assert.equal(result.url, direct);
  assert.equal(h.calls.length, 1);
});

test('an HTTP error with PDF headers is not treated as a direct file', async () => {
  const h = load({ links: ['https://files.example/download'], host: () => ({
    status: 404, data: '', headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename=error.pdf' },
  }) });
  assert.equal((await h.source.resolve(item)).url, undefined);
});

test('Downup ranking matches the hostname, not a substring in another URL', () => {
  const h = load();
  const noise = ['https://downup.me.example/ad', 'https://other.example/downup.me', 'https://dwp.la.example/d/test'];
  assert.deepEqual(plain(h.source._debridLinkCandidates([...noise, shortcut])), [shortcut]);
});

const preference = value => ({ get: async key => {
  assert.equal(key, 'download_service');
  return value;
} });

test('Download Service offers all three accounts and defaults to the existing Debrid-Link route', async () => {
  const setting = load().source.getSettings()[0];
  assert.equal(setting.id, 'download_service');
  assert.equal(setting.type, 'select');
  assert.equal(setting.defaultValue, 'debridlink');
  assert.deepEqual(Array.from(setting.options, o => o.value).sort(), ['debridlink', 'downup', 'premiumize']);
  for (const value of [null, 'debridlink', 'unrecognized']) {
    const result = await load({store: preference(value)}).source.resolve(item);
    assert.equal(result.debridProvider, 'debridlink');
    assert.deepEqual(plain(result.debridLinks), [canonical, shortcut]);
  }
});

test('Premiumize receives only the canonical file, even with an alternative NovaFile link', async () => {
  const h = load({store: preference('premiumize'), links: ['https://nfile.cc/example', shortcut]});
  const result = await h.source.resolve(item);
  assert.equal(result.debridProvider, 'premiumize');
  assert.equal(result.debridLink, canonical);
  assert.deepEqual(plain(result.debridLinks), [canonical]);
  assert.equal(result.fileName, 'Commando - No. 6000.pdf');
  assert.equal(result.url, undefined);
  assert.deepEqual(h.calls.map(c => c.url), [page, shortcut]);
});

test('Premiumize gets an existing canonical link with no extra probes, even with a preceding shortcut', async () => {
  const h = load({store: preference('premiumize'), links: [shortcut, canonical]});
  assert.deepEqual(plain((await h.source.resolve(item)).debridLinks), [canonical]);
  assert.deepEqual(h.calls.map(c => c.url), [page]);
});

test('Premiumize tries the next shortcut if the first one fails and recovers its file from the form', async () => {
  const second = 'https://dwp.la/d/beta';
  const h = load({store: preference('premiumize'), links: [shortcut, second],
    host: url => url === shortcut ? ok('', { url: 'https://downup.me/' }) : ok(downloadForm())});
  assert.deepEqual(plain((await h.source.resolve(item)).debridLinks), [formCanonical]);
  assert.deepEqual(h.calls.map(c => c.url), [page, shortcut, second]);
});

test('unresolved shortcuts cannot reach Premiumize', async () => {
  const h = load({store: preference('premiumize'), host: () => ok('', {url: 'https://downup.me/'})});
  await assert.rejects(h.source.resolve(item), /resolve a DownUp file link for Premiumize/);
});

test('Premiumize preserves a direct PDF but does not send an unrelated HTML file host to the provider', async () => {
  const direct = 'https://files.example/issue.pdf';
  const h = load({store: preference('premiumize'), links: [direct]});
  assert.deepEqual(plain(await h.source.resolve(item)), {url: direct, fileName: 'Commando - No. 6000.pdf'});
  assert.equal(h.calls.length, 1);
  const unknown = load({store: preference('premiumize'), links: ['https://nfile.cc/abcdefgh'],
    host: () => ok('', {headers: {'content-type': 'text/html'}})});
  await assert.rejects(unknown.source.resolve(item), /no DownUp link available for Premiumize/);
});

const attachmentName = 'Commando_-_No._6000_downmagaz.net.pdf';
const signedAttachment = 'https://files.downup.me/d/example/' + attachmentName;
const readyAnchor = (url, name = attachmentName) =>
  '<a download="' + name + '" href="' + url + '">Download</a>';
const filePageResponse = () => ok('', {url: canonical, headers: {'content-type': 'text/html'}});
const pdfResponse = url => ok('', {url, headers: {'content-type': 'application/pdf'}});
function htmlPage(url, request, html = downloadForm()) {
  assert.equal(url, canonical);
  assert.ok(['GET', 'HEAD'].includes(request.method));
  if (request.method === 'GET') assert.equal(request.headers.Range, 'bytes=0-196607');
  const result = filePageResponse();
  if (request.method === 'GET') result.data = html;
  return result;
}
// Every direct-mode resolve below uses the same guard, including failures.
// Count the call even if downstream code catches the assertion.
let downloadWindowRequests = 0;
afterEach(() => {
  const count = downloadWindowRequests;
  downloadWindowRequests = 0;
  assert.equal(count, 0, 'tapping Download must never open the verification window');
});
const personal = (options = {}) => load({
  store: preference('downup'), links: [canonical], ...options,
  verifyWebsite: async () => {
    downloadWindowRequests++;
    assert.fail('unexpected interactive verification');
  },
});

function assertPersonalDownload(result, expectedUrl) {
  assert.equal(result.url, expectedUrl);
  assert.equal(result.fileName, 'Commando - No. 6000.pdf');
  if (new URL(expectedUrl).origin === new URL(canonical).origin) {
    assert.equal(result.downloadRequest?.useBrowser, true, 'the canonical file can require its browser session');
  } else {
    assert.ok(!result.downloadRequest?.useBrowser, 'send the user-issued CDN attachment to the native downloader once');
  }
  assert.equal(result.downloadRequest?.method || 'GET', 'GET');
  assert.equal(result.downloadRequest?.body, undefined);
  for (const hint of ['debridLink', 'debridLinks', 'debridProvider']) {
    assert.equal(result[hint], undefined, hint + ' must not divert a personal download');
  }
  for (const key of Object.keys(result.headers || {})) {
    assert.doesNotMatch(key, /^(cookie|authorization)$/i);
  }
}

test('HEAD redirected to the exact issue on the DownUp file host uses the returned file URL once', async () => {
  const h = personal({host: () => pdfResponse(signedAttachment)});
  assertPersonalDownload(await h.source.resolve(item), signedAttachment);
  assert.deepEqual(h.calls.slice(1).map(c => [c.url, c.request.method]), [[canonical, 'HEAD']]);
});

test('HEAD redirected to a different named PDF on the DownUp file host cannot queue it', async () => {
  const h = personal({host: () => pdfResponse('https://files.downup.me/files/Other.pdf')});
  await assert.rejects(h.source.resolve(item), /direct download link/i);
  assert.deepEqual(h.calls.slice(1).map(c => c.request.method), ['HEAD']);
});

test('DownUp credentials are entered on its own HTTPS sign-in page in Cinder', () => {
  const settings = personal().source.getSettings();
  assert.ok(settings.some(s => s.type === 'webview' && s.url === 'https://downup.me/login/'));
  assert.ok(settings.every(s => s.type !== 'password'));
});

test('a DownUp shortcut with an account-served PDF queues a direct browser download', async () => {
  const h = personal({links: [shortcut], host: (url, req) => {
    if (url === shortcut && req.method === 'GET') return ok('', {url: canonical});
    assert.equal(url, canonical);
    assert.equal(req.method, 'HEAD');
    return pdfResponse(canonical);
  }});
  assertPersonalDownload(await h.source.resolve(item), canonical);
  assert.deepEqual(h.calls.map(c => c.url), [page, shortcut, canonical]);
});

test('a ready attachment on the first-party host retains its session for the actual download', async () => {
  const attachment = 'https://downup.me/d/example/' + attachmentName;
  const h = personal({host: (url, req) => htmlPage(url, req, readyAnchor(attachment))});
  assertPersonalDownload(await h.source.resolve(item), attachment);
  assert.deepEqual(h.calls.slice(1).map(c => [c.url, c.request.method]), [[canonical, 'HEAD'], [canonical, 'GET']]);
});

test('an existing session with a ready link skips the file window and leaves the transfer for the downloader', async () => {
  const h = personal({host: (url, req) => htmlPage(url, req, readyAnchor(signedAttachment))});
  assertPersonalDownload(await h.source.resolve(item), signedAttachment);
  assert.deepEqual(h.calls.slice(1).map(c => [c.url, c.request.method]), [[canonical, 'HEAD'], [canonical, 'GET']]);
});

test('www and filename encoding redirects preserve the issue ID and resolve relative attachments on the final host', async () => {
  const finalPage = formCanonical.replace('://downup.me/', '://www.downup.me/');
  const relative = '/d/example/' + attachmentName;
  const h = personal({host: (url, req) => ({...htmlPage(url, req, readyAnchor(relative)), url: finalPage})});
  const result = await h.source.resolve(item);
  assert.equal(result.url, new URL(relative, finalPage).href);
  assert.equal(result.downloadRequest?.useBrowser, true, 'relative attachment should retain the first-party session');
  assert.equal(result.fileName, 'Commando - No. 6000.pdf');
  assert.deepEqual(h.calls.slice(1).map(c => c.request.method), ['HEAD', 'GET']);
});

const wrongIdPage = canonical.replace('ct75flrfkwsa', '123456789abc');
for (const [stage, methods] of [['HEAD', ['HEAD']], ['GET', ['HEAD', 'GET']]]) {
  test('a different file ID after ' + stage + ' cannot authorize a matching filename', async () => {
    const h = personal({host: (url, req) => ({
      ...htmlPage(url, req, readyAnchor(signedAttachment)), url: req.method === stage ? wrongIdPage : canonical,
    })});
    await assert.rejects(h.source.resolve(item), /file|issue|link/i);
    assert.deepEqual(h.calls.slice(1).map(c => c.request.method), methods);
  });
}

test('a different issue page declaring the right PDF filename and MIME type cannot pass the HEAD check', async () => {
  const h = personal({host: () => ok('', {
    url: wrongIdPage, headers: {'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="' + attachmentName + '"'},
  })});
  await assert.rejects(h.source.resolve(item), /file|issue|link/i);
  assert.deepEqual(h.calls.slice(1).map(c => c.request.method), ['HEAD']);
});

test('a redirect to the DownUp login gives the sign-in action without another request', async () => {
  const h = personal({host: () => ({...filePageResponse(), url: 'https://downup.me/login/?from=file'})});
  await assert.rejects(h.source.resolve(item), /sign[ -]?in|log[ -]?in/i);
  assert.deepEqual(h.calls.slice(1).map(c => c.request.method), ['HEAD']);
});

for (const [status, message] of [
  [401, /sign[ -]?in|log[ -]?in/i],
  [403, /403|forbidden|denied|blocked|verification/i],
  [429, /limit|quota|wait/i],
  [509, /limit|quota|wait/i],
]) {
  test('HTTP ' + status + ' reports the denial after HEAD without another request', async () => {
    const h = personal({host: () => ({...filePageResponse(), status})});
    await assert.rejects(h.source.resolve(item), message);
    assert.deepEqual(h.calls.slice(1).map(c => c.request.method), ['HEAD']);
  });
}

test('HTTP 403 on a previously allowed file page stops on the first failed GET', async () => {
  const h = personal({host: (url, req) => req.method === 'HEAD'
    ? filePageResponse()
    : {...filePageResponse(), status: 403}});
  await assert.rejects(h.source.resolve(item), /403|forbidden|denied|blocked|verification/i);
  assert.deepEqual(h.calls.slice(1).map(c => [c.url, c.request.method]), [[canonical, 'HEAD'], [canonical, 'GET']]);
});

test('cancelling during the account HEAD check stops immediately', async () => {
  const h = personal({host: () => { throw Object.assign(new Error('Cancelled'), {name: 'AbortError'}); }});
  await assert.rejects(h.source.resolve(item), /cancel/i);
  assert.deepEqual(h.calls.slice(1).map(c => c.request.method), ['HEAD']);
});

for (const [label, html, message] of [
  ['a login form', '<form action="/login/"><input name="password" type="password"></form>', /sign[ -]?in|log[ -]?in/i],
  ['the premium submit button', downloadForm().replace('method_free', 'method_premium'), /premium|direct (?:file|download|link)|requires interaction|website|debrid/i],
  ['a page without file links', '<p>No files</p>', /file|link|attachment/i],
  ['a lookalike host', readyAnchor(signedAttachment.replace('files.downup.me', 'files.downup.me.example'))],
  ['an insecure link', readyAnchor(signedAttachment.replace('https:', 'http:'))],
  ['a URL with embedded account data', readyAnchor(signedAttachment.replace('files.downup.me', 'user:secret@files.downup.me'))],
  ['a different magazine issue', readyAnchor(signedAttachment.replace(attachmentName, 'Other.pdf'), 'Other.pdf')],
  ['a different file disguised with the expected download name', readyAnchor(signedAttachment.replace(attachmentName, 'Other.pdf'))],
  ['the same HTML file page', readyAnchor(canonical)],
]) {
  test('an account resolve stops on ' + label + ' without reloading the file page', async () => {
    const h = personal({host: (url, req) => htmlPage(url, req, html)});
    await assert.rejects(h.source.resolve(item), message || /file|link|attachment/i);
    assert.deepEqual(h.calls.slice(1).map(c => [c.url, c.request.method]), [[canonical, 'HEAD'], [canonical, 'GET']]);
  });
}

test('an unavailable DownUp file cannot download an HTTP error as a PDF', async () => {
  const h = personal({host: url => ({...pdfResponse(url), status: 404})});
  await assert.rejects(h.source.resolve(item));
});

test('DownUp account selection does not submit credentials or a different host to debrid', async () => {
  const h = personal({links: ['https://files.example/unsupported'], host: () => {
    throw new Error('Unexpected request');
  }});
  await assert.rejects(h.source.resolve(item));
  assert.deepEqual(h.calls.map(c => c.url), [page]);
});

function onePagePdf() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] /Resources << >> >>',
  ];
  let text = '%PDF-1.4\n';
  const offsets = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(text.length);
    text += (index + 1) + ' 0 obj\n' + object + '\nendobj\n';
  }
  const xref = text.length;
  text += 'xref\n0 4\n0000000000 65535 f \n'
    + offsets.map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('')
    + 'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return Buffer.from(text, 'ascii');
}

test('a previously authorized account hands one complete PDF to Cinder without a verification window', {timeout: 10000}, async t => {
  const pdf = onePagePdf();
  const issuePath = new URL(canonical).pathname;
  const attachmentPath = new URL(signedAttachment).pathname;
  const loginCookie = 'fixture_session=local-test';
  let issued = false;
  let downloads = 0;
  let signedIn = false;
  let sessionCookie = '';
  const server = http.createServer((req, res) => {
    res.setHeader('Connection', 'close');
    res.setHeader('Content-Type', 'text/html');
    if (req.url === '/login/' && req.method === 'POST') {
      signedIn = true;
      res.setHeader('Set-Cookie', loginCookie + '; Path=/; HttpOnly');
      return res.end('Fixture account signed in');
    }
    if (req.url === issuePath) {
      if (!signedIn || req.headers.cookie !== loginCookie) {
        return res.end('<form action="/login/"><input type="password"></form>');
      }
      if (req.method === 'POST') {
        issued = true;
        return res.end(readyAnchor(signedAttachment));
      }
      return res.end(issued ? readyAnchor(signedAttachment) : downloadForm().replace('method_free', 'method_premium'));
    }
    if (req.url === attachmentPath && !req.headers.cookie && issued && downloads === 0) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Length', pdf.length);
      if (req.method === 'HEAD') return res.end();
      if (req.method === 'GET') {
        downloads++;
        return res.end(pdf);
      }
    }
    res.writeHead(410);
    res.end('Unavailable');
  });
  server.headersTimeout = 3000;
  server.requestTimeout = 3000;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  const localBase = 'http://127.0.0.1:' + server.address().port;
  const fetchLocal = async (url, options = {}) => {
    const target = new URL(url);
    assert.ok(target.origin === 'https://downup.me' || target.origin === 'https://files.downup.me');
    // Model a host-only WebView cookie. Never send it to the fixture file host.
    const headers = new Headers(options.headers);
    if (sessionCookie && target.origin === 'https://downup.me') headers.set('Cookie', sessionCookie);
    return fetch(localBase + target.pathname + target.search, {
      ...options, headers, redirect: 'manual', signal: AbortSignal.timeout(3000),
    });
  };
  const resolver = personal({
    host: async (url, options) => {
      assert.ok(['HEAD', 'GET'].includes(options.method));
      if (options.method === 'GET') assert.equal(options.headers.Range, 'bytes=0-196607');
      const res = await fetchLocal(url, options);
      return {status: res.status, url, headers: Object.fromEntries(res.headers), data: await res.text()};
    },
  });
  await assert.rejects(resolver.source.resolve(item), /sign[ -]?in|log[ -]?in/i);
  assert.equal(issued, false);
  const login = await fetchLocal('https://downup.me/login/', {method: 'POST'});
  sessionCookie = login.headers.get('set-cookie').split(';')[0];
  await login.text();
  // This first-party action happens before Download. The resolver only reads
  // the resulting authorized page, and never submits account or issue forms.
  const approval = await fetchLocal(canonical, {method: 'POST'});
  assert.equal(approval.status, 200);
  await approval.text();
  const result = await resolver.source.resolve(item);
  assertPersonalDownload(result, signedAttachment);
  assert.equal(downloads, 0, 'Resolving must leave the one-use link intact');

  // Exercise the direct GET over HTTP. Reuse Cinder's stream writer to check every byte.
  function loadAppModule(relativePath, imports) {
    const code = ts.transpileModule(fs.readFileSync(path.join(app, relativePath), 'utf8'), {
      compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020},
    }).outputText;
    const exports = {};
    vm.runInNewContext(code, {exports, require: imports, URL, AbortController, setTimeout, clearTimeout});
    return exports;
  }
  const browser = loadAppModule('src/extensions/browser.ts', appRequire);
  const transport = loadAppModule('src/downloads/browserAttachment.ts', name => {
    assert.equal(name, '../extensions/browser');
    return browser;
  });
  const timer = transport.startBrowserAttachmentTimeout();
  try {
    const response = await fetchLocal(result.url, {method: result.downloadRequest?.method || 'GET',
      headers: result.headers, credentials: 'omit'});
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'application/pdf');
    const chunks = [];
    let closed = false;
    const size = await transport.writeBrowserAttachment(response, () => ({
      writeBytes: bytes => chunks.push(Buffer.from(bytes)),
      close: () => { closed = true; },
    }), timer);
    assert.equal(size, pdf.length);
    assert.deepEqual(Buffer.concat(chunks), pdf);
    assert.equal(closed, true);
    assert.equal(downloads, 1);
  } finally {
    timer.close();
  }
});
