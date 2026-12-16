<script lang="ts">
  import FooterNav from './footer-nav.svelte';
  import { getPublicCourseFooterNavContext } from './footer-nav-context';

  const footerNav = getPublicCourseFooterNavContext();
</script>

{#if footerNav && (footerNav.prev || footerNav.next)}
  <div class="ui:mx-auto ui:w-full ui:max-w-3xl ui:px-4 ui:pb-10 ui:sm:px-6">
    <FooterNav
      prev={footerNav.prev}
      next={footerNav.next}
      hrefFor={footerNav.hrefFor}
      onNavigate={footerNav.onNavigate}
      prevLabel={footerNav.prevLabel}
      nextLabel={footerNav.nextLabel}
    />
  </div>
{/if}
