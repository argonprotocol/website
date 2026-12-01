<template>
  <PageMetadata />
  <RouterView />
</template>

<script setup lang="ts">
import { onMounted, watch } from 'vue';
import { useRoute } from 'vue-router';
import PageMetadata from './PageMetadata.vue';
import Data from './lib/Data';

const route = useRoute();
let isMounted = false;

function refreshDocsData() {
  if (isMounted && /^\/docs(?:\/|$)/i.test(route.path)) void Data.fetchBasics();
}

onMounted(() => {
  isMounted = true;
  refreshDocsData();
});

watch(() => route.path, refreshDocsData);
</script>
