import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import refreshSubstackUpdates, { parseSubstackFeed, sanitizeArticleHtml } from './fetchSubstackUpdates';

const temporaryDirectories: string[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(new Date('2026-09-10T00:00:00Z'));
});

async function fetchSubstackUpdates(...args: Parameters<typeof refreshSubstackUpdates>) {
  const result = refreshSubstackUpdates(...args);
  let settled = false;
  void result.then(() => { settled = true; }, () => { settled = true; });
  while (!settled) {
    await vi.runOnlyPendingTimersAsync();
    await new Promise(resolve => setImmediate(resolve));
  }
  return result;
}

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await Promise.all(temporaryDirectories.splice(0).map(path => rm(path, { recursive: true })));
});

describe('parseSubstackFeed', () => {
  it('normalizes and sorts every published article', () => {
    const feed = parseSubstackFeed(
      `<?xml version="1.0" encoding="UTF-8"?>
      <rss xmlns:dc="http://purl.org/dc/elements/1.1/" version="2.0">
        <channel>
          <title><![CDATA[Clark & Byrnes]]></title>
          <link>https://example.substack.com</link>
          <item>
            <title><![CDATA[Older Argon update]]></title>
            <description><![CDATA[An <strong>Argon</strong> announcement.]]></description>
            <link>https://example.substack.com/p/older</link>
            <dc:creator>Caleb</dc:creator>
            <pubDate>Mon, 01 Jun 2026 12:00:00 GMT</pubDate>
            <category>Network</category>
            <enclosure url="https://example.com/older.png" type="image/png" />
          </item>
          <item>
            <title>Newest release</title>
            <description>Argon Desktop is available.</description>
            <content:encoded xmlns:content="http://purl.org/rss/1.0/modules/content/"><![CDATA[
              <p>Read the <strong>full release</strong>.</p>
              <script>alert('unsafe')</script>
            ]]></content:encoded>
            <link>https://example.substack.com/p/newest</link>
            <pubDate>Tue, 02 Jun 2026 12:00:00 GMT</pubDate>
          </item>
          <item>
            <title>Ulixee only</title>
            <description>An unrelated project update.</description>
            <link>https://example.substack.com/p/unrelated</link>
            <pubDate>Wed, 03 Jun 2026 12:00:00 GMT</pubDate>
          </item>
        </channel>
      </rss>`,
      new Date('2026-06-04T00:00:00Z'),
    );

    expect(feed.publication).toBe('Clark & Byrnes');
    expect(feed.subscribeUrl).toBe('https://example.substack.com/subscribe');
    expect(feed.generatedAt).toBe('2026-06-04T00:00:00.000Z');
    expect(feed.items.map(item => item.id)).toEqual(['unrelated', 'newest', 'older']);
    expect(feed.items[1].contentHtml).toBe('<p>Read the <strong>full release</strong>.</p>');
    expect(feed.items[2]).toMatchObject({
      summary: 'An Argon announcement.',
      author: 'Caleb',
      imageUrl: 'https://example.com/older.png',
      categories: ['Network'],
    });
  });

  it('rejects feeds without articles', () => {
    expect(() => parseSubstackFeed('<rss><channel /></rss>')).toThrow(
      'The Substack RSS feed did not contain any articles.',
    );
  });

  it('keeps article formatting while removing unsafe markup', () => {
    expect(
      sanitizeArticleHtml(
        '<h2>Heading</h2><p><a href="javascript:alert(1)" onclick="bad()">Link</a></p><iframe src="https://evil.example/embed"></iframe>',
      ),
    ).toBe('<h2>Heading</h2><p><a rel="noopener noreferrer">Link</a></p>');
  });
});

