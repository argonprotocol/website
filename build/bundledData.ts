import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

const snapshots = {
  mainnet: 'argonBasics.mainnet.json',
  testnet: 'argonBasics.testnet.json',
  updates: 'updates.json',
};

export function bundledDataPlugin(): Plugin {
  const files = new Map<string, string>();
  return {
    name: 'bundled-public-data',
    configResolved(config) {
      for (const [name, filename] of Object.entries(snapshots)) {
        files.set(`\0virtual:bundled-data/${name}`, resolve(config.root, 'public/data', filename));
      }
    },
    resolveId(id) {
      const resolvedId = `\0${id}`;
      if (files.has(resolvedId)) return resolvedId;
    },
    load(id) {
      const file = files.get(id);
      if (!file) return;
      this.addWatchFile(file);
      const source = JSON.stringify(JSON.parse(readFileSync(file, 'utf8')));
      return `export default JSON.parse(${JSON.stringify(source)});`;
    },
  };
}
