import * as THREE from "three";
import type { Frame, View } from "./stage";
import {
  at, damp, drawCard, face, FONT, group, INK, makeCard, makeCoin, makeKey, ORANGE, PAPER, paint, PEACH, shadow, slab,
  solid, type CardLook,
} from "./parts";

const HALF = Math.PI / 2;
const ORANGE_CARD: CardLook = { bank: "Everyday debit", bg: ORANGE, fg: "#ffffff" };
const WHITE_CARD: CardLook = { bank: "Savings", bg: PAPER, fg: INK };
const INK_CARD: CardLook = { bank: "Travel credit", bg: INK, fg: "#ffffff" };

/** Lean gently towards the pointer, with a slow sway underneath */
function lean(o: THREE.Object3D, f: Frame, x = 0, y = 0, amount = 0.35) {
  o.rotation.y = damp(o.rotation.y, y + f.px * amount + Math.sin(f.t * 0.7) * 0.07, 5, f.dt);
  o.rotation.x = damp(o.rotation.x, x + f.py * amount * 0.6 + Math.sin(f.t * 0.9) * 0.03, 5, f.dt);
}

/** Cover: the key slides in, turns, and the shackle lifts. States "open" and "shut". */
function padlock(): View {
  const scene = new THREE.Scene();
  const steel = paint("#f3e7dd", 0.22, 0.55);
  const path = new THREE.CurvePath<THREE.Vector3>();
  const v = (x: number, y: number) => new THREE.Vector3(x, y, 0);
  path.add(new THREE.LineCurve3(v(0, -0.35), v(0, 0.55)));
  path.add(new THREE.CubicBezierCurve3(v(0, 0.55), v(0, 1.4), v(1.2, 1.4), v(1.2, 0.55)));
  path.add(new THREE.LineCurve3(v(1.2, 0.55), v(1.2, -0.05)));
  const shackle = at(group(solid(new THREE.TubeGeometry(path, 90, 0.15, 20), steel)), -0.6, 0.6);
  const body = solid(slab(2, 1.75, 0.75, 0.28, 0.07), paint(ORANGE, 0.35));
  body.position.y = -0.2;
  const plate = at(solid(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 48).rotateX(HALF), steel), 0, -0.2, 0.39);
  const hole = at(group(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 24).rotateX(HALF), paint(INK)), at(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.3, 0.02), paint(INK)), 0, -0.14)), 0, -0.14, 0.425);
  const key = makeKey(PEACH);
  key.rotation.x = HALF; // blade points into the lock
  const turn = at(group(key), 0, -0.2, 1.9);
  const lock = group(shackle, body, plate, hole, turn);
  scene.add(lock, shadow(3.2, 1.8, -1.35));
  let p = 0; // 0 shut, 1 open
  return {
    scene, fit: [3.3, 4.2], eye: [0.55, 0.3, 1], target: [0, 0.42, 0.25],
    update(f) {
      p = damp(p, f.state === "open" ? 1 : 0, 3.2, f.dt);
      const slide = Math.min(p / 0.45, 1), twist = THREE.MathUtils.smoothstep(p, 0.45, 0.7), lift = THREE.MathUtils.smoothstep(p, 0.7, 0.98);
      turn.position.z = 2.35 - slide * 1.12 + (1 - slide) * Math.sin(f.t * 1.6) * 0.06;
      turn.rotation.z = twist * HALF;
      shackle.position.y = 0.6 + lift * 0.42;
      shackle.rotation.y = -lift * 0.75;
      lean(lock, f, 0, 0, 0.3);
    },
  };
}

/** S-04: bank cards. "shown" spins the front card once and prints its number on the way round. */
function cards(): View {
  const scene = new THREE.Scene();
  const main = makeCard(ORANGE_CARD);
  const second = makeCard(WHITE_CARD, "•••• •••• •••• 4021").card;
  const third = makeCard(INK_CARD, "•••• •••• •••• 7788").card;
  const hidden = drawCard(ORANGE_CARD, "•••• •••• •••• 1111", "••/••", "•••");
  const shown = drawCard(ORANGE_CARD, "4111 1111 1111 1111", "08/29", "123");
  const all = group(main.card, second, third);
  scene.add(all, shadow(6, 2.4, -2.1, 0.22));
  let turns = 0, printed = false;
  return {
    scene, fit: [5, 4.9], eye: [0, 0.05, 1], target: [0, 0.12, 0],
    update(f) {
      const on = f.state === "shown";
      turns = damp(turns, on ? 1 : 0, 3, f.dt);
      const want = on ? turns > 0.4 : turns > 0.6;
      if (want !== printed) main.front.redraw(want ? shown : hidden);
      printed = want;
      const bob = Math.sin(f.t * 1.1) * 0.05, spread = 1 - Math.sin(turns * Math.PI) * -0.45;
      main.card.position.set(0, -0.3 + bob, 0.95);
      main.card.rotation.set(0, turns * Math.PI * 2, 0);
      second.position.set(0.22 * spread, 0.42 * spread - bob * 0.6, 0.05);
      second.rotation.set(0, 0, -0.09 * spread);
      third.position.set(-0.2 * spread, 0.92 * spread + bob * 0.5, -0.75);
      third.rotation.set(0, 0, 0.1 * spread);
      lean(all, f, -0.12, -0.2, 0.5);
    },
  };
}

