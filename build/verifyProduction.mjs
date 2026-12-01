import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const fragment = JSON.parse(readFileSync(new URL('../.do/site-ingress.json', import.meta.url), 'utf8'));
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf',
};

// Model the proposed exact ingress rules and static error document.
// This server is only for local verification, not production hosting.
export function createProductionPreview(directory = resolve('dist-production'), { failData = false } = {}) {
  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      if (failData && url.pathname.startsWith('/data/')) {
        response.writeHead(503);
        response.end();
        return;
      }
      const rule = fragment.ingress.rules.find(item => item.match.path.exact === url.pathname);
      if (rule?.redirect) {
        response.writeHead(rule.redirect.redirect_code, { Location: rule.redirect.uri });
        response.end();
        return;
      }

      const pathname = rule?.component?.rewrite ?? decodeURIComponent(url.pathname);
      let file = resolve(directory, `.${pathname}`);
      if (file !== directory && !file.startsWith(`${directory}${sep}`)) {
        response.writeHead(404);
        response.end();
        return;
      }

      let status = 200;
      try {
        if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html');
        if (!(await stat(file)).isFile()) throw new Error('Missing file');
      } catch {
        status = 404;
        file = resolve(directory, '404.html');
      }

      const body = await readFile(file);
      response.writeHead(status, { 'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream' });
      response.end(body);
    } catch (error) {
      response.writeHead(500);
      response.end(String(error));
    }
  });
}

export async function verifyProduction(origin) {
  const routeResponse = await fetch(`${origin}/site-routes.json`);
  assert.equal(routeResponse.status, 200);
  const { pages } = await routeResponse.json();
  const feedResponse = await fetch(`${origin}/data/updates.json`);
  const feed = await feedResponse.json();
  const checkedAssets = new Set();
  let prerendered = 0;

  for (const page of pages) {
    const response = await fetch(`${origin}${page.path}`, { redirect: 'manual' });
    assert.equal(response.status, 200, `Direct GET failed: ${page.path}`);
    const document = new JSDOM(await response.text()).window.document;
    assert.equal(document.head.querySelectorAll('title').length, 1, page.path);
    if (page.clientOnly) {
      assert.match(document.querySelector('meta[name="robots"]')?.content ?? '', /noindex/);
      assert.equal(document.querySelector('link[rel="canonical"]'), null);
    } else {
      prerendered++;
      assert.ok(document.querySelector('#app[data-prerendered] h1')?.textContent.trim(), `Missing H1: ${page.path}`);
      assert.ok(document.querySelector('meta[name="description"]')?.content, `Missing description: ${page.path}`);
      const article = feed.items.find(item => page.path === `/updates/${item.id}`);
      const expectedCanonical = article?.url ?? `https://argon.network${page.canonicalPath}`;
      assert.equal(document.querySelector('link[rel="canonical"]')?.href, expectedCanonical, page.path);
      assert.equal(document.querySelector('meta[name="robots"]'), null, page.path);
      assert.equal(document.querySelectorAll('link[rel="canonical"]').length, 1, page.path);
      if (article) {
        assert.equal(document.querySelector('article h1')?.textContent.trim(), article.title);
        const expectedBody = new JSDOM(article.contentHtml).window.document.body.textContent.replace(/\s+/g, ' ').trim();
        const actualBody = document.querySelector('.ArticleBody')?.textContent.replace(/\s+/g, ' ').trim();
        assert.equal(actualBody, expectedBody, `Incomplete article: ${page.path}`);
      }
      if (page.path === '/why-its-better') {
        assert.equal(document.title, 'The Better Stablecoin | Argon');
        assert.equal(document.querySelector('h1')?.textContent.trim(), 'The Better Stablecoin');
        assert.match(document.querySelector('#app').textContent, /Argon is the only stablecoin in production/);
        const text = document.querySelector('#app').textContent.replace(/\s+/g, ' ');
        for (const copy of ['Protected From Inflation', 'Insulated From The Collapse of Fiat', 'Immune From Crypto Death Spirals']) {
          assert.ok(text.includes(copy), `Missing explainer copy: ${copy}`);
        }
      }
      if (page.path === '/') {
        assert.ok(document.querySelector('a[href="/why-its-better"]'), 'Missing homepage explainer link');
      }
    }

    for (const element of document.querySelectorAll('link[rel="stylesheet"], img[src]')) {
      const value = element.getAttribute(element.tagName === 'LINK' ? 'href' : 'src');
      if (!value || /^(?:https?:|data:)/.test(value)) continue;
      assert.ok(!value.startsWith('/src/'), `Development asset URL: ${value}`);
      const url = new URL(value, `${origin}${page.path}`);
      if (checkedAssets.has(url.href)) continue;
      checkedAssets.add(url.href);
      const asset = await fetch(url);
      assert.equal(asset.status, 200, `Missing asset on ${page.path}: ${value}`);
      assert.match(asset.headers.get('content-type') ?? '', element.tagName === 'LINK' ? /text\/css/ : /image\//);
      await asset.arrayBuffer();
    }

    if (page.path !== '/') {
      const alternate = await fetch(`${origin}${page.path}/`, { redirect: 'manual' });
      if (page.path === '/why-its-better') {
        assert.equal(alternate.status, 301);
        assert.equal(alternate.headers.get('location'), '/why-its-better');
      } else {
        assert.equal(alternate.status, 200, `Slash form failed: ${page.path}/`);
        const alternateDocument = new JSDOM(await alternate.text()).window.document;
        assert.equal(alternateDocument.querySelector('link[rel="canonical"]')?.href,
          document.querySelector('link[rel="canonical"]')?.href);
      }
    }
  }

  for (const path of ['/secret-plan', '/secret-plan/']) {
    const alias = await fetch(`${origin}${path}`, { redirect: 'manual' });
    assert.equal(alias.status, 301);
    assert.equal(alias.headers.get('location'), '/launch-plan');
  }
  for (const path of ['/__unknown_test', '/__unknown_test/', '/docs/unknown', '/docs/unknown/',
    '/updates/__unknown_article', '/updates/__unknown_article/', '/why-its-better/unknown', '/why-its-betterish']) {
    const unknown = await fetch(`${origin}${path}`, { redirect: 'manual' });
    assert.equal(unknown.status, 404, `Unknown URL must return 404: ${path}`);
    const document = new JSDOM(await unknown.text()).window.document;
    assert.equal(document.querySelector('h1')?.textContent.trim(), 'Page Not Found');
    assert.match(document.querySelector('meta[name="robots"]')?.content ?? '', /noindex/);
  }
  console.log(`PASS: ${pages.length} known routes return 200; ${prerendered} contain initial HTML, headings, descriptions, and canonical tags.`);
  console.log(`PASS: ${feed.items.length} articles contain their full bodies and retain their original canonical URLs.`);
  console.log(`PASS: ${checkedAssets.size} local styles/images are available; slash variants use the chosen canonical policy.`);
  console.log('PASS: explainer and legacy launch-plan redirects, unknown-URL 404s, and trade noindex. No JavaScript ran.');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createProductionPreview(resolve(process.argv[3] ?? 'dist-production'), {
    failData: process.argv.includes('--fail-data'),
  });
  await new Promise(resolveListening => server.listen(0, '127.0.0.1', resolveListening));
  const origin = `http://127.0.0.1:${server.address().port}`;

  if (process.argv[2] === '--serve') {
    console.log(`Production build preview with proposed DigitalOcean rules: ${origin}`);
  } else {
    try {
      await verifyProduction(origin);
    } finally {
      server.closeAllConnections();
      await new Promise(resolveClosed => server.close(resolveClosed));
    }
  }
}
