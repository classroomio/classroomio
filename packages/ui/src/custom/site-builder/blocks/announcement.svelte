<script lang="ts">
  import AnnouncementBar from '../chrome/announcement-bar.svelte';
  import type { SiteBlockProps } from '../types';

  let { props }: SiteBlockProps<'announcement'> = $props();

  const announcement = $derived({
    enabled: true,
    dismissible: false,
    badge: props.badge,
    text: props.text,
    linkLabel: props.linkLabel,
    link: props.link,
    tone: props.tone ?? 'dark'
  });
</script>

<AnnouncementBar {announcement} />
