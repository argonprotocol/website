import { createSSRApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { renderToString, type SSRContext } from 'vue/server-renderer';
import App from './App.vue';
import PageMetadata from './PageMetadata.vue';
import { siteRoutes } from './routes';
import { articlePath, docEntries } from './lib/sitePaths';
import { updatesFeed } from './lib/Updates';
import { setPageSnapshot } from './lib/PageSnapshot';

export function sitePages() {
  const pages = siteRoutes.filter(route => !route.path.includes(':') && !route.redirect)
    .map(route => ({ path: route.path, canonicalPath: route.path, clientOnly: route.path === '/trade' }));
  for (const entry of docEntries()) pages.push({ path: entry.path, canonicalPath: entry.path, clientOnly: false });
  for (const article of updatesFeed.value.items) {
    if (!article.title?.trim() || !article.contentHtml?.trim() || !/^https:\/\//.test(article.url)) {
      throw new Error(`Incomplete article: ${article.id}`);
    }
    const path = articlePath(article.id);
    pages.push({ path, canonicalPath: path, clientOnly: false });
  }
  for (const entry of docEntries()) {
    if (entry.path === '/docs') {
      for (const path of ['/docs/getting-started', '/docs/getting-started/index', '/docs/getting-started/overview']) {
        pages.push({ path, canonicalPath: entry.path, clientOnly: false });
      }
    } else if (entry.path.split('/').length === 3) {
      for (const ending of ['index', 'overview']) {
        pages.push({ path: `${entry.path}/${ending}`, canonicalPath: entry.path, clientOnly: false });
      }
    }
  }
  const paths = pages.map(page => page.path);
  if (new Set(paths).size !== paths.length) throw new Error('Duplicate generated route');
  return pages;
}

export async function renderPage(path: string, renderedAt: string, notFound = false) {
  setPageSnapshot({ path, renderedAt, notFound });
  const router = createRouter({ history: createMemoryHistory(), routes: siteRoutes });
  await router.push(path);
  await router.isReady();
  const app = createSSRApp(App).use(router);
  const metadata = createSSRApp(PageMetadata, { prerender: true }).use(router);
  const context: SSRContext = {};
  return {
    html: await renderToString(app, context),
    head: await renderToString(metadata),
    modules: [...(context.modules ?? [])] as string[],
  };
}
