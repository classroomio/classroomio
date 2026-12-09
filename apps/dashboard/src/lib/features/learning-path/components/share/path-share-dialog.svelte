<script lang="ts">
  import QRCode from 'qrcode';
  import { toPng } from 'html-to-image';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Field from '@cio/ui/base/field';
  import DownloadIcon from '@lucide/svelte/icons/download';
  import { slugifyForFilename } from '@cio/utils/functions';
  import InviteLinkSection from '$features/people/components/invite-link-section.svelte';
  import { buildResourceInviteLink } from '$features/people/utils/invite-link-utils';
  import { snackbar } from '$features/ui/snackbar/store';
  import { currentOrg, isFreePlan } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { pathInviteLinkApi } from '../../api';
  import PathShareQrCard from './path-share-qr-card.svelte';

  interface Props {
    open?: boolean;
    pathId: string;
    pathName: string;
    isPrivate?: boolean;
  }

  let { open = $bindable(false), pathId, pathName, isPrivate = false }: Props = $props();

  const QR_OPTIONS = { width: 512, margin: 1 };

  let loadedForPathId = '';
  let qrCardNode = $state<HTMLElement | null>(null);
  let isDownloading = $state(false);

  $effect(() => {
    if (!open) {
      loadedForPathId = '';
      return;
    }

    if (!pathId || pathId === loadedForPathId) return;

    loadedForPathId = pathId;
    void pathInviteLinkApi.getInviteLink(pathId);
  });

  const inviteLink = $derived(pathInviteLinkApi.inviteLink);
  const shareLink = $derived(buildResourceInviteLink(inviteLink?.token, $currentOrg));
  const isLinkActive = $derived(Boolean(shareLink) && !inviteLink?.isRevoked);

  async function generateLink() {
    await pathInviteLinkApi.generateInviteLink(pathId);
  }

  async function toggleLink(isRevoked: boolean) {
    await pathInviteLinkApi.toggleInviteLink(pathId, isRevoked);
  }

  async function downloadQrCode() {
    if (!qrCardNode) return;

    isDownloading = true;

    try {
      const dataUrl = await toPng(qrCardNode, { pixelRatio: 2 });
      const fileName = slugifyForFilename(pathName) || 'learning-path';
      const anchor = document.createElement('a');
      anchor.href = dataUrl;
      anchor.download = `${fileName}-qr-code.png`;
      anchor.click();
    } catch (error) {
      console.error('Failed to download the path QR code', error);
      snackbar.error('learningPath.share.qr_download_failed');
    } finally {
      isDownloading = false;
    }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="w-[calc(100%-2rem)] max-w-lg! p-4">
    <Dialog.Header>
      <Dialog.Title>{$t('learningPath.share.title', { name: pathName })}</Dialog.Title>
      <Dialog.Description>
        {isPrivate ? $t('learningPath.share.private_description') : $t('learningPath.share.description')}
      </Dialog.Description>
    </Dialog.Header>

    <Field.Group>
      <InviteLinkSection
        link={shareLink}
        isRevoked={inviteLink?.isRevoked ?? false}
        isLoading={pathInviteLinkApi.isLoading}
        joinCount={inviteLink?.joinCount}
        titleKey="learningPath.share.link_title"
        descriptionKey="invite_link.learning_path_description"
        onGenerate={generateLink}
        onToggle={toggleLink}
      />

      {#if shareLink}
        <Field.Description>{$t('learningPath.share.rotate_notice')}</Field.Description>
      {/if}

      {#if isLinkActive}
        <Field.Separator />

        <Field.Set>
          <Field.Legend>{$t('learningPath.share.qr_title')}</Field.Legend>
          <Field.Description>{$t('learningPath.share.qr_description')}</Field.Description>

          {#await QRCode.toDataURL(shareLink, QR_OPTIONS)}
            <div class="ui:bg-muted size-40 animate-pulse rounded-md"></div>
          {:then qrImage}
            <Field.Field orientation="horizontal" class="items-end">
              <img
                src={qrImage}
                alt={$t('learningPath.share.qr_alt', { name: pathName })}
                class="size-40 rounded-md border"
              />
              <Button
                variant="secondary"
                size="sm"
                class="w-fit!"
                onclick={downloadQrCode}
                loading={isDownloading}
                disabled={isDownloading}
                testId="path-share-qr-download"
              >
                <DownloadIcon size={14} />
                {$t('learningPath.share.qr_download')}
              </Button>
            </Field.Field>

            <div class="pointer-events-none fixed top-0 left-[-10000px]" aria-hidden="true">
              <PathShareQrCard
                bind:node={qrCardNode}
                {qrImage}
                title={pathName}
                orgName={$currentOrg.name}
                showBrand={$isFreePlan}
              />
            </div>
          {:catch}
            <Field.Error>{$t('learningPath.share.qr_failed')}</Field.Error>
          {/await}
        </Field.Set>
      {/if}
    </Field.Group>
  </Dialog.Content>
</Dialog.Root>
