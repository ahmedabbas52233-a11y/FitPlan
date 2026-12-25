import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import * as THREE from "three";
import type { Discipline } from "../api";
import { useIsDark, useReducedMotion } from "../settings";
import { CHALK, court, COURT_COLORS, LINE } from "./colors";
import { blend, BODY, MOTIONS, PEDAL, place, type Limb, type Placed } from "./poses";
import { useOnScreen } from "./useOnScreen";

export interface FigureProps {
  movement: string;
  discipline: Discipline;
  /** 0 to 1: how much of the centre circle is painted. */
  progress?: number;
  paused?: boolean;
  /** 1 is natural speed. */
  speed?: number;
  /** Extra turn in radians, on top of the angle that shows the movement best. */
  turn?: number;
  /** Called while the person drags the figure round. */
  onTurn?: (radians: number) => void;
}

type Joint = RefObject<THREE.Group | null>;

const RING_STEPS = 128;

/** A rounded limb hanging down from its joint. */
function Bone({ length, top, bottom, material }: { length: number; top: number; bottom: number; material: THREE.Material }) {
  const geometry = useMemo(() => {
    const points: THREE.Vector2[] = [];
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * (Math.PI / 2);
      points.push(new THREE.Vector2(Math.sin(a) * bottom, -length - Math.cos(a) * bottom));
    }
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * (Math.PI / 2);
      points.push(new THREE.Vector2(Math.cos(a) * top, Math.sin(a) * top));
    }
    return new THREE.LatheGeometry(points, 24);
  }, [length, top, bottom]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} material={material} castShadow />;
}