/** S-05: coins drop into stacks beside a bundle of notes */
function money(): View {
  const scene = new THREE.Scene();
  const floor = -1.2, H = 0.17;
  const coins: { o: THREE.Object3D; y: number; delay: number; tilt: number }[] = [];
  [[-1.75, 0.1, 9], [-0.62, -0.35, 6], [-0.95, 0.85, 3]].forEach(([x, z, n], s) => {
    for (let i = 0; i < n; i++) {
      const o = at(makeCoin(0.52, 0.15), x + Math.sin(i * 7.3 + s) * 0.035, 0, z + Math.cos(i * 5.1 + s) * 0.035);
      o.rotation.y = i * 2.1;
      coins.push({ o, y: floor + H / 2 + i * H, delay: 0.15 * i + s * 0.35, tilt: Math.sin(i * 3 + s) });
    }
  });
  const notes = group();
  for (let i = 0; i < 3; i++) {
    const wad = solid(slab(2.3, 1.15, 0.2, 0.03), paint(PAPER, 0.8));
    wad.add(at(face(2.2, 1.05, 0.02, (c, W, h) => {
      c.fillStyle = "#ffe6d3"; c.fillRect(0, 0, W, h);
      c.strokeStyle = c.fillStyle = ORANGE; c.lineWidth = 6;
      c.strokeRect(W * 0.03, h * 0.07, W * 0.94, h * 0.86);
      c.beginPath(); c.arc(W * 0.5, h * 0.5, h * 0.29, 0, 7); c.stroke();
      c.textAlign = "center"; c.textBaseline = "middle"; c.font = `800 ${h * 0.36}px ${FONT}`; c.fillText("₹", W * 0.5, h * 0.52);
      c.font = `750 ${h * 0.17}px ${FONT}`; c.fillText("500", W * 0.14, h * 0.22); c.fillText("500", W * 0.86, h * 0.8);
    }).mesh, 0, 0, 0.103));
    const strap = at(solid(new THREE.BoxGeometry(0.34, 1.17, 0.215), paint(ORANGE)), 0.62, 0);
    wad.add(strap);
    wad.rotation.set(-HALF, 0, i * 0.12 - 0.1);
    wad.position.y = floor + 0.11 + i * 0.215;
    notes.add(wad);
  }
  notes.position.set(1.15, 0, 0);
  notes.rotation.y = -0.35;
  const big = at(makeCoin(0.72, 0.17), 1.05, floor + 1.55, 0);
  const all = group(notes, big, ...coins.map((c) => c.o));
  scene.add(all, shadow(6.4, 3.8, floor - 0.01));
  let age = 0;
  return {
    scene, fit: [5.5, 3.6], eye: [0.1, 0.42, 1], target: [-0.1, -0.35, 0],
    update(f) {
      age += f.dt;
      for (const { o, y, delay, tilt } of coins) {
        const p = THREE.MathUtils.clamp((age - delay) / 0.55, 0, 1);
        const land = THREE.MathUtils.clamp((age - delay - 0.55) / 0.35, 0, 1);
        o.visible = p > 0;
        o.position.y = y + (1 - p * p) * 3.4 + Math.sin(land * Math.PI) * 0.07;
        o.rotation.x = (1 - p) * tilt * 1.6;
      }
      big.rotation.set(HALF, 0, 0);
      big.rotation.order = "YXZ";
      big.rotation.y = Math.sin(f.t * 0.9) * 0.9;
      big.position.y = floor + 1.62 + Math.sin(f.t * 1.4) * 0.07;
      lean(all, f, 0, 0, 0.28);
    },
  };
}

export const SCENES = { padlock, cards, money };
