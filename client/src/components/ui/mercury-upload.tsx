'use client';

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent as RDragEvent,
} from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '../../core/lib/utils';

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const chrome = (o: {
  uniforms: string;
  map: string;
  thick: string;
  shadow: [number, number, number, number];
  warp?: string;
}) => `
precision highp float;
uniform vec2 uRes, uOff;
uniform float uDpr, uT, uFlow;
${o.uniforms}
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float smin(float a, float b, float k){ float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float sdE(vec2 p, vec4 b){ vec2 q = (p - b.xy) / b.zw; return (length(q) - 1.0) * min(b.z, b.w); }
float sdRound(vec2 p, vec2 c, vec2 h, float r){ vec2 q = abs(p - c) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float envL(vec3 r, float t){
  float az = atan(r.x, r.z) + t * 0.12;
  float y = r.y + 0.035 * sin(az * 3.0 + t * 0.5);
  float sky = 0.42 + 0.55 * smoothstep(0.0, 0.85, y);
  float box = exp(-pow((y - 0.58) * 4.5, 2.0)) * exp(-pow((az + 0.55) * 1.4, 2.0)) * 1.1;
  float box2 = exp(-pow((y - 0.40) * 6.0, 2.0)) * exp(-pow((az - 1.4) * 1.8, 2.0)) * 0.5;
  float stripe = exp(-pow((y - 0.24) * 14.0, 2.0)) * 0.28;
  float fl = 0.24 + 0.16 * smoothstep(-1.0, -0.15, y);
  float b = mix(fl, sky + box + box2 + stripe, smoothstep(-0.07, 0.015, y));
  b *= 1.0 - 0.55 * exp(-pow((y + 0.02) * 24.0, 2.0));
  return b;
}
${o.map}
void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr + uOff;
  float d = map(p);
  if (d > ${(Math.hypot(o.shadow[0], o.shadow[1]) + o.shadow[2] * 1.6 + 2).toFixed(1)}) { gl_FragColor = vec4(0.0); return; }
  float sh = (1.0 - smoothstep(-${o.shadow[2].toFixed(1)}, ${(o.shadow[2] * 1.6).toFixed(1)}, map(p - vec2(${o.shadow[0].toFixed(1)}, ${o.shadow[1].toFixed(1)})))) * ${o.shadow[3].toFixed(2)};
  float a = clamp(-d * uDpr + 0.5, 0.0, 1.0);
  if (a <= 0.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, sh); return; }
  float R = ${o.thick};
  float x = clamp(-d / R, 0.0, 1.0);
  float h = sqrt(max(1.0 - (1.0 - x) * (1.0 - x), 0.0));
  vec2 e = vec2(0.6, 0.0);
  vec2 g = vec2(map(p + e.xy) - map(p - e.xy), map(p + e.yx) - map(p - e.yx)) / 1.2;
  g.y = -g.y;
  float t = uT * (1.0 + uFlow * 2.2);
  vec2 sw = vec2(vnoise(p * 0.035 + vec2(t * 0.3, 0.0)), vnoise(p * 0.035 + vec2(4.1, t * 0.27))) - 0.5;
  vec2 sl = g * (1.0 - x) / max(h, 0.1) + sw * (0.16 + 0.3 * uFlow) * (0.4 + 0.6 * h);
  ${o.warp ?? ''}
  vec3 c;
  for (int j = 0; j < 3; j++) {
    float f = 1.0 + (float(j) - 1.0) * 0.06;
    vec3 nn = normalize(vec3(sl * f, 1.0));
    vec3 rr = reflect(normalize(vec3(0.0, 0.1, -1.0)), nn);
    float v = envL(rr, t);
    if (j == 0) c.r = v; else if (j == 1) c.g = v; else c.b = v;
  }
  vec3 n = normalize(vec3(sl, 1.0));
  vec3 r = reflect(normalize(vec3(0.0, 0.1, -1.0)), n);
  // Tint liquid reflections with DocMind Primary Coral (#FF385C) & Crimson (#E00B41)
  vec3 coralBase = mix(vec3(0.88, 0.04, 0.25), vec3(1.0, 0.22, 0.36), smoothstep(-0.3, 0.4, r.y));
  float spec = pow(max(c.r, 0.0), 2.4);
  c = coralBase * (0.65 + 0.35 * c) + vec3(1.0, 0.88, 0.91) * spec * 0.55;
  float fres = pow(1.0 - n.z, 2.0);
  c += vec3(1.0, 0.55, 0.65) * fres * 0.18;
  c *= 0.78 + 0.22 * smoothstep(0.0, 0.14, x);
  gl_FragColor = vec4(c * a, a + sh * (1.0 - a));
}`;

