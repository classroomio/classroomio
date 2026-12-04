<script lang="ts">
  import { page } from '$app/state';
  import { getPageStylesheets } from '$lib/utils/page-stylesheets';

  if (getPageStylesheets(page.route.id).length === 0) {
    throw new Error(
      `Route ${page.route.id} uses PrototypeHead but has no stylesheets. Add it to STYLESHEETS_BY_ROUTE in src/lib/utils/page-stylesheets.ts.`
    );
  }
</script>

<svelte:head>
  <style>
    .nav-header .block {
      padding: 0;
      border-top: 0;
    }

    .nav-header {
      line-height: 1.5;
    }

    .nav-header button,
    .nav-header a {
      all: revert-layer;
    }

    footer {
      line-height: 1.5;
    }

    footer button,
    footer a {
      all: revert-layer;
    }

    main#top {
      --muted: #6b6e76;
      --card: #f4f4f3;
    }
  </style>
</svelte:head>
