<script lang="ts">
  interface Props {
    position: 'before' | 'after';
    inset: number;
  }

  let { position, inset }: Props = $props();
</script>

<span
  aria-hidden="true"
  class="ui:bg-primary pointer-events-none absolute right-1 z-20 h-0.5 rounded-full"
  class:-top-px={position === 'before'}
  class:-bottom-px={position === 'after'}
  style={`left: ${inset}px`}
>
  <span class="ui:border-primary ui:bg-background absolute -top-[3px] -left-1.5 size-2 rounded-full border-2"></span>
</span>
