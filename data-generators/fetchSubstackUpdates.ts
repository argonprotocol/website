import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { XMLParser } from 'fast-xml-parser';
import sanitizeHtml from 'sanitize-html';

const DEFAULT_FEED_URL = 'https://argonnetwork.substack.com/feed';
const OUTPUT_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '../public/data/updates.json');
const REQUEST_HEADERS = {
  Accept: 'application/rss+xml, application/xml;q=0.9, text/xml;q=0.8',
  'User-Agent': 'ArgonNetworkWebsite/1.0 (+https://argon.network)',
};

export interface SubstackUpdate {
  id: string;
  title: string;
  summary: string;
  url: string;
  publishedAt: string;
  author: string;
  imageUrl?: string;
  categories: string[];
  contentHtml: string;
  archiveMetadata?: {
    title: string;
    summary: string;
    tags: string[];
    wordCount: number;
  };
}

export interface SubstackUpdatesFeed {
  publication: string;
  publicationUrl: string;
  subscribeUrl: string;
  generatedAt: string;
  items: SubstackUpdate[];
}

function asArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function text(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (value && typeof value === 'object' && '#text' in value) {
    return text((value as { '#text': unknown })['#text']);
  }
  return '';
}

function stripHtml(value: string): string {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeUrl(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return text(record['@_href'] ?? record['@_url'] ?? record['#text']);
  }
  return '';
}

function itemId(url: string): string {
  return url.split('/').filter(Boolean).at(-1) || url;
}

export function sanitizeArticleHtml(value: string): string {
  return sanitizeHtml(value, {
    allowedTags: [
      'p', 'br', 'hr', 'h2', 'h3', 'h4', 'h5', 'strong', 'b', 'em', 'i', 's',
      'blockquote', 'ul', 'ol', 'li', 'a', 'figure', 'figcaption', 'img', 'pre',
      'code', 'div', 'span', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'iframe',
    ],
    allowedAttributes: {
      a: ['href', 'title', 'rel'],
      img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
      iframe: ['src', 'title', 'width', 'height', 'allow', 'allowfullscreen'],
      ol: ['start'],
      td: ['colspan', 'rowspan'],
      th: ['colspan', 'rowspan', 'scope'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedIframeHostnames: [
      'www.youtube.com',
      'youtube.com',
      'player.vimeo.com',
      'open.spotify.com',
    ],
    exclusiveFilter: frame => frame.tag === 'iframe' && !frame.attribs.src,
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer' }),
      img: sanitizeHtml.simpleTransform('img', { loading: 'lazy' }),
    },
  }).trim();
}

export function parseSubstackFeed(xml: string, generatedAt = new Date()): SubstackUpdatesFeed {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    trimValues: true,
  });
  const parsed = parser.parse(xml) as Record<string, any>;
  const channel = parsed?.rss?.channel;

  if (!channel || !channel.item) {
    throw new Error('The Substack RSS feed did not contain any articles.');
  }

  const publicationUrl = normalizeUrl(channel.link);
  const items = asArray<Record<string, any>>(channel.item)
    .map((item): SubstackUpdate | null => {
      const url = normalizeUrl(item.link || item.guid);
      const title = stripHtml(text(item.title));
      const description = stripHtml(text(item.description));
      const rawContent = text(item['content:encoded']);
      const fullContent = stripHtml(rawContent);
      const categories = asArray(item.category).map(text).filter(Boolean);

      const publishedAt = new Date(text(item.pubDate));
      if (!url || !title || Number.isNaN(publishedAt.valueOf())) return null;

      return {
        id: itemId(url),
        title,
        summary: description || fullContent.slice(0, 220),
        url,
        publishedAt: publishedAt.toISOString(),
        author: text(item['dc:creator']),
        imageUrl: normalizeUrl(item.enclosure) || undefined,
        categories,
        contentHtml: sanitizeArticleHtml(rawContent),
      };
    })
    .filter((item): item is SubstackUpdate => item !== null)
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

  return {
    publication: text(channel.title),
    publicationUrl,
    subscribeUrl: `${publicationUrl.replace(/\/$/, '')}/subscribe`,
    generatedAt: generatedAt.toISOString(),
    items,
  };
}

