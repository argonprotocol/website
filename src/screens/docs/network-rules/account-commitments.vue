<template>
  <DocHeader>Account Commitments</DocHeader>

  <DocContent>
    <h2>Why the Network Uses Commitments</h2>
    <p>
      Argon is designed to grow rapidly, but it takes time to build an active market of buyers and sellers. The new
      Argons the network issues each day are called its daily emissions. If those emissions grow much faster than
      trading volume, selling even a small share of them can drive ARGN well below its target price.
    </p>

    <p>
      Account Commitments encourage people to reinvest their earnings and plan withdrawals in advance. This helps bring
      Argons to market more gradually, giving trading activity time to catch up.
    </p>

    <h3>How a Commitment Works</h3>
    <p>
      An account commitment sets how much <a href="#withdrawing-funds">withdrawal notice</a> you agree to give before
      sending ARGN or ARGNOT outside your account.
    </p>

    <p>
      With a Basic account, you can send available funds without notice. Upgrading to Treasury gives you the option to
      <a href="#how-commitments-affect-treasury-earnings">collect more of your earnings</a> by agreeing to give up to 90
      days' notice.
    </p>

    <p>
      Registering as an Operator automatically sets your notice period to 365 days, replacing any shorter period you
      chose in Treasury. This longer commitment reflects the ownership stake Operators can earn and their role as
      stewards of the network's long-term growth.
    </p>

    <h3>Using Funds Within Your Account</h3>
    <p>
      You can still buy Bonds, create Stakes, or open Bitcoin Liquids in Treasury without giving notice. If you run a
      mining or vaulting operation, its linked wallets are part of your account, so you can move funds freely between
      them and your main wallet.
    </p>

    <p>Sending ARGN or ARGNOT to an unlinked wallet or to another chain, such as Ethereum, counts as a withdrawal.</p>

    <aside class="my-8 rounded-lg border border-argon-200 bg-white/40 px-5 py-4">
      <strong class="mb-1 block">Immediate Argonot Withdrawals <span class="font-light">(Coming Soon)</span></strong>
      <p class="m-0!">
        Today, the same notice period applies to both ARGN and ARGNOT. Soon, everyone will be able to withdraw available
        ARGNOT immediately, regardless of their account's notice period.
      </p>
    </aside>

    <h2>Withdrawing Funds</h2>
    <p>
      You can request a withdrawal from your available wallet balance at any time. For funds invested in Bonds or
      Stakes, you'll need to wait until they're released back to your wallet.
    </p>

    <p>
      To give notice, select ARGN or ARGNOT in your wallet and choose Manage Withdrawals. Enter the amount you want to
      set aside, then select Request Withdrawal to start the notice period.
    </p>

    <p>
      You can send those funds once the notice period ends or use the Reinvest tab at any time to return them to your
      available balance. Only the amount you set aside is held for withdrawal, so Operators can keep mining and vaulting
      throughout the 365-day notice period.
    </p>

    <aside class="my-8 rounded-lg border border-argon-200 bg-white/40 px-5 py-4">
      <strong class="mb-1 block">
        Daily ARGN Withdrawals for Operators <span class="font-light">(Coming Soon)</span>
      </strong>
      <p class="m-0!">
        Soon, each Operator will be able to withdraw a pro rata share of a daily ARGN allowance without waiting 365
        days. As prices and network conditions change, the network will raise or lower that allowance to match available
        trading liquidity.
      </p>
    </aside>

    <h2>How Commitments Affect Treasury Earnings</h2>
    <p>
      As a Treasury user, you can choose a withdrawal notice period of up to 90 days. Each additional day increases the
      share of Treasury earnings you can collect by the same amount, from 50% with no notice to 100% at 90 days.
    </p>

    <p>
      Your share depends on the notice period in effect when you collect. Withdrawing funds doesn't change that period.
      Operators already qualify for 100% of their Treasury earnings with their 365-day commitment.
    </p>

    <p>
      Suppose you've earned ₳100 on your Argon Bonds. With 45 days' notice, you collect ₳75 and the remaining ₳25 goes
      back to the Treasury's reward reserves. With 90 days' notice, you can collect and reinvest the full ₳100 right
      away.
    </p>

    <h2>Changing or Ending Your Commitment</h2>
    <p>
      To set or change your Treasury commitment, open Network Commitment from the account menu in Argon Desktop. Choose
      your notice period or select 0 days to end your commitment, then select Save Commitment.
    </p>

    <p>
      A longer notice period takes effect immediately. If you shorten it, your share of Treasury earnings decreases as
      your notice period counts down to the new setting. For example, reducing your notice from 90 days to 30 takes 60
      days, while reducing it to zero takes the full 90 days.
    </p>

    <p>
      Operators can't shorten or end their commitment while registered. All account commitments end automatically when
      circulation reaches one trillion ARGN.
    </p>

    <h2>Withdrawing Your Initial Investment Early <span class="font-light">(Coming Soon)</span></h2>
    <p>
      An upcoming update will let everyone with a commitment, including Operators, withdraw all or part of their initial
      investment without giving notice. You'll give up all of your account's earnings if you withdraw the full amount,
      or half of those earnings if you withdraw half. Until then, your usual notice period applies.
    </p>
  </DocContent>
</template>

<script setup lang="ts">
import DocContent from "@/screens/docs/DocContent.vue";
import DocHeader from "@/screens/docs/DocHeader.vue";
</script>
