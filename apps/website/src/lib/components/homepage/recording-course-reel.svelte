<script lang="ts">
  import { recordingSegments } from './recording-segments';

  const STEPS = [
    {
      title: 'The call ends',
      body: 'Zoom, Google Meet or Teams saves the recording, like it always does.'
    },
    {
      title: 'Upload it to your media library',
      body: 'Upload the file, or paste the recording link into the lesson.'
    },
    {
      title: 'It goes into a lesson',
      body: 'Add it to a lesson in your course, next to the quiz you set up once.'
    },
    {
      title: 'Everyone on the call gets access',
      body: 'They rewatch the recording and open the files at their own pace, then take the quiz at the end.'
    }
  ];

  const REEL_FRAMES = [
    { kind: 'step', label: 'Media library', text: 'Recording uploaded' },
    { kind: 'photo', src: '/home/images/hero-boardroom.jpg', time: '04:12' },
    { kind: 'quiz', label: 'Question 1', text: 'Close it, then report it' },
    { kind: 'photo', src: '/home/images/team-laptop-talk.jpg', time: '11:40' },
    { kind: 'photo', src: '/home/images/workshop.jpg', time: '18:42' },
    { kind: 'quiz', label: 'Question 2', text: 'The longest chain of dependent tasks' },
    { kind: 'step', label: 'Invited', text: 'All 230 people from the call' },
    { kind: 'photo', src: '/home/images/hero-team-room.jpg', time: '26:05' },
    { kind: 'photo', src: '/home/images/team-vision-smile.jpg', time: '31:17' },
    { kind: 'quiz', label: 'Question 3', text: 'Ask what they compare it with' },
    { kind: 'photo', src: '/home/images/team-meeting.jpg', time: '39:50' },
    { kind: 'photo', src: '/home/images/team-focus-smile.jpg', time: '44:02' },
    { kind: 'cert', label: 'Your own pace', text: 'Rewatch any part before the quiz' }
  ] as const;

  let activeIndex = $state(0);
</script>

