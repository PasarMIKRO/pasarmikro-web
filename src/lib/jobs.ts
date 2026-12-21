import { env } from 'cloudflare:workers';
import type { Locale } from '../i18n';

/**
 * Open jobs come from the PasarMIKRO CRM (Rekrutmen > Lowongan), where the team writes them in both languages.
 * The CRM's answer is kept in the Worker's cache for a few minutes, so a job opened or closed there shows here
 * within CACHE_SECONDS, and a busy careers page costs the CRM one request per few minutes.
 */
export interface Job {
  slug: string;
  /** the language the text is in: the one asked for, else the other one */
  locale: Locale;
  title: string;
  about: string;
  duties: string[];
  requirements: string[];
  offer: string[];
  department: string | null;
  location: string;
  employmentType: 'Full-time' | 'Part-time' | 'Contract' | 'Internship';
  postedAt: string | null;
  closesAt: string | null;
}

const CACHE_SECONDS = 300;

async function cachedJson<T>(path: string): Promise<T | null> {
  if (!env.CRM_URL) {
    if (import.meta.env.DEV) console.info('[jobs] CRM_URL is empty; no jobs');
    return null;
  }
  const url = `${env.CRM_URL.replace(/\/+$/, '')}/api/public/website${path}`;
  // caches.default is the Worker's own cache (absent in some dev setups)
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  const key = new Request(url);
  try {
    const hit = await cache?.match(key);
    if (hit) return (await hit.json()) as T;
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`CRM ${res.status}`);
    const body = await res.text();
    await cache?.put(key, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_SECONDS}` } }));
    return JSON.parse(body) as T;
  } catch (err) {
    console.error('[jobs] CRM unreachable', err);
    throw err;
  }
}

/** Open jobs, newest first. Throws when the CRM can't be reached (the page then shows its error state). */
export async function getOpenJobs(locale: Locale): Promise<Job[]> {
  return (await cachedJson<{ jobs: Job[] }>(`/jobs?locale=${locale}`))?.jobs ?? [];
}

/** One open job, or null when it is closed or unknown. */
export async function getOpenJob(locale: Locale, slug: string): Promise<Job | null> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return cachedJson<Job>(`/jobs/${slug}?locale=${locale}`);
}
