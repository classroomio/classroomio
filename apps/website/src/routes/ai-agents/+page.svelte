<script lang="ts">
  import { onMount } from 'svelte';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';

  onMount(() => loadPrototypeScripts(['/home/ai-agents.js', '/home/flow.js', '/home/stories.js']));
</script>

<PrototypeHead
  title="ClassroomIO AI Agents"
  description="Connect Claude, Cursor, Codex or any MCP client to ClassroomIO and run your academy in plain English, inside the permissions you approve."
  stylesheets={['/home/ai-agents.css']}
/>

<main id="top" class="ag">
  <section class="ag-hero" id="hero" aria-labelledby="ag-title">
    <div class="ag-floats" aria-hidden="true">
      <span class="ag-app a1" style="--r:-10deg;--depth:1.3;--d:0s"
        ><img src="https://assets.cdn.clsrio.com/www/home/claude-logo.svg" alt="" /><em>Claude</em></span
      >
      <span class="ag-app a2" style="--r:8deg;--depth:1;--d:-2s"
        ><svg viewBox="0 0 24 24"
          ><path
            d="M12 2.5l8.5 4.9v9.2L12 21.5l-8.5-4.9V7.4z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linejoin="round"
          /><path
            d="M3.8 7.4L12 12l8.2-4.6M12 12v9.3"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linejoin="round"
          /></svg
        ><em>Cursor</em></span
      >
      <span class="ag-app a3" style="--r:7deg;--depth:0.8;--d:-4s"
        ><svg viewBox="0 0 24 24"
          ><path
            d="M8.5 6.5L3 12l5.5 5.5M15.5 6.5L21 12l-5.5 5.5M13.6 4.5l-3.2 15"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          /></svg
        ><em>Codex</em></span
      >
      <span class="ag-app a4" style="--r:-6deg;--depth:1.15;--d:-1s"
        ><svg viewBox="0 0 24 24"
          ><rect
            x="2.5"
            y="4"
            width="19"
            height="16"
            rx="3.5"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
          /><path
            d="M7 10l3 2.5L7 15M12.5 15.5H17"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          /></svg
        ><em>Any MCP client</em></span
      >
    </div>

    <div class="ag-hero-copy">
      <h1 class="ag-title" id="ag-title" data-words>
        <span class="ag-switch-line"
          >Switch on <button
            class="ag-switch"
            type="button"
            role="switch"
            aria-checked="false"
            aria-label="Connect ClassroomIO to your agent"><i></i></button
          ></span
        >
        <span class="">ClassroomIO</span><br /> <span class="tone"> in your AI agent</span>
      </h1>
      <p class="ag-sub" data-rv>
        Connect Claude, Cursor, Codex or any MCP client to your academy, and let your agent build courses, enrol
        learners and pull reports for you.
      </p>
      <div class="ag-hero-ctas" data-rv style="--rv:1">
        <a class="btn btn-blue btn-lg" href="#connect">Connect your agent</a>
      </div>
    </div>

    <div class="ag-rings">
      <i class="ag-ring r1" aria-hidden="true"></i><i class="ag-ring r2" aria-hidden="true"></i><i
        class="ag-ring r3"
        aria-hidden="true"
      ></i>
      <span class="ag-ripple" aria-hidden="true"></span>
      <div class="ag-q" aria-live="polite">
        <img src="https://assets.cdn.clsrio.com/www/home/claude-logo.svg" alt="" />
        <span class="ag-q-text">Ask your agent anything about your academy</span><i
          class="ag-q-caret"
          aria-hidden="true"
        ></i>
        <span class="ag-q-send" aria-hidden="true"
          ><svg viewBox="0 0 16 16"
            ><path
              d="M8 13V3M3.5 7.5L8 3l4.5 4.5"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            /></svg
          ></span
        >
      </div>
      <p class="ag-done" aria-live="polite"><b></b><span></span></p>
    </div>
  </section>

  <section class="ag-ask" id="ask" aria-labelledby="ask-title">
    <div class="ag-hub" data-rv>
      <svg class="hub-lines" viewBox="0 0 1000 1500" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="hubg" x1="0" y1="0" x2="0" y2="1"
            ><stop offset="0" stop-color="#0542cc" stop-opacity=".55" /><stop
              offset="1"
              stop-color="#8fb0ff"
              stop-opacity=".25"
            /></linearGradient
          >
        </defs>
        <path pathLength="1" class="hub-ln" style="--i:0" d="M128 446 C128 606 372 506 398 565" /><path
          pathLength="1"
          class="hub-ln"
          style="--i:1"
          d="M283 360 C283 520 420 420 436 565"
        /><path pathLength="1" class="hub-ln" style="--i:2" d="M445 312 C445 472 470 372 476 565" /><path
          pathLength="1"
          class="hub-ln"
          style="--i:3"
          d="M597 358 C597 518 530 418 524 565"
        /><path pathLength="1" class="hub-ln" style="--i:4" d="M745 412 C745 572 580 472 564 565" /><path
          pathLength="1"
          class="hub-ln"
          style="--i:5"
          d="M894 474 C894 634 628 534 602 565"
        /><path pathLength="1" class="hub-ln b" style="--i:0" d="M398 840 C372 930 500 980 500 1090" /><path
          pathLength="1"
          class="hub-ln b"
          style="--i:1"
          d="M436 840 C420 930 500 980 500 1090"
        /><path pathLength="1" class="hub-ln b" style="--i:2" d="M476 840 C470 930 500 980 500 1090" /><path
          pathLength="1"
          class="hub-ln b"
          style="--i:3"
          d="M524 840 C530 930 500 980 500 1090"
        /><path pathLength="1" class="hub-ln b" style="--i:4" d="M564 840 C580 930 500 980 500 1090" /><path
          pathLength="1"
          class="hub-ln b"
          style="--i:5"
          d="M602 840 C628 930 500 980 500 1090"
        />
      </svg>
      <div class="hub-tiles" aria-hidden="true">
        <span class="hub-tile" style="--x:12.8%;--y:25.7%;--i:0"
          ><img src="/home/images/tools/claude-color.svg" alt="" /><em>Claude</em></span
        >
        <span class="hub-tile" style="--x:28.3%;--y:20%;--i:1"
          ><img src="/home/images/tools/cursor.svg" alt="" /><em>Cursor</em></span
        >
        <span class="hub-tile" style="--x:44.5%;--y:16.4%;--i:2"
          ><img src="/home/images/tools/codex-color.svg" alt="" /><em>Codex</em></span
        >
        <span class="hub-tile" style="--x:59.7%;--y:19.9%;--i:3"
          ><img src="/home/images/tools/vscode.svg" alt="" /><em>VS Code</em></span
        >
        <span class="hub-tile" style="--x:74.5%;--y:23.5%;--i:4"
          ><img src="/home/images/tools/windsurf.svg" alt="" /><em>Windsurf</em></span
        >
        <span class="hub-tile" style="--x:89.4%;--y:27.4%;--i:5"
          ><img src="/home/images/tools/mcp.svg" alt="" /><em>Any MCP client</em></span
        >
      </div>
      <div class="hub-copy">
        <h2 class="ag-h2" id="ask-title">Connect your agent <span class="tone">to your academy.</span></h2>
        <p class="ag-sub">
          Connect your AI agent to ClassroomIO and give it the context and tools it needs to work with your academy.
        </p>
      </div>
      <div class="hub-core">
        <span class="hub-core-ic"><img src="/home/images/logo.svg" alt="" /></span>
        <b>ClassroomIO</b>
        <em>Your academy, run by your agent</em>
      </div>
    </div>
  </section>

  <section class="ag-posters" id="can" aria-labelledby="pos-title">
    <div class="ag-head">
      <h2 class="ag-h2" id="pos-title" data-rv>Let your agent <span class="tone">handle the work.</span></h2>
      <p class="ag-sub" data-rv style="--rv:1">
        From managing courses to handling learner requests, your agent can take action in ClassroomIO while you focus on
        what needs your attention.
      </p>
    </div>

    <div class="pos-row">
      <article class="pos pos-a" data-rv style="--rv:0">
        <svg class="pos-art" viewBox="0 0 300 375" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="pos-sky-a" x1="0" y1="0" x2="0" y2="1"
              ><stop offset="0" stop-color="#0542cc" /><stop offset=".6" stop-color="#2a62e6" /><stop
                offset="1"
                stop-color="#8fb0ff"
              /></linearGradient
            >
            <linearGradient id="pos-fold-a" x1="0" y1="0" x2="1" y2="1"
              ><stop offset="0" stop-color="#fff" /><stop offset=".55" stop-color="#dce6ff" /><stop
                offset="1"
                stop-color="#8fb0ff"
              /></linearGradient
            >
          </defs>
          <rect width="300" height="375" fill="url(#pos-sky-a)" />
          <polygon class="pos-fold" fill="url(#pos-fold-a)" points="0,250 104,176 104,268 300,160 300,375 0,375" />
        </svg>
        <div class="pos-top">
          <h3>
            Create courses faster. Use your own AI agent, or the one built into ClassroomIO, to draft every lesson.
            Nothing goes live until you review it.
          </h3>
          <span class="pos-tag">Build courses</span>
        </div>
        <div class="pos-foot"><span>create_course</span><span>classroomio.com</span></div>
      </article>

      <article class="pos pos-b" data-rv style="--rv:1">
        <svg class="pos-art" viewBox="0 0 300 375" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="pos-col" x1="0" y1="0" x2="0" y2="1"
              ><stop offset="0" stop-color="#0542cc" /><stop offset="1" stop-color="#6f98f5" /></linearGradient
            >
          </defs>
          <rect width="300" height="375" fill="#f1f5ff" />
          <g class="pos-cols">
            <rect x="0" y="0" width="100" height="215" fill="url(#pos-col)" />
            <rect x="100" y="0" width="100" height="215" fill="url(#pos-col)" opacity=".86" />
            <rect x="200" y="0" width="100" height="215" fill="url(#pos-col)" opacity=".72" />
          </g>
          <polygon
            class="pos-fold"
            fill="#f1f5ff"
            points="0,195 100,135 100,190 200,130 200,185 300,125 300,375 0,375"
          />
        </svg>
        <div class="pos-bottom">
          <h3>Enrol learners easily. Ask your AI agent to add people and send invites all at once.</h3>
          <span class="pos-tag solid">Enrol learners</span>
        </div>
        <div class="pos-foot dark"><span>add_course_member</span><span>classroomio.com</span></div>
      </article>

      <article class="pos pos-c" data-rv style="--rv:2">
        <svg class="pos-art" viewBox="0 0 300 375" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="pos-sky-c" x1="0" y1="0" x2="0" y2="1"
              ><stop offset="0" stop-color="#0542cc" /><stop offset=".65" stop-color="#1c4fd6" /><stop
                offset="1"
                stop-color="#8fb0ff"
              /></linearGradient
            >
            <linearGradient id="pos-fold-c" x1="0" y1="0" x2="1" y2="1"
              ><stop offset="0" stop-color="#fff" /><stop offset=".6" stop-color="#e3ebff" /><stop
                offset="1"
                stop-color="#8fb0ff"
              /></linearGradient
            >
          </defs>
          <rect width="300" height="375" fill="url(#pos-sky-c)" />
          <polygon class="pos-fold" fill="url(#pos-fold-c)" points="0,330 122,222 122,300 300,196 300,375 0,375" />
        </svg>
        <div class="pos-top">
          <h3>
            Track your learners using AI. Get useful information on the state of each learner, their completion rate and
            more.
          </h3>
          <span class="pos-tag">Track your learners</span>
        </div>
        <div class="pos-foot"><span>get_student_analytics</span><span>classroomio.com</span></div>
      </article>
    </div>

    <div class="pos-cta" data-rv style="--rv:3">
      <a class="btn btn-blue btn-lg" href="#connect">Connect your agent</a>
    </div>
  </section>

  <section class="ag-ops" id="ops" aria-labelledby="ops-title">
    <div class="ag-head">
      <h2 class="ag-h2" id="ops-title" data-rv>Intelligence <span class="tone">and insights.</span></h2>
      <p class="ag-sub" data-rv style="--rv:1">
        Understand learner activity, course progress, and completion trends. Ask your AI agent a question and get the
        insights you need without digging through dashboards.
      </p>
    </div>

    <div class="ops-board" id="ops-board">
      <div class="ops-col">
        <div class="ops-w ops-hi" style="--i:0;--fx:-60px;--fy:-40px;--fr:-6deg;--depth:-26">
          <img src="/home/images/av-f.jpg" alt="" />
          <div class="ops-hi-pill">
            <b>Hi, Dami</b>
            <span><em id="ops-done">0</em> questions answered by your agent today</span>
            <i class="ops-kebab" aria-hidden="true"><i></i><i></i><i></i></i>
          </div>
        </div>

        <div class="ops-w ops-list" style="--i:1;--fx:-80px;--fy:60px;--fr:4deg;--depth:14">
          <div class="ops-w-head">
            <span class="ops-ic" aria-hidden="true"
              ><svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg></span
            >
            <div>
              <b>Who hasn't finished Product Onboarding?</b><span class="ops-mono">list_course_analytics_students</span>
            </div>
            <button class="ops-go" type="button" id="ops-refresh" aria-label="Run the report again"
              ><svg viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8" /></svg></button
            >
          </div>
          <ul class="ops-rows" id="ops-rows">
            <li style="--r:0">
              <button type="button" aria-pressed="false"
                ><img src="/home/images/av-e.jpg" alt="" /><span class="ops-who"
                  ><b>Chidi Obi</b><span class="ops-prog"><i style="--p:60%"></i><em>60%</em></span></span
                ><span class="ops-pill ok">On track</span></button
              >
            </li>
            <li class="late" style="--r:1">
              <button type="button" aria-pressed="false"
                ><img src="/home/images/av-b.jpg" alt="" /><span class="ops-who"
                  ><b>Tomi Bello</b><span class="ops-prog"><i style="--p:45%"></i><em>45%</em></span></span
                ><span class="ops-pill risk">Overdue</span><span class="ops-act">Remind</span></button
              >
            </li>
            <li style="--r:2">
              <button type="button" aria-pressed="false"
                ><img src="/home/images/av-d.jpg" alt="" /><span class="ops-who"
                  ><b>Kemi Ade</b><span class="ops-prog"><i style="--p:0%"></i><em>0%</em></span></span
                ><span class="ops-pill idle">Not started</span><span class="ops-act">Remind</span></button
              >
            </li>
            <li style="--r:3">
              <button type="button" aria-pressed="false"
                ><img src="/home/images/av-c.jpg" alt="" /><span class="ops-who"
                  ><b>Jide Musa</b><span class="ops-prog"><i style="--p:20%"></i><em>20%</em></span></span
                ><span class="ops-pill ok">On track</span></button
              >
            </li>
          </ul>
          <p class="ops-foot">
            <span class="ops-lbl">Learner activity</span> See which customers are stuck from one question. Click an overdue
            or not-started customer to send a reminder.
          </p>
        </div>
      </div>

      <div class="ops-col">
        <div class="ops-w ops-gauge" style="--i:2;--fx:70px;--fy:-50px;--fr:5deg;--depth:-14">
          <div class="ops-w-head">
            <span class="ops-ic" aria-hidden="true"
              ><svg viewBox="0 0 24 24"
                ><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.2" /></svg
              ></span
            >
            <div>
              <b id="ops-g-name">Product Onboarding cohort</b>
            </div>
            <button class="ops-toggle" type="button" id="ops-auto" role="switch" aria-checked="true"
              ><span>Auto-remind</span><i aria-hidden="true"
                ><svg viewBox="0 0 24 24"><path d="M12 3v8M6.4 6.6a8 8 0 1 0 11.2 0" /></svg></i
              ></button
            >
          </div>
          <span class="ops-due"
            ><svg viewBox="0 0 24 24" aria-hidden="true"
              ><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2M9 2h6" /></svg
            ><b id="ops-g-due">Due in 12 days</b></span
          >
          <div class="ops-dial">
            <svg class="ops-ticks" id="ops-ticks" viewBox="0 0 320 180" aria-hidden="true"></svg>
            <div class="ops-read"><b id="ops-g-pct">0%</b><span id="ops-g-sub">on track · target 80%</span></div>
            <span class="ops-min" aria-hidden="true">0%</span><span class="ops-max" aria-hidden="true">100%</span>
            <p class="ops-toast" id="ops-toast" role="status"></p>
          </div>
          <div class="ops-tabs" role="tablist" aria-label="Cohort">
            <button type="button" role="tab" aria-selected="true" data-g="0">Onboarding</button>
            <button type="button" role="tab" aria-selected="false" data-g="1">Training</button>
            <button type="button" role="tab" aria-selected="false" data-g="2">Certification</button>
          </div>
          <p class="ops-foot">
            <span class="ops-lbl">Course progress</span> See how every cohort is tracking against its goal, then nudge anyone
            behind.
          </p>
        </div>

        <div class="ops-w ops-scenes" style="--i:3;--fx:80px;--fy:70px;--fr:-4deg;--depth:24">
          <div class="ops-tiles">
            <button class="ops-tile on" type="button" aria-pressed="true" data-t="0">
              <span class="ops-tile-ic" aria-hidden="true"
                ><svg viewBox="0 0 24 24"><path d="M3 17l6-6 4 4 8-8M15 7h6v6" /></svg></span
              >
              <i class="ops-dots2" aria-hidden="true"><i></i><i></i></i>
              <b>Completion trends</b>
              <span class="ops-type" data-text="Up 8% this month">Up 8% this month</span>
              <em class="ops-mono">get_course_analytics</em>
            </button>
            <button class="ops-tile" type="button" aria-pressed="false" data-t="1">
              <span class="ops-tile-ic" aria-hidden="true"
                ><svg viewBox="0 0 24 24"
                  ><circle cx="9" cy="8" r="3.5" /><path
                    d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 5.2a3.3 3.3 0 0 1 0 6M18 14.4c2 .8 3.5 2.6 3.5 5.6"
                  /></svg
                ></span
              >
              <i class="ops-dots2" aria-hidden="true"><i></i><i></i></i>
              <b>Learner activity</b>
              <span class="ops-swatch"><i></i>214 active this week</span>
              <em class="ops-mono">get_student_analytics</em>
            </button>
          </div>
          <div class="ops-more">
            <span class="ops-plus" aria-hidden="true"
              ><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></svg></span
            >
            <span class="ops-more-txt"><b>Ask anything</b><em>Activity, progress and completion, plus more</em></span>
            <button class="ops-see" type="button" id="ops-see" aria-expanded="false" aria-controls="ops-extra"
              >See all</button
            >
          </div>
          <ul class="ops-extra" id="ops-extra" hidden>
            <li style="--c:0">Completion rates</li>
            <li style="--c:1">Learner activity</li>
            <li style="--c:2">Overdue learners</li>
            <li style="--c:3">Cohort goals</li>
            <li style="--c:4">Course progress</li>
            <li style="--c:5">Exercise marks</li>
            <li style="--c:6">Compliance</li>
            <li style="--c:7">Course marketing</li>
            <li style="--c:8">Academy overview</li>
          </ul>
        </div>
      </div>
    </div>
  </section>

  <section class="hw" id="connect" aria-labelledby="steps-title">
    <div class="hw-card">
      <div class="hw-head">
        <span class="hw-eyebrow" data-rv>Simple steps</span>
        <h2 class="hw-h2" id="steps-title" data-rv style="--rv:1">How it works</h2>
        <p class="hw-sub" data-rv style="--rv:2">
          Connect your AI assistant in three easy steps. No technical skills needed.
        </p>
      </div>

      <div class="hw-grid" id="hw">
        <div class="hw-visual" data-rv style="--rv:1">
          <div class="hw-photo"><img src="/home/images/how-it-works-host.jpg" alt="" /></div>
          <span class="hw-pill" id="hw-pill">Connect your assistant</span>
          <div class="hw-float">
            <div class="hw-panel on" data-p="0">
              <b class="hw-pt">Connect your assistant</b>
              <div class="ag-code">
                <div class="ag-code-tabs" role="tablist" aria-label="Client">
                  <button type="button" role="tab" aria-selected="true" data-k="claude">Claude Code</button>
                  <button type="button" role="tab" aria-selected="false" data-k="codex">Codex</button>
                  <button type="button" role="tab" aria-selected="false" data-k="cursor">Cursor</button>
                </div>
                <pre id="ag-code-pre"></pre>
                <button class="ag-copy" type="button" id="ag-copy">Copy</button>
              </div>
            </div>
            <div class="hw-panel" data-p="1">
              <img class="hw-logo" src="/home/images/logo.svg" alt="" />
              <b class="hw-pt">Your AI assistant wants to access Acme Academy</b>
              <span class="hw-ps">See your courses, groups and results</span>
              <div class="hw-btns"><em>Cancel</em><em class="ok">Approve</em></div>
            </div>
            <div class="hw-panel" data-p="2">
              <b class="hw-pt">Start working with your academy</b>
              <div class="hw-ask">
                <span>Which courses need updating?</span><svg viewBox="0 0 16 16" aria-hidden="true"
                  ><path
                    d="M2 8l12-5-5 12-2-5z"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.3"
                    stroke-linejoin="round"
                  /></svg
                >
              </div>
              <span class="hw-ps">Your assistant looks at your academy and answers in plain English.</span>
            </div>
          </div>
        </div>

        <ol class="hw-steps" data-rv style="--rv:2">
          <li class="on" tabindex="0" data-s="0">
            <span class="hw-ic"
              ><svg viewBox="0 0 24 24" aria-hidden="true"
                ><path
                  d="M4 7h16M4 12h16M4 17h10"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.7"
                  stroke-linecap="round"
                /></svg
              ></span
            >
            <div>
              <h3><span class="hw-num">01.</span> Connect your assistant</h3>
              <p>
                Copy a single line and paste it into your AI assistant, whether you're using Claude, Codex or Cursor.
                This gives it the information it needs to connect to your ClassroomIO academy.
              </p>
            </div>
          </li>
          <li tabindex="0" data-s="1">
            <span class="hw-ic"
              ><svg viewBox="0 0 24 24" aria-hidden="true"
                ><path
                  d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z M9 12l2.2 2.2L15.5 10"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.7"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                /></svg
              ></span
            >
            <div>
              <h3><span class="hw-num">02.</span> Approve the connection</h3>
              <p>
                Sign in to ClassroomIO, select your academy and approve the connection. Your assistant will be connected
                to your academy with the permissions you authorize.
              </p>
            </div>
          </li>
          <li tabindex="0" data-s="2">
            <span class="hw-ic"
              ><svg viewBox="0 0 24 24" aria-hidden="true"
                ><path
                  d="M5 6h14v10H9l-4 3z"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.7"
                  stroke-linejoin="round"
                /></svg
              ></span
            >
            <div>
              <h3><span class="hw-num">03.</span> Start working with your academy</h3>
              <p>
                Ask your assistant about courses, learners, groups or results. You can also use it to take actions in
                your academy, based on the access you've granted.
              </p>
            </div>
          </li>
        </ol>
      </div>

      <div class="ag-ctas center" data-rv>
        <a class="btn btn-blue btn-lg" href="https://classroomio.com/signup">Get started</a>
      </div>
    </div>
  </section>

  <section class="fx" id="create" aria-label="Ready to help customers get more from your product?">
    <div class="fx-copy">
      <h2 class="h2" data-rv>
        Ready to help<br /> customers get more<br /> <span class="tone">from your product?</span>
      </h2>
      <p class="sub" data-rv style="--rv:1">Start free, or talk to us if you want a hand setting things up.</p>
      <div class="fx-ctas" data-rv style="--rv:2">
        <a class="btn btn-blue btn-lg" href="https://classroomio.com/signup">Start for free</a><a
          class="btn btn-line btn-lg"
          href="https://cal.com/classroomio/demo">Book a demo</a
        >
      </div>
    </div>
    <div
      class="fx-stage"
      id="fx-stage"
      role="img"
      aria-label="Documents, videos, slides, images, SCORM packages and AI agents flowing into ClassroomIO and coming out as a course plan, lessons and quizzes, a branded academy and certificates"
    >
      <svg class="fx-svg" id="fx-svg" aria-hidden="true"></svg>
      <span class="fx-tip" id="fx-tip"></span>
    </div>
  </section>

  <section class="ab-sec" id="story" aria-label="Customer stories">
    <h2 class="h2 story-h" data-rv>Meet the companies using <span class="tone">ClassroomIO.</span></h2>
    <div class="ts" id="ts" data-rv>
      <div class="ts-tabs" role="tablist" aria-label="Customer stories">
        <button class="ts-tab on" role="tab" aria-selected="true"
          ><img class="mono" src="/home/images/sensorhubb-logo.png" alt="SensorHubb" /><i></i></button
        >
        <button class="ts-tab" role="tab" aria-selected="false"
          ><img
            src="https://quickeasy.business/wp-content/uploads/elementor/thumbs/QEBS-Logo-scaled-rpo4xlet0k5vfquff4ut3hpo08ojhrufsyof1wjofc.png"
            alt="QuickEasy Business Systems"
          /><i></i></button
        >
        <button class="ts-tab" role="tab" aria-selected="false"><span>dBlocked · Web3 boot camp</span><i></i></button>
        <button class="ts-tab" role="tab" aria-selected="false"><span>Dr Ozzy · Academic programs</span><i></i></button>
      </div>

      <div class="ts-slides">
        <div class="ts-slide on">
          <div class="ts-card">
            <div class="ts-photo">
              <img src="/home/images/sensorhubb-poster.webp" alt="Andrew Bedell of SensorHubb" />
              <span class="play" aria-hidden="true"></span>
              <span class="story-len">Customer story · 1:39</span>
            </div>
            <div class="ts-body">
              <blockquote>
                “I think my favorite part of using ClassroomIO, however, has been the extremely professional and prompt
                response from their team.”
              </blockquote>
              <div class="ts-meta">
                <span class="ts-chip"><b>Andrew Bedell</b> · Strategy and Operations Intern</span>
                <span class="ts-chip ts-logo"
                  ><img class="mono" src="/home/images/sensorhubb-logo.png" alt="SensorHubb" /></span
                >
                <a
                  class="ts-link"
                  href="https://assets.cdn.clsrio.com/www/home/andrew-bedell-sensorhubb-website.mp4"
                  target="_blank"
                  rel="noopener">Watch the story <span>›</span></a
                >
              </div>
            </div>
          </div>
          <div class="ts-stats">
            <div><b>5 stars</b><span>What Andrew would give ClassroomIO</span></div>
            <div><b>Recommended</b><span>For any SaaS platform that trains its customers</span></div>
            <div><b>Self-paced</b><span>Customer training that teaches SensorHubb customers the product</span></div>
          </div>
        </div>

        <div class="ts-slide">
          <div class="ts-card">
            <div class="ts-photo ts-portrait"><img src="/home/images/jody.webp" alt="Jody Segers" /></div>
            <div class="ts-body">
              <blockquote>
                “We love it because it helps us get training material out to clients, while clients can also monitor
                progress of their staff.”
              </blockquote>
              <div class="ts-meta">
                <span class="ts-chip"><b>Jody Segers</b> · MD, QuickEasy Business Systems</span>
                <span class="ts-chip ts-logo"
                  ><img
                    src="https://quickeasy.business/wp-content/uploads/elementor/thumbs/QEBS-Logo-scaled-rpo4xlet0k5vfquff4ut3hpo08ojhrufsyof1wjofc.png"
                    alt="QuickEasy Business Systems"
                  /></span
                >
              </div>
            </div>
          </div>
          <div class="ts-stats">
            <div><b>Paid and free</b><span>Training classes set up for their clients</span></div>
            <div><b>Staff progress</b><span>Clients follow how their own teams are doing</span></div>
            <div><b>Customised</b><span>ClassroomIO tailored to their needs with our team</span></div>
          </div>
        </div>

        <div class="ts-slide">
          <div class="ts-card">
            <div class="ts-photo">
              <img
                src="https://assets.cdn.clsrio.com/blog/pranav-web3-bootcamp-hit-100students.png"
                alt="Pranav Singhal's Web3 boot camp on ClassroomIO"
              />
            </div>
            <div class="ts-body">
              <blockquote>
                “ClassroomIO really helped me bootstrap my program. The dashboard is extremely intuitive. I could
                navigate most of it without any help.”
              </blockquote>
              <div class="ts-meta">
                <span class="ts-chip"><b>Pranav Singhal</b> · Web3 instructor, dBlocked</span>
                <a class="ts-link" href="https://classroomio.com/blog/pranav-hits-100-students"
                  >Read the story <span>›</span></a
                >
              </div>
            </div>
          </div>
          <div class="ts-stats">
            <div><b>100+</b><span>Students in his Web3 boot camp</span></div>
            <div><b>One flat plan</b><span>Instead of paying for a site template and plugins</span></div>
            <div><b>Self-serve</b><span>Found his way around the dashboard without support</span></div>
          </div>
        </div>

        <div class="ts-slide">
          <div class="ts-card">
            <div class="ts-photo ts-portrait"><img src="/home/images/drozzy.webp" alt="Dr Ozzy" /></div>
            <div class="ts-body">
              <blockquote>
                “ClassroomIO helps me focus on the learning experience rather than getting caught up in a complicated
                platform.”
              </blockquote>
              <div class="ts-meta">
                <span class="ts-chip"><b>Dr Ozzy</b> · Academic Programs Coordinator</span>
              </div>
            </div>
          </div>
          <div class="ts-stats">
            <div><b>Fast</b><span>And user friendly, in Dr Ozzy's words</span></div>
            <div><b>Recommended</b><span>To friends and colleagues who deliver courses</span></div>
            <div><b>Learner first</b><span>Time goes into the learning, not the platform</span></div>
          </div>
        </div>
      </div>
    </div>
  </section>
</main>
