// @ts-check
import { defineConfig } from 'astro/config';

import cloudflare from '@astrojs/cloudflare';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';
import { defaultLocale, localePath, locales } from './src/i18n/index.ts';

// https://astro.build/config
export default defineConfig({
  site: 'https://www.pasarmikro.id',
  // Most pages are prerendered from /content; forms, the EUDR page and careers (jobs from the CRM) are server-rendered.
  output: 'server',

  // No Astro sessions, so the Cloudflare adapter does not create a KV namespace.
  session: false,

  adapter: cloudflare({ imageService: 'compile' }),

  i18n: {
    defaultLocale,
    locales,
    routing: { prefixDefaultLocale: false },
  },

  vite: {
    plugins: [tailwindcss()],
  },

  integrations: [
    sitemap({
      // Server-rendered pages are not discovered automatically. Open roles change in the CRM, so they are listed
      // live in /sitemap-careers.xml (src/pages/sitemap-careers.xml.ts) instead.
      customPages: ['/eudr/', '/talangin/', '/embedded-insurance/', '/contact/', '/career/'].flatMap((p) => locales.map((l) => `https://www.pasarmikro.id${localePath(l, p)}`)),
      i18n: { defaultLocale, locales: Object.fromEntries(locales.map((l) => [l, l])) },
    }),
  ],
});