const within = (host: HTMLElement, el: Element, pad = 0) => {
  const s = host.getBoundingClientRect();
  const b = el.getBoundingClientRect();
  const k = s.width / (host.offsetWidth || 1);
  return {
    l: (b.left - s.left) / k - pad,
    t: (b.top - s.top) / k - pad,
    r: (b.right - s.left) / k + pad,
    b: (b.bottom - s.top) / k + pad,
  };
};

function fitCanvas(
  cv: HTMLCanvasElement,
  host: HTMLElement,
  area: { l: number; t: number; r: number; b: number }
) {
  const k = host.getBoundingClientRect().width / (host.offsetWidth || 1);
  const l = Math.max(0, Math.floor(area.l));
  const t = Math.max(0, Math.floor(area.t));
  const w = Math.max(1, Math.min(host.offsetWidth, Math.ceil(area.r)) - l);
  const h = Math.max(1, Math.min(host.offsetHeight, Math.ceil(area.b)) - t);
  const dpr = Math.min(2, window.devicePixelRatio || 1) * k;
  Object.assign(cv.style, { left: `${l}px`, top: `${t}px`, width: `${w}px`, height: `${h}px` });
  cv.width = Math.max(1, Math.round(w * dpr));
  cv.height = Math.max(1, Math.round(h * dpr));
  return { dpr, off: [l, t] as const };
}

function glSetup(cv: HTMLCanvasElement, frag: string) {
  const g = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!g) return null;
  const mk = (type: number, src: string) => {
    const s = g.createShader(type);
    if (!s) return null;
    g.shaderSource(s, src);
    g.compileShader(s);
    if (!g.getShaderParameter(s, g.COMPILE_STATUS)) {
      console.warn(g.getShaderInfoLog(s));
    }
    return s;
  };
  const pr = g.createProgram();
  const vs = mk(g.VERTEX_SHADER, VERT);
  const fs = mk(g.FRAGMENT_SHADER, frag);
  if (!pr || !vs || !fs) return null;
  g.attachShader(pr, vs);
  g.attachShader(pr, fs);
  g.linkProgram(pr);
  if (!g.getProgramParameter(pr, g.LINK_STATUS)) return null;
  g.useProgram(pr);
  const b = g.createBuffer();
  g.bindBuffer(g.ARRAY_BUFFER, b);
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
  const loc = g.getAttribLocation(pr, 'p');
  g.enableVertexAttribArray(loc);
  g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
  const U = (n: string) => g.getUniformLocation(pr, n);
  return { g, U };
}

const FRAG = chrome({
  uniforms:
    'uniform vec4 uPool; uniform vec3 uHang; uniform vec4 uDrop[6]; uniform vec2 uRip[4];',
  thick: '8.0',
  shadow: [0, 2, 3, 0.18],
  map: `
float map(vec2 p){
  float d = uPool.w > 0.5 ? sdRound(p, uPool.xy, vec2(uPool.z + uPool.w, uPool.w), uPool.w) : 1e5;
  if (uHang.z > 0.3) d = min(d, length(p - uHang.xy) - uHang.z);
  for (int i = 0; i < 6; i++) {
    vec4 q = uDrop[i];
    if (q.z > 0.1) {
      float e = sdE(p, q);
      float kh = 5.0 * (1.0 - smoothstep(4.0, 22.0, q.y - uHang.y));
      d = smin(d, e, max(kh, 4.0 * (1.0 - smoothstep(0.0, 14.0, uPool.y - q.y))) + 0.01);
    }
  }
  return d;
}`,
  warp: `
  for (int i = 0; i < 4; i++) {
    vec2 r0 = uRip[i];
    if (r0.y >= 0.0 && r0.y < 1.0) {
      float dx = p.x - r0.x, s0 = sign(dx);
      float ph = abs(dx) - r0.y * 150.0;
      float wv = exp(-ph * ph / 40.0) * (1.0 - r0.y) * exp(-abs(p.y - uPool.y) / 12.0);
      sl.x += s0 * -ph / 6.0 * wv * 0.7;
    }
  }`,
});

type Phase = 'idle' | 'uploading' | 'pulling' | 'done';
interface Drop {
  x: number;
  y: number;
  vy: number;
  r: number;
  on: boolean;
}

