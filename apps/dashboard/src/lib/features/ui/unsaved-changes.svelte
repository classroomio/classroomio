<script lang="ts">
  import { beforeNavigate, goto } from '$app/navigation';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    hasUnsavedChanges?: boolean;
    skipPrompt?: boolean;
    /** Runs after the user confirms abandoning unsaved changes, so owners can revert drafts. */
    onAbandon?: () => void;
    children?: import('svelte').Snippet;
  }

  let { hasUnsavedChanges = $bindable(false), skipPrompt = false, onAbandon, children }: Props = $props();

  let pendingUrl = $state<URL | null>(null);

  const shouldPrompt = $derived(hasUnsavedChanges && !skipPrompt);

  beforeNavigate((navigation) => {
    if (!shouldPrompt || navigation.type === 'leave') return;

    navigation.cancel();
    pendingUrl = navigation.to?.url ?? null;
  });

  function stay() {
    pendingUrl = null;
  }

  function leave() {
    const url = pendingUrl;
    pendingUrl = null;
    onAbandon?.();
    hasUnsavedChanges = false;
    if (!url) return;

    if (url.origin !== window.location.origin) {
      window.location.href = url.href;
      return;
    }

    void goto(url);
  }
</script>

<svelte:window
  onbeforeunload={(event) => {
    if (shouldPrompt) event.preventDefault();
  }}
/>

<Dialog.Root
  open={pendingUrl !== null}
  onOpenChange={(isOpen) => {
    if (!isOpen) stay();
  }}
>
  <Dialog.Content class="max-w-md" data-testid="unsaved-changes-dialog">
    <Dialog.Header>
      <Dialog.Title>{$t('common.unsaved_changes.label')}</Dialog.Title>
      <Dialog.Description>{$t('common.unsaved_changes.message')}</Dialog.Description>
    </Dialog.Header>
    <Dialog.Footer>
      <Button variant="outline" onclick={stay}>{$t('common.unsaved_changes.stay')}</Button>
      <Button variant="destructive" onclick={leave}>{$t('common.unsaved_changes.leave')}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

{@render children?.()}
