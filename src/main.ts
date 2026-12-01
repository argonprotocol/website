import './main.css';
import { createApp, createSSRApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import { setPageSnapshot, type PageSnapshot } from './lib/PageSnapshot';

const root = document.querySelector('#app');
const snapshotSource = document.querySelector('#page-snapshot')?.textContent;
const snapshot = snapshotSource ? JSON.parse(snapshotSource) as PageSnapshot : undefined;
setPageSnapshot(snapshot);
const app = root?.hasAttribute('data-prerendered') && !snapshot?.notFound ? createSSRApp(App) : createApp(App);

app.use(createPinia())
app.use(router)

router.isReady().then(() => {
  const isInvite = router.currentRoute.value.matched.some(route => route.path === '/invite/:inviteEnvelope');
  // Private invites keep their client-rendered UI even though static hosting returns 404.
  if (!snapshot?.notFound || isInvite) app.mount('#app');
});
