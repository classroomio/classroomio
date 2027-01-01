<script lang="ts">
  import { t } from '$lib/utils/functions/translations';

  let { quote }: { quote: string } = $props();
</script>

<figure class="ui:border-border rounded-lg border p-3 text-sm">
  <figcaption class="mb-1 font-medium">{$t('lesson_video.dig_deeper.quote_label')}</figcaption>
  <blockquote class="ui:text-muted-foreground">“{quote}”</blockquote>
</figure>
