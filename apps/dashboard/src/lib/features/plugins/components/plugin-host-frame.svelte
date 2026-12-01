<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { SvelteURLSearchParams } from 'svelte/reactivity';
  import { browser, dev } from '$app/environment';
  import { env } from '$env/dynamic/public';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { get } from 'svelte/store';
  import { cn } from '@cio/ui/tools';
  import { PLUGIN_SURFACE_CONTRACTS } from '@cio/utils/validation/plugin';
  import { PluginBridgeHost } from '@classroomio/plugin-sdk';
  import { resolveCurrentHostTheme } from '../utils/theme';
  import { snackbar } from '$features/ui/snackbar/store';
  import { currentOrg } from '$lib/utils/store/org';
  import { profile } from '$lib/utils/store/user';
  import { classroomio, getRequestBaseUrl } from '$lib/utils/services/api';
  import { resolvePluginFrameSecurity } from '../utils/frame-security';
  import PluginHostFrame from './plugin-host-frame.svelte';
  import PluginOverlay from './plugin-overlay.svelte';
  import type { PluginActionEvent, PluginResourceContext, PluginStorageScope } from '../utils/types';

  interface Props {
    installationId: string;
    pluginId: string;
    version: string;
    contributionId?: string;
    grantedScopes?: string[];
    availableEntrypoints?: Record<string, string>;
    organizationId?: string | null;
    srcDoc?: string;
    srcUrl?: string;
    className?: string;
    title?: string;
    target: string;
    resource?: PluginResourceContext;
    isPopoverContent?: boolean;
    isOverlayContent?: boolean;
    onAction?: (event: PluginActionEvent) => Promise<unknown> | unknown;
    onPopoverOpen?: () => void;
    onPopoverClose?: () => void;
    onPopoverToggle?: () => void;
    onCloseOverlay?: () => void;
    onAfterNavigate?: () => void;
    onDirtyChange?: (dirty: boolean) => void;
  }

  let {
    installationId,
    pluginId,
    version,
    contributionId,
    grantedScopes = [],
    availableEntrypoints,
    organizationId = null,
    srcDoc,
    srcUrl,
    className = 'w-full h-full border-0',
    title = 'Plugin Frame',
    target,
    resource,
    isPopoverContent = false,
    isOverlayContent = false,
    onAction,
    onPopoverOpen,
    onPopoverClose,
    onPopoverToggle,
    onCloseOverlay,
    onAfterNavigate,
    onDirtyChange
  }: Props = $props();

  const frameSecurity = $derived(
    resolvePluginFrameSecurity({
      pluginId,
      srcUrl,
      srcDoc,
      configuredPluginAssetOrigin: env.PUBLIC_PLUGIN_ASSET_ORIGIN,
      isSelfHosted: env.PUBLIC_IS_SELFHOSTED === 'true',
      serverOrigin: env.PUBLIC_SERVER_URL,
      isDev: dev,
      currentOrigin: browser ? window.location.origin : undefined
    })
  );

  let iframeElement = $state<HTMLIFrameElement | null>(null);
  let bridgeHost: PluginBridgeHost | null = null;
  let themeObserver: MutationObserver | null = null;
  let motionMediaQuery: MediaQueryList | null = null;
  let handleMotionChange: (() => void) | null = null;
  let frameHeight = $state<number | null>(null);
  let frameWidth = $state<number | null>(null);
  let isDirty = false;
  let lastPushedContextJson = '';
  let isFrameLoading = $state(true);
  let hasFrameError = $state(false);
  let activeOverlay = $state<{
    kind: 'modal' | 'drawer';
    entrypoint: string;
    srcUrl: string;
    title: string;
    size?: 'sm' | 'md' | 'lg' | 'xl';
    side?: 'left' | 'right';
    params?: Record<string, string | number | boolean>;
  } | null>(null);

  const surfaceContract = $derived(
    target in PLUGIN_SURFACE_CONTRACTS
      ? PLUGIN_SURFACE_CONTRACTS[target as keyof typeof PLUGIN_SURFACE_CONTRACTS]
      : PLUGIN_SURFACE_CONTRACTS['plugin.page']
  );

  const isInlineTrigger = $derived(!isPopoverContent && !isOverlayContent && 'minWidth' in surfaceContract);

  const overlayResource = $derived.by((): PluginResourceContext | undefined => {
    if (!activeOverlay) return undefined;

    if (resource) {
      return activeOverlay.params ? { ...resource, overlayParams: activeOverlay.params } : resource;
    }

    if (activeOverlay.params && organizationId) {
      return {
        type: 'organization',
        id: organizationId,
        overlayParams: activeOverlay.params
      };
    }

    return undefined;
  });

  const heightBounds = $derived.by(() => {
    if (isOverlayContent) {
      return { min: 160, max: 1600 };
    }

    if (isPopoverContent && 'popoverMinHeight' in surfaceContract && 'popoverMaxHeight' in surfaceContract) {
      return { min: surfaceContract.popoverMinHeight, max: surfaceContract.popoverMaxHeight };
    }
    return { min: surfaceContract.minHeight, max: surfaceContract.maxHeight };
  });

  function buildBridgeContext() {
    const locale = browser ? document.documentElement.lang || navigator.language || 'en' : 'en';
    const role: 'admin' | 'tutor' | 'learner' =
      $currentOrg.roleId === 1 ? 'admin' : $currentOrg.roleId === 2 ? 'tutor' : 'learner';
    const organization = $currentOrg?.id
      ? {
          id: $currentOrg.id,
          name: $currentOrg.name ?? '',
          avatarUrl: $currentOrg.avatarUrl ?? null
        }
      : undefined;

    return {
      installationId,
      pluginId,
      version,
      capabilities: grantedScopes,
      locale,
      actor: { role },
      organization,
      surface: { target, resource }
    };
  }

  $effect(() => {
    const nextContext = buildBridgeContext();
    if (!bridgeHost) return;

    const serialized = JSON.stringify(nextContext);
    if (serialized === lastPushedContextJson) return;

    lastPushedContextJson = serialized;
    bridgeHost.setContext(nextContext);
  });

  $effect(() => {
    if (bridgeHost && frameSecurity.targetOrigin) {
      bridgeHost.setTargetOrigin(frameSecurity.targetOrigin);
    }
  });

  const MAX_PREF_NAMESPACE_LENGTH = 64;
  const MAX_PREF_KEY_LENGTH = 128;
  const MAX_PREF_VALUE_BYTES = 4096;
  const MAX_PREF_KEYS_PER_INSTALLATION = 32;

  function getPreferencePrefix(): string {
    const profileId = get(profile)?.id ?? 'anonymous';
    return `cio_plugin_preference_${profileId}_${installationId}_`;
  }

  function getPreferenceStorageKey(namespace: string, key: string): string {
    return `${getPreferencePrefix()}${namespace}_${key}`;
  }

  function countInstallationPreferenceKeys(prefix: string): number {
    let count = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const existingKey = localStorage.key(i);
      if (existingKey?.startsWith(prefix)) count += 1;
    }

    return count;
  }

  function requireOrganizationId(): string {
    if (!organizationId) {
      throw { code: 'FORBIDDEN', message: 'An organization context is required' };
    }

    return organizationId;
  }

  function requireGrantedScope(scope: string): void {
    if (!grantedScopes.includes(scope)) {
      throw { code: 'FORBIDDEN', message: `Plugin requires the ${scope} permission` };
    }
  }

  async function responseData<T>(response: Response): Promise<T> {
    let body: { success?: boolean; data?: T; message?: string; error?: string } | null = null;
    try {
      body = (await response.json()) as { success?: boolean; data?: T; message?: string; error?: string };
    } catch {
      body = null;
    }

    if (!response.ok || !body?.success) {
      const message = body?.message || body?.error || 'The requested plugin data could not be saved';
      const code =
        response.status === 403 ? 'FORBIDDEN' : response.status === 400 ? 'INVALID_PARAMS' : 'INTERNAL_ERROR';
      throw { code, message };
    }

    return body.data as T;
  }

  function handleBeforeUnload(event: BeforeUnloadEvent) {
    if (!isDirty) return;

    event.preventDefault();
  }

  function handleFrameLoad() {
    if (!iframeElement || !bridgeHost) return;

    isFrameLoading = false;

    try {
      bridgeHost.startHandshake();
    } catch (error) {
      console.error('[PluginHostFrame] Failed to start bridge handshake:', error);
    }
  }

  function handleFrameError() {
    isFrameLoading = false;
    hasFrameError = true;
  }

  async function dispatchSurfaceAction(action: string, data: unknown) {
    if (!onAction) {
      throw { code: 'NOT_SUPPORTED', message: `The ${target} surface does not support this operation` };
    }

    const actionDetail: PluginActionEvent = {
      installationId,
      pluginId,
      version,
      contributionId: contributionId ?? target,
      target,
      resource,
      action,
      data
    };
    const result = await onAction(actionDetail);
    return result !== undefined ? result : { handled: true };
  }

  onMount(() => {
    if (!iframeElement) return;

    const currentTheme = resolveCurrentHostTheme();
    const initialContext = buildBridgeContext();
    lastPushedContextJson = JSON.stringify(initialContext);
    window.addEventListener('beforeunload', handleBeforeUnload);
    bridgeHost = new PluginBridgeHost({
      iframe: iframeElement,
      targetOrigin: frameSecurity.targetOrigin,
      theme: currentTheme,
      context: initialContext,
      handlers: {
        onToast: async (payload) => {
          const variant = payload.variant ?? 'info';
          if (variant === 'success') {
            snackbar.success(payload.message);
          } else if (variant === 'error') {
            snackbar.error(payload.message);
          } else {
            snackbar.info(payload.message);
          }
        },
        onResize: async ({ height, width }) => {
          if (!Number.isFinite(height)) return;

          frameHeight = Math.min(heightBounds.max, Math.max(heightBounds.min, Math.ceil(height)));
          if (
            !isPopoverContent &&
            !isOverlayContent &&
            width !== undefined &&
            Number.isFinite(width) &&
            'minWidth' in surfaceContract &&
            'maxWidth' in surfaceContract
          ) {
            frameWidth = Math.min(surfaceContract.maxWidth, Math.max(surfaceContract.minWidth, Math.ceil(width)));
          }
        },
        onPopoverOpen: onPopoverOpen ? async () => onPopoverOpen() : undefined,
        onPopoverClose: onPopoverClose ? async () => onPopoverClose() : undefined,
        onPopoverToggle: onPopoverToggle ? async () => onPopoverToggle() : undefined,
        onModalOpen: async ({ entrypoint, title: modalTitle, size, params }) => {
          if (isOverlayContent) {
            throw { code: 'FORBIDDEN', message: 'Nested plugin overlays are not supported' };
          }

          const resolvedUrl = availableEntrypoints?.[entrypoint];
          if (!resolvedUrl) {
            throw { code: 'INVALID_PARAMS', message: 'Undeclared plugin modal entrypoint' };
          }

          activeOverlay = {
            kind: 'modal',
            entrypoint,
            srcUrl: resolvedUrl,
            title: modalTitle ?? title,
            size: size ?? 'md',
            params
          };
        },
        onDrawerOpen: async ({ entrypoint, title: drawerTitle, side, params }) => {
          if (isOverlayContent) {
            throw { code: 'FORBIDDEN', message: 'Nested plugin overlays are not supported' };
          }

          const resolvedUrl = availableEntrypoints?.[entrypoint];
          if (!resolvedUrl) {
            throw { code: 'INVALID_PARAMS', message: 'Undeclared plugin drawer entrypoint' };
          }

          activeOverlay = {
            kind: 'drawer',
            entrypoint,
            srcUrl: resolvedUrl,
            title: drawerTitle ?? title,
            side: side ?? 'right',
            params
          };
        },
        onOverlayClose: async () => {
          if (onCloseOverlay) {
            onCloseOverlay();
            return;
          }

          activeOverlay = null;
        },
        onNavigate: async ({ href }) => {
          if (!href.startsWith('/') || href.startsWith('//')) {
            throw { code: 'INVALID_PARAMS', message: 'Plugins may only navigate to a host-relative path' };
          }
          const resolvedHref =
            href.startsWith('/org/plugins/') && $currentOrg?.siteName
              ? `/org/${$currentOrg.siteName}/plugins/${href.slice('/org/plugins/'.length)}`
              : href;
          await goto(resolve(resolvedHref, {}));
          onAfterNavigate?.();
        },
        onSetDirty: async ({ dirty }) => {
          isDirty = dirty;
          onDirtyChange?.(dirty);
        },
        onPreferenceGet: async ({ key, namespace }) => {
          const storageKey = getPreferenceStorageKey(namespace || 'default', key);
          try {
            const raw = localStorage.getItem(storageKey);
            return raw ? JSON.parse(raw) : null;
          } catch {
            return null;
          }
        },
        onPreferenceSet: async ({ key, value, namespace }) => {
          const normalizedNamespace = namespace || 'default';
          if (normalizedNamespace.length > MAX_PREF_NAMESPACE_LENGTH) {
            throw { code: 'INVALID_PARAMS', message: 'Preference namespace exceeds maximum length' };
          }

          if (!key || key.length > MAX_PREF_KEY_LENGTH) {
            throw { code: 'INVALID_PARAMS', message: 'Preference key length is invalid' };
          }

          const serialized = JSON.stringify(value ?? null);
          if (new TextEncoder().encode(serialized).length > MAX_PREF_VALUE_BYTES) {
            throw { code: 'QUOTA_EXCEEDED', message: 'Preference value exceeds 4KB limit' };
          }

          const storageKey = getPreferenceStorageKey(normalizedNamespace, key);
          if (
            localStorage.getItem(storageKey) === null &&
            countInstallationPreferenceKeys(getPreferencePrefix()) >= MAX_PREF_KEYS_PER_INSTALLATION
          ) {
            throw { code: 'QUOTA_EXCEEDED', message: 'Plugin preference key limit reached' };
          }

          try {
            localStorage.setItem(storageKey, serialized);
          } catch {
            throw { code: 'QUOTA_EXCEEDED', message: 'Browser storage quota exceeded' };
          }
        },
        onPreferenceDelete: async ({ key, namespace }) => {
          const storageKey = getPreferenceStorageKey(namespace || 'default', key);
          localStorage.removeItem(storageKey);
          return true;
        },
        onLandingTemplatePreview: async ({ templateId }) => {
          return dispatchSurfaceAction('preview', { templateId });
        },
        onLandingTemplateSelect: async ({ templateId }) => {
          return dispatchSurfaceAction('select', { templateId });
        },
        onCertificateTemplateApply: async ({ templateId, document, name }) => {
          requireGrantedScope('certificate.template:write');
          return dispatchSurfaceAction('apply', { id: templateId, document, name });
        },
        onQuestionSetAnswer: async ({ value }) => {
          return dispatchSurfaceAction('setAnswer', { value });
        },
        onQuestionUpdatePublicConfig: async ({ value }) => {
          return dispatchSurfaceAction('updatePublicConfig', { value });
        },
        onQuestionUpdateAuthorConfig: async ({ value }) => {
          return dispatchSurfaceAction('updateAuthorConfig', { value });
        },
        onQuestionResize: async ({ height }) => {
          if (!Number.isFinite(height)) return;
          frameHeight = Math.min(surfaceContract.maxHeight, Math.max(surfaceContract.minHeight, Math.ceil(height)));
          void dispatchSurfaceAction('resize', { height: frameHeight });
        },
        onStorageGet: async ({ key, namespace, scope, resourceType, resourceId }) => {
          const orgId = requireOrganizationId();
          const targetScope: PluginStorageScope = scope ?? 'organization';
          const effectiveResourceId = resourceId ?? resource?.id;
          const effectiveResourceType = resourceType ?? resource?.type;
          const queryParams: { scope: PluginStorageScope; resourceId?: string; resourceType?: string } = {
            scope: targetScope
          };
          if (targetScope === 'resource' && effectiveResourceId && effectiveResourceType) {
            queryParams.resourceId = effectiveResourceId;
            queryParams.resourceType = effectiveResourceType;
          }
          const response = await classroomio.plugins.installations[':installationId'].storage[':namespace'][
            ':key'
          ].$get(
            {
              param: { installationId, namespace: namespace ?? 'default', key },
              query: queryParams
            },
            { headers: { 'cio-org-id': orgId } }
          );
          return responseData(response);
        },
        onStorageGetRecord: async ({ key, namespace, scope, resourceType, resourceId }) => {
          const orgId = requireOrganizationId();
          const targetScope: PluginStorageScope = scope ?? 'organization';
          const effectiveResourceId = resourceId ?? resource?.id;
          const effectiveResourceType = resourceType ?? resource?.type;
          const query = new SvelteURLSearchParams({ scope: targetScope });
          if (targetScope === 'resource' && effectiveResourceId && effectiveResourceType) {
            query.set('resourceId', effectiveResourceId);
            query.set('resourceType', effectiveResourceType);
          }
          const response = await fetch(
            `${getRequestBaseUrl()}/plugins/installations/${installationId}/storage-record/${encodeURIComponent(namespace ?? 'default')}/${encodeURIComponent(key)}?${query.toString()}`,
            { credentials: 'include', headers: { 'cio-org-id': orgId } }
          );

          return responseData(response);
        },
        onStorageSet: async ({
          key,
          value,
          namespace,
          scope,
          resourceType,
          resourceId,
          schemaVersion,
          expectedVersion
        }) => {
          const orgId = requireOrganizationId();
          const targetScope: PluginStorageScope = scope ?? 'organization';
          const effectiveResourceId = resourceId ?? resource?.id;
          const effectiveResourceType = resourceType ?? resource?.type;
          const jsonPayload: {
            value: unknown;
            scope: PluginStorageScope;
            resourceId?: string;
            resourceType?: string;
            schemaVersion: number;
            expectedVersion?: number;
          } = { value, scope: targetScope, schemaVersion: schemaVersion ?? 1, expectedVersion };
          if (targetScope === 'resource' && effectiveResourceId && effectiveResourceType) {
            jsonPayload.resourceId = effectiveResourceId;
            jsonPayload.resourceType = effectiveResourceType;
          }
          const response = await classroomio.plugins.installations[':installationId'].storage[':namespace'][
            ':key'
          ].$put(
            {
              param: { installationId, namespace: namespace ?? 'default', key },
              json: jsonPayload
            },
            { headers: { 'cio-org-id': orgId } }
          );
          return responseData(response);
        },
        onStorageDelete: async ({ key, namespace, scope, resourceType, resourceId }) => {
          const orgId = requireOrganizationId();
          const targetScope: PluginStorageScope = scope ?? 'organization';
          const effectiveResourceId = resourceId ?? resource?.id;
          const effectiveResourceType = resourceType ?? resource?.type;
          const queryParams: { scope: PluginStorageScope; resourceId?: string; resourceType?: string } = {
            scope: targetScope
          };
          if (targetScope === 'resource' && effectiveResourceId && effectiveResourceType) {
            queryParams.resourceId = effectiveResourceId;
            queryParams.resourceType = effectiveResourceType;
          }
          const response = await classroomio.plugins.installations[':installationId'].storage[':namespace'][
            ':key'
          ].$delete(
            {
              param: { installationId, namespace: namespace ?? 'default', key },
              query: queryParams
            },
            { headers: { 'cio-org-id': orgId } }
          );
          const result = await responseData<{ success: boolean; deleted: boolean }>(response);
          return result.deleted;
        },
        onStorageList: async ({ namespace, scope, resourceType, resourceId, cursor, limit, allUsers, key }) => {
          const orgId = requireOrganizationId();
          const targetScope: PluginStorageScope = scope ?? 'organization';
          const effectiveResourceId = resourceId ?? resource?.id;
          const effectiveResourceType = resourceType ?? resource?.type;
          const queryParams: {
            scope: PluginStorageScope;
            resourceId?: string;
            resourceType?: string;
            cursor?: string;
            limit?: string;
            allUsers?: string;
            key?: string;
          } = {
            scope: targetScope,
            cursor,
            limit: limit === undefined ? undefined : String(limit),
            allUsers: allUsers ? 'true' : undefined,
            key: key || undefined
          };
          if (targetScope === 'resource' && effectiveResourceId && effectiveResourceType) {
            queryParams.resourceId = effectiveResourceId;
            queryParams.resourceType = effectiveResourceType;
          }
          const response = await classroomio.plugins.installations[':installationId'].storage[':namespace'].$get(
            {
              param: { installationId, namespace: namespace ?? 'default' },
              query: queryParams
            },
            { headers: { 'cio-org-id': orgId } }
          );
          return responseData(response);
        },
        onDataRequest: async (action, payload) => {
          const orgId = requireOrganizationId();
          const id = typeof payload.id === 'string' ? payload.id : '';
          const routeByAction: Record<string, { path: string; method?: 'GET' | 'PUT'; body?: unknown }> = {
            'settings:get': { path: 'settings' },
            'identity:getCurrent': { path: 'identity' },
            'organization:getProfile': { path: 'organization' },
            'courses:get': { path: `courses/${encodeURIComponent(id)}` },
            'courses:getStructure': { path: `courses/${encodeURIComponent(id)}/structure` },
            'lessons:get': { path: `lessons/${encodeURIComponent(id)}` },
            'lessons:getContent': { path: `lessons/${encodeURIComponent(id)}/content` },
            'exercises:get': { path: `exercises/${encodeURIComponent(id)}` },
            'progress:getLesson': { path: `progress/lessons/${encodeURIComponent(id)}` },
            'progress:getCourse': { path: `progress/courses/${encodeURIComponent(id)}` },
            'progress:setCompletion': {
              path: `progress/lessons/${encodeURIComponent(String(payload.lessonId ?? ''))}`,
              method: 'PUT',
              body: { isComplete: payload.isComplete }
            },
            'certificates:get': { path: `certificates/${encodeURIComponent(id)}` },
            'submissions:get': { path: `submissions/${encodeURIComponent(id)}` },
            'grades:get': { path: `grades/${encodeURIComponent(id)}` },
            'cohorts:get': { path: `cohorts/${encodeURIComponent(id)}` },
            'certificateTemplates:list': { path: 'certificate-templates' },
            'certificateTemplates:getApplied': {
              path: `certificate-templates/applied/${encodeURIComponent(id)}`
            }
          };
          if (action === 'courses:list' || action === 'lessons:list' || action === 'exercises:list') {
            const query = new SvelteURLSearchParams();
            if (typeof payload.cursor === 'string') query.set('cursor', payload.cursor);
            if (typeof payload.limit === 'number') query.set('limit', String(payload.limit));
            if (typeof payload.courseId === 'string') query.set('courseId', payload.courseId);
            if (typeof payload.lessonId === 'string') query.set('lessonId', payload.lessonId);
            if (typeof payload.publishedOnly === 'boolean') {
              query.set('publishedOnly', String(payload.publishedOnly));
            }
            const resourceName = action.slice(0, action.indexOf(':'));
            const queryString = query.toString();
            routeByAction[action] = { path: queryString ? `${resourceName}?${queryString}` : resourceName };
          }
          if (action === 'certificates:list') {
            const query = new SvelteURLSearchParams();
            if (typeof payload.cursor === 'string') query.set('cursor', payload.cursor);
            if (typeof payload.limit === 'number') query.set('limit', String(payload.limit));
            if (typeof payload.courseId === 'string') query.set('courseId', payload.courseId);
            const queryString = query.toString();
            routeByAction[action] = { path: queryString ? `certificates?${queryString}` : 'certificates' };
          }
          if (
            action === 'organization:listMembers' ||
            action === 'courses:listEnrollments' ||
            action === 'submissions:list' ||
            action === 'grades:list' ||
            action === 'cohorts:list' ||
            action === 'cohorts:listMembers' ||
            action === 'analytics:getSummary'
          ) {
            const query = new SvelteURLSearchParams();
            if (typeof payload.cursor === 'string') query.set('cursor', payload.cursor);
            if (typeof payload.limit === 'number') query.set('limit', String(payload.limit));
            if (typeof payload.role === 'string') query.set('role', payload.role);
            if (typeof payload.courseId === 'string' && action !== 'courses:listEnrollments') {
              query.set('courseId', payload.courseId);
            }
            if (typeof payload.exerciseId === 'string') query.set('exerciseId', payload.exerciseId);

            const requestPathByAction: Record<string, string> = {
              'organization:listMembers': 'organization/members',
              'courses:listEnrollments': `courses/${encodeURIComponent(String(payload.courseId ?? ''))}/enrollments`,
              'submissions:list': 'submissions',
              'grades:list': 'grades',
              'cohorts:list': 'cohorts',
              'cohorts:listMembers': `cohorts/${encodeURIComponent(String(payload.cohortId ?? ''))}/members`,
              'analytics:getSummary': 'analytics/summary'
            };
            const basePath = requestPathByAction[action];
            const queryString = query.toString();
            routeByAction[action] = { path: queryString ? `${basePath}?${queryString}` : basePath };
          }
          const request = routeByAction[action];
          if (!request) throw { code: 'NOT_SUPPORTED', message: `Unsupported hosted data action: ${action}` };
          const response = await fetch(
            `${getRequestBaseUrl()}/plugins/installations/${installationId}/data/${request.path}`,
            {
              method: request.method ?? 'GET',
              credentials: 'include',
              headers: {
                'cio-org-id': orgId,
                'x-cio-plugin-surface': target,
                ...(resource?.type ? { 'x-cio-plugin-resource-type': resource.type } : {}),
                ...(resource?.id ? { 'x-cio-plugin-resource-id': resource.id } : {}),
                ...(request.body ? { 'Content-Type': 'application/json' } : {})
              },
              body: request.body ? JSON.stringify(request.body) : undefined
            }
          );

          return responseData(response);
        }
      }
    });

    if (typeof document !== 'undefined') {
      const pushThemeUpdate = () => {
        const updatedTheme = resolveCurrentHostTheme();
        bridgeHost?.setTheme(updatedTheme);
      };
      themeObserver = new MutationObserver(pushThemeUpdate);
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'dir', 'lang'] });

      motionMediaQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
      if (motionMediaQuery) {
        handleMotionChange = pushThemeUpdate;
        motionMediaQuery.addEventListener('change', handleMotionChange);
      }
    }
  });

  onDestroy(() => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    }
    if (motionMediaQuery && handleMotionChange) {
      motionMediaQuery.removeEventListener('change', handleMotionChange);
      motionMediaQuery = null;
      handleMotionChange = null;
    }
    if (themeObserver) {
      themeObserver.disconnect();
      themeObserver = null;
    }

    if (bridgeHost) {
      bridgeHost.destroy();
      bridgeHost = null;
    }
  });
