// @vitest-environment node
import { basename } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JsonExt } from '@argonprotocol/apps-core';
import type { IBasicsRecord } from '../src/interfaces/IBasicsRecord';
import fetchBasics from './fetchBasics';

const mocks = vi.hoisted(() => ({
  api: {
    consts: { treasury: {} as { treasuryReservesAccount?: string } },
    query: {
      system: {
        account: vi.fn(),
        number: vi.fn().mockResolvedValue(42),
      },
      treasury: {} as { rewardReserves?: ReturnType<typeof vi.fn> },
      mint: {
        mintedBitcoinMicrogons: vi.fn().mockResolvedValue(10n),
        mintedMiningMicrogons: vi.fn().mockResolvedValue(20n),
      },
    },
  },
  writeFile: vi.fn(),
  vaultingReturns: { activeAPR: 20, activeAPY: 23.4, argonBondsAPR: 40, argonBondsAPY: 45.6 as number | undefined },
}));

vi.mock('node:fs', async importOriginal => ({
  ...await importOriginal<typeof import('node:fs')>(),
  existsSync: vi.fn().mockReturnValue(true),
  writeFileSync: mocks.writeFile,
}));

vi.mock('@argonprotocol/apps-core', async importOriginal => {
  const actual = await importOriginal<typeof import('@argonprotocol/apps-core')>();
  return {
    ...actual,
    BitcoinPrices: vi.fn().mockImplementation(() => ({
      getDateRange: () => [
        { date: '2025-01-01', price: 100 },
        { date: '2025-07-20', price: 150 },
      ],
    })),
    MainchainClients: vi.fn().mockImplementation(() => ({ archiveClientPromise: Promise.resolve(mocks.api) })),
    NetworkConfig: { setNetwork: vi.fn(), get: vi.fn().mockReturnValue({ archiveUrl: 'wss://example.com' }) },
    TreasuryBonds: { getActiveArgonotBonds: vi.fn().mockResolvedValue(0n) },
    Currency: vi.fn().mockImplementation(() => ({
      load: vi.fn().mockResolvedValue(undefined),
      fetchMicrogonsInCirculation: vi.fn().mockResolvedValue(30n),
      fetchMicronotsInCirculation: vi.fn().mockResolvedValue(0n),
      fetchPriceIndex: vi.fn().mockResolvedValue({}),
      convertMicronotTo: vi.fn().mockReturnValue(0n),
      convertMicrogonTo: vi.fn().mockReturnValue(0),
    })),
    Mining: vi.fn().mockImplementation(() => ({
      fetchCurrentTick: vi.fn().mockResolvedValue(1),
      fetchNextFrameId: vi.fn().mockResolvedValue(2),
      fetchMicrogonsPerBlockForMiner: vi.fn().mockResolvedValue(0n),
      minimumMicronotsMinedDuringTickRange: vi.fn().mockResolvedValue(0n),
      fetchCurrentMicronotsForBid: vi.fn().mockResolvedValue(0n),
      getNextEpochMaxMiners: vi.fn().mockResolvedValue(0),
    })),
    GlobalMiningStats: vi.fn().mockImplementation(() => ({
      load: vi.fn().mockResolvedValue(undefined),
      activeTDR: 0,
      activeAPR: 10,
      activeAPY: 12.3,
      activeSeatCount: 0,
      activeBidCosts: 0n,
      activeBlockRewards: 0n,
      baseMicrogonRewardsPerBlock: 0n,
      baseMicronotRewardsPerBlock: 0n,
    })),
    GlobalVaultingStats: vi.fn().mockImplementation(() => ({
      load: vi.fn().mockResolvedValue(undefined),
      ...mocks.vaultingReturns,
      vaultCount: 0,
      microgonValueOfVaultedBitcoins: 0n,
      bitcoinLocked: 0,
      epochEarnings: 0n,
      argonBurnCapacity: 0,
    })),
  };
});

