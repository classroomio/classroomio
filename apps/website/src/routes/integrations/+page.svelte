<script lang="ts">
  import { onMount } from 'svelte';
  import { ZAPIER_LISTING_URL } from '@cio/utils/constants/zapier';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import StoryCarousel from '$lib/components/homepage/story-carousel.svelte';
  import CtaSection from '$lib/components/homepage/cta-section.svelte';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';
  import CompaniesStrip from '$lib/components/homepage/companies-strip.svelte';

  onMount(() => loadPrototypeScripts(['/home/kit.js', '/home/stories.js', '/home/flow.js']));
</script>

<PrototypeHead />

<main id="top" class="kit">
  <section class="hx-orbit" data-hero aria-labelledby="hero-title">
    <div class="korbit" data-orbit>
      <svg class="orbit-paths" aria-hidden="true"></svg>
      <button type="button" class="orbit-ic" data-ring="0" data-phase="0.02" data-name="Claude" style="--i:0"
        ><img src="/home/images/tools/claude-color.svg" alt="Claude" /></button
      >
      <button type="button" class="orbit-ic" data-ring="0" data-phase="0.19" data-name="Zoom" style="--i:1"
        ><img src="/home/images/tools/zoom.svg" alt="Zoom" /></button
      >
      <button type="button" class="orbit-ic" data-ring="0" data-phase="0.36" data-name="Okta" style="--i:2"
        ><img src="/home/images/tools/okta.svg" alt="Okta" /></button
      >
      <button type="button" class="orbit-ic" data-ring="0" data-phase="0.52" data-name="YouTube" style="--i:3"
        ><img src="/home/images/tools/youtube.svg" alt="YouTube" /></button
      >
      <button type="button" class="orbit-ic" data-ring="0" data-phase="0.69" data-name="Notion" style="--i:4"
        ><img src="/home/images/tools/notion.svg" alt="Notion" /></button
      >
      <button type="button" class="orbit-ic" data-ring="0" data-phase="0.86" data-name="Zapier" style="--i:12"
        ><img src="/home/images/tools/zapier.svg" alt="Zapier" /></button
      >
      <button type="button" class="orbit-ic" data-ring="1" data-phase="0.08" data-name="Cursor" style="--i:5"
        ><img src="/home/images/tools/cursor.svg" alt="Cursor" /></button
      >
      <button type="button" class="orbit-ic" data-ring="1" data-phase="0.22" data-name="Google Drive" style="--i:6"
        ><img src="/home/images/tools/googledrive.svg" alt="Google Drive" /></button
      >
      <button type="button" class="orbit-ic" data-ring="1" data-phase="0.36" data-name="Codex" style="--i:7"
        ><img src="/home/images/tools/codex-color.svg" alt="Codex" /></button
      >
      <button type="button" class="orbit-ic" data-ring="1" data-phase="0.5" data-name="Google Meet" style="--i:8"
        ><img src="/home/images/tools/googlemeet.svg" alt="Google Meet" /></button
      >
      <button type="button" class="orbit-ic" data-ring="1" data-phase="0.64" data-name="Auth0" style="--i:9"
        ><img src="/home/images/tools/auth0.svg" alt="Auth0" /></button
      >
      <button type="button" class="orbit-ic" data-ring="1" data-phase="0.78" data-name="Vimeo" style="--i:10"
        ><img src="/home/images/tools/vimeo.svg" alt="Vimeo" /></button
      >
      <button type="button" class="orbit-ic" data-ring="1" data-phase="0.92" data-name="Telegram" style="--i:11"
        ><img src="/home/images/tools/telegram.svg" alt="Telegram" /></button
      >
      <div class="orbit-copy">
        <span class="k-pill plain k-fade" style="--d:0">Webhooks · REST API · MCP · Single sign-on</span>
        <h1 class="k-title" id="hero-title">
          <span class="ln"><span>Connect ClassroomIO to your</span></span>
          <span class="ln"><span><span class="tone">CRM, AI tools and sign-in</span></span></span>
        </h1>
        <p class="k-sub k-fade" style="--d:1">
          Send course events to your CRM with webhooks. Let Claude or Cursor build courses for you. Sign learners in
          with Okta or straight from your own app.
        </p>
        <div class="k-ctas k-fade" style="--d:2">
          <a class="btn btn-blue btn-lg" href="https://classroomio.com/signup">Start for free</a><a
            class="btn btn-line btn-lg"
            href="#connect">See what connects ↓</a
          >
        </div>
      </div>
      <div class="stack k-fade" style="--d:3" aria-hidden="true">
        <div class="stack-n">
          <span class="ic"><img src="/home/images/logo.svg" alt="" /></span>
          <p><b>course.completed sent to your CRM</b><span>Amara finished Onboarding 101</span></p>
          <em>200 OK</em>
        </div>
        <div class="stack-n">
          <span class="ic"><img src="/home/images/tools/claude-color.svg" alt="" /></span>
          <p><b>Claude drafted 4 lessons</b><span>Through the ClassroomIO MCP server</span></p>
          <em>Done</em>
        </div>
        <div class="stack-n">
          <span class="ic"><img src="/home/images/tools/okta.svg" alt="" /></span>
          <p><b>Daniel signed in with Okta</b><span>Single sign-on, no new password</span></p>
          <em>Live</em>
        </div>
        <div class="stack-n">
          <span class="ic"><img src="/home/images/tools/youtube.svg" alt="" /></span>
          <p><b>Video added to Lesson 3</b><span>Pasted from YouTube</span></p>
          <em>Saved</em>
        </div>
      </div>
    </div>
  </section>

  <!-- LOGOS -->
  <CompaniesStrip />

  <section class="fc-sec" id="connect" aria-label="What connects to ClassroomIO">
    <article class="fc" data-rv>
      <div class="fc-media" style="--op:50% 30%">
        <img class="fc-bg" src="/home/images/team-dev.jpg" alt="A ClassroomIO engineer smiling at his laptop" />
        <div class="g g-bot g-solid">
          <div class="g-head"><b>Claude</b><span>Connected over MCP</span></div>
          <div class="g-list" data-tick>
            <div class="g-li done"><i class="tick"></i><span>Created course: Partner basics</span></div>
            <div class="g-li"><i class="tick"></i><span>Added 5 lessons from the setup guide</span></div>
            <div class="g-li"><i class="tick"></i><span>Built a 10-question quiz</span></div>
            <div class="g-li"><i class="tick"></i><span>Invited 24 learners to Cohort 3</span></div>
          </div>
        </div>
      </div>
      <div class="fc-body">
        <span class="fc-pill violet">AI assistants</span>
        <h3 class="fc-h">Run your academy from Claude or Cursor.</h3>
        <p class="fc-p">
          Connect Claude, ChatGPT, Cursor or any MCP client that supports sign-in. Ask it to draft a course, add a quiz,
          invite a cohort or pull this week’s numbers, and it does the work inside your academy.
        </p>
        <div class="fc-feat">
          <span class="fc-feat-l">Features:</span>
          <ul>
            <li>Claude</li>
            <li>ChatGPT</li>
            <li>Cursor</li>
            <li>Codex</li>
            <li>OpenCode</li>
          </ul>
        </div>
      </div>
    </article>
    <article class="fc fc-rev" data-rv>
      <div class="fc-media" style="--op:50% 45%">
        <img class="fc-bg" src="/home/images/team-laptops.jpg" alt="ClassroomIO team members working on laptops" />
        <div class="g g-bot g-solid">
          <div class="g-head"><b>Webhook delivered</b><span>200 OK · 84 ms</span></div>
          <div class="g-code">
            <pre><u>POST</u> https://crm.northwind.io/hooks