</script>

<div
  class={cn(
    'relative',
    isInlineTrigger ? 'shrink-0' : 'w-full',
    (target === 'plugin.page' || className?.includes('h-full')) && 'h-full flex-1'
  )}
  aria-busy={isFrameLoading}
>
  {#if isFrameLoading}
    <div class={cn('ui:bg-muted/30 absolute inset-0', isInlineTrigger && 'rounded-md')} aria-label={title}></div>
  {/if}
  {#if hasFrameError}
    <div class="ui:text-muted-foreground flex min-h-20 items-center justify-center" role="alert">{title}</div>
  {:else}
    <iframe
      bind:this={iframeElement}
      onload={handleFrameLoad}
      onerror={handleFrameError}
      src={srcUrl}
      srcdoc={srcDoc}
      {title}
      class={cn(className, isInlineTrigger && 'w-auto overflow-hidden bg-transparent')}
      style:width={isInlineTrigger ? `${frameWidth ?? 88}px` : undefined}
      style:height={frameHeight !== null && !className?.includes('h-full')
        ? `${frameHeight}px`
        : isInlineTrigger
          ? '32px'
          : undefined}
      sandbox={frameSecurity.sandbox}
      referrerpolicy="no-referrer"
      allow="clipboard-write 'none'; camera 'none'; microphone 'none'; geolocation 'none'"
    ></iframe>
  {/if}
</div>

{#if !isOverlayContent && activeOverlay}
  <PluginOverlay
    open={true}
    kind={activeOverlay.kind}
    title={activeOverlay.title}
    modalSize={activeOverlay.size}
    drawerSide={activeOverlay.side}
    onOpenChange={(open) => {
      if (!open) activeOverlay = null;
    }}
  >
    {#key `${activeOverlay.kind}:${activeOverlay.entrypoint}:${activeOverlay.srcUrl}`}
      <PluginHostFrame
        {installationId}
        {pluginId}
        {version}
        {contributionId}
        {grantedScopes}
        {organizationId}
        srcUrl={activeOverlay.srcUrl}
        title={activeOverlay.title}
        {target}
        resource={overlayResource}
        isOverlayContent={true}
        onCloseOverlay={() => {
          activeOverlay = null;
        }}
        className={activeOverlay.kind === 'drawer'
          ? 'block h-full w-full border-0'
          : 'block min-h-[240px] w-full border-0'}
      />
    {/key}
  </PluginOverlay>
{/if}
