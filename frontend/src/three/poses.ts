/**
 * Every movement is a function from a beat (0 to 1, looping) to joint angles.
 * Angles are in radians. A hanging limb swings forward with a negative x.
 */
export interface Limb {
  /** Swing forward and back, and away from the body. */
  x: number;
  z: number;
  /** Bend of the elbow or knee. */
  bend: number;
  /** Turn around the limb's own length, so an elbow or knee can bend inward. */
  twist: number;
}

export interface Pose {
  /** Whole-body pitch: 0 is upright, about PI / 2 is face down. */
  pitch: number;
  spineX: number;
  spineZ: number;
  arms: [Limb, Limb]; // the figure's left, then right
  legs: [Limb, Limb];
  toes: number;
  breath: number;
  /** Height above the ground: a hop when standing, a fixed hip height when `grounded` is false. */
  lift: number;
  grounded: boolean;
}

export const BODY = { thigh: 0.45, shin: 0.45, upperArm: 0.3, foreArm: 0.29, torso: 0.52, hip: 0.1, shoulder: 0.2 };

const TAU = Math.PI * 2;
const wave = (b: number, shift = 0) => Math.sin((b + shift) * TAU);
/** 0 to 1 and back, resting briefly at both ends. */
const dip = (b: number) => {
  const t = 0.5 - 0.5 * Math.cos(b * TAU);
  return t * t * (3 - 2 * t);
};
const limb = (x = 0, z = 0.06, bend = 0, twist = 0): Limb => ({ x, z, bend, twist });

const base = (changes: Partial<Pose>): Pose => ({
  pitch: 0,
  spineX: 0,
  spineZ: 0,
  arms: [limb(0, 0.1, -0.15), limb(0, 0.1, -0.15)],
  legs: [limb(), limb()],
  toes: 0,
  breath: 0,
  lift: 0,
  grounded: true,
  ...changes,
});

function stride(b: number, swing: number, knee: number, elbow: number, lean: number, hop: number): Pose {
  const leg = (shift: number) => {
    const s = wave(b, shift);
    const forward = Math.max(0, wave(b, shift + 0.22));
    return limb(-s * swing - knee * 0.18 * forward, 0.02, 0.08 + forward * knee);
  };
  const arm = (shift: number) => limb(-wave(b, shift) * swing * 1.05, 0.12, elbow - 0.2 * Math.max(0, wave(b, shift)));
  return base({
    spineX: lean,
    legs: [leg(0), leg(0.5)],
    arms: [arm(0.5), arm(0)],
    lift: hop * Math.abs(wave(b, 0.1)),
  });
}

/** Reach a foot to a point relative to the hip, in the plane of the leg. */
function reach(z: number, y: number, upper: number, lower: number): { x: number; bend: number } {
  const d = Math.min(Math.hypot(z, y), upper + lower - 0.001);
  const knee = Math.PI - Math.acos((upper ** 2 + lower ** 2 - d * d) / (2 * upper * lower));
  const inner = Math.acos((upper ** 2 + d * d - lower ** 2) / (2 * upper * d));
  return { x: -Math.atan2(z, -y) - inner, bend: knee };
}

export interface Motion {
  /** Seconds for one full beat. */
  seconds: number;
  /** Camera angle that shows the movement best. */
  yaw: number;
  pose: (beat: number) => Pose;
}

export const PEDAL = { forward: 0.12, drop: 0.68, radius: 0.15, seat: 0.98 };