describe('fetchSubstackUpdates', () => {
  it('keeps valid existing data when Substack rejects the refresh', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'argon-substack-'));
    temporaryDirectories.push(directory);
    const outputPath = join(directory, 'updates.json');
    const existingFeed = {
      publication: 'Clark & Byrnes',
      publicationUrl: 'https://argonnetwork.substack.com',
      subscribeUrl: 'https://argonnetwork.substack.com/subscribe',
      generatedAt: '2026-07-22T02:33:36.184Z',
      items: [],
    };
    await writeFile(outputPath, JSON.stringify(existingFeed));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', {
      status: 403,
      statusText: 'Forbidden',
    })));
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(fetchSubstackUpdates('https://example.com/feed', outputPath))
      .resolves.toEqual(existingFeed);
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('keeping existing data'),
      expect.any(Error),
    );
  });

  it('fails when a refresh fails and no existing data is available', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'argon-substack-'));
    temporaryDirectories.push(directory);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network unavailable')));

    await expect(fetchSubstackUpdates(
      'https://example.com/feed',
      join(directory, 'missing.json'),
    )).rejects.toThrow('network unavailable');
  });

  it.each(['json', 'text', 'empty', 'unreadable'])(
    'includes the HTTP status, request path, and available %s error details', async format => {
      const directory = await mkdtemp(join(tmpdir(), 'argon-substack-'));
      temporaryDirectories.push(directory);
      const details = format === 'json'
        ? JSON.stringify({ errors: [{ location: 'query', param: 'offset', value: '0', msg: 'Invalid value' }] })
        : format === 'text' ? 'Invalid archive request' : '';
      const response = new Response(details, { status: 400, statusText: 'Bad Request' });
      if (format === 'unreadable') {
        vi.spyOn(response, 'text').mockRejectedValue(new Error('Body unavailable'));
      }
      vi.stubGlobal('fetch', vi.fn(async (url: URL) => {
        return url.pathname === '/feed' ? new Response(archiveRss) : response;
      }));

      await expect(fetchSubstackUpdates('https://example.com/feed', join(directory, 'updates.json')))
        .rejects.toThrow(`Substack request failed with 400 Bad Request (/api/v1/archive)${details ? `: ${details}` : ''}`);
    },
  );
});

const archiveRss = `<rss><channel><title>Argon Network</title>
  <link>https://example.com</link><item><title>Newest</title>
  <link>https://example.com/p/post-0</link>
  <pubDate>Tue, 02 Jun 2026 12:00:00 GMT</pubDate>
  </item></channel></rss>`;

function mockArchive(failure?: string) {
  return vi.fn(async (input: URL) => {
    const url = new URL(input);
    if (url.pathname === '/feed') return new Response(archiveRss);
    if (url.pathname === '/api/v1/archive') {
      const cursor = url.searchParams.get('cursor');
      if (url.searchParams.has('offset')) return new Response('', { status: 400 });
      if (cursor && failure === 'archive') return new Response('', { status: 503 });
      if (cursor && failure === 'malformed') return Response.json({ error: 'bad response' });
      if (cursor && failure === 'repeated') {
        return Response.json({
          posts: Array.from({ length: 20 }, (_, i) => ({ slug: `post-${i}` })),
          nextCursor: 'another-page',
        });
      }
      const slugs = !cursor
        ? Array.from({ length: 20 }, (_, i) => `post-${i}`)
        : cursor === 'next+page/==' ? ['post-19', 'argon-is-live'] : [];
      return Response.json({
        posts: slugs.map(slug => ({ slug })),
        nextCursor: !cursor || failure === 'repeated cursor' ? 'next+page/==' : null,
      });
    }
    const slug = url.pathname.split('/').at(-1);
    if (slug === 'argon-is-live' && failure === 'article') return new Response('', { status: 404 });
    return Response.json({
      slug,
      title: slug === 'argon-is-live' ? 'Argon Is Live' : 'Release',
      post_date: slug === 'argon-is-live' ? '2025-01-16T01:48:38Z' : '2026-06-02T12:00:00Z',
      canonical_url: `https://example.com/p/${slug}`,
      description: 'An <b>update.</b>',
      body_html: failure === 'content' ? null : '<p>Full article</p><script>bad()</script>',
      publishedBylines: [{ name: 'Caleb' }],
      postTags: [{ name: 'Network' }],
      cover_image: 'https://example.com/image.png',
    });
  });
}

