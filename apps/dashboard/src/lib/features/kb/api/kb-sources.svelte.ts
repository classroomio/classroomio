import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { snackbar } from '$features/ui/snackbar/store';
import type {
  CompleteKbSourceOAuthRequest,
  DeleteKbSourceRequest,
  DetachKbPageRequest,
  GetKbSourceRequest,
  ImportKbSourceRequest,
  KbSourceDetail,
  KbSourceDraft,
  KbSourceListItem,
  KbSourceProvider,
  KbSourceProviderStatus,
  ListKbSourcesRequest,
  StartKbSourceOAuthRequest,
  SyncKbSourceRequest,
  UpdateKbSourceRequest
} from '../utils/types';

class KbSourcesApi extends BaseApiWithErrors {
  sources = $state<KbSourceListItem[]>([]);
  providers = $state<KbSourceProviderStatus[]>([]);
  isListLoaded = $state(false);
  source = $state<KbSourceDetail | null>(null);
  isSaving = $state(false);
  isSyncing = $state(false);

  async loadSources() {
    await this.execute<ListKbSourcesRequest>({
      requestFn: () => classroomio.kb.sources.$get(),
      logContext: 'loading knowledge base sources',
      onSuccess: (result) => {
        this.sources = result.data.sources;
        this.providers = result.data.providers;
        this.isListLoaded = true;
      }
    });
  }

  async loadSource(sourceId: string) {
    await this.execute<GetKbSourceRequest>({
      requestFn: () => classroomio.kb.sources[':sourceId'].$get({ param: { sourceId } }),
      logContext: 'loading knowledge base source',
      onSuccess: (result) => {
        this.source = result.data;
      }
    });
  }

  /** Opens the provider's consent screen in a popup and resolves with the code and state it sends back. */
  async connect(provider: KbSourceProvider): Promise<KbSourceDetail | null> {
    const popup = window.open('', 'kb-source-oauth', 'width=640,height=760');
    let authorizeUrl: string | null = null;

    await this.execute<StartKbSourceOAuthRequest>({
      requestFn: () => classroomio.kb.sources.oauth.start.$post({ json: { provider } }),
      logContext: 'starting source connection',
      onSuccess: (result) => {
        authorizeUrl = result.data.authorizeUrl;
      },
      onError: (error) => snackbar.error(error.message)
    });

    if (!authorizeUrl || !popup) {
      popup?.close();
      return null;
    }

    popup.location.href = authorizeUrl;
    const callback = await waitForOAuthCallback(popup);
    if (!callback) return null;

    let connected: KbSourceDetail | null = null;
    await this.execute<CompleteKbSourceOAuthRequest>({
      requestFn: () => classroomio.kb.sources.oauth.complete.$post({ json: { provider, ...callback } }),
      logContext: 'completing source connection',
      onSuccess: (result) => {
        connected = result.data;
        this.source = result.data;
      },
      onError: (error) => snackbar.error(error.message)
    });

    return connected;
  }

  async startImport(sourceId: string, containers: KbSourceDraft['containers']) {
    let started = false;
    await this.execute<ImportKbSourceRequest>({
      requestFn: () => classroomio.kb.sources[':sourceId'].import.$post({ param: { sourceId }, json: { containers } }),
      logContext: 'starting source import',
      onSuccess: (result) => {
        this.source = result.data;
        started = true;
      },
      onError: (error) => snackbar.error(error.message)
    });
    if (started) await this.loadSources();

    return started;
  }

  async saveSettings(sourceId: string, draft: KbSourceDraft): Promise<boolean> {
    this.isSaving = true;
    let saved = false;
    await this.execute<UpdateKbSourceRequest>({
      requestFn: () => classroomio.kb.sources[':sourceId'].$put({ param: { sourceId }, json: draft }),
      logContext: 'saving sync settings',
      onSuccess: (result) => {
        this.source = result.data;
        saved = true;
        snackbar.success('kb.sources.settings.saved');
      },
      onError: (error) => snackbar.error(error.message)
    });
    this.isSaving = false;

    return saved;
  }

  async syncNow(sourceId: string) {
    this.isSyncing = true;
    await this.execute<SyncKbSourceRequest>({
      requestFn: () => classroomio.kb.sources[':sourceId'].sync.$post({ param: { sourceId } }),
      logContext: 'starting a sync',
      onSuccess: (result) => {
        this.source = result.data;
      },
      onError: (error) => snackbar.error(error.message)
    });
    this.isSyncing = false;
  }

  async disconnect(sourceId: string) {
    let detachedPages: number | null = null;
    await this.execute<DeleteKbSourceRequest>({
      requestFn: () => classroomio.kb.sources[':sourceId'].$delete({ param: { sourceId } }),
      logContext: 'disconnecting source',
      onSuccess: (result) => {
        detachedPages = result.data.detachedPages;
        this.sources = this.sources.filter((source) => source.id !== sourceId);
        this.source = null;
      },
      onError: (error) => snackbar.error(error.message)
    });

    return detachedPages;
  }

  async detachPage(kbPageId: string) {
    let detached = false;
    await this.execute<DetachKbPageRequest>({
      requestFn: () => classroomio.kb.sources.pages[':kbPageId'].detach.$post({ param: { kbPageId } }),
      logContext: 'detaching page',
      onSuccess: () => {
        detached = true;
        snackbar.success('kb.sources.synced.detached');
      },
      onError: (error) => snackbar.error(error.message)
    });

    return detached;
  }
}

function waitForOAuthCallback(popup: Window): Promise<{ code: string; state: string } | null> {
  return new Promise((resolve) => {
    const finish = (value: { code: string; state: string } | null) => {
      window.removeEventListener('message', onMessage);
      clearInterval(closedPoll);
      resolve(value);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.data?.type !== 'kb-source-oauth') return;

      const { code, state } = event.data as { code?: string; state?: string };
      finish(code && state ? { code, state } : null);
    };
    const closedPoll = setInterval(() => {
      if (popup.closed) finish(null);
    }, 500);
    window.addEventListener('message', onMessage);
  });
}

export const kbSourcesApi = new KbSourcesApi();