export interface MercuryUploadProps {
  /** Controlled filename for live ingestion queue mode. */
  fileName?: string;
  /** Controlled formatted size label (e.g. "7.9 MB"). */
  fileSizeLabel?: string;
  /** Controlled human-readable stage text (e.g. "Reading text", "Indexing", "Ready"). */
  statusText?: string;
  /** Controlled error state for failed jobs. */
  errorMessage?: string;
  /** Marks controlled mode as failed. */
  isFailed?: boolean;
  /** Real progress from 0 to 1. */
  progress?: number;
  /** Optional dismiss handler when completed or failed. */
  onDismiss?: () => void;
  /** Standalone mode: uploads a sample file automatically until user interaction. */
  autoplay?: boolean;
  /** Standalone mode: called when user picks or drops a file. */
  onUpload?: (file: File) => void;
  className?: string;
}

function getFormatBadgeClass(ext: string): string {
  switch (ext) {
    case 'PDF':
      return 'bg-pdf-bg text-pdf-text border-pdf-border';
    case 'DOCX':
    case 'DOC':
      return 'bg-docx-bg text-docx-text border-docx-border';
    case 'XLSX':
    case 'XLS':
      return 'bg-xlsx-bg text-xlsx-text border-xlsx-border';
    case 'PPTX':
    case 'PPT':
      return 'bg-pptx-bg text-pptx-text border-pptx-border';
    case 'MD':
      return 'bg-md-bg text-md-text border-md-border';
    case 'TXT':
      return 'bg-txt-bg text-txt-text border-txt-border';
    case 'CSV':
      return 'bg-csv-bg text-csv-text border-csv-border';
    default:
      return 'bg-surface-subtle text-on-surface border-outline';
  }
}

/**
 * MercuryUpload: liquid-drop progress visualization adapted to DocMind's flat-material design tokens.
 * Supports both standalone dropzone mode and controlled live queue mode driven by BullMQ SSE progress.
 */
