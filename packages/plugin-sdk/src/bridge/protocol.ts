export const BRIDGE_PROTOCOL_VERSION = '1.0' as const;
export const BRIDGE_MAX_REQUEST_BYTES = 64 * 1024;
export const BRIDGE_MAX_RESPONSE_BYTES = 256 * 1024;

export interface PluginContext {
  installationId: string;
  pluginId: string;
  version: string;
  capabilities?: string[];
  locale?: string;
  actor?: {
    role: 'admin' | 'tutor' | 'learner' | 'public';
  };
  organization?: {
    id: string;
    name: string;
    avatarUrl?: string | null;
  };
  surface?: {
    target: string;
    resource?: {
      type: 'lesson' | 'course' | 'certificate' | 'organization' | 'exercise' | 'question' | 'submission' | 'cohort';
      id: string;
      title?: string;
      wordCount?: number;
      estimatedMinutes?: number;
      selectedTemplateId?: string;
      selectedTemplateName?: string;
      selectedTemplateDocument?: unknown;
      appearance?: unknown;
      questionId?: string;
      mode?: 'edit' | 'take' | 'preview' | 'review' | 'submission';
      publicConfig?: unknown;
      authorConfig?: unknown;
      currentAnswer?: unknown;
      readOnly?: boolean;
      points?: number;
      overlayParams?: Record<string, string | number | boolean>;
      [key: string]: unknown;
    };
  };
}

export interface BridgeReadyMessage {
  type: 'CIO_BRIDGE_READY';
  protocolVersion: typeof BRIDGE_PROTOCOL_VERSION;
}

export interface BridgeHandshakeInit {
  type: 'CIO_BRIDGE_HANDSHAKE_INIT';
  protocolVersion: typeof BRIDGE_PROTOCOL_VERSION;
  nonce: string;
  origin: string;
}

export interface BridgeHandshakeAck {
  type: 'CIO_BRIDGE_HANDSHAKE_ACK';
  protocolVersion: typeof BRIDGE_PROTOCOL_VERSION;
  nonce: string;
  context: PluginContext;
}

export type BridgeErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'INVALID_PARAMS'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'INTERNAL_ERROR'
  | 'NOT_FOUND'
  | 'NOT_SUPPORTED'
  | 'PAYLOAD_TOO_LARGE'
  | 'QUOTA_EXCEEDED'
  | 'RESPONSE_TOO_LARGE';

export interface BridgeErrorPayload {
  code: BridgeErrorCode;
  message: string;
}

export interface BridgeRpcRequest<T = unknown> {
  type: 'CIO_RPC_REQUEST';
  id: string;
  action: string;
  payload: T;
}

export interface BridgeRpcResponse<T = unknown> {
  type: 'CIO_RPC_RESPONSE';
  id: string;
  success: boolean;
  data?: T;
  error?: BridgeErrorPayload;
}

export interface BridgeToastPayload {
  message: string;
  variant?: 'info' | 'success' | 'warning' | 'error';
}

export interface BridgeResizePayload {
  height: number;
  width?: number;
}

export interface BridgeNavigationOpenPayload {
  href: string;
}

export interface BridgeSetDirtyPayload {
  dirty: boolean;
}

export interface BridgeOpenModalPayload {
  entrypoint: string;
  title?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  params?: Record<string, string | number | boolean>;
}

export interface BridgeOpenDrawerPayload {
  entrypoint: string;
  title?: string;
  side?: 'left' | 'right';
  params?: Record<string, string | number | boolean>;
}

export interface BridgeStorageGetPayload {
  key: string;
  namespace?: string;
  scope?: 'organization' | 'user' | 'resource';
  resourceType?: string;
  resourceId?: string;
}

export interface BridgeStorageSetPayload {
  key: string;
  value: unknown;
  namespace?: string;
  scope?: 'organization' | 'user' | 'resource';
  resourceType?: string;
  resourceId?: string;
  schemaVersion?: number;
  expectedVersion?: number;
}

