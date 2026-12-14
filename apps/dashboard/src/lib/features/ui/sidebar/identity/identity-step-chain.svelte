<script lang="ts">
  interface Props {
    steps: number;
    x: number;
    y: number;
    delay?: number;
  }

  let { steps, x, y, delay = 0 }: Props = $props();
</script>

<span
  class="identity-particle step-chain flex w-max items-center"
  style:--tx={`${x}px`}
  style:--ty={`${y}px`}
  style:--delay={`${delay}s`}
>
  <span class="step-badge first ui:bg-primary ui:text-primary-foreground">1</span>
  {#if steps > 1}
    <span class="step-line ui:bg-primary"></span>
    <span class="step-badge last ui:bg-primary ui:text-primary-foreground">{steps}</span>
  {/if}
</span>

<style>
  .step-badge {
    display: flex;
    min-width: 22px;
    height: 22px;
    padding: 0 4px;
    align-items: center;
    justify-content: center;
    border: 2px solid #fff;
    border-radius: 7px;
    font-size: 11px;
    font-weight: 600;
    box-shadow: 0 3px 8px -2px rgba(0, 0, 0, 0.2);
    opacity: 0;
    transform: scale(0.3);
  }

  .step-line {
    width: 18px;
    height: 2px;
    transform: scaleX(0);
    transform-origin: left center;
  }

  :global([data-hovered='true']) .first {
    animation: step-pop 0.4s cubic-bezier(0.3, 1.7, 0.5, 1) 0.3s both;
  }

  :global([data-hovered='true']) .step-line {
    animation: step-grow 0.3s ease-out 0.55s both;
  }

  :global([data-hovered='true']) .last {
    animation: step-pop 0.4s cubic-bezier(0.3, 1.7, 0.5, 1) 0.8s both;
  }

  @keyframes step-pop {
    from {
      opacity: 0;
      transform: scale(0.3);
    }

    to {
      opacity: 1;
      transform: scale(1);
    }
  }

  @keyframes step-grow {
    to {
      transform: scaleX(1);
    }
  }
</style>
