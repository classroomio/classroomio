<script lang="ts">
  import { tick } from 'svelte';
  import { Chat } from '@ai-sdk/svelte';
  import { DefaultChatTransport } from 'ai';
  import { Button } from '@cio/ui/base/button';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import AlertCircleIcon from '@lucide/svelte/icons/alert-circle';
  import CheckIcon from '@lucide/svelte/icons/check';
  import LoaderIcon from '@lucide/svelte/icons/loader';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import XIcon from '@lucide/svelte/icons/x';
  import ChatInput from '$features/ai-assistant/chat-input.svelte';
  import { renderMarkdown } from '$features/ai-assistant/utils/markdown';
  import {
    getAgentToolName,
    getAgentToolStatus,
    isAgentToolPart,
    type AgentToolPart
  } from '$features/ai-assistant/utils/tool-parts';
  import { getRequestBaseUrl, apiClient } from '$lib/utils/services/api';
  import { sanitizeHtml } from '$lib/utils/functions/sanitize-html';
  import { t } from '$lib/utils/functions/translations';
  import { isFreePlan } from '$lib/utils/store/org';
  import { openUpgradeModal } from '$lib/utils/store/upgrade-modal';
  import {
    AGENT_MODELS,
    DEFAULT_PICKER_MODEL_ID,
    UI_PICKER_MODEL_IDS,
    type AgentModelId
  } from '@cio/utils/agent-models';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import { isSiteAssistantWriteTool, parseSiteAssistantError, siteAssistantToolLabelKey } from '../../utils/assistant';

  const session = getSiteEditorContext();

  const SUGGESTION_KEYS = ['about', 'hero', 'faq'] as const;
  const paidModelIds = UI_PICKER_MODEL_IDS.filter((id) => !AGENT_MODELS[id].isFree);

  let inputValue = $state('');
  let selectedModel = $state<AgentModelId>(DEFAULT_PICKER_MODEL_ID);
  let scrollEl: HTMLDivElement | undefined = $state();

  const syncedToolCallIds = new Set<string>();
  let syncQueue: Promise<void> = Promise.resolve();

  const chat = new Chat({
    id: 'site-assistant',
    transport: new DefaultChatTransport({
      api: `${getRequestBaseUrl()}/agent/site-chat`,
      credentials: 'include',
      body: () => ({ model: selectedModel, context: { pageId: session.page?.id } }),
      fetch: (input, init) => apiClient.request(input, init)
    }),
    onFinish: () => finishTurn(),
    onError: (error) => {
      finishTurn();

      if (parseSiteAssistantError(error.message).kind === 'upgrade') openUpgradeModal();
    }
  });

  const isStreaming = $derived(chat.status === 'streaming' || chat.status === 'submitted');
  const assistantError = $derived(chat.error ? parseSiteAssistantError(chat.error.message) : null);
  const inputError = $derived.by(() => {
    if (!assistantError || assistantError.kind === 'exhausted') return null;

    if (assistantError.kind === 'upgrade') return new Error(t.get('site.assistant.errors.upgrade'));

    if (assistantError.kind === 'not_configured') return new Error(t.get('site.assistant.errors.not_configured'));

    return new Error(assistantError.message);
  });
  const lastMessage = $derived(chat.messages.at(-1));
  const reachedStepLimit = $derived(
    !isStreaming &&
      lastMessage?.role === 'assistant' &&
      (lastMessage.metadata as { continuation?: { reason?: string } } | undefined)?.continuation?.reason ===
        'step_limit'
  );

  function queueSync() {
    syncQueue = syncQueue.then(() => session.syncFromServer());

    return syncQueue;
  }

  function toolCallId(part: AgentToolPart): string | undefined {
    return (part as { toolCallId?: string }).toolCallId;
  }

  function syncCompletedWrites() {
    let hasNewWrite = false;

    for (const message of chat.messages) {
      if (message.role !== 'assistant') continue;

      for (const part of message.parts) {
        if (!isAgentToolPart(part)) continue;

        const name = getAgentToolName(part);
        const id = toolCallId(part);

        if (!name || !id || !isSiteAssistantWriteTool(name) || syncedToolCallIds.has(id)) continue;

        if (getAgentToolStatus(part) !== 'completed') continue;

        syncedToolCallIds.add(id);
        hasNewWrite = true;
      }
    }

    if (hasNewWrite) void queueSync();
  }

  function finishTurn() {
    syncCompletedWrites();
    void syncQueue.then(() => {
      session.isAssistantWorking = false;
    });
  }

  $effect(() => {
    if (chat.status === 'streaming') syncCompletedWrites();
  });

  $effect(() => {
    void chat.messages.length;
    void lastMessage?.parts.length;

    void tick().then(() => scrollEl?.scrollTo({ top: scrollEl.scrollHeight }));
  });

  async function send(text: string) {
    const trimmed = text.trim();

    if (!trimmed || isStreaming) return;

    session.isAssistantWorking = true;
    inputValue = '';

    await session.prepareForAssistant();
    await chat.sendMessage({ text: trimmed });
  }

  function handleSend() {
    void send(inputValue);
  }

  function handleNewChat() {
    if (isStreaming) return;

    chat.messages = [];
    chat.clearError();
    syncedToolCallIds.clear();
  }

  function handleSelectModel(id: AgentModelId) {
    if ($isFreePlan && paidModelIds.includes(id)) {
      openUpgradeModal();

      return;
    }

    selectedModel = id;
  }

  function messageText(message: (typeof chat.messages)[number]): string {
    return message.parts
      .filter((part): part is Extract<typeof part, { type: 'text' }> => part.type === 'text')
      .map((part) => part.text)
      .join('\n');
  }

  function toolLabel(part: AgentToolPart): string {
    const status = getAgentToolStatus(part);
    const state = status === 'completed' ? 'done' : status === 'failed' ? 'failed' : 'pending';

    return t.get(siteAssistantToolLabelKey(getAgentToolName(part) ?? '', state));
  }
