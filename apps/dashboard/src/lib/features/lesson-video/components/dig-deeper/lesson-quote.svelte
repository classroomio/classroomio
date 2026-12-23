<script lang="ts">
  import { t } from '$lib/utils/functions/translations';

  let { quote }: { quote: string } = $props();
</script>

<figure class="ui:rounded-lg ui:border ui:border-border ui:p-3 ui:text-sm">
  <figcaption class="ui:mb-1 ui:font-medium">{$t('lesson_video.dig_deeper.quote_label')}</figcaption>
  <blockquote class="ui:text-muted-foreground">“{quote}”</blockquote>
</figure>
