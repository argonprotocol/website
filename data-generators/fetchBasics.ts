import * as Fs from 'node:fs';
import * as Path from 'node:path';
import {fileURLToPath} from 'node:url';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import {
  BitcoinPrices,
  calculateBitcoinRatchetReturn,
  calculateRestabilizationLeverage,
  Currency, GlobalMiningStats,
  JsonExt,
  MainchainClients,
  Mining,
  NetworkConfig,
  TreasuryBonds,
  UnitOfMeasurement,
  GlobalVaultingStats
} from '@argonprotocol/apps-core';
import {Vaults} from './lib/Vaults.ts';
import {type IBasicsRecord, type IBasicsRecordMining, type IBasicsRecordVaulting} from "../src/interfaces/IBasicsRecord.ts";
import { getMainchainClients, getMiningFrames } from './lib/mainchain.ts';
import BigNumber from 'bignumber.js';

dayjs.extend(utc);

// ES module equivalent of __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = Path.dirname(__filename);

export default async function run() {
  const now = dayjs.utc();
  const bitcoinPrices = new BitcoinPrices().getDateRange(
    now.subtract(1, 'year').format('YYYY-MM-DD'),
    now.format('YYYY-MM-DD'),
  );
  const bitcoinAPR = calculateBitcoinRatchetReturn({
    prices: bitcoinPrices,
    flatFee: 2,
    percentageFee: 5,
    ratchetThreshold: 0.1,
  }).percent;

  for (const chain of ['mainnet', 'testnet'] as const) {
    console.log('------------------------------------------------------');
    console.log(`Fetching Argon Basic Data for ${chain}`);
    console.log('------------------------------------------------------');

    // Write data to JSON file
    const dataDir = Path.join(__dirname, '..', 'public', 'data');
    const filePath = Path.join(dataDir, `argonBasics.${chain}.json`);

    if (!Fs.existsSync(dataDir)) {
      console.log(`Creating directory: ${dataDir}`);
      Fs.mkdirSync(dataDir, {recursive: true});
    }

    NetworkConfig.setNetwork(chain);
    const networkConfig = NetworkConfig.get();
    const mainchainClients = new MainchainClients(networkConfig.archiveUrl);
    const api = await withProgress(`${chain}: connect to archive RPC`, () => mainchainClients.archiveClientPromise);
    const currency = new Currency(mainchainClients);
    const mining = new Mining(mainchainClients);

    const activeArgonotStakes = Number(await TreasuryBonds.getActiveArgonotBonds(api));
    if (!Number.isSafeInteger(activeArgonotStakes) || activeArgonotStakes < 0) {
      throw new Error(`Invalid active Argonot stake count on ${chain}`);
    }
    const treasuryReservesAccount = api.consts.treasury.treasuryReservesAccount;
    if (!treasuryReservesAccount) {
      throw new Error(`Treasury reserves account is unavailable on ${chain}`);
    }
    const treasuryReserves = await api.query.system.account(treasuryReservesAccount.toString());
    const treasuryRewardsPoolMicrogons = BigInt(treasuryReserves.data.free.toString());
    const currentBlockNumber = await api.query.system.number();
    const currentTick = await mining.fetchCurrentTick(api as any);
    const currentFrameId = (await mining.fetchNextFrameId(api as any)) - 1;
    const baseMicrogonsMinedPerBlock = await mining.fetchMicrogonsPerBlockForMiner(api as any, currentFrameId);
    const baseMicronotsMinedPerBlock = await mining.minimumMicronotsMinedDuringTickRange(
      currentTick,
      currentTick + 1,
      api as any,
    );
    const [bitcoinMicrogons, miningMicrogons, totalMicrogons] = await Promise.all([
      api.query.mint.mintedBitcoinMicrogons(),
      api.query.mint.mintedMiningMicrogons(),
      currency.fetchMicrogonsInCirculation(api),
    ]);
    const fromBitcoin = BigInt(bitcoinMicrogons.toString());
    // Newer runtimes no longer expose a separate mining circulation counter.
    const fromMining = miningMicrogons == null
      ? BigInt(totalMicrogons.toString()) - fromBitcoin
      : BigInt(miningMicrogons.toString());
    const microgonsInCirculation = {
      fromBitcoin,
      fromMining,
      total: fromBitcoin + fromMining,
    };
    const micronotsInCirculation = await currency.fetchMicronotsInCirculation();

    const priceIndexModel = await withProgress(`${chain}: fetch price index`, () => currency.fetchPriceIndex(api));

    const [miningTDR, miningAPR, miningStats] = await withProgress(`${chain}: fetch mining stats`, () => fetchMiningStats(chain, currency));
    const [vaultingAPR, bondsAPR, vaultingStats] = await withProgress(`${chain}: fetch vaulting stats`, () => fetchVaultingStats(chain, currency));

    const data: IBasicsRecord = {
      lastUpdatedAt: dayjs.utc().toISOString(),
      currentBlockNumber,
      activeArgonotStakes,
      treasuryRewardsPoolMicrogons,
      baseMicrogonsMinedPerBlock,
      baseMicronotsMinedPerBlock,
      microgonsInCirculation: microgonsInCirculation,
      micronotsInCirculation: micronotsInCirculation,
      usdForArgon: (priceIndexModel.argonUsdPrice || BigNumber(0)).toNumber() || 1,
      usdTargetForArgon: (priceIndexModel.argonUsdTargetPrice || BigNumber(0)).toNumber() || 1,
      usdForArgonot: (priceIndexModel.argonotUsdPrice || BigNumber(0)).toNumber() || 1,
      usdForBtc: (priceIndexModel.btcUsdPrice || BigNumber(0)).toNumber() || 80_000,
      totalMarketValueUsd: await withProgress(`${chain}: load total economic value`, () => loadTotalEconomicValue(currency)),
      restabilizationLeverage: calculateRestabilizationLeverage({
        argonBurnCapacity: vaultingStats.argonBurnCapacity,
        microgonsInCirculation: microgonsInCirculation.total,
      }),
      miningTDR,
      miningAPR,
      vaultingAPR,
      bondsAPR,
      bitcoinAPR,
      mining: miningStats,
      vaulting: vaultingStats,
    };

    Fs.writeFileSync(filePath, JsonExt.stringify(data, 2));
    console.log(`Successfully saved Argon Basic Data for ${chain} to ${filePath}`);
  }
}

