<script lang="ts">
  import CompaniesStrip from '$lib/components/homepage/companies-strip.svelte';
  import CtaSection from '$lib/components/homepage/cta-section.svelte';
  import { KB_DEMO_URL, KB_SIGNUP_URL } from '../content';
  import { reveal } from '../reveal';
  import KbFaq from './kb-faq.svelte';
  import KbHero from './kb-hero.svelte';

  const IMAGES = '/home/images/knowledge';

  const AGENT_TOOLS = ['search_knowledge', 'create_lesson_from_kb_page', 'cite_kb_page_in_lesson'];
</script>

<main id="top" class="kv">
  <section class="kv-hero-wrap">
    <div class="kv-stage">
      <div class="kv-backdrop" aria-hidden="true">
        <img src="{IMAGES}/kb-hero-night.webp" alt="" width="2400" height="1600" fetchpriority="high" />
      </div>
      <div class="kv-hero-copy" use:reveal>
        <span class="kv-pill">Knowledge Base</span>
        <h1 class="kv-title">Docs that teach.</h1>
        <p class="kv-sub">Your SOPs and help articles, wired into every course.</p>
        <div class="kv-actions">
          <a class="btn btn-lg kv-btn-white" href={KB_SIGNUP_URL}>Start for free</a>
          <a class="btn btn-lg kv-btn-ghost" href={KB_DEMO_URL}>Book a demo</a>
        </div>
      </div>
      <div class="kv-hero-shot">
        <KbHero />
      </div>
    </div>
  </section>

  <CompaniesStrip />

  <section class="kv-band" id="reading">
    <div class="kv-band-head" use:reveal>
      <span class="tag-sm">Required reading</span>
      <h2 class="h2">Reading that counts.</h2>
      <p class="kv-band-sub">Cite a page in a lesson. Mark it required. The lesson waits until it is read.</p>
    </div>
    <div class="kv-callout-stage" use:reveal>
      <img
        class="kv-wide-shot"
        src="{IMAGES}/kb-lesson.webp"
        alt="A lesson with a Go deeper bar and two required knowledge base pages in the side rail"
        width="2400"
        height="1500"
        loading="lazy"
      />
      <img
        class="kv-lift kv-lift-rail"
        src="{IMAGES}/kb-crop-rail.webp"
        alt=""
        width="640"
        height="896"
        loading="lazy"
      />
    </div>
  </section>

  <section class="kv-band kv-band-help" id="help-center">
    <div class="kv-band-head" use:reveal>
      <span class="tag-sm">Help center</span>
      <h2 class="h2">Publish it. <span class="tone">Same pages, public.</span></h2>
      <p class="kv-band-sub">A help center on your academy, at a path you choose.</p>
    </div>
    <div class="kv-callout-stage kv-help-stage" use:reveal>
      <img
        class="kv-wide-shot"
        src="{IMAGES}/kb-help.webp"
        alt="A public help center with a mountain photo hero, a search box and topic cards"
        width="2400"
        height="1500"
        loading="lazy"
      />
      <img
        class="kv-lift kv-lift-search"
        src="{IMAGES}/kb-crop-search.webp"
        alt=""
        width="1120"
        height="1020"
        loading="lazy"
      />
    </div>
  </section>

  <section class="kv-pair">
    <article class="kv-card" use:reveal>
      <div class="kv-flow" aria-hidden="true">
        <span class="kv-chip"><img src="/home/images/tools/notion.svg" alt="" />Notion</span>
        <span class="kv-chip"><img src="/home/images/tools/confluence.svg" alt="" />Confluence</span>
        <span class="kv-arrow"></span>
        <span class="kv-chip kv-chip-cio"><img src="/home/images/logo.svg" alt="" />ClassroomIO</span>
      </div>
      <h3>Keep writing where you write.</h3>
      <p>Notion and Confluence pages sync in.</p>
    </article>
    <article class="kv-card kv-card-dark" use:reveal>
      <div class="kv-flow" aria-hidden="true">
        <span class="kv-chip"><img src="/home/images/tools/claude-color.svg" alt="" />Claude</span>
        <span class="kv-chip"><img src="/home/images/tools/cursor.svg" alt="" />Cursor</span>
        <span class="kv-chip"><img src="/home/images/tools/mcp.svg" alt="" />MCP</span>
      </div>
      <div class="kv-tools">
        {#each AGENT_TOOLS as tool (tool)}
          <code>{tool}</code>
        {/each}
      </div>
      <h3>Agents read and write it.</h3>
      <p>Through the API and the MCP server.</p>
    </article>
  </section>

  <KbFaq />

  <CtaSection
    label="Bring your docs and your academy together"
    sub="Start free, or book a demo and we’ll set up your knowledge base with you."
  >
    {#snippet title()}Write it once.<br /> <span class="tone">Teach it everywhere.</span>{/snippet}
  </CtaSection>
</main>

<style>
  .kv {
    --kv-shadow: 0 1px 2px rgb(15 16 20 / 0.06), 0 24px 60px -20px rgb(15 16 20 / 0.28);
  }

  .kv :global(.rv) {
    opacity: 0;
    transform: translateY(18px);
    transition:
      opacity 0.9s var(--ease),
      transform 0.9s var(--ease);
  }

  .kv :global(.rv.in) {
    opacity: 1;
    transform: none;
  }

  .kv-hero-wrap {
    position: relative;
    padding: 8px 8px 0;
  }

  .kv-stage {
    position: relative;
    overflow: hidden;
    isolation: isolate;
    border-radius: 24px;
    background: #0b1226;
    padding: 64px 0 56px;
    text-align: center;
    color: #fff;
  }

  .kv-backdrop {
    position: absolute;
    inset: 0;
    z-index: -1;
  }

  .kv-backdrop img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 50% 70%;
    animation: kv-drift-zoom 40s ease-in-out infinite alternate;
  }

  .kv-backdrop::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(to bottom, rgb(4 8 24 / 0.5), rgb(4 8 24 / 0.12) 50%, rgb(4 8 24 / 0.4));
  }

  @keyframes kv-drift-zoom {
    from {
      transform: scale(1.04);
    }
    to {
      transform: scale(1.14) translate(-1.5%, -1%);
    }
  }

  .kv-hero-copy {
    max-width: 1100px;
    margin: 0 auto;
    padding: 0 24px;
  }

  .kv-pill {
    display: inline-flex;
    align-items: center;
    height: 30px;
    padding: 0 14px;
    border-radius: 999px;
    border: 1px solid rgb(255 255 255 / 0.28);
    background: rgb(255 255 255 / 0.1);
    font-size: 14px;
    font-weight: 500;
    backdrop-filter: blur(8px);
  }

  .kv-title {
    margin: 22px 0 0;
    font-size: clamp(52px, 8.2vw, 118px);
    font-weight: 600;
    line-height: 0.95;
    letter-spacing: -0.055em;
  }

  .kv-sub {
    margin: 18px auto 0;
    max-width: 44ch;
    font-size: clamp(18px, 2vw, 22px);
    line-height: 1.4;
    color: rgb(255 255 255 / 0.78);
  }

  .kv-actions {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 30px;
  }

  .kv-btn-white {
    background: #fff;
    color: var(--ink);
  }

  .kv-btn-white:hover {
    background: #eef1f8;
  }

  .kv-btn-ghost {
    color: #fff;
    border: 1px solid rgb(255 255 255 / 0.35);
  }

  .kv-btn-ghost:hover {
    background: rgb(255 255 255 / 0.1);
  }

  .kv-hero-shot {
    position: relative;
    margin-top: 84px;
  }

  .kv-band {
    padding: 140px 48px 120px;
    border-top: 1px solid var(--line);
    max-width: var(--max);
    margin: 0 auto;
  }

  .kv-band-head {
    text-align: center;
    display: grid;
    justify-items: center;
    gap: 14px;
  }

  .kv-band-head .h2 {
    margin: 0 auto;
  }

  .kv-band-sub {
    margin: 0;
    font-size: 19px;
    line-height: 1.45;
    color: var(--tone);
    max-width: 44ch;
  }

  .kv-callout-stage {
    position: relative;
    margin: 64px auto 0;
    max-width: 1080px;
  }

  .kv-wide-shot {
    display: block;
    width: 100%;
    height: auto;
    border-radius: 14px;
    border: 1px solid var(--line-2);
    box-shadow: var(--kv-shadow);
  }

  .kv-lift {
    position: absolute;
    height: auto;
    border-radius: 12px;
    background: #fff;
    box-shadow:
      0 0 0 1px rgb(15 16 20 / 0.08),
      0 30px 80px -20px rgb(15 16 20 / 0.45);
    transition:
      transform 1s var(--ease) 0.3s,
      opacity 1s var(--ease) 0.3s;
  }

  .kv-lift-rail {
    width: 22.2%;
    left: 74.4%;
    top: 16.9%;
    transform-origin: 20% 10%;
    transform: scale(1.4);
  }

  .kv-callout-stage:not(:global(.in)) .kv-lift-rail {
    opacity: 0;
    transform: scale(1);
  }

  .kv-band-help {
    background: radial-gradient(60% 50% at 50% 100%, rgb(5 66 204 / 0.07), transparent 70%), var(--soft);
    max-width: none;
  }

  .kv-help-stage {
    max-width: 1040px;
  }

  .kv-lift-search {
    width: 38.9%;
    left: 30.55%;
    top: 33.3%;
    border-radius: 0 0 12px 12px;
    box-shadow: 0 30px 70px -24px rgb(15 16 20 / 0.45);
  }

  .kv-callout-stage:not(:global(.in)) .kv-lift-search {
    opacity: 0;
    transform: translateY(10px);
  }

  .kv-pair {
    max-width: var(--max);
    margin: 0 auto;
    padding: 120px 48px 140px;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 20px;
  }

  .kv-card {
    border-radius: 20px;
    border: 1px solid var(--line-2);
    background: #fff;
    padding: 36px;
    min-height: 340px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .kv-card h3 {
    margin: auto 0 0;
    padding-top: 28px;
    font-size: 26px;
    font-weight: 500;
    letter-spacing: -0.03em;
  }

  .kv-card p {
    margin: 0;
    font-size: 17px;
    color: var(--tone);
  }

  .kv-card-dark {
    background: var(--dark);
    border-color: var(--dark);
    color: #fff;
  }

  .kv-card-dark p {
    color: rgb(255 255 255 / 0.6);
  }

  .kv-flow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }

  .kv-chip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 40px;
    padding: 0 14px;
    border-radius: 10px;
    border: 1px solid var(--line-2);
    background: #fff;
    font-size: 15px;
    font-weight: 500;
    color: var(--ink);
  }

  .kv-chip img {
    width: 18px;
    height: 18px;
  }

  .kv-chip-cio {
    border-color: var(--blue);
    box-shadow: 0 0 0 4px var(--blue-t);
  }

  .kv-arrow {
    width: 44px;
    height: 2px;
    background: linear-gradient(90deg, var(--line-2), var(--blue));
    position: relative;
  }

  .kv-arrow::after {
    content: '';
    position: absolute;
    right: -1px;
    top: -4px;
    border: 5px solid transparent;
    border-left: 7px solid var(--blue);
    border-right: 0;
  }

  .kv-card-dark .kv-chip {
    background: rgb(255 255 255 / 0.06);
    border-color: rgb(255 255 255 / 0.14);
    color: #fff;
  }

  .kv-tools {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 14px;
  }

  .kv-tools code {
    font:
      13px/1 'Geist Mono',
      monospace;
    padding: 8px 10px;
    border-radius: 8px;
    background: rgb(255 255 255 / 0.06);
    color: #9db7ff;
  }

  @media (prefers-reduced-motion: reduce) {
    .kv-backdrop img {
      animation: none;
    }

    .kv-lift {
      transition: none;
    }
  }

  @media (max-width: 1100px) {
    .kv-band {
      padding: 100px 24px 90px;
    }

    .kv-lift-rail {
      transform: none;
    }

    .kv-pair {
      grid-template-columns: 1fr;
      padding: 80px 24px 100px;
    }
  }

  @media (max-width: 640px) {
    .kv-stage {
      padding: 56px 0 40px;
      border-radius: 18px;
    }

    .kv-hero-shot {
      margin-top: 48px;
    }

    .kv-card {
      padding: 26px;
      min-height: 0;
    }
  }
</style>
