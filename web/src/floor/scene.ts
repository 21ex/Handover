import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { RoomKind } from "../art/kind.ts";
import { FIXTURES, lensOf, placePart, railsOf, scaleOf, wallsOf, type Lens, type Plan, type Rect } from "./plan.ts";

/* Draws the floor in 3D with the fixtures made in Blender. Loaded only when a map is on screen.
   One WebGL picture-maker serves every map on the page, because a browser allows only a few. Each map gets its own plain canvas,
   and nothing is drawn unless something changed, so a phone in someone's hand stays cool. */

const files = import.meta.glob<string>("./rooms/*.glb", { eager: true, query: "?url", import: "default" });
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const loaded = new Map<RoomKind, Promise<Map<string, THREE.Mesh>>>();

function fixtures(kind: RoomKind): Promise<Map<string, THREE.Mesh>> {
  let was = loaded.get(kind);
  if (!was) {
    was = loader.loadAsync(files[`./rooms/${kind}.glb`]!).then(({ scene }) => {
      const parts = new Map<string, THREE.Mesh>();
      // A group's name is its fixture's. The mesh itself may sit one level down.
      for (const node of [...scene.children]) node.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.updateWorldMatrix(true, false); parts.set((node.name || o.name).replace(/^[a-z]+\//, "").replace(new RegExp(`^${kind}`), ""), o as THREE.Mesh); } });
      return parts;
    });
    was.catch(() => loaded.delete(kind));
    loaded.set(kind, was);
  }
  return was;
}
/** Every model, so the walk has them with no signal. */
export const keepModels = () => Object.values(files).forEach((url) => void fetch(url, { priority: "low" } as RequestInit).then((r) => r.blob()).catch(() => {}));

let maker: THREE.WebGLRenderer | null = null;
function renderer() {
  if (maker) return maker;
  maker = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  maker.setPixelRatio(1);
  maker.setClearColor(0, 0);
  maker.toneMapping = THREE.ACESFilmicToneMapping;
  maker.toneMappingExposure = 1.12;
  maker.shadowMap.enabled = true;
  maker.shadowMap.type = THREE.PCFShadowMap;
  maker.shadowMap.autoUpdate = false;
  return maker;
}

const linear = (hex: string) => new THREE.Color(hex);
type Look = { lit: { value: number }; hot: { value: number }; dim: { value: number }; middle: { value: THREE.Vector3 }; reach: { value: number } };

/** One paint for a whole room: its colours are in the corners of its shapes, and its light is one number. */
function paintOf(look: Look) {
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.66, metalness: 0 });
  paint.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uLit: look.lit, uHot: look.hot, uDim: look.dim, uMid: look.middle, uReach: look.reach });
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAt; uniform float uLit, uHot, uDim, uReach; uniform vec3 uMid;")
      .replace("#include <color_fragment>", "diffuseColor.rgb *= vColor.rgb * vColor.rgb;")
      .replace("#include <opaque_fragment>", `
        float pool = exp(-dot(vAt - uMid, vAt - uMid) / (uReach * uReach));
        vec3 day = outgoingLight * vec3(1.0, 0.94, 0.85) + diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * pool * 0.55;
        vec3 night = dot(outgoingLight, vec3(0.3, 0.55, 0.15)) * vec3(0.17, 0.29, 0.47) + outgoingLight * vec3(0.05, 0.07, 0.1);
        float shines = 1.0 - vColor.a;
        day = mix(day, diffuseColor.rgb * vec3(2.6, 2.1, 1.35), shines);
        outgoingLight = mix(night, day, uLit) * (1.0 + uHot * 0.35) * mix(1.0, 0.34, uDim);
        #include <opaque_fragment>`);
  };
  paint.customProgramCacheKey = () => "room";
  return paint;
}

