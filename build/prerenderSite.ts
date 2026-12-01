import { createServer as createHttpServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer, type Plugin, type ResolvedConfig } from 'vite';

export function prerenderSitePlugin(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'prerender-public-routes',
    apply: 'build',
    configResolved(resolved) {
      config = resolved;
    },
    generateBundle: {
      order: 'post',
      async handler(_options, bundle) {
        const index = bundle['index.html'];
        if (index?.type !== 'asset' || typeof index.source !== 'string') throw new Error('Missing index.html');
        const shell = index.source;
        if (!shell.includes('<div id="app"></div>')) throw new Error('Cannot find the app HTML placeholder');
        const server = await createServer({
          configFile: config.configFile,
          root: config.root,
          mode: config.mode,
          appType: 'custom',
          server: { middlewareMode: true, hmr: { server: createHttpServer() }, watch: null },
          optimizeDeps: { noDiscovery: true, include: [] },
          ssr: { noExternal: ['gsap', /^@uniswap\//] },
        });

        try {
          const manifestAsset = bundle['.vite/manifest.json'];
          const manifest = manifestAsset?.type === 'asset'
            ? JSON.parse(manifestAsset.source.toString()) as Record<string, { file: string }>
            : {};
          const { renderPage, sitePages } = await server.ssrLoadModule('/src/entry-prerender.ts');
          const pages = sitePages() as { path: string; canonicalPath: string; clientOnly: boolean }[];
          const renderedAt = new Date().toISOString();

          for (const page of [...pages, { path: '/__not-found', canonicalPath: '', clientOnly: false }]) {
            const notFound = page.path === '/__not-found';
            if (page.clientOnly) {
              this.emitFile({ type: 'asset', fileName: 'trade/index.html',
                source: shell.replace('<head>', '<head>\n    <meta name="robots" content="noindex, nofollow">') });
              continue;
            }

            const result = await renderPage(page.path, renderedAt, notFound);
            const moduleIds = new Set(result.modules.map((id: string) => resolve(config.root, id.replace(/^\//, ''))));
            const styles = new Set<string>();
            const visited = new Set<string>();

            function collectStyles(fileName: string) {
              if (visited.has(fileName)) return;
              visited.add(fileName);
              const chunk = bundle[fileName];
              if (chunk?.type !== 'chunk') return;
              const metadata = (chunk as typeof chunk & { viteMetadata?: { importedCss: Set<string> } }).viteMetadata;
              metadata?.importedCss.forEach(file => styles.add(file));
              chunk.imports.forEach(collectStyles);
            }

            for (const chunk of Object.values(bundle)) {
              if (chunk.type === 'chunk' && Object.keys(chunk.modules).some(id => moduleIds.has(id.split('?')[0]))) {
                collectStyles(chunk.fileName);
              }
            }
            const links = [...styles].filter(file => !shell.includes(`href="${config.base}${file}"`))
              .map(file => `<link rel="stylesheet" href="${config.base}${file}">`).join('\n    ');
            const snapshot = JSON.stringify({ path: page.path, renderedAt, notFound }).replace(/</g, '\\u003c');
            const body = result.html.replace(/\b(src|href|poster)="(\/src\/[^"?]+)(?:\?[^\"]*)?"/g,
              (_match: string, attribute: string, sourcePath: string) => {
                const key = decodeURIComponent(sourcePath.slice(1));
                const asset = manifest[key];
                if (asset) return `${attribute}="${config.base}${asset.file}"`;
                const file = readFileSync(resolve(config.root, key));
                const extension = key.split('.').pop();
                const type = extension === 'svg' ? 'image/svg+xml' : `image/${extension}`;
                if (file.length > 4096) throw new Error(`Missing production asset mapping: ${key}`);
                return `${attribute}="data:${type};base64,${file.toString('base64')}"`;
              });
            const html = shell.replace(/<title>[^<]*<\/title>/, () => `${result.head}\n    ${links}`)
              .replace('<div id="app"></div>', () => `<div id="app" data-prerendered>${body}</div>\n    <script id="page-snapshot" type="application/json">${snapshot}</script>`);
            if (!/<h1\b/i.test(result.html)) throw new Error(`Missing page heading: ${page.path}`);
            if (page.path === '/') index.source = html;
            else this.emitFile({ type: 'asset', fileName: notFound ? '404.html' : `${page.path.slice(1)}/index.html`, source: html });
          }
          this.emitFile({ type: 'asset', fileName: 'site-routes.json', source: JSON.stringify({ pages, renderedAt }, null, 2) });
          config.logger.info(`Prerendered ${pages.filter(page => !page.clientOnly).length} public routes and a 404 page.`);
        } finally {
          await server.close();
        }
      },
    },
  };
}
