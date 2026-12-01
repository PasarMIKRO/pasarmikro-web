// Pages that exist. Navigation, footer and in-page links only point at these, so no link
// leads to a 404 while the rest of the site is still being built. Add a path when its page ships.
import { solutions } from '../content/solutions';

const live = new Set<string>([
  '/',
  '/about/',
  '/solutions/',
  ...solutions.filter((s) => !s.page).map((s) => `/solutions/${s.slug}/`),
  '/eudr/',
  '/talangin/',
  '/talangin/buyers/',
  '/embedded-insurance/',
  '/contact/',
  '/privacy-policy/',
  '/terms-and-conditions/',
  '/case-studies/',
  '/insights/',
  '/faq/',
  '/team/',
  '/career/',
  '/life-at-pasarmikro/',
  '/impact/',
]);

export const isLive = (path: string) => live.has(path);
