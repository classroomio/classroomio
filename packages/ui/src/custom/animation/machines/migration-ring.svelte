<script lang="ts">
  import MachineFrame from './machine-frame.svelte';
  import type { MachineProps } from './types';

  let { label, stillAt = 5.2, class: className }: MachineProps = $props();
</script>

<MachineFrame viewBox="-90 -97 465 369" {label} {stillAt} class={className}>
  <defs
    ><clipPath id="c1"
      ><polygon points="1.7,11.0 24.2,-2.0 149.8,70.5 149.8,88.5 127.3,101.5 1.7,29.0"></polygon></clipPath
    ><clipPath id="c2"
      ><polygon points="127.3,83.5 149.8,70.5 448.6,243.0 448.6,261.0 426.1,274.0 127.3,101.5"></polygon></clipPath
    ></defs
  ><polygon class="ln" points="-79.7,42.0 -19.1,77.0 -19.1,-15.0 -79.7,-50.0"></polygon><polygon
    class="ln"
    points="45.0,40.0 -19.1,77.0 -19.1,-15.0 45.0,-52.0"
  ></polygon><polygon class="ln" points="-15.6,-87.0 45.0,-52.0 -19.1,-15.0 -79.7,-50.0"></polygon><polygon
    class="ln"
    points="-34.6,-68.0 -15.6,-57.0 -15.6,-71.0 -34.6,-82.0"
  ></polygon><polygon class="ln" points="3.5,-68.0 -15.6,-57.0 -15.6,-71.0 3.5,-82.0"></polygon><polygon
    class="ln"
    points="-15.6,-93.0 3.5,-82.0 -15.6,-71.0 -34.6,-82.0"
  ></polygon><polyline class="lo" points="-15.6,-82.0 -15.6,-98.0"></polyline><polygon
    class="lo"
    points="27.7,14.0 -1.7,31.0 -1.7,5.0 27.7,-12.0"
  ></polygon><polyline class="lo" points="-71.0,33.0 -50.2,45.0"></polyline><polyline
    class="lo"
    points="-71.0,27.0 -50.2,39.0"
  ></polyline><polyline class="lo" points="-41.6,-10.0 -36.4,3.0 -39.8,9.0 -32.9,25.0"></polyline><g
    transform="matrix(0.8660 0.5 0 1 -49.4 -18.5)"
    ><text class="tx" text-anchor="middle" style="font-size:8px;font-weight:500">OLD PLATFORM</text></g
  ><polyline
    class="lo"
    points="131.6,139.0 137.2,135.5 142.7,131.6 148.2,127.2 153.6,122.3 158.8,117.1 163.9,111.4 168.7,105.5 173.4,99.2 177.8,92.7 181.9,86.0 185.6,79.1 189.1,72.0 192.2,64.9 194.9,57.7 197.2,50.5 199.2,43.3 200.7,36.3 201.8,29.3 202.4,22.6 202.6,16.0 202.4,9.7 201.8,3.7 200.7,-2.0 199.2,-7.3 197.2,-12.3 194.9,-16.8 192.2,-20.8 189.1,-24.4 185.6,-27.4 181.9,-30.0 177.8,-32.0 173.4,-33.4 168.7,-34.3 163.9,-34.7 158.8,-34.4 153.6,-33.7 148.2,-32.3 142.7,-30.4 137.2,-28.0 131.6,-25.0"
  ></polyline><polyline
    class="lo"
    points="131.6,123.0 136.1,120.2 140.6,117.0 145.0,113.5 149.3,109.6 153.5,105.3 157.6,100.8 161.5,96.0 165.2,91.0 168.8,85.8 172.1,80.3 175.1,74.8 177.9,69.1 180.4,63.3 182.6,57.6 184.4,51.8 186.0,46.0 187.2,40.3 188.1,34.7 188.6,29.3 188.8,24.0 188.6,18.9 188.1,14.1 187.2,9.5 186.0,5.2 184.4,1.3 182.6,-2.4 180.4,-5.6 177.9,-8.5 175.1,-11.0 172.1,-13.0 168.8,-14.6 165.2,-15.8 161.5,-16.5 157.6,-16.8 153.5,-16.6 149.3,-16.0 145.0,-14.9 140.6,-13.3 136.1,-11.4 131.6,-9.0"
  ></polyline><polygon
    class="fl"
    points="138.6,143.0 144.1,139.5 149.7,135.6 155.1,131.2 160.5,126.3 165.7,121.1 170.8,115.4 175.7,109.5 180.3,103.2 184.7,96.7 188.8,90.0 192.6,83.1 196.0,76.0 199.1,68.9 201.8,61.7 204.2,54.5 206.1,47.3 207.6,40.3 208.7,33.3 209.4,26.6 209.6,20.0 209.4,13.7 208.7,7.7 207.6,2.0 206.1,-3.3 204.2,-8.3 201.8,-12.8 199.1,-16.8 196.0,-20.4 192.6,-23.4 188.8,-26.0 184.7,-28.0 180.3,-29.4 175.7,-30.3 170.8,-30.7 165.7,-30.4 160.5,-29.7 155.1,-28.3 149.7,-26.4 144.1,-24.0 138.6,-21.0 138.6,-5.0 143.0,-7.4 147.5,-9.3 151.9,-10.9 156.2,-12.0 160.4,-12.6 164.5,-12.8 168.4,-12.5 172.2,-11.8 175.7,-10.6 179.0,-9.0 182.0,-7.0 184.8,-4.5 187.3,-1.6 189.5,1.6 191.4,5.3 192.9,9.2 194.1,13.5 195.0,18.1 195.5,22.9 195.7,28.0 195.5,33.3 195.0,38.7 194.1,44.3 192.9,50.0 191.4,55.8 189.5,61.6 187.3,67.3 184.8,73.1 182.0,78.8 179.0,84.3 175.7,89.8 172.2,95.0 168.4,100.0 164.5,104.8 160.4,109.3 156.2,113.6 151.9,117.5 147.5,121.0 143.0,124.2 138.6,127.0"
  ></polygon><polyline
    class="lo"
    points="138.6,143.0 144.1,139.5 149.7,135.6 155.1,131.2 160.5,126.3 165.7,121.1 170.8,115.4 175.7,109.5 180.3,103.2 184.7,96.7 188.8,90.0 192.6,83.1 196.0,76.0 199.1,68.9 201.8,61.7 204.2,54.5 206.1,47.3 207.6,40.3 208.7,33.3 209.4,26.6 209.6,20.0 209.4,13.7 208.7,7.7 207.6,2.0 206.1,-3.3 204.2,-8.3 201.8,-12.8 199.1,-16.8 196.0,-20.4 192.6,-23.4 188.8,-26.0 184.7,-28.0 180.3,-29.4 175.7,-30.3 170.8,-30.7 165.7,-30.4 160.5,-29.7 155.1,-28.3 149.7,-26.4 144.1,-24.0 138.6,-21.0"
  ></polyline><polyline
    class="lo"
    points="138.6,127.0 143.0,124.2 147.5,121.0 151.9,117.5 156.2,113.6 160.4,109.3 164.5,104.8 168.4,100.0 172.2,95.0 175.7,89.8 179.0,84.3 182.0,78.8 184.8,73.1 187.3,67.3 189.5,61.6 191.4,55.8 192.9,50.0 194.1,44.3 195.0,38.7 195.5,33.3 195.7,28.0 195.5,22.9 195.0,18.1 194.1,13.5 192.9,9.2 191.4,5.3 189.5,1.6 187.3,-1.6 184.8,-4.5 182.0,-7.0 179.0,-9.0 175.7,-10.6 172.2,-11.8 168.4,-12.5 164.5,-12.8 160.4,-12.6 156.2,-12.0 151.9,-10.9 147.5,-9.3 143.0,-7.4 138.6,-5.0"
  ></polyline><polyline class="lo" points="142.5,128.6 143.0,136.3"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.4900;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="142.5,128.6 143.0,136.3"></polyline></g
  ><polyline class="lo" points="150.4,122.8 151.7,129.9"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.5088;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="150.4,122.8 151.7,129.9"></polyline></g
  ><polyline class="lo" points="158.1,116.0 160.3,122.3"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.5275;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="158.1,116.0 160.3,122.3"></polyline></g
  ><polyline class="lo" points="165.4,108.3 168.4,113.7"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.5463;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="165.4,108.3 168.4,113.7"></polyline></g
  ><polyline class="lo" points="172.2,99.8 176.1,104.2"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.5650;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="172.2,99.8 176.1,104.2"></polyline></g
  ><polyline class="lo" points="178.5,90.6 183.1,93.9"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.5838;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="178.5,90.6 183.1,93.9"></polyline></g
  ><polyline class="lo" points="184.1,80.8 189.4,83.1"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.6025;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="184.1,80.8 189.4,83.1"></polyline></g
  ><polyline class="lo" points="189.0,70.8 194.7,71.9"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.6213;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="189.0,70.8 194.7,71.9"></polyline></g
  ><polyline class="lo" points="192.9,60.6 199.1,60.5"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.6400;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="192.9,60.6 199.1,60.5"></polyline></g
  ><polyline class="lo" points="196.0,50.4 202.5,49.1"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.6588;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="196.0,50.4 202.5,49.1"></polyline></g
  ><polyline class="lo" points="198.0,40.3 204.8,38.0"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.6775;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="198.0,40.3 204.8,38.0"></polyline></g
  ><polyline class="lo" points="199.1,30.7 206.0,27.2"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.6963;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="199.1,30.7 206.0,27.2"></polyline></g
  ><polyline class="lo" points="199.1,21.5 206.0,17.0"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.7150;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="199.1,21.5 206.0,17.0"></polyline></g
  ><polyline class="lo" points="198.0,13.0 204.8,7.5"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.7338;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="198.0,13.0 204.8,7.5"></polyline></g
  ><polyline class="lo" points="196.0,5.4 202.5,-1.0"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.7525;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="196.0,5.4 202.5,-1.0"></polyline></g
  ><polyline class="lo" points="192.9,-1.4 199.1,-8.5"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.7713;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="192.9,-1.4 199.1,-8.5"></polyline></g
  ><polyline class="lo" points="189.0,-7.0 194.7,-14.8"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.7900;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="189.0,-7.0 194.7,-14.8"></polyline></g
  ><polyline class="lo" points="184.1,-11.5 189.4,-19.8"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.8087;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="184.1,-11.5 189.4,-19.8"></polyline></g
  ><polyline class="lo" points="178.5,-14.7 183.1,-23.4"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.8275;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="178.5,-14.7 183.1,-23.4"></polyline></g
  ><polyline class="lo" points="172.2,-16.6 176.1,-25.5"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.8463;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="172.2,-16.6 176.1,-25.5"></polyline></g
  ><polyline class="lo" points="165.4,-17.3 168.4,-26.2"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.8650;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="165.4,-17.3 168.4,-26.2"></polyline></g
  ><polyline class="lo" points="158.1,-16.5 160.3,-25.4"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.8838;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="158.1,-16.5 160.3,-25.4"></polyline></g
  ><polyline class="lo" points="150.4,-14.5 151.7,-23.1"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.9025;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="150.4,-14.5 151.7,-23.1"></polyline></g
  ><polyline class="lo" points="142.5,-11.1 143.0,-19.4"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.9213;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="142.5,-11.1 143.0,-19.4"></polyline></g
  ><polygon class="ln" points="3.5,76.0 10.4,80.0 10.4,54.0 3.5,50.0"></polygon><polygon
    class="ln"
    points="17.3,76.0 10.4,80.0 10.4,54.0 17.3,50.0"
  ></polygon><polygon class="ln" points="10.4,46.0 17.3,50.0 10.4,54.0 3.5,50.0"></polygon><polygon
    class="ln"
    points="75.3,117.5 82.3,121.5 82.3,95.5 75.3,91.5"
  ></polygon><polygon class="ln" points="89.2,117.5 82.3,121.5 82.3,95.5 89.2,91.5"></polygon><polygon
    class="ln"
    points="82.3,87.5 89.2,91.5 82.3,95.5 75.3,91.5"
  ></polygon><polygon class="ln" points="161.9,167.5 168.9,171.5 168.9,145.5 161.9,141.5"></polygon><polygon
    class="ln"
    points="175.8,167.5 168.9,171.5 168.9,145.5 175.8,141.5"
  ></polygon><polygon class="ln" points="168.9,137.5 175.8,141.5 168.9,145.5 161.9,141.5"></polygon><polygon
    class="ln"
    points="225.2,204.0 232.1,208.0 232.1,182.0 225.2,178.0"
  ></polygon><polygon class="ln" points="239.0,204.0 232.1,208.0 232.1,182.0 239.0,178.0"></polygon><polygon
    class="ln"
    points="232.1,174.0 239.0,178.0 232.1,182.0 225.2,178.0"
  ></polygon><polygon class="ln" points="-8.7,45.0 242.5,190.0 242.5,180.0 -8.7,35.0"></polygon><polygon
    class="ln"
    points="285.8,165.0 242.5,190.0 242.5,180.0 285.8,155.0"
  ></polygon><polygon class="ln" points="34.6,10.0 285.8,155.0 242.5,180.0 -8.7,35.0"></polygon><polyline
    class="lt"
    points="30.3,12.5 281.5,157.5"
  ></polyline><polyline class="lt" points="-4.3,32.5 246.8,177.5"></polyline><g
    ><animateTransform
      attributeName="transform"
      type="translate"
      values="0.0,0.0;20.8,12.0"
      keyTimes="0.0000;1.0000"
      calcMode="linear"
      dur="1.0s"
      repeatCount="indefinite"
    ></animateTransform><polyline class="lt" points="30.3,12.5 -4.3,32.5"></polyline><polyline
      class="lt"
      points="51.1,24.5 16.5,44.5"
    ></polyline><polyline class="lt" points="71.9,36.5 37.2,56.5"></polyline><polyline
      class="lt"
      points="92.7,48.5 58.0,68.5"
    ></polyline><polyline class="lt" points="113.4,60.5 78.8,80.5"></polyline><polyline
      class="lt"
      points="134.2,72.5 99.6,92.5"
    ></polyline><polyline class="lt" points="155.0,84.5 120.4,104.5"></polyline><polyline
      class="lt"
      points="175.8,96.5 141.2,116.5"
    ></polyline><polyline class="lt" points="196.6,108.5 161.9,128.5"></polyline><polyline
      class="lt"
      points="217.4,120.5 182.7,140.5"
    ></polyline><polyline class="lt" points="238.2,132.5 203.5,152.5"></polyline><polyline
      class="lt"
      points="258.9,144.5 224.3,164.5"
    ></polyline></g
  ><g clip-path="url(#c1)"
    ><g
      ><animateTransform
        attributeName="transform"
        type="translate"
        values="0.0,0.0;282.3,163.0"
        keyTimes="0.0000;1.0000"
        calcMode="linear"
        dur="8s"
        begin="-0.0s"
        repeatCount="indefinite"
      ></animateTransform><polygon class="ln" points="-22.5,15.0 0.0,28.0 0.0,10.0 -22.5,-3.0"></polygon><polygon
        class="ln"
        points="22.5,15.0 0.0,28.0 0.0,10.0 22.5,-3.0"
      ></polygon><polygon class="ln" points="0.0,-16.0 22.5,-3.0 0.0,10.0 -22.5,-3.0"></polygon><polygon
        class="lo"
        points="1.7,-8.0 -8.7,-2.0 5.2,0.0"
      ></polygon><polyline class="lo" points="-18.2,10.5 -4.3,18.5"></polyline></g
    ></g
  ><g clip-path="url(#c2)"
    ><g
      ><animateTransform
        attributeName="transform"
        type="translate"
        values="0.0,0.0;282.3,163.0"
        keyTimes="0.0000;1.0000"
        calcMode="linear"
        dur="8s"
        begin="-0.0s"
        repeatCount="indefinite"
      ></animateTransform><polygon class="ink" points="-22.5,15.0 0.0,28.0 0.0,10.0 -22.5,-3.0"></polygon><polygon
        class="ink"
        points="22.5,15.0 0.0,28.0 0.0,10.0 22.5,-3.0"
      ></polygon><polygon class="kf" points="0.0,-16.0 22.5,-3.0 0.0,10.0 -22.5,-3.0"></polygon><polygon
        class="cut"
        points="1.7,-8.0 -8.7,-2.0 5.2,0.0"
      ></polygon><polyline class="ko" points="-18.2,10.5 -4.3,18.5"></polyline></g
    ></g
  ><g clip-path="url(#c1)"
    ><g
      ><animateTransform
        attributeName="transform"
        type="translate"
        values="0.0,0.0;282.3,163.0"
        keyTimes="0.0000;1.0000"
        calcMode="linear"
        dur="8s"
        begin="-2.0s"
        repeatCount="indefinite"
      ></animateTransform><polygon class="ln" points="-22.5,15.0 0.0,28.0 0.0,10.0 -22.5,-3.0"></polygon><polygon
        class="ln"
        points="22.5,15.0 0.0,28.0 0.0,10.0 22.5,-3.0"
      ></polygon><polygon class="ln" points="0.0,-16.0 22.5,-3.0 0.0,10.0 -22.5,-3.0"></polygon><polygon
        class="lo"
        points="1.7,-8.0 -8.7,-2.0 5.2,0.0"
      ></polygon><polyline class="lo" points="-18.2,10.5 -4.3,18.5"></polyline></g
    ></g
  ><g clip-path="url(#c2)"
    ><g
      ><animateTransform
        attributeName="transform"
        type="translate"
        values="0.0,0.0;282.3,163.0"
        keyTimes="0.0000;1.0000"
        calcMode="linear"
        dur="8s"
        begin="-2.0s"
        repeatCount="indefinite"
      ></animateTransform><polygon class="ink" points="-22.5,15.0 0.0,28.0 0.0,10.0 -22.5,-3.0"></polygon><polygon
        class="ink"
        points="22.5,15.0 0.0,28.0 0.0,10.0 22.5,-3.0"
      ></polygon><polygon class="kf" points="0.0,-16.0 22.5,-3.0 0.0,10.0 -22.5,-3.0"></polygon><polygon
        class="cut"
        points="1.7,-8.0 -8.7,-2.0 5.2,0.0"
      ></polygon><polyline class="ko" points="-18.2,10.5 -4.3,18.5"></polyline></g
    ></g
  ><g clip-path="url(#c1)"
    ><g
      ><animateTransform
        attributeName="transform"
        type="translate"
        values="0.0,0.0;282.3,163.0"
        keyTimes="0.0000;1.0000"
        calcMode="linear"
        dur="8s"
        begin="-4.0s"
        repeatCount="indefinite"
      ></animateTransform><polygon class="ln" points="-22.5,15.0 0.0,28.0 0.0,10.0 -22.5,-3.0"></polygon><polygon
        class="ln"
        points="22.5,15.0 0.0,28.0 0.0,10.0 22.5,-3.0"
      ></polygon><polygon class="ln" points="0.0,-16.0 22.5,-3.0 0.0,10.0 -22.5,-3.0"></polygon><polygon
        class="lo"
        points="1.7,-8.0 -8.7,-2.0 5.2,0.0"
      ></polygon><polyline class="lo" points="-18.2,10.5 -4.3,18.5"></polyline></g
    ></g
  ><g clip-path="url(#c2)"
    ><g
      ><animateTransform
        attributeName="transform"
        type="translate"
        values="0.0,0.0;282.3,163.0"
        keyTimes="0.0000;1.0000"
        calcMode="linear"
        dur="8s"
        begin="-4.0s"
        repeatCount="indefinite"
      ></animateTransform><polygon class="ink" points="-22.5,15.0 0.0,28.0 0.0,10.0 -22.5,-3.0"></polygon><polygon
        class="ink"
        points="22.5,15.0 0.0,28.0 0.0,10.0 22.5,-3.0"
      ></polygon><polygon class="kf" points="0.0,-16.0 22.5,-3.0 0.0,10.0 -22.5,-3.0"></polygon><polygon
        class="cut"
        points="1.7,-8.0 -8.7,-2.0 5.2,0.0"
      ></polygon><polyline class="ko" points="-18.2,10.5 -4.3,18.5"></polyline></g
    ></g
  ><g clip-path="url(#c1)"
    ><g
      ><animateTransform
        attributeName="transform"
        type="translate"
        values="0.0,0.0;282.3,163.0"
        keyTimes="0.0000;1.0000"
        calcMode="linear"
        dur="8s"
        begin="-6.0s"
        repeatCount="indefinite"
      ></animateTransform><polygon class="ln" points="-22.5,15.0 0.0,28.0 0.0,10.0 -22.5,-3.0"></polygon><polygon
        class="ln"
        points="22.5,15.0 0.0,28.0 0.0,10.0 22.5,-3.0"
      ></polygon><polygon class="ln" points="0.0,-16.0 22.5,-3.0 0.0,10.0 -22.5,-3.0"></polygon><polygon
        class="lo"
        points="1.7,-8.0 -8.7,-2.0 5.2,0.0"
      ></polygon><polyline class="lo" points="-18.2,10.5 -4.3,18.5"></polyline></g
    ></g
  ><g clip-path="url(#c2)"
    ><g
      ><animateTransform
        attributeName="transform"
        type="translate"
        values="0.0,0.0;282.3,163.0"
        keyTimes="0.0000;1.0000"
        calcMode="linear"
        dur="8s"
        begin="-6.0s"
        repeatCount="indefinite"
      ></animateTransform><polygon class="ink" points="-22.5,15.0 0.0,28.0 0.0,10.0 -22.5,-3.0"></polygon><polygon
        class="ink"
        points="22.5,15.0 0.0,28.0 0.0,10.0 22.5,-3.0"
      ></polygon><polygon class="kf" points="0.0,-16.0 22.5,-3.0 0.0,10.0 -22.5,-3.0"></polygon><polygon
        class="cut"
        points="1.7,-8.0 -8.7,-2.0 5.2,0.0"
      ></polygon><polyline class="ko" points="-18.2,10.5 -4.3,18.5"></polyline></g
    ></g
  ><polygon class="ln" points="232.1,222.0 301.4,262.0 301.4,166.0 232.1,126.0"></polygon><polygon
    class="ln"
    points="365.5,225.0 301.4,262.0 301.4,166.0 365.5,129.0"
  ></polygon><polygon class="ln" points="296.2,89.0 365.5,129.0 301.4,166.0 232.1,126.0"></polygon><polygon
    class="lt"
    points="296.2,95.0 355.1,129.0 301.4,160.0 242.5,126.0"
  ></polygon><g transform="matrix(0.8660 0.5 -0.8660 0.5 298.8 127.5)"
    ><g transform="scale(0.03712) translate(-513 -513)"
      ><path d="M385 180 H518 Q528 180 528 190 V836 Q528 846 518 846 H385 A333 333 0 0 1 385 180 Z" class="kf"
      ></path><circle cx="796" cy="353" r="173" class="kf"></circle><path
        d="M748 595 H961 Q971 595 971 605 V836 Q971 846 961 846 H601 Q591 846 591 836 V752 A157 157 0 0 1 748 595 Z"
        class="kf"
      ></path></g
    ></g
  ><g transform="matrix(0.8660 0.5 0 1 266.7 176.0)"
    ><text class="tk" text-anchor="middle" style="font-size:11px;font-weight:600">ClassroomIO</text></g
  ><g transform="matrix(0.8660 0.5 0 1 266.7 192.0)"
    ><text class="tx" text-anchor="middle" style="font-size:6.5px;font-weight:500">YOUR ACADEMY</text></g
  ><polyline
    class="lo"
    points="131.6,-25.0 126.1,-21.5 120.5,-17.6 115.1,-13.2 109.7,-8.3 104.5,-3.1 99.4,2.6 94.5,8.5 89.9,14.8 85.5,21.3 81.4,28.0 77.6,34.9 74.2,42.0 71.1,49.1 68.4,56.3 66.0,63.5 64.1,70.7 62.6,77.7 61.5,84.7 60.8,91.4 60.6,98.0 60.8,104.3 61.5,110.3 62.6,116.0 64.1,121.3 66.0,126.3 68.4,130.8 71.1,134.8 74.2,138.4 77.6,141.4 81.4,144.0 85.5,146.0 89.9,147.4 94.5,148.3 99.4,148.7 104.5,148.4 109.7,147.7 115.1,146.3 120.5,144.4 126.1,142.0 131.6,139.0"
  ></polyline><polyline
    class="lo"
    points="131.6,-9.0 127.2,-6.2 122.7,-3.0 118.3,0.5 114.0,4.4 109.8,8.7 105.7,13.2 101.8,18.0 98.0,23.0 94.5,28.2 91.2,33.7 88.2,39.2 85.4,44.9 82.9,50.7 80.7,56.4 78.8,62.2 77.3,68.0 76.1,73.7 75.2,79.3 74.7,84.7 74.5,90.0 74.7,95.1 75.2,99.9 76.1,104.5 77.3,108.8 78.8,112.7 80.7,116.4 82.9,119.6 85.4,122.5 88.2,125.0 91.2,127.0 94.5,128.6 98.0,129.8 101.8,130.5 105.7,130.8 109.8,130.6 114.0,130.0 118.3,128.9 122.7,127.3 127.2,125.4 131.6,123.0"
  ></polyline><polygon
    class="fl"
    points="138.6,-21.0 133.0,-17.5 127.5,-13.6 122.0,-9.2 116.6,-4.3 111.4,0.9 106.3,6.6 101.5,12.5 96.8,18.8 92.4,25.3 88.3,32.0 84.6,38.9 81.1,46.0 78.0,53.1 75.3,60.3 73.0,67.5 71.0,74.7 69.5,81.7 68.4,88.7 67.8,95.4 67.5,102.0 67.8,108.3 68.4,114.3 69.5,120.0 71.0,125.3 73.0,130.3 75.3,134.8 78.0,138.8 81.1,142.4 84.6,145.4 88.3,148.0 92.4,150.0 96.8,151.4 101.5,152.3 106.3,152.7 111.4,152.4 116.6,151.7 122.0,150.3 127.5,148.4 133.0,146.0 138.6,143.0 138.6,127.0 134.1,129.4 129.6,131.3 125.2,132.9 120.9,134.0 116.7,134.6 112.6,134.8 108.7,134.5 105.0,133.8 101.4,132.6 98.1,131.0 95.1,129.0 92.3,126.5 89.8,123.6 87.6,120.4 85.8,116.7 84.2,112.8 83.0,108.5 82.1,103.9 81.6,99.1 81.4,94.0 81.6,88.7 82.1,83.3 83.0,77.7 84.2,72.0 85.8,66.2 87.6,60.4 89.8,54.7 92.3,48.9 95.1,43.2 98.1,37.7 101.4,32.2 105.0,27.0 108.7,22.0 112.6,17.2 116.7,12.7 120.9,8.4 125.2,4.5 129.6,1.0 134.1,-2.2 138.6,-5.0"
  ></polygon><polyline
    class="lo"
    points="138.6,-21.0 133.0,-17.5 127.5,-13.6 122.0,-9.2 116.6,-4.3 111.4,0.9 106.3,6.6 101.5,12.5 96.8,18.8 92.4,25.3 88.3,32.0 84.6,38.9 81.1,46.0 78.0,53.1 75.3,60.3 73.0,67.5 71.0,74.7 69.5,81.7 68.4,88.7 67.8,95.4 67.5,102.0 67.8,108.3 68.4,114.3 69.5,120.0 71.0,125.3 73.0,130.3 75.3,134.8 78.0,138.8 81.1,142.4 84.6,145.4 88.3,148.0 92.4,150.0 96.8,151.4 101.5,152.3 106.3,152.7 111.4,152.4 116.6,151.7 122.0,150.3 127.5,148.4 133.0,146.0 138.6,143.0"
  ></polyline><polyline
    class="lo"
    points="138.6,-5.0 134.1,-2.2 129.6,1.0 125.2,4.5 120.9,8.4 116.7,12.7 112.6,17.2 108.7,22.0 105.0,27.0 101.4,32.2 98.1,37.7 95.1,43.2 92.3,48.9 89.8,54.7 87.6,60.4 85.8,66.2 84.2,72.0 83.0,77.7 82.1,83.3 81.6,88.7 81.4,94.0 81.6,99.1 82.1,103.9 83.0,108.5 84.2,112.8 85.8,116.7 87.6,120.4 89.8,123.6 92.3,126.5 95.1,129.0 98.1,131.0 101.4,132.6 105.0,133.8 108.7,134.5 112.6,134.8 116.7,134.6 120.9,134.0 125.2,132.9 129.6,131.3 134.1,129.4 138.6,127.0"
  ></polyline><polyline class="lo" points="134.6,-6.6 134.1,-14.3"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.0400;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="134.6,-6.6 134.1,-14.3"></polyline></g
  ><polyline class="lo" points="126.7,-0.8 125.4,-7.9"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.0587;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="126.7,-0.8 125.4,-7.9"></polyline></g
  ><polyline class="lo" points="119.1,6.0 116.9,-0.3"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.0775;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="119.1,6.0 116.9,-0.3"></polyline></g
  ><polyline class="lo" points="111.8,13.7 108.7,8.3"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.0963;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="111.8,13.7 108.7,8.3"></polyline></g
  ><polyline class="lo" points="104.9,22.2 101.0,17.8"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.1150;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="104.9,22.2 101.0,17.8"></polyline></g
  ><polyline class="lo" points="98.6,31.4 94.0,28.1"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.1338;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="98.6,31.4 94.0,28.1"></polyline></g
  ><polyline class="lo" points="93.0,41.2 87.8,38.9"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.1525;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="93.0,41.2 87.8,38.9"></polyline></g
  ><polyline class="lo" points="88.2,51.2 82.4,50.1"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.1713;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="88.2,51.2 82.4,50.1"></polyline></g
  ><polyline class="lo" points="84.2,61.4 78.0,61.5"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.1900;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="84.2,61.4 78.0,61.5"></polyline></g
  ><polyline class="lo" points="81.2,71.6 74.6,72.9"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.2087;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="81.2,71.6 74.6,72.9"></polyline></g
  ><polyline class="lo" points="79.1,81.7 72.3,84.0"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.2275;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="79.1,81.7 72.3,84.0"></polyline></g
  ><polyline class="lo" points="78.1,91.3 71.2,94.8"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.2463;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="78.1,91.3 71.2,94.8"></polyline></g
  ><polyline class="lo" points="78.1,100.5 71.2,105.0"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.2650;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="78.1,100.5 71.2,105.0"></polyline></g
  ><polyline class="lo" points="79.1,109.0 72.3,114.5"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.2838;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="79.1,109.0 72.3,114.5"></polyline></g
  ><polyline class="lo" points="81.2,116.6 74.6,123.0"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.3025;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="81.2,116.6 74.6,123.0"></polyline></g
  ><polyline class="lo" points="84.2,123.4 78.0,130.5"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.3212;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="84.2,123.4 78.0,130.5"></polyline></g
  ><polyline class="lo" points="88.2,129.0 82.4,136.8"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.3400;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="88.2,129.0 82.4,136.8"></polyline></g
  ><polyline class="lo" points="93.0,133.5 87.8,141.8"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.3588;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="93.0,133.5 87.8,141.8"></polyline></g
  ><polyline class="lo" points="98.6,136.7 94.0,145.4"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.3775;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="98.6,136.7 94.0,145.4"></polyline></g
  ><polyline class="lo" points="104.9,138.6 101.0,147.5"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.3962;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="104.9,138.6 101.0,147.5"></polyline></g
  ><polyline class="lo" points="111.8,139.3 108.7,148.2"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.4150;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="111.8,139.3 108.7,148.2"></polyline></g
  ><polyline class="lo" points="119.1,138.5 116.9,147.4"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.4338;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="119.1,138.5 116.9,147.4"></polyline></g
  ><polyline class="lo" points="126.7,136.5 125.4,145.1"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.4525;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="126.7,136.5 125.4,145.1"></polyline></g
  ><polyline class="lo" points="134.6,133.1 134.1,141.4"></polyline><g
    ><animate
      attributeName="opacity"
      values="0;1;0"
      keyTimes="0.0000;0.4712;0.9700"
      calcMode="discrete"
      dur="8s"
      repeatCount="indefinite"
    ></animate><polyline class="tr" points="134.6,133.1 134.1,141.4"></polyline></g
  ><polygon class="ln" points="109.1,-6.0 116.0,-2.0 116.0,-34.0 109.1,-38.0"></polygon><polygon
    class="ln"
    points="168.0,-32.0 116.0,-2.0 116.0,-34.0 168.0,-64.0"
  ></polygon><polygon class="ln" points="161.1,-68.0 168.0,-64.0 116.0,-34.0 109.1,-38.0"></polygon><g
    transform="matrix(0.8660 -0.5 0 1 142.0 -27.0)"
    ><text class="tk" text-anchor="middle" style="font-size:11px;font-weight:700">48 HOURS</text></g
  >
</MachineFrame>
