import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { Segment } from "../api";
import { useIsDark, useReducedMotion } from "../settings";
import { CHALK, COURT_COLORS, court } from "./colors";
import { FLAT_GAP, FLAT_RADIUS, ringPoint, RINGS, SCALE, type Turn } from "./knot-math";
import { useOnScreen } from "./useOnScreen";

const SAMPLES = 256;
const SIDES = 20;

const vertexShader = /* glsl */ `
  uniform vec2 uTurn; // rotation in the XY and ZW planes
  uniform float uFold;
  uniform float uFocus;
  uniform sampler2D uDays;
  attribute float ring;
  attribute float along;
  attribute float around;
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vAlong;
  varying float vRing;
  varying float vDepth;
  varying float vBeyond;
  varying float vW;

  const float TAU = 6.28318530718;

  vec3 ringPoint(float t, out float w) {
    float phase = ring / ${RINGS}.0 * TAU;
    float a = t + uTurn.x;
    float b = t + phase + uTurn.y;
    vec4 q = 0.70710678 * vec4(cos(a), sin(a), cos(b), sin(b));
    w = q.w;
    float f = clamp(uFold * 1.6 - ring / ${RINGS - 1}.0 * 0.6, 0.0, 1.0);
    f = f * f * (3.0 - 2.0 * f);
    vec3 flatRing = vec3((ring - 3.0) * ${FLAT_GAP.toFixed(3)} + ${FLAT_RADIUS} * sin(t), ${FLAT_RADIUS} * cos(t), 0.0);
    return mix(flatRing, q.xyz * ${SCALE.toFixed(3)} / (1.0 - q.w), f);
  }

  void main() {
    float t = along * TAU;
    float w, ignore;
    vec3 before = ringPoint(t - 0.03, ignore);
    vec3 centre = ringPoint(t, w);
    vec3 after = ringPoint(t + 0.03, ignore);

    // Stereographic projection keeps circles circular, so the curvature never
    // vanishes and the Frenet frame is smooth all the way round.
    vec3 tangent = normalize(after - before);
    vec3 bend = after + before - 2.0 * centre;
    vec3 side = normalize(bend - tangent * dot(bend, tangent));
    vec3 up = cross(tangent, side);
    vec3 normal = cos(around) * side + sin(around) * up;

    float body = texture2D(uDays, vec2(along, (ring + 0.5) / ${RINGS}.0)).a;
    float focus = 1.0 + 0.35 * (1.0 - step(0.5, abs(uFocus - ring)));
    // Nearer in w is larger, exactly as nearer in z is larger to a camera.
    float swell = mix(1.0, pow(1.0 / (1.0 - w), 0.6), clamp(uFold, 0.0, 1.0));
    float radius = (0.008 + body * 0.046) * swell * focus;

    vec4 view = modelViewMatrix * vec4(centre + normal * radius, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = -view.xyz;
    vAlong = along;
    vRing = ring;
    vDepth = -view.z;
    vBeyond = w * uFold;
    vW = w;
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uDays;
  uniform vec3 uCourt;
  uniform float uTime;
  uniform float uFocus;
  uniform float uNear;
  uniform float uShowW;
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vAlong;
  varying float vRing;
  varying float vDepth;
  varying float vBeyond;
  varying float vW;

  void main() {
    vec4 day = texture2D(uDays, vec2(vAlong, (vRing + 0.5) / ${RINGS}.0));
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vView);
    vec3 key = normalize(vec3(0.5, 0.9, 0.7));
    float light = dot(n, key) * 0.5 + 0.5;
    float shine = pow(max(dot(n, normalize(key + v)), 0.0), 48.0);
    float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);

    // A slow pulse travels along finished sessions.
    float pulse = smoothstep(0.5, 1.0, day.a) * pow(0.5 + 0.5 * cos((vAlong - uTime * 0.06 + vRing * 0.13) * 6.2832), 24.0);

    vec3 colour = day.rgb * (0.6 + 0.62 * light * light);
    colour += vec3(1.0, 1.0, 0.94) * (shine * 0.55 + rim * 0.12 + pulse * 0.45);
    // Optional map of the hidden coordinate: far in w is dark, near in w is yellow.
    vec3 depth = mix(vec3(0.10, 0.42, 0.40), vec3(1.0, 0.83, 0.23), smoothstep(-0.45, 0.72, vW));
    colour = mix(colour, depth * (0.55 + 0.6 * light * light) + shine * 0.4, uShowW);
    float dim = uFocus < -0.5 ? 0.0 : 0.55 * step(0.5, abs(uFocus - vRing));
    float fade = smoothstep(uNear, uNear + 3.2, vDepth) * 0.4 + clamp(-vBeyond, 0.0, 1.0) * 0.18;
    gl_FragColor = vec4(mix(colour, uCourt, clamp(fade + dim, 0.0, 0.88)), 1.0);
  }
`;

