<template>
  <section class="my-8 rounded-lg border border-argon-300 bg-white/40 p-4 sm:p-5">
    <div class="grid gap-5 sm:grid-cols-2">
      <label class="flex flex-col gap-2 text-sm text-slate-600">
        <span class="flex justify-between gap-3">
          <span>Withdrawal notice</span>
          <span class="text-slate-900">{{ noticeFrames }} days</span>
        </span>
        <input
          v-model.number="noticeFrames"
          type="range"
          :min="minimumNoticeFrames"
          :max="maxNoticeFrames"
          step="1"
          class="mt-1 w-full accent-argon-700"
          aria-label="Withdrawal notice in days"
        />
        <span class="flex justify-between text-xs text-slate-500">
          <span>{{ minimumNoticeFrames }} days</span>
          <span>{{ maxNoticeFrames }} days</span>
        </span>
      </label>

      <label class="flex flex-col gap-2 text-sm text-slate-600">
        <span class="flex justify-between gap-3">
          <span>Circulation target</span>
          <span class="text-slate-900">
            {{ Number(exitCirculation / 1_000_000n).toLocaleString("en-US", { notation: "compact" }) }} ARGN
          </span>
        </span>
        <input
          v-model.number="exitTargetIndex"
          type="range"
          min="0"
          :max="exitTargets.length - 1"
          step="1"
          class="mt-1 w-full accent-argon-700"
          aria-label="Circulation target"
          :aria-valuetext="`${Number(exitCirculation / 1_000_000n).toLocaleString('en-US')} ARGN in circulation`"
        />
        <span class="flex justify-between text-xs text-slate-500">
          <span>{{ Number(exitTargets[0] / 1_000_000n).toLocaleString("en-US", { notation: "compact" }) }} ARGN</span>
          <span>1T ARGN</span>
        </span>
      </label>
    </div>

    <div class="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
      <button
        v-for="curve in curves"
        :key="curve.exitCirculation.toString()"
        type="button"
        :aria-pressed="curve.exitCirculation === exitCirculation"
        class="flex cursor-pointer items-center gap-2 rounded-sm hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-argon-700"
        @click="exitCirculation = curve.exitCirculation"
      >
        <span class="h-0.5 w-5" :style="{ backgroundColor: curve.color }" aria-hidden="true" />
        {{ Number(curve.exitCirculation / 1_000_000n).toLocaleString("en-US", { notation: "compact" }) }} ARGN
      </button>
    </div>

    <div class="mt-4 text-xs text-slate-500">Earnings collected (%)</div>
    <svg
      viewBox="0 0 640 240"
      role="img"
      aria-label="Percentage of earnings collected by withdrawal notice for different circulation targets"
      class="mt-1 w-full"
    >
      <g v-for="percent in [0, 25, 50, 75, 100]" :key="percent">
        <line x1="52" :y1="196 - percent * 1.8" x2="628" :y2="196 - percent * 1.8" stroke="#e2e8f0" />
        <text x="42" :y="200 - percent * 1.8" text-anchor="end" class="fill-slate-500 text-[18px] sm:text-xs">
          {{ percent }}%
        </text>
      </g>
      <line x1="52" y1="16" x2="52" y2="196" stroke="#cbd5e1" />
      <g
        v-for="curve in curves"
        :key="curve.exitCirculation.toString()"
        class="cursor-pointer"
        @click="exitCirculation = curve.exitCirculation"
      >
        <path
          :d="curve.path"
          fill="none"
          :stroke="curve.color"
          :stroke-width="curve.exitCirculation === exitCirculation ? 3 : 2"
        />
        <path :d="curve.path" fill="none" stroke="transparent" stroke-width="14" />
      </g>
      <circle :cx="selectedPoint.x" :cy="selectedPoint.y" r="5" fill="var(--color-argon-700)" />
      <circle
        :cx="selectedPoint.x"
        :cy="selectedPoint.y"
        r="16"
        fill="transparent"
        class="cursor-ew-resize touch-none"
        aria-hidden="true"
        @pointerdown="moveChartPoint"
        @pointermove="moveChartPoint"
        @pointerup="releaseChartPoint"
        @pointercancel="releaseChartPoint"
      />
      <text x="52" y="220" class="fill-slate-500 text-[18px] sm:text-xs">{{ minimumNoticeFrames }}</text>
      <text
        v-for="days in [90, 180, 270]"
        :key="days"
        :x="52 + (576 * (days - minimumNoticeFrames)) / (maxNoticeFrames - minimumNoticeFrames)"
        y="220"
        text-anchor="middle"
        class="fill-slate-500 text-[18px] sm:text-xs"
      >
        {{ days }}
      </text>
      <text x="628" y="220" text-anchor="end" class="fill-slate-500 text-[18px] sm:text-xs">{{ maxNoticeFrames }}</text>
      <text x="340" y="239" text-anchor="middle" class="fill-slate-500 text-[18px] sm:text-xs">
        Withdrawal notice in days
      </text>
    </svg>

    <div class="mt-5 border-t border-slate-300 pt-5">
      <table class="mt-0! mb-0! w-full font-sans! text-sm!">
        <caption class="mb-3 text-left text-sm text-slate-600">
          The table below shows how much of ₳1,000 in earnings can be collected with
          {{
            noticeFrames
          }}
          days of withdrawal notice.
        </caption>
        <thead>
          <tr>
            <th scope="col" class="px-3! py-3!">Circulation target</th>
            <th scope="col" class="px-3! py-3!">Collected</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td class="px-3! py-3!">No commitment</td>
            <td class="px-3! py-3!">
              ₳{{
                (Number((exampleEarnings * BigInt(uncommittedShare)) / 1_000_000n) / 1_000_000).toLocaleString(
                  "en-US",
                  {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  },
                )
              }}
              <span class="ml-2 text-xs text-slate-500">({{ uncommittedShare / 10_000 }}%)</span>
            </td>
          </tr>
          <tr
            v-for="curve in curves"
            :key="curve.exitCirculation.toString()"
            :class="{ 'bg-argon-100/60': curve.exitCirculation === exitCirculation }"
          >
            <td class="px-3! py-3!">
              {{ Number(curve.exitCirculation / 1_000_000n).toLocaleString("en-US", { notation: "compact" }) }} ARGN
            </td>
            <td class="px-3! py-3!">
              ₳{{
                (Number(curve.payableMicrogons) / 1_000_000).toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: curve.needsExtraPrecision ? 3 : 2,
                })
              }}
              <span class="ml-2 text-xs text-slate-500">
                ({{
                  (curve.shareParts / 10_000).toLocaleString("en-US", {
                    maximumFractionDigits: curve.needsExtraPrecision ? 4 : 2,
                  })
                }}%)
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import Data from "@/lib/Data";
import {
  baseRewardShareParts,
  earningsShareParts,
  maxNoticeFrames,
  programExitCirculation,
} from "@/lib/accountCommitmentRewards";

