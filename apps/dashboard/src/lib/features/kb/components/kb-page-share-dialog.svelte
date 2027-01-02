<script lang="ts">
  import CopyIcon from '@lucide/svelte/icons/copy';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Field from '@cio/ui/base/field';
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import * as Select from '@cio/ui/base/select';
  import { Label } from '@cio/ui/base/label';
  import { Button } from '@cio/ui/base/button';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { Input } from '@cio/ui/base/input';
  import { currentOrg } from '$lib/utils/store/org';
  import { profile } from '$lib/utils/store/user';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { slugifyTitle } from '@cio/utils/validation';
  import { orgApi } from '$features/org/api/org.svelte';
  import { kbApi } from '../api';
  import { buildPublicKbPageUrl } from '../utils/kb-page-public-url';
  import { kbSpaceReaderLabelKey } from '../utils/kb-space-utils';
  import type { KbPageShareVisibility } from '../utils/types';

  type ShareGrant = {
    profileId: string;
    permission: 'read' | 'write';
    profileFullname?: string | null;
    profileEmail?: string | null;
  };

  interface Props {
    kbPageId: string;
    kbPageTitle?: string;
    ownerId?: string;
    visibility?: KbPageShareVisibility;
    spaceId?: string | null;
    kbPageSlug?: string | null;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    onVisibilityChange?: (visibility: KbPageShareVisibility, slug?: string | null) => void;
  }

  let {
    kbPageId,
    kbPageTitle = '',
    ownerId = '',
    visibility = 'private',
    spaceId = null,
    kbPageSlug = null,
    open = $bindable(false),
    onOpenChange,
    onVisibilityChange
  }: Props = $props();

  let selectedVisibility = $state<KbPageShareVisibility>('private');
  let selectedSpaceId = $state('');
  let slugValue = $state('');
  let savedSlug = $state<string | null>(null);
  let isSaving = $state(false);
  let grants = $state<ShareGrant[]>([]);
  let selectedMemberId = $state<string>('');
  let selectedPermission = $state<'read' | 'write'>('read');

  const visibilityOptions = $derived([
    {
      value: 'private' as const,
      label: t.get('kb.share.private_label'),
      description: t.get('kb.share.private_description')
    },
    {
      value: 'team' as const,
      label: t.get('kb.share.space_label'),
      description: t.get('kb.share.space_description')
    }
  ]);

  const selectedSpace = $derived(kbApi.spaces.find((space) => space.id === selectedSpaceId) ?? null);
  const showsOnHelpSite = $derived(
    selectedVisibility === 'team' && Boolean(selectedSpace) && selectedSpace?.visibility !== 'team'
  );
  const canSave = $derived(selectedVisibility === 'private' || Boolean(selectedSpace));

  const availableMembers = $derived(
    orgApi.teamMembers.filter(
      (member) =>
        member.profileId &&
        member.profileId !== ownerId &&
        member.profileId !== $profile.id &&
        !grants.some((grant) => grant.profileId === member.profileId)
    )
  );

  const publicUrl = $derived(savedSlug ? buildPublicKbPageUrl($currentOrg, savedSlug) : '');

  async function loadShares() {
    const rows = await kbApi.getKbPageShares(kbPageId);
    grants = rows.map((row) => ({
      profileId: row.profileId,
      permission: row.permission,
      profileFullname: row.profileFullname,
      profileEmail: row.profileEmail
    }));
  }

  function addGrant() {
    if (!selectedMemberId) {
      return;
    }

    const member = orgApi.teamMembers.find((item) => item.profileId === selectedMemberId);

    grants = [
      ...grants,
      {
        profileId: selectedMemberId,
        permission: selectedPermission,
        profileFullname: member?.fullname,
        profileEmail: member?.email
      }
    ];
    selectedMemberId = '';
    selectedPermission = 'read';
  }

  function removeGrant(profileId: string) {
    grants = grants.filter((grant) => grant.profileId !== profileId);
  }

  async function handleSave() {
    isSaving = true;
    const slug = showsOnHelpSite ? slugValue.trim() || slugifyTitle(kbPageTitle) : undefined;
    const targetSpaceId = selectedVisibility === 'team' ? selectedSpaceId : undefined;
    const updated = await kbApi.updateKbPageVisibility(kbPageId, selectedVisibility, targetSpaceId, slug);

    if (!updated) {
      isSaving = false;
      snackbar.error('kb.share.save_error');
      return;
    }

    if (selectedVisibility === 'private') {
      const savedShares = await kbApi.replaceKbPageShares(
        kbPageId,
        grants.map((grant) => ({
          profileId: grant.profileId,
          permission: grant.permission
        }))
      );

      if (!savedShares) {
        isSaving = false;
        snackbar.error('kb.share.save_error');
        return;
      }
    }

    isSaving = false;
    savedSlug = updated.slug ?? null;
    snackbar.success('kb.share.save_success');
    onVisibilityChange?.(selectedVisibility, savedSlug);
    open = false;
  }

  async function handleCopyLink() {
    if (!publicUrl) {
      return;
    }

    await navigator.clipboard.writeText(publicUrl);
    snackbar.success('kb.share.copy_success');
  }

  $effect(() => {
    if (!open) {
      return;
    }

    selectedVisibility = visibility;
    selectedSpaceId = spaceId ?? kbApi.spaces[0]?.id ?? '';
    savedSlug = kbPageSlug;
    slugValue = kbPageSlug ?? slugifyTitle(kbPageTitle);
    void orgApi.getOrgTeam();
    void loadShares();
  });
</script>

