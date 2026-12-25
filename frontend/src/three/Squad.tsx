import { Canvas, useThree } from "@react-three/fiber";
import { useRef } from "react";
import type { Movement } from "../api";
import { useReducedMotion } from "../settings";
import { Body } from "./Figure";
import { useOnScreen } from "./useOnScreen";

interface Props {
  movements: Movement[];
  columns: number;
  active: string | null;
}

/**
 * Every movement at once, in one scene. The camera has no perspective, so each
 * figure stands exactly behind the link the page has placed in that grid cell.
 */
function Rows({ movements, columns, active }: Props) {
  const { width, height } = useThree((s) => s.viewport);
  const rows = Math.ceil(movements.length / columns);
  const cell = { w: width / columns, h: height / rows };
  const size = Math.min(cell.w / 2.35, cell.h / 3.05);
  return movements.map((m, i) => (
    <group
      key={m.key}
      position={[((i % columns) + 0.5) * cell.w - width / 2, height / 2 - (Math.floor(i / columns) + 0.5) * cell.h - size * 0.55, 0]}
      rotation={[0.26, 0, 0]}
      scale={size}
    >
      <Body movement={m.key} discipline={m.discipline} progress={active === m.key ? 1 : 0} floor={false} />
    </group>
  ));
}

export default function Squad(props: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const visible = useOnScreen(holder);
  const still = useReducedMotion();
  return (
    <div ref={holder} className="squad-scene" aria-hidden="true">
      <Canvas
        flat orthographic dpr={[1, 1.5]} camera={{ position: [0, 0, 500], zoom: 1, near: 0.1, far: 2000 }}
        gl={{ antialias: true, alpha: true }} frameloop={!visible ? "never" : still ? "demand" : "always"}
      >
        <hemisphereLight args={["#ffffff", "#5fa79c", 1.9]} />
        <directionalLight position={[2.2, 4.5, 3]} intensity={2.1} />
        <Rows {...props} />
      </Canvas>
    </div>
  );
}