export function MercuryUpload({
  fileName,
  fileSizeLabel,
  statusText,
  errorMessage,
  isFailed = false,
  progress,
  onDismiss,
  autoplay = false,
  onUpload,
  className,
}: MercuryUploadProps) {
  const isControlled = Boolean(fileName);
  const reduce = useReducedMotion() ?? false;
  const wrap = useRef<HTMLDivElement>(null);
  const chan = useRef<HTMLDivElement>(null);
  const chip = useRef<HTMLDivElement>(null);
  const cvs = useRef<HTMLCanvasElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const touched = useRef(false);

  const [internalFile, setInternalFile] = useState<{ name: string; size: string } | null>(null);
  const [phase, setPhase] = useState<Phase>(isControlled ? 'uploading' : 'idle');
  const phaseRef = useRef<Phase>(isControlled ? 'uploading' : 'idle');
  useLayoutEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const prog = useRef(progress ?? 0);
  const ext = useRef<number | undefined>(progress);
  useLayoutEffect(() => {
    ext.current = progress;
  }, [progress]);

  const [pct, setPct] = useState(Math.round((progress ?? 0) * 100));
  const [gl, setGl] = useState(true);
  const [over, setOver] = useState(false);

  useEffect(() => {
    if (!isControlled) return;
    const clamped = Math.max(0, Math.min(1, progress ?? 0));
    prog.current = clamped;
    setPct(Math.round(clamped * 100));
    if (isFailed) {
      phaseRef.current = 'idle';
      setPhase('idle');
    } else if (clamped >= 1 && phaseRef.current === 'idle') {
      phaseRef.current = 'done';
      setPhase('done');
    } else if (clamped < 1 && phaseRef.current !== 'uploading') {
      phaseRef.current = 'uploading';
      setPhase('uploading');
    }
  }, [isControlled, progress, isFailed]);

  const begin = (name: string, bytes: number) => {
    const size =
      bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`;
    setInternalFile({ name, size });
    prog.current = 0;
    setPct(0);
    phaseRef.current = 'uploading';
    setPhase('uploading');
  };

  const reset = () => {
    setInternalFile(null);
    prog.current = 0;
    setPct(0);
    phaseRef.current = 'idle';
    setPhase('idle');
  };

  useEffect(() => {
    const cv = cvs.current;
    const st = wrap.current;
    if (!cv || !st) return;
    const w = glSetup(cv, FRAG);
    if (!w) setGl(false);
    const { g, U } = w ?? { g: null as unknown as WebGLRenderingContext, U: () => null };
    const uRes = U('uRes');
    const uDpr = U('uDpr');
    const uT = U('uT');
    const uFlow = U('uFlow');
    const uPool = U('uPool');
    const uHang = U('uHang');
    const uDrop = U('uDrop');
    const uRip = U('uRip');
    let dpr = 1;
    let off: readonly [number, number] = [0, 0];
    const uOff = U('uOff');

    const size = () => {
      if (!chan.current) return;
      const c = within(st, chan.current, 12);
      const f = fitCanvas(cv, st, { l: c.l, t: 24, r: c.r, b: c.b + 6 });
      dpr = f.dpr;
      off = f.off;
      if (g) g.viewport(0, 0, cv.width, cv.height);
    };
    size();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(size) : null;
    ro?.observe(st);

    const drops: Drop[] = [];
    const rips: { x: number; age: number }[] = [];
    let raf = 0;
    let last = performance.now();
    let time = 1;
    let hang = 0;
    let shown = ext.current ?? 0;
    let half = 0;
    let rad = 0;
    let vHalf = 0;
    let vRad = 0;
    let pulled = 0;
    let flow = 0;
    const D = new Float32Array(24);
    const R = new Float32Array(8);

    const draw = (now: number) => {
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      if (!chan.current) {
        raf = requestAnimationFrame(draw);
        return;
      }
      const sr = st.getBoundingClientRect();
      const k = sr.width / (st.offsetWidth || 1);
      const cr = chan.current.getBoundingClientRect();
      const hr = chip.current?.getBoundingClientRect();
      const cx = (cr.left + cr.width / 2 - sr.left) / k;
      const cy = (cr.top + cr.height / 2 - sr.top) / k;
      const hw = cr.width / k / 2 - 4;
      const r0 = cr.height / k / 2 - 4;
      const sx = cx;
      const sy = hr ? (hr.bottom - sr.top) / k + 1 : cy - 58;
      const ph = phaseRef.current;

      if (ph === 'uploading') {
        if (ext.current !== undefined) {
          prog.current = Math.max(0, Math.min(1, ext.current));
        } else {
          prog.current = Math.min(
            1,
            prog.current +
              dt * (0.12 + 0.22 * Math.max(0, Math.sin(now / 420)) + 0.06 * Math.sin(now / 130))
          );
        }
        setPct(Math.round(prog.current * 100));
      }

      if (ph === 'uploading' && !reduce) {
        if (prog.current < shown) {
          shown = prog.current;
        }
        const owed = prog.current - shown;
        hang = Math.min(1, hang + dt * (owed > 0.02 ? 3.4 : 0.75));
        if (hang >= 1 && (owed > 0.02 || prog.current < 1) && drops.filter((d) => d.on).length < 6) {
          drops.push({
            x: sx + (Math.random() - 0.5) * 1.5,
            y: sy + 9,
            vy: 20,
            r: 5.5,
            on: true,
          });
          hang = 0.15;
        }
      } else {
        hang = Math.max(0, hang - dt * 3);
      }

      if (reduce && ph === 'uploading') shown = prog.current;

      for (const d of drops) {
        if (!d.on) continue;
        d.vy += 1500 * dt;
        d.y += d.vy * dt;
        const surf = cy - (half > 0 || rad > 0.5 ? rad : -r0);
        if (d.y > surf - 2) {
          d.on = false;
          shown = Math.min(prog.current, shown + 0.075 + Math.random() * 0.03);
          rips.push({ x: d.x, age: 0 });
          if (rips.length > 4) rips.shift();
        }
      }
      for (let i = drops.length - 1; i >= 0; i--) {
        if (!drops[i].on) drops.splice(i, 1);
      }
      for (const r of rips) r.age += dt / 0.9;

      if (ph === 'uploading' && prog.current >= 1 && (shown >= 0.999 || reduce) && !drops.length) {
        shown = 1;
        phaseRef.current = 'pulling';
        setPhase('pulling');
        pulled = now;
      }
      if (
        ph === 'uploading' &&
        prog.current >= 1 &&
        shown < 1 &&
        !drops.length &&
        prog.current - shown <= 0.02
      ) {
        shown = Math.min(1, shown + 0.08);
      }

      const wantHalf = ph === 'pulling' || ph === 'done' ? 0 : shown * hw - r0;
      const wantRad = ph === 'pulling' || ph === 'done' ? r0 * 2.05 : shown > 0.001 ? r0 : 0;

      if (ph === 'pulling' || ph === 'done') {
        vHalf += ((wantHalf - half) * 60 - vHalf * 9) * dt;
        half += vHalf * dt;
        vRad += ((wantRad - rad) * 170 - vRad * 11) * dt;
        rad += vRad * dt;
        if (ph === 'pulling' && now - pulled > 900) {
          phaseRef.current = 'done';
          setPhase('done');
        }
      } else {
        half += (Math.max(0, wantHalf) - half) * Math.min(1, dt * 7);
        vHalf = 0;
        rad += (wantRad - rad) * Math.min(1, dt * 9);
        vRad = 0;
      }

      if (ph === 'idle') {
        shown = 0;
        drops.length = 0;
      }
      flow += ((drops.length || ph === 'pulling' ? 1 : 0) - flow) * Math.min(1, dt * 4);
      time += dt;

      if (g) {
        D.fill(0);
        drops.slice(0, 6).forEach((d, i) => {
          const st2 = Math.min(1.7, 1 + d.vy / 900);
          D.set([d.x, d.y, d.r / Math.sqrt(st2), d.r * st2], i * 4);
        });
        R.fill(-1);
        rips.forEach((r, i) => R.set([r.x, r.age], i * 2));
        g.clearColor(0, 0, 0, 0);
        g.clear(g.COLOR_BUFFER_BIT);
        g.uniform2f(uRes, cv.width, cv.height);
        g.uniform2f(uOff, off[0], off[1]);
        g.uniform1f(uDpr, dpr);
        g.uniform1f(uT, time);
        g.uniform1f(uFlow, flow * 0.5);
        g.uniform4f(uPool, cx, cy, Math.max(0, half), Math.max(0, rad));
        g.uniform3f(uHang, sx, sy + 1 + hang * 4.5, ph === 'uploading' ? 2 + hang * 4.5 : 0);
        g.uniform4fv(uDrop, D);
        g.uniform2fv(uRip, R);

        g.enable(g.SCISSOR_TEST);
        const px = (v: number) => Math.round(v * dpr);
        const H = cv.height;
        const chT = cy - r0 * 2.6 - 14 - off[1];
        const chB = cy + r0 * 2.6 + 12 - off[1];
        g.scissor(0, H - px(chB), cv.width, px(chB - chT));
        g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
        if (ph === 'uploading' || drops.length) {
          const colL = sx - 16 - off[0];
          g.scissor(px(colL), H - px(chT), px(32), px(chT));
          g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
        }
        g.disable(g.SCISSOR_TEST);
      }
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [reduce]);

  useEffect(() => {
    if (!autoplay || isControlled) return;
    let live = true;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      await sleep(900);
      while (live && !touched.current) {
        begin('Q3-board-deck.pdf', 4_200_000);
        while (live && phaseRef.current !== 'done') await sleep(200);
        await sleep(2600);
        if (!live || touched.current) break;
        reset();
        await sleep(1400);
      }
    })();
    return () => {
      live = false;
    };
  }, [autoplay, isControlled]);

  const activeFile = isControlled
    ? { name: fileName!, size: fileSizeLabel ?? '' }
    : internalFile;

  const pick = (f?: File | null) => {
    if (!f || isControlled) return;
    touched.current = true;
    onUpload?.(f);
    begin(f.name, f.size);
  };

  const drop = (e: RDragEvent) => {
    if (isControlled) return;
    e.preventDefault();
    setOver(false);
    pick(e.dataTransfer.files?.[0]);
  };

  const done = phase === 'done' && !isFailed;
  const extLabel = activeFile?.name.split('.').pop()?.slice(0, 4).toUpperCase() ?? 'FILE';

  return (
    <div
      ref={wrap}
      onDragOver={
        isControlled
          ? undefined
          : (e) => {
              e.preventDefault();
              setOver(true);
            }
      }
      onDragLeave={isControlled ? undefined : () => setOver(false)}
      onDrop={drop}
      className={cn(
        'relative w-full select-none overflow-hidden rounded-card border bg-surface px-5 pb-4 pt-4 shadow-sm transition-colors duration-instant ease-instant',
        isFailed
          ? 'border-status-failed-border bg-status-failed-bg/30'
          : over
            ? 'border-dashed border-primary bg-surface-accent-subtle/40'
            : 'border-outline',
        className
      )}
    >
      {!isControlled ? (
        <input
          ref={picker}
          type="file"
          className="hidden"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      ) : null}

      {onDismiss && (done || isFailed) ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={`Dismiss ${activeFile?.name ?? 'upload'}`}
          className="absolute right-3 top-3 z-[3] rounded-pill p-1 text-on-surface-variant transition-colors duration-instant ease-instant hover:bg-surface-subtle hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ) : null}

      <div className="flex min-h-[76px] items-start justify-center">
        <AnimatePresence mode="popLayout" initial={false}>
          {activeFile ? (
            <motion.div
              key="chip"
              ref={chip}
              initial={{ opacity: 0, y: -10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.175, ease: [0.4, 0, 0.2, 1] }}
              className="relative z-[2] flex max-w-full items-center gap-3 rounded-md border border-outline bg-surface px-3.5 py-2 shadow-sm"
            >
              <span
                className={cn(
                  'grid h-8 w-9 shrink-0 place-items-center rounded-md border font-t05 text-t05 font-bold tracking-wide',
                  getFormatBadgeClass(extLabel)
                )}
              >
                {extLabel}
              </span>
              <span className="min-w-0">
                <span className="block max-w-[240px] truncate font-t04 text-t04-medium text-on-surface">
                  {activeFile.name}
                </span>
                <span
                  className={cn(
                    'block font-t05 text-t05 tabular-nums',
                    isFailed
                      ? 'text-status-failed-text'
                      : done
                        ? 'text-status-ready-text'
                        : 'text-on-surface-variant'
                  )}
                >
                  {isFailed ? (
                    <span className="inline-flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{errorMessage || 'Processing failed'}</span>
                    </span>
                  ) : done ? (
                    `${activeFile.size} · Ready · 100%`
                  ) : (
                    `${activeFile.size}${statusText ? ` · ${statusText}` : ''} · ${pct}%`
                  )}
                </span>
              </span>
            </motion.div>
          ) : (
            <motion.button
              key="pick"
              type="button"
              onClick={() => {
                touched.current = true;
                picker.current?.click();
              }}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="mt-2 rounded-pill border border-outline bg-surface px-4 py-2 font-t04 text-t04-medium text-on-surface transition-colors duration-instant ease-instant hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            >
              Choose a file, or drop one here
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <div className="relative mx-auto mt-2 h-[22px] w-full max-w-[340px]">
        <div
          ref={chan}
          className="absolute inset-0 rounded-pill border border-outline bg-surface-subtle shadow-[inset_0_1px_3px_rgba(0,0,0,0.08)]"
        >
          {!gl && !isFailed ? (
            <div
              aria-hidden="true"
              className="absolute inset-y-[3px] left-1/2 -translate-x-1/2 rounded-pill bg-primary transition-[width] duration-standard ease-standard"
              style={{ width: `${pct}%` }}
            />
          ) : null}
        </div>
        <AnimatePresence>
          {done ? (
            <motion.span
              key="ok"
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.175, ease: [0.4, 0, 0.2, 1] }}
              className="absolute left-1/2 top-1/2 z-[2] flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-pill bg-status-ready-bg text-status-ready-text border border-status-ready-border"
              aria-hidden="true"
            >
              <Check className="h-3 w-3" strokeWidth={2.6} />
            </motion.span>
          ) : null}
        </AnimatePresence>
      </div>

      <div className="mt-3 flex h-5 items-center justify-center" aria-live="polite">
        {done && !isControlled ? (
          <button
            type="button"
            onClick={() => {
              touched.current = true;
              reset();
            }}
            className="rounded-pill px-3 py-0.5 font-t05 text-t05 text-on-surface-variant transition-colors duration-instant hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
          >
            Upload another
          </button>
        ) : (
          <p className="m-0 font-t05 text-t05 text-on-surface-variant">
            {isFailed
              ? 'Could not complete indexing'
              : done
                ? 'Ready to search & chat'
                : phase === 'pulling'
                  ? 'Finalizing document…'
                  : statusText
                    ? `${statusText} (${pct}%)`
                    : phase === 'idle'
                      ? 'Nothing uploaded yet'
                      : `Processing (${pct}%)`}
          </p>
        )}
      </div>

      <canvas
        ref={cvs}
        aria-hidden="true"
        className="pointer-events-none absolute z-[1]"
        style={{ display: gl && !isFailed ? 'block' : 'none' }}
      />
    </div>
  );
}