<Dialog.Root bind:open {onOpenChange}>
  <Dialog.Content class="max-w-lg">
    <Dialog.Header>
      <Dialog.Title>{$t('kb.share.title')}</Dialog.Title>
      <Dialog.Description>{$t('kb.share.description')}</Dialog.Description>
    </Dialog.Header>

    <RadioGroup.Root bind:value={selectedVisibility} class="gap-4 py-2">
      {#each visibilityOptions as option (option.value)}
        <div class="flex items-start gap-3 rounded-lg border p-3">
          <RadioGroup.Item value={option.value} id={`kb-page-share-${option.value}`} class="mt-1" />
          <div class="space-y-1">
            <Label for={`kb-page-share-${option.value}`} class="font-medium">{option.label}</Label>
            <p class="ui:text-muted-foreground text-sm">{option.description}</p>
          </div>
        </div>
      {/each}
    </RadioGroup.Root>

    {#if selectedVisibility === 'private'}
      <Field.Separator class="ui:my-0" />
      <Field.Set class="ui:gap-3">
        <Field.Legend variant="label" class="ui:mb-0">{$t('kb.share.people_heading')}</Field.Legend>

        {#if grants.length > 0}
          <ul class="space-y-2">
            {#each grants as grant (grant.profileId)}
              <li class="flex items-center gap-2 rounded-lg border px-3 py-2">
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-medium">{grant.profileFullname || grant.profileEmail}</p>
                </div>
                <Select.Root
                  type="single"
                  value={grant.permission}
                  onValueChange={(value) => {
                    if (!value) return;
                    grants = grants.map((item) =>
                      item.profileId === grant.profileId ? { ...item, permission: value as 'read' | 'write' } : item
                    );
                  }}
                >
                  <Select.Trigger class="h-8 w-28">
                    {grant.permission === 'write' ? $t('kb.share.permission_write') : $t('kb.share.permission_read')}
                  </Select.Trigger>
                  <Select.Content>
                    <Select.Item value="read">{$t('kb.share.permission_read')}</Select.Item>
                    <Select.Item value="write">{$t('kb.share.permission_write')}</Select.Item>
                  </Select.Content>
                </Select.Root>
                <IconButton
                  size="icon-sm"
                  aria-label={$t('common.remove')}
                  tooltip={$t('common.remove')}
                  onclick={() => removeGrant(grant.profileId)}
                >
                  <Trash2Icon size={14} />
                </IconButton>
              </li>
            {/each}
          </ul>
        {/if}

        <div class="flex flex-wrap items-end gap-2">
          <div class="min-w-[180px] flex-1">
            <Select.Root type="single" bind:value={selectedMemberId}>
              <Select.Trigger class="h-9 w-full">
                {availableMembers.find((member) => member.profileId === selectedMemberId)?.fullname ??
                  $t('kb.comments.mention_team_member')}
              </Select.Trigger>
              <Select.Content>
                {#each availableMembers as member (member.profileId)}
                  {#if member.profileId}
                    <Select.Item value={member.profileId}>{member.fullname || member.email}</Select.Item>
                  {/if}
                {/each}
              </Select.Content>
            </Select.Root>
          </div>

          <Select.Root type="single" bind:value={selectedPermission}>
            <Select.Trigger class="h-9 w-28">
              {selectedPermission === 'write' ? $t('kb.share.permission_write') : $t('kb.share.permission_read')}
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="read">{$t('kb.share.permission_read')}</Select.Item>
              <Select.Item value="write">{$t('kb.share.permission_write')}</Select.Item>
            </Select.Content>
          </Select.Root>

          <IconButton
            aria-label={$t('kb.share.add_people')}
            tooltip={$t('kb.share.add_people')}
            disabled={!selectedMemberId}
            onclick={addGrant}
          >
            <PlusIcon size={14} />
          </IconButton>
        </div>
      </Field.Set>
    {/if}

    {#if selectedVisibility === 'team'}
      <div class="space-y-1">
        <Label>{$t('kb.share.space_picker')}</Label>
        <Select.Root type="single" bind:value={selectedSpaceId}>
          <Select.Trigger class="h-9 w-full">
            {#if selectedSpace}
              <span>{selectedSpace.icon ?? '📁'} {selectedSpace.name}</span>
              <span class="ui:text-muted-foreground ml-auto text-xs">
                {$t(kbSpaceReaderLabelKey(selectedSpace.visibility))}
              </span>
            {:else}
              {$t('kb.share.space_picker_empty')}
            {/if}
          </Select.Trigger>
          <Select.Content>
            {#each kbApi.spaces as space (space.id)}
              <Select.Item value={space.id}>{space.icon ?? '📁'} {space.name}</Select.Item>
            {/each}
          </Select.Content>
        </Select.Root>
        <p class="ui:text-muted-foreground text-xs">{$t('kb.share.space_hint')}</p>
      </div>
    {/if}

    {#if showsOnHelpSite}
      <div class="space-y-2 pb-2">
        <Label for="kb-page-public-slug">{$t('kb.share.public_slug_label')}</Label>
        <Input id="kb-page-public-slug" bind:value={slugValue} placeholder={slugifyTitle(kbPageTitle)} />
        <p class="ui:text-muted-foreground text-xs">{$t('kb.share.public_slug_hint')}</p>
      </div>
    {/if}

    {#if publicUrl && showsOnHelpSite}
      <div class="ui:bg-muted/30 flex items-center gap-2 rounded-lg border px-3 py-2">
        <p class="min-w-0 flex-1 truncate text-xs">{publicUrl}</p>
        <Button size="icon-sm" variant="secondary" onclick={handleCopyLink}>
          <CopyIcon size={14} />
        </Button>
      </div>
    {/if}

    <Dialog.Footer>
      <Button variant="outline" size="sm" onclick={() => (open = false)}>{$t('kb.share.cancel')}</Button>
      <Button size="sm" loading={isSaving} disabled={!canSave} onclick={handleSave}>{$t('kb.share.save')}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
