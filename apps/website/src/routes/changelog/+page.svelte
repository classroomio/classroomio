<script lang="ts">
  import { onMount } from 'svelte';
  import type { ChangelogEntry } from '$lib/utils/types';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import CtaSection from '$lib/components/homepage/cta-section.svelte';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';

  let { data } = $props();

  type TagKey = 'n' | 'i' | 'f';

  const TAG_MAP: Record<string, TagKey> = {
    New: 'n',
    Improved: 'i',
    Fixed: 'f'
  };

  const TAG_LABELS: Record<TagKey, string> = {
    n: 'New',
    i: 'Improved',
    f: 'Fixed'
  };

  function getFilterCats(entry: ChangelogEntry): string {
    const cats = entry.tags.map((tag) => TAG_MAP[tag]).filter(Boolean);
    return cats.length > 0 ? cats.join(' ') : 'n';
  }

  function getTagKeys(entry: ChangelogEntry): TagKey[] {
    const keys = entry.tags.map((tag) => TAG_MAP[tag]).filter(Boolean);
    return keys.length > 0 ? keys : ['n'];
  }

  function getSearchText(entry: ChangelogEntry): string {
    return `${entry.title} ${entry.summary ?? ''}`.toLowerCase();
  }

  function formatVersion(dateStr: string): string {
    const date = new Date(dateStr);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `v${year}.${month}.${day}`;
  }

  function formatDate(dateStr: string): string {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function countChanges(entry: ChangelogEntry): number {
    return Math.max(1, entry.tags.length);
  }

  const tagCounts = $derived(
    (['n', 'i', 'f'] as TagKey[]).reduce(
      (counts, key) => {
        counts[key] = data.entries.filter((entry) => entry.tags.some((tag) => TAG_MAP[tag] === key)).length;
        return counts;
      },
      {} as Record<TagKey, number>
    )
  );

  const latestEntry = $derived(data.entries[0]);

  onMount(() => loadPrototypeScripts(['/home/kit.js', '/home/stories.js', '/home/flow.js', '/home/resources.js']));
</script>

<PrototypeHead
  title="Changelog · ClassroomIO"
  description="What changed in ClassroomIO each week."
  stylesheets={['/home/resources.css']}
/>

<main id="top" class="kit">
  <section class="bh" data-hero>
    <div class="bh-bg" aria-hidden="true">
      <span class="bh-grid"></span>
      <i class="bh-orb o1"></i><i class="bh-orb o2"></i><i class="bh-orb o3"></i>
      <span class="bh-ring r1"></span><span class="bh-ring r2"></span><span class="bh-ring r3"></span>
      <span class="bh-dot d1"></span><span class="bh-dot d2"></span><span class="bh-dot d3"></span><span
        class="bh-dot d4"
      ></span>
    </div>
    <div class="bh-in">
      {#if latestEntry}
        <a class="ch-badge k-fade" style="--d:0" href={latestEntry.url}><b>New</b>{latestEntry.title}</a>
      {/if}
      <h1 class="r-title k-fade" style="--d:1">
        What's new<br />in ClassroomIO.
      </h1>
      <p class="r-sub k-fade" style="--d:2">
        Every update we ship, newest first. Filter by new features, improvements or fixes.
      </p>
    </div>
  </section>

  <section class="bl" aria-label="All updates">
    <div class="bl-head">
      <div class="bl-chips" role="toolbar" aria-label="Filter by type of change" data-blog-chips>
        <button type="button" class="on" data-filter="all">View all <em>{data.entries.length}</em></button>
        {#each Object.entries(TAG_LABELS) as [key, label] (key)}
          {#if tagCounts[key as TagKey] > 0}
            <button type="button" data-filter={key}>{label} <em>{tagCounts[key as TagKey]}</em></button>
          {/if}
        {/each}
      </div>
      <label class="r-search small"
        ><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg
        ><input type="search" placeholder="Search updates" data-blog-search aria-label="Search updates" /></label
      >
    </div>
    <div class="bl-grid" data-blog-grid>
      {#each data.entries as entry, index (entry.id)}
        {@const tagKeys = getTagKeys(entry)}
        <a
          class="b-card"
          href={entry.url}
          data-cat={getFilterCats(entry)}
          data-q={getSearchText(entry)}
          style="--i:{index}"
        >
          <div class="b-img">
            {#if entry.coverUrl}
              <img class="rc-img" src={entry.coverUrl} alt="" loading="lazy" />
            {:else}
              <div class="th th-cert" aria-hidden="true">
                <div class="th-crt-back"></div>
                <div class="th-crt">
                  <small>ClassroomIO</small><strong>{entry.title}</strong>
                  <span class="th-crt-foot"
                    ><i></i><span class="th-seal"
                      ><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" /></svg></span
                    ></span
                  >
                </div>
              </div>
            {/if}
          </div>
          {#if index === 0}
            <span class="r-tag b-cat t-product">Latest</span>
          {/if}
          <h3>{entry.title}</h3>
          {#if entry.summary}
            <p class="b-desc">{entry.summary}</p>
          {/if}
          <div class="b-by rc-by">
            <span class="rc-kinds">
              {#each tagKeys as tagKey (tagKey)}
                <b class="k k-{tagKey}" title={TAG_LABELS[tagKey]}>{tagKey.toUpperCase()}</b>
              {/each}
            </span>
            <span
              ><b>{formatVersion(entry.publishedAt)}</b><small
                >{formatDate(entry.publishedAt)} · {countChanges(entry)} change{countChanges(entry) === 1
                  ? ''
                  : 's'}</small
              ></span
            >
          </div>
        </a>
      {/each}
    </div>
    <p class="bl-empty" data-blog-empty hidden>No updates match. Try another filter or a shorter search.</p>
    {#if data.entries.length > 0}
      <p class="rc-end">
        That's everything we've shipped recently. Older updates are on our <a
          href="https://feedback.classroomio.com/updates">feedback board</a
        >.
      </p>
    {/if}
  </section>

  <section class="nlb" aria-label="Subscribe to our newsletter">
    <span class="nlb-orb o1"></span><span class="nlb-orb o2"></span>
    <div class="nlb-in">
      <h2 class="nlb-title">Stay connected</h2>
      <p class="nlb-sub">Every release, in your inbox.</p>
      <form class="nlb-form" data-newsletter novalidate>
        <input
          type="email"
          name="email"
          placeholder="Email address"
          autocomplete="email"
          required
          aria-label="Email address"
        />
        <button type="submit"
          ><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 3L10 14" /><path d="M21 3l-7 18-4-7-7-4z" /></svg
          >Subscribe</button
        >
      </form>
      <p class="nlb-note" data-nl-note>No spam. Unsubscribe any time.</p>
    </div>
  </section>

  <CtaSection />
</main>
