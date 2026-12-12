<script lang="ts">
  import { getSiteEditorContext } from '../../../editor/editor-context';
  import { t } from '$lib/utils/functions/translations';
  import SelectControl from '../controls/select-control.svelte';

  interface Props {
    value: string;
    onchange: (slug: string) => void;
  }

  let { value, onchange }: Props = $props();

  const session = getSiteEditorContext();

  const options = $derived(
    session.courses.filter((course) => course.slug).map((course) => ({ value: course.slug, label: course.title }))
  );
</script>

<SelectControl
  {value}
  {options}
  placeholder={$t('site.inspector.course.choose')}
  ariaLabel={$t('site.inspector.course.choose')}
  {onchange}
/>
