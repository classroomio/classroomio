<script lang="ts">
  import MachineFrame from './machine-frame.svelte';
  import type { MachineProps } from './types';

  interface Props extends MachineProps {
    enrolled?: string;
  }

  let { label, stillAt = 12.4, class: className, enrolled = 'ENROLLED' }: Props = $props();
</script>

<MachineFrame viewBox="-139 -47 400 275" {label} {stillAt} class={className}>
  <polygon class="ln" points="-121.2,70.0 121.2,210.0 121.2,204.0 -121.2,64.0"></polygon><polygon
    class="ln"
    points="242.5,140.0 121.2,210.0 121.2,204.0 242.5,134.0"
  ></polygon><polygon class="ln" points="0.0,-6.0 242.5,134.0 121.2,204.0 -121.2,64.0"></polygon><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.0467;0.0533;0.2133;0.2333;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><line class="ko" x1="-64.1" y1="54.8" x2="-64.1" y2="54.8"
      ><animate
        attributeName="x2"
        values="-64.1;-64.1;102.2;102.2"
        keyTimes="0;0.0533;0.0933;1"
        dur="15s"
        repeatCount="indefinite"
      ></animate><animate
        attributeName="y2"
        values="54.8;54.8;150.8;150.8"
        keyTimes="0;0.0533;0.0933;1"
        dur="15s"
        repeatCount="indefinite"
      ></animate></line
    ><line class="ko" x1="102.2" y1="150.8" x2="102.2" y2="150.8"
      ><animate
        attributeName="x2"
        values="102.2;102.2;174.9;174.9"
        keyTimes="0;0.0933;0.1333;1"
        dur="15s"
        repeatCount="indefinite"
      ></animate><animate
        attributeName="y2"
        values="150.8;150.8;108.8;108.8"
        keyTimes="0;0.0933;0.1333;1"
        dur="15s"
        repeatCount="indefinite"
      ></animate></line
    ><line class="ko" x1="174.9" y1="108.8" x2="174.9" y2="108.8"
      ><animate
        attributeName="x2"
        values="174.9;174.9;8.7;8.7"
        keyTimes="0;0.1333;0.1733;1"
        dur="15s"
        repeatCount="indefinite"
      ></animate><animate
        attributeName="y2"
        values="108.8;108.8;12.8;12.8"
        keyTimes="0;0.1333;0.1733;1"
        dur="15s"
        repeatCount="indefinite"
      ></animate></line
    ><line class="ko" x1="8.7" y1="12.8" x2="8.7" y2="12.8"
      ><animate
        attributeName="x2"
        values="8.7;8.7;-64.1;-64.1"
        keyTimes="0;0.1733;0.2133;1"
        dur="15s"
        repeatCount="indefinite"
      ></animate><animate
        attributeName="y2"
        values="12.8;12.8;54.8;54.8"
        keyTimes="0;0.1733;0.2133;1"
        dur="15s"
        repeatCount="indefinite"
      ></animate></line
    ><circle class="kf" r="3" cx="-64.1" cy="54.8"
      ><animate
        attributeName="cx"
        values="-64.1;-64.1;102.2;174.9;8.7;-64.1;-64.1"
        keyTimes="0;0.0533;0.0933;0.1333;0.1733;0.2133;1"
        dur="15s"
        repeatCount="indefinite"
      ></animate><animate
        attributeName="cy"
        values="54.8;54.8;150.8;108.8;12.8;54.8;54.8"
        keyTimes="0;0.0533;0.0933;0.1333;0.1733;0.2133;1"
        dur="15s"
        repeatCount="indefinite"
      ></animate></circle
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.2067;0.2267;0.8933;0.9067;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><polygon class="ln" points="-64.1,55.0 102.2,151.0 174.9,109.0 8.7,13.0"
      ><animate
        attributeName="points"
        values="-64.1,55.0 102.2,151.0 174.9,109.0 8.7,13.0;-64.1,55.0 102.2,151.0 174.9,109.0 8.7,13.0;-64.1,55.0 102.2,151.0 174.8,103.4 8.5,7.4;-64.1,55.0 102.2,151.0 172.8,89.8 6.5,-6.2;-64.1,55.0 102.2,151.0 166.1,74.0 -0.1,-22.0;-64.1,55.0 102.2,151.0 153.6,61.9 -12.6,-34.1;-64.1,55.0 102.2,151.0 136.9,57.1 -29.4,-38.9;-64.1,55.0 102.2,151.0 119.9,59.3 -46.4,-36.7;-64.1,55.0 102.2,151.0 107.1,64.4 -59.2,-31.6;-64.1,55.0 102.2,151.0 102.2,67.0 -64.1,-29.0;-64.1,55.0 102.2,151.0 97.1,70.1 -69.2,-25.9;-64.1,55.0 102.2,151.0 102.2,67.0 -64.1,-29.0;-64.1,55.0 102.2,151.0 102.2,67.0 -64.1,-29.0;-64.1,55.0 102.2,151.0 174.9,109.0 8.7,13.0;-64.1,55.0 102.2,151.0 174.9,109.0 8.7,13.0"
        keyTimes="0;0.2267;0.236;0.2453;0.2547;0.264;0.2733;0.2827;0.292;0.3013;0.3133;0.3267;0.8933;0.9;1"
        calcMode="linear"
        dur="15s"
        repeatCount="indefinite"
      ></animate></polygon
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.3133;0.3267;0.8933;0.9067;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><polygon class="ln" points="102.2,151.0 98.7,153.0 98.7,69.0 102.2,67.0"></polygon><polygon
      class="ln"
      points="-64.1,-29.0 102.2,67.0 98.7,69.0 -67.5,-27.0"
    ></polygon></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.2067;0.2267;0.52;0.56;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><polygon class="ko" points="-64.1,55.0 102.2,151.0 174.9,109.0 8.7,13.0"
      ><animate
        attributeName="points"
        values="-64.1,55.0 102.2,151.0 174.9,109.0 8.7,13.0;-64.1,55.0 102.2,151.0 174.9,109.0 8.7,13.0;-64.1,55.0 102.2,151.0 174.8,103.4 8.5,7.4;-64.1,55.0 102.2,151.0 172.8,89.8 6.5,-6.2;-64.1,55.0 102.2,151.0 166.1,74.0 -0.1,-22.0;-64.1,55.0 102.2,151.0 153.6,61.9 -12.6,-34.1;-64.1,55.0 102.2,151.0 136.9,57.1 -29.4,-38.9;-64.1,55.0 102.2,151.0 119.9,59.3 -46.4,-36.7;-64.1,55.0 102.2,151.0 107.1,64.4 -59.2,-31.6;-64.1,55.0 102.2,151.0 102.2,67.0 -64.1,-29.0;-64.1,55.0 102.2,151.0 97.1,70.1 -69.2,-25.9;-64.1,55.0 102.2,151.0 102.2,67.0 -64.1,-29.0;-64.1,55.0 102.2,151.0 102.2,67.0 -64.1,-29.0;-64.1,55.0 102.2,151.0 174.9,109.0 8.7,13.0;-64.1,55.0 102.2,151.0 174.9,109.0 8.7,13.0"
        keyTimes="0;0.2267;0.236;0.2453;0.2547;0.264;0.2733;0.2827;0.292;0.3013;0.3133;0.3267;0.8933;0.9;1"
        calcMode="linear"
        dur="15s"
        repeatCount="indefinite"
      ></animate></polygon
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.32;0.3333;0.8933;0.9067;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5000 0 -1 -84.9 49.0)"
      ><rect class="lo" x="32" y="76" width="84" height="8" rx="2.5"></rect><rect
        class="lt"
        x="32"
        y="68"
        width="52"
        height="3"
        rx="1.5"
      ></rect></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.3467;0.3533;0.8933;0.9067;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5000 0 -1 -84.9 49.0)"
      ><rect class="lo" x="32" y="50" width="176" height="10" rx="3"></rect><circle class="lo" cx="41" cy="55" r="3"
      ></circle><rect class="lt" x="50" y="53.6" width="86" height="2.8" rx="1.4"></rect></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.3467;0.3533;0.3767;0.3933;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5000 0 -1 -84.9 49.0)"
      ><rect class="ko" x="32" y="50" width="176" height="10" rx="3"></rect></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.3867;0.3933;0.8933;0.9067;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5000 0 -1 -84.9 49.0)"
      ><rect class="lo" x="32" y="38" width="176" height="10" rx="3"></rect><circle class="lo" cx="41" cy="43" r="3"
      ></circle><rect class="lt" x="50" y="41.6" width="76" height="2.8" rx="1.4"></rect></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.3867;0.3933;0.4167;0.4333;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5000 0 -1 -84.9 49.0)"
      ><rect class="ko" x="32" y="38" width="176" height="10" rx="3"></rect></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.4267;0.4333;0.8933;0.9067;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5000 0 -1 -84.9 49.0)"
      ><rect class="lo" x="32" y="26" width="176" height="10" rx="3"></rect><circle class="lo" cx="41" cy="31" r="3"
      ></circle><rect class="lt" x="50" y="29.6" width="86" height="2.8" rx="1.4"></rect></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.4267;0.4333;0.4567;0.4733;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5000 0 -1 -84.9 49.0)"
      ><rect class="ko" x="32" y="26" width="176" height="10" rx="3"></rect></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.4667;0.4733;0.8933;0.9067;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5000 0 -1 -84.9 49.0)"
      ><rect class="lo" x="32" y="14" width="176" height="10" rx="3"></rect><circle class="lo" cx="41" cy="19" r="3"
      ></circle><rect class="lt" x="50" y="17.6" width="76" height="2.8" rx="1.4"></rect></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.4667;0.4733;0.4967;0.5133;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5000 0 -1 -84.9 49.0)"
      ><rect class="ko" x="32" y="14" width="176" height="10" rx="3"></rect></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.32;0.3333;0.8933;0.9067;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5000 0 -1 -84.9 49.0)"
      ><circle class="lo" cx="170" cy="80" r="4"></circle><circle class="lo" cx="184" cy="80" r="4"></circle><circle
        class="lo"
        cx="198"
        cy="80"
        r="4"
      ></circle></g
    ><g transform="matrix(0.8660 0.5000 0 -1 -84.9 49.0)"
      ><g transform="scale(1 -1)"><text class="tx" x="162" y="-67" style="font-size:5px">{enrolled}</text></g></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.5587;0.56;0.6267;0.6533;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><g
      ><animateTransform
        attributeName="transform"
        type="translate"
        values="0.0,0.0;0.0,0.0;-138.6,-95.0;-138.6,-111.0;-138.6,-111.0"
        keyTimes="0;0.56;0.62;0.6533;1"
        calcMode="spline"
        keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1;.42 0 .58 1"
        dur="15s"
        repeatCount="indefinite"
      ></animateTransform><polygon class="ink" points="102.2,185.0 110.9,190.0 110.9,180.0 102.2,175.0"
      ></polygon><polygon class="ink" points="119.5,185.0 110.9,190.0 110.9,180.0 119.5,175.0"></polygon><polygon
        class="kf"
        points="110.9,170.0 119.5,175.0 110.9,180.0 102.2,175.0"
      ></polygon></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.6133;0.62;0.8933;0.9067;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5000 0 -1 -84.9 49.0)"
      ><circle class="kf" cx="170" cy="80" r="4"></circle></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.6453;0.6467;0.7133;0.74;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><g
      ><animateTransform
        attributeName="transform"
        type="translate"
        values="0.0,0.0;0.0,0.0;-103.9,-75.0;-103.9,-91.0;-103.9,-91.0"
        keyTimes="0;0.6467;0.7067;0.74;1"
        calcMode="spline"
        keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1;.42 0 .58 1"
        dur="15s"
        repeatCount="indefinite"
      ></animateTransform><polygon class="ink" points="102.2,185.0 110.9,190.0 110.9,180.0 102.2,175.0"
      ></polygon><polygon class="ink" points="119.5,185.0 110.9,190.0 110.9,180.0 119.5,175.0"></polygon><polygon
        class="kf"
        points="110.9,170.0 119.5,175.0 110.9,180.0 102.2,175.0"
      ></polygon></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.7;0.7067;0.8933;0.9067;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5000 0 -1 -84.9 49.0)"
      ><circle class="kf" cx="184" cy="80" r="4"></circle></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.732;0.7333;0.8;0.8267;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><g
      ><animateTransform
        attributeName="transform"
        type="translate"
        values="0.0,0.0;0.0,0.0;-69.3,-55.0;-69.3,-71.0;-69.3,-71.0"
        keyTimes="0;0.7333;0.7933;0.8267;1"
        calcMode="spline"
        keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1;.42 0 .58 1"
        dur="15s"
        repeatCount="indefinite"
      ></animateTransform><polygon class="ink" points="102.2,185.0 110.9,190.0 110.9,180.0 102.2,175.0"
      ></polygon><polygon class="ink" points="119.5,185.0 110.9,190.0 110.9,180.0 119.5,175.0"></polygon><polygon
        class="kf"
        points="110.9,170.0 119.5,175.0 110.9,180.0 102.2,175.0"
      ></polygon></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0;0.7867;0.7933;0.8933;0.9067;1"
      dur="15s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5000 0 -1 -84.9 49.0)"
      ><circle class="kf" cx="198" cy="80" r="4"></circle></g
    ></g
  >
</MachineFrame>
