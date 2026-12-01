import { readFileSync, realpathSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';

type AssetManifest = Record<string, { file: string }>;

const imageTypes: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
};

export function prerenderAssetUrl(sourcePath: string, root: string, manifest: AssetManifest, base: string) {
  const key = decodeURIComponent(sourcePath.slice(1));
  if (!key.startsWith('src/') || /[\\\0]/.test(key) || key.split('/').some(part => part === '.' || part === '..')) {
    throw new Error(`Unsafe prerender asset path: ${sourcePath}`);
  }
  if (manifest[key]) return `${base}${manifest[key].file}`;

  // Vite can omit small, inlined images from its manifest. Limit this fallback to public source images.
  const type = imageTypes[extname(key).toLowerCase()];
  if (!key.startsWith('src/assets/') || !type) throw new Error(`Unsafe prerender asset path: ${sourcePath}`);
  const assetsDirectory = realpathSync(resolve(root, 'src/assets'));
  const filePath = realpathSync(resolve(root, key));
  if (!filePath.startsWith(`${assetsDirectory}${sep}`)) throw new Error(`Unsafe prerender asset path: ${sourcePath}`);

  const file = readFileSync(filePath);
  if (file.length > 4096) throw new Error(`Missing production asset mapping: ${key}`);
  return `data:${type};base64,${file.toString('base64')}`;
}
