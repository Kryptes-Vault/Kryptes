import * as THREE from "three";
import type { Frame, View } from "./stage";
import {
  at, damp, drawCard, extrude, face, FONT, group, INK, makeCard, makeCoin, makeEnvelope, makeKey, makePage, makePhone,
  MONO, ORANGE, PAPER, paint, PEACH, shadow, slab, solid, type CardLook,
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

/** S-01: everything floats round one open box */
function gather(): View {
  const scene = new THREE.Scene();
  const white = paint(PAPER, 0.6), inside = paint(ORANGE, 0.6);
  const wall = (w: number, d: number, x: number, z: number, m = white) => at(solid(new THREE.BoxGeometry(w, 1.3, d), m), x, -0.95, z);
  const box = group(
    wall(2.6, 0.08, 0, -1), wall(2.6, 0.08, 0, 1), wall(0.08, 1.92, -1.26, 0), wall(0.08, 1.92, 1.26, 0),
    at(new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.06, 1.9), inside), 0, -1.56, 0),
    at(new THREE.Mesh(new THREE.PlaneGeometry(2.44, 1.2), inside), 0, -0.92, -0.95),
  );
  const badge = at(solid(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 40).rotateX(HALF), paint(ORANGE)), 0, -0.95, 1.06);
  const slot = at(new THREE.Mesh(slab(0.09, 0.26, 0.02, 0.04), paint(PAPER)), 0, -0.95, 1.1);
  const small = (o: THREE.Object3D, s: number) => { o.scale.setScalar(s); return group(o); };
  const coin = makeCoin();
  coin.rotation.x = HALF;
  const key = makeKey();
  key.position.y = 0.35;
  const things = [
    small(makeCard(ORANGE_CARD).card, 0.36),
    small(makePage("Passport"), 0.42),
    small(coin, 0.8),
    small(makePhone((c, W, H) => {
      c.fillStyle = PAPER; c.fillRect(0, 0, W, H);
      c.fillStyle = ORANGE; c.textAlign = "center"; c.font = `700 ${W * 0.3}px ${MONO}`;
      c.fillText("481", W / 2, H * 0.47); c.fillText("920", W / 2, H * 0.6);
    }).phone, 0.31),
    small(key, 0.72),
    small(makeEnvelope().envelope, 0.33),
  ];
  const all = group(box, badge, slot, ...things);
  scene.add(all, shadow(5, 3.6, -1.62));
  return {
    scene, fit: [5.2, 4.3], eye: [0, 0.42, 1], target: [0, -0.05, 0],
    update(f) {
      things.forEach((o, i) => {
        const a = (i / things.length) * Math.PI * 2 + f.t * 0.28;
        o.position.set(Math.cos(a) * 1.9, 0.75 + Math.sin(a * 2 + i) * 0.22, Math.sin(a) * 1.15);
        o.rotation.set(0.08, Math.sin(f.t * 0.6 + i) * 0.55, Math.sin(f.t * 0.5 + i * 2) * 0.12);
      });
      lean(all, f, 0, 0, 0.25);
    },
  };
}

