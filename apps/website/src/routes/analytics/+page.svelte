<script lang="ts">
  import { onMount } from 'svelte';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import StoryCarousel from '$lib/components/homepage/story-carousel.svelte';
  import CtaSection from '$lib/components/homepage/cta-section.svelte';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';
  import CompaniesStrip from '$lib/components/homepage/companies-strip.svelte';

  onMount(() => loadPrototypeScripts(['/home/kit.js', '/home/stories.js', '/home/flow.js']));
</script>

<PrototypeHead
  title="ClassroomIO Analytics"
  description="Marketing, cohort and course analytics: see who finds your courses, who is falling behind and where learners stop."
  stylesheets={['/home/kit.css']}
/>

<main id="top" class="kit">
  <section class="hx-split" data-hero aria-labelledby="hero-title">
    <div class="hx-split-in">
      <div class="hx-split-copy">
        <span class="k-pill k-fade" style="--d:0"><b>Analytics</b>Marketing, cohort and course</span>
        <h1 class="k-title" id="hero-title">
          <span class="ln"><span>Your academy’s performance,</span></span>
          <span class="ln"
            ><span
              ><span class="k-dots" aria-hidden="true"
                ><i><svg viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8" /></svg></i><i
                  ><svg viewBox="0 0 24 24"><path d="M17 7L7 17M15 17H7V9" /></svg></i
                ></span
              >all in one view.</span
            ></span
          >
        </h1>
        <p class="k-sub k-fade" style="--d:1">
          From the first visit to the final enrollment, understand how people interact with your academy and discover
          opportunities to grow.
        </p>
        <div class="k-ctas k-fade" style="--d:2">
          <a class="btn btn-blue btn-lg" href="https://classroomio.com/signup">Start for free</a><a
            class="btn btn-line btn-lg"
            href="#views">See the three views ↓</a
          >
        </div>
      </div>
      <div class="kchart" id="chart" data-hero>
        <div class="chart-top">
          <div>
            <p class="chart-num">4,812</p>
            <p class="chart-lab">Landing views in the last 90 days</p>
          </div>
          <button class="chart-period" type="button">Period: <b>90 days</b> <span aria-hidden="true">⌄</span></button>
        </div>
        <div class="chart-chips" role="tablist" aria-label="Analytics view">
          <button type="button" class="on">Marketing</button><button type="button">Cohort</button><button type="button"
            >Course</button
          >
        </div>
        <div class="chart-plot">
          <div class="chart-bars">
            <i class="chart-bar" style="--i:0"></i><i class="chart-bar" style="--i:1"></i><i
              class="chart-bar"
              style="--i:2"
            ></i><i class="chart-bar" style="--i:3"></i><i class="chart-bar" style="--i:4"></i><i
              class="chart-bar"
              style="--i:5"
            ></i><i class="chart-bar" style="--i:6"></i><i class="chart-bar" style="--i:7"></i><i
              class="chart-bar"
              style="--i:8"
            ></i><i class="chart-bar" style="--i:9"></i><i class="chart-bar" style="--i:10"></i><i
              class="chart-bar"
              style="--i:11"
            ></i>
          </div>
          <div class="chart-x">
            <span></span><span></span><span></span><span></span><span></span><span></span><span></span><span
            ></span><span></span><span></span><span></span><span></span>
          </div>
          <div class="chart-tip" aria-live="polite">
            <small></small><strong></strong>
            <ul></ul>
          </div>
        </div>
      </div>
    </div>
    <script type="application/json" id="chart-data">
      [
        {
          "total": "4,812",
          "label": "Landing views in the last 90 days",
          "period": "90 days",
          "x": ["W1", "W2", "W3", "W4", "W5", "W6", "W7", "W8", "W9", "W10", "W11", "W12"],
          "tipLabel": "Landing views",
          "focus": 7,
          "bars": [28, 34, 30, 44, 40, 52, 48, 78, 58, 62, 54, 66],
          "ghost": [46, 52, 50, 64, 58, 70, 66, 92, 76, 80, 72, 84],
          "points": [
            {
              "value": "182",
              "rows": [
                ["80", "Course page views"],
                ["22", "Enrollments"],
                ["8", "Completions"]
              ]
            },
            {
              "value": "221",
              "rows": [
                ["97", "Course page views"],
                ["27", "Enrollments"],
                ["10", "Completions"]
              ]
            },
            {
              "value": "196",
              "rows": [
                ["86", "Course page views"],
                ["24", "Enrollments"],
                ["9", "Completions"]
              ]
            },
            {
              "value": "286",
              "rows": [
                ["126", "Course page views"],
                ["34", "Enrollments"],
                ["13", "Completions"]
              ]
            },
            {
              "value": "260",
              "rows": [
                ["114", "Course page views"],
                ["31", "Enrollments"],
                ["12", "Completions"]
              ]
            },
            {
              "value": "338",
              "rows": [
                ["149", "Course page views"],
                ["41", "Enrollments"],
                ["15", "Completions"]
              ]
            },
            {
              "value": "312",
              "rows": [
                ["137", "Course page views"],
                ["37", "Enrollments"],
                ["14", "Completions"]
              ]
            },
            {
              "value": "512",
              "rows": [
                ["225", "Course page views"],
                ["61", "Enrollments"],
                ["23", "Completions"]
              ]
            },
            {
              "value": "377",
              "rows": [
                ["166", "Course page views"],
                ["45", "Enrollments"],
                ["17", "Completions"]
              ]
            },
            {
              "value": "402",
              "rows": [
                ["177", "Course page views"],
                ["48", "Enrollments"],
                ["18", "Completions"]
              ]
            },
            {
              "value": "351",
              "rows": [
                ["154", "Course page views"],
                ["42", "Enrollments"],
                ["16", "Completions"]
              ]
            },
            {
              "value": "428",
              "rows": [
                ["188", "Course page views"],
                ["51", "Enrollments"],
                ["19", "Completions"]
              ]
            }
          ]
        },
        {
          "total": "78%",
          "label": "Average progress, Sales onboarding cohort",
          "period": "30 days",
          "x": ["2", "5", "7", "10", "12", "15", "17", "20", "22", "25", "27", "30"],
          "tipLabel": "Logged in",
          "focus": 4,
          "bars": [52, 60, 48, 70, 84, 62, 58, 74, 66, 80, 72, 64],
          "ghost": [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100],
          "points": [
            {
              "value": "25 of 48",
              "rows": [
                ["3", "Overdue on a goal"],
                ["5", "At risk"],
                ["12", "Completed"]
              ]
            },
            {
              "value": "29 of 48",
              "rows": [
                ["3", "Overdue on a goal"],
                ["5", "At risk"],
                ["12", "Completed"]
              ]
            },
            {
              "value": "23 of 48",
              "rows": [
                ["3", "Overdue on a goal"],
                ["5", "At risk"],
                ["12", "Completed"]
              ]
            },
            {
              "value": "34 of 48",
              "rows": [
                ["3", "Overdue on a goal"],
                ["5", "At risk"],
                ["12", "Completed"]
              ]
            },
            {
              "value": "41 of 48",
              "rows": [
                ["3", "Overdue on a goal"],
                ["5", "At risk"],
                ["12", "Completed"]
              ]
            },
            {
              "value": "30 of 48",
              "rows": [
                ["3", "Overdue on a goal"],
                ["5", "At risk"],
                ["12", "Completed"]
              ]
            },
            {
              "value": "28 of 48",
              "rows": [
                ["3", "Overdue on a goal"],
                ["5", "At risk"],
                ["12", "Completed"]
              ]
            },
            {
              "value": "36 of 48",
              "rows": [
                ["3", "Overdue on a goal"],
                ["5", "At risk"],
                ["12", "Completed"]
              ]
            },
            {
              "value": "32 of 48",
              "rows": [
                ["3", "Overdue on a goal"],
                ["5", "At risk"],
                ["12", "Completed"]
              ]
            },
            {
              "value": "38 of 48",
              "rows": [
                ["3", "Overdue on a goal"],
                ["5", "At risk"],
                ["12", "Completed"]
              ]
            },
            {
              "value": "35 of 48",
              "rows": [
                ["3", "Overdue on a goal"],
                ["5", "At risk"],
                ["12", "Completed"]
              ]
            },
            {
              "value": "31 of 48",
              "rows": [
                ["3", "Overdue on a goal"],
                ["5", "At risk"],
                ["12", "Completed"]
              ]
            }
          ]
        },
        {
          "total": "64%",
          "label": "Completion rate, Product basics",
          "period": "All time",
          "x": ["L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8", "L9", "L10", "L11", "L12"],
          "tipLabel": "Finished this lesson",
          "focus": 6,
          "bars": [100, 96, 93, 90, 88, 86, 68, 66, 65, 64, 64, 64],
          "ghost": [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100],
          "points": [
            {
              "value": "100%",
              "rows": [
                ["Lesson 1", "Lesson completion"],
                ["71%", "Average grade"],
                ["5.5 days", "Median time to finish"]
              ]
            },
            {
              "value": "96%",
              "rows": [
                ["Lesson 2", "Lesson completion"],
                ["71%", "Average grade"],
                ["5.5 days", "Median time to finish"]
              ]
            },
            {
              "value": "93%",
              "rows": [
                ["Lesson 3", "Lesson completion"],
                ["71%", "Average grade"],
                ["5.5 days", "Median time to finish"]
              ]
            },
            {
              "value": "90%",
              "rows": [
                ["Lesson 4", "Lesson completion"],
                ["71%", "Average grade"],
                ["5.5 days", "Median time to finish"]
              ]
            },
            {
              "value": "88%",
              "rows": [
                ["Lesson 5", "Lesson completion"],
                ["71%", "Average grade"],
                ["5.5 days", "Median time to finish"]
              ]
            },
            {
              "value": "86%",
              "rows": [
                ["Lesson 6", "Lesson completion"],
                ["71%", "Average grade"],
                ["5.5 days", "Median time to finish"]
              ]
            },
            {
              "value": "68%",
              "rows": [
                ["Lesson 7", "Biggest drop: 18 points"],
                ["71%", "Average grade"],
                ["5.5 days", "Median time to finish"]
              ]
            },
            {
              "value": "66%",
              "rows": [
                ["Lesson 8", "Lesson completion"],
                ["71%", "Average grade"],
                ["5.5 days", "Median time to finish"]
              ]
            },
            {
              "value": "65%",
              "rows": [
                ["Lesson 9", "Lesson completion"],
                ["71%", "Average grade"],
                ["5.5 days", "Median time to finish"]
              ]
            },
            {
              "value": "64%",
              "rows": [
                ["Lesson 10", "Lesson completion"],
                ["71%", "Average grade"],
                ["5.5 days", "Median time to finish"]
              ]
            },
            {
              "value": "64%",
              "rows": [
                ["Lesson 11", "Lesson completion"],
                ["71%", "Average grade"],
                ["5.5 days", "Median time to finish"]
              ]
            },
            {
              "value": "64%",
              "rows": [
                ["Lesson 12", "Lesson completion"],
                ["71%", "Average grade"],
                ["5.5 days", "Median time to finish"]
              ]
            }
          ]
        }
      ]
    </script>
  </section>

  <CompaniesStrip />

  <section class="fc-sec" id="views" aria-label="Three kinds of analytics">
    <article class="fc" data-rv>
      <div class="fc-media" style="--op:50% 35%">
        <img
          class="fc-bg"
          src="/home/images/team-laptop-talk.jpg"
          alt="Two ClassroomIO team members looking at a laptop together"
        />
        <div class="g g-top">
          <div class="g-kpis">
            <div><b data-count="4812" data-suffix="">0</b><span>Landing views</span></div>
            <div><b data-count="3140" data-suffix="">0</b><span>Unique visitors</span></div>
            <div><b data-count="286" data-suffix="">0</b><span>Enrollments</span></div>
          </div>
        </div>
        <div class="g g-bot g-solid">
          <div class="g-head"><b>Enrollment funnel</b><span>Last 90 days</span></div>
          <div class="g-funnel">
            <div><span>Landing views</span><i style="--w:100;--i:0"></i><em>4,812</em></div>
            <div><span>Course page views</span><i style="--w:44;--i:1"></i><em>2,117</em></div>
            <div><span>Enrollments</span><i style="--w:13;--i:2"></i><em>286</em></div>
            <div><span>Completions</span><i style="--w:5;--i:3"></i><em>112</em></div>
          </div>
        </div>
      </div>
      <div class="fc-body">
        <span class="fc-pill">Marketing analytics</span>
        <h3 class="fc-h">Understand your academy’s growth.</h3>
        <p class="fc-p">
          Get a clearer picture of who visits your academy, what they’re interested in, and how visitors turn into
          learners. See where they come from, which courses they look at most, and how many go on to enroll and finish.
        </p>
        <div class="fc-feat">
          <span class="fc-feat-l">Features:</span>
          <ul>
            <li>Landing views</li>
            <li>Unique visitors</li>
            <li>Enrollment funnel</li>
            <li>Top courses</li>
            <li>Course types</li>
            <li>Top countries</li>
          </ul>
        </div>
      </div>
    </article>
    <article class="fc fc-rev" data-rv>
      <div class="fc-media" style="--op:50% 40%">
        <img class="fc-bg" src="/home/images/team-meeting.jpg" alt="The ClassroomIO team in a meeting" />
        <div class="g g-top">
          <div class="g-kpis">
            <div><b data-count="31" data-suffix="">0</b><span>Logged in today</span></div>
            <div><b data-count="78" data-suffix="%">0%</b><span>Avg progress</span></div>
            <div><b data-count="84" data-suffix="%">0%</b><span>Avg score</span></div>
          </div>
        </div>
        <div class="g g-bot g-solid">
          <div class="g-head"><b>Sales onboarding</b><span>48 students</span></div>
          <div class="g-status">
            <div class="g-seg">
              <i style="--f:12;--c:#16a34a;--i:0"></i><i style="--f:22;--c:#0542cc;--i:1"></i><i
                style="--f:9;--c:#f59e0b;--i:2"
              ></i><i style="--f:5;--c:#e11d48;--i:3"></i>
            </div>
            <div class="g-legend">
              <span style="--c:#16a34a">Completed <b>12</b></span><span style="--c:#0542cc">On track <b>22</b></span
              ><span style="--c:#f59e0b">Lagging <b>9</b></span><span style="--c:#e11d48">At risk <b>5</b></span>
            </div>
            <div class="g-act">
              <span>5 overdue on “Finish setup by Friday”</span><button type="button" data-remind="Reminders sent"
                >Remind all</button
              >
            </div>
          </div>
        </div>
      </div>
      <div class="fc-body">
        <span class="fc-pill green">Cohort analytics</span>
        <h3 class="fc-h">Manage cohorts with more clarity.</h3>
        <p class="fc-p">
          See how learners are engaging with their courses, identify progress trends, and get the visibility you need to
          manage your cohorts better.
        </p>
        <div class="fc-feat">
          <span class="fc-feat-l">Features:</span>
          <ul>
            <li>At-risk students</li>
            <li>Overdue goals</li>
            <li>Remind all</li>
            <li>Students table</li>
            <li>CSV export</li>
          </ul>
        </div>
      </div>
    </article>
    <article class="fc" data-rv>
      <div class="fc-media" style="--op:30% 40%">
        <img class="fc-bg" src="/home/images/team-office-laptop.jpg" alt="A woman working on a laptop in an office" />
        <div class="g g-top">
          <div class="g-kpis">
            <div><b data-count="312" data-suffix="">0</b><span>Enrolled</span></div>
            <div><b data-count="64" data-suffix="%">0%</b><span>Completion</span></div>
            <div><b data-count="81" data-suffix="%">0%</b><span>Pass rate</span></div>
          </div>
        </div>
        <div class="g g-bot g-solid">
          <div class="g-head"><b>Lesson completion</b><span>Product basics</span></div>
          <div class="g-drop">
            <i style="--h:100;--i:0"></i><i style="--h:94;--i:1"></i><i style="--h:89;--i:2"></i><i style="--h:85;--i:3"
            ></i><i style="--h:81;--i:4"></i><i style="--h:77;--i:5"></i><i
              style="--h:50;--i:6"
              class="mark"
              data-l="Biggest drop"
            ></i><i style="--h:47;--i:7"></i><i style="--h:45;--i:8"></i><i style="--h:44;--i:9"></i>
          </div>
          <div class="g-dropx">
            <span>L1</span><span>L2</span><span>L3</span><span>L4</span><span>L5</span><span>L6</span><span>L7</span
            ><span>L8</span><span>L9</span><span>L10</span>
          </div>
        </div>
      </div>
      <div class="fc-body">
        <span class="fc-pill violet">Course analytics</span>
        <h3 class="fc-h">Get a clearer picture of learning progress.</h3>
        <p class="fc-p">
          Monitor enrollments, completion rates, learner grades, and assessment results. See how your courses are
          performing, all in one place.
        </p>
        <div class="fc-feat">
          <span class="fc-feat-l">Features:</span>
          <ul>
            <li>Completion rate</li>
            <li>Lesson drop-off</li>
            <li>Hardest questions</li>
            <li>Score distribution</li>
            <li>CSV, Excel or PDF</li>
          </ul>
        </div>
        <a class="fc-btn" href="https://classroomio.com/signup"
          ><span>Start for free</span><svg viewBox="0 0 24 24" aria-hidden="true"
            ><path d="M5 12h14M13 6l6 6-6 6" /></svg
          ></a
        >
      </div>
    </article>
  </section>

  <StoryCarousel toneWord="ClassroomIO." />

  <CtaSection />
</main>
