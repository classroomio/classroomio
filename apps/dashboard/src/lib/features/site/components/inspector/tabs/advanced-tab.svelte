<script lang="ts">
  import * as Field from '@cio/ui/base/field';
  import { Switch } from '@cio/ui/base/switch';
  import { InputField } from '@cio/ui/custom/input-field';
  import {
    SITE_BREAKPOINTS,
    ZSiteAnchor,
    type TSiteBlock,
    type TSiteColumn,
    type TSiteSection
  } from '@cio/utils/validation/site';

  import { t } from '$lib/utils/functions/translations';
  import { getSiteEditorContext } from '../../../editor/editor-context';
  import BlockFields from './block-fields.svelte';

  interface Props {
    node: TSiteBlock | TSiteSection | TSiteColumn;
  }

  let { node }: Props = $props();

  const session = getSiteEditorContext();

  let anchorDraft = $state(node.anchor ?? '');

  const store = $derived(session.store!);
  const block = $derived(node.kind === 'block' ? node : null);
  const isAnchorInvalid = $derived(anchorDraft !== '' && !ZSiteAnchor.safeParse(anchorDraft).success);

  function handleAnchorInput(next: string) {
    anchorDraft = next;

    if (next !== '' && !ZSiteAnchor.safeParse(next).success) return;

    store.setAnchor(node.id, next === '' ? undefined : next);
  }
</script>

<div class="flex flex-col gap-4">
  {#if block}
    <BlockFields {block} group="advanced" />
  {/if}

  <InputField
    name={`site-anchor-${node.id}`}
    label={$t('site.inspector.advanced.anchor')}
    placeholder={$t('site.inspector.advanced.anchor_placeholder')}
    value={anchorDraft}
    maxLength={64}
    helperMessage={$t('site.inspector.advanced.anchor_help')}
    errorMessage={isAnchorInvalid ? $t('site.inspector.advanced.anchor_invalid') : ''}
    onInput={(event) => handleAnchorInput((event.currentTarget as HTMLInputElement).value.trim())}
  />

  <Field.Set>
    <Field.Legend variant="label">{$t('site.inspector.advanced.visibility')}</Field.Legend>
    <Field.Group class="gap-3">
      {#each SITE_BREAKPOINTS as breakpoint (breakpoint)}
        <Field.Field orientation="horizontal">
          <Field.Label for={`site-hide-${node.id}-${breakpoint}`}>
            {$t(`site.inspector.advanced.hide_on.${breakpoint}`)}
          </Field.Label>
          <Switch
            id={`site-hide-${node.id}-${breakpoint}`}
            checked={node.hidden?.[breakpoint] === true}
            onCheckedChange={(checked) => store.setHidden(node.id, checked, breakpoint)}
          />
        </Field.Field>
      {/each}
    </Field.Group>
  </Field.Set>
</div>