async function loadExistingFeed(error: unknown, outputPath: string): Promise<SubstackUpdatesFeed> {
  try {
    const feed = JSON.parse(await readFile(outputPath, 'utf8')) as SubstackUpdatesFeed;
    if (!feed.publication || !Array.isArray(feed.items)) {
      throw new Error('Existing Substack data is invalid.');
    }
    console.warn(
      `Unable to refresh the Substack feed; keeping existing data from ${feed.generatedAt}.`,
      error,
    );
    return feed;
  } catch {
    throw error;
  }
}

interface ArchivePost {
  slug: string;
  title: string;
  post_date: string;
  canonical_url: string;
  description?: string;
  subtitle?: string;
  cover_image?: string;
  body_html?: string;
  publishedBylines?: { name: string }[];
  postTags?: { name: string }[];
  wordcount?: number;
}

function archiveMetadata(post: ArchivePost | undefined): SubstackUpdate['archiveMetadata'] {
  if (!post || typeof post.title !== 'string' || !Array.isArray(post.postTags) ||
      typeof post.wordcount !== 'number' || !Number.isFinite(post.wordcount)) return undefined;
  return {
    title: stripHtml(post.title),
    summary: stripHtml(post.description || post.subtitle || ''),
    tags: [...new Set(post.postTags.map(tag => tag.name))].sort(),
    wordCount: post.wordcount,
  };
}

interface RequestTiming {
  nextRequestAt: number;
}

async function requestSubstack(url: URL, accept: string, timing: RequestTiming): Promise<Response> {
  url.searchParams.set('refresh', Date.now().toString());
  for (let attempt = 0; ; attempt++) {
    while (timing.nextRequestAt > Date.now()) {
      await new Promise(resolve => setTimeout(resolve, Math.min(timing.nextRequestAt - Date.now(), 60_000)));
    }
    timing.nextRequestAt = Date.now() + 1_000;
    const response = await fetch(url, {
      headers: { ...REQUEST_HEADERS, Accept: accept },
      signal: AbortSignal.timeout(30_000),
    });
    if (response.status === 429 && attempt < 3) {
      const retryAfter = response.headers.get('Retry-After');
      const retryDelay = retryAfter?.trim()
        ? /^\d+(\.\d+)?$/.test(retryAfter.trim())
          ? Number(retryAfter) * 1_000
          : Date.parse(retryAfter) - Date.now()
        : NaN;
      const backoff = Number.isFinite(retryDelay) && retryDelay >= 0
        ? retryDelay
        : 5_000 * 2 ** attempt;
      timing.nextRequestAt = Math.max(timing.nextRequestAt, Date.now() + backoff);
      await response.body?.cancel();
      console.warn(`Substack rate limit reached; retry ${attempt + 1}/3 in ${Math.ceil((timing.nextRequestAt - Date.now()) / 1_000)} seconds.`);
      continue;
    }
    if (!response.ok) {
      const details = (await response.text().catch(() => '')).trim().slice(0, 1_000);
      throw new Error(`Substack request failed with ${response.status} ${response.statusText} (${url.pathname})${details ? `: ${details}` : ''}`);
    }
    return response;
  }
}