export const MOTIONS: Record<string, Motion> = {
  walk: { seconds: 1.25, yaw: 0.85, pose: (b) => stride(b, 0.45, 0.75, -0.3, 0.02, 0.01) },
  run: { seconds: 0.72, yaw: 0.95, pose: (b) => stride(b, 0.8, 1.6, -1.6, 0.2, 0.09) },
  cycle: {
    seconds: 1.0,
    yaw: 1.05,
    pose: (b) => {
      const leg = (shift: number) => {
        const a = (b + shift) * TAU;
        const r = reach(PEDAL.forward + Math.sin(a) * PEDAL.radius, -PEDAL.drop + Math.cos(a) * PEDAL.radius, BODY.thigh, BODY.shin);
        return limb(r.x, 0.02, r.bend);
      };
      return base({
        spineX: 0.62,
        arms: [limb(-1.5, 0.02, -0.12), limb(-1.5, 0.02, -0.12)],
        legs: [leg(0), leg(0.5)],
        lift: PEDAL.seat,
        grounded: false,
      });
    },
  },
  star_jump: {
    seconds: 1.15,
    yaw: 0.25,
    pose: (b) => {
      const open = dip(b);
      const arm = limb(0, 0.12 + open * 2.55, -0.15);
      const leg = limb(-0.12, 0.05 + open * 0.42, 0.24);
      return base({ arms: [arm, arm], legs: [leg, leg], lift: 0.16 * Math.abs(wave(b)), toes: 0.5 * Math.abs(wave(b)) });
    },
  },
  squat: {
    seconds: 3.2,
    yaw: 0.8,
    pose: (b) => {
      const d = dip(b);
      const leg = limb(-1.5 * d, 0.14, 1.85 * d);
      const arm = limb(-1.45 * d, 0.06, -0.1);
      return base({ spineX: 0.55 * d, legs: [leg, leg], arms: [arm, arm] });
    },
  },
  lunge: {
    seconds: 3.4,
    yaw: 1.05,
    pose: (b) => {
      const d = dip(b);
      const hands = limb(0.35, 0.72, -1.75, 1.15);
      return base({
        legs: [limb(-0.42 - 0.85 * d, 0.03, 0.12 + 1.18 * d), limb(0.42 - 0.12 * d, 0.03, 0.12 + 1.32 * d)],
        arms: [hands, hands],
      });
    },
  },
  press_up: {
    seconds: 2.6,
    yaw: 1.2,
    pose: (b) => {
      const height = 0.57 - 0.37 * dip(b);
      const length = BODY.torso * 0.86 + BODY.thigh + BODY.shin;
      const pitch = Math.PI / 2 - Math.asin((height - 0.07) / length);
      const bend = Math.acos(Math.min(1, height / (BODY.upperArm + BODY.foreArm)));
      const arm = limb(-pitch + bend, 0.1, -2 * bend);
      const leg = limb(0, 0.02, 0);
      return base({
        pitch,
        arms: [arm, arm],
        legs: [leg, leg],
        toes: -1.1,
        lift: 0.07 + Math.cos(pitch) * (BODY.thigh + BODY.shin),
        grounded: false,
      });
    },
  },
  side_stretch: {
    seconds: 6,
    yaw: 0.15,
    pose: (b) => {
      const s = wave(b) * (1.25 - 0.25 * Math.abs(wave(b)));
      const arm = (side: number) => limb(0, 0.25 + 2.55 * Math.max(0, s * side), -0.15 - 0.25 * Math.max(0, s * side));
      const leg = limb(0, 0.2, 0);
      return base({ spineZ: s * 0.52, arms: [arm(1), arm(-1)], legs: [leg, leg] });
    },
  },
  toe_reach: {
    seconds: 5.5,
    yaw: 1.1,
    pose: (b) => {
      const d = dip(b);
      const arm = limb(-2.9 + 1.35 * d, 0.05, -0.05);
      const leg = limb(0, 0.04, 0.1);
      return base({ spineX: 1.75 * d, arms: [arm, arm], legs: [leg, leg] });
    },
  },
  tree: {
    seconds: 5,
    yaw: 0.2,
    pose: (b) => {
      const sway = wave(b) * 0.025;
      const arm = limb(0, 2.72 + sway, -0.35);
      return base({
        spineZ: sway,
        breath: 0.5 + 0.5 * wave(b),
        arms: [arm, arm],
        legs: [limb(0, 0.02, 0), limb(-0.25, 1.0, 2.1, 1.35)],
      });
    },
  },
  heel_raise: {
    seconds: 3,
    yaw: 0.85,
    pose: (b) => {
      const hands = limb(0.35, 0.72, -1.75, 1.15);
      return base({ toes: 0.72 * dip(b), arms: [hands, hands] });
    },
  },
  breathe: {
    seconds: 10,
    yaw: 0.3,
    pose: (b) => {
      // In for four, out for six.
      const air = b < 0.4 ? dip(b / 0.8) : dip(0.5 + (b - 0.4) / 1.2);
      const arm = limb(-0.5, 0.32 + 0.05 * air, -0.6);
      const leg = limb(-1.5, 0.95, 2.3, 1.4);
      return base({ breath: air * 1.6, spineX: 0.04 - 0.05 * air, arms: [arm, arm], legs: [leg, leg], lift: 0.12, grounded: false });
    },
  },
};

/** Height of the hips that puts the lowest foot on the ground. */
export function hipHeight(pose: Pose): number {
  const foot = (l: Limb) => (BODY.thigh * Math.cos(l.x) + BODY.shin * Math.cos(l.x + l.bend)) * Math.cos(l.z);
  return Math.max(foot(pose.legs[0]), foot(pose.legs[1])) + 0.05 + Math.sin(Math.max(0, pose.toes)) * 0.13;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixLimb = (a: Limb, b: Limb, t: number): Limb => ({
  x: mix(a.x, b.x, t),
  z: mix(a.z, b.z, t),
  bend: mix(a.bend, b.bend, t),
  twist: mix(a.twist, b.twist, t),
});

/** The pose with its final hip height, so two movements can be blended smoothly. */
export type Placed = Pose & { height: number };

export function place(pose: Pose): Placed {
  return { ...pose, height: pose.grounded ? hipHeight(pose) + pose.lift : pose.lift };
}

export function blend(a: Placed, b: Placed, t: number): Placed {
  return {
    grounded: b.grounded,
    pitch: mix(a.pitch, b.pitch, t),
    spineX: mix(a.spineX, b.spineX, t),
    spineZ: mix(a.spineZ, b.spineZ, t),
    arms: [mixLimb(a.arms[0], b.arms[0], t), mixLimb(a.arms[1], b.arms[1], t)],
    legs: [mixLimb(a.legs[0], b.legs[0], t), mixLimb(a.legs[1], b.legs[1], t)],
    toes: mix(a.toes, b.toes, t),
    breath: mix(a.breath, b.breath, t),
    lift: mix(a.lift, b.lift, t),
    height: mix(a.height, b.height, t),
  };
}
