import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({ env: {} }));
const { buildRequest, resultOf, sha256, sign } = await import('./crm');

describe('sign', () => {
  // The same vector as signature_checks_secret_body_and_time in the CRM (api-rs/src/website.rs): both sides must agree.
  it('is hex HMAC-SHA256 of "<timestamp>.<payload>"', async () => {
    expect(await sign('s3cret', '1000', '{"a":1}')).toBe('bead79479adfd3979f56c8c8ead5b99e08e19dbc7ccaf6482d40a6250bb4ecd6');
  });
});

describe('buildRequest', () => {
  const payload = { id: 'abc12345', form: 'contact', name: 'Ani' };

  it('posts signed JSON to the CRM', async () => {
    const req = await buildRequest('https://crm.example/', 'k', payload, undefined, 1_700_000_000_000);
    expect(req.url).toBe('https://crm.example/api/public/website/submissions');
    expect(req.headers.get('content-type')).toBe('application/json');
    expect(req.headers.get('x-pm-timestamp')).toBe('1700000000');
    const body = await req.text();
    expect(JSON.parse(body)).toEqual(payload);
    expect(req.headers.get('x-pm-signature')).toBe(await sign('k', '1700000000', body));
  });

  it('sends a CV as multipart, with its SHA-256 inside the signed payload', async () => {
    const cv = new File([new TextEncoder().encode('%PDF-1.7 test')], 'cv.pdf', { type: 'application/pdf' });
    const req = await buildRequest('https://crm.example', 'k', payload, cv, 1_700_000_000_000);
    const form = await req.formData();
    const json = await (form.get('payload') as File).text();
    const sent = JSON.parse(json);
    expect(sent).toMatchObject({ ...payload, cvName: 'cv.pdf', cvSha256: await sha256(await cv.arrayBuffer()) });
    expect(req.headers.get('x-pm-signature')).toBe(await sign('k', '1700000000', json));
    expect(await (form.get('cv') as File).text()).toBe('%PDF-1.7 test');
  });
});

describe('resultOf', () => {
  it.each([
    [200, { ok: true }, 'ok'],
    [200, { ok: true, duplicate: true }, 'ok'],
    [409, { ok: false, error: 'closed' }, 'closed'],
    [400, { ok: false, error: 'cv' }, 'cv'],
    [401, { ok: false, error: 'unauthorized' }, 'error'],
    [503, { ok: false, error: 'off' }, 'error'],
    [502, null, 'error'],
  ] as const)('%i %j → %s', (status, body, out) => {
    expect(resultOf(status, body)).toBe(out);
  });
});
