import { getOrganizationById } from '@cio/db/queries/organization';
import {
  createOrganizationContactIfMissing,
  getSitePageWithOrganization,
  insertFormSubmission,
  listFormSubmissions
} from '@cio/db/queries/site';
import { emitWebhookEvent } from '@cio/core/services/webhook/emit';
import { SERVER_EVENTS, trackServerEvent } from '@cio/tracking';
import {
  SITE_FORM_HONEYPOT_FIELD,
  SITE_FORM_SUBMISSIONS_EXPORT_MAX_ROWS,
  ZSiteFormField,
  type TListSiteFormSubmissionsQuery,
  type TSiteFormBlockProps,
  type TSubmitSiteForm
} from '@cio/utils/validation/site';
import * as z from 'zod';
import { AppError, ErrorCodes } from '@api/utils/errors';

import { isSitePaidOrg, requireSite, requireSitePage } from './context';
import { listDocumentBlocks } from './draft';

type TFormField = z.infer<typeof ZSiteFormField>;
type TFieldValue = string | boolean;

const TEXT_MAX_LENGTH = 500;
const EXPORT_PAGE_SIZE = 1000;
const TEL_REGEX = /^\+?[0-9 ()\-.]{3,32}$/;

function invalidField(fieldId: string, message: string) {
  return new AppError(message, ErrorCodes.SITE_FORM_INVALID, 422, fieldId);
}

function parseFieldValue(field: TFormField, raw: TFieldValue | undefined): TFieldValue | undefined {
  if (field.type === 'checkbox') {
    if (raw !== undefined && typeof raw !== 'boolean') throw invalidField(field.id, 'Expected true or false');

    if (field.required && raw !== true) throw invalidField(field.id, 'This field is required');

    return raw;
  }

  if (raw !== undefined && typeof raw !== 'string') throw invalidField(field.id, 'Expected text');

  const value = raw?.trim() ?? '';

  if (value === '') {
    if (field.required) throw invalidField(field.id, 'This field is required');

    return undefined;
  }

  if (field.type === 'email' && !z.email().safeParse(value).success)
    throw invalidField(field.id, 'Enter a valid email');

  if (field.type === 'tel' && !TEL_REGEX.test(value)) throw invalidField(field.id, 'Enter a valid phone number');

  if (field.type === 'select' && !field.options?.includes(value))
    throw invalidField(field.id, 'Choose one of the options');

  if (field.type !== 'textarea' && value.length > TEXT_MAX_LENGTH)
    throw invalidField(field.id, 'This value is too long');

  return value;
}

/**
 * Validates a visitor's answers against the published form block. Fields the block does not define are rejected,
 * empty optional fields are dropped.
 */
export function parseFormSubmissionFields(
  fields: TFormField[],
  submitted: Record<string, TFieldValue>
): Record<string, TFieldValue> {
  const definedIds = new Set(fields.map((field) => field.id));
  const unknownId = Object.keys(submitted).find((fieldId) => !definedIds.has(fieldId));

  if (unknownId) throw invalidField(unknownId, 'Unknown field');

  const parsed: Record<string, TFieldValue> = {};

  for (const field of fields) {
    const value = parseFieldValue(field, submitted[field.id]);

    if (value !== undefined) parsed[field.id] = value;
  }

  return parsed;
}

/**
 * Stores a public form submission against the form's published block. A filled honeypot is accepted and dropped
 * without a trace so bots learn nothing. The sender is added to the org's contacts only when no contact with that
 * email exists.
 */
