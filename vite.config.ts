import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import svgLoader from 'vite-svg-loader';
import { activeDocsPlugin } from './build/activeDocs';
import { bundledDataPlugin } from './build/bundledData';
import { prerenderSitePlugin } from './build/prerenderSite';
// import vueDevTools from 'vite-plugin-vue-devtools';

// https://vitejs.dev/config/
export default defineConfig({
  build: { manifest: true },
  plugins: [
    activeDocsPlugin(),
    bundledDataPlugin(),
    prerenderSitePlugin(),
    vue(),
    tailwindcss(),
    svgLoader(),
    // vueDevTools(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  }
})
