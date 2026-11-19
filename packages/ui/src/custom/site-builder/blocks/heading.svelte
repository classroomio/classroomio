<script lang="ts">
  import BlockHeader from '../primitives/block-header.svelte';
  import type { SiteBlockProps } from '../types';

  let { props }: SiteBlockProps<'heading'> = $props();

  const sizeClasses = {
    md: 'ui:text-xl ui:@[768px]:text-2xl',
    lg: 'ui:text-3xl ui:@[768px]:text-4xl',
    xl: 'ui:text-4xl ui:@[768px]:text-5xl',
    '2xl': 'ui:text-5xl ui:@[768px]:text-6xl'
  };
</script>

<BlockHeader
  eyebrow={props.eyebrow}
  title={props.title}
  subtitle={props.subtitle}
  align={props.align}
  level={props.level}
  sizeClass={sizeClasses[props.size ?? 'lg']}
/>
