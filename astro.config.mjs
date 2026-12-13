// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import pagefind from 'astro-pagefind';

// https://astro.build/config
export default defineConfig({
  site: 'https://kssmi.com',
  output: 'static',
  // The dev toolbar overlaps mobile cookie controls in the local preview.
  devToolbar: { enabled: false },
  // Preserve legacy misspellings while product tags use the canonical slug.
  redirects: {
    '/product/fashion-eyवear/': '/product/fashion-eyewear/',
    '/hi/product/fashion-eyवear/': '/hi/product/fashion-eyewear/',
  },
  // Preserve Astro 6's HTML-aware whitespace behavior after upgrading to
  // Astro 7, whose new default uses JSX-style whitespace compression.
  compressHTML: true,
  prefetch: {
    prefetchAll: false,        // Don't auto-prefetch every link on the page
    defaultStrategy: 'viewport', // Prefetch as soon as the link is visible on screen
  },
  integrations: [pagefind()],
  i18n: {
    defaultLocale: 'en',
    locales: [
      'en', 'it', 'es', 'fr', 'de', 'pt', 'ru', 'ja', 'tr', 'ar', 'ko', 'zh', 'hi', 'vi', 'jv', 'ms', 'tg'
    ],
    routing: {
      prefixDefaultLocale: false
    }
  },
  build: {
    format: 'directory',
    // Inline only small CSS chunks to remove high-latency render-blocking requests. The main
    // Tailwind/critical bundle stays hashed and external; generate-csp-hashes.mjs hashes any
    // resulting inline styles before deployment, so the strict static CSP remains valid.
    inlineStylesheets: 'auto'
  },
  vite: {
    build: {
      // Keep bundled <script> modules external. Astro inlines small ones as
      // <script type="module">, and after a ClientRouter navigation that ends
      // with an inline module it appends a data: module to wait for it, which
      // the strict static CSP (script-src without data:) blocks (R-31).
      assetsInlineLimit: (filePath, content) => {
        if (filePath.endsWith('.js')) return false;
        // Keep the small home card styles in the HTML without inlining shared site CSS.
        if (filePath.endsWith('.css') && content.length <= 8192 &&
            content.includes('.con-point') && content.includes('.mat-point')) return true;
        return undefined;
      },
    },
    plugins: [
      tailwindcss(),
      {
        name: 'english-inquiry-preview',
        // Astro treats a trailing /en/ as a default-locale prefix in dev.
        // Keep the public path and the static output identical.
        configureServer(server) {
          server.middlewares.use((req, _res, next) => {
            req.url = req.url?.replace(/^\/inquiry-form\/en\/?(?=\?|$)/, '/inquiry-form/english/');
            next();
          });
        },
      },
    ],
    server: {
      watch: {
        usePolling: true,
        interval: 300
      }
    }
  }
});
