import { z } from 'zod';
import { locales, t, type Locale } from '../i18n';
import type { CrmPayload } from './crm';

const text = (max: number) => z.string().trim().max(max);
const optional = (max: number) =>
  text(max)
    .optional()
    .transform((v) => v || null);

const TALANGIN_COMMODITIES = ['coffee', 'cocoa', 'rice', 'corn', 'fishery', 'other'] as const;
const TALANGIN_COMMODITY_LABELS: Record<(typeof TALANGIN_COMMODITIES)[number], string> = {
  coffee: 'Coffee',
  cocoa: 'Cocoa',
  rice: 'Rice',
  corn: 'Corn',
  fishery: 'Fishery products',
  other: 'Other',
};

const INSURANCE_ROLES = ['insurer', 'programme', 'agribusiness', 'other'] as const;
const INSURANCE_ROLE_LABELS: Record<(typeof INSURANCE_ROLES)[number], string> = {
  insurer: 'Insurer',
  programme: 'Development programme, funder or government',
  agribusiness: 'Agribusiness, trader or cooperative',
  other: 'Other',
};

/** Contact form topics. Partnership/sales becomes a lead in the CRM; the others wait in its inbox for the team. */
export const CONTACT_TOPICS = ['sales', 'careers', 'media', 'support', 'other'] as const;

/** Contact page, EUDR program, Talangin quote and embedded insurance forms, all sent to the CRM. */
export const contactSchema = z.discriminatedUnion('source', [
  z.object({
    source: z.literal('contact'),
    locale: z.enum(locales as [Locale, ...Locale[]]),
    topic: z.enum(CONTACT_TOPICS),
    name: text(120).min(1),
    email: z.email().max(200),
    company: optional(200),
    phone: optional(50),
    message: text(5000).min(1),
  }),
  z.object({
    source: z.literal('eudr'),
    locale: z.enum(locales as [Locale, ...Locale[]]),
    name: text(120).min(1),
    email: z.email().max(200),
    company: text(200).min(1),
    phone: optional(50),
    commodity: z.enum(['coffee', 'cocoa', 'both']),
    role: z.enum(['exporter', 'cooperative', 'processor', 'eu-buyer']),
  }),
  // Talangin quote (/talangin/). A lead in the CRM; a WhatsApp number or an email is enough.
  z
    .object({
      source: z.literal('talangin'),
      locale: z.enum(locales as [Locale, ...Locale[]]),
      name: text(120).min(1),
      email: z.union([z.literal(''), z.email().max(200)]).optional().transform((v) => v || null),
      company: optional(200),
      phone: optional(50),
      po: text(30).regex(/\d/),
      commodity: z.enum(TALANGIN_COMMODITIES),
      term: z.coerce.number().int().min(3).max(45),
    })
    .refine((v) => v.email || v.phone, { message: 'email or phone', path: ['phone'] }),
  // Embedded insurance enquiry (/embedded-insurance/). A lead in the CRM; a WhatsApp number or an email is enough.
  z
    .object({
      source: z.literal('insurance'),
      locale: z.enum(locales as [Locale, ...Locale[]]),
      name: text(120).min(1),
      email: z.union([z.literal(''), z.email().max(200)]).optional().transform((v) => v || null),
      company: optional(200),
      phone: optional(50),
      role: z.enum(INSURANCE_ROLES),
      message: optional(2000),
    })
    .refine((v) => v.email || v.phone, { message: 'email or phone', path: ['phone'] }),
]);

export type ContactInput = z.infer<typeof contactSchema>;

/**
 * What the CRM gets for a contact, EUDR, Talangin or insurance submission (api-rs/src/website.rs). Choices go as
 * their English labels, which is what the team reads in the CRM. `page`: the page the form was on.
 */
export function contactPayload(input: ContactInput, id: string, page: string): CrmPayload {
  const common = { id, form: input.source, locale: input.locale, page, name: input.name, email: input.email, phone: input.phone, company: input.company };
  switch (input.source) {
    case 'contact':
      return { ...common, topic: input.topic, message: input.message };
    case 'insurance':
      return { ...common, role: INSURANCE_ROLE_LABELS[input.role], message: input.message };
    case 'talangin':
      return {
        ...common,
        commodity: TALANGIN_COMMODITY_LABELS[input.commodity],
        poValue: Number(input.po.replace(/\D/g, '')),
        termDays: input.term,
      };
    case 'eudr': {
      const en = t('en').form;
      return { ...common, commodity: en.commodities[input.commodity], role: en.roles[input.role] };
    }
  }
}

/** Job application form (/career/<slug>/). The CV arrives as a file and is checked by `isValidCv`. */
export const applySchema = z.object({
  roleSlug: text(120).min(1),
  locale: z.enum(locales as [Locale, ...Locale[]]),
  name: text(120).min(1),
  email: z.email().max(200),
  phone: optional(50),
  linkedinUrl: optional(300).refine((v) => v === null || /^https:\/\//.test(v), 'https link'),
  message: optional(5000),
});

/** What the CRM gets for a job application; the CV goes alongside (crm.ts adds its name and SHA-256). */
export function applicationPayload(app: z.infer<typeof applySchema>, id: string, page: string): CrmPayload {
  return {
    id,
    form: 'application',
    locale: app.locale,
    page,
    jobSlug: app.roleSlug,
    name: app.name,
    email: app.email,
    phone: app.phone,
    linkedin: app.linkedinUrl,
    message: app.message,
  };
}

// The team opens these files, so only document types are accepted. Keep in step with the form's `accept`.
export const CV_TYPES = ['.pdf', '.doc', '.docx'];
export const CV_MAX_BYTES = 5 * 1024 * 1024;

export function isValidCv(file: FormDataEntryValue | null): file is File {
  return (
    file instanceof File &&
    file.size > 0 &&
    file.size <= CV_MAX_BYTES &&
    CV_TYPES.some((ext) => file.name.toLowerCase().endsWith(ext))
  );
}

// First bytes of each accepted CV type. A PDF may have a few bytes before its header, so it is searched for.
const PDF_HEADER = '%PDF-';
const SIGNATURES: Record<string, number[]> = {
  '.docx': [0x50, 0x4b, 0x03, 0x04],
  '.doc': [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1],
};

/** True when the file's content matches its extension, so a renamed program or image is turned away. */
export async function hasCvSignature(file: File): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf')) return String.fromCharCode(...head).includes(PDF_HEADER);
  const sig = Object.entries(SIGNATURES).find(([ext]) => name.endsWith(ext))?.[1];
  return !!sig && sig.every((b, i) => head[i] === b);
}

// Largest form post each endpoint reads: a 5 MB CV plus fields (with room for a too-big CV to get its own
// message), and a contact message capped at 5,000 characters.
export const MAX_APPLY_BYTES = 10 * 1024 * 1024;
export const MAX_CONTACT_BYTES = 100 * 1024;

/** True when a form post is bigger than any real submission, or its size is unknown. Checked before reading it. */
export function bodyTooLarge(request: Request, max: number): boolean {
  const n = Number(request.headers.get('content-length'));
  return !(n > 0 && n <= max);
}

/** Only same-site paths are allowed as the redirect target after a no-JS submit. */
export function safeReturnPath(value: FormDataEntryValue | null): string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/';
}
