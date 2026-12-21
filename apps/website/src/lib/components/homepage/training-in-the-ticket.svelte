<script lang="ts">
  import { onMount, tick } from 'svelte';
  import Building2 from '@lucide/svelte/icons/building-2';
  import ChartColumn from '@lucide/svelte/icons/chart-column';
  import House from '@lucide/svelte/icons/house';
  import List from '@lucide/svelte/icons/list';
  import Settings from '@lucide/svelte/icons/settings';
  import User from '@lucide/svelte/icons/user';

  type TicketStatus = 'new' | 'open' | 'pending';

  interface CompletedTraining {
    title: string;
    score: string;
    date: string;
  }

  interface Ticket {
    id: string;
    number: number;
    status: TicketStatus;
    customer: string;
    email: string;
    company: string;
    avatar: string;
    subject: string;
    message: string;
    received: string;
    type: string;
    priority: string;
    tags: string[];
    completed: CompletedTraining[];
  }

  const APP_NAME = 'Deskwise';

  const TICKETS: Ticket[] = [
    {
      id: 'roles',
      number: 4821,
      status: 'open',
      customer: 'Ama Mensah',
      email: 'ama@northwind.co',
      company: 'Northwind Logistics',
      avatar: '/home/images/av-a.jpg',
      subject: 'Can a manager approve timesheets?',
      message:
        'We added three new managers this week. Can they approve timesheets for their own team, or do I need to do that for them?',
      received: 'Today 09:14',
      type: 'Question',
      priority: 'Normal',
      tags: ['permissions', 'timesheets'],
      completed: [
        { title: 'Admin essentials', score: '92%', date: '3 Dec' },
        { title: 'Roles and permissions', score: '85%', date: '28 Nov' }
      ]
    },
    {
      id: 'export',
      number: 4819,
      status: 'new',
      customer: 'James Okafor',
      email: 'james@brightline.health',
      company: 'Brightline Health',
      avatar: '/home/images/av-b.jpg',
      subject: 'The monthly export is missing columns',
      message:
        'I exported last month’s report and half the columns are empty. Is something broken, or am I doing this wrong?',
      received: 'Today 09:02',
      type: 'Problem',
      priority: 'Normal',
      tags: ['reports', 'export'],
      completed: [{ title: 'Admin essentials', score: '81%', date: '19 Nov' }]
    },
    {
      id: 'sso',
      number: 4816,
      status: 'open',
      customer: 'Lucia Ferreira',
      email: 'lucia@castell.co',
      company: 'Castell & Co',
      avatar: '/home/images/av-c.jpg',
      subject: 'New starters cannot sign in',
      message:
        'Two people who joined on Monday get an error when they sign in. Everyone else is fine. Can you take a look?',
      received: 'Today 08:41',
      type: 'Incident',
      priority: 'High',
      tags: ['sign-in'],
      completed: []
    },
    {
      id: 'locations',
      number: 4810,
      status: 'pending',
      customer: 'Daniel Reyes',
      email: 'daniel@harbourhotels.com',
      company: 'Harbour Hotels',
      avatar: '/home/images/av-d.jpg',
      subject: 'How do I add a second location?',
      message:
        'We are opening a second hotel next month. Where do I set it up so the staff there only see their own site?',
      received: 'Yesterday 16:20',
      type: 'Question',
      priority: 'Low',
      tags: ['locations'],
      completed: [
        { title: 'Admin essentials', score: '88%', date: '12 Nov' },
        { title: 'Sites and locations', score: '95%', date: '14 Nov' }
      ]
    }
  ];

  const STATUS_LABELS: Record<TicketStatus, string> = {
    new: 'New',
    open: 'Open',
    pending: 'Pending'
  };

  interface CalloutPoint {
    x: number;
    y: number;
    reach: number;
    isFlipped: boolean;
    labelWidth: number;
  }

  const CALLOUT_EDGE = 24;
  const CALLOUT_LABEL_HEIGHT = 44;
  const CALLOUT_LABEL_WIDTH = 300;
  const CALLOUT_LABEL_GAP = 14;

  const FIRST_TRAINED_ID = TICKETS.find((item) => item.completed.length > 0)?.id;

  let activeId = $state(TICKETS[0].id);
  let stage: HTMLDivElement | undefined = $state();
  let trainedBadge: HTMLSpanElement | undefined = $state();
  let trainingsBlock: HTMLDivElement | undefined = $state();
  let badgePoint = $state<CalloutPoint | null>(null);
  let trainingsPoint = $state<CalloutPoint | null>(null);

  const ticket = $derived(TICKETS.find((item) => item.id === activeId) ?? TICKETS[0]);

  /**
   * Puts a callout label on the side of its line with more room, no wider than that room.
   */
  function placeLabel(x: number, stageWidth: number) {
    const roomRight = stageWidth - x - CALLOUT_LABEL_GAP;
    const roomLeft = x - CALLOUT_LABEL_GAP;
    const isFlipped = roomRight < CALLOUT_LABEL_WIDTH && roomLeft > roomRight;
    const labelWidth = Math.min(CALLOUT_LABEL_WIDTH, isFlipped ? roomLeft : roomRight);

    return { isFlipped, labelWidth };
  }

  /**
   * Places the callout dots on the first Trained badge and under the Completed trainings list.
   */
  function measureCallouts() {
    if (!stage) return;

    const stageBox = stage.getBoundingClientRect();
    const badgeBox = trainedBadge?.getBoundingClientRect();
    const trainingsBox = trainingsBlock?.getBoundingClientRect();
    const isBadgeVisible = badgeBox && badgeBox.right > stageBox.left && badgeBox.left < stageBox.right;

    if (isBadgeVisible) {
      const x = badgeBox.left + badgeBox.width / 2 - stageBox.left;
      const y = badgeBox.top - stageBox.top - 5;
      badgePoint = { x, y, reach: y - CALLOUT_EDGE, ...placeLabel(x, stageBox.width) };
    } else {
      badgePoint = null;
    }

    if (trainingsBox) {
      const y = trainingsBox.bottom - stageBox.top + 4;
      const reach = stageBox.height - y - CALLOUT_EDGE - CALLOUT_LABEL_HEIGHT;
      const x = trainingsBox.left + 24 - stageBox.left;
      trainingsPoint = { x, y, reach, ...placeLabel(x, stageBox.width) };
    } else {
      trainingsPoint = null;
    }
  }

  async function selectTicket(ticketId: string) {
    activeId = ticketId;
    await tick();
    measureCallouts();
  }

  onMount(() => {
    measureCallouts();
    const observer = new ResizeObserver(measureCallouts);
    observer.observe(stage!);

    return () => observer.disconnect();
  });