export async function submitSiteFormService(
  pageId: string,
  blockId: string,
  body: TSubmitSiteForm,
  viewer: { orgRoles: Record<string, number> }
) {
  const notFound = () => new AppError('Form not found', ErrorCodes.SITE_FORM_NOT_FOUND, 404);
  const page = await getSitePageWithOrganization(pageId);

  if (!page || page.status !== 'PUBLISHED' || !page.publishedDocument) throw notFound();

  const organization = await getOrganizationById(page.organizationId);

  if (!organization || organization.isRestricted) throw notFound();

  const block = listDocumentBlocks(page.publishedDocument).find(
    (candidate) => candidate.id === blockId && candidate.type === 'form'
  );

  if (!block) throw notFound();

  if (!(await isSitePaidOrg(organization.id))) throw notFound();

  if (page.access === 'learners' && viewer.orgRoles[organization.id] === undefined) {
    throw new AppError('This form is for learners only', ErrorCodes.SITE_LEARNERS_ONLY, 403);
  }

  if (body[SITE_FORM_HONEYPOT_FIELD]) return { submissionId: null, successMessage: null, redirect: null };

  const props = block.props as TSiteFormBlockProps;
  const fields = parseFormSubmissionFields(props.fields, body.fields);
  const email = props.fields.find((field) => field.type === 'email' && typeof fields[field.id] === 'string');
  const name = props.fields.find((field) => field.type === 'text' && typeof fields[field.id] === 'string');
  const phone = props.fields.find((field) => field.type === 'tel' && typeof fields[field.id] === 'string');
  const message = props.fields.find((field) => field.type === 'textarea' && typeof fields[field.id] === 'string');

  const contact = email
    ? await createOrganizationContactIfMissing(organization.id, {
        email: fields[email.id] as string,
        name: name ? (fields[name.id] as string) : null,
        phone: phone ? (fields[phone.id] as string) : null,
        message: message ? (fields[message.id] as string) : null
      })
    : null;

  const submission = await insertFormSubmission({
    siteId: page.siteId,
    pageId: page.id,
    blockId,
    fields,
    contactId: contact?.id ?? null
  });

  await emitWebhookEvent(organization.id, 'site.form.submitted', {
    submissionId: submission.id,
    pageId: page.id,
    pageSlug: page.slug,
    blockId,
    formTitle: props.title ?? null,
    contactId: contact?.id ?? null,
    fields,
    submittedAt: submission.createdAt
  });

  trackServerEvent({
    eventType: SERVER_EVENTS.FORM_SUBMIT,
    orgId: organization.id,
    path: `/${page.slug}`,
    props: { pageId: page.id, blockId }
  });

  return {
    submissionId: submission.id,
    successMessage: props.successMessage ?? null,
    redirect: props.redirect ?? null
  };
}

async function resolveSubmissionFilters(orgId: string, filters: { pageId?: string; blockId?: string }) {
  const site = await requireSite(orgId);

  if (filters.pageId) await requireSitePage(site.id, filters.pageId);

  return site;
}

export async function listSiteFormSubmissionsService(orgId: string, query: TListSiteFormSubmissionsQuery) {
  const site = await resolveSubmissionFilters(orgId, query);
  const { items, total } = await listFormSubmissions(site.id, {
    pageId: query.pageId,
    blockId: query.blockId,
    limit: query.limit,
    offset: (query.page - 1) * query.limit
  });

  return { items, total, page: query.page, limit: query.limit };
}

function escapeCsvCell(value: TFieldValue | null | undefined): string {
  if (value === null || value === undefined) return '';

  const text = String(value);
  const defused = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;

  return /[",\n\r]/.test(defused) ? `"${defused.replace(/"/g, '""')}"` : defused;
}

/**
 * Submissions as CSV, newest first, capped at SITE_FORM_SUBMISSIONS_EXPORT_MAX_ROWS rows. Cells that a spreadsheet
 * would read as a formula are prefixed with an apostrophe.
 */
export async function exportSiteFormSubmissionsCsv(orgId: string, filters: { pageId?: string; blockId?: string }) {
  const site = await resolveSubmissionFilters(orgId, filters);
  const rows: Awaited<ReturnType<typeof listFormSubmissions>>['items'] = [];

  while (rows.length < SITE_FORM_SUBMISSIONS_EXPORT_MAX_ROWS) {
    const { items } = await listFormSubmissions(site.id, { ...filters, limit: EXPORT_PAGE_SIZE, offset: rows.length });

    rows.push(...items);

    if (items.length < EXPORT_PAGE_SIZE) break;
  }

  const fieldIds = [...new Set(rows.flatMap((row) => Object.keys(row.fields)))];
  const header = ['submittedAt', 'pageId', 'blockId', ...fieldIds].map(escapeCsvCell).join(',');
  const lines = rows
    .slice(0, SITE_FORM_SUBMISSIONS_EXPORT_MAX_ROWS)
    .map((row) =>
      [row.createdAt, row.pageId, row.blockId, ...fieldIds.map((fieldId) => row.fields[fieldId])]
        .map(escapeCsvCell)
        .join(',')
    );

  return [header, ...lines].join('\n');
}