/** Boxes in one shape, each with its own colour. Much quicker to draw than one by one. */
class Boxes {
  private at: number[] = []; private face: number[] = []; private paint: number[] = [];
  /** x, y and z as on the plan: z is height. The top can have its own colour, and `low` darkens the foot of a wall. */
  add(x: number, y: number, z: number, w: number, d: number, h: number, color: THREE.Color, top = color, low = 1) {
    const X = [x, x + w], Y = [z, z + h], Z = [-y - d, -y];
    const sides: [number[], number[][]][] = [
      [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]]], [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]],
      [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]], [[1, 0, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]]], [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]],
    ];
    for (const [n, c] of sides) for (const i of [0, 1, 2, 0, 2, 3]) {
      const [a, b, e] = c[i]!;
      this.at.push(X[a!]!, Y[b!]!, Z[e!]!); this.face.push(...n);
      const q = n[1] === 1 ? top : color, k = b === 0 ? low : 1;
      this.paint.push(Math.sqrt(q.r * k), Math.sqrt(q.g * k), Math.sqrt(q.b * k), 1);
    }
  }
  mesh(paint: THREE.Material) {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute("position", new THREE.Float32BufferAttribute(this.at, 3)); shape.setAttribute("normal", new THREE.Float32BufferAttribute(this.face, 3)); shape.setAttribute("color", new THREE.Float32BufferAttribute(this.paint, 4));
    const mesh = new THREE.Mesh(shape, paint);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

const WOOD = ["#b9814f", "#a9713f", "#c58f5c"].map(linear), TILE = ["#d7dedd", "#c5cfce"].map(linear), CARPET = ["#c9bca6", "#c3b59e"].map(linear), STONE = ["#a98f74", "#9b8268"].map(linear);
const WALL = linear("#e4d9c8"), CAP = linear("#fbf5ea"), GROUT = linear("#8b8f90"), SEAM = linear("#6d4a2c"), INK = linear("#2b3036");

function floorOf(b: Boxes, r: Rect) {
  const mix = (n: number) => { const v = Math.sin(n * 91.7) * 43758.5; return v - Math.floor(v); };
  if (r.kind === "bedroom") return b.add(r.x, r.y, -0.06, r.w, r.h, 0.06, CARPET[0]!);
  const tiles = ["bathroom", "laundry", "kitchen"].includes(r.kind);
  b.add(r.x, r.y, -0.08, r.w, r.h, 0.06, tiles ? GROUT : SEAM);
  if (tiles) {
    const n = Math.max(3, Math.round(r.w / 0.62)), m = Math.max(3, Math.round(r.h / 0.62)), w = r.w / n, h = r.h / m;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) b.add(r.x + w * i + 0.012, r.y + h * j + 0.012, -0.03, w - 0.024, h - 0.024, 0.03, TILE[(i + j) % 2]!);
    return;
  }
  const deck = r.kind === "balcony", n = Math.round(r.h / (deck ? 0.3 : 0.4)), h = r.h / n;
  for (let i = 0; i < n; i++) {
    const cut = deck ? r.w : r.w * (0.25 + mix(i + r.x) * 0.5);
    [[0, cut], [cut, r.w]].forEach(([from, to], k) => {
      if (to! - from! < 0.05) return;
      b.add(r.x + from! + 0.008, r.y + h * i + 0.008, -0.03, to! - from! - 0.016, h - (deck ? 0.05 : 0.016), 0.03, (deck ? STONE : WOOD)[Math.floor(mix(i * 3.1 + k + r.y) * (deck ? 2 : 3))]!);
    });
  }
}

type Spot = { x: number; y: number; w: number; h: number };
export interface Drawing {
  /** Redraws with this lens. Cheap to call: it happens once, in the next frame. */
  look: (lens: Lens, width: number, height: number) => void;
  light: (lit: (room: string) => boolean, now?: boolean) => void;
  point: (room: string | null) => void;
  only: (room: string | null) => void;
  /** Holds a room up a little, while a person carries it. */
  lift: (room: string | null) => void;
  /** Shows rooms somewhere else for now, while a person moves or resizes one. Null lets them go home. */
  pose: (at: Record<string, Spot> | null, hand: string | null) => void;
  ready: Promise<void>;
  end: () => void;
}