<section class="rails rl block" aria-label="Record once, quiz everyone">
  <div class="rl-head">
    <div>
      <span class="tag-sm rl-tag"><span class="rl-rec"></span>Zoom, Google Meet and Teams recordings</span>
      <h2 class="h2 big rl-title">Record once.<br /><span class="tone">Quiz everyone.</span></h2>
    </div>
    <div class="rl-intro">
      <p class="sub">
        When your call or webinar ends, upload the recording to your ClassroomIO media library and add it to a lesson.
        Everyone who attended can rewatch it and the files at their own pace, then take the quiz at the end.
      </p>
      <div class="rl-ctas">
        <a class="btn btn-line btn-lg" href="https://cal.com/classroomio/demo">Book a demo</a>
        <a class="btn btn-blue btn-lg" href="https://classroomio.com/signup">Start for free</a>
      </div>
    </div>
  </div>

  <ol class="rl-steps">
    {#each STEPS as step, index (step.title)}
      <li>
        <span class="rl-step-num">{index + 1}</span>
        <b>{step.title}</b>
        <span>{step.body}</span>
      </li>
    {/each}
  </ol>

  <div class="rl-reel" aria-hidden="true">
    <div class="rl-strip">
      {#each [0, 1] as copy (copy)}
        {#each REEL_FRAMES as frame, index (index)}
          <div class="rl-frame rl-{frame.kind}">
            {#if frame.kind === 'photo'}
              <img src={frame.src} alt="" loading="lazy" decoding="async" />
              <span class="rl-tc">{frame.time}</span>
            {:else}
              <span class="rl-frame-label">{frame.label}</span>
              <b>{frame.text}</b>
              {#if frame.kind === 'quiz'}
                <span class="rl-correct">Correct</span>
              {/if}
            {/if}
          </div>
        {/each}
      {/each}
    </div>
  </div>

  <span class="tag-sm rl-cols-label">One recording, five jobs</span>
  <div class="rl-cols">
    {#each recordingSegments as item, index (item.id)}
      <button
        type="button"
        class="rl-col"
        class:on={index === activeIndex}
        aria-expanded={index === activeIndex}
        onclick={() => (activeIndex = index)}
        onmouseenter={() => (activeIndex = index)}
        onfocus={() => (activeIndex = index)}
      >
        <span class="rl-num">0{index + 1}</span>
        <span class="rl-vert">{item.label}</span>

        <span class="rl-open">
          <span class="rl-photo"><img src={item.photo} alt="" loading="lazy" decoding="async" /></span>
          <span class="rl-name">{item.label}</span>
          <span class="rl-pitch">{item.pitch}</span>
          <span class="rl-flow">
            <span><b>1</b> call</span>
            <span class="rl-arrow">→</span>
            <span><b>{item.learners}</b> with access</span>
            <span class="rl-arrow">→</span>
            <span>rewatch anytime</span>
            <span class="rl-arrow">→</span>
            <span><b>{item.questionCount}</b>-question quiz</span>
          </span>
        </span>
      </button>
    {/each}
  </div>
</section>

<style>
  .rl {
    overflow: hidden;
  }

  .rl-head {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    gap: 32px 64px;
    align-items: end;
    margin-bottom: 64px;
  }

  .rl-tag {
    margin-bottom: 20px;
    color: var(--muted);
  }

  .rl-rec {
    width: 8px;
    height: 8px;
    border-radius: 2px;
    background: var(--blue);
    animation: rl-blink 1.4s ease-in-out infinite;
  }

  .rl-title {
    max-width: none;
  }

  .rl-intro .sub {
    margin-top: 0;
  }

  .rl-ctas {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 28px;
  }

  .rl-steps {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
    margin: 0 0 40px;
    padding: 0;
    list-style: none;
  }

  .rl-steps li {
    display: grid;
    align-content: start;
    gap: 6px;
    padding: 20px;
    border-radius: var(--radius);
    background: var(--card);
  }

  .rl-step-num {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    margin-bottom: 10px;
    border-radius: 50%;
    background: var(--blue);
    font-size: 13px;
    font-weight: 500;
    color: #fff;
  }

  .rl-steps b {
    font-size: 17px;
    font-weight: 500;
    line-height: 1.3;
    letter-spacing: -0.02em;
  }

  .rl-steps li > span:last-child {
    font-size: 14.5px;
    color: var(--muted);
  }

  .rl-reel {
    position: relative;
    margin: 0 -48px 80px;
    padding: 14px 0;
    background: var(--panel);
    border-block: 1px solid var(--line);
    mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
  }

  .rl-strip {
    display: flex;
    gap: 12px;
    width: max-content;
    animation: rl-roll 48s linear infinite;
  }

  .rl-frame {
    position: relative;
    flex: none;
    width: 220px;
    height: 140px;
    border-radius: var(--radius);
    overflow: hidden;
  }

  .rl-frame img,
  .rl-photo img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .rl-tc {
    position: absolute;
    left: 8px;
    bottom: 8px;
    padding: 3px 7px;
    border-radius: 6px;
    background: rgba(14, 15, 19, 0.65);
    font-size: 11.5px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    color: #fff;
  }

  .rl-quiz,
  .rl-step,
  .rl-cert {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 16px;
    border: 1px solid var(--line-2);
    background: #fff;
  }

  .rl-cert {
    border-color: var(--blue);
    background: var(--blue);
    color: #fff;
  }

  .rl-frame-label {
    font-size: 12.5px;
    font-weight: 500;
    letter-spacing: 0.04em;
    color: var(--muted);
  }

  .rl-cert .rl-frame-label {
    color: rgba(255, 255, 255, 0.7);
  }

  .rl-step {
    background: var(--blue-t);
    border-color: transparent;
  }

  .rl-step .rl-frame-label {
    color: var(--blue);
  }

  .rl-quiz b,
  .rl-step b,
  .rl-cert b {
    font-size: 17px;
    font-weight: 500;
    line-height: 1.25;
    letter-spacing: -0.02em;
  }

  .rl-correct {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-top: auto;
    font-size: 12.5px;
    font-weight: 500;
    color: var(--blue);
  }

  .rl-correct::before {
    content: '✓';
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--blue-t);
    font-size: 10px;
  }

  .rl-cols-label {
    margin-bottom: 18px;
    color: var(--muted);
  }

  .rl-cols {
    display: flex;
    gap: 10px;
    height: 520px;
  }

  .rl-col {
    position: relative;
    flex: 1 1 0;
    min-width: 0;
    border-radius: var(--radius);
    background: var(--card);
    color: var(--ink);
    text-align: left;
    overflow: hidden;
    transition:
      flex-grow 0.6s var(--ease),
      background 0.3s;
  }

  .rl-col:hover:not(.on) {
    background: #ececea;
  }

  .rl-col.on {
    flex-grow: 5.2;
    background: var(--blue);
    color: #fff;
    cursor: default;
  }

  .rl-num {
    position: absolute;
    top: 22px;
    left: 24px;
    font-size: 15px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    color: var(--tone);
  }

  .rl-col.on .rl-num {
    color: rgba(255, 255, 255, 0.7);
  }

  .rl-vert {
    position: absolute;
    left: 50%;
    bottom: 28px;
    font-size: 20px;
    font-weight: 500;
    letter-spacing: -0.02em;
    white-space: nowrap;
    writing-mode: vertical-rl;
    transform: translateX(-50%) rotate(180deg);
    transition: opacity 0.3s;
  }

  .rl-col.on .rl-vert {
    opacity: 0;
  }

  .rl-open {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: 1fr 0.9fr;
    grid-template-rows: 1fr auto auto;
    gap: 14px 32px;
    padding: 72px 28px 28px;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.2s;
  }

  .rl-col.on .rl-open {
    opacity: 1;
    transition: opacity 0.4s 0.25s;
  }

  .rl-photo {
    grid-column: 2;
    grid-row: 1 / -1;
    display: block;
    min-height: 0;
    border-radius: var(--radius);
    overflow: hidden;
  }

  .rl-name {
    grid-column: 1;
    align-self: end;
    font-size: clamp(30px, 3.2vw, 44px);
    font-weight: 500;
    line-height: 1.04;
    letter-spacing: -0.04em;
  }

  .rl-pitch {
    grid-column: 1;
    max-width: 40ch;
    font-size: 16px;
    line-height: 1.55;
    color: rgba(255, 255, 255, 0.8);
  }

  .rl-flow {
    grid-column: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-size: 13px;
  }

  .rl-flow span:not(.rl-arrow) {
    padding: 6px 11px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.12);
    white-space: nowrap;
  }

  .rl-flow b {
    font-weight: 600;
  }

  .rl-arrow {
    color: rgba(255, 255, 255, 0.55);
  }

  @keyframes rl-roll {
    to {
      transform: translateX(-50%);
    }
  }

  @keyframes rl-blink {
    50% {
      opacity: 0.25;
    }
  }

  @media (max-width: 960px) {
    .rl-head {
      grid-template-columns: 1fr;
    }

    .rl-steps {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .rl-cols {
      flex-direction: column;
      height: auto;
    }

    .rl-col {
      flex: none;
      min-height: 72px;
    }

    .rl-col.on {
      min-height: 600px;
    }

    .rl-num,
    .rl-vert {
      top: 50%;
      bottom: auto;
      transform: translateY(-50%);
    }

    .rl-vert {
      left: 64px;
      right: 20px;
      font-size: 17px;
      white-space: normal;
      writing-mode: horizontal-tb;
    }

    .rl-col.on .rl-num {
      top: 22px;
      transform: none;
    }

    .rl-open {
      grid-template-columns: 1fr;
      grid-template-rows: 220px auto auto auto;
      padding: 60px 20px 24px;
    }

    .rl-photo {
      grid-column: 1;
      grid-row: 1;
    }
  }

  @media (max-width: 860px) {
    .rl-reel {
      margin-inline: -22px;
    }
  }

  @media (max-width: 640px) {
    .rl-steps {
      grid-template-columns: 1fr;
    }

    .rl-reel {
      margin-inline: -16px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .rl-strip,
    .rl-rec {
      animation: none;
    }
  }
</style>