function ringGeometry(): THREE.BufferGeometry {
  const count = RINGS * (SAMPLES + 1) * (SIDES + 1);
  const ring = new Float32Array(count);
  const along = new Float32Array(count);
  const around = new Float32Array(count);
  const index: number[] = [];
  let v = 0;
  for (let r = 0; r < RINGS; r++) {
    for (let i = 0; i <= SAMPLES; i++) {
      for (let j = 0; j <= SIDES; j++, v++) {
        ring[v] = r;
        along[v] = i / SAMPLES;
        around[v] = (j / SIDES) * Math.PI * 2;
        if (i < SAMPLES && j < SIDES) {
          const next = v + SIDES + 1;
          index.push(v, next, v + 1, v + 1, next, next + 1);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute("ring", new THREE.BufferAttribute(ring, 1));
  geometry.setAttribute("along", new THREE.BufferAttribute(along, 1));
  geometry.setAttribute("around", new THREE.BufferAttribute(around, 1));
  geometry.setIndex(index);
  return geometry;
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Paint a week into a strip per day: colour is the discipline, alpha is the thickness of the ring. */
function paintWeek(days: Segment[][], courtColor: string): Float32Array {
  const pixels = new Float32Array(SAMPLES * RINGS * 4);
  const empty = rgb(CHALK).map((c, i) => c * 0.55 + rgb(courtColor)[i] * 0.45);
  for (let r = 0; r < RINGS; r++) {
    const segments = days[r] ?? [];
    const total = segments.reduce((sum, s) => sum + s.minutes, 0);
    const thickness = 0.5 + Math.min(1, total / 75) * 0.5;
    const gap = 0.01;
    const cap = 0.022; // each session ends in a rounded tip
    for (let i = 0; i < SAMPLES; i++) {
      const at = ((i + 0.5) / SAMPLES) * total;
      let passed = 0;
      let color = empty;
      let alpha = 0;
      for (const segment of segments) {
        if (at < passed + segment.minutes) {
          const edge = Math.min(at - passed, passed + segment.minutes - at) / total;
          color = rgb(COURT_COLORS[segment.discipline]);
          if (!segment.done) color = color.map((c, k) => c * 0.62 + rgb(courtColor)[k] * 0.38);
          // A day with one session is an unbroken ring.
          const tip = segments.length > 1 ? Math.min(1, Math.max(0, (edge - gap) / cap)) : 1;
          alpha = (segment.done ? thickness : 0.24) * Math.sqrt(1 - (1 - tip) ** 2);
          break;
        }
        passed += segment.minutes;
      }
      const o = (r * SAMPLES + i) * 4;
      pixels[o] = color[0];
      pixels[o + 1] = color[1];
      pixels[o + 2] = color[2];
      pixels[o + 3] = alpha * 255;
    }
  }
  return pixels;
}

export interface KnotProps {
  days: Segment[][];
  /** 1 is the 4D knot, 0 lays the days out in a row. A ref, so scrolling never re-renders React. */
  fold?: RefObject<number>;
  /** Where the knot sits: fractions of the view to move right and up. */
  offset?: [number, number];
  size?: number;
  /** Height of the flat row, as a fraction of the view above the middle. */
  rowAt?: number;
  focus?: number | null;
  interactive?: boolean;
  /** Hand the 4D rotation to the page instead of letting it run. Read on every frame. */
  turn?: RefObject<Turn>;
  /** Multiplies the size on every frame, for example to breathe. */
  swell?: RefObject<number>;
  /** Colour the rings by their fourth coordinate instead of by discipline. */
  showW?: boolean;
  /** A push to start with, as if somebody had just spun the knot. */
  push?: number;
  /** Elements to pin to each day's ring, Monday first. */
  labels?: RefObject<(HTMLElement | null)[]>;
}

function Scene({ days, fold, offset = [0, 0], size = 1, rowAt = -0.17, focus = null, labels, drag, turn: held, swell, showW = false, push = 0 }: KnotProps & { drag: RefObject<{ x: number; y: number }> }) {
  const group = useRef<THREE.Group>(null);
  const still = useReducedMotion();
  const dark = useIsDark();
  const invalidate = useThree((s) => s.invalidate);
  const geometry = useMemo(ringGeometry, []);
  const turn = useRef<Turn>({ xy: 0.4, zw: 0.9 });
  useEffect(() => {
    drag.current.x += push;
  }, [push, drag]);
  const facing = useRef({ pitch: -0.95, yaw: 0.35 });

  const { material, texture, shown } = useMemo(() => {
    const shown = new Float32Array(SAMPLES * RINGS * 4);
    const texture = new THREE.DataTexture(new Uint8Array(SAMPLES * RINGS * 4), SAMPLES, RINGS, THREE.RGBAFormat);
    texture.wrapS = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      toneMapped: false,
      uniforms: {
        uTurn: { value: new THREE.Vector2() },
        uFold: { value: 1 },
        uFocus: { value: -1 },
        uDays: { value: texture },
        uCourt: { value: new THREE.Vector3() },
        uTime: { value: 0 },
        uNear: { value: 4 },
        uShowW: { value: 0 },
      },
    });
    return { material, texture, shown };
  }, []);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
    [geometry, material, texture],
  );

  const target = useMemo(() => paintWeek(days, court(dark)), [days, dark]);
  useEffect(() => invalidate(), [target, focus, showW, invalidate]);

  const settled = useRef<Float32Array | null>(null);
  const point = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera, viewport, size: canvas }, elapsed) => {
    const dt = Math.min(elapsed, 0.05);
    const pull = drag.current;
    if (held) {
      // Dragging and the page's own controls move the same two angles.
      held.current.zw += pull.x * dt * 2.6;
      turn.current = held.current;
    } else if (!still) {
      turn.current.zw += dt * 0.32;
      turn.current.xy += dt * 0.1;
    }
    // Dragging sideways rolls the rings through the fourth dimension; up and down tips them.
    if (!held) {
      turn.current.zw += pull.x * dt * 2.6;
      turn.current.xy += pull.x * dt * 0.5;
    }
    facing.current.pitch = Math.max(-1.5, Math.min(0.2, facing.current.pitch + pull.y * dt * 1.4));
    const friction = Math.exp(-dt * 4);
    pull.x *= friction;
    pull.y *= friction;
    if (still && Math.hypot(pull.x, pull.y) > 0.002) invalidate();

    if (settled.current !== target) {
      const ease = still ? 1 : 1 - Math.exp(-dt * 5);
      const bytes = texture.image.data as Uint8Array;
      let far = 0;
      for (let i = 0; i < shown.length; i++) {
        shown[i] += (target[i] - shown[i]) * ease;
        far = Math.max(far, Math.abs(target[i] - shown[i]));
        bytes[i] = shown[i];
      }
      texture.needsUpdate = true;
      if (far < 0.4) settled.current = target;
    }

    const f = fold ? fold.current : 1;
    const u = material.uniforms;
    u.uTurn.value.set(turn.current.xy, turn.current.zw);
    u.uFold.value = f;
    u.uShowW.value += ((showW ? 1 : 0) - u.uShowW.value) * (still ? 1 : 1 - Math.exp(-dt * 6));
    u.uFocus.value = focus ?? -1;
    u.uTime.value += still ? 0 : dt;
    u.uCourt.value.fromArray(rgb(court(dark)).map((c) => c / 255));
    u.uNear.value = camera.position.z - 1;

    const g = group.current!;
    const eased = f * f * (3 - 2 * f);
    const knot = (Math.min(viewport.width * 0.8, viewport.height) / 2.15) * size * (swell?.current ?? 1);
    const row = Math.min((viewport.width * 0.9) / (6 * FLAT_GAP + 2 * FLAT_RADIUS + 0.1), viewport.height / 3);
    g.scale.setScalar(row + (knot - row) * eased);
    g.position.set(offset[0] * viewport.width * eased, offset[1] * viewport.height * eased + rowAt * viewport.height * (1 - eased), 0);
    g.rotation.set(facing.current.pitch * eased, facing.current.yaw * eased, 0);
    g.updateMatrixWorld();

    labels?.current.forEach((label, ring) => {
      if (!label) return;
      // Folded, label the ring where it reaches furthest out; laid flat, underneath it.
      let best = -1;
      for (let i = 0; i < 24; i++) {
        const p = ringPoint(turn.current, ring, (i / 24) * Math.PI * 2, f);
        const reach = f > 0.5 ? Math.hypot(...p) : 10 - p[1];
        if (reach > best) {
          best = reach;
          point.fromArray(p);
        }
      }
      point.multiplyScalar(f > 0.5 ? 1.12 : 1).applyMatrix4(g.matrixWorld).project(camera);
      const last = label.dataset;
      const x = ((point.x + 1) / 2) * canvas.width;
      const y = ((1 - point.y) / 2) * canvas.height + (f > 0.5 ? 0 : 22);
      const ease = still || !last.x ? 1 : 1 - Math.exp(-dt * 6);
      const nx = Number(last.x ?? x) + (x - Number(last.x ?? x)) * ease;
      const ny = Number(last.y ?? y) + (y - Number(last.y ?? y)) * ease;
      last.x = String(nx);
      last.y = String(ny);
      label.style.transform = `translate(${nx.toFixed(1)}px, ${ny.toFixed(1)}px) translate(-50%, -50%)`;
    });
  });

  return (
    <group ref={group}>
      <mesh geometry={geometry} material={material} frustumCulled={false} />
    </group>
  );
}