/** One figure on its circle. Scenes with many figures skip the shadow-catching floor. */
export function Body({ movement, discipline, progress = 0, paused = false, speed = 1, turn = 0, floor = true }: FigureProps & { floor?: boolean }) {
  const still = useReducedMotion();
  const dark = useIsDark();
  const invalidate = useThree((s) => s.invalidate);

  const chalk = useMemo(() => new THREE.MeshStandardMaterial({ color: CHALK, roughness: 0.42 }), []);
  const kit = useMemo(() => new THREE.MeshStandardMaterial({ color: COURT_COLORS.cardio, roughness: 0.5 }), []);
  const kitTarget = useMemo(() => new THREE.Color(COURT_COLORS[discipline]), [discipline]);

  const root = useRef<THREE.Group>(null);
  const hips = useRef<THREE.Group>(null);
  const spine = useRef<THREE.Group>(null);
  const chest = useRef<THREE.Mesh>(null);
  const head = useRef<THREE.Group>(null);
  const bike = useRef<THREE.Group>(null);
  const crank = useRef<THREE.Group>(null);
  const arc = useRef<THREE.Mesh>(null);
  const joints = {
    shoulderL: useRef<THREE.Group>(null), shoulderR: useRef<THREE.Group>(null),
    elbowL: useRef<THREE.Group>(null), elbowR: useRef<THREE.Group>(null),
    hipL: useRef<THREE.Group>(null), hipR: useRef<THREE.Group>(null),
    kneeL: useRef<THREE.Group>(null), kneeR: useRef<THREE.Group>(null),
    ankleL: useRef<THREE.Group>(null), ankleR: useRef<THREE.Group>(null),
  };

  const beat = useRef(0);
  const previous = useRef<Placed | null>(null);
  const shown = useRef<Placed | null>(null);
  const since = useRef(1);
  const drawnArc = useRef(0);

  const motion = MOTIONS[movement] ?? MOTIONS.walk;
  useEffect(() => {
    previous.current = shown.current;
    since.current = 0;
    beat.current = 0;
    invalidate();
  }, [movement, invalidate]);
  useEffect(() => invalidate(), [progress, dark, turn, invalidate]);

  const setLimb = (joint: Joint, hinge: Joint, limb: Limb, side: number, inward: number) => {
    joint.current?.rotation.set(limb.x, limb.twist * side * inward, limb.z * side, "XZY");
    if (hinge.current) hinge.current.rotation.x = limb.bend;
  };

  useFrame((_, elapsed) => {
    const dt = Math.min(elapsed, 0.05);
    if (still) {
      // One telling moment instead of a loop.
      beat.current = 0.32;
      since.current = 1;
    } else {
      if (!paused) beat.current = (beat.current + (dt * speed) / motion.seconds) % 1;
      since.current = Math.min(1, since.current + dt / 0.55);
    }
    let pose = place(motion.pose(beat.current));
    if (previous.current && since.current < 1) {
      const t = since.current;
      pose = blend(previous.current, pose, t * t * (3 - 2 * t));
    }
    shown.current = pose;

    hips.current!.position.y = pose.height;
    hips.current!.rotation.x = pose.pitch;
    // Lean out over the feet, so that deep folds stay balanced.
    const seat = Math.max(0, -pose.legs[0].x - 0.1) * Math.max(0, -pose.legs[1].x) * 0.2;
    hips.current!.position.z = pose.pitch > 0.3 ? -0.05 : -seat - Math.sin(Math.max(0, pose.spineX)) * 0.12;
    spine.current!.rotation.set(pose.spineX, 0, pose.spineZ);
    head.current!.rotation.set(-pose.spineX * 0.45 - pose.pitch * 0.25, 0, -pose.spineZ * 0.35);
    const air = 1 + pose.breath * 0.045;
    chest.current!.scale.set(air, 1 + pose.breath * 0.012, air);

    setLimb(joints.shoulderL, joints.elbowL, pose.arms[0], 1, -1);
    setLimb(joints.shoulderR, joints.elbowR, pose.arms[1], -1, -1);
    setLimb(joints.hipL, joints.kneeL, pose.legs[0], 1, 1);
    setLimb(joints.hipR, joints.kneeR, pose.legs[1], -1, 1);
    pose.legs.forEach((leg, i) => {
      const flat = pose.grounded ? -(leg.x + leg.bend) : 0;
      const ankle = [joints.ankleL, joints.ankleR][i].current;
      // Feet stay level near the ground and relax when the knee lifts high.
      if (ankle) ankle.rotation.x = Math.max(-0.9, Math.min(0.9, flat)) + pose.toes;
    });

    // Go the short way round when the angle wraps from half a turn to minus half.
    const gap = motion.yaw + turn - root.current!.rotation.y;
    root.current!.rotation.y += Math.round(gap / (Math.PI * 2)) * Math.PI * 2;
    root.current!.rotation.y += (motion.yaw + turn - root.current!.rotation.y) * (still ? 1 : 1 - Math.exp(-dt * 9));
    kit.color.lerp(kitTarget, still ? 1 : 1 - Math.exp(-dt * 6));

    const riding = movement === "cycle" ? 1 : 0;
    const size = bike.current!.scale.x + (riding - bike.current!.scale.x) * (still ? 1 : 1 - Math.exp(-dt * 7));
    bike.current!.scale.setScalar(Math.max(0.0001, size));
    bike.current!.visible = size > 0.02;
    crank.current!.rotation.x = beat.current * Math.PI * 2;

    drawnArc.current += (progress - drawnArc.current) * (still ? 1 : 1 - Math.exp(-dt * 4));
    if (Math.abs(progress - drawnArc.current) < 0.004) drawnArc.current = progress;
    arc.current!.geometry.setDrawRange(0, Math.round(drawnArc.current * RING_STEPS) * 6);
  });

  const arm = (side: 1 | -1, shoulder: Joint, elbow: Joint) => (
    <group ref={shoulder} position={[side * BODY.shoulder, BODY.torso * 0.86, 0]}>
      <Bone length={BODY.upperArm} top={0.062} bottom={0.046} material={kit} />
      <group ref={elbow} position={[0, -BODY.upperArm, 0]}>
        <Bone length={BODY.foreArm} top={0.047} bottom={0.036} material={chalk} />
        <mesh position={[0, -BODY.foreArm - 0.03, 0]} scale={[0.8, 1.25, 1]} material={chalk} castShadow>
          <sphereGeometry args={[0.045, 16, 12]} />
        </mesh>
      </group>
    </group>
  );

  const leg = (side: 1 | -1, hip: Joint, knee: Joint, ankle: Joint) => (
    <group ref={hip} position={[side * BODY.hip, 0, 0]}>
      <Bone length={BODY.thigh} top={0.092} bottom={0.06} material={kit} />
      <group ref={knee} position={[0, -BODY.thigh, 0]}>
        <Bone length={BODY.shin} top={0.057} bottom={0.038} material={chalk} />
        <group ref={ankle} position={[0, -BODY.shin, 0]}>
          <mesh position={[0, -0.012, 0.055]} rotation={[Math.PI / 2, 0, 0]} material={kit} castShadow>
            <capsuleGeometry args={[0.042, 0.13, 6, 16]} />
          </mesh>
        </group>
      </group>
    </group>
  );

  return (
    <>
      <group ref={root}>
        <group ref={hips}>
          <mesh material={kit} scale={[1, 0.78, 0.78]} castShadow>
            <sphereGeometry args={[0.165, 28, 20]} />
          </mesh>
          <group ref={spine}>
            <mesh ref={chest} position={[0, BODY.torso * 0.5, 0]} castShadow material={kit}>
              <capsuleGeometry args={[0.15, 0.27, 10, 28]} />
            </mesh>
            {arm(1, joints.shoulderL, joints.elbowL)}
            {arm(-1, joints.shoulderR, joints.elbowR)}
            <group ref={head} position={[0, BODY.torso, 0]}>
              <mesh position={[0, 0.05, 0]} material={chalk}>
                <cylinderGeometry args={[0.045, 0.055, 0.12, 20]} />
              </mesh>
              <mesh position={[0, 0.2, 0.012]} scale={[0.86, 1.08, 0.96]} material={chalk} castShadow>
                <sphereGeometry args={[0.125, 32, 24]} />
              </mesh>
            </group>
          </group>
          {leg(1, joints.hipL, joints.kneeL, joints.ankleL)}
          {leg(-1, joints.hipR, joints.kneeR, joints.ankleR)}
        </group>

        <group ref={bike} scale={0}>
          <Bar from={[0, 0.88, -0.13]} to={[0, PEDAL.seat - PEDAL.drop, PEDAL.forward - 0.05]} />
          <Bar from={[0, 0.72, -0.08]} to={[0, 0.95, 0.42]} />
          <Bar from={[0, 0.3, 0.07]} to={[0, 0.95, 0.42]} />
          <Bar from={[0, 0.95, 0.42]} to={[0, 0.34, 0.62]} />
          <Bar from={[0, 0.3, 0.07]} to={[0, 0.34, -0.5]} />
          <Bar from={[0, 0.72, -0.08]} to={[0, 0.34, -0.5]} />
          <Bar from={[0, 0.95, 0.42]} to={[0, 1.08, 0.47]} />
          <Bar from={[-0.21, 1.08, 0.47]} to={[0.21, 1.08, 0.47]} />
          <mesh position={[0, 0.88, -0.13]} scale={[0.75, 0.28, 1.25]}>
            <sphereGeometry args={[0.11, 20, 12]} />
            <meshStandardMaterial color={LINE} roughness={0.5} />
          </mesh>
          {[0.62, -0.5].map((z) => (
            <mesh key={z} position={[0, 0.34, z]} rotation={[0, Math.PI / 2, 0]} castShadow>
              <torusGeometry args={[0.31, 0.022, 10, 48]} />
              <meshStandardMaterial color={CHALK} roughness={0.5} />
            </mesh>
          ))}
          <group ref={crank} position={[0, PEDAL.seat - PEDAL.drop, PEDAL.forward - 0.05]}>
            <Bar from={[0.06, 0, 0]} to={[0.06, PEDAL.radius, 0]} />
            <Bar from={[-0.06, 0, 0]} to={[-0.06, -PEDAL.radius, 0]} />
          </group>
        </group>
      </group>

      {/* The centre circle. During a session it is the timer. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
        <ringGeometry args={[1.02, 1.06, RING_STEPS]} />
        <meshBasicMaterial color={CHALK} transparent opacity={0.42} />
      </mesh>
      <mesh ref={arc} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} scale={[-1, 1, 1]}>
        <ringGeometry args={[0.98, 1.1, RING_STEPS, 1, Math.PI / 2, Math.PI * 2]} />
        <meshBasicMaterial color={LINE} side={THREE.DoubleSide} />
      </mesh>
      {floor ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[12, 12]} />
          <shadowMaterial opacity={0.3} color={court(true)} />
        </mesh>
      ) : (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
          <circleGeometry args={[1.02, 64]} />
          <meshBasicMaterial color={court(true)} transparent opacity={0.35} />
        </mesh>
      )}
    </>
  );
}

function Bar({ from, to }: { from: [number, number, number]; to: [number, number, number] }) {
  const { position, quaternion, length } = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const along = b.clone().sub(a);
    return {
      position: a.clone().add(b).multiplyScalar(0.5),
      length: along.length(),
      quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize()),
    };
  }, [from.join(), to.join()]);
  return (
    <mesh position={position} quaternion={quaternion} castShadow>
      <cylinderGeometry args={[0.018, 0.018, length, 12]} />
      <meshStandardMaterial color={LINE} roughness={0.5} />
    </mesh>
  );
}

/** Keep the whole figure in view whatever the shape of the panel. */
function Framing() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const aspect = useThree((s) => s.viewport.aspect);
  useEffect(() => {
    const distance = Math.max(5.9, 5.4 / Math.max(aspect, 0.3));
    camera.position.set(0, 0.95 + distance * 0.24, distance);
    camera.lookAt(0, 0.8, 0);
  }, [camera, aspect]);
  return null;
}

export default function Figure(props: FigureProps) {
  const holder = useRef<HTMLDivElement>(null);
  const visible = useOnScreen(holder);
  const still = useReducedMotion();
  const { turn = 0, onTurn } = props;

  const drag = (e: ReactPointerEvent) => {
    if (!onTurn) return;
    const from = e.clientX;
    const move = (m: PointerEvent) => {
      const next = turn + (m.clientX - from) * 0.012;
      onTurn(Math.atan2(Math.sin(next), Math.cos(next))); // stay within half a turn either way
    };
    const stop = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", stop);
      removeEventListener("pointercancel", stop);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", stop);
    addEventListener("pointercancel", stop);
  };

  return (
    <div ref={holder} className={onTurn ? "figure figure-turns" : "figure"} aria-hidden="true" onPointerDown={drag}>
      <Canvas
        shadows="percentage"
        flat
        dpr={[1, 2]}
        camera={{ fov: 25, position: [0, 2.4, 6.1] }}
        gl={{ antialias: true, alpha: true }}
        frameloop={!visible ? "never" : still ? "demand" : "always"}
      >
        <Framing />
        <hemisphereLight args={["#ffffff", "#5fa79c", 1.9]} />
        <directionalLight
          position={[2.2, 4.5, 3]}
          intensity={2.1}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-2}
          shadow-camera-right={2}
          shadow-camera-top={2.5}
          shadow-camera-bottom={-1.5}
          shadow-radius={6}
        />
        <Body {...props} />
      </Canvas>
    </div>
  );
}