</script>

<aside class="ui:bg-background flex h-full w-96 shrink-0 flex-col border-l" data-testid="site-assistant-panel">
  <header class="flex h-12 shrink-0 items-center gap-2 border-b px-3">
    <h2 class="min-w-0 flex-1 truncate text-sm font-semibold">{$t('site.assistant.title')}</h2>
    <IconButton
      variant="secondary"
      size="icon-sm"
      title={$t('site.assistant.new_chat')}
      aria-label={$t('site.assistant.new_chat')}
      disabled={isStreaming || chat.messages.length === 0}
      onclick={handleNewChat}
    >
      <PlusIcon size={16} />
    </IconButton>
    <IconButton
      variant="secondary"
      size="icon-sm"
      title={$t('site.assistant.close')}
      aria-label={$t('site.assistant.close')}
      onclick={() => (session.isAssistantOpen = false)}
      testId="site-assistant-close"
    >
      <XIcon size={16} />
    </IconButton>
  </header>

  <div bind:this={scrollEl} class="min-h-0 flex-1 overflow-y-auto px-3 py-4">
    {#if chat.messages.length === 0}
      <div class="flex flex-col gap-4">
        <p class="ui:text-muted-foreground text-sm">{$t('site.assistant.intro')}</p>
        <div class="flex flex-col gap-2">
          <p class="ui:text-muted-foreground text-xs font-medium">{$t('site.assistant.suggestions.heading')}</p>
          {#each SUGGESTION_KEYS as key (key)}
            <Button
              variant="outline"
              size="sm"
              class="h-auto justify-start py-2 text-left whitespace-normal"
              onclick={() => send(t.get(`site.assistant.suggestions.${key}`))}
            >
              {$t(`site.assistant.suggestions.${key}`)}
            </Button>
          {/each}
        </div>
      </div>
    {:else}
      <ol class="flex flex-col gap-4">
        {#each chat.messages as message (message.id)}
          <li>
            {#if message.role === 'user'}
              <p class="ui:bg-muted ml-8 rounded-lg px-3 py-2 text-sm whitespace-pre-wrap">{messageText(message)}</p>
            {:else}
              <div class="flex flex-col gap-2">
                {#each message.parts as part, index (index)}
                  {#if part.type === 'text' && part.text.trim()}
                    <div class="prose prose-sm dark:prose-invert max-w-none text-sm">
                      {@html sanitizeHtml(renderMarkdown(part.text))}
                    </div>
                  {:else if isAgentToolPart(part)}
                    {@const status = getAgentToolStatus(part)}
                    <p class="ui:text-muted-foreground flex items-center gap-2 text-xs">
                      {#if status === 'completed'}
                        <CheckIcon size={14} class="shrink-0" />
                      {:else if status === 'failed'}
                        <AlertCircleIcon size={14} class="ui:text-destructive shrink-0" />
                      {:else}
                        <LoaderIcon size={14} class="shrink-0 animate-spin" />
                      {/if}
                      <span>{toolLabel(part)}</span>
                    </p>
                  {/if}
                {/each}
              </div>
            {/if}
          </li>
        {/each}

        {#if chat.status === 'submitted'}
          <li class="ui:text-muted-foreground flex items-center gap-2 text-xs">
            <LoaderIcon size={14} class="animate-spin" />
            <span>{$t('site.assistant.tools.unknown.pending')}</span>
          </li>
        {/if}
      </ol>

      {#if reachedStepLimit}
        <div class="mt-4 flex items-center justify-between gap-3 rounded-md border px-3 py-2">
          <p class="text-xs">{$t('site.assistant.step_limit')}</p>
          <Button size="sm" onclick={() => send(t.get('site.assistant.continue_prompt'))}>
            {$t('site.assistant.continue')}
          </Button>
        </div>
      {/if}
    {/if}
  </div>

  <ChatInput
    bind:inputValue
    {isStreaming}
    isExhausted={assistantError?.kind === 'exhausted'}
    isUploading={false}
    error={inputError}
    mentionItems={[]}
    uploadedDocument={null}
    {selectedModel}
    lockedModelIds={$isFreePlan ? paidModelIds : []}
    allowDocuments={false}
    showRunningWarning={false}
    onSend={handleSend}
    onStop={() => chat.stop()}
    onFileSelect={() => {}}
    onRemoveDocument={() => {}}
    onSelectModel={handleSelectModel}
    onLockedModelSelect={() => openUpgradeModal()}
  />
</aside>
