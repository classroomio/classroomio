import { AppError, ErrorCodes } from '@api/utils/errors';

import { env } from '@cio/core/config/env';
import { getActiveOrganizationPlan, getOrganizationById, getOrganizations } from '@cio/db/queries/organization';
import { isFirstPartyOrgSiteHost } from '@cio/utils/functions';
import { PLAN_FEATURE, hasPlanFeature } from '@cio/utils/plans';
import { updateOrg } from '@api/services/organization';
import { parse } from 'tldts';

export type DomainSetupStatus =
  | 'reconnect_required'
  | 'pending_dns'
  | 'pending_verification'
  | 'verified'
  | 'removed'
  | 'error';

export interface DomainDnsRecord {
  type: 'A' | 'CNAME' | 'TXT';
  name: string;
  value: string;
  status: 'pending' | 'active';
}

export interface DomainSetupResult {
  hostname: string;
  status: DomainSetupStatus;
  verified: boolean;
  reconnectRequired: boolean;
  message: string;
  provider: 'approximated';
  dnsRecords: DomainDnsRecord[];
  validationErrors: string[];
}

interface ApproximatedVhost {
  incoming_address: string;
  target_address?: string;
  dns_pointed_at?: string;
  has_ssl?: boolean;
  is_resolving?: boolean;
  apx_hit?: boolean;
  status?: string;
  ssl_active_from?: string | null;
  ssl_active_until?: string | null;
}

const SUPPORTED_CUSTOM_DOMAIN_PATTERN = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

const APPROXIMATED_BASE_URL = 'https://cloud.approximated.app/api';

function ensureApproximatedConfig() {
  const missing = [
    ['APPROXIMATED_API_KEY', env.APPROXIMATED_API_KEY],
    ['APPROXIMATED_TARGET_ADDRESS', env.APPROXIMATED_TARGET_ADDRESS]
  ].filter(([, value]) => !value);

  if (missing.length > 0) {
    console.error(`Missing Approximated config: ${missing.map(([key]) => key).join(', ')}`);
    throw customDomainUnavailable();
  }

  if (!env.APPROXIMATED_DNS_TARGET_IP && !env.APPROXIMATED_DNS_TARGET_CNAME) {
    console.error(
      'Set APPROXIMATED_DNS_TARGET_IP and/or APPROXIMATED_DNS_TARGET_CNAME so customers know where to point their DNS.'
    );
    throw customDomainUnavailable();
  }
}

function customDomainUnavailable() {
  return new AppError('Custom domains are not set up on this instance', ErrorCodes.CUSTOM_DOMAIN_UNAVAILABLE, 409);
}

async function approximatedRequest<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  ensureApproximatedConfig();

  const response = await fetch(`${APPROXIMATED_BASE_URL}${path}`, {
    ...init,
    headers: {
      'api-key': env.APPROXIMATED_API_KEY!,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(init.headers ?? {})
    }
  });

  if (response.status === 404) {
    return null;
  }

  const text = await response.text();
  const payload = text ? (JSON.parse(text) as unknown) : null;

  if (!response.ok) {
    const message =
      (payload as { message?: string } | null)?.message ??
      (payload as { error?: string } | null)?.error ??
      `Approximated ${init.method ?? 'GET'} ${path} failed`;

    throw new AppError(
      message,
      response.status === 409 ? ErrorCodes.CONFLICT : ErrorCodes.INTERNAL_ERROR,
      (response.status || 500) as 400 | 401 | 403 | 404 | 409 | 422 | 500
    );
  }

  if (payload && typeof payload === 'object' && 'data' in payload) {
    return (payload as { data: T }).data;
  }

  return payload as T;
}

function buildDnsRecords(hostname: string, vhost?: ApproximatedVhost | null): DomainDnsRecord[] {
  const targetIp = env.APPROXIMATED_DNS_TARGET_IP;
  const targetCname = env.APPROXIMATED_DNS_TARGET_CNAME;
  const isApex = !parse(hostname).subdomain;

  const records: DomainDnsRecord[] = [];
  const isResolvingToTarget = Boolean(
    vhost?.is_resolving && (vhost?.dns_pointed_at === targetIp || vhost?.dns_pointed_at === targetCname)
  );
  const status: 'pending' | 'active' = isResolvingToTarget ? 'active' : 'pending';

  if (targetIp) {
    records.push({ type: 'A', name: hostname, value: targetIp, status });
  }

  // A CNAME is invalid at the zone apex, so only offer it for subdomains.
  if (targetCname && !isApex) {
    records.push({ type: 'CNAME', name: hostname, value: targetCname, status });
  }

  return records;
}

function mapDomainStatus(vhost?: ApproximatedVhost | null): DomainSetupStatus {
  if (!vhost) {
    return 'reconnect_required';
  }

  if (vhost.has_ssl && vhost.is_resolving) {
    return 'verified';
  }

  if (!vhost.is_resolving) {
    return 'pending_dns';
  }

  // Resolving but cert/proxy still finalizing.
  return 'pending_verification';
}

function getStatusMessage(status: DomainSetupStatus) {
  switch (status) {
    case 'reconnect_required':
      return 'Reconnect this custom domain to generate new setup records.';
    case 'pending_dns':
      return 'Add the DNS A record below, then refresh verification.';
    case 'pending_verification':
      return 'DNS resolves correctly. SSL issuance is still in progress.';
    case 'verified':
      return 'Custom domain verified.';
    case 'removed':
      return 'Custom domain removed.';
    case 'error':
    default:
      return 'Custom domain exists, but verification is not complete yet.';
  }
}

