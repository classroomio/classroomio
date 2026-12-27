<script lang="ts">
  import Award from '@lucide/svelte/icons/award';
  import BookOpen from '@lucide/svelte/icons/book-open';
  import Braces from '@lucide/svelte/icons/braces';
  import ChartNoAxesCombined from '@lucide/svelte/icons/chart-no-axes-combined';
  import CircleQuestionMark from '@lucide/svelte/icons/circle-question-mark';
  import CreditCard from '@lucide/svelte/icons/credit-card';
  import Github from '@lucide/svelte/icons/github';
  import GraduationCap from '@lucide/svelte/icons/graduation-cap';
  import Handshake from '@lucide/svelte/icons/handshake';
  import History from '@lucide/svelte/icons/history';
  import LayoutTemplate from '@lucide/svelte/icons/layout-template';
  import LibraryBig from '@lucide/svelte/icons/library-big';
  import LifeBuoy from '@lucide/svelte/icons/life-buoy';
  import Map from '@lucide/svelte/icons/map';
  import Newspaper from '@lucide/svelte/icons/newspaper';
  import PlugZap from '@lucide/svelte/icons/plug-zap';
  import Puzzle from '@lucide/svelte/icons/puzzle';
  import Quote from '@lucide/svelte/icons/quote';
  import Route from '@lucide/svelte/icons/route';
  import ScrollText from '@lucide/svelte/icons/scroll-text';
  import Server from '@lucide/svelte/icons/server';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import UsersRound from '@lucide/svelte/icons/users-round';
  import { onMount } from 'svelte';
  import type { Component } from 'svelte';
  import { FOOTER_SOCIAL_LINKS } from './footer-icons';

  type FooterLink = {
    label: string;
    href: string;
    icon?: Component;
  };

  type FooterGroup = {
    title: string;
    links: FooterLink[];
  };

  let footerEl: HTMLElement;
  let revealed = $state(false);
  let animDone = $state(false);
  let letterEls = $state<HTMLElement[]>([]);

  const site = 'https://classroomio.com/';

  const competitorNames = [
    'Skilljar',
    'LearnUpon',
    'Docebo',
    'Intellum',
    'Thought Industries',
    'Thinkific',
    'Teachfloor',
    'Teachable',
    'Kajabi',
    'Disco',
    'Trainn'
  ];

  const groups: FooterGroup[] = [
    {
      title: 'Product',
      links: [
        { label: 'AI Agents', href: '/ai-agents', icon: Sparkles },
        { label: 'Branded Academies', href: '/branded-academies', icon: LayoutTemplate },
        { label: 'Knowledge Base', href: '/knowledge-base', icon: LibraryBig },
        { label: 'Analytics', href: '/analytics', icon: ChartNoAxesCombined },
        { label: 'Integrations', href: '/integrations', icon: PlugZap },
        { label: 'Plugins', href: '/plugins', icon: Puzzle },
        { label: 'Pricing', href: '/pricing', icon: CreditCard }
      ]
    },
    {
      title: 'Solutions',
      links: [
        { label: 'Customer Education', href: '/customer-education', icon: GraduationCap },
        { label: 'Partner Training', href: '/partner-training', icon: Handshake },
        { label: 'Cohort Training', href: '/cohort-training', icon: UsersRound },
        { label: 'Certification Programs', href: '/certification-programs', icon: Award }
      ]
    },
    {
      title: 'For Devs',
      links: [
        { label: 'API', href: `${site}developers`, icon: Braces },
        { label: 'MCP server & skills', href: `${site}docs/developers/mcp`, icon: Server },
        { label: 'Zapier', href: `${site}automation`, icon: PlugZap },
        { label: 'Self-hosting docs', href: `${site}docs`, icon: BookOpen },
        { label: 'GitHub', href: `${site}github`, icon: Github }
      ]
    },
    {
      title: 'Resources',
      links: [
        { label: 'Customer stories', href: '/customers', icon: Quote },
        { label: 'Blog', href: '/blog', icon: Newspaper },
        { label: 'Help center', href: `${site}help`, icon: CircleQuestionMark },
        { label: 'Changelog', href: '/blog?filter=product', icon: History },
        { label: 'Roadmap', href: 'https://feedback.classroomio.com/roadmap', icon: Route }
      ]
    },
    {
      title: 'Compare platforms',
      links: competitorNames.map((name) => ({
        label: name,
        href: `/alternatives/${name.toLowerCase().replace(/ /g, '-')}`
      }))
    },
    {
      title: 'Company',
      links: [
        { label: 'Roadmap', href: 'https://feedback.classroomio.com/roadmap', icon: Map },
        { label: 'Support', href: `${site}help`, icon: LifeBuoy },
        { label: 'Privacy Policy', href: '/privacy', icon: ShieldCheck },
        { label: 'Terms of Use', href: '/tos', icon: ScrollText }
      ]
    }
  ];

  const wordmarkLetters = [...'ClassroomIO'];

  function handlePointerMove(event: PointerEvent) {
    if (!animDone) return;
    letterEls.forEach((letter) => {
      const box = letter.getBoundingClientRect();
      const distance = Math.abs(event.clientX - (box.left + box.width / 2)) / box.width;
      letter.style.setProperty('--lift', (Math.exp((-distance * distance) / 2.2) * -0.14).toFixed(3) + 'em');
    });
  }

  function handlePointerLeave() {
    letterEls.forEach((letter) => letter.style.removeProperty('--lift'));
  }

  onMount(() => {
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      revealed = true;
      animDone = true;
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        revealed = true;
        setTimeout(() => (animDone = true), 1400);
        observer.disconnect();
      },
      { threshold: 0.18 }
    );
    observer.observe(footerEl);

    return () => observer.disconnect();
  });