const circulationAtFrameStart = Data.basics.microgonsInCirculation.total;
const exampleEarnings = 1_000n * 1_000_000n;
const minimumNoticeFrames = 30;

let minimumIncrease = 5_000_000n * 1_000_000n;
const fivePercentOfSupply = (circulationAtFrameStart + 19n) / 20n;
if (fivePercentOfSupply > minimumIncrease) minimumIncrease = fivePercentOfSupply;

const minimumExitCirculation = circulationAtFrameStart + minimumIncrease;
const exitTargets: bigint[] = [];
for (let magnitude = 10_000_000n * 1_000_000n; magnitude < programExitCirculation; magnitude *= 10n) {
  for (const multiplier of [1n, 2n, 5n]) {
    const target = magnitude * multiplier;
    if (target >= minimumExitCirculation && target < programExitCirculation) exitTargets.push(target);
  }
}
exitTargets.push(programExitCirculation);

const noticeFrames = ref(maxNoticeFrames);
const exitCirculation = ref(programExitCirculation);
const exitTargetIndex = computed({
  get: () => exitTargets.indexOf(exitCirculation.value),
  set: (index: number) => {
    exitCirculation.value = exitTargets[index];
  },
});

const uncommittedShare = circulationAtFrameStart >= programExitCirculation ? 1_000_000 : baseRewardShareParts;

const curves = computed(() => {
  const targets = [
    ...new Set([
      programExitCirculation / 5n,
      programExitCirculation / 2n,
      programExitCirculation,
      exitCirculation.value,
    ]),
  ]
    .filter((target) => target >= exitTargets[0])
    .sort((left, right) => {
      if (left < right) return -1;
      if (left > right) return 1;
      return 0;
    });
  const colors = ["var(--color-argon-300)", "var(--color-argon-400)", "var(--color-argon-500)"];

  return targets.map((target, index) => {
    const shareParts = earningsShareParts(noticeFrames.value, target, circulationAtFrameStart);
    let color = colors[index % colors.length];
    if (target === exitCirculation.value) color = "var(--color-argon-700)";

    return {
      exitCirculation: target,
      shareParts,
      payableMicrogons: (exampleEarnings * BigInt(shareParts)) / 1_000_000n,
      needsExtraPrecision:
        shareParts > uncommittedShare && Math.round(shareParts / 100) === Math.round(uncommittedShare / 100),
      path: chartPath(target),
      color,
    };
  });
});

const selectedPoint = computed(() => {
  const share = curves.value.find((curve) => curve.exitCirculation === exitCirculation.value)!.shareParts;
  return {
    x: 52 + (576 * (noticeFrames.value - minimumNoticeFrames)) / (maxNoticeFrames - minimumNoticeFrames),
    y: 196 - (180 * share) / 1_000_000,
  };
});

function chartPath(circulationTarget: bigint) {
  const points: string[] = [];

  for (let index = 0; index <= 24; index += 1) {
    const frames = minimumNoticeFrames + Math.round(((maxNoticeFrames - minimumNoticeFrames) * index) / 24);
    const share = earningsShareParts(frames, circulationTarget, circulationAtFrameStart);
    points.push(`${index === 0 ? "M" : "L"} ${52 + (576 * index) / 24} ${196 - (180 * share) / 1_000_000}`);
  }
  return points.join(" ");
}

function moveChartPoint(event: PointerEvent) {
  const handle = event.currentTarget as SVGCircleElement;
  if (event.type === "pointerdown") handle.setPointerCapture(event.pointerId);
  if (!handle.hasPointerCapture(event.pointerId)) return;

  const chart = handle.ownerSVGElement!.getBoundingClientRect();
  const x = ((event.clientX - chart.left) * 640) / chart.width;
  const fraction = Math.max(0, Math.min(1, (x - 52) / 576));
  noticeFrames.value = minimumNoticeFrames + Math.round(fraction * (maxNoticeFrames - minimumNoticeFrames));
}

function releaseChartPoint(event: PointerEvent) {
  const handle = event.currentTarget as SVGCircleElement;
  if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
}
</script>
