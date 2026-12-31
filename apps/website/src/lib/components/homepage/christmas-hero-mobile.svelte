<script lang="ts">
  import ChristmasPhoto from './christmas-photo.svelte';

  /** Back row first. Positions are percentages of the team area. */
  const TEAM = [
    { photo: 7, hat: false, left: 1, top: -21, width: 37 },
    { photo: 6, hat: false, left: 31.5, top: -23, width: 37 },
    { photo: 8, hat: false, left: 60, top: -21, width: 37 },
    { photo: 1, hat: false, left: -6, top: 33, width: 43 },
    { photo: 5, hat: false, left: 61, top: 36, width: 46 },
    { photo: 4, hat: false, left: 29, top: 35, width: 41 },
    { photo: 2, hat: true, left: 14, top: 61, width: 41 },
    { photo: 3, hat: false, left: 45, top: 58, width: 45 }
  ];
</script>

<div class="xmm" aria-hidden="true">
  <div class="xmm-inside">
    <svg class="xmm-edge" viewBox="0 0 400 28" preserveAspectRatio="none">
      <path
        d="M0 28 L0 7.6 L8 6.2 L16 10.2 L24 5.6 L32 9.3 L40 7.9 L48 5.5 L56 9.1 L64 5.3 L72 8.5 L80 5.6 L88 5.7 L96 8.4 L104 11.6 L112 6.0 L120 6.8 L128 10.0 L136 12.6 L144 9.6 L152 8.2 L160 12.8 L168 5.4 L176 11.9 L184 7.3 L192 6.2 L200 5.9 L208 7.5 L216 11.5 L224 6.4 L232 9.7 L240 10.1 L248 8.0 L256 9.4 L264 5.5 L272 5.5 L280 6.6 L288 10.4 L296 8.4 L304 7.5 L312 9.7 L320 8.6 L328 7.4 L336 11.4 L344 10.6 L352 7.0 L360 9.6 L368 9.2 L376 12.0 L384 10.8 L392 7.3 L400 12.8 L400 28Z"
        fill="#fdfdfd"
      />
      <path
        d="M0 28 L0 15.9 L8 18.3 L16 21.1 L24 16.2 L32 18.9 L40 15.3 L48 20.3 L56 21.1 L64 19.6 L72 22.0 L80 17.5 L88 20.6 L96 19.8 L104 19.6 L112 18.6 L120 21.7 L128 22.6 L136 18.8 L144 20.3 L152 15.5 L160 20.6 L168 20.2 L176 22.9 L184 21.6 L192 17.3 L200 18.1 L208 20.3 L216 15.2 L224 18.7 L232 16.3 L240 15.9 L248 15.5 L256 21.1 L264 16.0 L272 17.0 L280 18.1 L288 22.0 L296 15.6 L304 18.6 L312 19.4 L320 22.1 L328 21.6 L336 21.9 L344 17.2 L352 18.3 L360 17.9 L368 22.1 L376 22.7 L384 16.2 L392 16.4 L400 16.9 L400 28Z"
        fill="#8d0b1f"
      />
    </svg>
  </div>
  <div class="xmm-team">
    {#each TEAM as person, index (person.photo)}
      <div class="xmm-person" style="left: {person.left}%; top: {person.top}%; width: {person.width}%; --i: {index}">
        <ChristmasPhoto photo={person.photo} hat={person.hat} />
      </div>
    {/each}
  </div>
</div>
