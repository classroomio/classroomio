<script lang="ts">
  let changesPerMonth = $state(20);
  let lessonsPerPage = $state(3);
  let minutesPerCheck = $state(15);

  let lessonsToCheck = $derived(changesPerMonth * lessonsPerPage);
  let huntingHours = $derived(Math.round((lessonsToCheck * minutesPerCheck) / 6) / 10);

  const sliders = [
    { key: 'changes', label: 'Doc pages edited per month', min: 1, max: 100, step: 1 },
    { key: 'lessons', label: 'Lessons that teach each page', min: 1, max: 10, step: 1 },
    { key: 'minutes', label: 'Minutes to find and check one lesson by hand', min: 5, max: 60, step: 5 }
  ] as const;
</script>

<div class="kb-est">
  <div class="kb-est-in">
    <label class="kb-est-row">
      <span>{sliders[0].label}<b>{changesPerMonth}</b></span>
      <input
        type="range"
        min={sliders[0].min}
        max={sliders[0].max}
        step={sliders[0].step}
        bind:value={changesPerMonth}
      />
    </label>
    <label class="kb-est-row">
      <span>{sliders[1].label}<b>{lessonsPerPage}</b></span>
      <input
        type="range"
        min={sliders[1].min}
        max={sliders[1].max}
        step={sliders[1].step}
        bind:value={lessonsPerPage}
      />
    </label>
    <label class="kb-est-row">
      <span>{sliders[2].label}<b>{minutesPerCheck}</b></span>
      <input
        type="range"
        min={sliders[2].min}
        max={sliders[2].max}
        step={sliders[2].step}
        bind:value={minutesPerCheck}
      />
    </label>
  </div>
  <div class="kb-est-out" aria-live="polite">
    <div>
      <small>Lessons that may be out of date each month</small>
      <b>{lessonsToCheck}</b>
    </div>
    <div>
      <small>Hours a month spent finding and checking them by hand</small>
      <b>{huntingHours}</b>
    </div>
    <p>
      With drift alerts, ClassroomIO lists the lessons that cite each changed page and highlights the blocks that
      changed, so the time goes into fixing lessons instead of finding them.
    </p>
    <small class="kb-est-note">Estimate from your inputs: pages × lessons × minutes. Not a promise of savings.</small>
  </div>
</div>
