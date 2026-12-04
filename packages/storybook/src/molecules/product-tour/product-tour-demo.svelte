<script lang="ts">
  import {
    ProductTour,
    type ProductTourFinishReason,
    type ProductTourLabels,
    type ProductTourStep
  } from '@cio/ui/custom/product-tour';

  interface Props {
    steps: ProductTourStep[];
    completedStepIds?: string[];
    open: boolean;
    labels: ProductTourLabels;
    onStepComplete?: (stepId: string) => void;
    onFinish?: (reason: ProductTourFinishReason) => void;
  }

  let { steps, completedStepIds = [], open, labels, onStepComplete, onFinish }: Props = $props();

  let isOpen = $derived(open);

  function handleFinish(reason: ProductTourFinishReason) {
    isOpen = false;
    onFinish?.(reason);
  }
</script>

<div class="flex min-h-[520px] flex-col gap-6 p-6">
  <div class="flex items-center justify-between">
    <h1 class="text-lg font-semibold">Courses</h1>
    <button data-testid="story-tour-academy" class="rounded-md border px-3 py-1.5 text-sm">Open academy</button>
  </div>
  <div data-testid="story-tour-list" class="grid grid-cols-2 gap-4 rounded-lg border p-4">
    <button data-testid="story-tour-card" class="rounded-md border p-6 text-start text-sm">First course</button>
    <div class="rounded-md border p-6 text-sm">Second course</div>
  </div>
</div>

<ProductTour {steps} {completedStepIds} open={isOpen} {labels} {onStepComplete} onFinish={handleFinish} />
