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
  title="ClassroomIO Plugins"
  description="Course widgets put your ClassroomIO courses on your website, blog or help center with one embed code."
  stylesheets={['/home/kit.css']}
/>

<svg width="0" height="0" style="position:absolute" aria-hidden="true"
  ><symbol id="m-nw" viewBox="0 0 24 24"
    ><path d="M12 1.5l2.7 7.8L22.5 12l-7.8 2.7L12 22.5l-2.7-7.8L1.5 12l7.8-2.7z" /></symbol
  ></svg
>

<main id="top" class="kit">
  <section class="hx-float" data-hero aria-labelledby="hero-title">
    <div class="kfloat">
      <div class="float-copy">
        <span class="k-pill k-fade" style="--d:0"><b>Widgets</b>Seven layouts to choose from</span>
        <h1 class="k-title" id="hero-title">
          <span class="ln"><span>Make ClassroomIO do more</span></span>
          <span class="ln"><span><span class="tone">for your organisation.</span></span></span>
        </h1>
        <p class="k-sub k-fade" style="--d:1">
          Extend your academy with additional features built around your needs. Discover, install, and use plugins that
          give your organisation more ways to work with ClassroomIO.
        </p>
        <div class="k-ctas k-fade" style="--d:2">
          <a class="btn btn-blue btn-lg" href="#capabilities">Explore plugins</a>
        </div>
      </div>
      <div class="float-stage" data-mouse>
        <div class="fl-card fl-url" style="--dp:6px">
          <svg viewBox="0 0 16 16"
            ><rect x="3" y="7" width="10" height="7" rx="1.6" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg
          ><span data-type="northwind.io/learn|help.northwind.io/courses|notion.so/northwind/training"></span><i
            aria-hidden="true"
          ></i>
        </div>
        <div class="fl-card fl-widget" style="--d:1;--dp:12px">
          <h4><svg viewBox="0 0 24 24"><use href="#m-nw" /></svg>Northwind courses</h4>
          <div class="fl-tabs" role="tablist" aria-label="Widget layout">
            <button type="button" class="on" data-l="grid">Card grid</button><button type="button" data-l="list"
              >Compact list</button
            ><button type="button" data-l="spot">Spotlight</button>
          </div>
          <div class="fl-prev" data-l="grid">
            <div class="fl-course">
              <i style="--c:#cfe0ff"></i>
              <p><b>Getting started</b><span>6 lessons</span></p>
            </div>
            <div class="fl-course">
              <i style="--c:#ffe1cc"></i>
              <p><b>Admin basics</b><span>4 lessons</span></p>
            </div>
            <div class="fl-course">
              <i style="--c:#d6f5e3"></i>
              <p><b>Reporting 101</b><span>5 lessons</span></p>
            </div>
            <div class="fl-course">
              <i style="--c:#ece3ff"></i>
              <p><b>Advanced workflows</b><span>8 lessons</span></p>
            </div>
          </div>
        </div>
        <div class="fl-card fl-code md:block" style="--dp:16px">
          <h4>Embed code</h4>
          <pre>&lt;iframe src=<em>"https://learn.northwind.io/widget/catalog"</em>
  width="100%" height="520"&gt;&lt;/iframe&gt;</pre>
          <button class="fl-copy" type="button"
            ><svg viewBox="0 0 24 24"
              ><rect x="8" y="8" width="12" height="12" rx="2" /><path
                d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"
              /></svg
            ><span class="text-xs">Copy embed code</span></button
          >
        </div>
      </div>
    </div>
  </section>
  <svg width="0" height="0" style="position:absolute" aria-hidden="true"
    ><symbol id="m-nw" viewBox="0 0 24 24"
      ><path d="M12 1.5l2.7 7.8L22.5 12l-7.8 2.7L12 22.5l-2.7-7.8L1.5 12l7.8-2.7z" /></symbol
    ></svg
  >

  <!-- LOGOS -->
  <CompaniesStrip />

  <section class="fc-sec" id="capabilities" aria-label="What plugins do">
    <article class="fc" data-rv>
      <div class="fc-media" style="--op:50% 40%">
        <img class="fc-bg" src="/home/images/team-dev-meeting.jpg" alt="A team working together around a laptop" />
        <div class="g g-bot g-solid">
          <div class="g-head"><b>Connected to your academy</b><span>4 tools</span></div>
          <div class="g-list" data-tick>
            <div class="g-li done"><i class="tick"></i><span>Single sign-on</span><em class="blue">Connected</em></div>
            <div class="g-li"><i class="tick"></i><span>REST API</span><em class="blue">Connected</em></div>
            <div class="g-li"><i class="tick"></i><span>Webhooks</span><em class="blue">Connected</em></div>
            <div class="g-li"><i class="tick"></i><span>Claude via MCP</span><em class="blue">Connected</em></div>
          </div>
        </div>
      </div>
      <div class="fc-body">
        <span class="fc-pill">Integrations</span>
        <h3 class="fc-h">Bring more of your tools into ClassroomIO.</h3>
        <p class="fc-p">
          Connect the tools and services your organisation relies on through plugins. Bring more of your existing
          workflows into ClassroomIO and create a setup that works with the way your team operates.
        </p>
      </div>
    </article>
    <article class="fc fc-rev" data-rv>
      <div class="fc-media" style="--op:50% 40%">
        <img
          class="fc-bg"
          src="https://images.unsplash.com/photo-1730382625230-3756013c515c?auto=format&fit=crop&w=1400&q=72"
          alt="A hand adding a block to a row of wooden blocks"
        />
        <div class="g g-bot g-solid">
          <div class="g-head"><b>Plugins</b><span>Northwind Academy</span></div>
          <div class="g-list" data-tick>
            <div class="g-li done"><i class="tick"></i><span>Course widgets</span><em class="blue">Installed</em></div>
          </div>
        </div>
      </div>
      <div class="fc-body">
        <span class="fc-pill green">Extended capabilities</span>
        <h3 class="fc-h">There’s more your academy can do.</h3>
        <p class="fc-p">
          Go beyond ClassroomIO’s built-in features. Add new capabilities through plugins built to meet different
          organisational needs, and extend your academy as those needs evolve.
        </p>
      </div>
    </article>
    <article class="fc" data-rv>
      <div class="fc-media" style="--op:50% 40%">
        <img class="fc-bg" src="/home/images/team-trio.jpg" alt="Three colleagues talking at a desk" />
        <div class="g g-bot g-solid">
          <div class="g-head"><b>Webhook delivered</b><span>200 OK</span></div>
          <div class="g-code">
            <pre><u>POST</u> https://hooks.zapier.com/northwind
&#123;
  "type": <em>"course.completed"</em>,
  "data": &#123; "course": &#123; "title": <em>"Getting started"</em> &#125; &#125;
&#125;</pre>
          </div>
        </div>
      </div>
      <div class="fc-body">
        <span class="fc-pill violet">Connected workflows</span>
        <h3 class="fc-h">Make everything work better together.</h3>
        <p class="fc-p">
          Create a more connected way of working by bringing additional features and tools into your academy. Reduce the
          need to switch between different solutions and make your everyday processes easier to manage.
        </p>
      </div>
    </article>
  </section>

  <StoryCarousel toneWord="ClassroomIO." />

  <CtaSection />
</main>