async function fetchArchive(feed: SubstackUpdatesFeed, origin: string, timing: RequestTiming, existingItems: SubstackUpdate[]): Promise<SubstackUpdate[]> {
  const posts = new Map<string, ArchivePost>();
  const cursors = new Set<string>();
  let cursor: string | undefined;
  let pageNumber = 1;
  while (true) {
    console.log(`Loading Substack archive page ${pageNumber}…`);
    const url = new URL('/api/v1/archive', origin);
    url.searchParams.set('sort', 'new');
    if (cursor) url.searchParams.set('cursor', cursor);
    url.searchParams.set('limit', '20');
    const page: unknown = await (await requestSubstack(url, 'application/json', timing)).json();
    if (!page || typeof page !== 'object' || !('posts' in page) || !Array.isArray(page.posts)) {
      throw new Error('Invalid Substack archive response.');
    }
    const nextCursor = 'nextCursor' in page ? page.nextCursor : undefined;
    if (nextCursor != null && typeof nextCursor !== 'string') {
      throw new Error('Invalid Substack archive cursor.');
    }
    if (!page.posts.length) {
      if (nextCursor) throw new Error('Substack archive pagination made no progress.');
      break;
    }
    const previousSize = posts.size;
    for (const post of page.posts) {
      if (!post || typeof post.slug !== 'string' || !post.slug) {
        throw new Error('Substack archive post is missing its slug.');
      }
      posts.set(post.slug, post);
    }
    if (posts.size === previousSize || (nextCursor && cursors.has(nextCursor))) {
      throw new Error('Substack archive pagination made no progress.');
    }
    if (!nextCursor) break;
    cursors.add(nextCursor);
    cursor = nextCursor;
    pageNumber++;
  }
  if (!posts.size) {
    throw new Error('Substack archive did not contain any articles.');
  }

  // Archive pagination can skip recent posts that are still present in RSS.
  const existing = new Map(existingItems.map(item => [item.id, item]));
  const slugs = new Set([...posts.keys(), ...feed.items.map(item => item.id), ...existing.keys()]);
  console.log(`Checking ${slugs.size} articles for tag, title, summary, or word count changes…`);
  const items: SubstackUpdate[] = [];
  let loaded = 0;
  let unchanged = 0;
  let retained = 0;
  for (const slug of slugs) {
    const cached = existing.get(slug);
    const metadata = archiveMetadata(posts.get(slug));
    const title = posts.get(slug)?.title || feed.items.find(item => item.id === slug)?.title || cached?.title || slug;
    if (cached && (!metadata || (cached.archiveMetadata &&
        JSON.stringify(metadata) === JSON.stringify(cached.archiveMetadata)))) {
      if (metadata) unchanged++;
      else retained++;
      console.log(`[${items.length + 1}/${slugs.size}] ${metadata ? 'Unchanged' : 'Keeping cached (archive metadata unavailable)'}: ${stripHtml(title)}`);
      items.push(cached);
      continue;
    }
    console.log(`[${items.length + 1}/${slugs.size}] Loading ${stripHtml(title)}…`);
    const url = new URL(`/api/v1/posts/${encodeURIComponent(slug)}`, origin);
    const post: ArchivePost = await (await requestSubstack(url, 'application/json', timing)).json();
    if (!post || post.slug !== slug || !post.title || !post.canonical_url ||
        !Number.isFinite(Date.parse(post.post_date)) || typeof post.body_html !== 'string') {
      throw new Error(`Invalid or missing Substack article content: ${slug}`);
    }
    items.push({
      id: slug,
      title: stripHtml(post.title),
      summary: stripHtml(post.description || post.subtitle || '') || stripHtml(post.body_html).slice(0, 220),
      url: post.canonical_url,
      publishedAt: new Date(post.post_date).toISOString(),
      author: (post.publishedBylines || []).map(byline => byline.name).join(', '),
      imageUrl: post.cover_image || undefined,
      categories: (post.postTags || []).map(tag => tag.name),
      contentHtml: sanitizeArticleHtml(post.body_html),
      archiveMetadata: metadata,
    });
    loaded++;
  }
  console.log(`Articles: ${loaded} loaded, ${unchanged} unchanged, ${retained} kept without archive metadata.`);
  return items.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

async function fetchRss2JsonFeed(feedUrl: string, existingItems: SubstackUpdate[]): Promise<SubstackUpdatesFeed> {
  const url = new URL('https://api.rss2json.com/v1/api.json');
  url.searchParams.set('rss_url', feedUrl);
  const response = await fetch(url, {
    headers: { ...REQUEST_HEADERS, Accept: 'application/json' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`rss2json request failed with ${response.status} ${response.statusText}.`);
  const data = await response.json();
  const requestedFeed = new URL(feedUrl);
  if (data?.status !== 'ok' || typeof data.feed?.title !== 'string' || !data.feed.title.trim() || data.feed.url !== requestedFeed.href ||
      !Array.isArray(data.items) || !data.items.length) {
    throw new Error('rss2json did not return a valid feed with articles.');
  }
  const publicationUrl = new URL(data.feed.link);
  if (publicationUrl.origin !== requestedFeed.origin || publicationUrl.username || publicationUrl.password) {
    throw new Error('rss2json returned a different publication.');
  }
  const items = new Map(existingItems.map(item => [item.id, item]));
  for (const item of data.items) {
    if (!item || typeof item.link !== 'string' || typeof item.title !== 'string' ||
        typeof item.pubDate !== 'string' || typeof item.content !== 'string') {
      throw new Error('rss2json returned an incomplete article.');
    }
    const articleUrl = new URL(item.link);
    if (articleUrl.origin !== publicationUrl.origin || articleUrl.username || articleUrl.password ||
        !/^\/p\/[a-z0-9][a-z0-9_-]*$/.test(articleUrl.pathname)) {
      throw new Error('rss2json returned an invalid article URL.');
    }
    const id = itemId(articleUrl.pathname);
    const cached = items.get(id);
    const title = stripHtml(item.title);
    const publishedAt = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(item.pubDate)
      ? `${item.pubDate.replace(' ', 'T')}Z` : item.pubDate);
    const contentHtml = sanitizeArticleHtml(item.content);
    const fullContent = stripHtml(contentHtml);
    if (!title || !fullContent || Number.isNaN(publishedAt.valueOf())) {
      throw new Error('rss2json returned invalid article content or publication date.');
    }
    const categories = asArray(item.categories).map(text).filter(Boolean);
    const samePublicationSecond = cached &&
      Math.floor(Date.parse(cached.publishedAt) / 1000) === Math.floor(publishedAt.valueOf() / 1000);
    items.set(id, {
      ...cached,
      id,
      title,
      summary: stripHtml(text(item.description)) || cached?.summary || fullContent.slice(0, 220),
      url: articleUrl.href,
      publishedAt: samePublicationSecond ? cached.publishedAt : publishedAt.toISOString(),
      author: text(item.author) || cached?.author || '',
      imageUrl: cached?.imageUrl || text(item.enclosure?.link) || text(item.thumbnail) || undefined,
      categories: categories.length ? categories : cached?.categories ?? [],
      // RSS can contain a preview while the saved archive has the full article.
      contentHtml: cached && stripHtml(cached.contentHtml).length > fullContent.length ? cached.contentHtml : contentHtml,
    });
  }
  console.log(`Merged ${data.items.length} rss2json articles with the saved archive (${items.size} total).`);
  return {
    publication: text(data.feed.title),
    publicationUrl: publicationUrl.href,
    subscribeUrl: `${publicationUrl.href.replace(/\/$/, '')}/subscribe`,
    generatedAt: new Date().toISOString(),
    items: [...items.values()].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)),
  };
}