export default function Knot(props: KnotProps) {
  const holder = useRef<HTMLDivElement>(null);
  const drag = useRef({ x: 0, y: 0 });
  const still = useReducedMotion();
  const visible = useOnScreen(holder);
  const { interactive = true } = props;

  useEffect(() => {
    const element = holder.current;
    if (!interactive || !element) return;
    let last: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => {
      last = { x: e.clientX, y: e.clientY };
    };
    const move = (e: PointerEvent) => {
      if (!last) return;
      const limit = (v: number) => Math.max(-3, Math.min(3, v));
      drag.current.x = limit(drag.current.x + (e.clientX - last.x) * 0.02);
      drag.current.y = limit(drag.current.y + (e.clientY - last.y) * 0.02);
      last = { x: e.clientX, y: e.clientY };
      element.dispatchEvent(new Event("knot-turn"));
    };
    const up = () => {
      last = null;
    };
    element.addEventListener("pointerdown", down);
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
    return () => {
      element.removeEventListener("pointerdown", down);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
    };
  }, [interactive]);

  return (
    <div ref={holder} className={interactive ? "knot knot-interactive" : "knot"} aria-hidden="true">
      <Canvas
        flat
        dpr={[1, 2]}
        camera={{ fov: 32, position: [0, 0, 8] }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        frameloop={!visible ? "never" : still ? "demand" : "always"}
      >
        <Scene {...props} drag={drag} />
        {still && <WakeOnTurn holder={holder} />}
      </Canvas>
    </div>
  );
}

/** With motion reduced the scene only draws when something asks: here, a drag. */
function WakeOnTurn({ holder }: { holder: RefObject<HTMLDivElement | null> }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const element = holder.current;
    const wake = () => invalidate();
    element?.addEventListener("knot-turn", wake);
    addEventListener("scroll", wake, { passive: true });
    addEventListener("knot-wake", wake);
    return () => {
      element?.removeEventListener("knot-turn", wake);
      removeEventListener("scroll", wake);
      removeEventListener("knot-wake", wake);
    };
  }, [holder, invalidate]);
  return null;
}
