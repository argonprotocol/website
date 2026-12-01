import { afterEach, describe, expect, it, vi } from 'vitest';
import { JSDOM } from 'jsdom';
import { renderPage, sitePages } from './entry-prerender';
import { updatesFeed, type UpdateArticle } from './lib/Updates';
import { articlePath, docEntries } from './lib/sitePaths';
import { setPageSnapshot } from './lib/PageSnapshot';
import Data, { NetworkName } from './lib/Data';

const originalFeed = updatesFeed.value;
const article: UpdateArticle = {
  id: 'new-release-build-test',
  title: 'A newly imported article',
  summary: 'New article summary.',
  contentHtml: '<p>New article content with $& and &lt;special&gt; characters.</p>',
  url: 'https://argonnetwork.substack.com/p/new-release-build-test',
  publishedAt: '2026-12-01T18:00:00Z',
  author: 'Argon',
  categories: ['Updates'],
};

afterEach(() => {
  updatesFeed.value = originalFeed;
  setPageSnapshot(undefined);
  vi.restoreAllMocks();
});

describe('public route generation', () => {
  it.each([
    ['/mainnet', NetworkName.mainnet], ['/mainnet/', NetworkName.mainnet],
    ['/testnet', NetworkName.testnet], ['/testnet/', NetworkName.testnet],
  ])('selects the correct network snapshot for %s', async (path, chain) => {
    const snapshot = vi.spyOn(Data, 'snapshot');
    const result = await renderPage(path, '2026-12-01T18:00:00Z');
    const document = new JSDOM(result.html).window.document;
    expect(snapshot).toHaveBeenCalledWith(chain);
    expect(document.querySelector('h1')?.textContent?.trim())
      .toBe(chain === NetworkName.testnet ? 'LIVE ON THE TESTNET' : 'LIVE ON THE MAINNET');
  });

  it('includes every active document and article without including unknown URLs or private invite payloads', () => {
    const paths = sitePages().map(page => page.path);
    for (const doc of docEntries()) expect(paths).toContain(doc.path);
    for (const item of updatesFeed.value.items) expect(paths).toContain(articlePath(item.id));
    expect(paths).toContain('/trade');
    expect(paths).not.toContain('/docs/unknown');
    expect(paths.some(path => path.startsWith('/invite/'))).toBe(false);
  });

  it('renders a newly imported article with its full HTML and original canonical URL', async () => {
    updatesFeed.value = { ...originalFeed, items: [article, ...originalFeed.items] };
    expect(sitePages().some(page => page.path === articlePath(article.id))).toBe(true);
    const result = await renderPage(articlePath(article.id), '2026-12-01T18:00:00Z');
    const body = new JSDOM(result.html).window.document;
    const head = new JSDOM(`<head>${result.head}</head>`).window.document;
    expect(body.querySelector('article h1')?.textContent).toBe(article.title);
    expect(body.querySelector('.ArticleBody')?.textContent).toContain('New article content with $& and <special>');
    expect(head.title).toBe(`${article.title} — Argon`);
    expect(head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(article.url);
  });

  it('rejects duplicate article IDs and unsafe filesystem paths', () => {
    updatesFeed.value = { ...originalFeed, items: [article, article] };
    expect(sitePages).toThrow('Duplicate generated route');
    for (const id of ['..', '../escape', 'a/b', 'a?b', 'a%2Fb', '']) {
      expect(() => articlePath(id)).toThrow('Unsafe article ID');
    }
  });

  it('fails generation for an article with missing content', () => {
    updatesFeed.value = { ...originalFeed, items: [{ ...article, contentHtml: '' }] };
    expect(sitePages).toThrow('Incomplete article');
  });
});