</script>

<section class="rails tt block" aria-label="Training status inside the support ticket">
  <div class="tt-head">
    <div>
      <span class="tag-sm">For support teams</span>
      <h2 class="h2">Know who was trained <span class="tone">before you answer.</span></h2>
    </div>
    <p class="sub">With Zapier, completed trainings and scores land on the customer’s profile in your help desk.</p>
  </div>

  <div class="tt-stage" bind:this={stage}>
    <div class="tt-app">
      <nav class="tt-rail" aria-hidden="true">
        <span class="tt-logo"><span></span></span>
        <span class="tt-icon"><House size={20} /></span>
        <span class="tt-icon on"><List size={20} /></span>
        <span class="tt-icon"><User size={20} /></span>
        <span class="tt-icon"><Building2 size={20} /></span>
        <span class="tt-icon"><ChartColumn size={20} /></span>
        <span class="tt-icon tt-icon-end"><Settings size={20} /></span>
      </nav>

      <div class="tt-main">
        <header class="tt-top">
          <span class="tt-brand">{APP_NAME}</span>
          <span class="tt-tab">
            <span class="tt-status-dot tt-{ticket.status}"></span>
            <span class="tt-tab-text">{ticket.customer} · {ticket.subject}</span>
            <span class="tt-x">×</span>
          </span>
          <span class="tt-add">+ Add</span>
          <span class="tt-top-end">
            <span class="tt-search">Search</span>
            <img src="/home/images/av-e.jpg" alt="" />
          </span>
        </header>

        <div class="tt-body">
          <div class="tt-queue" role="group" aria-label="Your unsolved tickets" onscroll={measureCallouts}>
            <div class="tt-queue-head">
              <b>Your unsolved tickets</b>
              <span>{TICKETS.length}</span>
            </div>
            {#each TICKETS as item (item.id)}
              {@const isTrained = item.completed.length > 0}
              <button
                type="button"
                class="tt-row"
                class:on={item.id === activeId}
                aria-pressed={item.id === activeId}
                onclick={() => selectTicket(item.id)}
              >
                <img src={item.avatar} alt="" />
                <span class="tt-row-text">
                  <span class="tt-row-top">
                    <b>{item.customer}</b>
                    {#if item.id === FIRST_TRAINED_ID}
                      <span class="tt-trained" bind:this={trainedBadge}>Trained</span>
                    {:else if isTrained}
                      <span class="tt-trained">Trained</span>
                    {/if}
                  </span>
                  <span class="tt-row-subject">{item.subject}</span>
                  <span class="tt-row-meta">
                    <span class="tt-status tt-{item.status}">{STATUS_LABELS[item.status]}</span>
                    #{item.number}
                  </span>
                </span>
              </button>
            {/each}
          </div>

          {#key ticket.id}
            <aside class="tt-props" aria-label="Ticket properties">
              <div class="tt-field">
                <span class="tt-label">Requester</span>
                <span class="tt-value tt-person"><img src={ticket.avatar} alt="" />{ticket.customer}</span>
              </div>
              <div class="tt-field">
                <span class="tt-label">Organization</span>
                <span class="tt-value">{ticket.company}</span>
              </div>
              <div class="tt-field">
                <span class="tt-label">Assignee</span>
                <span class="tt-value">Support / Sam Carter</span>
              </div>
              <div class="tt-field">
                <span class="tt-label">Tags</span>
                <span class="tt-tags">
                  {#each ticket.tags as tag (tag)}<span>{tag}</span>{/each}
                </span>
              </div>
              <div class="tt-pair">
                <div class="tt-field">
                  <span class="tt-label">Type</span>
                  <span class="tt-value">{ticket.type}</span>
                </div>
                <div class="tt-field">
                  <span class="tt-label">Priority</span>
                  <span class="tt-value">{ticket.priority}</span>
                </div>
              </div>

              <div class="tt-trainings" bind:this={trainingsBlock}>
                <div class="tt-trainings-head">
                  <span class="tt-label">Completed trainings</span>
                  <span class="tt-source">ClassroomIO</span>
                </div>
                {#if ticket.completed.length === 0}
                  <p class="tt-none">None yet</p>
                {:else}
                  <ul>
                    {#each ticket.completed as training, index (training.title)}
                      <li style="--tt-delay: {index * 70}ms">
                        <span class="tt-check">✓</span>
                        <span class="tt-training-text">
                          <b>{training.title}</b>
                          <span>{training.score} · {training.date}</span>
                        </span>
                      </li>
                    {/each}
                  </ul>
                {/if}
              </div>
            </aside>

            <div class="tt-thread">
              <div class="tt-thread-top">
                <h3>{ticket.subject}</h3>
                <span class="tt-status tt-{ticket.status}">{STATUS_LABELS[ticket.status]}</span>
                <span class="tt-number">#{ticket.number}</span>
              </div>

              <div class="tt-message">
                <img src={ticket.avatar} alt="" />
                <div>
                  <div class="tt-message-head">
                    <b>{ticket.customer}</b>
                    <span>{ticket.received}</span>
                  </div>
                  <span class="tt-via">{ticket.email} · via email</span>
                  <p>{ticket.message}</p>
                </div>
              </div>

              <div class="tt-composer">
                <div class="tt-composer-tabs">
                  <span class="on">Public reply</span>
                  <span>Internal note</span>
                </div>
                <div class="tt-composer-box"></div>
              </div>

              <div class="tt-footer">
                <span class="tt-macro">Apply macro</span>
                <span class="tt-submit">Submit as {STATUS_LABELS[ticket.status]} <i>▾</i></span>
              </div>
            </div>
          {/key}
        </div>
      </div>
    </div>

    {#if badgePoint}
      <span
        class="tt-callout tt-callout-up"
        class:flip={badgePoint.isFlipped}
        style="left: {badgePoint.x}px; top: {badgePoint.y}px; --tt-reach: {badgePoint.reach}px; --tt-label-width: {badgePoint.labelWidth}px"
        aria-hidden="true"
      >
        <span class="tt-callout-text"><b>Trained badge</b>Shows who finished your courses</span>
      </span>
    {/if}
    {#if trainingsPoint}
      <span
        class="tt-callout tt-callout-down"
        class:flip={trainingsPoint.isFlipped}
        style="left: {trainingsPoint.x}px; top: {trainingsPoint.y}px; --tt-reach: {trainingsPoint.reach}px; --tt-label-width: {trainingsPoint.labelWidth}px"
        aria-hidden="true"
      >
        <span class="tt-callout-text"><b>Completed trainings</b>Each course, score and date, from ClassroomIO</span>
      </span>
    {/if}
  </div>
</section>

<style>
  .tt-head {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
    gap: 24px 64px;
    align-items: end;
    margin-bottom: 8px;
  }

  .tt-stage {
    position: relative;
    padding: 96px 0 104px;
  }

  .tt-callout {
    position: absolute;
    z-index: 2;
    width: 0;
    pointer-events: none;
    animation: tt-callout-in 0.6s var(--ease) both;
  }

  .tt-callout::before {
    content: '';
    position: absolute;
    left: -1px;
    width: 2px;
    background: var(--blue);
  }

  .tt-callout::after {
    content: '';
    position: absolute;
    left: -6px;
    top: -6px;
    width: 12px;
    height: 12px;
    border: 2px solid #fff;
    border-radius: 50%;
    background: var(--blue);
    box-shadow: 0 2px 8px rgba(5, 66, 204, 0.35);
  }

  .tt-callout-up::before {
    bottom: 0;
    height: var(--tt-reach);
  }

  .tt-callout-down::before {
    top: 0;
    height: var(--tt-reach);
  }

  .tt-callout-text {
    position: absolute;
    left: 14px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: max-content;
    max-width: var(--tt-label-width);
    font-size: 13px;
    font-weight: 500;
    line-height: 1.35;
    color: var(--muted);
  }

  .tt-callout-text b {
    font-size: 11.5px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--blue);
  }

  .tt-callout-up .tt-callout-text {
    top: calc(-1 * var(--tt-reach));
  }

  .tt-callout-down .tt-callout-text {
    top: calc(var(--tt-reach) + 8px);
    left: -1px;
  }

  .tt-callout.flip .tt-callout-text {
    right: 14px;
    left: auto;
    align-items: flex-end;
    text-align: right;
  }

  .tt-callout-down.flip .tt-callout-text {
    right: -1px;
  }

  @keyframes tt-callout-in {
    from {
      opacity: 0;
    }
  }

  .tt-head .sub {
    margin-top: 0;
  }

  .tt-app {
    --tt-ink: #2f3941;
    --tt-grey: #68737d;
    --tt-line: #d8dcde;
    --tt-bg: #f8f9f9;
    --tt-rail: #03363d;
    --tt-blue: #1f73b7;
    --tt-green: #037f52;

    display: grid;
    grid-template-columns: 56px minmax(0, 1fr);
    height: 600px;
    border: 1px solid var(--tt-line);
    border-radius: var(--radius);
    overflow: hidden;
    background: #fff;
    box-shadow: 0 24px 60px -30px rgba(14, 15, 19, 0.25);
    font-family:
      system-ui,
      -apple-system,
      'Segoe UI',
      Roboto,
      sans-serif;
    font-size: 14px;
    color: var(--tt-ink);
    text-align: left;
  }

  .tt-rail {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 12px 0;
    background: var(--tt-rail);
  }

  .tt-logo {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    margin-bottom: 12px;
    border-radius: 8px;
    background: #78a300;
  }

  .tt-logo span {
    width: 14px;
    height: 14px;
    border-radius: 3px 3px 3px 0;
    background: var(--tt-rail);
  }

  .tt-icon {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 6px;
  }

  .tt-icon.on {
    background: rgba(255, 255, 255, 0.14);
  }

  .tt-icon-end {
    margin-top: auto;
  }

  .tt-icon :global(svg) {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: #cfe0e2;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .tt-icon.on :global(svg) {
    stroke: #fff;
  }

  .tt-main {
    display: grid;
    grid-template-rows: 48px minmax(0, 1fr);
    min-width: 0;
  }

  .tt-top {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 14px;
    border-bottom: 1px solid var(--tt-line);
  }

  .tt-brand {
    padding-right: 14px;
    border-right: 1px solid var(--tt-line);
    font-size: 15px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }

  .tt-tab {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: 320px;
    height: 32px;
    padding: 0 10px;
    border: 1px solid var(--tt-line);
    border-bottom-color: #fff;
    border-radius: 6px 6px 0 0;
    margin-bottom: -16px;
    background: #fff;
    font-size: 13px;
  }

  .tt-tab-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tt-x {
    color: var(--tt-grey);
  }

  .tt-add {
    font-size: 13px;
    color: var(--tt-grey);
  }

  .tt-top-end {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    margin-left: auto;
  }

  .tt-search {
    width: 180px;
    padding: 6px 10px;
    border: 1px solid var(--tt-line);
    border-radius: 4px;
    font-size: 13px;
    color: var(--tt-grey);
  }

  .tt-top-end img {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    object-fit: cover;
  }

  .tt-body {
    display: grid;
    grid-template-columns: 250px 240px minmax(0, 1fr);
    min-height: 0;
  }

  .tt-queue {
    overflow: auto;
    border-right: 1px solid var(--tt-line);
    background: var(--tt-bg);
  }

  .tt-queue-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 14px 10px;
    font-size: 13px;
  }

  .tt-queue-head span {
    color: var(--tt-grey);
  }

  .tt-row {
    display: flex;
    gap: 10px;
    width: 100%;
    padding: 12px 14px;
    border-top: 1px solid var(--tt-line);
    border-left: 3px solid transparent;
    text-align: left;
    font: inherit;
    color: inherit;
    transition: background 0.15s;
  }

  .tt-row:hover {
    background: #fff;
  }

  .tt-row.on {
    border-left-color: var(--tt-blue);
    background: #fff;
  }

  .tt-row img {
    flex: none;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    object-fit: cover;
  }

  .tt-row-text {
    display: grid;
    gap: 3px;
    min-width: 0;
  }

  .tt-row-top {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .tt-row-top b {
    font-size: 13.5px;
    font-weight: 600;
  }

  .tt-trained {
    padding: 1px 7px;
    border-radius: 999px;
    background: #edf8f4;
    font-size: 11px;
    font-weight: 600;
    color: var(--tt-green);
  }

  .tt-row-subject {
    overflow: hidden;
    font-size: 13px;
    color: var(--tt-ink);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tt-row-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--tt-grey);
  }

  .tt-status {
    padding: 1px 6px;
    border-radius: 4px;
    font-size: 11px;
    font-weight: 600;
    color: #fff;
  }

  .tt-status.tt-new,
  .tt-status-dot.tt-new {
    background: #ffb648;
    color: #703815;
  }

  .tt-status.tt-open,
  .tt-status-dot.tt-open {
    background: #cc3340;
  }

  .tt-status.tt-pending,
  .tt-status-dot.tt-pending {
    background: var(--tt-blue);
  }

  .tt-status-dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }

  .tt-props {
    display: flex;
    flex-direction: column;
    gap: 14px;
    overflow: auto;
    padding: 16px 14px;
    border-right: 1px solid var(--tt-line);
  }

  .tt-field {
    display: grid;
    gap: 5px;
  }

  .tt-label {
    font-size: 12px;
    font-weight: 600;
    color: var(--tt-ink);
  }

  .tt-value {
    padding: 6px 8px;
    border: 1px solid var(--tt-line);
    border-radius: 4px;
    font-size: 13px;
  }

  .tt-person {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .tt-person img {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    object-fit: cover;
  }

  .tt-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 5px;
    border: 1px solid var(--tt-line);
    border-radius: 4px;
  }

  .tt-tags span {
    padding: 2px 7px;
    border-radius: 4px;
    background: #e9ebed;
    font-size: 12px;
  }

  .tt-pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .tt-trainings {
    padding-top: 14px;
    border-top: 1px solid var(--tt-line);
  }

  .tt-trainings-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }

  .tt-source {
    font-size: 11px;
    color: var(--tt-grey);
  }

  .tt-trainings ul {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .tt-trainings li {
    display: flex;
    gap: 8px;
    animation: tt-in 0.4s var(--ease) both;
    animation-delay: var(--tt-delay);
  }

  .tt-check {
    display: grid;
    place-items: center;
    flex: none;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #edf8f4;
    font-size: 11px;
    font-weight: 700;
    color: var(--tt-green);
  }

  .tt-training-text {
    display: grid;
  }

  .tt-training-text b {
    font-size: 13px;
    font-weight: 600;
  }

  .tt-training-text span {
    font-size: 12px;
    color: var(--tt-grey);
  }

  .tt-none {
    margin: 0;
    font-size: 13px;
    color: var(--tt-grey);
  }

  .tt-thread {
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 18px 20px;
  }

  .tt-thread-top {
    display: flex;
    align-items: center;
    gap: 10px;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--tt-line);
  }

  .tt-thread-top h3 {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
  }

  .tt-number {
    font-size: 13px;
    color: var(--tt-grey);
  }

  .tt-message {
    display: flex;
    gap: 12px;
    padding: 18px 0;
    animation: tt-in 0.4s var(--ease) both;
  }

  .tt-message img {
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    object-fit: cover;
  }

  .tt-message-head {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }

  .tt-message-head b {
    font-weight: 600;
  }

  .tt-message-head span,
  .tt-via {
    font-size: 12px;
    color: var(--tt-grey);
  }

  .tt-message p {
    margin: 10px 0 0;
    line-height: 1.55;
  }

  .tt-composer {
    margin-top: auto;
    border: 1px solid var(--tt-line);
    border-radius: 4px;
  }

  .tt-composer-tabs {
    display: flex;
    gap: 16px;
    padding: 8px 12px 0;
    border-bottom: 1px solid var(--tt-line);
    font-size: 13px;
    color: var(--tt-grey);
  }

  .tt-composer-tabs span {
    padding-bottom: 7px;
  }

  .tt-composer-tabs .on {
    border-bottom: 2px solid var(--tt-ink);
    font-weight: 600;
    color: var(--tt-ink);
  }

  .tt-composer-box {
    height: 84px;
  }

  .tt-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 12px;
  }

  .tt-macro {
    padding: 7px 12px;
    border: 1px solid var(--tt-line);
    border-radius: 4px;
    font-size: 13px;
  }

  .tt-submit {
    padding: 8px 14px;
    border-radius: 4px;
    background: var(--tt-rail);
    font-size: 13px;
    font-weight: 600;
    color: #fff;
  }

  .tt-submit i {
    margin-left: 6px;
    font-style: normal;
    opacity: 0.7;
  }

  @keyframes tt-in {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
  }

  @media (max-width: 1100px) {
    .tt-body {
      grid-template-columns: 220px 210px minmax(0, 1fr);
    }

    .tt-search {
      display: none;
    }
  }

  @media (max-width: 860px) {
    .tt-head {
      grid-template-columns: 1fr;
    }

    .tt-app {
      grid-template-columns: 1fr;
      height: auto;
    }

    .tt-rail {
      display: none;
    }

    .tt-main {
      grid-template-rows: auto auto;
    }

    .tt-top {
      height: 48px;
    }

    .tt-tab,
    .tt-add {
      display: none;
    }

    .tt-body {
      grid-template-columns: 1fr;
    }

    .tt-queue {
      display: flex;
      overflow-x: auto;
      border-right: 0;
      border-bottom: 1px solid var(--tt-line);
      scrollbar-width: none;
    }

    .tt-queue-head {
      display: none;
    }

    .tt-row {
      flex: none;
      width: 250px;
      border-top: 0;
      border-left: 0;
      border-bottom: 3px solid transparent;
    }

    .tt-row.on {
      border-bottom-color: var(--tt-blue);
    }

    .tt-props {
      border-right: 0;
      border-bottom: 1px solid var(--tt-line);
    }

    .tt-composer-box {
      height: 56px;
    }

    .tt-thread {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tt-callout,
    .tt-trainings li,
    .tt-message {
      animation: none;
    }
  }
</style>