export default async function fetchSubstackUpdates(
  feedUrl = process.env.SUBSTACK_FEED_URL || DEFAULT_FEED_URL,
  outputPath = OUTPUT_PATH,
): Promise<SubstackUpdatesFeed> {
  let feed: SubstackUpdatesFeed;
  let existingItems: SubstackUpdate[] = [];
  const timing: RequestTiming = { nextRequestAt: 0 };
  try {
    try {
      const existing = JSON.parse(await readFile(outputPath, 'utf8')) as SubstackUpdatesFeed;
      if (Array.isArray(existing.items)) {
        existingItems = existing.items.filter(item => item && typeof item.id === 'string' &&
          typeof item.title === 'string' && typeof item.contentHtml === 'string' && Array.isArray(item.categories));
      }
    } catch (error) {
      if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    const requestUrl = new URL(feedUrl);
    console.log('Loading Substack RSS feed…');
    const response = await requestSubstack(requestUrl, REQUEST_HEADERS.Accept, timing);
    feed = parseSubstackFeed(await response.text());
    console.log(`Found ${feed.items.length} articles in RSS. Checking the full archive…`);
    feed.items = await fetchArchive(feed, requestUrl.origin, timing, existingItems);
  } catch (error) {
    console.warn('Direct Substack refresh failed; trying rss2json.', error);
    try {
      feed = await fetchRss2JsonFeed(feedUrl, existingItems);
    } catch (fallbackError) {
      console.warn('Unable to refresh articles through rss2json.', fallbackError);
      return loadExistingFeed(error, outputPath);
    }
  }

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(feed, null, 2)}\n`, 'utf8');
  console.log(`Saved ${feed.items.length} Substack updates to ${outputPath}`);
  return feed;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fetchSubstackUpdates().catch(error => {
    console.error('Unable to update the Substack feed:', error);
    process.exit(1);
  });
}
