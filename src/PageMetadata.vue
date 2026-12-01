<template>
  <Teleport v-if="prerender || isMounted" to="head" :disabled="prerender">
    <template v-if="route.path.replace(/\/$/, '') === '/why-its-better'">
      <title>The Better Stablecoin | Argon</title>
      <meta name="description" content="Argon solves the biggest problems of fiat money and digital stablecoins: inflation, the collapse of fiat money, and death spirals.">
      <link rel="canonical" href="https://argon.network/why-its-better">
    </template>
    <template v-else-if="article">
      <title>{{ article.title }} — Argon</title>
      <meta name="description" :content="article.summary">
      <link rel="canonical" :href="article.url">
    </template>
    <template v-else-if="doc">
      <title>{{ Array.isArray(doc.title) ? doc.title.join(' — ') : doc.title }} | Argon</title>
      <meta name="description" :content="`Read about ${Array.isArray(doc.title) ? doc.title.join(' — ') : doc.title} in the Argon documentation.`">
      <link rel="canonical" :href="`https://argon.network${doc.path}`">
    </template>
    <template v-else-if="path === '/'">
      <title>Argon - The Better Stablecoin</title>
      <meta name="description" content="Argon uses Bitcoin’s pricing volatility to create a new type of decentralized stabilization mechanism, protected from inflation and independent of fiat money.">
      <link rel="canonical" href="https://argon.network/">
    </template>
    <template v-else-if="path === '/desktop-app'">
      <title>Desktop App | Argon</title>
      <meta name="description" content="Get started with the Argon Desktop app for MacOS, Windows, and Linux.">
      <link rel="canonical" href="https://argon.network/desktop-app">
    </template>
    <template v-else-if="path === '/launch-plan'">
      <title>Launch Plan | Argon</title>
      <meta name="description" content="Argon's path to becoming a global transactional currency, from bootstrapping the network to voluntary adoption.">
      <link rel="canonical" href="https://argon.network/launch-plan">
    </template>
    <template v-else-if="path === '/updates'">
      <title>Updates | Argon</title>
      <meta name="description" content="The latest Argon releases, announcements, and updates.">
      <link rel="canonical" href="https://argon.network/updates">
    </template>
    <template v-else-if="path === '/mainnet' || path === '/testnet'">
      <title>{{ path === '/mainnet' ? 'Mainnet' : 'Testnet' }} | Argon</title>
      <meta name="description" :content="`Argon ${path === '/mainnet' ? 'mainnet' : 'testnet'} prices, circulation, mining, and vaulting statistics.`">
      <link rel="canonical" :href="`https://argon.network${path}`">
    </template>
    <template v-else-if="path === '/trade' || path.startsWith('/invite/')">
      <title>Argon - The Better Stablecoin</title>
      <meta name="robots" content="noindex, nofollow">
    </template>
    <template v-else>
      <title>Page Not Found | Argon</title>
      <meta name="robots" content="noindex, nofollow">
    </template>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { canonicalPath, docEntries } from './lib/sitePaths';
import { updatesFeed } from './lib/Updates';

defineProps<{ prerender?: boolean }>();

const route = useRoute();
const isMounted = ref(false);
const path = computed(() => canonicalPath(route.path));
const article = computed(() => updatesFeed.value.items.find(item => path.value === `/updates/${item.id}`));
const doc = computed(() => docEntries().find(item => item.path === path.value
  .replace(/\/(?:index|overview)$/, '').replace(/^\/docs\/getting-started$/, '/docs')));

onMounted(() => {
  document.head.querySelectorAll('title, meta[name="description"], link[rel="canonical"], meta[name="robots"]')
    .forEach(element => element.remove());
  isMounted.value = true;
});
</script>