// FUNCTIONS

async function withProgress<T>(label: string, task: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  console.log(`[update-data] Starting ${label}`);
  const timer = setInterval(() => {
    console.log(`[update-data] Still waiting for ${label} (${((Date.now() - startedAt) / 1_000).toFixed(1)}s elapsed)`);
  }, 10_000).unref();

  try {
    const result = await task();
    console.log(`[update-data] Completed ${label} in ${((Date.now() - startedAt) / 1_000).toFixed(1)}s`);
    return result;
  } catch (error) {
    console.error(`[update-data] Failed ${label} after ${((Date.now() - startedAt) / 1_000).toFixed(1)}s`, error);
    throw error;
  } finally {
    clearInterval(timer);
  }
}

async function loadTotalEconomicValue(currency: Currency): Promise<number> {
  await currency.load();
  const [microgonsInCirculation, micronotsInCirculation] = await Promise.all([
    currency.fetchMicrogonsInCirculation(),
    currency.fetchMicronotsInCirculation(),
  ]);

  const microgonValueOfArgonots = currency.convertMicronotTo(micronotsInCirculation, UnitOfMeasurement.Microgon);

  return currency.convertMicrogonTo(microgonsInCirculation + microgonValueOfArgonots, UnitOfMeasurement.USD);
}

async function fetchMiningStats(chain: 'testnet' | 'mainnet', currency: Currency): Promise<[number, number, IBasicsRecordMining]> {
  const mainchainClients = getMainchainClients(chain);
  const mining = new Mining(mainchainClients);
  const miningStats = new GlobalMiningStats(mining, currency);
  await withProgress(`${chain}: miningStats.load (currency rates, price subscription, and mining cohorts)`, () => miningStats.load());
  const [currentMicronotsForBid, nextEpochSeatCount] = await Promise.all([
    withProgress(`${chain}: fetch current bid`, () => mining.fetchCurrentMicronotsForBid()),
    withProgress(`${chain}: fetch next epoch seat count`, () => mining.getNextEpochMaxMiners()),
  ]);

  return [miningStats.activeTDR, miningStats.activeAPR, {
    activeSeatCount: miningStats.activeSeatCount,
    nextEpochSeatCount,
    activeBidCostsUsd: currency.convertMicrogonTo(miningStats.activeBidCosts, UnitOfMeasurement.USD),
    activeBlockRewardsUsd: currency.convertMicrogonTo(miningStats.activeBlockRewards, UnitOfMeasurement.USD),
    currentMicronotsForBid,
    baseMicrogonRewardsPerBlock: miningStats.baseMicrogonRewardsPerBlock,
    baseMicronotRewardsPerBlock: miningStats.baseMicronotRewardsPerBlock,
  }];
}

async function fetchVaultingStats(chain: 'testnet' | 'mainnet', currency: Currency): Promise<[number, number, IBasicsRecordVaulting]> {
  const mainchainClients = getMainchainClients(chain);
  const miningFrames = getMiningFrames(chain);
  const vaults = new Vaults(chain, currency, miningFrames, mainchainClients);
  const vaultingStats = new GlobalVaultingStats(vaults, currency);
  await withProgress(`${chain}: vaultingStats.load (vault history, currency rates, and vault totals)`, () => vaultingStats.load());
  const bitcoinTxnCount = Object.values(vaults.stats?.vaultsById ?? {}).reduce((total, vaultStats) => {
    const frameCount = vaultStats.changesByFrame.reduce((sum, frame) => sum + frame.bitcoinLocksCreated, 0);
    return total + vaultStats.baseline.bitcoinLocks + frameCount;
  }, 0);
  const latestCompletedFrameId = vaults.stats?.synchedToFrame;
  const eligibleBondCapitalMicrogons = Object.values(vaults.stats?.vaultsById ?? {}).reduce(
    (total, vaultStats) => {
      const latestFrame = vaultStats.changesByFrame.find(frame => frame.frameId === latestCompletedFrameId);
      if (!latestFrame) return total;
      return total + latestFrame.treasuryPool.externalCapital + latestFrame.treasuryPool.vaultCapital;
    },
    0n,
  );

  return [vaultingStats.activeAPR, vaultingStats.argonBondsAPR, {
    count: vaultingStats.vaultCount,
    eligibleBondCapital: BigNumber(eligibleBondCapitalMicrogons.toString()).dividedBy(1_000_000).toNumber(),
    valueInVaults: currency.convertMicrogonTo(vaultingStats.microgonValueOfVaultedBitcoins, UnitOfMeasurement.USD),
    bitcoinLocked: vaultingStats.bitcoinLocked,
    bitcoinTxnCount,
    epochEarnings: currency.convertMicrogonTo(vaultingStats.epochEarnings, UnitOfMeasurement.USD),
    argonBurnCapacity: vaultingStats.argonBurnCapacity,
  }];
}
