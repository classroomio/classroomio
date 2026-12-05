<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/stores';
  import type { BlogPost, ChangelogEntry } from '$lib/utils/types';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import StoryCarousel from '$lib/components/homepage/story-carousel.svelte';
  import CtaSection from '$lib/components/homepage/cta-section.svelte';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';

  let { data } = $props();

  let changelogPosts = $state<BlogPost[]>([]);

  const posts = $derived(
    [...data.posts, ...changelogPosts].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
  );

  async function loadChangelogPosts() {
    try {
      const response = await fetch('/api/changelog');

      if (!response.ok) return;

      const { entries } = (await response.json()) as { entries: ChangelogEntry[] };

      changelogPosts = entries.map((entry) => ({
        title: entry.title,
        slug: entry.id,
        description: entry.summary ?? '',
        tags: ['Company Update', ...entry.tags],
        author: 'ClassroomIO',
        imageUrl: entry.coverUrl ?? '/blog/best.jpg',
        role: 'Product Updates',
        avatar: '/blog/best.jpg',
        date: entry.publishedAt,
        categories: [] as BlogPost['categories'],
        published: true,
        source: 'changelog' as const,
        externalUrl: entry.url
      }));
    } catch (error) {
      console.error('loading changelog posts error:', error);
    }
  }

  type CategoryKey =
    | 'elearning'
    | 'lms'
    | 'ai'
    | 'product'
    | 'edtech'
    | 'partner'
    | 'onboarding'
    | 'training'
    | 'education'
    | 'adoption'
    | 'creator'
    | 'bootcamps'
    | 'developers';

  const TAG_TO_CATEGORY: Record<string, CategoryKey> = {
    'Customer Education': 'education',
    Guides: 'education',
    API: 'developers',
    Developers: 'developers',
    'Self-host': 'developers',
    Customers: 'training',
    Testimonials: 'training',
    Educators: 'elearning',
    University: 'elearning',
    AI: 'ai',
    Analytics: 'product',
    LMS: 'lms',
    'Custom Domains': 'product',
    'Free tools': 'product',
    Internationalisation: 'product',
    'Company Update': 'product',
    'Launch Week': 'product',
    Marketplace: 'elearning',
    'Future of Education': 'elearning',
    Sponsorship: 'product',
    Google: 'product',
    Pricing: 'product'
  };

  const CATEGORY_LABELS: Record<CategoryKey, string> = {
    elearning: 'E-learning',
    lms: 'LMS',
    ai: 'Artificial Intelligence',
    product: 'Product Updates',
    edtech: 'EdTech',
    partner: 'Partner Training',
    onboarding: 'Customer Onboarding',
    training: 'Customer Training',
    education: 'Customer Education',
    adoption: 'Product Adoption',
    creator: 'Creator Economy',
    bootcamps: 'Online Bootcamps',
    developers: 'Developers'
  };

  const VISIBLE_CHIP_COUNT = 5;
  const urlFilter = $derived($page.url.searchParams.get('filter'));
  let showAllChips = $state(false);

  function getPostCategories(post: BlogPost): CategoryKey[] {
    const categories = new Set<CategoryKey>();
    for (const tag of post.tags) {
      const mapped = TAG_TO_CATEGORY[tag];
      if (mapped) categories.add(mapped);
    }
    if (categories.size === 0) categories.add('product');
    return [...categories];
  }

  function getPrimaryCategory(post: BlogPost): CategoryKey {
    return getPostCategories(post)[0];
  }

  function getSearchText(post: BlogPost): string {
    return `${post.title} ${post.description} ${post.author}`.toLowerCase();
  }

  function formatDate(dateStr: string): string {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function estimateReadTime(description: string): number {
    const wordCount = description.split(/\s+/).length;
    return Math.max(2, Math.ceil(wordCount / 80));
  }

  const activeCategories = $derived(
    Object.keys(CATEGORY_LABELS).filter((key) =>
      posts.some((post) => getPostCategories(post).includes(key as CategoryKey))
    ) as CategoryKey[]
  );

  const visibleCategories = $derived(showAllChips ? activeCategories : activeCategories.slice(0, VISIBLE_CHIP_COUNT));

  const hasMoreChips = $derived(activeCategories.length > VISIBLE_CHIP_COUNT);

  $effect(() => {
    if (
      urlFilter &&
      activeCategories.includes(urlFilter as CategoryKey) &&
      !activeCategories.slice(0, VISIBLE_CHIP_COUNT).includes(urlFilter as CategoryKey)
    ) {
      showAllChips = true;
    }
  });

  onMount(() => {
    void loadChangelogPosts();

    return loadPrototypeScripts(['/home/kit.js', '/home/stories.js', '/home/flow.js', '/home/resources.js']);
  });
</script>

<PrototypeHead />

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
      <span class="r-eyebrow k-fade" style="--d:0">Our blog</span>
      <h1 class="r-title k-fade" style="--d:1">
        Everything worth knowing<br />about customer education.
      </h1>
      <p class="r-sub k-fade" style="--d:2">
        From onboarding strategies to product training, explore insights that help your team educate customers and drive
        product adoption.
      </p>
    </div>
  </section>

  <section class="bl" aria-label="All articles">
    <div class="bl-head">
      <div class="bl-chips-wrap">
        <div class="bl-chips" role="toolbar" aria-label="Filter by topic" data-blog-chips>
          <button type="button" class="on" data-filter="all">View all</button>
          {#each visibleCategories as key (key)}
            <button type="button" data-filter={key}>{CATEGORY_LABELS[key]}</button>
          {/each}
        </div>
        {#if hasMoreChips}
          <button type="button" class="bl-chips-toggle" onclick={() => (showAllChips = !showAllChips)}>
            {showAllChips ? 'Less' : 'More'}
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" class:chevron-open={showAllChips}
              ><path
                d="M2 3.5l3 3 3-3"
                stroke="currentColor"
                stroke-width="1.4"
                fill="none"
                stroke-linecap="round"
                stroke-linejoin="round"
              /></svg
            >
          </button>
        {/if}
      </div>
      <label class="r-search small"
        ><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg
        ><input type="search" placeholder="Search articles" data-blog-search aria-label="Search articles" /></label
      >
    </div>
    <div class="bl-grid" data-blog-grid>
      {#each posts as post, index (post.slug)}
        {@const primaryCat = getPrimaryCategory(post)}
        {@const allCats = getPostCategories(post).join(' ')}
        <a
          class="b-card"
          href={post.externalUrl ?? `/blog/${post.slug}`}
          target={post.externalUrl ? '_blank' : undefined}
          rel={post.externalUrl ? 'noopener noreferrer' : undefined}
          data-cat={allCats}
          data-q={getSearchText(post)}
          style="--i:{index}"
        >
          <div class="b-img">
            <img src={post.imageUrl} alt="" loading="lazy" class="b-thumb" />
          </div>
          <span class="r-tag b-cat t-{primaryCat}">{CATEGORY_LABELS[primaryCat]}</span>
          <h3>{@html post.title}</h3>
          <p class="b-desc">{post.description}</p>
          <div class="b-by">
            <img src={post.avatar} alt="" loading="lazy" />
            <span
              ><b>{post.author}</b><small>{formatDate(post.date)} · {estimateReadTime(post.description)} min read</small
              ></span
            >
          </div>
        </a>
      {/each}
    </div>
    <p class="bl-empty" data-blog-empty hidden>No articles match that yet. Try another topic or a shorter search.</p>
  </section>

  <StoryCarousel toneWord="ClassroomIO." />

  <CtaSection />
</main>

<style>
  .b-thumb {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: var(--radius, 10px);
  }

  .bl-chips-wrap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .bl-chips-toggle {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 36px;
    padding: 0 14px;
    border: 1px dashed var(--line-2, #e2e2e5);
    border-radius: 99px;
    background: transparent;
    font: inherit;
    font-size: 13.5px;
    color: var(--muted, #6b6e76);
    cursor: pointer;
    transition:
      border-color 0.2s,
      color 0.2s;
  }

  .bl-chips-toggle:hover {
    border-color: var(--ink, #0e0f13);
    color: var(--ink, #0e0f13);
  }

  .bl-chips-toggle svg {
    transition: transform 0.2s ease;
  }

  .chevron-open {
    transform: rotate(180deg);
  }
</style>