/** Builds one map on a canvas. With `was`, rooms glide from where they stood on that floor. It throws when this browser can't draw 3D, and the flat plan stays. */
export function draw(canvas: HTMLCanvasElement, plan: Plan, small: boolean, was: (Plan & { held?: string | null }) | null = null): Drawing {
  const gl = renderer();
  const flat = canvas.getContext("2d")!;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const looks = new Map<string, Look>(), paints = new Map<string, THREE.Material>(), own: THREE.BufferGeometry[] = [];
  let over = false;

  scene.add(new THREE.HemisphereLight("#dbe6ff", "#a98462", 1.75));
  const sun = new THREE.DirectionalLight("#fff0da", 2.5);
  const mid = new THREE.Vector3(plan.w / 2, 0, -plan.h / 2), reach = Math.hypot(plan.w, plan.h) / 2 + 1;
  sun.position.set(mid.x + 6, 15, mid.z + 7); sun.target.position.copy(mid);
  scene.add(sun, sun.target);
  sun.castShadow = !small;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 40 });
  sun.shadow.mapSize.set(1536, 1536); sun.shadow.radius = 5; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.intensity = 0.62;

  // Everything in a room hangs together, so it can move as one.
  const groups = new Map(plan.rooms.map((r) => { const g = new THREE.Group(); g.matrixAutoUpdate = false; scene.add(g); return [r.name, g] as const; }));
  const slab = new THREE.MeshStandardMaterial({ roughness: 0.8, color: "#51708c" });
  for (const r of plan.rooms) {
    const base = new Boxes();
    base.add(r.x - 0.16, r.y - 0.16, -0.34, r.w + 0.32, r.h + 0.32, 0.24, linear("#8fa3b5"), linear("#b9c8d4"), 0.5);
    const under = base.mesh(slab);
    own.push(under.geometry); groups.get(r.name)!.add(under);
  }
  let held: string | null = null, top: string | null = null, up = 0, glide = was ? 0 : 1, began = 0;
  const posed = new Map<string, Spot>(), aims = new Map<string, Spot>();
  let hand: string | null = null, tick = 0;
  // A grid under the floor while something is being moved, as in a game where you build a house.
  const wide = Math.ceil(Math.max(plan.w, plan.h) * 1.2) * 2, grid = new THREE.GridHelper(wide, wide, "#bfe3ff", "#bfe3ff");
  const ink = grid.material as THREE.Material;
  Object.assign(ink, { transparent: true, opacity: 0, depthWrite: false });
  grid.position.set(plan.w / 2, -0.36, -plan.h / 2); grid.visible = false;
  scene.add(grid);
  /** The room in the hand keeps up with it, and the others make room more softly. Says whether anything still moves. */
  function follow(ms: number) {
    let moves = false;
    for (const [name, to] of aims) {
      const at = posed.get(name)!, part = 1 - Math.exp(-ms / (name === hand ? 28 : 85));
      for (const k of ["x", "y", "w", "h"] as const) { at[k] += (to[k] - at[k]) * part; if (Math.abs(to[k] - at[k]) < 0.004) at[k] = to[k]; else moves = true; }
    }
    return moves;
  }
  /** Let go, a room falls and bounces twice. By share of the height it was held at. */
  const drop = (t: number) => (t < 0.36 ? 1 - (t / 0.36) ** 2 : t < 0.72 ? 0.2 * (1 - ((t - 0.54) / 0.18) ** 2) : 0.05 * (1 - ((t - 0.86) / 0.14) ** 2));
  /** Puts every room between where it was and where it goes, in a small hop. A new room grows out of the floor. */
  function settle() {
    const e = 1 - (1 - glide) ** 3;
    for (const r of plan.rooms) {
      const now = posed.get(r.name);
      if (now) {
        const g = groups.get(r.name)!;
        const to = aims.get(r.name)!, lean = (by: number) => (top === r.name && up ? Math.max(-0.16, Math.min(0.16, by * 0.4)) : 0); // it leans into the way it is going
        g.matrix.makeTranslation(now.x + now.w / 2, top === r.name ? up : 0, -(now.y + now.h / 2)).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(lean(now.y - to.y), 0, lean(now.x - to.x)))).multiply(new THREE.Matrix4().makeScale(now.w / r.w, 1, now.h / r.h)).multiply(new THREE.Matrix4().makeTranslation(-(r.x + r.w / 2), 0, r.y + r.h / 2));
        g.matrixWorldNeedsUpdate = true;
        continue;
      }
      const old = was?.rooms.find((o) => o.name === r.name && o.kind === r.kind);
      const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 }, from = old ? { x: old.x + old.w / 2, y: old.y + old.h / 2 } : c;
      const far = Math.hypot(from.x - c.x, from.y - c.y);
      const mix = (a: number, b: number) => a + (b - a) * e;
      const sx = mix(old ? old.w / r.w : 0.55, 1), sz = mix(old ? old.h / r.h : 0.55, 1), sy = old ? 1 : mix(0.05, 1);
      const y = (far > 0.4 && was?.held !== r.name ? Math.sin(Math.PI * e) * Math.min(1.1, 0.25 + far * 0.12) : 0) + (top === r.name ? up : 0) + (was?.held === r.name ? 0.45 * drop(glide) : 0);
      const g = groups.get(r.name)!;
      g.matrix.makeTranslation(mix(from.x, c.x), y, -mix(from.y, c.y)).multiply(new THREE.Matrix4().makeScale(sx, sy, sz)).multiply(new THREE.Matrix4().makeTranslation(-c.x, 0, c.y));
      g.matrixWorldNeedsUpdate = true;
    }
  }
  settle();

  const walls = wallsOf(plan), rails = railsOf(plan);
  for (const r of plan.rooms) {
    const look: Look = { lit: { value: 0 }, hot: { value: 0 }, dim: { value: 0 }, middle: { value: new THREE.Vector3(r.x + r.w / 2, 0.5, -(r.y + r.h / 2)) }, reach: { value: Math.max(r.w, r.h) * 0.52 } };
    const paint = paintOf(look), shell = new Boxes();
    looks.set(r.name, look); paints.set(r.name, paint);
    floorOf(shell, r);
    for (const w of walls) if (w.room === r.name) shell.add(w.x, w.y, -0.08, w.w, w.h, w.tall + 0.08, WALL, CAP, 0.72);
    for (const { room, from, to } of rails) if (room === r.name) {
      const long = Math.abs(to[0] - from[0]) > Math.abs(to[1] - from[1]), L = long ? to[0] - from[0] : to[1] - from[1], n = Math.max(2, Math.round(L / 0.3));
      const bar = (z: number, t: number, h: number) => shell.add(from[0] - (long ? 0 : t / 2), from[1] - (long ? t / 2 : 0), z, long ? L : t, long ? t : L, h, INK);
      bar(0.92, 0.09, 0.06); bar(0.12, 0.05, 0.04);
      for (let i = 0; i <= n; i++) shell.add(from[0] + (long ? (L * i) / n : 0) - 0.02, from[1] + (long ? 0 : (L * i) / n) - 0.02, 0, 0.04, 0.04, 0.94, INK);
    }
    const mesh = shell.mesh(paint);
    own.push(mesh.geometry); groups.get(r.name)!.add(mesh);
  }
  const shade = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -2 });

  let furnished = false;
  const furnish = Promise.all(plan.rooms.map(async (r) => {
    const parts = await fixtures(r.kind);
    if (over) return;
    const s = scaleOf(r);
    for (const [name, size] of Object.entries(FIXTURES[r.kind].parts)) for (const soft of [false, true]) {
      const from = parts.get(soft ? `${name}--shade` : name);
      if (!from) continue;
      const at = placePart(r, size), mesh = new THREE.Mesh(from.geometry, soft ? shade : paints.get(r.name)!);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.makeTranslation(at.x, 0, -at.y).multiply(new THREE.Matrix4().makeScale(s, s, s)).multiply(from.matrixWorld);
      mesh.castShadow = !soft; mesh.receiveShadow = !soft; if (soft) mesh.renderOrder = 1;
      groups.get(r.name)!.add(mesh);
    }
  })).then(() => { shadows = true; furnished = true; soon(); });

  // ---- drawing, only when asked

  let lens: Lens | null = null, width = 0, height = 0, frame = 0, shadows = true, moving = 0;
  const goal = new Map<string, number>();
  const soon = () => { if (!frame && !over) frame = requestAnimationFrame(paintNow); };
  function paintNow(now: number) {
    frame = 0;
    if (over || !lens || !width || !height) return;
    if (goal.size) {
      const step = moving ? Math.min(1, (now - moving) / 520) : 0.02;
      moving = now;
      for (const [room, to] of goal) {
        const lit = looks.get(room)!.lit;
        lit.value += Math.sign(to - lit.value) * Math.min(step, Math.abs(to - lit.value));
        if (Math.abs(to - lit.value) < 0.001) goal.delete(room);
      }
      if (goal.size) soon(); else moving = 0;
    }
    if (furnished && (glide < 1 || (held ? up < 0.45 : up > 0))) {
      began ||= now;
      glide = Math.min(1, glide + Math.min(40, now - began) / 560);
      up = Math.max(0, Math.min(0.45, up + ((held ? 1 : -1) * Math.min(40, now - began)) / 300));
      began = now;
      settle();
      shadows = true;
      soon();
    } else began = 0;
    if (aims.size) {
      const more = follow(tick ? Math.min(50, now - tick) : 16);
      tick = more ? now : 0;
      settle();
      shadows = true;
      if (more) soon();
    }
    const seen = held || hand ? 0.34 : 0;
    if (!small && ink.opacity !== seen) { ink.opacity = Math.abs(seen - ink.opacity) < 0.03 ? seen : ink.opacity + Math.sign(seen - ink.opacity) * 0.025; grid.visible = ink.opacity > 0; soon(); }
    const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(width * dpr), h = Math.round(height * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const big = gl.domElement;
    if (big.width < w || big.height < h) gl.setSize(Math.max(big.width, w), Math.max(big.height, h), false);
    // The same sums as lensOf, turned into a camera.
    const { turn, tilt, scale, mid: m, shift } = lens;
    const back = new THREE.Vector3(Math.sin(turn) * Math.cos(tilt), Math.sin(tilt), Math.cos(turn) * Math.cos(tilt));
    camera.position.set(m.x, 0, -m.y).addScaledVector(back, 60);
    camera.up.set(-Math.sin(turn), 0, -Math.cos(turn)); // still right when it looks straight down
    camera.lookAt(m.x, 0, -m.y);
    camera.left = shift.x - width / 2 / scale; camera.right = shift.x + width / 2 / scale;
    camera.top = shift.y + height / 2 / scale; camera.bottom = shift.y - height / 2 / scale;
    camera.updateProjectionMatrix();
    gl.shadowMap.needsUpdate = shadows && !small; shadows = false;
    gl.setViewport(0, 0, w, h); gl.setScissor(0, 0, w, h); gl.setScissorTest(true);
    gl.clear(); gl.render(scene, camera);
    flat.clearRect(0, 0, w, h);
    flat.drawImage(big, 0, big.height - h, w, h, 0, 0, w, h);
  }

  return {
    look: (next, w, h) => { lens = next; width = w; height = h; soon(); },
    light: (lit, now) => {
      for (const r of plan.rooms) {
        const to = lit(r.name) ? 1 : 0, look = looks.get(r.name)!;
        if (now) { look.lit.value = to; goal.delete(r.name); } else if (look.lit.value !== to) goal.set(r.name, to);
      }
      soon();
    },
    point: (room) => { for (const [name, look] of looks) look.hot.value = name === room ? 1 : 0; soon(); },
    only: (room) => { for (const [name, look] of looks) look.dim.value = room && name !== room ? 1 : 0; soon(); },
    lift: (room) => { held = room; if (room) top = room; soon(); },
    pose: (at, name) => {
      hand = name;
      for (const r of plan.rooms) {
        if (!at && !posed.has(r.name)) continue;
        if (!posed.has(r.name)) posed.set(r.name, { x: r.x, y: r.y, w: r.w, h: r.h });
        aims.set(r.name, at?.[r.name] ?? r);
      }
      soon();
    },
    ready: furnish,
    end: () => {
      over = true; cancelAnimationFrame(frame);
      own.forEach((g) => g.dispose()); grid.geometry.dispose(); ink.dispose(); paints.forEach((p) => p.dispose()); shade.dispose(); sun.shadow.map?.dispose(); slab.dispose();
    },
  };
}