/** S-02: a safe. "ajar" to start, "shut" once something is locked, "open" on the right password, "refused" shakes. */
function safe(): View {
  const scene = new THREE.Scene();
  const white = paint(PAPER, 0.35, 0.1), steel = paint("#f1d9c8", 0.25, 0.5), ink = paint(INK, 0.35, 0.3);
  const shell = slabWithHole(4, 4, 1.7, 1.45);
  const body = group(
    at(solid(shell, white), 0, 0, -0.85),
    at(new THREE.Mesh(new THREE.CircleGeometry(1.5, 48), paint("#8f3003", 0.8)), 0, 0, -1.6),
    ...[-1.45, 1.45].map((x) => at(solid(new THREE.BoxGeometry(0.6, 0.22, 1.1), ink), x, -2.1, -0.85)),
  );
  const treasure = at(group(makeKey(PEACH)), 0, 0.5, -0.85);
  const plug = solid(new THREE.CylinderGeometry(1.42, 1.42, 0.4, 64).rotateX(HALF), white);
  const rim = at(solid(new THREE.CylinderGeometry(1.62, 1.62, 0.16, 64).rotateX(HALF), white), 0, 0, 0.26);
  const ring = at(solid(new THREE.TorusGeometry(1.2, 0.035, 12, 64), paint(ORANGE), null), 0, 0, 0.35);
  const wheel = group(solid(new THREE.TorusGeometry(0.62, 0.075, 16, 48), ink, null), at(solid(new THREE.CylinderGeometry(0.2, 0.2, 0.26, 32).rotateX(HALF), ink), 0, 0, -0.02));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spoke = at(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.82, 12), ink), Math.cos(a) * 0.41, Math.sin(a) * 0.41);
    spoke.rotation.z = a - HALF;
    wheel.add(spoke, at(new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 16), paint(ORANGE)), Math.cos(a) * 0.86, Math.sin(a) * 0.86));
  }
  wheel.position.z = 0.55;
  const bolts = Array.from({ length: 8 }, (_, i) => {
    const b = solid(new THREE.CylinderGeometry(0.09, 0.09, 0.4, 20), steel);
    b.rotation.z = (i / 8) * Math.PI * 2 - HALF;
    return b;
  });
  const door = at(group(plug, rim, ring, wheel, ...bolts), 1.62, 0, -0.18);
  const hinge = at(group(door, at(solid(new THREE.CylinderGeometry(0.1, 0.1, 1.1, 24), steel), 0, 0, 0.1)), -1.62, 0, 0.18);
  const all = group(body, treasure, hinge);
  scene.add(all, shadow(6, 4, -2.24, 0.4));
  let swing = -0.75, spin = 0, bolt = 0, shake = 0, before = "";
  return {
    scene, fit: [7, 5.2], eye: [0.3, 0.16, 1], target: [-0.85, -0.05, 0],
    update(f) {
      if (f.state !== before) { if (f.state === "refused") shake = 1; before = f.state; }
      const shut = f.state === "shut" || f.state === "refused";
      const goal = shut ? 0 : f.state === "open" ? -1.95 : -0.75;
      // Bolts and door take turns: shut first then throw the bolts, draw the bolts first then open
      if (shut || bolt < 0.1) swing = damp(swing, goal, 4, f.dt);
      const thrown = shut && swing > -0.04 ? 1 : 0;
      bolt = damp(bolt, thrown, 5, f.dt);
      spin = damp(spin, thrown * Math.PI * 2, 2.6, f.dt);
      shake = damp(shake, 0, 3, f.dt);
      hinge.rotation.y = swing;
      wheel.rotation.z = -spin + Math.sin(f.t * 34) * shake * 0.18;
      bolts.forEach((b, i) => {
        const a = (i / 8) * Math.PI * 2, r = 1.18 + bolt * 0.22;
        b.position.set(Math.cos(a) * r, Math.sin(a) * r, -0.02);
      });
      treasure.rotation.y = f.t * 0.8;
      lean(all, f, 0, 0, 0.25);
      all.position.x = Math.sin(f.t * 40) * shake * 0.05;
    },
  };
}
function slabWithHole(w: number, h: number, d: number, r: number) {
  const s = new THREE.Shape([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => new THREE.Vector2(x, y)));
  s.holes.push(new THREE.Path().absarc(0, 0, r, 0, Math.PI * 2, true));
  return extrude(s, d, 0.04);
}

/** S-03: a folder. The state is the chosen document, which rises out of it. */
const PAGES = ["Passport", "Driving licence", "Degree certificate", "Health insurance", "Rent agreement"];
function folder(): View {
  const scene = new THREE.Scene();
  const card = paint(ORANGE, 0.6);
  const backShape = new THREE.Shape([[-1.5, -1.1], [1.5, -1.1], [1.5, 1], [-0.1, 1], [-0.35, 1.3], [-1.3, 1.3], [-1.5, 1.1]].map(([x, y]) => new THREE.Vector2(x, y)));
  const back = at(solid(extrude(backShape, 0.05), card), 0, 0, -0.5);
  const front = at(group(at(solid(slab(3, 1.9, 0.05, 0.08), card), 0, 0.95)), 0, -1.1, 0.42);
  front.rotation.x = 0.16;
  const slot = at(solid(slab(0.9, 0.3, 0.02, 0.04), paint(PAPER, 0.7)), 0, 1.35, 0.04);
  front.add(slot);
  const pages = PAGES.map((n, i) => at(makePage(n, 1.95, 2.35), (i - 2) * 0.14, 0, -0.34 + i * 0.15));
  const all = group(back, front, ...pages);
  scene.add(all, shadow(5, 2.6, -1.16));
  return {
    scene, fit: [4.2, 5], eye: [0.42, 0.24, 1], target: [0, 0.68, 0],
    update(f) {
      pages.forEach((p, i) => {
        const up = PAGES[i] === f.state;
        p.position.y = damp(p.position.y, up ? 1.55 : 0.28 + i * -0.05, 5, f.dt);
        p.rotation.z = damp(p.rotation.z, up ? 0 : (2 - i) * 0.035, 5, f.dt);
      });
      lean(all, f, 0, -0.1, 0.3);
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
      big.rotation.y = f.t * 1.1;
      big.position.y = floor + 1.62 + Math.sin(f.t * 1.4) * 0.07;
      lean(all, f, 0, 0, 0.28);
    },
  };
}

