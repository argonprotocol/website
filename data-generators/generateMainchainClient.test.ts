// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { EvmContracts, MICROGONS_PER_ARGON } from '@argonprotocol/mainchain';
import {
  MICROGONS_PER_ARGON as browserMicrogonsPerArgon,
  uniswapV4PriceQuoterAbi,
} from '../src/lib/mainchain.generated';
import { microgonToArgon, micronotToArgonot } from '../src/lib/currencyUtils';
import generateMainchainClient from './generateMainchainClient';

it('keeps the generated browser constants and complete quoter ABI aligned with the pinned SDK', () => {
  const directory = mkdtempSync(join(tmpdir(), 'mainchain-client-'));
  try {
    const outputPath = join(directory, 'mainchain.generated.ts');
    generateMainchainClient(outputPath);
    const generated = readFileSync(outputPath, 'utf8');
    const committed = readFileSync(new URL('../src/lib/mainchain.generated.ts', import.meta.url), 'utf8');
    expect(generated).toBe(committed);
    expect(browserMicrogonsPerArgon).toBe(MICROGONS_PER_ARGON);
    expect(uniswapV4PriceQuoterAbi).toEqual(EvmContracts.uniswapV4PriceQuoterAbi);
    expect(microgonToArgon(BigInt(MICROGONS_PER_ARGON))).toBe(1);
    expect(micronotToArgonot(BigInt(MICROGONS_PER_ARGON) / 2n)).toBe(0.5);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