describe('Substack archive refresh', () => {
  it('retains cached articles omitted from both RSS and the archive', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'argon-substack-'));
    temporaryDirectories.push(directory);
    const outputPath = join(directory, 'updates.json');
    const cached = {
      id: 'omitted', title: 'Older article', contentHtml: '<p>Saved content</p>',
      categories: ['Milestones'], publishedAt: '2025-01-01T00:00:00Z',
    };
    await writeFile(outputPath, JSON.stringify({ publication: 'Argon Network', items: [cached] }));
    const fetch = mockArchive();
    vi.stubGlobal('fetch', fetch);
    const result = await fetchSubstackUpdates('https://example.com/feed', outputPath);
    expect(result.items).toHaveLength(22);
    expect(result.items.find(item => item.id === 'omitted')).toEqual(cached);
    expect(fetch.mock.calls.some(([url]) => url.pathname === '/api/v1/posts/omitted')).toBe(false);
  });

  it.each(['unchanged', 'title', 'summary', 'tags', 'wordcount', 'tag order', 'body only', 'missing metadata', 'missing baseline'])(
    'reuses cached content according to archive metadata: %s', async change => {
      const directory = await mkdtemp(join(tmpdir(), 'argon-substack-'));
      temporaryDirectories.push(directory);
      const outputPath = join(directory, 'updates.json');
      const post = {
        slug: 'post-0', title: 'Original title', description: 'Original summary', wordcount: 2,
        postTags: [{ name: 'Milestones' }, { name: 'Deep Dives' }],
        canonical_url: 'https://example.com/p/post-0', post_date: '2026-06-02T12:00:00Z',
        body_html: '<p>Original content</p>',
      };
      let secondRun = false;
      const fetch = vi.fn(async (input: URL) => {
        if (input.pathname === '/feed') return new Response(archiveRss);
        if (input.pathname === '/api/v1/archive') {
          return Response.json({
            posts: [{ ...post, wordcount: secondRun && change === 'missing metadata' ? undefined : post.wordcount }],
            nextCursor: null,
          });
        }
        return Response.json(post);
      });
      vi.stubGlobal('fetch', fetch);
      const initial = await fetchSubstackUpdates('https://example.com/feed', outputPath);
      expect(initial.items[0].archiveMetadata?.wordCount).toBe(2);
      if (change === 'missing baseline') {
        delete initial.items[0].archiveMetadata;
        await writeFile(outputPath, JSON.stringify(initial));
      }
      if (change === 'title') post.title = 'Changed title';
      if (change === 'summary') post.description = 'Changed summary';
      if (change === 'tags') post.postTags = [{ name: 'Releases' }];
      if (change === 'wordcount') post.wordcount = 3;
      if (change === 'tag order') post.postTags.reverse();
      post.body_html = '<p>Updated content</p>';
      secondRun = true;
      fetch.mockClear();
      const result = await fetchSubstackUpdates('https://example.com/feed', outputPath);
      const shouldReload = ['title', 'summary', 'tags', 'wordcount', 'missing baseline'].includes(change);
      const articleRequests = fetch.mock.calls.filter(([url]) => url.pathname.startsWith('/api/v1/posts/'));
      expect(articleRequests).toHaveLength(shouldReload ? 1 : 0);
      expect(result.items[0].contentHtml).toBe(shouldReload ? '<p>Updated content</p>' : '<p>Original content</p>');
      expect(JSON.parse(await readFile(outputPath, 'utf8'))).toEqual(result);
    },
  );

  it.each(['seconds', 'date', 'missing', 'invalid'])(
    'paces requests and recovers from an article rate limit with %s Retry-After', async mode => {
      const directory = await mkdtemp(join(tmpdir(), 'argon-substack-'));
      temporaryDirectories.push(directory);
      const requestTimes: number[] = [];
      const articleTimes: number[] = [];
      const archiveFetch = mockArchive();
      vi.stubGlobal('fetch', vi.fn(async (input: URL) => {
        requestTimes.push(Date.now());
        if (input.pathname === '/api/v1/posts/post-0') {
          articleTimes.push(Date.now());
          if (articleTimes.length <= 2) {
            const retryAfter = mode === 'seconds' ? '7'
              : mode === 'date' ? new Date(Date.now() + 7_000).toUTCString()
              : mode === 'invalid' ? 'invalid' : undefined;
            return new Response('', {
              status: 429,
              headers: retryAfter ? { 'Retry-After': retryAfter } : {},
            });
          }
        }
        return archiveFetch(input);
      }));
      const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const feed = await fetchSubstackUpdates('https://example.com/feed', join(directory, 'updates.json'));
      expect(feed.items).toHaveLength(21);
      expect(articleTimes).toHaveLength(3);
      expect(articleTimes[1] - articleTimes[0]).toBeGreaterThanOrEqual(mode === 'seconds' || mode === 'date' ? 7_000 : 5_000);
      expect(articleTimes[2] - articleTimes[1]).toBeGreaterThanOrEqual(mode === 'seconds' || mode === 'date' ? 7_000 : 10_000);
      expect(requestTimes.slice(1).every((time, i) => time - requestTimes[i] >= 1_000)).toBe(true);
      expect(warning).toHaveBeenCalledTimes(2);
    },
  );

  it('stops after three retries and leaves the saved file untouched', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'argon-substack-'));
    temporaryDirectories.push(directory);
    const outputPath = join(directory, 'updates.json');
    const existing = { publication: 'Argon Network', items: [{ id: 'saved' }] };
    const saved = JSON.stringify(existing);
    await writeFile(outputPath, saved);
    const fetch = vi.fn(async () => new Response('', { status: 429, statusText: 'Too Many Requests' }));
    vi.stubGlobal('fetch', fetch);
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await expect(fetchSubstackUpdates('https://example.com/feed', outputPath)).resolves.toEqual(existing);
    expect(fetch).toHaveBeenCalledTimes(5);
    expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ hostname: 'api.rss2json.com' }), expect.anything());
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('retry 3/3 in 20 seconds'));
    expect(await readFile(outputPath, 'utf8')).toBe(saved);
  });

  it.each([false, true])('fetches RSS-only articles and preserves saved data on failure: %s', async failArticle => {
    const directory = await mkdtemp(join(tmpdir(), 'argon-substack-'));
    temporaryDirectories.push(directory);
    const outputPath = join(directory, 'updates.json');
    const existing = { publication: 'Argon Network', items: [{ id: 'saved' }] };
    const saved = JSON.stringify(existing);
    await writeFile(outputPath, saved);
    const archiveFetch = mockArchive();
    const fetch = vi.fn(async (input: URL) => {
      const url = new URL(input);
      if (url.pathname === '/feed') {
        return new Response(archiveRss.replace('</channel>', `<item>
          <title>RSS-only article</title><link>https://example.com/p/rss-only</link>
          <pubDate>Wed, 03 Jun 2026 12:00:00 GMT</pubDate>
          <category>Old tag</category></item></channel>`));
      }
      if (url.pathname === '/api/v1/posts/rss-only' && failArticle) {
        return new Response('', { status: 503 });
      }
      return archiveFetch(input);
    });
    vi.stubGlobal('fetch', fetch);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const feed = await fetchSubstackUpdates('https://example.com/feed', outputPath);
    if (failArticle) {
      expect(feed).toEqual(existing);
      expect(await readFile(outputPath, 'utf8')).toBe(saved);
    } else {
      expect(feed.items).toHaveLength(22);
      expect(feed.items.find(item => item.id === 'rss-only')).toMatchObject({
        contentHtml: '<p>Full article</p>', categories: ['Network'],
      });
      expect(JSON.parse(await readFile(outputPath, 'utf8'))).toEqual(feed);
    }
    const paths = fetch.mock.calls.map(([url]) => new URL(url).pathname);
    expect(paths.filter(path => path === '/api/v1/posts/post-0')).toHaveLength(1);
    expect(paths.filter(path => path === '/api/v1/posts/rss-only')).toHaveLength(1);
  });

  it('paginates past RSS, deduplicates posts, and fetches sanitized full content', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'argon-substack-'));
    temporaryDirectories.push(directory);
    const outputPath = join(directory, 'updates.json');
    const fetch = mockArchive();
    vi.stubGlobal('fetch', fetch);
    const feed = await fetchSubstackUpdates('https://example.com/feed', outputPath);
    expect(feed.items).toHaveLength(21);
    expect(feed.items.at(-1)).toMatchObject({
      id: 'argon-is-live', title: 'Argon Is Live', author: 'Caleb',
      summary: 'An update.', categories: ['Network'],
      imageUrl: 'https://example.com/image.png', contentHtml: '<p>Full article</p>',
    });
    const urls = fetch.mock.calls.map(([url]) => new URL(url));
    const archiveUrls = urls.filter(url => url.pathname === '/api/v1/archive');
    expect(archiveUrls.map(url => url.searchParams.get('cursor'))).toEqual([null, 'next+page/==']);
    expect(archiveUrls.every(url => !url.searchParams.has('offset'))).toBe(true);
    expect(urls.filter(url => url.pathname === '/api/v1/posts/post-19')).toHaveLength(1);
    expect(JSON.parse(await readFile(outputPath, 'utf8'))).toEqual(feed);
  });

  it.each([null, undefined, ''])('stops after a full final page with nextCursor=%s', async nextCursor => {
    const directory = await mkdtemp(join(tmpdir(), 'argon-substack-'));
    temporaryDirectories.push(directory);
    const archiveFetch = mockArchive();
    const fetch = vi.fn(async (url: URL) => {
      const response = await archiveFetch(url);
      if (url.pathname !== '/api/v1/archive') return response;
      const page = await response.json();
      return Response.json({ posts: page.posts, nextCursor });
    });
    vi.stubGlobal('fetch', fetch);

    const feed = await fetchSubstackUpdates('https://example.com/feed', join(directory, 'updates.json'));
    expect(feed.items).toHaveLength(20);
    expect(fetch.mock.calls.filter(([url]) => url.pathname === '/api/v1/archive')).toHaveLength(1);
  });

  it.each([
    { name: 'null', page: null, error: 'Invalid Substack archive response.' },
    { name: 'an array', page: [], error: 'Invalid Substack archive response.' },
    { name: 'invalid posts', page: { posts: {} }, error: 'Invalid Substack archive response.' },
    { name: 'an invalid cursor', page: { posts: [], nextCursor: 20 }, error: 'Invalid Substack archive cursor.' },
    { name: 'a missing slug', page: { posts: [{}] }, error: 'Substack archive post is missing its slug.' },
    { name: 'an empty continuation page', page: { posts: [], nextCursor: 'next' }, error: 'Substack archive pagination made no progress.' },
    { name: 'an empty archive', page: { posts: [], nextCursor: null }, error: 'Substack archive did not contain any articles.' },
  ])('keeps saved data when the archive response is $name', async ({ page, error }) => {
    const directory = await mkdtemp(join(tmpdir(), 'argon-substack-'));
    temporaryDirectories.push(directory);
    const outputPath = join(directory, 'updates.json');
    const existing = { publication: 'Argon Network', items: [{ id: 'saved' }] };
    const saved = JSON.stringify(existing);
    await writeFile(outputPath, saved);
    vi.stubGlobal('fetch', vi.fn(async (url: URL) => {
      return url.pathname === '/feed' ? new Response(archiveRss) : Response.json(page);
    }));
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(fetchSubstackUpdates('https://example.com/feed', outputPath)).resolves.toEqual(existing);
    expect(await readFile(outputPath, 'utf8')).toBe(saved);
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('keeping existing data'),
      expect.objectContaining({ message: error }),
    );
  });

  it.each(['archive', 'article', 'malformed', 'repeated', 'repeated cursor', 'content'])(
    'leaves the saved file untouched on %s failure', async failure => {
      const directory = await mkdtemp(join(tmpdir(), 'argon-substack-'));
      temporaryDirectories.push(directory);
      const outputPath = join(directory, 'updates.json');
      const existing = { publication: 'Argon Network', items: [{ id: 'saved' }] };
      const saved = JSON.stringify(existing);
      await writeFile(outputPath, saved);
      vi.stubGlobal('fetch', mockArchive(failure));
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      await expect(fetchSubstackUpdates('https://example.com/feed', outputPath)).resolves.toEqual(existing);
      expect(await readFile(outputPath, 'utf8')).toBe(saved);
    },
  );
});

