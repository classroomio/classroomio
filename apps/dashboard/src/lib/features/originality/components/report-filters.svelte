<script lang="ts">
  import { Switch } from '@cio/ui/base/switch';
  import * as Field from '@cio/ui/base/field';
  import * as Select from '@cio/ui/base/select';
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import { MIN_WORD_FILTER_OPTIONS, type OriginalityFilters } from '../utils/report-utils';

  interface Props {
    filters: OriginalityFilters;
    isFiltered: boolean;
    onChange: (filters: OriginalityFilters) => void;
    onReset: () => void;
  }

  let { filters, isFiltered, onChange, onReset }: Props = $props();

  function minWordsLabel(value: number): string {
    return value === 0
      ? $t('originality.report.filters.min_words_off')
      : $t('originality.report.filters.min_words_option', { count: value });
  }
</script>

<Field.Group class="gap-4">
  <Field.Field orientation="horizontal">
    <Switch
      id="originality-filter-quotes"
      checked={filters.includeQuotes}
      onCheckedChange={(checked) => onChange({ ...filters, includeQuotes: checked })}
    />
    <Field.Label for="originality-filter-quotes" class="font-normal">
      {$t('originality.report.filters.include_quotes')}
    </Field.Label>
  </Field.Field>

  <Field.Field orientation="horizontal">
    <Switch
      id="originality-filter-bibliography"
      checked={filters.includeBibliography}
      onCheckedChange={(checked) => onChange({ ...filters, includeBibliography: checked })}
    />
    <Field.Label for="originality-filter-bibliography" class="font-normal">
      {$t('originality.report.filters.include_bibliography')}
    </Field.Label>
  </Field.Field>

  <Field.Field>
    <Field.Label>{$t('originality.report.filters.min_words')}</Field.Label>
    <Select.Root
      type="single"
      value={String(filters.minWords)}
      onValueChange={(value) => onChange({ ...filters, minWords: Number(value) })}
    >
      <Select.Trigger class="w-full">{minWordsLabel(filters.minWords)}</Select.Trigger>
      <Select.Content>
        {#each MIN_WORD_FILTER_OPTIONS as option (option)}
          <Select.Item value={String(option)}>{minWordsLabel(option)}</Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>
  </Field.Field>

  {#if filters.excludedSourceKeys.length > 0}
    <p class="ui:text-muted-foreground text-xs">
      {$t('originality.report.filters.excluded_sources', { count: filters.excludedSourceKeys.length })}
    </p>
  {/if}

  {#if isFiltered}
    <Button variant="outline" size="sm" class="self-start" onclick={onReset}>
      {$t('originality.report.filters.reset')}
    </Button>
  {/if}
</Field.Group>
