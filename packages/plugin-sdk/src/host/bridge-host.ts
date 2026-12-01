import {
  type BridgeHandshakeInit,
  type BridgeResizePayload,
  type BridgeNavigationOpenPayload,
  type BridgeRpcRequest,
  type BridgeRpcResponse,
  type BridgeToastPayload,
  type PluginContext,
  type PluginThemeV1,
  type BridgeSetDirtyPayload,
  type BridgeOpenModalPayload,
  type BridgeOpenDrawerPayload,
  type BridgeStorageGetPayload,
  type BridgeStorageSetPayload,
  type BridgeStorageDeletePayload,
  type BridgeStorageListPayload,
  type BridgeTemplateSelectionPayload,
  type BridgeCertificateTemplateApplyPayload,
  type BridgeQuestionSetAnswerPayload,
  type BridgeQuestionUpdateConfigPayload,
  type BridgeQuestionResizePayload,
  BRIDGE_MAX_REQUEST_BYTES,
  BRIDGE_MAX_RESPONSE_BYTES,
  DEFAULT_LIGHT_THEME_V1,
  BRIDGE_PROTOCOL_VERSION,
  isBridgeReadyMessage,
  isBridgeRpcRequest,
  isValidBridgeRpcPayload
} from '../bridge/protocol';

export interface PluginBridgeHostHandlers {
  onToast?: (payload: BridgeToastPayload) => Promise<void>;
  onResize?: (payload: BridgeResizePayload) => Promise<void>;
  onPopoverOpen?: () => Promise<void>;
  onPopoverClose?: () => Promise<void>;
  onPopoverToggle?: () => Promise<void>;
  onModalOpen?: (payload: BridgeOpenModalPayload) => Promise<void>;
  onDrawerOpen?: (payload: BridgeOpenDrawerPayload) => Promise<void>;
  onOverlayClose?: () => Promise<void>;
  onNavigate?: (payload: BridgeNavigationOpenPayload) => Promise<void>;
  onSetDirty?: (payload: BridgeSetDirtyPayload) => Promise<void>;
  onPreferenceGet?: (payload: { key: string; namespace?: string }) => Promise<unknown>;
  onPreferenceSet?: (payload: { key: string; value: unknown; namespace?: string }) => Promise<void>;
  onPreferenceDelete?: (payload: { key: string; namespace?: string }) => Promise<boolean | void>;
  onStorageGet?: (payload: BridgeStorageGetPayload) => Promise<unknown>;
  onStorageGetRecord?: (payload: BridgeStorageGetPayload) => Promise<unknown>;
  onStorageSet?: (payload: BridgeStorageSetPayload) => Promise<unknown>;
  onStorageDelete?: (payload: BridgeStorageDeletePayload) => Promise<boolean | void>;
  onStorageList?: (payload: BridgeStorageListPayload) => Promise<unknown>;
  onSettingsGet?: () => Promise<Record<string, unknown>>;
  onLandingTemplatePreview?: (payload: BridgeTemplateSelectionPayload) => Promise<unknown>;
  onLandingTemplateSelect?: (payload: BridgeTemplateSelectionPayload) => Promise<unknown>;
  onCertificateTemplateApply?: (payload: BridgeCertificateTemplateApplyPayload) => Promise<unknown>;
  onDataRequest?: (action: string, payload: Record<string, unknown>) => Promise<unknown>;
  onQuestionSetAnswer?: (payload: BridgeQuestionSetAnswerPayload) => Promise<void>;
  onQuestionUpdatePublicConfig?: (payload: BridgeQuestionUpdateConfigPayload) => Promise<void>;
  onQuestionUpdateAuthorConfig?: (payload: BridgeQuestionUpdateConfigPayload) => Promise<void>;
  onQuestionResize?: (payload: BridgeQuestionResizePayload) => Promise<void>;
}

export interface PluginBridgeHostOptions {
  iframe: HTMLIFrameElement;
  targetOrigin: string;
  context: PluginContext;
  theme?: PluginThemeV1;
  handlers: PluginBridgeHostHandlers;
}

