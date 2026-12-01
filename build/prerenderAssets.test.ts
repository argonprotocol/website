// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prerenderAssetUrl } from './prerenderAssets';

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'argon-prerender-assets-'));
  mkdirSync(join(root, 'src/assets'), { recursive: true });
  mkdirSync(join(root, '.git'));
  writeFileSync(join(root, '.git/config'), 'SYNTHETIC_PRIVATE_FILE');
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('prerender asset resolution', () => {
  it('uses the client manifest and inlines small source images', () => {
    expect(prerenderAssetUrl('/src/assets/photo.png', root,
      { 'src/assets/photo.png': { file: 'assets/photo-123.png' } }, '/'))
      .toBe('/assets/photo-123.png');
    writeFileSync(join(root, 'src/assets/icon.svg'), '<svg/>');
    expect(prerenderAssetUrl('/src/assets/icon.svg', root, {}, '/'))
      .toBe(`data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`);
  });

  it('rejects traversal and encoded paths before they can expose a private file', () => {
    for (const path of ['/src/../.git/config', '/src/%2e%2e/.git/config',
      '/src/assets/../../.git/config', '/src/assets/%2e%2e%2f%2e%2e%2f.git/config',
      '/src/assets/..%5c..%5c.git/config', '/src/assets/icon%00.svg']) {
      expect(() => prerenderAssetUrl(path, root, {}, '/')).toThrow('Unsafe prerender asset path');
    }
  });

  it('rejects symlinks outside the asset directory and non-image files', () => {
    symlinkSync(join(root, '.git/config'), join(root, 'src/assets/leak.svg'));
    writeFileSync(join(root, 'src/assets/private.txt'), 'SYNTHETIC_PRIVATE_FILE');
    for (const path of ['/src/assets/leak.svg', '/src/assets/private.txt', '/src/.git/config']) {
      expect(() => prerenderAssetUrl(path, root, {}, '/')).toThrow('Unsafe prerender asset path');
    }
  });

  it('requires an emitted production mapping for larger images', () => {
    writeFileSync(join(root, 'src/assets/large.png'), Buffer.alloc(4097));
    expect(() => prerenderAssetUrl('/src/assets/large.png', root, {}, '/'))
      .toThrow('Missing production asset mapping');
  });
});