/** S-06: a phone showing the first example's live code. State is "123456 17". */
function phone(): View {
  const scene = new THREE.Scene();
  let text = "";
  const { phone: model, screen } = makePhone((c, W, H) => {
    const [code = "", left = "30"] = text.split(" ");
    c.fillStyle = PAPER;
    c.fillRect(0, 0, W, H);
    c.fillStyle = INK;
    c.beginPath(); c.roundRect(W * 0.36, H * 0.025, W * 0.28, H * 0.028, 20); c.fill();
    c.font = `750 ${W * 0.095}px ${FONT}`;
    c.fillText("Email", W * 0.1, H * 0.16);
    c.textAlign = "center";
    c.lineWidth = W * 0.045;
    c.strokeStyle = "#ffe0c9";
    c.beginPath(); c.arc(W / 2, H * 0.4, W * 0.29, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = ORANGE;
    c.beginPath(); c.arc(W / 2, H * 0.4, W * 0.29, -HALF, -HALF + (Number(left) / 30) * Math.PI * 2); c.stroke();
    c.font = `800 ${W * 0.22}px ${FONT}`;
    c.fillText(left, W / 2, H * 0.437);
    c.fillStyle = ORANGE;
    c.beginPath(); c.roundRect(W * 0.08, H * 0.64, W * 0.84, H * 0.15, W * 0.04); c.fill();
    c.fillStyle = "#ffffff";
    c.font = `700 ${W * 0.155}px ${MONO}`;
    c.fillText(`${code.slice(0, 3)} ${code.slice(3)}`, W / 2, H * 0.74, W * 0.76);
    c.fillStyle = "#e9cdb9";
    c.beginPath(); c.roundRect(W * 0.34, H * 0.955, W * 0.32, H * 0.009, 6); c.fill();
    c.textAlign = "left";
  });
  const { card } = makeCard(WHITE_CARD, "•••• •••• •••• 4021");
  card.scale.setScalar(0.62);
  const key = group(makeKey(PEACH));
  const all = group(model, card, key);
  scene.add(all, shadow(4.6, 2.2, -2.05, 0.4));
  return {
    scene, fit: [4.8, 4.5], eye: [0.1, 0.1, 1],
    update(f) {
      if (f.state !== text) { text = f.state; screen.redraw(); }
      model.position.y = Math.sin(f.t * 1.1) * 0.06;
      card.position.set(-1.25, -0.75 + Math.sin(f.t * 1.3 + 1) * 0.08, -0.6);
      card.rotation.set(0, 0.25, 0.22);
      key.position.set(1.65, 0.85 + Math.sin(f.t * 1.2 + 2) * 0.1, 0.1);
      key.rotation.set(0, Math.sin(f.t * 0.8) * 0.7, 0.35);
      lean(all, f, 0, -0.32, 0.4);
    },
  };
}

/** S-07: a sealed letter. "0" sealed, "1" opened, "2" in pieces, leaving only its outline. */
function letter(): View {
  const scene = new THREE.Scene();
  const { envelope, back, pocket, flap, note } = makeEnvelope();
  note.add(at(face(2.6, 1.7, 0.03, (c, W, H) => {
    c.fillStyle = "#ffffff"; c.fillRect(0, 0, W, H);
    c.fillStyle = "#6b4433"; c.font = `600 ${H * 0.1}px ${FONT}`; c.fillText("Wi-Fi password", W * 0.07, H * 0.17);
    c.fillStyle = ORANGE; c.font = `700 ${H * 0.15}px ${MONO}`; c.fillText("sunflower-88", W * 0.07, H * 0.38);
  }).mesh, 0, 0, 0.012));
  const N = 130;
  const bits = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7 }), N);
  bits.frustumCulled = false;
  const rnd = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  for (let i = 0; i < N; i++) bits.setColorAt(i, new THREE.Color([PAPER, PEACH, ORANGE][i % 3]));
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(slab(3, 2, 0.04, 0.04)), new THREE.LineDashedMaterial({ color: ORANGE, dashSize: 0.1, gapSize: 0.08 }));
  outline.computeLineDistances();
  const all = group(envelope, bits, outline);
  scene.add(all);
  const m = new THREE.Object3D();
  let open = 0, gone = 0;
  return {
    scene, fit: [4.6, 4.7], eye: [0.3, 0.12, 1], target: [0, 0.62, 0],
    update(f) {
      const burnt = f.state === "2";
      open = damp(open, f.state === "1" ? 1 : burnt ? open : 0, 3.4, f.dt);
      gone = burnt ? Math.min(gone + f.dt / 1.5, 1) : 0;
      envelope.visible = !burnt;
      outline.visible = burnt;
      bits.visible = burnt && gone < 1;
      if (bits.visible) {
        const e = 1 - (1 - gone) ** 3;
        for (let i = 0; i < N; i++) {
          m.position.set((rnd(i, 1) - 0.5) * 3 * (1 + e * 0.9), (rnd(i, 2) - 0.5) * 2 + e * (0.3 + rnd(i, 3) * 1.6), (rnd(i, 4) - 0.3) * e * 2.2);
          m.rotation.set(e * 9 * rnd(i, 5), e * 9 * rnd(i, 6), e * 5);
          m.scale.setScalar(Math.max(1 - gone * (0.8 + rnd(i, 7) * 0.5), 0.0001));
          m.updateMatrix();
          bits.setMatrixAt(i, m.matrix);
        }
        bits.instanceMatrix.needsUpdate = true;
      }
      flap.rotation.x = -THREE.MathUtils.smoothstep(open, 0, 0.55) * (Math.PI + 0.1);
      flap.position.z = open > 0.3 ? -0.1 : 0.085;
      const rise = THREE.MathUtils.smoothstep(open, 0.45, 1);
      note.position.set(0, rise * 1.02, -0.005);
      back.position.z = -0.06;
      pocket.position.z = 0.05;
      all.position.y = Math.sin(f.t * 1.1) * 0.05;
      lean(all, f, 0, -0.1, 0.4);
    },
  };
}

