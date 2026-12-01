import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NetworkName } from './Data';
import mainnetSnapshot from '../../public/data/argonBasics.mainnet.json';

let Data: typeof import('./Data').default;

beforeEach(async () => {
  vi.resetModules();
  Data = (await import('./Data')).default;
});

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

  it('updates existing reactive consumers when fresh data arrives', async () => {
    const { computed } = await import('vue');
    const existing = Data.basics;
    const seats = computed(() => existing.mining.nextEpochSeatCount);
    const originalSeats = seats.value;
    const updated = { ...mainnetSnapshot,
      mining: { ...mainnetSnapshot.mining, nextEpochSeatCount: originalSeats + 10 } };
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(updated)));
    vi.stubGlobal('fetch', fetch);
    expect(await Data.fetchBasics()).toBe(existing);
    expect(Data.basics).toBe(existing);
    expect(seats.value).toBe(originalSeats + 10);
    await Data.fetchBasics();
    expect(fetch).toHaveBeenCalledOnce();
  });
});
