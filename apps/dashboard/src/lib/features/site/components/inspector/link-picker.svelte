<script lang="ts">
  import * as Field from '@cio/ui/base/field';
  import { Button } from '@cio/ui/base/button';
  import { Input } from '@cio/ui/base/input';
  import XIcon from '@lucide/svelte/icons/x';
  import { SITE_LINK_KINDS, ZSiteLink, type TSiteLink, type TSiteLinkKind } from '@cio/utils/validation/site';

  import { t } from '$lib/utils/functions/translations';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import SelectControl from './controls/select-control.svelte';

  interface Props {
    value?: TSiteLink;
    onchange: (link: TSiteLink | undefined) => void;
    allowedKinds?: TSiteLinkKind[];
    label?: string;
    clearable?: boolean;
  }

  const DEFAULT_KINDS = SITE_LINK_KINDS.filter((kind) => kind !== 'post');
  const TEXT_KINDS: TSiteLinkKind[] = ['url', 'anchor', 'email', 'tel', 'post'];
  const PLACEHOLDERS: Partial<Record<TSiteLinkKind, string>> = {
    url: 'https://',
    anchor: 'section-id',
    email: 'name@example.com',
    tel: '+234 800 000 0000',
    post: 'post-slug'
  };

  const session = getSiteEditorContext();

  let { value, onchange, allowedKinds = DEFAULT_KINDS, label = '', clearable = true }: Props = $props();

  let pendingKind = $state<TSiteLinkKind | null>(null);
  let draft = $state<string | null>(null);
  let hasError = $state(false);

  const uid = $props.id();
  const kind = $derived<TSiteLinkKind | ''>(pendingKind ?? value?.kind ?? '');
  const kinds = $derived(value && !allowedKinds.includes(value.kind) ? [...allowedKinds, value.kind] : allowedKinds);
  const kindOptions = $derived(
    kinds.map((candidate) => ({ value: candidate, label: $t(`site.inspector.link.kind.${candidate}`) }))
  );
  const pageOptions = $derived(
    session.pages
      .filter((page) => page.kind === 'HOME' || page.kind === 'CUSTOM')
      .map((page) => ({ value: page.kind === 'HOME' ? '' : page.slug, label: page.title }))
  );
  const courseOptions = $derived(
    session.courses.filter((course) => course.slug).map((course) => ({ value: course.slug, label: course.title }))
  );
  const textValue = $derived(draft ?? (value && value.kind === kind ? value.value : ''));
  const isTextKind = $derived(kind !== '' && TEXT_KINDS.includes(kind));

  function commit(candidate: { kind: TSiteLinkKind; value: string }) {
    const parsed = ZSiteLink.safeParse(candidate);

    hasError = !parsed.success;

    if (!parsed.success) return;

    pendingKind = null;
    onchange(parsed.data);
  }

  function handleKindChange(next: string) {
    const nextKind = next as TSiteLinkKind;

    draft = null;
    hasError = false;

    if (nextKind === 'page') return commit({ kind: 'page', value: '' });

    if (nextKind === 'course') {
      const firstSlug = courseOptions[0]?.value;

      if (firstSlug) return commit({ kind: 'course', value: firstSlug });
    }

    pendingKind = nextKind;
  }

  function handleTextInput(event: Event & { currentTarget: HTMLInputElement }) {
    if (kind === '') return;

    draft = event.currentTarget.value;
    commit({ kind, value: draft });
  }

  function handleBlur() {
    if (!hasError) draft = null;
  }

  function handleClear() {
    pendingKind = null;
    draft = null;
    hasError = false;
    onchange(undefined);
  }
</script>

<Field.Field>
  {#if label}
    <div class="flex items-center justify-between">
      <Field.Label for={`link-value-${uid}`}>{label}</Field.Label>
      {#if clearable && value}
        <Button
          variant="secondary"
          size="icon-xs"
          aria-label={$t('site.inspector.link.clear')}
          title={$t('site.inspector.link.clear')}
          onclick={handleClear}
        >
          <XIcon />
        </Button>
      {/if}
    </div>
  {/if}

  <SelectControl
    value={kind}
    options={kindOptions}
    placeholder={$t('site.inspector.link.choose_kind')}
    ariaLabel={$t('site.inspector.link.kind_label')}
    onchange={handleKindChange}
  />

  {#if kind === 'page'}
    <SelectControl
      value={value?.kind === 'page' ? value.value : ''}
      options={pageOptions}
      placeholder={$t('site.inspector.link.choose_page')}
      ariaLabel={$t('site.inspector.link.page_label')}
      onchange={(slug) => commit({ kind: 'page', value: slug })}
    />
  {:else if kind === 'course'}
    <SelectControl
      value={value?.kind === 'course' ? value.value : ''}
      options={courseOptions}
      placeholder={$t('site.inspector.link.choose_course')}
      ariaLabel={$t('site.inspector.link.course_label')}
      onchange={(slug) => commit({ kind: 'course', value: slug })}
    />
  {:else if isTextKind}
    <Input
      id={`link-value-${uid}`}
      value={textValue}
      placeholder={PLACEHOLDERS[kind as TSiteLinkKind]}
      aria-invalid={hasError ? 'true' : undefined}
      oninput={handleTextInput}
      onblur={handleBlur}
    />
    {#if hasError}
      <Field.Error>{$t(`site.inspector.link.error.${kind}`)}</Field.Error>
    {/if}
  {/if}
</Field.Field>
