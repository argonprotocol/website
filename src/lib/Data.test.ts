import { afterEach, describe, expect, it, vi } from 'vitest';
import Data, { NetworkName } from './Data';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('bundled network snapshots', () => {
  it('provides raw mainnet and testnet data before a network request', () => {
    expect(typeof Data.basics.microgonsInCirculation.total).toBe('bigint');
    expect(Data.basics.usdForBtc).toBeGreaterThan(0);
    expect(Data.snapshot(NetworkName.testnet).currentBlockNumber).toBeGreaterThan(0);
  });

  it('retains usable snapshots when network requests fail', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 503 })));
    expect(await Data.fetchBasics()).toEqual(Data.basics);
    expect(await Data.fetchNetworkBasics(NetworkName.testnet)).toEqual(Data.snapshot(NetworkName.testnet));
  });
});