function serializePluginContext(context: PluginContext): PluginContext {
  return JSON.parse(JSON.stringify(context)) as PluginContext;
}

export class PluginBridgeHost {
  private port: MessagePort | null = null;
  private channel: MessageChannel | null = null;
  private isDestroyed = false;
  private isHandshakeAcknowledged = false;
  private lastHandshakeAt = 0;
  private nonce: string;
  private options: PluginBridgeHostOptions;
  private handleWindowMessage: ((event: MessageEvent) => void) | null = null;

  constructor(options: PluginBridgeHostOptions) {
    this.options = {
      ...options,
      context: serializePluginContext(options.context)
    };
    this.nonce = crypto.randomUUID();

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      this.handleWindowMessage = (event: MessageEvent) => {
        if (this.isDestroyed) return;

        const frameWindow = this.options.iframe?.contentWindow;
        if (!frameWindow || event.source !== frameWindow) return;

        if (!isBridgeReadyMessage(event.data)) return;

        if (Date.now() - this.lastHandshakeAt < 50) return;

        this.startHandshake(true);
      };
      window.addEventListener('message', this.handleWindowMessage);
    }
  }

  public getHandshakeNonce(): string {
    return this.nonce;
  }

  public setTargetOrigin(origin: string) {
    this.options.targetOrigin = origin;
  }

  public attachPort(port: MessagePort) {
    this.port = port;
    this.port.onmessage = this.handlePortMessage.bind(this);
    this.port.postMessage({
      type: 'CIO_BRIDGE_CONTEXT_INIT',
      context: this.options.context,
      theme: this.options.theme ?? DEFAULT_LIGHT_THEME_V1
    });
  }

  public startHandshake(force = false) {
    if (this.isDestroyed) return;

    if (!force && (this.isHandshakeAcknowledged || (this.channel && Date.now() - this.lastHandshakeAt < 250))) {
      return;
    }

    if (this.port) {
      this.port.close();
      this.port = null;
    }

    this.isHandshakeAcknowledged = false;
    this.lastHandshakeAt = Date.now();
    this.channel = new MessageChannel();
    this.port = this.channel.port1;
    this.port.onmessage = this.handlePortMessage.bind(this);

    const initMessage: BridgeHandshakeInit = {
      type: 'CIO_BRIDGE_HANDSHAKE_INIT',
      protocolVersion: BRIDGE_PROTOCOL_VERSION,
      nonce: this.nonce,
      origin: this.options.targetOrigin
    };

    const targetWindow = this.options.iframe.contentWindow;
    if (!targetWindow) {
      throw new Error('[ClassroomIO Bridge Host] iframe.contentWindow is null');
    }

    targetWindow.postMessage(initMessage, this.options.targetOrigin, [this.channel.port2]);
  }

  private async handlePortMessage(event: MessageEvent) {
    if (this.isDestroyed || !this.port) return;

    const data = event.data;

    if (data?.type === 'CIO_BRIDGE_HANDSHAKE_ACK' && data.nonce === this.nonce) {
      this.isHandshakeAcknowledged = true;
      this.port.postMessage({
        type: 'CIO_BRIDGE_CONTEXT_INIT',
        context: this.options.context,
        theme: this.options.theme ?? DEFAULT_LIGHT_THEME_V1
      });
      return;
    }

    if (isBridgeRpcRequest(data)) {
      if (JSON.stringify(data).length > BRIDGE_MAX_REQUEST_BYTES) {
        const errorResponse: BridgeRpcResponse = {
          type: 'CIO_RPC_RESPONSE',
          id: data.id,
          success: false,
          error: {
            code: 'PAYLOAD_TOO_LARGE',
            message: 'RPC request exceeds the bridge size limit'
          }
        };
        this.port.postMessage(errorResponse);
        return;
      }
      await this.dispatchRpc(data);
    }
  }

  private async dispatchRpc(request: BridgeRpcRequest) {
    if (!this.port) return;

    try {
      if (!isValidBridgeRpcPayload(request.action, request.payload)) {
        throw { code: 'INVALID_PARAMS', message: `Invalid payload for ${request.action}` };
      }

      let resultData: unknown = undefined;

      switch (request.action) {
        case 'ui:toast': {
          const payload = request.payload as BridgeToastPayload;
          if (this.options.handlers.onToast) {
            await this.options.handlers.onToast(payload);
          }
          break;
        }
        case 'ui:resize': {
          const payload = request.payload as BridgeResizePayload;
          if (this.options.handlers.onResize) {
            await this.options.handlers.onResize(payload);
          }
          break;
        }
        case 'ui:popover:open': {
          if (!this.options.handlers.onPopoverOpen) {
            throw { code: 'NOT_SUPPORTED', message: 'Popover control is unavailable in this surface' };
          }
          await this.options.handlers.onPopoverOpen();
          break;
        }
        case 'ui:popover:close': {
          if (!this.options.handlers.onPopoverClose) {
            throw { code: 'NOT_SUPPORTED', message: 'Popover control is unavailable in this surface' };
          }
          await this.options.handlers.onPopoverClose();
          break;
        }
        case 'ui:popover:toggle': {
          if (!this.options.handlers.onPopoverToggle) {
            throw { code: 'NOT_SUPPORTED', message: 'Popover control is unavailable in this surface' };
          }
          await this.options.handlers.onPopoverToggle();
          break;
        }
        case 'ui:modal:open': {
          if (!this.options.handlers.onModalOpen) {
            throw { code: 'NOT_SUPPORTED', message: 'Host modals are unavailable in this surface' };
          }
          await this.options.handlers.onModalOpen(request.payload as BridgeOpenModalPayload);
          break;
        }
        case 'ui:drawer:open': {
          if (!this.options.handlers.onDrawerOpen) {
            throw { code: 'NOT_SUPPORTED', message: 'Host drawers are unavailable in this surface' };
          }
          await this.options.handlers.onDrawerOpen(request.payload as BridgeOpenDrawerPayload);
          break;
        }
        case 'ui:overlay:close': {
          if (!this.options.handlers.onOverlayClose) {
            throw { code: 'NOT_SUPPORTED', message: 'Overlay close is unavailable in this surface' };
          }
          await this.options.handlers.onOverlayClose();
          break;
        }
        case 'navigation:open': {
          const payload = request.payload as BridgeNavigationOpenPayload;
          if (!this.options.handlers.onNavigate) {
            throw { code: 'FORBIDDEN', message: 'Navigation is unavailable in this surface' };
          }
          await this.options.handlers.onNavigate(payload);
          break;
        }
        case 'ui:setDirty': {
          const payload = request.payload as BridgeSetDirtyPayload;
          if (typeof payload?.dirty !== 'boolean') {
            throw { code: 'INVALID_PARAMS', message: 'dirty must be a boolean' };
          }
          if (this.options.handlers.onSetDirty) {
            await this.options.handlers.onSetDirty(payload);
          }
          break;
        }
        case 'ui:preferences:get': {
          if (this.options.handlers.onPreferenceGet) {
            resultData = await this.options.handlers.onPreferenceGet(request.payload as any);
          } else {
            resultData = null;
          }
          break;
        }
        case 'ui:preferences:set': {
          if (this.options.handlers.onPreferenceSet) {
            await this.options.handlers.onPreferenceSet(request.payload as any);
          }
          break;
        }
        case 'ui:preferences:delete': {
          if (this.options.handlers.onPreferenceDelete) {
            resultData = await this.options.handlers.onPreferenceDelete(request.payload as any);
          } else {
            resultData = true;
          }
          break;
        }
        case 'ui:storage:get': {
          if (!this.options.handlers.onStorageGet) {
            resultData = null;
          } else {
            resultData = await this.options.handlers.onStorageGet(request.payload as BridgeStorageGetPayload);
          }
          break;
        }
        case 'ui:storage:getRecord': {
          if (!this.options.handlers.onStorageGetRecord) {
            resultData = null;
          } else {
            resultData = await this.options.handlers.onStorageGetRecord(request.payload as BridgeStorageGetPayload);
          }
          break;
        }
        case 'ui:storage:set': {
          if (this.options.handlers.onStorageSet) {
            resultData = await this.options.handlers.onStorageSet(request.payload as BridgeStorageSetPayload);
          }
          break;
        }
        case 'ui:storage:delete': {
          if (!this.options.handlers.onStorageDelete) {
            resultData = true;
          } else {
            resultData = await this.options.handlers.onStorageDelete(request.payload as BridgeStorageDeletePayload);
          }
          break;
        }
        case 'ui:storage:list': {
          if (!this.options.handlers.onStorageList) {
            resultData = [];
          } else {
            resultData = await this.options.handlers.onStorageList(request.payload as BridgeStorageListPayload);
          }
          break;
        }
        case 'landing.templates:preview': {
          if (!this.options.handlers.onLandingTemplatePreview) {
            throw { code: 'NOT_SUPPORTED', message: 'Landing template previews are unavailable in this surface' };
          }
          resultData = await this.options.handlers.onLandingTemplatePreview(
            request.payload as BridgeTemplateSelectionPayload
          );
          break;
        }
        case 'landing.templates:select': {
          if (!this.options.handlers.onLandingTemplateSelect) {
            throw { code: 'NOT_SUPPORTED', message: 'Landing template selection is unavailable in this surface' };
          }
          resultData = await this.options.handlers.onLandingTemplateSelect(
            request.payload as BridgeTemplateSelectionPayload
          );
          break;
        }
        case 'certificate.templates:apply': {
          if (!this.options.handlers.onCertificateTemplateApply) {
            throw { code: 'NOT_SUPPORTED', message: 'Certificate template selection is unavailable in this surface' };
          }
          resultData = await this.options.handlers.onCertificateTemplateApply(
            request.payload as BridgeCertificateTemplateApplyPayload
          );
          break;
        }
        case 'exercise.question:setAnswer': {
          const surfaceTarget = this.options.context.surface?.target;
          if (surfaceTarget !== 'exercise.question') {
            throw { code: 'FORBIDDEN', message: 'Action only allowed in exercise.question surface' };
          }
          const mode = this.options.context.surface?.resource?.mode;
          if (mode === 'submission' || mode === 'review' || this.options.context.surface?.resource?.readOnly) {
            throw { code: 'FORBIDDEN', message: 'Cannot set answer in read-only mode' };
          }
          if (this.options.handlers.onQuestionSetAnswer) {
            await this.options.handlers.onQuestionSetAnswer(request.payload as BridgeQuestionSetAnswerPayload);
          }
          break;
        }
        case 'exercise.question:updatePublicConfig': {
          const surfaceTarget = this.options.context.surface?.target;
          if (surfaceTarget !== 'exercise.question') {
            throw { code: 'FORBIDDEN', message: 'Action only allowed in exercise.question surface' };
          }
          const role = this.options.context.actor?.role;
          if (role !== 'admin' && role !== 'tutor') {
            throw { code: 'UNAUTHORIZED', message: 'Only authoring roles can update question configuration' };
          }
          const mode = this.options.context.surface?.resource?.mode;
          if (mode !== 'edit') {
            throw { code: 'FORBIDDEN', message: 'Question configuration can only be updated in edit mode' };
          }
          if (this.options.handlers.onQuestionUpdatePublicConfig) {
            await this.options.handlers.onQuestionUpdatePublicConfig(
              request.payload as BridgeQuestionUpdateConfigPayload
            );
          }
          break;
        }
        case 'exercise.question:updateAuthorConfig': {
          const surfaceTarget = this.options.context.surface?.target;
          if (surfaceTarget !== 'exercise.question') {
            throw { code: 'FORBIDDEN', message: 'Action only allowed in exercise.question surface' };
          }
          const role = this.options.context.actor?.role;
          if (role !== 'admin' && role !== 'tutor') {
            throw { code: 'UNAUTHORIZED', message: 'Only authoring roles can update question configuration' };
          }
          const mode = this.options.context.surface?.resource?.mode;
          if (mode !== 'edit') {
            throw { code: 'FORBIDDEN', message: 'Question configuration can only be updated in edit mode' };
          }
          if (this.options.handlers.onQuestionUpdateAuthorConfig) {
            await this.options.handlers.onQuestionUpdateAuthorConfig(
              request.payload as BridgeQuestionUpdateConfigPayload
            );
          }
          break;
        }
        case 'exercise.question:resize': {
          const payload = request.payload as BridgeQuestionResizePayload;
          if (this.options.handlers.onQuestionResize) {
            await this.options.handlers.onQuestionResize(payload);
          } else if (this.options.handlers.onResize) {
            await this.options.handlers.onResize(payload);
          }
          break;
        }
        case 'capabilities:list': {
          resultData = this.options.context.capabilities ?? [];
          break;
        }
        case 'settings:get': {
          if (this.options.handlers.onSettingsGet) {
            resultData = await this.options.handlers.onSettingsGet();
          } else if (this.options.handlers.onDataRequest) {
            resultData = await this.options.handlers.onDataRequest('settings:get', {});
          } else {
            throw { code: 'NOT_SUPPORTED', message: 'Plugin settings are unavailable in this surface' };
          }
          break;
        }
        case 'identity:getCurrent':
        case 'organization:getProfile':
        case 'organization:listMembers':
        case 'courses:list':
        case 'courses:get':
        case 'courses:getStructure':
        case 'courses:listEnrollments':
        case 'lessons:list':
        case 'lessons:get':
        case 'lessons:getContent':
        case 'exercises:list':
        case 'exercises:get':
        case 'progress:getLesson':
        case 'progress:getCourse':
        case 'progress:setCompletion':
        case 'certificates:list':
        case 'certificates:get':
        case 'submissions:list':
        case 'submissions:get':
        case 'grades:list':
        case 'grades:get':
        case 'cohorts:list':
        case 'cohorts:get':
        case 'cohorts:listMembers':
        case 'analytics:getSummary':
        case 'certificateTemplates:list':
        case 'certificateTemplates:getApplied': {
          if (!this.options.handlers.onDataRequest) {
            throw { code: 'NOT_SUPPORTED', message: 'Hosted data is unavailable in this surface' };
          }
          resultData = await this.options.handlers.onDataRequest(
            request.action,
            request.payload as Record<string, unknown>
          );
          break;
        }
        default: {
          throw { code: 'NOT_FOUND', message: `Unknown host capability: ${request.action}` };
        }
      }

      const response: BridgeRpcResponse = {
        type: 'CIO_RPC_RESPONSE',
        id: request.id,
        success: true,
        data: resultData
      };

      if (JSON.stringify(response).length > BRIDGE_MAX_RESPONSE_BYTES) {
        throw { code: 'RESPONSE_TOO_LARGE', message: 'RPC response exceeds the bridge size limit' };
      }

      this.port.postMessage(response);
    } catch (err: any) {
      const errorPayload = {
        code: err?.code ?? 'INTERNAL_ERROR',
        message: err?.message ?? String(err)
      };

      const errorResponse: BridgeRpcResponse = {
        type: 'CIO_RPC_RESPONSE',
        id: request.id,
        success: false,
        error: errorPayload
      };

      this.port.postMessage(errorResponse);
    }
  }

  public setContext(context: PluginContext): void {
    const serialized = serializePluginContext(context);
    this.options.context = serialized;
    if (this.port) {
      this.port.postMessage({
        type: 'CIO_CONTEXT_CHANGE',
        context: serialized
      });
    }
  }

  public setTheme(theme: PluginThemeV1): void {
    this.options.theme = theme;
    if (this.port) {
      this.port.postMessage({
        type: 'CIO_THEME_CHANGE',
        theme
      });
    }
  }

  public destroy() {
    this.isDestroyed = true;
    if (this.handleWindowMessage && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('message', this.handleWindowMessage);
      this.handleWindowMessage = null;
    }
    if (this.port) {
      this.port.close();
      this.port = null;
    }
  }
}
