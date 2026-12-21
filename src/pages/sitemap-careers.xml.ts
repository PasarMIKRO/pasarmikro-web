import type { APIRoute } from 'astro';
import { localePath, locales } from '../i18n';
import { getOpenJobs } from '../lib/jobs';

// Open roles change in the CRM, not at build time, so their URLs are listed here live (robots.txt points to it).
export const GET: APIRoute = async () => {
  let slugs: string[] = [];
  try {
    slugs = (await getOpenJobs('en')).map((j) => j.slug);
  } catch {
    // CRM unreachable: an empty list, crawlers come back later
  }
  const urls = slugs.flatMap((slug) => locales.map((l) => `https://www.pasarmikro.id${localePath(l, `/career/${slug}/`)}`));
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
};