&#123;
  "event": <em>"course.completed"</em>,
  "student": <em>"amara@acme.com"</em>,
  "course": <em>"Onboarding 101"</em>,
  "score": 92
&#125;</pre>
          </div>
        </div>
      </div>
      <div class="fc-body">
        <span class="fc-pill">Webhooks and API</span>
        <h3 class="fc-h">Tell your other tools when something happens.</h3>
        <p class="fc-p">
          Choose from about 25 events, like a new enrollment, a finished course or a certificate. ClassroomIO sends a
          signed message to your URL, retries if it fails and keeps a log you can replay. Point it at Zapier, Make or
          Slack to start an automation.
        </p>
        <div class="fc-feat">
          <span class="fc-feat-l">Features:</span>
          <ul>
            <li>Signed events</li>
            <li>Automatic retries</li>
            <li>Delivery log</li>
            <li>Zapier</li>
            <li>REST API</li>
          </ul>
        </div>
      </div>
    </article>
    <article class="fc" data-rv>
      <div class="fc-media" style="--op:50% 40%">
        <img
          class="fc-bg"
          src="https://images.unsplash.com/photo-1758518730037-a16581a040e8?auto=format&fit=crop&w=1400&q=72"
          alt="Business professionals in a meeting around a table"
        />
        <div class="g g-bot g-solid">
          <div class="g-head"><b>Zap: course finished</b><span>On</span></div>
          <div class="g-list" data-tick>
            <div class="g-li done">
              <i class="tick"></i><span>Course completed in ClassroomIO</span><em class="blue">Trigger</em>
            </div>
            <div class="g-li">
              <i class="tick"></i><span>Add a row in Google Sheets</span><em class="blue">Action</em>
            </div>
            <div class="g-li"><i class="tick"></i><span>Post a message in Slack</span><em class="blue">Action</em></div>
          </div>
        </div>
      </div>
      <div class="fc-body">
        <span class="fc-pill">Zapier</span>
        <h3 class="fc-h">Automate the rest of your work with Zapier.</h3>
        <p class="fc-p">
          Add ClassroomIO to a Zap and sign in with your admin account. When someone enrols, finishes a course or earns
          a certificate, Zapier can add them to a sheet, update your CRM or post in Slack, and Zaps can enrol, invite or
          update your students, with no code. Zapier is on Growth and above.
        </p>
        <div class="fc-feat">
          <span class="fc-feat-l">Features:</span>
          <ul>
            <li>Native Zapier app</li>
            <li>Instant triggers</li>
            <li>Enrollments</li>
            <li>Course completions</li>
            <li>Certificates</li>
            <li>No code</li>
          </ul>
        </div>
        <a class="fc-btn" href={ZAPIER_LISTING_URL} target="_blank" rel="noopener noreferrer"
          ><span>See ClassroomIO on Zapier</span><svg viewBox="0 0 24 24" aria-hidden="true"
            ><path d="M5 12h14M13 6l6 6-6 6" /></svg
          ></a
        >
      </div>
    </article>
    <article class="fc fc-rev" data-rv>
      <div class="fc-media" style="--op:50% 25%">
        <img class="fc-bg" src="/home/images/team-6.jpg" alt="A ClassroomIO team member smiling" />
        <div class="g g-bot g-solid">
          <div class="g-head"><b>Sign in to Northwind Academy</b><span>learn.northwind.io</span></div>
          <div class="g-btns" data-cycle="1600">
            <span class="on"><img src="/home/images/tools/okta.svg" alt="" />Continue with Okta</span><span class=""
              ><img src="/home/images/tools/google.svg" alt="" />Continue with Google Workspace</span
            ><span class=""><img src="/home/images/tools/auth0.svg" alt="" />Continue with Auth0</span><span class=""
              ><img src="/home/images/logo.svg" alt="" />Open from the Northwind app</span
            >
          </div>
        </div>
      </div>
      <div class="fc-body">
        <span class="fc-pill green">Sign-in</span>
        <h3 class="fc-h">Single sign-on and sign-in from your app.</h3>
        <p class="fc-p">
          Turn on single sign-on with Okta, Google Workspace or Auth0. Or sign learners in from your own app with a
          token, so there’s no second password to remember.
        </p>
        <div class="fc-feat">
          <span class="fc-feat-l">Features:</span>
          <ul>
            <li>Okta</li>
            <li>Google Workspace</li>
            <li>Auth0</li>
            <li>Sign in from your app</li>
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
