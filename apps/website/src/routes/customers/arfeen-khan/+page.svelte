<script lang="ts">
  import { onMount } from 'svelte';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import FaqSection from '$lib/components/homepage/faq-section.svelte';
  import CtaSection from '$lib/components/homepage/cta-section.svelte';
  import CustomerVideoCard from '$lib/components/customer-video-card.svelte';
  import { ARFEEN_KHAN_CREDENTIALS, ARFEEN_KHAN_QUOTE } from '$lib/data/customers';
  import { findStoryVideo } from '$lib/data/homepage-data';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';

  const testimonialVideo = findStoryVideo('Arfeen Khan');

  onMount(() => loadPrototypeScripts(['/home/customers.js', '/home/flow.js']));
</script>

<PrototypeHead />

<main id="top" class="cu">
  <div class="cu-wrap cs-crumbs">
    <nav aria-label="Breadcrumb">
      <a href="/">Home</a><i>›</i><a href="/customers">Customers</a><i>›</i><span aria-current="page"
        >Incredible You</span
      >
    </nav>
  </div>

  <section class="cs-hero">
    <div class="cu-wrap">
      <div class="cs-hero-box">
        <span class="cs-logo cs-logo-text">Incredible You</span>
        <h1 id="cs-title" data-split>
          How Incredible You is building a more flexible coaching and certification platform with ClassroomIO
        </h1>
      </div>
    </div>
  </section>

  <section class="cs-body">
    <div class="cu-wrap cs-grid">
      <div class="cs-main">
        <section class="cs-sec" data-in>
          <h2>Challenge</h2>
          <p>
            Incredible You needed a platform that could support its growing coaching programmes, coach certification,
            learning materials, and client records. Its existing platform had become difficult to customise, making it
            challenging for the team to introduce new features and manage its programmes independently.
          </p>
          <p>
            The team wanted greater control over its learning infrastructure while keeping its proprietary coaching
            methodology and assessment tools private.
          </p>
        </section>
        <section class="cs-sec" data-in>
          <h2>Solution</h2>
          <p>Incredible You chose ClassroomIO as the foundation for its new coaching and certification platform.</p>
          <p>
            Rather than rebuilding core learning infrastructure from scratch, the team is using ClassroomIO to manage
            members, courses, lessons, enrolments, learning progress, cohorts, and certificates.
          </p>
          <p>
            This gives Incredible You the flexibility to focus on developing its own proprietary features, including
            assessments, personalised reports, member dashboards, and coach-to-client experiences.
          </p>
        </section>
        <section class="cs-sec" data-in>
          <h2>Customer testimonial</h2>
          <blockquote class="cs-quote">
            <p>&ldquo;{ARFEEN_KHAN_QUOTE}&rdquo;</p>
            <cite>Arfeen Khan, Founder, Incredible You<br />{ARFEEN_KHAN_CREDENTIALS.join(' · ')}</cite>
          </blockquote>
        </section>
        <section class="cs-sec" data-in>
          <h2>Current progress</h2>
          <p>
            Incredible You has licensed ClassroomIO and is currently developing its new platform around its coaching
            methodology and business requirements.
          </p>
          <p>
            The team is working towards bringing its programmes, coaches, and clients into a more structured learning
            environment while retaining control over its customised experience.
          </p>
          <p>
            With ClassroomIO providing the underlying infrastructure, Incredible You can focus on building the tools and
            experiences that make its coaching programmes unique.
          </p>
        </section>
        <a class="btn btn-line" href="/customers">← Back to Customers</a>
      </div>
      <div class="cs-side">
        <aside class="cs-aside" data-in>
          <h2>About the company</h2>
          <div class="cs-chips"><span>Partner training</span></div>
          <p>
            Incredible You is building a coaching and certification platform for its coaching programmes, delivering
            assessments, reports, and client experiences on top of ClassroomIO's learning infrastructure.
          </p>
        </aside>
        {#if testimonialVideo}
          <CustomerVideoCard video={testimonialVideo} />
        {/if}
      </div>
    </div>
  </section>

  <FaqSection />

  <CtaSection />
</main>
