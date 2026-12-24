<script lang="ts">
  let { photo, hat = false }: { photo: number; hat?: boolean } = $props();

  const uid = $props.id();
</script>

<img src="/home/images/christmas/team-{photo}.webp" alt="" draggable="false" />
{#if hat}
  <svg viewBox="0 0 685 670">
    <defs>
      <linearGradient id="{uid}-hat" x1="0" x2="1" y2=".5">
        <stop offset="0" stop-color="#8d0b1f" />
        <stop offset=".45" stop-color="#e0263f" />
        <stop offset="1" stop-color="#8d0b1f" />
      </linearGradient>
      <filter id="{uid}-fur">
        <feTurbulence baseFrequency=".09" numOctaves="2" />
        <feDisplacementMap in="SourceGraphic" scale="13" />
      </filter>
    </defs>
    <path
      d="M232 72C236 -40 300 -112 372 -100C446 -88 486 -20 500 52L474 60C452 14 430 -8 408 -14C420 10 424 40 424 72Z"
      fill="url(#{uid}-hat)"
    />
    <path
      d="M408 -14C390 -30 366 -36 346 -30M300 40C300 0 312 -36 334 -58"
      stroke="#6d0716"
      stroke-width="5"
      fill="none"
      opacity=".5"
      stroke-linecap="round"
    />
    <g filter="url(#{uid}-fur)">
      <rect x="212" y="44" width="236" height="56" rx="28" fill="#f4f1ee" />
      <circle cx="488" cy="74" r="31" fill="#fff" />
    </g>
  </svg>
{/if}