const rss2jsonFeed = {
  status: 'ok',
  feed: { url: 'https://example.com/feed', title: 'Argon Network', link: 'https://example.com/' },
  items: [
    {
      title: 'New &amp; complete article', link: 'https://example.com/p/new-article',
      pubDate: '2026-06-03 12:00:00', author: 'Caleb', categories: [], thumbnail: '',
      enclosure: { link: 'https://example.com/cover.png' }, description: 'A <b>new</b> article.',
      content: '<p>Full <strong>article</strong>.</p><script>unsafe()</script><p>Closing paragraph.</p>',
    },
    {
      title: 'Updated release', link: 'https://example.com/p/post-0',
      pubDate: '2026-06-02 12:00:00', author: '', categories: [], thumbnail: '',
      enclosure: { link: 'https://example.com/small.png' }, description: 'New release summary',
      content: '<p>Preview.</p>',
    },
  ],
};

describe('rss2json fallback', () => {
  it.each(['RSS', 'archive'])('merges fresh posts with the full saved archive when %s fails', async failure => {
    const directory = await mkdtemp(join(tmpdir(), 'argon-substack-'));
    temporaryDirectories.push(directory);
    const outputPath = join(directory, 'updates.json');
    const archived = {
      id: 'archived', title: 'An older article', summary: 'Saved summary',
      publishedAt: '2025-01-01T00:00:00Z', url: 'https://example.com/p/archived',
      author: 'Caleb', categories: ['Milestones'], contentHtml: '<p>Saved full article.</p>',
    };
    const cached = {
      ...archived, id: 'post-0', title: 'Original release', author: 'Blake',
      publishedAt: '2026-06-02T12:00:00.123Z', imageUrl: 'https://example.com/full-cover.png',
      archiveMetadata: { title: 'Original release', summary: 'Saved summary', tags: ['Milestones'], wordCount: 10 },
    };
    await writeFile(outputPath, JSON.stringify({ publication: 'Argon Network', items: [archived, cached] }));
    const fetch = vi.fn(async (url: URL) => {
      if (url.hostname === 'api.rss2json.com') {
        expect(url.searchParams.get('rss_url')).toBe('https://example.com/feed');
        return Response.json({ ...rss2jsonFeed, items: [...rss2jsonFeed.items, rss2jsonFeed.items[0]] });
      }
      if (failure === 'archive' && url.pathname === '/feed') return new Response(archiveRss);
      return new Response('Blocked', { status: 403, statusText: 'Forbidden' });
    });
    vi.stubGlobal('fetch', fetch);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const result = await fetchSubstackUpdates('https://example.com/feed', outputPath);

    expect(result.items.map(item => item.id)).toEqual(['new-article', 'post-0', 'archived']);
    expect(result.items[0]).toMatchObject({
      title: 'New & complete article', summary: 'A new article.', author: 'Caleb',
      publishedAt: '2026-06-03T12:00:00.000Z', imageUrl: 'https://example.com/cover.png',
      contentHtml: '<p>Full <strong>article</strong>.</p><p>Closing paragraph.</p>',
    });
    expect(result.items[1]).toMatchObject({
      title: 'Updated release', author: 'Blake', categories: cached.categories,
      publishedAt: cached.publishedAt, imageUrl: cached.imageUrl,
      contentHtml: cached.contentHtml, archiveMetadata: cached.archiveMetadata,
    });
    expect(result.items[2]).toEqual(archived);
    expect(result.subscribeUrl).toBe('https://example.com/subscribe');
    expect(JSON.parse(await readFile(outputPath, 'utf8'))).toEqual(result);
  });

  it('creates a saved feed from rss2json when no archive exists', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'argon-substack-'));
    temporaryDirectories.push(directory);
    vi.stubGlobal('fetch', vi.fn(async (url: URL) => {
      return url.hostname === 'api.rss2json.com' ? Response.json(rss2jsonFeed) : new Response('', { status: 403 });
    }));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const result = await fetchSubstackUpdates('https://example.com/feed', join(directory, 'updates.json'));
    expect(result.items).toHaveLength(2);
    expect(result.generatedAt).toBe('2026-09-10T00:00:00.000Z');
  });

  it.each(['HTTP error', 'API error', 'invalid JSON', 'empty feed', 'different feed', 'foreign article', 'missing content', 'empty content', 'invalid date'])(
    'leaves the saved archive untouched after a fallback %s', async failure => {
      const directory = await mkdtemp(join(tmpdir(), 'argon-substack-'));
      temporaryDirectories.push(directory);
      const outputPath = join(directory, 'updates.json');
      const existing = { publication: 'Argon Network', generatedAt: '2026-01-01T00:00:00Z', items: [{ id: 'saved' }] };
      const saved = JSON.stringify(existing);
      await writeFile(outputPath, saved);
      const data = structuredClone(rss2jsonFeed);
      if (failure === 'API error') data.status = 'error';
      if (failure === 'empty feed') data.items = [];
      if (failure === 'different feed') data.feed.url = 'https://other.example/feed';
      if (failure === 'foreign article') data.items[0].link = 'https://other.example/p/new-article';
      if (failure === 'missing content') (data.items[0] as any).content = undefined;
      if (failure === 'empty content') data.items[0].content = '<script>unsafe()</script>';
      if (failure === 'invalid date') data.items[0].pubDate = 'invalid';
      vi.stubGlobal('fetch', vi.fn(async (url: URL) => {
        if (url.hostname !== 'api.rss2json.com') return new Response('', { status: 403 });
        if (failure === 'HTTP error') return new Response('', { status: 503 });
        if (failure === 'invalid JSON') return new Response('not JSON');
        return Response.json(data);
      }));
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);

      await expect(fetchSubstackUpdates('https://example.com/feed', outputPath)).resolves.toEqual(existing);
      expect(await readFile(outputPath, 'utf8')).toBe(saved);
    },
  );
});
