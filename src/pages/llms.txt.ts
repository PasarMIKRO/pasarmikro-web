// /llms.txt: a plain-text guide to PasarMIKRO for AI assistants and answer engines (llmstxt.org).
// Built from the same content as the site, so it stays current with every deploy.
import type { APIRoute } from 'astro';
import { localePath, t } from '../i18n';
import { getImpactMetrics, getPostList, postBase } from '../lib/content';
import { isLive } from '../lib/routes';
import { site } from '../lib/site';
import { embeddedInsurance, solutionHref, solutions } from '../content/solutions';

export const prerender = true;

export const GET: APIRoute = async () => {
  const en = t('en');
  const h = en.home;
  const url = (p: string) => new URL(p, site.url).href;
  const live = (p: string) => isLive(p);

  const metrics = (await getImpactMetrics()).map((m) => {
    const v = typeof m.data.value === 'string' ? m.data.value : m.data.value.en;
    return `- ${h.kpi[m.data.metric as keyof typeof h.kpi]}: ${v}${m.data.unit?.en ? ` ${m.data.unit.en}` : ''}`;
  });
  const posts = await getPostList(['insight', 'news', 'case-study'], 'en');
  const postLine = (p: (typeof posts)[number]) =>
    `- [${p.data.title}](${url(localePath(p.locale, `${postBase(p.data.type)}${p.slug}/`))}): ${p.data.seoDescription ?? p.data.excerpt}`;

  const products = [
    live('/eudr/') && `- [EUDR compliance program](${url('/eudr/')}): plot mapping, deforestation-free evidence and traceability for Indonesian coffee and cocoa sold to the EU (EUDR applies from 30 December 2026).`,
    live('/talangin/') && `- [Talangin trade credit](${url('/talangin/')}): pays a trader's suppliers upfront, up to 75% of the buyer's purchase order; the trader pays back when the buyer pays. [For corporate buyers](${url('/talangin/buyers/')}).`,
    live(embeddedInsurance.href) && `- [${embeddedInsurance.name.en}](${url(embeddedInsurance.href)}): ${embeddedInsurance.summary.en}`,
    ...solutions.filter((s) => !s.page && live(solutionHref(s))).map((s) => `- [${s.name.en}](${url(solutionHref(s))}): ${s.summary.en}`),
  ].filter(Boolean);

  const pages = [
    ['/about/', 'About PasarMIKRO'],
    ['/impact/', 'Impact figures and reports'],
    ['/case-studies/', 'Case studies'],
    ['/insights/', 'Insights and news'],
    ['/faq/', 'Frequently asked questions'],
    ['/contact/', 'Contact form'],
  ].filter(([p]) => live(p)).map(([p, label]) => `- [${label}](${url(p)})`);

  const body = `# ${site.name}

> ${h.missionBody}

Mission: ${h.missionTitle}.

${site.name} (${site.legalName}) is based in Jakarta, Indonesia. It works with smallholder farmers, collectors, traders, cooperatives, agribusinesses, corporate buyers, insurers and development programs. Commodities include coffee, cocoa, rice, corn, rubber, spices, rattan and livestock. The site is in English and Bahasa Indonesia (Indonesian pages are under ${url('/id/')}).

## What PasarMIKRO does

${h.missionPillars.map((p) => `- ${p.title}: ${p.body}`).join('\n')}

## Products and solutions

${products.join('\n')}
- [All solutions](${url('/solutions/')})

## Key figures (public, cumulative)

${metrics.join('\n')}

## Pages

${pages.join('\n')}

## Contact

- Email: ${site.email}
- Phone: ${site.phone}
- WhatsApp: +${site.whatsapp}
- Address: ${site.address.join(', ')}
- LinkedIn: ${site.linkedin}
- Android app: ${site.playStore}

## Articles

${posts.map(postLine).join('\n')}
`;
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
};
