import { FIXED_U128_ONE, fixedU128Multiply, fixedU128Rational } from "@argonprotocol/apps-core/src/FixedU128";

export const maxNoticeFrames = 365;
export const programExitCirculation = 1_000_000_000_000n * 1_000_000n;
export const baseRewardShareParts = 10_000;

// Same FixedU128 calculation and Permill rounding as Argon Desktop's commitmentRewardShareParts.
export function earningsShareParts(noticeFrames: number, circulationTarget: bigint, circulation: bigint) {
  if (circulation >= programExitCirculation) return 1_000_000;

  const notice = fixedU128Rational(BigInt(noticeFrames), BigInt(maxNoticeFrames));
  const exit = fixedU128Rational(circulationTarget, programExitCirculation);
  const strength = fixedU128Multiply(notice, exit);
  const base = fixedU128Rational(BigInt(baseRewardShareParts), 1_000_000n);
  const commitment = strength > base ? strength : base;

  const progress = fixedU128Rational(circulation, programExitCirculation);
  const share = commitment + fixedU128Multiply(FIXED_U128_ONE - commitment, progress);
  return Number((share * 1_000_000n + FIXED_U128_ONE / 2n) / FIXED_U128_ONE);
}
