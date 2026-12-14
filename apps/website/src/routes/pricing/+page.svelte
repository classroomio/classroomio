<script lang="ts">
  import { onMount } from 'svelte';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import StoryCarousel from '$lib/components/homepage/story-carousel.svelte';
  import FaqSection from '$lib/components/homepage/faq-section.svelte';
  import CtaSection from '$lib/components/homepage/cta-section.svelte';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';
  import {
    CLOUD_PLANS,
    SELF_HOSTED_PLANS,
    COMPARE_PLAN_HEADERS,
    COMPARE_TABLE,
    FREE_MIGRATION_PROMISE,
    FREE_PRICING_PLAN,
    PRICING_ADDONS,
    PRICING_TESTIMONIAL
  } from '$lib/data/homepage-data';

  let mainEl: HTMLElement;
  onMount(() => loadPrototypeScripts(['/home/pricing.js', '/home/stories.js', '/home/flow.js']));
</script>

<PrototypeHead />

<main id="top" class="pr" bind:this={mainEl}>
  <section class="pr-hero" aria-labelledby="pr-title">
    <div class="pr-bg" aria-hidden="true">
      <div class="pr-bg-plane">
        <i style="--x:8;--y:12;--d:0s"></i><i style="--x:12;--y:8;--d:3s"></i><i style="--x:13;--y:10;--d:6s"></i><i
          style="--x:9;--y:13;--d:4.5s"
        ></i>
      </div>
    </div>
    <span class="ab-pill" data-in>Pricing</span>
    <h1 class="pr-title" id="pr-title" data-split>
      Simple pricing that scales <span class="tone">with your learners</span>
    </h1>
    <p class="sub" data-in>
      Unlimited video bandwidth, the API on the main plan and no transaction fees. You pay for learners, not sign-ups.
    </p>
    <div class="pr-toggle" role="radiogroup" aria-label="Billing period" data-in>
      <button type="button" role="radio" aria-checked="false" data-period="monthly">Monthly</button>
      <button type="button" role="radio" aria-checked="true" data-period="yearly">Yearly <em>50% off</em></button>
      <i class="pr-toggle-knob" aria-hidden="true"></i>
    </div>
  </section>

  <section class="pr-callout" aria-label="Free migration">
    <aside class="pr-migrate" data-in>
      <div class="pr-migrate-num"><b>{FREE_MIGRATION_PROMISE.hours}</b><span>hours</span></div>
      <div class="pr-migrate-copy">
        <h2>{FREE_MIGRATION_PROMISE.title}</h2>
        <p>{FREE_MIGRATION_PROMISE.description}</p>
      </div>
      <a class="btn btn-blue" href={FREE_MIGRATION_PROMISE.href}>{FREE_MIGRATION_PROMISE.cta}</a>
    </aside>
  </section>

  <section class="pr-plans" id="plans" aria-label="Cloud plans">
    {#each CLOUD_PLANS as plan}
      <article
        class="pr-plan"
        class:pr-main={plan.isMain}
        class:pr-ent={plan.isEnterprise}
        data-in
        style="--d:{plan.delay}"
      >
        <h2>
          {plan.name}
          {#if plan.tag}<span class="pr-tag">{plan.tag}</span>{/if}
        </h2>
        <p class="pr-plan-d">{plan.description}</p>
        {#if plan.customPrice}
          <div class="pr-price"><b>{plan.customPrice}</b></div>
          <p class="pr-bill">{plan.customBill}</p>
        {:else}
          <div class="pr-price">
            <b data-monthly={plan.monthlyPrice} data-yearly={plan.yearlyPrice}>${plan.yearlyPrice}</b><span>/month</span
            >
          </div>
          <p class="pr-bill" data-monthly={plan.monthlyBill} data-yearly={plan.yearlyBill}>{plan.yearlyBill}</p>
        {/if}
        <span class="pr-chip">{plan.chip}</span>
        <a class="btn btn-{plan.cta.style}" href={plan.cta.href}>{plan.cta.text}</a>
        <ul class="pr-list">
          {#each plan.features as feature}
            <li class:pr-plus={feature.isPlus}>{feature.text}</li>
          {/each}
        </ul>
      </article>
    {/each}
  </section>

  <section class="pr-extras" aria-label="Free plan and migration">
    <article class="pr-free" data-in>
      <div class="pr-free-head">
        <h2>{FREE_PRICING_PLAN.name}</h2>
        <p class="pr-plan-d">{FREE_PRICING_PLAN.description}</p>
        <span class="pr-chip">{FREE_PRICING_PLAN.learnersLabel}</span>
      </div>
      <ul class="pr-list pr-free-list">
        {#each FREE_PRICING_PLAN.features as feature}
          <li>{feature.text}</li>
        {/each}
      </ul>
      <a class="btn btn-line" href="/signup">Start for free</a>
    </article>
    <aside class="pr-free" data-in aria-label="Add-ons">
      <div class="pr-free-head">
        <h2>Add-ons</h2>
        <p class="pr-plan-d">Need more than your plan includes?</p>
      </div>
      <ul class="pr-list pr-free-list">
        {#each PRICING_ADDONS as addon}
          <li>{addon.name}, {addon.price}. {addon.description}</li>
        {/each}
      </ul>
    </aside>
  </section>

  {#if PRICING_TESTIMONIAL}
    <section class="ab-sec" id="customer-story" aria-label="Customer story">
      <figure class="pr-story" data-in>
        <img class="pr-story-photo" src={PRICING_TESTIMONIAL.photo} alt={PRICING_TESTIMONIAL.person} loading="lazy" />
        <blockquote>“{PRICING_TESTIMONIAL.quote}”</blockquote>
        <figcaption>
          <b>{PRICING_TESTIMONIAL.person}</b>
          <span>{PRICING_TESTIMONIAL.role}</span>
          <span>{PRICING_TESTIMONIAL.credentials.join(' · ')}</span>
        </figcaption>
      </figure>
    </section>
  {/if}

  <section class="ab-sec" id="compare" aria-labelledby="cmp-title">
    <div class="ab-head">
      <span class="ab-pill" data-in>Compare plans</span>
      <h2 class="h2 ab-h" id="cmp-title" data-split>Find the right plan for your organization</h2>
      <p class="sub" data-in>Every plan includes unlimited video bandwidth and 0% transaction fees.</p>
    </div>
    <div class="cmp-wrap" data-in>
      <table class="cmp">
        <thead>
          <tr>
            {#each COMPARE_PLAN_HEADERS as header}
              {#if header.isFeature}
                <th scope="col"><span class="cmp-k">{header.label}</span><small>{header.sub}</small></th>
              {:else if header.custom}
                <th scope="col" class:cmp-main={header.isMain}
                  >{header.label}<b>{header.custom}</b><small>{header.sub}</small></th
                >
              {:else}
                <th scope="col" class:cmp-main={header.isMain}
                  >{header.label}<b data-monthly={'$' + header.monthly} data-yearly={'$' + header.yearly}
                    >{header.displayYearly}</b
                  ><small>{header.sub}</small></th
                >
              {/if}
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each COMPARE_TABLE as section}
            <tr class="cmp-group"><th scope="rowgroup" colspan="6">{section.title}</th></tr>
            {#each section.rows as row}
              <tr>
                <th scope="row">
                  {row.feature}
                  {#if row.badge}<span class="pr-draft">{row.badge}</span>{/if}
                </th>
                {#each row.values as value, index}
                  <td class:cmp-main={index === 2}>
                    {#if typeof value === 'boolean'}
                      {#if value}
                        <i class="y">Included</i>
                      {:else}
                        <i class="n">Not included</i>
                      {/if}
                    {:else}
                      {value}
                    {/if}
                  </td>
                {/each}
              </tr>
            {/each}
          {/each}
        </tbody>
      </table>
    </div>
  </section>

  <section class="ab-sec" id="self-host" aria-labelledby="sh-title">
    <div class="ab-head">
      <span class="ab-pill" data-in>Self-hosted</span>
      <h2 class="h2 ab-h" id="sh-title" data-split>Prefer to host it yourself?</h2>
      <p class="sub" data-in>Open source and self-hostable, with fully published prices. Licensed per organisation.</p>
    </div>
    <div class="sh">
      {#each SELF_HOSTED_PLANS as plan}
        <article class="pr-plan sh-plan" class:pr-main={plan.isMain} data-in style="--d:{plan.delay}">
          <h3>{plan.name}</h3>
          <p class="pr-plan-d">{plan.description}</p>
          <div class="pr-price"><b>{plan.price}</b><span>{plan.priceSuffix}</span></div>
          <a class="btn btn-{plan.cta.style}" href={plan.cta.href}>{plan.cta.text}</a>
          <ul class="pr-list">
            {#each plan.features as feature}
              <li class:pr-plus={feature.isPlus}>{feature.text}</li>
            {/each}
          </ul>
        </article>
      {/each}
    </div>
  </section>

  <FaqSection />

  <StoryCarousel toneWord="ClassroomIO." />

  <CtaSection />
</main>
