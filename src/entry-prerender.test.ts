import { afterEach, describe, expect, it, vi } from 'vitest';
import { JSDOM } from 'jsdom';
import { renderPage, sitePages } from './entry-prerender';
import { updatesFeed, type UpdateArticle } from './lib/Updates';
import { articlePath, docEntries } from './lib/sitePaths';
import { setPageSnapshot } from './lib/PageSnapshot';
import Data, { NetworkName } from './lib/Data';
import { defaultBasicsRecord } from './interfaces/IBasicsRecord';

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

  it.each([
    { path: '/mainnet', marketPrice: 1, displayedPrice: '$1.00', offset: '-20%' },
    { path: '/testnet', marketPrice: 1.5, displayedPrice: '$1.50', offset: '+20%' },
  ])('renders APY returns and a lower price table on $path', async ({ path, marketPrice, displayedPrice, offset }) => {
    vi.spyOn(Data, 'snapshot').mockReturnValue({
      ...defaultBasicsRecord,
      miningAPR: 10,
      miningAPY: 12.3,
      vaultingAPR: 20,
      vaultingAPY: 23.4,
      bitcoinAPR: 30,
      bitcoinAPY: 34.5,
      bondsAPR: 40,
      bondsAPY: 45.6,
      usdTargetForArgon: 1.25,
      usdForArgon: marketPrice,
      usdForArgonot: 0.5,
    });
    const result = await renderPage(path, '2026-12-01T18:00:00Z');
    const document = new JSDOM(result.html).window.document;
    const cards = [...document.querySelectorAll('[StatWrapper]')];
    for (const [label, value] of [
      ['Current Mining APY', '12.3%'],
      ['Current Vaulting APY', '23.4%'],
      ['Current Bitcoin Liquids APY', '34.5%'],
      ['Current Argon Bonds APY', '45.6%'],
    ]) {
      const card = cards.find(element => element.querySelector('label')?.textContent === label);
      expect(card?.querySelector('span')?.textContent?.trim()).toBe(value);
    }
    expect([...document.querySelectorAll('label')].some(label => /APR|Price Per Argon/.test(label.textContent ?? ''))).toBe(false);
    const prices = document.querySelector('table[aria-labelledby="network-pricing-heading"]');
    expect([...prices!.querySelectorAll('thead th')].map(cell => cell.textContent)).toEqual([
      'Network', 'Argon Target Price', 'Argon Market Price', 'Off Target', 'Argonot Price',
    ]);
    expect([...prices!.querySelectorAll('tbody td')].map(cell => cell.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Argon Target Price$1.25', `Argon Market Price${displayedPrice}`, `Off Target${offset}`, 'Argonot Price$0.50',
    ]);
    expect(prices?.querySelector('tbody th')?.textContent).toBe('Ethereum');
    const lastStatistic = cards.find(element => element.querySelector('label')?.textContent === 'Active Mining Seats');
    expect(lastStatistic!.compareDocumentPosition(prices!) & 4).toBe(4);
    const deprecated = [...document.querySelectorAll('th')].find(cell => cell.textContent?.includes('Deprecated Addresses'));
    expect(prices!.compareDocumentPosition(deprecated!) & 4).toBe(4);
  });

  it.each([
    { value: 0, displayed: '0%' },
    { value: null, displayed: '---%' },
    { value: 1e100, displayed: '9,999+%' },
  ])('renders APY $value as $displayed', async ({ value, displayed }) => {
    vi.spyOn(Data, 'snapshot').mockReturnValue({
      ...defaultBasicsRecord,
      miningAPY: value,
      vaultingAPY: value,
      bitcoinAPY: value,
      bondsAPY: value,
    });
    const result = await renderPage('/mainnet', '2026-12-01T18:00:00Z');
    const document = new JSDOM(result.html).window.document;
    const returns = [...document.querySelectorAll('[StatWrapper]')]
      .filter(element => element.querySelector('label')?.textContent?.endsWith('APY'));
    expect(returns).toHaveLength(4);
    expect(returns.map(element => element.querySelector('span')?.textContent?.trim())).toEqual(Array(4).fill(displayed));
    expect(document.querySelector('table[aria-labelledby="network-pricing-heading"]')?.textContent).not.toMatch(/NaN|Infinity/);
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
