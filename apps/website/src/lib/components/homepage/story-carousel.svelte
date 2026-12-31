<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity';
  import { customerTestimonials, type CustomerTestimonial } from '$lib/data/testimonials';

  interface Props {
    heading?: string;
    toneWord: string;
    sectionClass?: string;
  }

  let { heading = 'See what people say about', toneWord, sectionClass = 'ab-sec' }: Props = $props();

  const MAX_RATING = 5;
  const MIN_TESTIMONIALS_FOR_TWO_ROWS = 6;

  const rows: CustomerTestimonial[][] =
    customerTestimonials.length < MIN_TESTIMONIALS_FOR_TWO_ROWS
      ? [customerTestimonials]
      : [
          customerTestimonials.filter((_, index) => index % 2 === 0),
          customerTestimonials.filter((_, index) => index % 2 === 1)
        ];

  const failedAvatarIds = new SvelteSet<string>();
  const failedLogoIds = new SvelteSet<string>();

  function getInitials(name: string) {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0].toUpperCase())
      .join('');
  }
</script>

{#snippet testimonialCard(testimonial: CustomerTestimonial)}
  <figure class="tm-card">
    <figcaption class="tm-author">
      <span class="tm-face">
        {#if testimonial.avatar && !failedAvatarIds.has(testimonial.id)}
          <img
            class="tm-avatar"
            src={testimonial.avatar}
            alt=""
            width="40"
            height="40"
            loading="lazy"
            decoding="async"
            onerror={() => failedAvatarIds.add(testimonial.id)}
          />
        {:else}
          <span class="tm-avatar tm-initials" aria-hidden="true">{getInitials(testimonial.name)}</span>
        {/if}
        {#if testimonial.companyLogo && !failedLogoIds.has(testimonial.id)}
          <img
            class="tm-logo"
            src={testimonial.companyLogo}
            alt=""
            width="20"
            height="20"
            loading="lazy"
            decoding="async"
            onerror={() => failedLogoIds.add(testimonial.id)}
          />
        {/if}
      </span>
      <span class="tm-who">
        <b class="tm-name">{testimonial.name}</b>
        <span class="tm-role">{testimonial.role}</span>
      </span>
    </figcaption>
    {#if testimonial.rating}
      <span class="tm-stars" role="img" aria-label="Rated {testimonial.rating} out of {MAX_RATING}">
        {#each { length: MAX_RATING } as _, starIndex (starIndex)}
          <svg
            class="tm-star"
            class:tm-star-on={starIndex < (testimonial.rating ?? 0)}
            viewBox="0 0 20 20"
            aria-hidden="true"
          >
            <path d="M10 1.5l2.6 5.3 5.9.9-4.25 4.1 1 5.8L10 14.85 4.75 17.6l1-5.8L1.5 7.7l5.9-.9z" />
          </svg>
        {/each}
      </span>
    {/if}
    <blockquote class="tm-quote">
      {#each testimonial.quote as segment, segmentIndex (segmentIndex)}
        {#if segment.highlight}<mark>{segment.text}</mark>{:else}{segment.text}{/if}
      {/each}
    </blockquote>
  </figure>
{/snippet}

<section class={sectionClass} id="story" aria-label="Customer stories">
  <h2 class="h2 story-h" data-split data-rv>{heading} <span class="tone">{toneWord}</span></h2>
  <div class="tm-marquee" data-in data-rv>
    {#each rows as row, rowIndex (rowIndex)}
      <div class="tm-row" class:tm-row-reverse={rowIndex % 2 === 1} style:--tm-card-count={row.length}>
        <div class="tm-track">
          <ul class="tm-group">
            {#each row as testimonial (testimonial.id)}
              <li>{@render testimonialCard(testimonial)}</li>
            {/each}
          </ul>
          <ul class="tm-group tm-group-clone" aria-hidden="true" inert>
            {#each row as testimonial (testimonial.id)}
              <li>{@render testimonialCard(testimonial)}</li>
            {/each}
          </ul>
        </div>
      </div>
    {/each}
  </div>
</section>

<style>
  .tm-marquee {
    --tm-gap: 16px;
    --tm-card-width: 340px;
    --tm-seconds-per-card: 14s;
    display: grid;
    gap: var(--tm-gap);
    text-align: left;
  }

  .tm-row {
    overflow: hidden;
    -webkit-mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
    mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
  }

  .tm-track {
    display: flex;
    width: max-content;
    animation: tm-scroll calc(var(--tm-card-count) * var(--tm-seconds-per-card)) linear infinite;
  }

  .tm-row-reverse .tm-track {
    animation-direction: reverse;
  }

  .tm-row:hover .tm-track,
  .tm-row:focus-within .tm-track {
    animation-play-state: paused;
  }

  .tm-group {
    display: flex;
    gap: var(--tm-gap);
    margin: 0;
    padding: 4px var(--tm-gap) 8px 0;
    list-style: none;
  }

  .tm-group > li {
    display: flex;
  }

  .tm-card {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: var(--tm-card-width);
    margin: 0;
    padding: 22px;
    background: #fff;
    border: 1px solid var(--line);
    border-radius: 16px;
    box-shadow: 0 1px 2px rgba(14, 15, 19, 0.04);
    transition:
      border-color 0.3s var(--ease),
      box-shadow 0.3s var(--ease);
  }

  .tm-card:hover {
    border-color: var(--line-2);
    box-shadow: 0 12px 28px -16px rgba(14, 15, 19, 0.18);
  }

  .tm-author {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .tm-face {
    position: relative;
    flex: none;
    display: flex;
  }

  .tm-logo {
    position: absolute;
    right: -4px;
    bottom: -4px;
    width: 20px;
    height: 20px;
    border: 2px solid #fff;
    border-radius: 50%;
    object-fit: cover;
    background: #fff;
  }

  .tm-avatar {
    flex: none;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    object-fit: cover;
    background: var(--panel);
  }

  .tm-initials {
    display: grid;
    place-items: center;
    color: var(--blue);
    background: var(--blue-t);
    font-size: 14px;
    font-weight: 600;
  }

  .tm-who {
    display: grid;
    min-width: 0;
    line-height: 1.3;
  }

  .tm-name {
    color: var(--ink);
    font-size: 15px;
    font-weight: 500;
  }

  .tm-role {
    overflow: hidden;
    color: var(--muted);
    font-size: 13px;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .tm-stars {
    display: flex;
    gap: 2px;
  }

  .tm-star {
    width: 15px;
    height: 15px;
    fill: var(--line-2);
  }

  .tm-star-on {
    fill: #fbbf24;
  }

  .tm-quote {
    display: -webkit-box;
    margin: 0;
    overflow: hidden;
    color: #3d4048;
    font-size: 15px;
    line-height: 1.55;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 6;
    line-clamp: 6;
  }

  .tm-quote mark {
    color: var(--ink);
    background: var(--blue-t);
    border-radius: 3px;
    padding: 0 2px;
    -webkit-box-decoration-break: clone;
    box-decoration-break: clone;
  }

  @keyframes tm-scroll {
    to {
      transform: translateX(-50%);
    }
  }

  @media (max-width: 640px) {
    .tm-marquee {
      --tm-gap: 12px;
      --tm-card-width: 280px;
      --tm-seconds-per-card: 11s;
    }

    .tm-card {
      padding: 18px;
    }

    .tm-quote {
      font-size: 14px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tm-row {
      overflow-x: auto;
      scrollbar-width: thin;
    }

    .tm-track {
      animation: none;
    }

    .tm-group-clone {
      display: none;
    }
  }
</style>
