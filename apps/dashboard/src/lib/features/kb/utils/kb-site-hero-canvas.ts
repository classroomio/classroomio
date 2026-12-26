import type { TKbSiteHeroStyle } from '@cio/utils/validation/kb';

export type KbSiteAnimatedHero = Exclude<TKbSiteHeroStyle, 'image'>;

export type KbHeroRenderer = {
  draw: (seconds: number) => void;
  destroy: () => void;
};

type Rgb = [number, number, number];

const DOT_GAP = 18;
const POINTER_RADIUS = 130;

function fitCanvas(canvas: HTMLCanvasElement, ratio: number) {
  const width = Math.round(canvas.clientWidth * ratio);
  const height = Math.round(canvas.clientHeight * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

/** A dot grid in the accent colour that ripples slowly, stays quiet behind the centred text and brightens near the pointer. */
export function createKbHeroDots(canvas: HTMLCanvasElement, accent: Rgb): KbHeroRenderer | null {
  const context = canvas.getContext('2d');
  const host = canvas.closest<HTMLElement>('[data-kb-hero]') ?? canvas.parentElement;
  if (!context || !host) return null;

  const pointer = { x: -999, y: -999 };
  const rgb = accent.join(',');
  let lastSeconds = 0;

  const handleMove = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    pointer.x = event.clientX - box.left;
    pointer.y = event.clientY - box.top;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) draw(lastSeconds);
  };
  const handleLeave = () => {
    pointer.x = -999;
    pointer.y = -999;
  };
  host.addEventListener('pointermove', handleMove);
  host.addEventListener('pointerleave', handleLeave);

  function draw(seconds: number) {
    lastSeconds = seconds;
    const ratio = Math.min(devicePixelRatio, 2);
    fitCanvas(canvas, ratio);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    context!.setTransform(ratio, 0, 0, ratio, 0, 0);
    context!.clearRect(0, 0, width, height);

    for (let y = DOT_GAP / 2; y < height; y += DOT_GAP) {
      for (let x = (width % DOT_GAP) / 2; x < width; x += DOT_GAP) {
        const wave =
          Math.sin(x * 0.011 + seconds * 0.9 + Math.sin(y * 0.013 + seconds * 0.5) * 1.6) *
          Math.cos(y * 0.012 - seconds * 0.6 + x * 0.003);
        const lift = Math.max(0, wave) ** 1.5;
        const near = Math.max(0, 1 - Math.hypot(x - pointer.x, y - pointer.y) / POINTER_RADIUS);
        const offsetX = (x - width / 2) / Math.min(width * 0.5, 400);
        const offsetY = (y - height * 0.46) / (height * 0.46);
        const clear = Math.min(1, Math.max(0.1, (offsetX * offsetX + offsetY * offsetY - 0.35) * 1.5));
        const fade = Math.min(1, (height - y) / (height * 0.3));
        const alpha = Math.min(1, (0.14 + lift * 0.75) * clear + near * 0.55) * fade;
        context!.fillStyle = `rgba(${rgb},${alpha})`;
        context!.beginPath();
        context!.arc(x, y, 1.1 + lift * 2.1 * clear + near * 1.8, 0, Math.PI * 2);
        context!.fill();
      }
    }
  }

  return {
    draw,
    destroy: () => {
      host.removeEventListener('pointermove', handleMove);
      host.removeEventListener('pointerleave', handleLeave);
    }
  };
}

const SILK_VERTEX = 'attribute vec2 at; void main(){ gl_Position = vec4(at, 0., 1.); }';

const SILK_FRAGMENT = `precision highp float;
uniform vec2 size;
uniform float time;
uniform vec3 mainColor;
uniform vec3 shiftColor;
float lum(vec3 c){ return dot(pow(c, vec3(2.2)), vec3(.2126,.7152,.0722)); }
vec3 cap(vec3 c, float most){ float l = lum(c); return l > most ? c * pow(most / l, 1. / 2.2) : c; }
void main(){
  vec2 p = gl_FragCoord.xy / size.y; p.x -= size.x / size.y * .5; p *= 1.5;
  float t = time * .16;
  for (float i = 1.; i < 5.; i++) { p.x += .55 / i * sin(i * 1.7 * p.y + t * 1.6 + i); p.y += .42 / i * cos(i * 1.5 * p.x + t * 1.2 + i * 2.); }
  float fold = .5 + .5 * sin(p.x * 2.2 + p.y * 1.4);
  float sheen = pow(.5 + .5 * sin(p.x * 3.1 - p.y * 2.3 + t), 5.);
  vec3 base = cap(mainColor, .13);
  vec3 shifted = cap(shiftColor, .14);
  vec3 c = mix(base * .3, base, smoothstep(0., 1., fold));
  c = mix(c, shifted, .55 * smoothstep(.3, 1., .5 + .5 * sin(p.y * 2.4 + t)));
  c = cap(c + sheen * .16, .17);
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(c + (grain - .5) * .035, 1.);
}`;

/**
 * Slow folds of light that blend a main colour into a shifted one, drawn with WebGL. Brightness is capped so white
 * text stays readable with any colours. Returns null without WebGL, leaving the flat background behind the canvas.
 */
export function createKbHeroSilk(canvas: HTMLCanvasElement, colors: [Rgb, Rgb]): KbHeroRenderer | null {
  const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true });
  if (!gl) return null;

  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, SILK_VERTEX],
    [gl.FRAGMENT_SHADER, SILK_FRAGMENT]
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;

    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;

    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, 'at');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const sizeLocation = gl.getUniformLocation(program, 'size');
  const timeLocation = gl.getUniformLocation(program, 'time');
  const mainLocation = gl.getUniformLocation(program, 'mainColor');
  const shiftLocation = gl.getUniformLocation(program, 'shiftColor');
  const [mainUnit, shiftUnit] = colors.map((color) => color.map((channel) => channel / 255));

  return {
    draw: (seconds) => {
      fitCanvas(canvas, 1);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(sizeLocation, canvas.width, canvas.height);
      gl.uniform1f(timeLocation, seconds + 20);
      gl.uniform3fv(mainLocation, mainUnit);
      gl.uniform3fv(shiftLocation, shiftUnit);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    destroy: () => gl.getExtension('WEBGL_lose_context')?.loseContext()
  };
}
