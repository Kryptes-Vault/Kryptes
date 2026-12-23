import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * One WebGL context for the whole page. Each scene is drawn into it and copied to its own
 * 2D canvas, so eight drawings cost one context and only the ones on screen are drawn.
 */
export type Frame = {
  dt: number;
  t: number;
  /** Whatever the page passes in: "open", "1", a document name */
  state: string;
  /** Pointer relative to the middle of this canvas, about -1 to 1 */
  px: number;
  py: number;
};
export type View = {
  scene: THREE.Scene;
  /** Width and height that must stay in frame, in scene units */
  fit: [number, number];
  /** Where the camera stands, as a direction from the target */
  eye: [number, number, number];
  target?: [number, number, number];
  update: (f: Frame) => void;
};
export type Handle = { setState: (s: string) => void; dispose: () => void };

type Entry = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; view: View; camera: THREE.PerspectiveCamera; state: string; visible: boolean; w: number; h: number; t: number };

let gl: THREE.WebGLRenderer | null = null;
let env: THREE.Texture;
const entries = new Set<Entry>();
const still = window.matchMedia("(prefers-reduced-motion: reduce)");
const pointer = { x: 0, y: 0 };
let raf = 0;
let last = 0;

function renderer() {
  if (gl) return gl;
  gl = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  gl.setPixelRatio(1);
  gl.setScissorTest(true);
  gl.toneMapping = THREE.NeutralToneMapping;
  const pmrem = new THREE.PMREMGenerator(gl);
  env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  window.addEventListener("pointermove", (e) => { pointer.x = e.clientX; pointer.y = e.clientY; }, { passive: true });
  return gl;
}

function draw(e: Entry, dt: number) {
  const r = renderer();
  if (!e.w || !e.h) return;
  const box = e.canvas.getBoundingClientRect();
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  e.t += dt;
  e.view.update({
    dt,
    t: e.t,
    state: e.state,
    px: still.matches || !pointer.x ? 0 : clamp((pointer.x - box.left - box.width / 2) / (innerWidth / 2)),
    py: still.matches || !pointer.y ? 0 : clamp((pointer.y - box.top - box.height / 2) / (innerHeight / 2)),
  });
  const size = r.getSize(new THREE.Vector2());
  if (size.x < e.w || size.y < e.h) r.setSize(Math.max(size.x, e.w), Math.max(size.y, e.h), false);
  r.setViewport(0, 0, e.w, e.h);
  r.setScissor(0, 0, e.w, e.h);
  r.render(e.view.scene, e.camera);
  e.ctx.clearRect(0, 0, e.w, e.h);
  e.ctx.drawImage(r.domElement, 0, r.domElement.height - e.h, e.w, e.h, 0, 0, e.w, e.h);
}

/** With reduced motion there is no loop: one long step lands every movement on its end position */
const settle = (e: Entry) => draw(e, 30);

function loop(now: number) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  let any = false;
  for (const e of entries) if (e.visible) { any = true; draw(e, dt); }
  raf = any ? requestAnimationFrame(loop) : 0;
}
function wake() {
  if (still.matches) return entries.forEach((e) => e.visible && settle(e));
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
}
still.addEventListener("change", wake);

export function mount(canvas: HTMLCanvasElement, build: () => View, state: string): Handle {
  renderer();
  const view = build();
  view.scene.environment = env;
  view.scene.environmentIntensity = 0.7;
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-3, 5, 6);
  view.scene.add(sun);

  const e: Entry = { canvas, ctx: canvas.getContext("2d")!, view, camera: new THREE.PerspectiveCamera(28, 1, 0.1, 100), state, visible: false, w: 0, h: 0, t: 0 };
  entries.add(e);

  const resize = new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio, 2);
    e.w = canvas.width = Math.round(canvas.clientWidth * ratio);
    e.h = canvas.height = Math.round(canvas.clientHeight * ratio);
    if (!e.w || !e.h) return;
    const { fit, eye, target = [0, 0, 0] } = view;
    e.camera.aspect = e.w / e.h;
    const half = Math.tan(THREE.MathUtils.degToRad(e.camera.fov / 2));
    const distance = Math.max(fit[1] / 2 / half, fit[0] / 2 / (half * e.camera.aspect));
    e.camera.position.set(...eye).normalize().multiplyScalar(distance).add(new THREE.Vector3(...target));
    e.camera.lookAt(...target);
    e.camera.updateProjectionMatrix();
    if (still.matches) settle(e);
    else draw(e, 0);
  });
  resize.observe(canvas);
  const seen = new IntersectionObserver(([x]) => { e.visible = x.isIntersecting; if (e.visible) wake(); });
  seen.observe(canvas);

  return {
    setState(s) {
      e.state = s;
      if (still.matches) settle(e);
    },
    dispose() {
      entries.delete(e);
      resize.disconnect();
      seen.disconnect();
      view.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        for (const x of [m.material].flat()) {
          (x as THREE.MeshStandardMaterial | undefined)?.map?.dispose();
          x?.dispose();
        }
      });
    },
  };
}
