<script lang="ts">
  import * as Field from '@cio/ui/base/field';
  import { CheckboxField } from '@cio/ui/custom/checkbox-field';
  import { InputField } from '@cio/ui/custom/input-field';
  import { NumberField } from '@cio/ui/custom/number-field';
  import { COURSE_TYPE_VALUES } from '@cio/utils/constants';
  import { SLUG_REGEX } from '@cio/utils/validation/shared';
  import {
    SITE_COURSE_CARD_FIELDS,
    SITE_COURSE_SORTS,
    SITE_DATA_LIMIT_MAX,
    SITE_DATA_SOURCES
  } from '@cio/utils/validation/site';

  import { t } from '$lib/utils/functions/translations';
  import { getByPath } from '../inspector-utils';
  import SelectControl from '../controls/select-control.svelte';
  import PickedCoursesField from './picked-courses-field.svelte';

  interface Props {
    blockId: string;
    path: string;
    value: unknown;
    write: (path: string, value: unknown) => void;
  }

  const DEFAULT_CARD_FIELDS: string[] = ['image', 'tag', 'description'];

  let { blockId, path, value, write }: Props = $props();

  const uid = $props.id();
  const source = $derived(getByPath(value, 'source') === undefined ? 'all' : String(getByPath(value, 'source')));
  const tag = $derived(String(getByPath(value, 'tag') ?? ''));
  const type = $derived(String(getByPath(value, 'type') ?? ''));
  const sort = $derived(String(getByPath(value, 'sort') ?? 'featured'));
  const limit = $derived(typeof getByPath(value, 'limit') === 'number' ? (getByPath(value, 'limit') as number) : 6);
  const cardFields = $derived.by(() => {
    const stored = getByPath(value, 'fields');

    return Array.isArray(stored) ? (stored as string[]) : DEFAULT_CARD_FIELDS;
  });
  const isTagInvalid = $derived(tag !== '' && !SLUG_REGEX.test(tag));

  const sourceOptions = $derived(
    SITE_DATA_SOURCES.map((option) => ({ value: option, label: $t(`site.inspector.course_query.source.${option}`) }))
  );
  const typeOptions = $derived(
    COURSE_TYPE_VALUES.map((option) => ({ value: option, label: $t(`site.inspector.course_query.type.${option}`) }))
  );
  const sortOptions = $derived(
    SITE_COURSE_SORTS.map((option) => ({ value: option, label: $t(`site.inspector.course_query.sort.${option}`) }))
  );

  function writeQuery(key: string, next: unknown) {
    write(`${path}.${key}`, next);
  }

  function updateTag(next: string) {
    if (next !== '' && !SLUG_REGEX.test(next)) return;

    writeQuery('tag', next === '' ? undefined : next);
  }

  function toggleCardField(cardField: string) {
    const next = SITE_COURSE_CARD_FIELDS.filter((candidate) =>
      candidate === cardField ? !cardFields.includes(candidate) : cardFields.includes(candidate)
    );

    writeQuery('fields', next);
  }
</script>

<Field.Group>
  <Field.Field>
    <Field.Label>{$t('site.inspector.course_query.source_label')}</Field.Label>
    <SelectControl
      value={source}
      options={sourceOptions}
      ariaLabel={$t('site.inspector.course_query.source_label')}
      onchange={(next) => writeQuery('source', next)}
    />
  </Field.Field>

  {#if source === 'tag'}
    <InputField
      name={`course-query-tag-${uid}`}
      label={$t('site.inspector.course_query.tag')}
      placeholder={$t('site.inspector.course_query.tag_placeholder')}
      value={tag}
      errorMessage={isTagInvalid ? $t('site.inspector.course_query.tag_invalid') : ''}
      onInput={(event) => updateTag((event.currentTarget as HTMLInputElement).value.trim())}
    />
  {/if}

  {#if source === 'type'}
    <Field.Field>
      <Field.Label>{$t('site.inspector.course_query.type_label')}</Field.Label>
      <SelectControl
        value={type}
        options={typeOptions}
        placeholder={$t('site.inspector.course_query.type_placeholder')}
        ariaLabel={$t('site.inspector.course_query.type_label')}
        onchange={(next) => writeQuery('type', next)}
      />
    </Field.Field>
  {/if}

  {#if source === 'picked'}
    <PickedCoursesField {blockId} />
  {:else}
    <Field.Field>
      <Field.Label>{$t('site.inspector.course_query.sort_label')}</Field.Label>
      <SelectControl
        value={sort}
        options={sortOptions}
        ariaLabel={$t('site.inspector.course_query.sort_label')}
        onchange={(next) => writeQuery('sort', next)}
      />
    </Field.Field>

    <NumberField
      name={`course-query-limit-${uid}`}
      label={$t('site.inspector.course_query.limit')}
      integer
      min={1}
      max={SITE_DATA_LIMIT_MAX}
      value={limit}
      onValueChange={(next) => writeQuery('limit', next)}
    />
  {/if}

  <Field.Field>
    <Field.Label>{$t('site.inspector.course_query.fields_label')}</Field.Label>
    <div class="grid grid-cols-2 gap-1">
      {#each SITE_COURSE_CARD_FIELDS as cardField (cardField)}
        <CheckboxField
          name={`course-query-field-${uid}-${cardField}`}
          label={$t(`site.inspector.course_query.field.${cardField}`)}
          checked={cardFields.includes(cardField)}
          onclick={() => toggleCardField(cardField)}
        />
      {/each}
    </div>
  </Field.Field>
</Field.Group>
