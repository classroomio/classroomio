<script lang="ts">
  import { cn } from '../../../tools';
  import { Checkbox } from '../../../base/checkbox';
  import { Input } from '../../../base/input';
  import { Label } from '../../../base/label';
  import { Textarea } from '../../../base/textarea';
  import LandingButton from '../../org-landing-page/landing-button.svelte';
  import { getSiteRenderContext } from '../context';
  import BlockEmpty from '../primitives/block-empty.svelte';
  import BlockHeader from '../primitives/block-header.svelte';
  import type { SiteBlockProps } from '../types';

  let { id, props }: SiteBlockProps<'form'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const fields = $derived(props.fields ?? []);
  const binding = $derived(ctx.form);
  const status = $derived(binding?.status?.(id) ?? 'idle');
  const submitting = $derived(status === 'submitting');

  /**
   * Brings the confirmation into view when the form collapsing around it leaves it above the viewport or under a
   * sticky header.
   */
  function revealConfirmation(node: HTMLElement) {
    const rect = node.getBoundingClientRect();

    if (rect.top >= 96 && rect.bottom <= window.innerHeight) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    node.scrollIntoView({ block: 'center', behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  }

  function handleSubmit(event: SubmitEvent) {
    if (!binding) {
      event.preventDefault();

      return;
    }

    binding.onSubmit?.(id, event);
  }
</script>

<div class={cn(t.card, 'ui:mx-auto ui:flex ui:w-full ui:max-w-xl ui:flex-col ui:gap-6')}>
  <BlockHeader title={props.title} subtitle={props.text} sizeClass="ui:text-2xl" />

  {#if status === 'success'}
    <p role="status" class="ui:m-0 ui:text-base ui:text-[var(--landing-fg)]" use:revealConfirmation>
      {props.successMessage?.trim() || ctx.label('formSuccess')}
    </p>
  {:else if fields.length === 0}
    <BlockEmpty message={ctx.label('formEmpty')} />
  {:else}
    <form
      method="POST"
      action={binding?.action(id)}
      onsubmit={handleSubmit}
      class="ui:relative ui:flex ui:flex-col ui:gap-4"
    >
      <input
        type="text"
        name={binding?.honeypotName ?? '_hp'}
        tabindex="-1"
        autocomplete="off"
        aria-hidden="true"
        class="ui:absolute ui:-left-[9999px] ui:size-px ui:opacity-0"
      />
      {#each fields as field (field.id)}
        {@const fieldId = 'form-' + id + '-' + field.id}
        <div class={cn('ui:flex ui:gap-2', field.type === 'checkbox' ? 'ui:items-start' : 'ui:flex-col')}>
          {#if field.type === 'checkbox'}
            <Checkbox id={fieldId} name={field.id} required={field.required} />
            <Label for={fieldId} class="ui:text-sm ui:font-normal ui:text-[var(--landing-fg)]">{field.label}</Label>
          {:else}
            <Label for={fieldId} class="ui:text-sm ui:font-medium ui:text-[var(--landing-fg)]">
              {field.label}{#if field.required}<span class="ui:text-[var(--landing-fg-faint)]"> *</span>{/if}
            </Label>
            {#if field.type === 'textarea'}
              <Textarea id={fieldId} name={field.id} required={field.required} class="ui:bg-[var(--landing-card)]" />
            {:else if field.type === 'select'}
              <select id={fieldId} name={field.id} required={field.required} class={t.input}>
                <option value="">{ctx.label('formSelectPlaceholder')}</option>
                {#each field.options ?? [] as option (option)}<option value={option}>{option}</option>{/each}
              </select>
            {:else}
              <Input
                id={fieldId}
                type={field.type}
                name={field.id}
                required={field.required}
                class="ui:bg-[var(--landing-card)]"
              />
            {/if}
          {/if}
        </div>
      {/each}
      {#if props.consentText}<p class={cn(t.body, 'ui:m-0 ui:text-xs')}>{props.consentText}</p>{/if}
      {#if status === 'error'}
        <p role="alert" class="ui:m-0 ui:text-sm ui:text-[var(--landing-fg)]">{ctx.label('formError')}</p>
      {/if}
      <div>
        <LandingButton type="submit" size="lg" disabled={submitting}>
          {submitting ? ctx.label('formSending') : props.submitLabel?.trim() || ctx.label('formSubmit')}
        </LandingButton>
      </div>
    </form>
  {/if}
</div>