export interface BridgeStorageDeletePayload {
  key: string;
  namespace?: string;
  scope?: 'organization' | 'user' | 'resource';
  resourceType?: string;
  resourceId?: string;
}

export interface BridgeStorageListPayload {
  namespace?: string;
  scope?: 'organization' | 'user' | 'resource';
  resourceType?: string;
  resourceId?: string;
  cursor?: string;
  limit?: number;
  allUsers?: boolean;
  key?: string;
}

export interface BridgeCoursesListPayload {
  cursor?: string;
  limit?: number;
  publishedOnly?: boolean;
}

export interface BridgeIdPayload {
  id: string;
}

export interface BridgeListPayload {
  cursor?: string;
  limit?: number;
  courseId?: string;
  lessonId?: string;
  publishedOnly?: boolean;
}

export interface BridgeMemberListPayload {
  cursor?: string;
  limit?: number;
  role?: 'admin' | 'tutor' | 'student';
}

export interface BridgeSubmissionListPayload {
  cursor?: string;
  limit?: number;
  courseId?: string;
  exerciseId?: string;
}

export interface BridgeCohortMemberListPayload {
  cohortId: string;
  cursor?: string;
  limit?: number;
}

export interface BridgeAnalyticsSummaryPayload {
  courseId?: string;
}

export interface BridgeProgressSetPayload {
  lessonId: string;
  isComplete: boolean;
}

export interface BridgeTemplateSelectionPayload {
  templateId: string;
}

export interface BridgeCertificateTemplateApplyPayload {
  templateId: string;
  document: unknown;
  name?: string;
}

export interface BridgeQuestionSetAnswerPayload {
  value: unknown;
}

export interface BridgeQuestionUpdateConfigPayload {
  value: unknown;
}

export interface BridgeQuestionResizePayload {
  height: number;
}

export function isBridgeReadyMessage(message: unknown): message is BridgeReadyMessage {
  return (
    typeof message === 'object' &&
    message !== null &&
    (message as BridgeReadyMessage).type === 'CIO_BRIDGE_READY' &&
    (message as BridgeReadyMessage).protocolVersion === BRIDGE_PROTOCOL_VERSION
  );
}

export function isBridgeHandshakeInit(message: unknown): message is BridgeHandshakeInit {
  return (
    typeof message === 'object' &&
    message !== null &&
    (message as BridgeHandshakeInit).type === 'CIO_BRIDGE_HANDSHAKE_INIT' &&
    (message as BridgeHandshakeInit).protocolVersion === BRIDGE_PROTOCOL_VERSION &&
    typeof (message as BridgeHandshakeInit).nonce === 'string'
  );
}

export function isBridgeRpcResponse(message: unknown): message is BridgeRpcResponse {
  return (
    typeof message === 'object' &&
    message !== null &&
    (message as BridgeRpcResponse).type === 'CIO_RPC_RESPONSE' &&
    typeof (message as BridgeRpcResponse).id === 'string' &&
    typeof (message as BridgeRpcResponse).success === 'boolean'
  );
}

