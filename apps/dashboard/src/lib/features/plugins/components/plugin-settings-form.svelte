<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import * as Select from '@cio/ui/base/select';
  import { InputField } from '@cio/ui/custom/input-field';
  import { NumberField } from '@cio/ui/custom/number-field';
  import { CheckboxField } from '@cio/ui/custom/checkbox-field';
  import { pluginsApi } from '../api/plugins.svelte';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import type { TPluginJsonSchema } from '@cio/utils/validation/plugin';

  interface Props {
    installationId: string;
    organizationId: string;
    schema: TPluginJsonSchema;
    settings: Record<string, unknown>;
  }

  let { installationId, organizationId, schema, settings }: Props = $props();

  function createDraft() {
    const next = structuredClone(settings);
    for (const [key, property] of Object.entries(schema.properties ?? {})) {
      if (next[key] === undefined && property.default !== undefined) {
        next[key] = structuredClone(property.default);
      }
    }

    return next;
  }

  let baseline = $state<Record<string, unknown>>(createDraft());
  let draft = $state<Record<string, unknown>>(createDraft());
  let isSaving = $state(false);
  const properties = $derived(Object.entries(schema.properties ?? {}));
  const hasChanges = $derived(JSON.stringify(draft) !== JSON.stringify(baseline));

  function reset() {
    draft = structuredClone(baseline);
  }

  function findEnumValue(options: unknown[], serializedValue: string): unknown {
    return options.find((option) => String(option) === serializedValue);
  }

  async function save() {
    if (!hasChanges || isSaving) return;

    isSaving = true;
    try {
      const updated = await pluginsApi.updateSettings(installationId, draft, organizationId);
      if (!updated) {
        snackbar.error('plugins.failed_update');
        return;
      }

      baseline = structuredClone(draft);
      snackbar.success('snackbar.settings.updated');
    } catch {
      snackbar.error('plugins.failed_update');
    } finally {
      isSaving = false;
    }
  }
</script>

{#if schema.type === 'object' && properties.length > 0}
  <div class="ui:border-border mt-6 space-y-4 border-t pt-5">
    {#each properties as [key, property] (key)}
      {@const label = property.title ?? key}
      {@const helperMessage = property.description ?? ''}
      {#if Array.isArray(property.enum) && property.enum.length > 0}
        {@const selectedValue = draft[key] !== undefined ? String(draft[key]) : undefined}
        <Field.Field>
          <Field.Label>{label}</Field.Label>
          <Select.Root
            type="single"
            value={selectedValue}
            onValueChange={(nextValue) => {
              draft[key] = findEnumValue(property.enum ?? [], nextValue) ?? nextValue;
            }}
          >
            <Select.Trigger class="w-full">
              <span>{selectedValue ?? label}</span>
            </Select.Trigger>
            <Select.Content>
              {#each property.enum as option (String(option))}
                <Select.Item value={String(option)}>{String(option)}</Select.Item>
              {/each}
            </Select.Content>
          </Select.Root>
          {#if helperMessage}
            <Field.Description>{helperMessage}</Field.Description>
          {/if}
        </Field.Field>
      {:else if property.type === 'boolean'}
        <CheckboxField {label} checked={draft[key] === true} onclick={() => (draft[key] = draft[key] !== true)} />
      {:else if property.type === 'number' || property.type === 'integer'}
        <NumberField
          {label}
          {helperMessage}
          integer={property.type === 'integer'}
          min={property.minimum}
          max={property.maximum}
          value={typeof draft[key] === 'number' ? draft[key] : null}
          onValueChange={(value) => (draft[key] = value)}
        />
      {:else if property.type === 'string'}
        <InputField
          {label}
          {helperMessage}
          isRequired={schema.required?.includes(key)}
          maxLength={property.maxLength}
          value={typeof draft[key] === 'string' ? draft[key] : ''}
          onInput={(event) => (draft[key] = event.currentTarget.value)}
        />
      {/if}
    {/each}

    {#if hasChanges}
      <div class="flex justify-end gap-2">
        <Button variant="secondary" size="sm" onclick={reset}>{$t('common.discard')}</Button>
        <Button size="sm" disabled={isSaving} onclick={save}>{$t('common.save_changes')}</Button>
      </div>
    {/if}
  </div>
{/if}
