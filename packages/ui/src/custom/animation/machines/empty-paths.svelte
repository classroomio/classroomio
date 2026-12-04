<script lang="ts">
  import MachineFrame from './machine-frame.svelte';
  import type { MachineProps } from './types';

  interface Props extends MachineProps {
    finish?: string;
  }

  let { label, stillAt = 9.5, class: className, finish = 'FINISH' }: Props = $props();
</script>

<MachineFrame viewBox="-157 -12 349 218" {label} {stillAt} class={className}>
  <polygon class="ln" points="-147.2,91.0 34.6,196.0 34.6,190.0 -147.2,85.0"></polygon><polygon
    class="ln"
    points="181.9,111.0 34.6,196.0 34.6,190.0 181.9,105.0"
  ></polygon><polygon class="ln" points="0.0,0.0 181.9,105.0 34.6,190.0 -147.2,85.0"></polygon><line
    class="lt dash"
    x1="-77.9"
    y1="85.0"
    x2="39.0"
    y2="72.5"
  ></line><line class="lt dash" x1="39.0" y1="72.5" x2="19.1" y2="139.0"></line><line
    class="lt dash"
    x1="19.1"
    y1="139.0"
    x2="119.5"
    y2="109.0"
  ></line><polygon class="lt dash" points="-77.9,69.0 -50.2,85.0 -77.9,101.0 -105.7,85.0"></polygon><g
    transform="matrix(0.8660 0.5 -0.8660 0.5 0 0)"
    ><text class="tx" x="24.0" y="155.0" style="font-size:7px;letter-spacing:0.08em">01</text></g
  ><polygon class="lt dash" points="39.0,56.5 66.7,72.5 39.0,88.5 11.3,72.5"></polygon><g
    transform="matrix(0.8660 0.5 -0.8660 0.5 0 0)"
    ><text class="tx" x="79.0" y="75.0" style="font-size:7px;letter-spacing:0.08em">02</text></g
  ><polygon class="lt dash" points="19.1,123.0 46.8,139.0 19.1,155.0 -8.7,139.0"></polygon><g
    transform="matrix(0.8660 0.5 -0.8660 0.5 0 0)"
    ><text class="tx" x="134.0" y="153.0" style="font-size:7px;letter-spacing:0.08em">03</text></g
  ><ellipse class="lt dash" cx="119.5" cy="109.0" rx="20.8" ry="12.0"></ellipse><g
    transform="matrix(0.8660 0.5 -0.8660 0.5 0 0)"
    ><text class="tx" x="161" y="17" style="font-size:7px;letter-spacing:0.08em">{finish}</text></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0.0000;0.1333;0.1375;0.8833;0.8875;1.0000"
      dur="12s"
      repeatCount="indefinite"
    ></animate><line class="tr" x1="-77.9" y1="85.0" x2="-77.9" y2="85.0"
      ><animate
        attributeName="x2"
        values="-77.94;-77.94;39.0;39.0"
        keyTimes="0.0000;0.1333;0.2000;1.0000"
        dur="12s"
        repeatCount="indefinite"
        calcMode="spline"
        keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1"
      ></animate><animate
        attributeName="y2"
        values="85.0;85.0;72.5;72.5"
        keyTimes="0.0000;0.1333;0.2000;1.0000"
        dur="12s"
        repeatCount="indefinite"
        calcMode="spline"
        keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1"
      ></animate></line
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0.0000;0.3000;0.3042;0.8833;0.8875;1.0000"
      dur="12s"
      repeatCount="indefinite"
    ></animate><line class="tr" x1="39.0" y1="72.5" x2="39.0" y2="72.5"
      ><animate
        attributeName="x2"
        values="38.97;38.97;19.1;19.1"
        keyTimes="0.0000;0.3000;0.3667;1.0000"
        dur="12s"
        repeatCount="indefinite"
        calcMode="spline"
        keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1"
      ></animate><animate
        attributeName="y2"
        values="72.5;72.5;139.0;139.0"
        keyTimes="0.0000;0.3000;0.3667;1.0000"
        dur="12s"
        repeatCount="indefinite"
        calcMode="spline"
        keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1"
      ></animate></line
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0.0000;0.4667;0.4708;0.8833;0.8875;1.0000"
      dur="12s"
      repeatCount="indefinite"
    ></animate><line class="tr" x1="19.1" y1="139.0" x2="19.1" y2="139.0"
      ><animate
        attributeName="x2"
        values="19.052;19.052;119.5;119.5"
        keyTimes="0.0000;0.4667;0.5333;1.0000"
        dur="12s"
        repeatCount="indefinite"
        calcMode="spline"
        keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1"
      ></animate><animate
        attributeName="y2"
        values="139.0;139.0;109.0;109.0"
        keyTimes="0.0000;0.4667;0.5333;1.0000"
        dur="12s"
        repeatCount="indefinite"
        calcMode="spline"
        keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1"
      ></animate></line
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0.0000;0.0667;0.0750;0.8833;0.8917;1.0000"
      dur="12s"
      repeatCount="indefinite"
    ></animate><g
      ><animateTransform
        attributeName="transform"
        type="translate"
        values="0.0,-44.0;0.0,-44.0;0.0,0.0;0.0,-4.0;0.0,0.0;0.0,0.0"
        keyTimes="0.0000;0.0667;0.1083;0.1183;0.1283;1.0000"
        calcMode="spline"
        keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1;.42 0 .58 1;.42 0 .58 1"
        dur="12s"
        repeatCount="indefinite"
      ></animateTransform><polygon class="ink" points="-100.5,85.0 -77.9,98.0 -77.9,80.0 -100.5,67.0"></polygon><polygon
        class="ink"
        points="-55.4,85.0 -77.9,98.0 -77.9,80.0 -55.4,67.0"
      ></polygon><polygon class="kf" points="-77.9,54.0 -55.4,67.0 -77.9,80.0 -100.5,67.0"></polygon></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0.0000;0.1083;0.1167;0.8833;0.8917;1.0000"
      dur="12s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5 -0.8660 0.5 0 0)"
      ><text class="tk" x="24.0" y="155.0" style="font-size:7px;letter-spacing:0.08em">01</text></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0.0000;0.2333;0.2417;0.8833;0.8917;1.0000"
      dur="12s"
      repeatCount="indefinite"
    ></animate><g
      ><animateTransform
        attributeName="transform"
        type="translate"
        values="0.0,-44.0;0.0,-44.0;0.0,0.0;0.0,-4.0;0.0,0.0;0.0,0.0"
        keyTimes="0.0000;0.2333;0.2750;0.2850;0.2950;1.0000"
        calcMode="spline"
        keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1;.42 0 .58 1;.42 0 .58 1"
        dur="12s"
        repeatCount="indefinite"
      ></animateTransform><polygon class="ink" points="16.5,72.5 39.0,85.5 39.0,67.5 16.5,54.5"></polygon><polygon
        class="ink"
        points="61.5,72.5 39.0,85.5 39.0,67.5 61.5,54.5"
      ></polygon><polygon class="kf" points="39.0,41.5 61.5,54.5 39.0,67.5 16.5,54.5"></polygon></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0.0000;0.2750;0.2833;0.8833;0.8917;1.0000"
      dur="12s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5 -0.8660 0.5 0 0)"
      ><text class="tk" x="79.0" y="75.0" style="font-size:7px;letter-spacing:0.08em">02</text></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0.0000;0.4000;0.4083;0.8833;0.8917;1.0000"
      dur="12s"
      repeatCount="indefinite"
    ></animate><g
      ><animateTransform
        attributeName="transform"
        type="translate"
        values="0.0,-44.0;0.0,-44.0;0.0,0.0;0.0,-4.0;0.0,0.0;0.0,0.0"
        keyTimes="0.0000;0.4000;0.4417;0.4517;0.4617;1.0000"
        calcMode="spline"
        keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1;.42 0 .58 1;.42 0 .58 1"
        dur="12s"
        repeatCount="indefinite"
      ></animateTransform><polygon class="ink" points="-3.5,139.0 19.1,152.0 19.1,134.0 -3.5,121.0"></polygon><polygon
        class="ink"
        points="41.6,139.0 19.1,152.0 19.1,134.0 41.6,121.0"
      ></polygon><polygon class="kf" points="19.1,108.0 41.6,121.0 19.1,134.0 -3.5,121.0"></polygon></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0.0000;0.4417;0.4500;0.8833;0.8917;1.0000"
      dur="12s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5 -0.8660 0.5 0 0)"
      ><text class="tk" x="134.0" y="153.0" style="font-size:7px;letter-spacing:0.08em">03</text></g
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0.0000;0.5833;0.5917;0.8833;0.8917;1.0000"
      dur="12s"
      repeatCount="indefinite"
    ></animate><ellipse class="ko" cx="119.5" cy="109.0" rx="20.8" ry="12.0"></ellipse><line
      class="ko"
      x1="119.5"
      y1="109.0"
      x2="119.5"
      y2="109.0"
      ><animate
        attributeName="y2"
        values="109.0;109.0;63.0;63.0"
        keyTimes="0.0000;0.5833;0.6250;1.0000"
        dur="12s"
        repeatCount="indefinite"
        calcMode="spline"
        keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1"
      ></animate></line
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0.0000;0.6250;0.6333;0.8833;0.8917;1.0000"
      dur="12s"
      repeatCount="indefinite"
    ></animate><polygon class="kf" points="119.5,63.0 136.8,80.0 119.5,77.0"
      ><animate
        attributeName="points"
        values="119.5,63.0 136.8,80.0 119.5,77.0;119.5,63.0 134.2,77.5 119.5,77.0;119.5,63.0 136.8,80.0 119.5,77.0"
        dur="0.9s"
        repeatCount="indefinite"
      ></animate></polygon
    ></g
  ><g opacity="0"
    ><animate
      attributeName="opacity"
      values="0;0;1;1;0;0"
      keyTimes="0.0000;0.6250;0.6333;0.8833;0.8917;1.0000"
      dur="12s"
      repeatCount="indefinite"
    ></animate><g transform="matrix(0.8660 0.5 -0.8660 0.5 0 0)"
      ><text class="tk" x="161" y="17" style="font-size:7px;letter-spacing:0.08em">{finish}</text></g
    ></g
  >
</MachineFrame>