export function isBridgeRpcRequest(message: unknown): message is BridgeRpcRequest {
  return (
    typeof message === 'object' &&
    message !== null &&
    (message as BridgeRpcRequest).type === 'CIO_RPC_REQUEST' &&
    typeof (message as BridgeRpcRequest).id === 'string' &&
    (message as BridgeRpcRequest).id.length > 0 &&
    typeof (message as BridgeRpcRequest).action === 'string' &&
    (message as BridgeRpcRequest).action.length > 0
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isEmptyRecord(value: unknown): boolean {
  return isRecord(value) && Object.keys(value).length === 0;
}

function isStorageScope(value: unknown): boolean {
  return value === undefined || value === 'organization' || value === 'user' || value === 'resource';
}

function hasValidResourceTarget(payload: Record<string, unknown>): boolean {
  return (
    (payload.resourceType === undefined || typeof payload.resourceType === 'string') &&
    (payload.resourceId === undefined || typeof payload.resourceId === 'string')
  );
}

function hasValidCursorPage(payload: Record<string, unknown>): boolean {
  return (
    (payload.cursor === undefined || typeof payload.cursor === 'string') &&
    (payload.limit === undefined || Number.isInteger(payload.limit))
  );
}

function isValidOverlayParams(value: unknown): boolean {
  if (value === undefined) return true;

  if (!isRecord(value)) return false;

  const entries = Object.entries(value);
  if (entries.length > 20) return false;

  return entries.every(
    ([key, item]) =>
      key.length > 0 &&
      key.length <= 64 &&
      (typeof item === 'string' || typeof item === 'boolean' || (typeof item === 'number' && Number.isFinite(item)))
  );
}

export function isValidBridgeRpcPayload(action: string, payload: unknown): boolean {
  if (!isRecord(payload)) return false;

  switch (action) {
    case 'ui:toast':
      return (
        typeof payload.message === 'string' &&
        payload.message.length > 0 &&
        (payload.variant === undefined || ['info', 'success', 'warning', 'error'].includes(String(payload.variant)))
      );
    case 'ui:resize':
      return (
        typeof payload.height === 'number' &&
        Number.isFinite(payload.height) &&
        (payload.width === undefined || (typeof payload.width === 'number' && Number.isFinite(payload.width)))
      );
    case 'ui:popover:open':
    case 'ui:popover:close':
    case 'ui:popover:toggle':
    case 'ui:overlay:close':
      return isEmptyRecord(payload);
    case 'ui:modal:open':
      return (
        typeof payload.entrypoint === 'string' &&
        payload.entrypoint.trim().length > 0 &&
        (payload.title === undefined || (typeof payload.title === 'string' && payload.title.length <= 120)) &&
        (payload.size === undefined || ['sm', 'md', 'lg', 'xl'].includes(String(payload.size))) &&
        isValidOverlayParams(payload.params)
      );
    case 'ui:drawer:open':
      return (
        typeof payload.entrypoint === 'string' &&
        payload.entrypoint.trim().length > 0 &&
        (payload.title === undefined || (typeof payload.title === 'string' && payload.title.length <= 120)) &&
        (payload.side === undefined || ['left', 'right'].includes(String(payload.side))) &&
        isValidOverlayParams(payload.params)
      );
    case 'navigation:open':
      return typeof payload.href === 'string' && payload.href.length > 0;
    case 'ui:setDirty':
      return typeof payload.dirty === 'boolean';
    case 'ui:preferences:get':
    case 'ui:preferences:delete':
      return typeof payload.key === 'string';
    case 'ui:preferences:set':
      return typeof payload.key === 'string' && 'value' in payload;
    case 'ui:storage:get':
    case 'ui:storage:getRecord':
    case 'ui:storage:delete':
      return typeof payload.key === 'string' && isStorageScope(payload.scope) && hasValidResourceTarget(payload);
    case 'ui:storage:set':
      return (
        typeof payload.key === 'string' &&
        'value' in payload &&
        isStorageScope(payload.scope) &&
        hasValidResourceTarget(payload) &&
        (payload.schemaVersion === undefined || Number.isInteger(payload.schemaVersion)) &&
        (payload.expectedVersion === undefined || Number.isInteger(payload.expectedVersion))
      );
    case 'ui:storage:list':
      return (
        (payload.namespace === undefined || typeof payload.namespace === 'string') &&
        isStorageScope(payload.scope) &&
        hasValidResourceTarget(payload) &&
        (payload.cursor === undefined || typeof payload.cursor === 'string') &&
        (payload.limit === undefined || Number.isInteger(payload.limit)) &&
        (payload.allUsers === undefined || typeof payload.allUsers === 'boolean') &&
        (payload.key === undefined || typeof payload.key === 'string')
      );
    case 'capabilities:list':
    case 'settings:get':
    case 'identity:getCurrent':
    case 'organization:getProfile':
    case 'certificateTemplates:list':
      return isEmptyRecord(payload);
    case 'organization:listMembers':
      return (
        hasValidCursorPage(payload) &&
        (payload.role === undefined || ['admin', 'tutor', 'student'].includes(String(payload.role)))
      );
    case 'courses:list':
      return (
        (payload.cursor === undefined || typeof payload.cursor === 'string') &&
        (payload.limit === undefined || (typeof payload.limit === 'number' && Number.isInteger(payload.limit))) &&
        (payload.publishedOnly === undefined || typeof payload.publishedOnly === 'boolean')
      );
    case 'lessons:list':
      return (
        typeof payload.courseId === 'string' &&
        (payload.cursor === undefined || typeof payload.cursor === 'string') &&
        (payload.limit === undefined || Number.isInteger(payload.limit))
      );
    case 'exercises:list':
      return (
        typeof payload.courseId === 'string' &&
        (payload.lessonId === undefined || typeof payload.lessonId === 'string') &&
        (payload.cursor === undefined || typeof payload.cursor === 'string') &&
        (payload.limit === undefined || Number.isInteger(payload.limit))
      );
    case 'courses:get':
    case 'courses:getStructure':
    case 'lessons:get':
    case 'lessons:getContent':
    case 'exercises:get':
    case 'certificates:get':
    case 'progress:getLesson':
    case 'progress:getCourse':
    case 'certificateTemplates:getApplied':
      return typeof payload.id === 'string' && payload.id.length > 0;
    case 'certificates:list':
      return (
        (payload.cursor === undefined || typeof payload.cursor === 'string') &&
        (payload.limit === undefined || Number.isInteger(payload.limit)) &&
        (payload.courseId === undefined || typeof payload.courseId === 'string')
      );
    case 'courses:listEnrollments':
      return (
        typeof payload.courseId === 'string' &&
        payload.courseId.length > 0 &&
        hasValidCursorPage(payload) &&
        (payload.role === undefined || ['admin', 'tutor', 'student'].includes(String(payload.role)))
      );
    case 'submissions:list':
    case 'grades:list':
      return (
        hasValidCursorPage(payload) &&
        (payload.courseId === undefined || typeof payload.courseId === 'string') &&
        (payload.exerciseId === undefined || typeof payload.exerciseId === 'string')
      );
    case 'submissions:get':
    case 'grades:get':
    case 'cohorts:get':
      return typeof payload.id === 'string' && payload.id.length > 0;
    case 'cohorts:list':
      return hasValidCursorPage(payload);
    case 'cohorts:listMembers':
      return typeof payload.cohortId === 'string' && payload.cohortId.length > 0 && hasValidCursorPage(payload);
    case 'analytics:getSummary':
      return payload.courseId === undefined || typeof payload.courseId === 'string';
    case 'progress:setCompletion':
      return typeof payload.lessonId === 'string' && typeof payload.isComplete === 'boolean';
    case 'certificate.templates:apply':
      return typeof payload.templateId === 'string' && payload.templateId.length > 0 && 'document' in payload;
    case 'landing.templates:preview':
    case 'landing.templates:select':
      return typeof payload.templateId === 'string' && payload.templateId.length > 0;
    case 'exercise.question:setAnswer':
    case 'exercise.question:updatePublicConfig':
    case 'exercise.question:updateAuthorConfig':
      return 'value' in payload;
    case 'exercise.question:resize':
      return typeof payload.height === 'number' && Number.isFinite(payload.height);
    default:
      return false;
  }
}

export interface BridgePreferenceGetPayload {
  key: string;
  namespace?: string;
}

export interface BridgePreferenceSetPayload {
  key: string;
  value: unknown;
  namespace?: string;
}

export interface BridgePreferenceDeletePayload {
  key: string;
  namespace?: string;
}

export interface PluginThemeTokensV1 {
  background: string;
  surface: string;
  surfaceMuted: string;
  foreground: string;
  foregroundMuted: string;
  border: string;
  accent: string;
  accentForeground: string;
  destructive: string;
  radiusSmall: string;
  radiusMedium: string;
  radiusLarge: string;
  fontSans: string;
  fontMono: string;
}

export interface PluginThemeV1 {
  version: 1;
  colorScheme: 'light' | 'dark';
  direction: 'ltr' | 'rtl';
  locale: string;
  reducedMotion: boolean;
  tokens: PluginThemeTokensV1;
}

export interface BridgeContextInit {
  type: 'CIO_BRIDGE_CONTEXT_INIT';
  context: PluginContext;
  theme?: PluginThemeV1;
}

export interface BridgeThemeChangeMessage {
  type: 'CIO_THEME_CHANGE';
  theme: PluginThemeV1;
}

export interface BridgeContextChangeMessage {
  type: 'CIO_CONTEXT_CHANGE';
  context: PluginContext;
}

export const DEFAULT_LIGHT_THEME_V1: PluginThemeV1 = {
  version: 1,
  colorScheme: 'light',
  direction: 'ltr',
  locale: 'en',
  reducedMotion: false,
  tokens: {
    background: '#ffffff',
    surface: '#ffffff',
    surfaceMuted: '#f8fafc',
    foreground: '#0f172a',
    foregroundMuted: '#64748b',
    border: '#e2e8f0',
    accent: '#2563eb',
    accentForeground: '#ffffff',
    destructive: '#ef4444',
    radiusSmall: '4px',
    radiusMedium: '8px',
    radiusLarge: '12px',
    fontSans: "'Geist', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    fontMono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
  }
};

export const DEFAULT_DARK_THEME_V1: PluginThemeV1 = {
  version: 1,
  colorScheme: 'dark',
  direction: 'ltr',
  locale: 'en',
  reducedMotion: false,
  tokens: {
    background: '#090d16',
    surface: '#111827',
    surfaceMuted: '#1f2937',
    foreground: '#f9fafb',
    foregroundMuted: '#9ca3af',
    border: '#1f2937',
    accent: '#3b82f6',
    accentForeground: '#ffffff',
    destructive: '#f87171',
    radiusSmall: '4px',
    radiusMedium: '8px',
    radiusLarge: '12px',
    fontSans: "'Geist', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    fontMono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
  }
};

export function applyThemeTokensToRoot(theme: PluginThemeV1): void {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  if (!root) return;

  root.setAttribute('data-theme', theme.colorScheme);
  root.style.setProperty('color-scheme', theme.colorScheme);
  root.style.setProperty('--cio-background', theme.tokens.background);
  root.style.setProperty('--cio-surface', theme.tokens.surface);
  root.style.setProperty('--cio-surface-muted', theme.tokens.surfaceMuted);
  root.style.setProperty('--cio-foreground', theme.tokens.foreground);
  root.style.setProperty('--cio-foreground-muted', theme.tokens.foregroundMuted);
  root.style.setProperty('--cio-border', theme.tokens.border);
  root.style.setProperty('--cio-accent', theme.tokens.accent);
  root.style.setProperty('--cio-accent-foreground', theme.tokens.accentForeground);
  root.style.setProperty('--cio-destructive', theme.tokens.destructive);
  root.style.setProperty('--cio-radius-sm', theme.tokens.radiusSmall);
  root.style.setProperty('--cio-radius-md', theme.tokens.radiusMedium);
  root.style.setProperty('--cio-radius-lg', theme.tokens.radiusLarge);
  root.style.setProperty('--cio-font-sans', theme.tokens.fontSans);
  root.style.setProperty('--cio-font-mono', theme.tokens.fontMono);
  root.style.setProperty('font-family', theme.tokens.fontSans);
  if (document.body) {
    document.body.style.fontFamily = theme.tokens.fontSans;
  }
  root.style.setProperty('--cio-color-bg', theme.tokens.background);
  root.style.setProperty('--cio-color-bg-subtle', theme.tokens.surfaceMuted);
  root.style.setProperty('--cio-color-surface', theme.tokens.surface);
  root.style.setProperty('--cio-color-text', theme.tokens.foreground);
  root.style.setProperty('--cio-color-text-secondary', theme.tokens.foregroundMuted);
  root.style.setProperty('--cio-color-border', theme.tokens.border);
  root.style.setProperty('--cio-color-primary', theme.tokens.accent);
}