function toDomainSetupResult(hostname: string, vhost?: ApproximatedVhost | null): DomainSetupResult {
  const status = mapDomainStatus(vhost);

  return {
    hostname,
    status,
    verified: status === 'verified',
    reconnectRequired: status === 'reconnect_required',
    message: getStatusMessage(status),
    provider: 'approximated',
    dnsRecords: status === 'reconnect_required' ? [] : buildDnsRecords(hostname, vhost),
    validationErrors: []
  };
}

export function normalizeCustomDomain(domain: string) {
  return domain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .replace(/\.$/, '');
}

export function assertSupportedCustomDomain(domain: string) {
  if (!SUPPORTED_CUSTOM_DOMAIN_PATTERN.test(domain)) {
    throw new AppError(
      'Enter a valid domain like yourwebsite.com or courses.yourwebsite.com.',
      ErrorCodes.VALIDATION_ERROR,
      400,
      'domain'
    );
  }

  if (isFirstPartyOrgSiteHost(domain, env.FIRST_PARTY_ORG_SITE_HOSTS)) {
    return;
  }

  if (domain.includes('classroomio.com') || domain.includes('myclassroomio.com')) {
    throw new AppError("Domain cannot contain 'classroomio'", ErrorCodes.VALIDATION_ERROR, 400, 'domain');
  }
}

async function getVhost(hostname: string): Promise<ApproximatedVhost | null> {
  return approximatedRequest<ApproximatedVhost>(`/vhosts/by/incoming/${encodeURIComponent(hostname)}`, {
    method: 'GET'
  });
}

async function createVhost(hostname: string): Promise<ApproximatedVhost> {
  const created = await approximatedRequest<ApproximatedVhost>('/vhosts', {
    method: 'POST',
    body: JSON.stringify({
      incoming_address: hostname,
      target_address: env.APPROXIMATED_TARGET_ADDRESS!,
      target_ports: '443'
    })
  });

  if (!created) {
    throw new AppError('Approximated did not return a vhost', ErrorCodes.INTERNAL_ERROR, 500);
  }

  return created;
}

export async function connectDomain(hostname: string): Promise<DomainSetupResult> {
  const existing = await getVhost(hostname);
  const vhost = existing ?? (await createVhost(hostname));
  return toDomainSetupResult(hostname, vhost);
}

export async function refreshDomain(hostname: string): Promise<DomainSetupResult> {
  const vhost = await getVhost(hostname);
  return toDomainSetupResult(hostname, vhost);
}

export async function removeDomain(hostname: string): Promise<DomainSetupResult> {
  await approximatedRequest<null>(`/vhosts/by/incoming/${encodeURIComponent(hostname)}`, {
    method: 'DELETE'
  });

  return {
    hostname,
    status: 'removed',
    verified: false,
    reconnectRequired: false,
    message: getStatusMessage('removed'),
    provider: 'approximated',
    dnsRecords: [],
    validationErrors: []
  };
}

/** Free-plan orgs cannot connect a custom domain. Self-hosted deployments always can. */
export async function orgCanUseCustomDomain(orgId: string): Promise<boolean> {
  if (env.PUBLIC_IS_SELFHOSTED === 'true') return true;

  const activePlan = await getActiveOrganizationPlan(orgId);

  return hasPlanFeature(activePlan?.planName, PLAN_FEATURE.CUSTOM_DOMAIN);
}

async function getStoredCustomDomain(orgId: string): Promise<string | null> {
  const org = await getOrganizationById(orgId);
  if (!org) {
    throw new AppError('Organization not found', ErrorCodes.ORGANIZATION_NOT_FOUND, 404);
  }

  return org.customDomain?.trim().toLowerCase() || null;
}

async function requireStoredCustomDomain(orgId: string): Promise<string> {
  const hostname = await getStoredCustomDomain(orgId);
  if (!hostname) {
    throw new AppError('No custom domain is connected', ErrorCodes.CUSTOM_DOMAIN_NOT_FOUND, 404);
  }

  return hostname;
}

/**
 * Connects a custom domain to the org, or reconnects the one it already has.
 * Another domain must be removed first, so its vhost is not left behind.
 */
export async function connectOrgDomain(orgId: string, domain: string): Promise<DomainSetupResult> {
  const hostname = normalizeCustomDomain(domain);
  assertSupportedCustomDomain(hostname);

  if (!(await orgCanUseCustomDomain(orgId))) {
    throw new AppError('Custom domains require the Growth plan or higher', ErrorCodes.UPGRADE_REQUIRED, 403);
  }

  const current = await getStoredCustomDomain(orgId);
  if (current && current !== hostname) {
    throw new AppError(
      `Remove ${current} before connecting another custom domain`,
      ErrorCodes.CONFLICT,
      409,
      'hostname'
    );
  }

  const owners = await getOrganizations({ customDomain: hostname });
  if (owners.some((owner) => owner.id !== orgId)) {
    throw new AppError(
      'This domain is connected to another organization',
      ErrorCodes.CUSTOM_DOMAIN_TAKEN,
      409,
      'hostname'
    );
  }

  const result = await connectDomain(hostname);
  await updateOrg(orgId, { customDomain: hostname, isCustomDomainVerified: result.verified });

  return result;
}

/** Re-checks the org's own custom domain; a hostname from the caller is never used. */
export async function refreshOrgDomain(orgId: string): Promise<DomainSetupResult> {
  const hostname = await requireStoredCustomDomain(orgId);
  const result = await refreshDomain(hostname);
  await updateOrg(orgId, { customDomain: hostname, isCustomDomainVerified: result.verified });

  return result;
}

/** Removes the org's own custom domain on any plan, so a downgraded org can still clean up. */
export async function removeOrgDomain(orgId: string): Promise<DomainSetupResult> {
  const hostname = await requireStoredCustomDomain(orgId);
  const result = await removeDomain(hostname);
  await updateOrg(orgId, { customDomain: null, isCustomDomainVerified: false });

  return result;
}
