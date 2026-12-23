import * as THREE from "three";

export const ORANGE = "#d24a04";
export const PEACH = "#ffc79c";
export const PAPER = "#fffaf5";
export const INK = "#26130b";

export const FONT = '"Archivo Variable", Archivo, sans-serif';
export const MONO = '"Martian Mono Variable", Menlo, monospace';

export const damp = THREE.MathUtils.damp;

export const paint = (color: string, roughness = 0.42, metalness = 0.05) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

/** A shaded solid with its edges inked, so models look drawn in the same hand as the page */
export function solid(geometry: THREE.BufferGeometry, material: THREE.Material, edge: string | null = INK, angle = 35) {
  const mesh = new THREE.Mesh(geometry, material);
  if (edge) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry, angle), new THREE.LineBasicMaterial({ color: edge, transparent: true, opacity: 0.55 })));
  return mesh;
}

export function group(...children: THREE.Object3D[]) {
  const g = new THREE.Group();
  if (children.length) g.add(...children);
  return g;
}

export function at<T extends THREE.Object3D>(o: T, x: number, y: number, z = 0) {
  o.position.set(x, y, z);
  return o;
}

export function roundRect(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y).lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** Extrude a flat shape to depth d, centred on z = 0 */
export function extrude(shape: THREE.Shape, d: number, bevel = 0) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: d - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 28 });
  return g.translate(0, 0, -(d - bevel * 2) / 2);
}
export const slab = (w: number, h: number, d: number, r: number, bevel = 0) => extrude(roundRect(w, h, r), d, bevel);

/** A canvas picture on a rounded face. Call `redraw` to change it. */
export function face(w: number, h: number, r: number, draw: (c: CanvasRenderingContext2D, W: number, H: number) => void, scale = 300) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const c = canvas.getContext("2d")!;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const g = new THREE.ShapeGeometry(roundRect(w, h, r), 16);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 0.88 }));
  const redraw = (d = draw) => {
    c.clearRect(0, 0, canvas.width, canvas.height);
    d(c, canvas.width, canvas.height);
    map.needsUpdate = true;
  };
  redraw();
  return { mesh, redraw };
}

/** A soft shadow on the floor under a model */
export function shadow(w: number, d: number, y: number, strength = 0.28) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const c = canvas.getContext("2d")!;
  const g = c.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, `rgba(50,18,4,${strength})`);
  g.addColorStop(1, "rgba(50,18,4,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  return m;
}

/* ---- models ---- */

export function makeKey(color = ORANGE) {
  const m = paint(color, 0.3, 0.25);
  const bow = new THREE.Shape().absarc(0, 0, 0.36, 0, Math.PI * 2, false);
  bow.holes.push(new THREE.Path().absarc(0, 0.06, 0.17, 0, Math.PI * 2, true));
  const blade = new THREE.Shape();
  blade.moveTo(-0.09, -0.3).lineTo(-0.09, -1.25).lineTo(0, -1.35).lineTo(0.09, -1.25);
  for (const [x, y] of [[0.24, -1.2], [0.24, -1.08], [0.09, -1.08], [0.09, -0.98], [0.2, -0.98], [0.2, -0.84], [0.09, -0.84], [0.09, -0.3]]) blade.lineTo(x, y);
  return group(solid(extrude(bow, 0.13, 0.03), m), solid(extrude(blade, 0.09, 0.015), m));
}

export function drawCoin(c: CanvasRenderingContext2D, W: number, H: number) {
  c.fillStyle = PEACH;
  c.fillRect(0, 0, W, H);
  c.strokeStyle = c.fillStyle = "#9c3403";
  c.lineWidth = W * 0.02;
  c.beginPath();
  c.arc(W / 2, H / 2, W * 0.4, 0, Math.PI * 2);
  c.stroke();
  c.font = `800 ${W * 0.5}px ${FONT}`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("₹", W / 2, H * 0.53);
}

/** Lies flat: its faces look up and down */
export function makeCoin(r = 0.5, h = 0.13) {
  const body = solid(new THREE.CylinderGeometry(r, r, h, 48), paint("#f08a45", 0.3, 0.3));
  const picture = face(r * 1.92, r * 1.92, r * 0.96, drawCoin, 220).mesh;
  const under = picture.clone();
  picture.rotation.x = -Math.PI / 2;
  picture.position.y = h / 2 + 0.003;
  under.rotation.set(Math.PI / 2, 0, Math.PI); // reads upright when the coin spins round
  under.position.y = -h / 2 - 0.003;
  return group(body, picture, under);
}

export type CardLook = { bank: string; bg: string; fg: string };
export function drawCard(look: CardLook, number: string, expires: string, cvv: string) {
  return (c: CanvasRenderingContext2D, W: number, H: number) => {
    c.fillStyle = look.bg;
    c.fillRect(0, 0, W, H);
    c.strokeStyle = look.fg;
    c.globalAlpha = 0.13;
    c.lineWidth = 2;
    c.beginPath();
    for (let r = 1; r < 9; r++) { c.moveTo(W + r * W * 0.09, H); c.arc(W, H, r * W * 0.09, 0, Math.PI * 2); }
    c.stroke();
    c.globalAlpha = 1;
    c.fillStyle = look.fg;
    c.font = `750 ${H * 0.095}px ${FONT}`;
    c.fillText(look.bank, W * 0.065, H * 0.17);
    c.fillStyle = PEACH;
    c.beginPath();
    c.roundRect(W * 0.065, H * 0.28, W * 0.13, H * 0.16, H * 0.03);
    c.fill();
    c.strokeStyle = "#8a2f04";
    c.lineWidth = 3;
    c.beginPath();
    for (const x of [0.108, 0.152]) { c.moveTo(W * x, H * 0.28); c.lineTo(W * x, H * 0.44); }
    c.moveTo(W * 0.065, H * 0.36); c.lineTo(W * 0.108, H * 0.36); c.moveTo(W * 0.152, H * 0.36); c.lineTo(W * 0.195, H * 0.36);
    c.stroke();
    c.fillStyle = look.fg;
    c.font = `650 ${H * 0.108}px ${MONO}`;
    c.fillText(number, W * 0.065, H * 0.635, W * 0.87);
    [["NAME", "A. Sharma", 0.065], ["EXPIRES", expires, 0.42], ["CVV", cvv, 0.68]].forEach(([k, v, x]) => {
      c.font = `500 ${H * 0.045}px ${MONO}`;
      c.fillText(k as string, W * (x as number), H * 0.78);
      c.font = `700 ${H * 0.075}px ${FONT}`;
      c.fillText(v as string, W * (x as number), H * 0.88);
    });
  };
}
export function makeCard(look: CardLook, number = "•••• •••• •••• 1111") {
  const w = 3.4, h = 2.14, r = 0.17;
  const front = face(w, h, r, drawCard(look, number, "••/••", "•••"));
  const back = face(w, h, r, (c, W, H) => {
    c.fillStyle = look.bg;
    c.fillRect(0, 0, W, H);
    c.fillStyle = INK;
    c.fillRect(0, H * 0.13, W, H * 0.2);
    c.fillStyle = PAPER;
    c.fillRect(W * 0.065, H * 0.45, W * 0.6, H * 0.15);
  }).mesh;
  back.rotation.y = Math.PI;
  back.position.z = -0.027;
  front.mesh.position.z = 0.027;
  return { card: group(solid(slab(w, h, 0.05, r), paint(look.bg)), front.mesh, back), front };
}