vi.mock('./lib/mainchain.ts', () => ({ getMainchainClients: vi.fn(), getMiningFrames: vi.fn() }));
vi.mock('./lib/Vaults.ts', () => ({ Vaults: vi.fn().mockImplementation(() => ({})) }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.api.consts.treasury = {};
  mocks.api.query.treasury = {};
  mocks.api.query.system.account.mockReset();
  mocks.vaultingReturns.argonBondsAPY = 45.6;
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.mocked(console.log).mockRestore();
});

function configureTreasury(format: 'legacy' | 'current', balance: bigint) {
  if (format === 'legacy') {
    mocks.api.consts.treasury.treasuryReservesAccount = 'reserve-account';
    mocks.api.query.system.account.mockResolvedValue({ data: { free: balance } });
  } else {
    mocks.api.query.treasury.rewardReserves = vi.fn().mockResolvedValue({
      marketing: balance,
      bitcoinLiquids: 100n,
      argonBonds: 200n,
      argonotStakes: 300n,
      stabilizerPools: 400n,
      liquidityBuys: 500n,
    });
  }
}

describe.each(['legacy', 'current'] as const)('treasury reward funds on the %s runtime', format => {
  it.each([9_007_199_254_740_993n, 0n])('writes the exact balance %s for both networks', async balance => {
    configureTreasury(format, balance);

    await fetchBasics();

    expect(mocks.writeFile.mock.calls.map(([path]) => basename(path))).toEqual([
      'argonBasics.mainnet.json',
      'argonBasics.testnet.json',
    ]);
    for (const [, contents] of mocks.writeFile.mock.calls) {
      const data = JsonExt.parse<IBasicsRecord>(contents);
      expect(data.treasuryRewardsPoolMicrogons).toBe(balance);
    }
    if (format === 'legacy') {
      expect(mocks.api.query.system.account).toHaveBeenCalledTimes(2);
      expect(mocks.api.query.system.account).toHaveBeenCalledWith('reserve-account');
    } else {
      expect(mocks.api.query.treasury.rewardReserves).toHaveBeenCalledTimes(2);
      expect(mocks.api.query.system.account).not.toHaveBeenCalled();
    }
  });

  it('propagates a failed treasury query without writing data', async () => {
    configureTreasury(format, 1n);
    const error = new Error('Treasury RPC unavailable');
    const query = format === 'legacy' ? mocks.api.query.system.account : mocks.api.query.treasury.rewardReserves!;
    query.mockRejectedValue(error);

    await expect(fetchBasics()).rejects.toBe(error);
    expect(mocks.writeFile).not.toHaveBeenCalled();
  });
});

it('fails clearly without writing data when neither treasury format is available', async () => {
  await expect(fetchBasics()).rejects.toThrow('Treasury reward funds are unavailable on mainnet');
  expect(mocks.writeFile).not.toHaveBeenCalled();
});

it('exports APY separately from APR and annualizes the Bitcoin scenario for both networks', async () => {
  configureTreasury('current', 1n);

  await fetchBasics();

  expect(mocks.writeFile).toHaveBeenCalledTimes(2);
  for (const [, contents] of mocks.writeFile.mock.calls) {
    const data = JsonExt.parse<IBasicsRecord>(contents);
    expect(data).toMatchObject({
      miningAPR: 10,
      miningAPY: 12.3,
      vaultingAPR: 20,
      vaultingAPY: 23.4,
      bondsAPR: 40,
      bondsAPY: 45.6,
    });
    // The lock invests $100 plus $9 in fees, then returns $150 after 200 days.
    expect(data.bitcoinAPR).toBeCloseTo((41 / 109) * 100, 2);
    expect(data.bitcoinAPY).toBeCloseTo((Math.pow(150 / 109, 365 / 200) - 1) * 100, 2);
    expect(data.bitcoinAPY).not.toBeCloseTo(data.bitcoinAPR);
  }
});

it('exports unavailable bond APY as null', async () => {
  configureTreasury('current', 1n);
  mocks.vaultingReturns.argonBondsAPY = undefined;

  await fetchBasics();

  for (const [, contents] of mocks.writeFile.mock.calls) {
    expect(JsonExt.parse<IBasicsRecord>(contents).bondsAPY).toBeNull();
  }
});