/** S-08: the Kryptes badge, a shield with a gear turning behind it */
function shield(): View {
  const scene = new THREE.Scene();
  const gearShape = new THREE.Shape();
  const teeth = 14;
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2, step = (Math.PI * 2) / teeth;
    [[0, 1.72], [0.12, 2], [0.42, 2], [0.54, 1.72], [0.99, 1.72]].forEach(([k, r], j) => {
      const x = Math.cos(a + k * step) * r, y = Math.sin(a + k * step) * r;
      if (!i && !j) gearShape.moveTo(x, y); else gearShape.lineTo(x, y);
    });
  }
  gearShape.holes.push(new THREE.Path().absarc(0, 0, 1.25, 0, Math.PI * 2, true));
  const gear = at(solid(extrude(gearShape, 0.32, 0.04), paint(PEACH, 0.35, 0.15)), 0, 0, -0.35);
  const outline = (k: number) => {
    const s = new THREE.Shape();
    s.moveTo(0, 1.55 * k);
    s.bezierCurveTo(0.45 * k, 1.25 * k, 0.9 * k, 1.12 * k, 1.3 * k, 1.12 * k);
    s.bezierCurveTo(1.36 * k, -0.15 * k, 0.95 * k, -1.1 * k, 0, -1.65 * k);
    s.bezierCurveTo(-0.95 * k, -1.1 * k, -1.36 * k, -0.15 * k, -1.3 * k, 1.12 * k);
    s.bezierCurveTo(-0.9 * k, 1.12 * k, -0.45 * k, 1.25 * k, 0, 1.55 * k);
    return s;
  };
  const plate = at(solid(extrude(outline(1), 0.36, 0.07), paint(INK, 0.35, 0.2), null), 0, 0, 0.15);
  const inner = at(solid(extrude(outline(0.84), 0.16, 0.04), paint(PAPER, 0.35)), 0, 0, 0.36);
  const hole = at(group(solid(new THREE.CylinderGeometry(0.27, 0.27, 0.06, 40).rotateX(HALF), paint(ORANGE)), at(solid(extrude(new THREE.Shape([[-0.12, 0], [0.12, 0], [0.22, -0.75], [-0.22, -0.75]].map(([x, y]) => new THREE.Vector2(x, y))), 0.06), paint(ORANGE)), 0, 0)), 0, 0.28, 0.47);
  const badge = group(plate, inner, hole);
  const all = group(gear, badge);
  scene.add(all, shadow(4.6, 2.4, -2.3, 0.4));
  return {
    scene, fit: [5, 5], eye: [0.35, 0.12, 1], target: [0, -0.1, 0],
    update(f) {
      gear.rotation.z = f.t * 0.25;
      badge.position.z = Math.sin(f.t * 1.1) * 0.06;
      lean(all, f, 0, -0.12, 0.55);
    },
  };
}

export const SCENES = { padlock, gather, safe, folder, cards, money, phone, letter, shield };