</script>

<footer
  bind:this={footerEl}
  class="overflow-hidden border-t border-[var(--line)] bg-white"
  class:ft-revealed={revealed}
  class:ft-done={animDone}
  style="--line: #ebebed; --blue: #0542cc; --ink: #0e0f13; --muted: #6b6e76; --panel: #f5f5f4; --ease: cubic-bezier(0.22, 1, 0.36, 1); --spring: cubic-bezier(0.34, 1.56, 0.64, 1); --line-2: #e2e2e5;"
>
  <div class="mx-auto max-w-[1240px] px-12 pt-16 pb-7 max-md:px-4 max-md:pt-12 max-md:pb-6">
    <!-- Link columns -->
    <div class="grid grid-cols-6 gap-8 max-[980px]:grid-cols-2 max-[980px]:gap-x-4 max-[980px]:gap-y-7">
      {#each groups as group, i}
        <div class="ft-col grid content-start gap-3 text-[15px]" style="--i: {i};">
          <b class="mb-2.5 font-normal text-[var(--muted)]">{group.title}</b>
          {#each group.links as link (link.label)}
            <a
              class="ft-link flex w-fit items-center gap-2 text-[var(--ink)] transition-colors duration-200 hover:text-[var(--blue)]"
              href={link.href}
            >
              {#if link.icon}
                <span class="ft-icon shrink-0">
                  <link.icon size={15} strokeWidth={1.75} aria-hidden="true" />
                </span>
              {/if}
              <span class="ft-label">{link.label}</span>
            </a>
          {/each}
        </div>
      {/each}
    </div>

    <!-- Wordmark -->
    <div class="mt-[72px] flex items-center gap-[18px] select-none max-[980px]:mt-12 max-[980px]:gap-3">
      <img class="h-auto w-[50px] lg:w-[95px]" src="/home/images/logo.svg" alt="" />
      <span
        class="ft-wordmark -mb-[0.06em] inline-flex overflow-hidden pb-[0.06em] text-[80px] leading-[0.9] font-semibold tracking-[-0.055em] whitespace-nowrap text-[var(--ink)] max-[980px]:text-[12vw]"
        role="img"
        aria-label="ClassroomIO"
        onpointermove={handlePointerMove}
        onpointerleave={handlePointerLeave}
      >
        {#each wordmarkLetters as letter, idx}
          <i bind:this={letterEls[idx]} class="ft-letter inline-block not-italic" aria-hidden="true" style="--i: {idx};"
            >{letter}</i
          >
        {/each}
      </span>
    </div>

    <!-- Bottom bar -->
    <div
      class="mt-11 flex flex-wrap items-center justify-between gap-4 text-sm text-[var(--muted)] max-[980px]:flex-col max-[980px]:items-start"
    >
      <div>
        <a
          class="underline decoration-[var(--line-2)] underline-offset-[3px] transition-colors duration-200 hover:text-[var(--ink)] hover:decoration-current"
          href="/tos">Terms of Use</a
        >,
        <a
          class="underline decoration-[var(--line-2)] underline-offset-[3px] transition-colors duration-200 hover:text-[var(--ink)] hover:decoration-current"
          href="/privacy">Privacy Policy</a
        >
      </div>
      <div class="flex items-center gap-[22px] max-[980px]:flex-col max-[980px]:items-start">
        <span>&copy; {new Date().getFullYear()} ClassroomIO</span>
        <div class="flex gap-1.5">
          {#each FOOTER_SOCIAL_LINKS as social}
            <a
              class="grid h-[38px] w-[38px] place-items-center rounded-[10px] bg-[var(--panel)] text-[var(--ink)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[var(--blue)] hover:text-white"
              href={social.href}
              aria-label={social.label}
              target="_blank"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">
                <path d={social.path} />
              </svg>
            </a>
          {/each}
        </div>
      </div>
    </div>
  </div>
</footer>

<style>
  .ft-label {
    background: linear-gradient(currentColor, currentColor) 0 100% / 0 1px no-repeat;
    transition: background-size 0.3s var(--ease);
  }
  .ft-link:hover .ft-label {
    background-size: 100% 1px;
  }
  .ft-icon {
    display: inline-flex;
    color: var(--muted);
    transition: color 0.2s;
  }
  .ft-link:hover .ft-icon {
    color: var(--blue);
  }

  .ft-col {
    opacity: 0;
    transform: translateY(16px);
    transition:
      opacity 0.6s var(--ease) calc(var(--i) * 70ms),
      transform 0.7s var(--ease) calc(var(--i) * 70ms);
  }
  .ft-revealed .ft-col {
    opacity: 1;
    transform: none;
  }

  .ft-logo {
    opacity: 0;
    transform: scale(0.6) rotate(-20deg);
    transition:
      opacity 0.5s,
      transform 0.8s var(--spring);
  }
  .ft-revealed .ft-logo {
    opacity: 1;
    transform: none;
  }

  .ft-letter {
    transform: translateY(105%) translateY(var(--lift, 0));
    transition: transform 0.9s var(--ease) calc(var(--i) * 45ms);
  }
  .ft-revealed .ft-letter {
    transform: translateY(0) translateY(var(--lift, 0));
  }
  .ft-done .ft-wordmark {
    overflow: visible;
  }
  .ft-done .ft-letter {
    transition: transform 0.45s var(--spring);
  }

  @media (prefers-reduced-motion: reduce) {
    .ft-col,
    .ft-logo,
    .ft-letter {
      opacity: 1;
      transform: none;
      transition: none;
    }
  }
</style>
