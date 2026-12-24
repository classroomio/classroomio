<script lang="ts">
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    qrImage: string;
    title: string;
    orgName: string;
    showBrand?: boolean;
    node?: HTMLElement | null;
  }

  let { qrImage, title, orgName, showBrand = false, node = $bindable(null) }: Props = $props();
</script>

<div bind:this={node} class="flex h-160 w-160 flex-col items-center justify-center rounded-xl bg-blue-900 p-10 pb-20">
  <div class="rounded-3xl bg-white p-6 pb-3 text-center">
    <div class="my-4 rounded-xl bg-gray-100 p-2 text-xl">{$t('course.navItem.people.invite_modal.scan_qr')}</div>
    <img src={qrImage} alt="" class="mx-auto size-72" />
    <div class="max-w-80 pt-1 pb-4">
      <p class="ui:text-primary mt-2 text-2xl break-words">{title}</p>
      <p class="mt-1 text-lg font-semibold text-black">{orgName}</p>
    </div>
  </div>
  {#if showBrand}
    <div class="relative top-16 flex items-center gap-x-2 rounded-md bg-white px-4 py-2">
      <img src="/logo.svg" alt="" class="w-6" />
      <span class="text-base">{$t('course.navItem.people.invite_modal.classroomio_brand')}</span>
    </div>
  {/if}
</div>
