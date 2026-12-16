<template>
  <DocHeader>Account Commitments</DocHeader>

  <DocContent>
    <h2>Why the Network Uses Commitments</h2>
    <p>
      Account Commitments let participants support Argon's growth by keeping their capital and earnings in the network.
      In return, they can collect more of what they earn.
    </p>

    <p>
      Keeping earnings in Argon gives liquidity and trading activity time to grow, so the network can expand without
      repeated setbacks from sales the early market can't absorb. Commitments work alongside
      <DocLink to="/docs/network-rules/market-stabilizers">Stabilizer Pools</DocLink>
      to build a market that can support more capital moving in and out.
    </p>

    <h2>Choosing Your Commitment</h2>
    <p>
      Commitments aren't meant to last forever. They support Argon's growth toward a global stablecoin, and all account
      commitments end when circulation reaches one trillion ARGN.
    </p>

    <h3>Exit Terms</h3>
    <p>
      An <strong>automatic exit</strong> ends your commitment when the total ARGN in circulation reaches a chosen
      amount, called your circulation target. Choosing a target below one trillion ARGN allows an earlier exit.
    </p>

    <p>
      <strong>Withdrawal notice</strong> is the time you agree to wait after requesting a withdrawal, giving other
      participants a chance to plan before funds leave the account. A withdrawal can be requested at any time, even
      before the circulation target is reached.
    </p>

    <h3>Using Funds Within the Account</h3>
    <p>
      The agreed exit terms only apply when funds leave your account. Moving funds between your wallet and Mining Bot,
      or into assets such as Bonds, Stakes, and Liquids, is allowed without restriction.
    </p>

    <p>
      At signup, you can also set funds aside for withdrawal and decide later whether to withdraw them or add them to
      the commitment.
    </p>

    <h2>How Commitments Affect Earnings</h2>
    <p>
      The longer the withdrawal notice and the higher the circulation target, the more of your earnings you can collect,
      up to 100% with a full year's notice and a target of one trillion ARGN.
    </p>
    <p>
      The chart below lets you compare withdrawal notices and circulation targets, while the table shows how much of
      ₳1,000 in earnings can be collected with each option.
    </p>

    <AccountCommitmentChart />

    <h2>Changing Your Commitment</h2>
    <p>
      Your withdrawal notice and circulation target can both be increased at any time, and the new terms take effect
      immediately. Reducing either term takes time: the withdrawal notice counts down to the new length if you shorten
      it, or all the way to zero if you lower the circulation target or end the commitment.
    </p>

    <p>
      The example below shows how much of your earnings can be collected as a 365-day withdrawal notice counts down to
      90 days over 275 days.
    </p>

    <div class="my-6 overflow-hidden rounded-lg border border-slate-300 bg-white/40">
      <table class="m-0! w-full font-sans! text-sm!">
        <caption class="px-3 pt-4 pb-3 text-left text-sm text-slate-600">
          Changing withdrawal notice from 365 to 90 days, with a 1 trillion ARGN circulation target
        </caption>
        <thead>
          <tr>
            <th scope="col" class="px-3! py-3!">Day</th>
            <th scope="col" class="px-3! py-3!">Withdrawal notice</th>
            <th scope="col" class="px-3! py-3!">Earnings collected</th>
          </tr>
        </thead>
        <tbody>
          <template v-for="(point, index) in countdown" :key="point.day">
            <tr v-if="index === countdown.length - 1">
              <td colspan="3" class="border-y border-argon-200 bg-argon-50/50 px-3! py-3! text-center!">
                <span class="block text-2xl font-bold tracking-[0.3em] text-argon-700" aria-hidden="true">•••</span>
                <span class="block text-xs text-argon-700">Days 4–274</span>
              </td>
            </tr>
            <tr>
              <td class="px-3! py-3!">{{ point.day }}</td>
              <td class="px-3! py-3!">{{ point.noticeFrames }} days</td>
              <td class="px-3! py-3!">
                {{ (point.shareParts / 10_000).toLocaleString("en-US", { maximumFractionDigits: 2 }) }}%
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <h3>Withdrawing Funds</h3>
    <p>
      Any portion of your available wallet balance can be withdrawn, with your exit terms determining when funds can
      leave your account (e.g., to another account or a chain like Ethereum). Those funds can be recommitted to your
      account at any time while pending withdrawal.
    </p>

    <p>Withdrawals don't change the percentage of earnings your account can collect.</p>

    <h2>Withdrawing Your Initial Investment Early <span class="font-light">(Coming Soon)</span></h2>
    <p>
      When you commit your account, you can recoup your initial investment and bypass your exit terms by forfeiting the
      earnings you've made on your account (or a proportional amount for a partial withdrawal). This gives you a way out
      if something important comes up in life.
    </p>
  </DocContent>
</template>

<script setup lang="ts">
import DocContent from "@/screens/docs/DocContent.vue";
import DocHeader from "@/screens/docs/DocHeader.vue";
import DocLink from "@/screens/docs/DocLink.vue";
import AccountCommitmentChart from "@/components/AccountCommitmentChart.vue";
import Data from "@/lib/Data";
import { earningsShareParts, maxNoticeFrames, programExitCirculation } from "@/lib/accountCommitmentRewards";

const countdown = [0, 1, 2, 3, 275].map((day) => {
  const noticeFrames = maxNoticeFrames - day;
  return {
    day,
    noticeFrames,
    shareParts: earningsShareParts(noticeFrames, programExitCirculation, Data.basics.microgonsInCirculation.total),
  };
});
</script>
