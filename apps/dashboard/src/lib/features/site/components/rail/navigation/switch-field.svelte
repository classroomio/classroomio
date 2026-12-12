<script lang="ts">
  import * as Field from '@cio/ui/base/field';
  import { Switch } from '@cio/ui/base/switch';

  interface Props {
    label: string;
    checked: boolean;
    description?: string;
    onchange: (checked: boolean) => void;
  }

  let { label, checked, description, onchange }: Props = $props();

  const uid = $props.id();
</script>

<Field.Field orientation="horizontal">
  <Switch id={`switch-${uid}`} {checked} onCheckedChange={onchange} />
  <Field.Content>
    <Field.Label for={`switch-${uid}`}>{label}</Field.Label>
    {#if description}
      <Field.Description>{description}</Field.Description>
    {/if}
  </Field.Content>
</Field.Field>
