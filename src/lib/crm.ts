import { env } from 'cloudflare:workers';

/**
 * Every form on the site is sent to the PasarMIKRO CRM, which keeps it in "Formulir Masuk" and turns it into a lead,
 * a job applicant (with the CV) or a message for the team. The CRM is the only copy, so this reports failure and the
 * form then asks the visitor to try again or email us, instead of losing the submission.
 *
 * The post is signed: X-PM-Timestamp (unix seconds) and X-PM-Signature = hex HMAC-SHA256(CRM_FORM_SECRET,
 * "<timestamp>.<payload JSON>"). With a CV it is multipart: the signed JSON in `payload`, the file in `cv`, and the
 * file's SHA-256 inside the payload (cvSha256), so the file is covered by the signature too.
 */

export type CrmPayload = Record<string, string | number | null | undefined>;
/** ok; closed (the job is no longer open); cv (the CRM refused the file); error (anything else). */
export type CrmResult = 'ok' | 'closed' | 'cv' | 'error';

const encoder = new TextEncoder();
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sign(secret: string, timestamp: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(`${timestamp}.${payload}`)));
}

export async function sha256(data: ArrayBuffer): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', data));
}

/** A new id for one submission: the CRM ignores a second post with the same id (a retry). */
export const submissionId = () => crypto.randomUUID().replaceAll('-', '');

/** The signed request, built apart from sending so it can be tested. */
export async function buildRequest(url: string, secret: string, payload: CrmPayload, cv?: File, now = Date.now()): Promise<Request> {
  const body: CrmPayload = { ...payload };
  let cvBytes: ArrayBuffer | undefined;
  if (cv) {
    cvBytes = await cv.arrayBuffer();
    body.cvName = cv.name;
    body.cvSha256 = await sha256(cvBytes);
  }
  const json = JSON.stringify(body);
  const timestamp = String(Math.floor(now / 1000));
  const headers = new Headers({ 'X-PM-Timestamp': timestamp, 'X-PM-Signature': await sign(secret, timestamp, json), Accept: 'application/json' });
  const target = `${url.replace(/\/+$/, '')}/api/public/website/submissions`;
  if (!cv || !cvBytes) {
    headers.set('Content-Type', 'application/json');
    return new Request(target, { method: 'POST', headers, body: json });
  }
  const form = new FormData();
  form.append('payload', new Blob([json], { type: 'application/json' }), 'payload.json');
  form.append('cv', new File([cvBytes], cv.name, { type: cv.type || 'application/octet-stream' }));
  return new Request(target, { method: 'POST', headers, body: form });
}

/** The CRM's answer -> what the form tells the visitor. */
export function resultOf(status: number, body: { ok?: boolean; error?: string } | null): CrmResult {
  if (status >= 200 && status < 300 && body?.ok) return 'ok';
  if (status === 409 || body?.error === 'closed') return 'closed';
  if (body?.error === 'cv') return 'cv';
  return 'error';
}

export async function sendToCrm(payload: CrmPayload, cv?: File): Promise<CrmResult> {
  if (!env.CRM_FORM_SECRET || !env.CRM_URL) {
    if (import.meta.env.DEV) {
      console.info('[crm] CRM_URL or CRM_FORM_SECRET is empty; not sent:\n' + JSON.stringify({ ...payload, cv: cv?.name }, null, 2));
      return 'ok';
    }
    console.error('[crm] CRM_URL or CRM_FORM_SECRET is not set');
    return 'error';
  }
  try {
    const res = await fetch(await buildRequest(env.CRM_URL, env.CRM_FORM_SECRET, payload, cv), { signal: AbortSignal.timeout(20_000) });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    const result = resultOf(res.status, body);
    if (result === 'error') console.error(`[crm] submission refused: ${res.status} ${body?.error ?? ''}`);
    return result;
  } catch (err) {
    console.error('[crm] submission failed', err);
    return 'error';
  }
}
