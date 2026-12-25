/**
 * The week in four dimensions.
 *
 * Each day is one fibre of the Hopf fibration: a great circle on the
 * hypersphere x² + y² + z² + w² = 1. All seven lie on a Clifford torus, and any
 * two of them are linked exactly once, so no day can be pulled free of the rest.
 *
 * Turning the hypersphere in the XY and ZW planes at once maps that torus onto
 * itself. Stereographic projection brings it back to 3D, where each ring is a
 * true circle that swells to the outside, rolls over and passes through the
 * middle: something no rotation in 3D can do. The projection is one-to-one, so
 * the rings never cut through each other.
 *
 * The vertex shader in Knot.tsx repeats `ringPoint`. Keep the two in step.
 */
export const RINGS = 7;
export const SCALE = 0.42;
export const FLAT_RADIUS = 0.42;
export const FLAT_GAP = 1.0;

export interface Turn {
  /** Rotation in the XY plane, which looks like an ordinary spin. */
  xy: number;
  /** Rotation in the ZW plane, which turns the rings inside out. */
  zw: number;
}

export const ringFold = (fold: number, ring: number) => {
  const t = Math.min(1, Math.max(0, fold * 1.6 - (ring / (RINGS - 1)) * 0.6));
  return t * t * (3 - 2 * t);
};

/** A point on day `ring` at angle `t`. fold 1 is the 4D knot; fold 0 lays the days flat in a row. */
export function ringPoint(turn: Turn, ring: number, t: number, fold: number): [number, number, number] {
  const phase = (ring / RINGS) * Math.PI * 2;
  const h = Math.SQRT1_2;
  const k = SCALE / (1 - h * Math.sin(t + phase + turn.zw));
  const knot = [h * Math.cos(t + turn.xy) * k, h * Math.sin(t + turn.xy) * k, h * Math.cos(t + phase + turn.zw) * k];
  const flat = [(ring - 3) * FLAT_GAP + FLAT_RADIUS * Math.sin(t), FLAT_RADIUS * Math.cos(t), 0];
  const f = ringFold(fold, ring);
  return [0, 1, 2].map((i) => flat[i] + (knot[i] - flat[i]) * f) as [number, number, number];
}
