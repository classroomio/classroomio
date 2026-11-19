<script lang="ts">
  import * as Field from '@cio/ui/base/field';
  import NewspaperIcon from '@lucide/svelte/icons/newspaper';

  import { t } from '$lib/utils/functions/translations';

  interface Props {
    label: string;
  }

  let { label }: Props = $props();
</script>

<Field.Field>
  <Field.Label>{label}</Field.Label>
  <div
    class="ui:bg-muted ui:text-muted-foreground flex items-start gap-3 rounded-md border p-3 text-sm opacity-70"
    aria-disabled="true"
  >
    <NewspaperIcon class="mt-0.5 size-4 shrink-0" />
    <p>{$t('site.inspector.posts.coming_later')}</p>
  </div>
</Field.Field>
