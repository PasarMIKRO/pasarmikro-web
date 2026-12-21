import type { APIRoute } from 'astro';
import { sendToCrm, submissionId } from '../../lib/crm';
import { applicationPayload, applySchema, bodyTooLarge, hasCvSignature, isValidCv, MAX_APPLY_BYTES, safeReturnPath } from '../../lib/forms';
import { verifyTurnstile } from '../../lib/turnstile';

type Failure = 'verification' | 'invalid' | 'cv' | 'closed' | 'server';

// Job application form on /career/<slug>/. Sent to the CRM with the CV, where it becomes an applicant on the job.
export const POST: APIRoute = async ({ request, clientAddress, redirect }) => {
  const wantsJson = request.headers.get('accept')?.includes('application/json') ?? false;
  if (bodyTooLarge(request, MAX_APPLY_BYTES)) {
    return wantsJson ? Response.json({ ok: false, error: 'cv' }, { status: 413 }) : new Response('Upload too large', { status: 413 });
  }
  const form = await request.formData();
  const back = safeReturnPath(form.get('return_to'));

  const respond = (status: number, error?: Failure) => {
    if (wantsJson) return Response.json({ ok: !error, error }, { status });
    const url = new URL(back, request.url);
    url.searchParams.set(error ? 'error' : 'sent', error ?? '1');
    url.hash = 'contact-form';
    return redirect(url.pathname + url.search + url.hash, 303);
  };

  if (!(await verifyTurnstile(form.get('cf-turnstile-response'), clientAddress))) return respond(403, 'verification');

  // A missing or unsuitable CV gets its own message; everything else is "check the fields".
  const cv = form.get('cv');
  if (!isValidCv(cv) || !(await hasCvSignature(cv))) return respond(400, 'cv');
  const parsed = applySchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return respond(400, 'invalid');
  const app = parsed.data;

  // The CRM checks that the job is still open (409 'closed' when it is not).
  const result = await sendToCrm(applicationPayload(app, submissionId(), back), cv);
  if (result === 'ok') return respond(200);
  if (result === 'closed') return respond(409, 'closed');
  if (result === 'cv') return respond(400, 'cv');
  return respond(502, 'server');
};
