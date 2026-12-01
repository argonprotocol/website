// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { build, createServer, type ViteDevServer } from 'vite';
import { bundledDataPlugin } from './bundledData';

let root: string;
let server: ViteDevServer | undefined;
const snapshots = {
  mainnet: { filename: 'argonBasics.mainnet.json', value: { currentBlockNumber: 123, total: '12345678901234567890n' } },
  testnet: { filename: 'argonBasics.testnet.json', value: { currentBlockNumber: 456 } },
  updates: { filename: 'updates.json', value: { items: [{ title: 'A "quoted" title', contentHtml: '<p>Full article</p>' }] } },
};

beforeEach(() => {
  root = realpathSync(mkdtempSync(resolve(tmpdir(), 'argon-bundled-data-')));
  mkdirSync(resolve(root, 'public/data'), { recursive: true });
  for (const { filename, value } of Object.values(snapshots)) {
    writeFileSync(resolve(root, 'public/data', filename), JSON.stringify(value));
  }
  writeFileSync(resolve(root, 'entry.js'), Object.keys(snapshots)
    .map(name => `export { default as ${name} } from 'virtual:bundled-data/${name}';`).join('\n'));
});

afterEach(async () => {
  await server?.close();
  server = undefined;
  rmSync(root, { recursive: true, force: true });
  vi.restoreAllMocks();
});

async function startServer() {
  server = await createServer({
    configFile: false,
    root,
    plugins: [bundledDataPlugin()],
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: { server: createHttpServer() }, fs: { allow: [root] } },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  return server;
}

describe('bundled public data', () => {
  it('loads the same JSON objects in the browser and during prerendering', async () => {
    const server = await startServer();
    const entry = await server.transformRequest('/entry.js');
    expect(entry?.code).toContain('/@id/__x00__virtual:bundled-data/mainnet');
    expect(entry?.code).not.toContain('/public/data/');
    const prerendered = await server.ssrLoadModule('/entry.js');
    for (const [name, { filename, value }] of Object.entries(snapshots)) {
      const transformed = await server.transformRequest(`\0virtual:bundled-data/${name}`);
      expect(transformed).not.toBeNull();
      const browserModule = await import(/* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(transformed!.code).toString('base64')}`);
      expect(browserModule.default).toEqual(value);
      expect(prerendered[name]).toEqual(value);
      expect(server.moduleGraph.getModulesByFile(resolve(root, 'public/data', filename))?.size).toBeGreaterThan(0);
    }
  });

  it('reloads browser consumers and prerendered snapshots when a source JSON file changes', async () => {
    const server = await startServer();
    await server.transformRequest('/entry.js');
    await server.transformRequest('\0virtual:bundled-data/mainnet');
    const original = await server.ssrLoadModule('/entry.js');
    expect(original.mainnet).toEqual(snapshots.mainnet.value);
    const send = vi.spyOn(server.hot, 'send');
    const source = resolve(root, 'public/data', snapshots.mainnet.filename);
    const updated = { ...snapshots.mainnet.value, currentBlockNumber: 789 };
    writeFileSync(source, JSON.stringify(updated));
    server.watcher.emit('change', source);
    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'full-reload' }));
    });
    const reloaded = await server.ssrLoadModule('/entry.js');
    expect(reloaded.mainnet).toEqual(updated);
    const transformed = await server.transformRequest('\0virtual:bundled-data/mainnet');
    const browserModule = await import(/* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(transformed!.code).toString('base64')}`);
    expect(browserModule.default).toEqual(updated);
  });

  it('bundles snapshots in production and retains their public URLs', async () => {
    await build({
      configFile: false,
      root,
      plugins: [bundledDataPlugin()],
      logLevel: 'silent',
      build: {
        minify: false,
        rollupOptions: {
          input: resolve(root, 'entry.js'),
          preserveEntrySignatures: 'strict',
          output: { entryFileNames: 'snapshots.js' },
        },
      },
    });
    const code = readFileSync(resolve(root, 'dist/snapshots.js'), 'utf8');
    const bundled = await import(/* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
    for (const [name, { filename, value }] of Object.entries(snapshots)) {
      expect(bundled[name]).toEqual(value);
      expect(JSON.parse(readFileSync(resolve(root, 'dist/data', filename), 'utf8'))).toEqual(value);
    }
  });

  it('rejects invalid JSON instead of producing an unusable snapshot', async () => {
    const server = await startServer();
    writeFileSync(resolve(root, 'public/data/updates.json'), '{invalid JSON');
    await expect(server.ssrLoadModule('/entry.js')).rejects.toThrow(SyntaxError);
  });
});
