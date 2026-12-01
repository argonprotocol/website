import { createRouter, createWebHistory } from 'vue-router';
import { siteRoutes } from './routes';

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: siteRoutes,
  scrollBehavior(to, from, savedPosition) {
    // 1) Browser back/forward: restore previous scroll
    if (savedPosition) return savedPosition

    // 2) Anchor links like /about#team
    if (to.hash) {
      return { el: to.hash, behavior: 'smooth' }
    }

    // 3) Default: jump to top on new vaulting
    return { left: 0, top: 0 }
  }
})

export default router
