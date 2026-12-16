// Truck3DViewer — a REAL 3D semi truck at the very top of the page: open,
// with no box, no frame, no labels and no buttons around it.
//
// The model is a real artist-made 3D model file, not code-drawn boxes and
// not a flat picture: "Semi Truck and Trailer" by tevy (tevy.dev), a free
// CC0 model of a long-nose conventional tractor with a sleeper cab —
// downloaded from https://tevy.dev/models/semi-truck/v1/lod0.glb, its
// deep-blue paint repainted glossy black to match the owner's black
// Peterbilt, and the trailer detached at runtime (the owner's truck is
// a bobtail tractor). The GLB is bundled as an owned asset
// (client/src/assets/semi-truck-black.glb) and rendered in real time
// with three.js PBR materials and environment reflections on a fully
// transparent canvas — the truck sits straight on the site's navy top,
// flowing into the navy header above and hero below.
//
// There is NO photograph fallback: the owner asked for the real photo
// to be removed completely, so the top shows only the 3D truck. If
// WebGL or the model genuinely cannot run on a device, the stage stays
// empty navy — never a photo.
//
// The model file itself was slimmed down for weak webviews (the
// app's embedded browser among them), because the original packaging
// asked the GPU path to do several expensive things before the first
// frame could appear:
//  - its textures were 2048×2048 WebP — about 9.4M pixels to decode
//    and upload. They are now plain JPEG (the decode path every
//    browser optimises) at half size — about 2.4M pixels.
//  - its cab glass used glTF transmission, which makes three.js
//    render the whole scene TWICE per frame and compile the heaviest
//    shader variant. The transmission is baked out of the file: the
//    glass is now ordinary tinted transparency, which reads the same
//    for dark cab glass.
//  - the only remaining extensions are emissive-strength (a plain
//    multiplier) and mesh quantization (decoded by the loader itself).
//
// Reliability rules this viewer is built around:
//  - Nothing is shown in front of the page while the model loads: no
//    splash or placeholder flashes on open. The page opens straight to
//    its content and the 3D truck itself appears in its stage as soon
//    as it has rendered its first frame.
//  - Steering listens at window level for mouse movement (no press
//    needed, works wherever the pointer is) AND accepts drags on the
//    viewer itself with pointer capture — mouse drag and touch drag
//    alike; the viewer claims touch drags (touch-action: none) so a
//    finger drag rotates the truck instead of scrolling past it.
//  - Rendering pauses when the viewer is off-screen or the tab is
//    hidden, and the render resolution ADAPTS to the device: it starts
//    at a 1.0 pixel ratio (a fast first frame everywhere) and steps up
//    toward the display's ratio (capped at 1.25) only while frames stay
//    cheap, stepping back down when they get expensive — a fixed high
//    ratio can saturate a weak GPU / software-rendered webview so
//    completely that the truck never visibly turns on.
//  - Loading is patient and self-retrying: each model attempt gets
//    30 s and a failed attempt retries with backoff (up to 4 attempts).
//    A one-shot give-up meant that on a slow connection or a cold
//    cache the truck NEVER appeared, even though it would have
//    finished loading a few seconds later.
//  - Environment reflections try the PMREM RoomEnvironment first; if
//    that GPU path throws (limited WebGL), a tiny procedural gradient
//    environment is used instead — the chrome still gets reflections
//    and the truck still renders.
//  - If WebGL cannot run AT ALL on the device — every context attempt
//    refused, the context lost, the model unreachable through the GPU
//    path, or frames stalling to a crawl — the stage hands over to a
//    software fallback (TruckFallback2D below): the same GLB model,
//    projected and shaded triangle-by-triangle onto a plain 2D canvas,
//    steering exactly the same way. Current desktop Chrome no longer
//    falls back to software WebGL automatically (the "Automatic
//    fallback to software WebGL has been deprecated" warning), so on a
//    computer with a blocklisted GPU/driver or hardware acceleration
//    off, context creation simply fails — that is the owner's
//    2026-12-03 report ("360 view computer sy ni chalra"): the site
//    worked, the truck stage stayed empty. The fallback needs no GPU,
//    so the truck now appears and turns on any computer that can run
//    the page at all. It is still never a photograph — the owner
//    removed the photo for good; the fallback draws the model's own
//    triangles.
//
// Steering turns (yaw) and tips (pitch) the truck a full 360° in every
// direction, including completely upside down, and the camera dollies out
// automatically as it tips so the whole rig stays in frame. Arrow keys
// work when the viewer is focused, a slow turntable drift runs from the
// first frame and resumes after a few seconds without steering, and
// prefers-reduced-motion turns that drift off.

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import truckGlbUrl from "./assets/semi-truck-black.glb";

function glowTexture(inner: string, outer: string): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(128, 128, 8, 128, 128, 128);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.55, outer);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Cheap fallback environment: a small vertical-gradient equirect canvas
// (bright sky band, dark ground) — enough for chrome and glossy paint
// to pick up reflections when the PMREM room render is unavailable.
function gradientEnvironment(): THREE.Texture | null {
  try {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 32;
    const g = c.getContext("2d");
    if (!g) return null;
    const grad = g.createLinearGradient(0, 0, 0, 32);
    grad.addColorStop(0, "#dfe9f5");
    grad.addColorStop(0.45, "#8fa8c4");
    grad.addColorStop(0.55, "#33455e");
    grad.addColorStop(1, "#0a1424");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 32);
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Software fallback: the same truck, drawn without WebGL.
//
// The model is parsed with the same GLTFLoader (parsing needs no GPU),
// its tractor triangles are baked into flat arrays, and each frame
// projects and shades them onto a 2D canvas with a painter's algorithm
// — the same three lights as the WebGL scene, the gradient environment
// for the chrome, the same steering (window mouse movement, drags,
// arrow keys, idle turntable drift) and the same full-360° tumble. The
// result is flatter than the real-time render (flat-shaded facets
// instead of smooth PBR), but it is unmistakably the same black semi,
// it moves, and it works on computers where WebGL 2 is unavailable.
//
// Support/testing switch: setting localStorage "rx-truck-2d" to "1"
// and reloading forces this fallback even where WebGL works, so the
// owner can preview exactly what a no-WebGL visitor sees.

const FALLBACK_STORAGE_KEY = "rx-truck-2d";

function fallbackForced(): boolean {
  try {
    return window.localStorage.getItem(FALLBACK_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

// The WebGL camera sits in direction (0, 0.3, 1) — slightly above the
// truck, looking down at it. The 2D pipeline gets the same view from a
// fixed extra X rotation applied after yaw/pitch.
const VIEW_TILT = Math.atan2(0.3, 1);

// Gradient environment colours (linear, via THREE.Color's sRGB
// handling) — the same stops as gradientEnvironment() above.
const ENV_SKY = new THREE.Color("#dfe9f5");
const ENV_HORIZON = new THREE.Color("#8fa8c4");
const ENV_MID = new THREE.Color("#33455e");
const ENV_GROUND = new THREE.Color("#0a1424");

function envColorInto(y: number, out: THREE.Color): void {
  if (y >= 0.1) {
    out.copy(ENV_HORIZON).lerp(ENV_SKY, Math.min(1, (y - 0.1) / 0.9));
  } else if (y >= -0.1) {
    out.copy(ENV_MID).lerp(ENV_HORIZON, (y + 0.1) / 0.2);
  } else {
    out.copy(ENV_GROUND).lerp(ENV_MID, Math.min(1, (y + 1) / 0.9));
  }
}

// The WebGL scene's three directional lights, pre-rotated into view
// space (only the fixed view tilt applies — the truck turns under
// fixed lights, exactly as in the 3D scene).
const FALLBACK_LIGHTS = (() => {
  const tilt = new THREE.Matrix4().makeRotationX(VIEW_TILT);
  const defs: Array<{ pos: [number, number, number]; color: string; intensity: number }> = [
    { pos: [6, 10, 7], color: "#ffffff", intensity: 2.4 },
    { pos: [-7, 4, -5], color: "#bfd4ff", intensity: 0.75 },
    { pos: [-4, 6, -9], color: "#ffffff", intensity: 1.15 },
  ];
  return defs.map((d) => {
    const dir = new THREE.Vector3(d.pos[0], d.pos[1], d.pos[2])
      .normalize()
      .applyMatrix4(tilt);
    return { x: dir.x, y: dir.y, z: dir.z, color: new THREE.Color(d.color), intensity: d.intensity };
  });
})();

// ACES filmic approximation (the same curve family the WebGL renderer
// applies) + linear-to-sRGB, so the fallback's colours land close to
// the real render's.
function shadeChannel(x: number): number {
  const v = x * 1.12; // renderer exposure
  const aces = Math.min(1, Math.max(0, (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14)));
  const s = aces <= 0.0031308 ? aces * 12.92 : 1.055 * Math.pow(aces, 1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, s)) * 255);
}

interface FallbackFace {
  ia: number;
  ib: number;
  ic: number;
  nx: number;
  ny: number;
  nz: number;
  // Linear base colour (texture sample × material colour).
  r: number;
  g: number;
  b: number;
  // Linear emissive (already × emissiveIntensity).
  er: number;
  eg: number;
  eb: number;
  alpha: number;
  transparent: boolean;
  metal: number;
  rough: number;
}

interface FallbackModel {
  positions: Float32Array;
  faces: FallbackFace[];
  corners: THREE.Vector3[];
  groundY: number;
  sizeX: number;
  sizeZ: number;
}


// Embedded-texture repair. GLTFLoader turns the GLB's embedded images
// into blob: URLs and fetches them back; where the page's CSP refuses
// blob: fetches (connect-src 'self' — the embedded webview and the audit
// capture both do this), every texture silently fails and the black
// truck renders as a washed-out white silhouette, because the paint
// and tyre colours live in those textures. So the textures are also
// decoded straight from the GLB bytes (createImageBitmap on a Blob
// object needs no URL and no fetch) and assigned to the materials by
// name. Same images, same slots — in an environment where the loader's
// own textures worked, this simply replaces them with identical ones.
type GltfTextureRef = { index: number };
type GltfMaterialDef = {
  name?: string;
  pbrMetallicRoughness?: {
    baseColorTexture?: GltfTextureRef;
    metallicRoughnessTexture?: GltfTextureRef;
  };
  normalTexture?: GltfTextureRef;
  emissiveTexture?: GltfTextureRef;
  occlusionTexture?: GltfTextureRef;
};

async function repairModelTextures(
  model: THREE.Object3D,
  knownBuffer?: ArrayBuffer,
): Promise<void> {
  try {
    const buf =
      knownBuffer ?? (await (await fetch(truckGlbUrl)).arrayBuffer());
    const view = new DataView(buf);
    if (view.getUint32(0, true) !== 0x46546c67) return; // "glTF"
    const jsonLength = view.getUint32(12, true);
    const gltf = JSON.parse(
      new TextDecoder().decode(new Uint8Array(buf, 20, jsonLength)),
    ) as {
      materials?: GltfMaterialDef[];
      textures?: Array<{ source?: number }>;
      images?: Array<{ bufferView?: number; mimeType?: string }>;
      bufferViews?: Array<{ byteOffset?: number; byteLength: number }>;
    };
    const binStart = 20 + jsonLength + 8; // BIN chunk header
    const textureCache = new Map<string, THREE.Texture>();
    const textureFor = async (
      ref: GltfTextureRef | undefined,
      srgb: boolean,
    ): Promise<THREE.Texture | null> => {
      if (!ref) return null;
      const imageIndex = gltf.textures?.[ref.index]?.source;
      const image =
        imageIndex !== undefined ? gltf.images?.[imageIndex] : undefined;
      const bufferView =
        image?.bufferView !== undefined
          ? gltf.bufferViews?.[image.bufferView]
          : undefined;
      if (!image || !bufferView) return null;
      const key = `${imageIndex}:${srgb ? "srgb" : "linear"}`;
      const cached = textureCache.get(key);
      if (cached) return cached;
      const start = binStart + (bufferView.byteOffset ?? 0);
      const blob = new Blob(
        [new Uint8Array(buf, start, bufferView.byteLength)],
        { type: image.mimeType ?? "image/jpeg" },
      );
      const bitmap = await createImageBitmap(blob);
      const tex = new THREE.Texture(bitmap);
      tex.flipY = false; // glTF UV convention
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      textureCache.set(key, tex);
      return tex;
    };

    const byName = new Map<string, GltfMaterialDef>();
    for (const def of gltf.materials ?? []) {
      if (def.name) byName.set(def.name, def);
    }
    const materials = new Set<THREE.MeshStandardMaterial>();
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) materials.add(m);
        }
      }
    });
    for (const m of materials) {
      const def = byName.get(m.name);
      if (!def) continue;
      const pbr = def.pbrMetallicRoughness;
      const [map, normalMap, roughMetal, emissiveMap, aoMap] =
        await Promise.all([
          textureFor(pbr?.baseColorTexture, true),
          textureFor(def.normalTexture, false),
          textureFor(pbr?.metallicRoughnessTexture, false),
          textureFor(def.emissiveTexture, true),
          textureFor(def.occlusionTexture, false),
        ]);
      if (map) m.map = map;
      if (normalMap) m.normalMap = normalMap;
      if (roughMetal) {
        m.roughnessMap = roughMetal;
        m.metalnessMap = roughMetal;
      }
      if (emissiveMap) m.emissiveMap = emissiveMap;
      if (aoMap) m.aoMap = aoMap;
      m.needsUpdate = true;
    }
  } catch {
    // Best effort only: if anything here fails, the loader's own
    // textures (where they could load) remain in place.
  }
}

// Draws a material's texture once to an offscreen canvas and returns a
// per-UV sampler of linear colours. Returns null when the texture
// cannot be read (the face then uses the flat material colour).
function textureSampler(tex: THREE.Texture): ((u: number, v: number) => THREE.Color) | null {
  const img = tex.image as { width?: number; height?: number } | undefined;
  const w = img?.width ?? 0;
  const h = img?.height ?? 0;
  if (!img || w === 0 || h === 0) return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    g.drawImage(img as CanvasImageSource, 0, 0);
    const data = g.getImageData(0, 0, w, h).data;
    return (u: number, v: number) => {
      const x = Math.min(w - 1, Math.max(0, Math.floor(u * w)));
      const y = Math.min(h - 1, Math.max(0, Math.floor(v * h)));
      const i = (y * w + x) * 4;
      return new THREE.Color().setRGB(
        (data[i] ?? 0) / 255,
        (data[i + 1] ?? 0) / 255,
        (data[i + 2] ?? 0) / 255,
        THREE.SRGBColorSpace,
      );
    };
  } catch {
    return null;
  }
}

// Fetches and parses the GLB (no GPU involved), detaches the trailer
// exactly like the WebGL path, and bakes the tractor into flat arrays:
// centred world-space vertices plus one entry per triangle carrying
// its flat normal and pre-shaded base colour.
async function buildFallbackModel(signal: AbortSignal): Promise<FallbackModel> {
  const res = await fetch(truckGlbUrl, { signal });
  if (!res.ok) throw new Error(`model fetch failed: ${res.status}`);
  const buf = await res.arrayBuffer();
  const gltf = await new GLTFLoader().parseAsync(buf, "");
  const model = gltf.scene;
  await repairModelTextures(model, buf);
  const trailer = model.getObjectByName("trailer");
  if (trailer) trailer.removeFromParent();
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());

  const positions: number[] = [];
  const faces: FallbackFace[] = [];
  const samplers = new Map<THREE.Material, ((u: number, v: number) => THREE.Color) | null>();
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();

  model.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const geo = obj.geometry;
    const posAttr = geo.getAttribute("position");
    const uvAttr = geo.getAttribute("uv");
    const index = geo.getIndex();
    const vertCount = posAttr.count;
    const base = positions.length / 3;
    const m = obj.matrixWorld;
    const p = new THREE.Vector3();
    for (let i = 0; i < vertCount; i++) {
      p.fromBufferAttribute(posAttr, i).applyMatrix4(m);
      positions.push(p.x - center.x, p.y - center.y, p.z - center.z);
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const groups =
      geo.groups.length > 0
        ? geo.groups
        : [{ start: 0, count: index ? index.count : vertCount, materialIndex: 0 }];
    for (const grp of groups) {
      const mat = mats[grp.materialIndex ?? 0] ?? mats[0];
      if (!mat || !(mat instanceof THREE.MeshStandardMaterial)) continue;
      if (!samplers.has(mat)) {
        samplers.set(mat, mat.map ? textureSampler(mat.map) : null);
      }
      const sampler = samplers.get(mat) ?? null;
      const end = grp.start + grp.count;
      for (let f = grp.start; f + 2 < end; f += 3) {
        const ia = base + (index ? index.getX(f) : f);
        const ib = base + (index ? index.getX(f + 1) : f + 1);
        const ic = base + (index ? index.getX(f + 2) : f + 2);
        vA.set(positions[ia * 3] ?? 0, positions[ia * 3 + 1] ?? 0, positions[ia * 3 + 2] ?? 0);
        vB.set(positions[ib * 3] ?? 0, positions[ib * 3 + 1] ?? 0, positions[ib * 3 + 2] ?? 0);
        vC.set(positions[ic * 3] ?? 0, positions[ic * 3 + 1] ?? 0, positions[ic * 3 + 2] ?? 0);
        e1.subVectors(vB, vA);
        e2.subVectors(vC, vA);
        const n = new THREE.Vector3().crossVectors(e1, e2);
        if (n.lengthSq() < 1e-12) continue;
        n.normalize();
        let r = mat.color.r;
        let g = mat.color.g;
        let b = mat.color.b;
        if (sampler && uvAttr) {
          const cu =
            (uvAttr.getX(ia - base) + uvAttr.getX(ib - base) + uvAttr.getX(ic - base)) / 3;
          const cv =
            (uvAttr.getY(ia - base) + uvAttr.getY(ib - base) + uvAttr.getY(ic - base)) / 3;
          const texel = sampler(cu, cv);
          r *= texel.r;
          g *= texel.g;
          b *= texel.b;
        }
        faces.push({
          ia,
          ib,
          ic,
          nx: n.x,
          ny: n.y,
          nz: n.z,
          r,
          g,
          b,
          er: mat.emissive.r * mat.emissiveIntensity,
          eg: mat.emissive.g * mat.emissiveIntensity,
          eb: mat.emissive.b * mat.emissiveIntensity,
          alpha: mat.opacity,
          transparent: mat.transparent,
          metal: mat.metalness,
          rough: mat.roughness,
        });
      }
    }
  });

  const hx = size.x / 2;
  const hy = size.y / 2;
  const hz = size.z / 2;
  const corners: THREE.Vector3[] = [];
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1]) corners.push(new THREE.Vector3(sx * hx, sy * hy, sz * hz));
  return {
    positions: Float32Array.from(positions),
    faces,
    corners,
    groundY: -hy - 0.03,
    sizeX: size.x,
    sizeZ: size.z,
  };
}

function TruckFallback2D() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) return;
    let disposed = false;
    let raf = 0;
    let model: FallbackModel | null = null;
    let rotated: Float32Array | null = null;
    let normals: Float32Array | null = null;
    let depths: Float32Array | null = null;
    let order: number[] = [];

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let targetYaw = 0.62;
    let targetPitch = 0;
    let yaw = targetYaw;
    let pitch = 0;
    let dist = 14;
    let lastMoveAt = performance.now() - 4000;

    // Steering — identical behaviour to the WebGL viewer: window-level
    // mouse movement, pointer-capture drags on the canvas, arrow keys.
    let dragging = false;
    let hoverX: number | null = null;
    let hoverY: number | null = null;
    const onWindowMove = (e: PointerEvent) => {
      if (e.pointerType === "touch" || dragging) return;
      if (hoverX === null || hoverY === null) {
        hoverX = e.clientX;
        hoverY = e.clientY;
        return;
      }
      const dx = e.clientX - hoverX;
      const dy = e.clientY - hoverY;
      hoverX = e.clientX;
      hoverY = e.clientY;
      targetYaw += dx * 0.009;
      targetPitch += dy * 0.009;
      lastMoveAt = performance.now();
    };
    window.addEventListener("pointermove", onWindowMove, { passive: true });
    let dragX = 0;
    let dragY = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      dragX = e.clientX;
      dragY = e.clientY;
      canvas.setPointerCapture?.(e.pointerId);
      lastMoveAt = performance.now();
    };
    const onDragMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - dragX;
      const dy = e.clientY - dragY;
      dragX = e.clientX;
      dragY = e.clientY;
      targetYaw += dx * 0.011;
      targetPitch += dy * 0.011;
      lastMoveAt = performance.now();
    };
    const onUp = () => {
      dragging = false;
    };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onDragMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    const onKey = (e: KeyboardEvent) => {
      const step = 0.22;
      if (e.key === "ArrowLeft") targetYaw -= step;
      else if (e.key === "ArrowRight") targetYaw += step;
      else if (e.key === "ArrowUp") targetPitch -= step;
      else if (e.key === "ArrowDown") targetPitch += step;
      else return;
      e.preventDefault();
      lastMoveAt = performance.now();
    };
    canvas.addEventListener("keydown", onKey);

    const fitDistance = (y: number, p: number): number => {
      if (!model || model.corners.length === 0) return dist;
      const w = canvas.clientWidth || 1;
      const h = canvas.clientHeight || 1;
      const vFov = THREE.MathUtils.degToRad(40) / 2;
      const hFov = Math.atan(Math.tan(vFov) * (w / h));
      const euler = new THREE.Euler(p, y, 0, "YXZ");
      let need = 4;
      for (const c of model.corners) {
        const v = c.clone().applyEuler(euler);
        need = Math.max(need, v.z + Math.abs(v.x) / Math.tan(hFov), v.z + Math.abs(v.y) / Math.tan(vFov));
      }
      return need * 1.16; // a little headroom for the view tilt the fit ignores
    };

    const resize = () => {
      const w = canvas.clientWidth || 1;
      const h = canvas.clientHeight || 1;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let onScreen = true;
    const io = new IntersectionObserver(
      (entries) => {
        onScreen = entries.some((en) => en.isIntersecting);
      },
      { threshold: 0.02 },
    );
    io.observe(canvas);

    // Patient, self-retrying load — same policy as the WebGL path.
    const MAX_LOAD_ATTEMPTS = 4;
    let loadAttempt = 0;
    let abort: AbortController | null = null;
    let retryTimer = 0;
    const tryLoad = async () => {
      if (disposed || model) return;
      loadAttempt += 1;
      abort = new AbortController();
      const timeout = window.setTimeout(() => abort?.abort(), 30000);
      try {
        const built = await buildFallbackModel(abort.signal);
        window.clearTimeout(timeout);
        if (disposed) return;
        model = built;
        rotated = new Float32Array(built.positions.length);
        normals = new Float32Array(built.faces.length * 3);
        depths = new Float32Array(built.faces.length);
        order = built.faces.map((_, i) => i);
        dist = fitDistance(yaw, pitch);
      } catch (err) {
        window.clearTimeout(timeout);
        if (disposed) return;
        console.error(`TruckFallback2D: model load attempt ${loadAttempt} failed:`, err);
        if (loadAttempt < MAX_LOAD_ATTEMPTS) {
          retryTimer = window.setTimeout(() => void tryLoad(), Math.min(1000 * 2 ** loadAttempt, 8000));
        }
      }
    };
    void tryLoad();

    const mYaw = new THREE.Matrix4();
    const mPitch = new THREE.Matrix4();
    const mTilt = new THREE.Matrix4().makeRotationX(VIEW_TILT);
    const mRot = new THREE.Matrix4();
    const envScratch = new THREE.Color();

    const drawPool = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      inner: string,
      outer: string,
      alpha: number,
    ) => {
      ctx2d.save();
      ctx2d.globalAlpha = alpha;
      ctx2d.translate(cx, cy);
      ctx2d.scale(Math.max(rx, 1), Math.max(ry, 1));
      const grad = ctx2d.createRadialGradient(0, 0, 0, 0, 0, 1);
      grad.addColorStop(0, inner);
      grad.addColorStop(0.55, outer);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx2d.fillStyle = grad;
      ctx2d.beginPath();
      ctx2d.arc(0, 0, 1, 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.restore();
    };

    let lastT = performance.now();
    const loop = (now: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(loop);
      if (!onScreen || document.hidden) {
        lastT = now;
        return;
      }
      const dt = Math.min((now - lastT) / 1000, 0.05);
      lastT = now;
      if (!model || !rotated || !normals || !depths) return;
      const mdl = model;
      const rot = rotated;
      const nor = normals;
      const dep = depths;
      if (!reduced && now - lastMoveAt > 3000) {
        targetYaw += dt * 0.25;
      }
      const ease = 1 - Math.exp(-dt * 7);
      yaw += (targetYaw - yaw) * ease;
      pitch += (targetPitch - pitch) * ease;
      const targetDist = fitDistance(yaw, pitch);
      dist += (targetDist - dist) * (1 - Math.exp(-dt * 5));

      mYaw.makeRotationY(yaw);
      mPitch.makeRotationX(pitch);
      mRot.copy(mTilt).multiply(mPitch).multiply(mYaw);
      const e = mRot.elements;
      const r00 = e[0] ?? 1;
      const r10 = e[1] ?? 0;
      const r20 = e[2] ?? 0;
      const r01 = e[4] ?? 0;
      const r11 = e[5] ?? 1;
      const r21 = e[6] ?? 0;
      const r02 = e[8] ?? 0;
      const r12 = e[9] ?? 0;
      const r22 = e[10] ?? 1;

      const pos = mdl.positions;
      for (let i = 0; i < pos.length; i += 3) {
        const x = pos[i] ?? 0;
        const y = pos[i + 1] ?? 0;
        const z = pos[i + 2] ?? 0;
        rot[i] = r00 * x + r01 * y + r02 * z;
        rot[i + 1] = r10 * x + r11 * y + r12 * z;
        rot[i + 2] = r20 * x + r21 * y + r22 * z;
      }
      const faces = mdl.faces;
      for (let f = 0; f < faces.length; f++) {
        const face = faces[f];
        if (!face) continue;
        const nx = r00 * face.nx + r01 * face.ny + r02 * face.nz;
        const ny = r10 * face.nx + r11 * face.ny + r12 * face.nz;
        const nz = r20 * face.nx + r21 * face.ny + r22 * face.nz;
        nor[f * 3] = nx;
        nor[f * 3 + 1] = ny;
        nor[f * 3 + 2] = nz;
        const za = rot[face.ia * 3 + 2] ?? 0;
        const zb = rot[face.ib * 3 + 2] ?? 0;
        const zc = rot[face.ic * 3 + 2] ?? 0;
        dep[f] = (za + zb + zc) / 3;
      }
      order.sort((i1, i2) => (dep[i1] ?? 0) - (dep[i2] ?? 0));

      const W = canvas.width;
      const H = canvas.height;
      ctx2d.clearRect(0, 0, W, H);
      const focal = H / 2 / Math.tan(THREE.MathUtils.degToRad(40) / 2);

      // Ground pools (orange glow, then contact shadow), projected
      // from the truck's footprint corners and faded as it tips —
      // the same pools the WebGL stage draws.
      const tip = Math.abs(Math.sin(pitch));
      const gx = mdl.sizeX * 0.72;
      const gz = mdl.sizeZ * 0.58;
      let pcx = 0;
      let pcy = 0;
      const poolPts: Array<[number, number]> = [];
      for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
        const x = sx * gx;
        const y = mdl.groundY;
        const z = sz * gz;
        const vx = r00 * x + r01 * y + r02 * z;
        const vy = r10 * x + r11 * y + r12 * z;
        const vz = r20 * x + r21 * y + r22 * z;
        const depth = Math.max(dist - vz, 0.1);
        const px = W / 2 + (vx * focal) / depth;
        const py = H / 2 - (vy * focal) / depth;
        poolPts.push([px, py]);
        pcx += px / 4;
        pcy += py / 4;
      }
      let prx = 1;
      let pry = 1;
      for (const [px, py] of poolPts) {
        prx = Math.max(prx, Math.abs(px - pcx));
        pry = Math.max(pry, Math.abs(py - pcy));
      }
      drawPool(pcx, pcy, prx * 1.15, pry * 1.15, "rgba(255,116,32,0.55)", "rgba(255,90,20,0.18)", 0.42 * (1 - 0.6 * tip));
      drawPool(pcx, pcy, prx, pry, "rgba(2,6,14,0.88)", "rgba(2,6,14,0.38)", 0.42 * (1 - 0.72 * tip));

      const drawFace = (f: number) => {
        const face = faces[f];
        if (!face) return;
        const nx = nor[f * 3] ?? 0;
        const ny = nor[f * 3 + 1] ?? 0;
        const nz = nor[f * 3 + 2] ?? 0;
        if (nz <= 0.01) return; // back face — the WebGL pass culls these too
        // Diffuse from the scene's three lights + a hemisphere ambient
        // from the gradient environment.
        envColorInto(ny, envScratch);
        let lr = envScratch.r * 0.55 + 0.12;
        let lg = envScratch.g * 0.55 + 0.12;
        let lb = envScratch.b * 0.55 + 0.12;
        for (const light of FALLBACK_LIGHTS) {
          const d = Math.max(0, nx * light.x + ny * light.y + nz * light.z) * light.intensity;
          lr += d * light.color.r;
          lg += d * light.color.g;
          lb += d * light.color.b;
        }
        const diffuseR = face.r * lr;
        const diffuseG = face.g * lg;
        const diffuseB = face.b * lb;
        // Metals reflect the environment instead of diffusing; the
        // reflected view ray's height picks the gradient colour.
        const ryv = 2 * nz * ny;
        envColorInto(ryv, envScratch);
        const fresnel = 0.35 + 0.65 * Math.pow(1 - Math.max(0, nz), 2);
        const metalR = envScratch.r * face.r * 1.15 * fresnel + diffuseR * 0.25;
        const metalG = envScratch.g * face.g * 1.15 * fresnel + diffuseG * 0.25;
        const metalB = envScratch.b * face.b * 1.15 * fresnel + diffuseB * 0.25;
        // Blinn specular sheen for glossy non-metals (paint, rims).
        let spec = 0;
        if (face.metal < 0.5) {
          const key = FALLBACK_LIGHTS[0];
          if (key) {
            let hx = key.x;
            let hy = key.y;
            let hz = key.z + 1;
            const hl = Math.hypot(hx, hy, hz) || 1;
            hx /= hl;
            hy /= hl;
            hz /= hl;
            const s = Math.max(0, nx * hx + ny * hy + nz * hz);
            spec = Math.pow(s, 28 + (1 - face.rough) * 90) * (1 - face.rough) * 0.55;
          }
        }
        const m = face.metal;
        const rr = diffuseR * (1 - m) + metalR * m + spec + face.er;
        const gg = diffuseG * (1 - m) + metalG * m + spec + face.eg;
        const bb = diffuseB * (1 - m) + metalB * m + spec + face.eb;
        const depthA = Math.max(dist - (rot[face.ia * 3 + 2] ?? 0), 0.1);
        const depthB = Math.max(dist - (rot[face.ib * 3 + 2] ?? 0), 0.1);
        const depthC = Math.max(dist - (rot[face.ic * 3 + 2] ?? 0), 0.1);
        ctx2d.globalAlpha = face.transparent ? face.alpha : 1;
        ctx2d.fillStyle = `rgb(${shadeChannel(rr)}, ${shadeChannel(gg)}, ${shadeChannel(bb)})`;
        ctx2d.beginPath();
        ctx2d.moveTo(
          W / 2 + ((rot[face.ia * 3] ?? 0) * focal) / depthA,
          H / 2 - ((rot[face.ia * 3 + 1] ?? 0) * focal) / depthA,
        );
        ctx2d.lineTo(
          W / 2 + ((rot[face.ib * 3] ?? 0) * focal) / depthB,
          H / 2 - ((rot[face.ib * 3 + 1] ?? 0) * focal) / depthB,
        );
        ctx2d.lineTo(
          W / 2 + ((rot[face.ic * 3] ?? 0) * focal) / depthC,
          H / 2 - ((rot[face.ic * 3 + 1] ?? 0) * focal) / depthC,
        );
        ctx2d.closePath();
        ctx2d.fill();
      };
      for (const f of order) {
        const face = faces[f];
        if (face && !face.transparent) drawFace(f);
      }
      for (const f of order) {
        const face = faces[f];
        if (face && face.transparent) drawFace(f);
      }
      ctx2d.globalAlpha = 1;
    };
    raf = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      abort?.abort();
      window.clearTimeout(retryTimer);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onWindowMove);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onDragMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      tabIndex={0}
      aria-label="RoadxSolutions black semi truck — drag or move your mouse to turn it"
      className="absolute inset-0 block h-full w-full cursor-grab outline-none [touch-action:none] active:cursor-grabbing"
    />
  );
}

const SECTION_CLASS =
  "relative w-full overflow-hidden bg-gradient-to-b from-[#0a1f3d] via-[#0a1f3d] to-[#081a36]";
const STAGE_CLASS =
  "relative mx-auto h-[220px] w-full max-w-5xl sm:h-[370px] lg:h-[420px]";

// Empty navy stage used as the error-boundary fallback in App.tsx: if
// the viewer component itself ever throws during render, the top of
// the page keeps its navy stage (no photo — the owner removed it) and
// the rest of the site renders normally.
export function TruckStageEmpty() {
  return (
    <section aria-label="RoadxSolutions black semi truck" className={SECTION_CLASS}>
      <div className={STAGE_CLASS} />
    </section>
  );
}

export function Truck3DViewer() {
  const mountRef = useRef<HTMLDivElement>(null);
  // useFallback: WebGL is unavailable or unusable on this device even
  // after retries. Flipping it tears the WebGL effect down exactly
  // once and mounts the software fallback (TruckFallback2D), which
  // draws the same model on a plain 2D canvas — the stage is never
  // left empty just because the GPU path is. There is deliberately
  // still no photo fallback. The fallback can also be forced up front
  // via the localStorage switch (see TruckFallback2D).
  const [useFallback, setUseFallback] = useState<boolean>(() => fallbackForced());

  useEffect(() => {
    if (useFallback) return;
    const mount = mountRef.current;
    if (!mount) return;
    let disposed = false;
    let raf = 0;
    let renderer: THREE.WebGLRenderer | null = null;

    const fail = () => {
      if (!disposed) setUseFallback(true);
    };

    // Context creation is attempted with three attribute sets, from
    // the nicest to the least demanding: some webviews refuse the
    // high-performance / antialiased context but happily create a
    // plain or low-power one. Only when every attempt throws is WebGL
    // declared unavailable on this device.
    const contextAttempts: THREE.WebGLRendererParameters[] = [
      { antialias: true, alpha: true, stencil: false, powerPreference: "high-performance" },
      { alpha: true, stencil: false },
      { alpha: true, stencil: false, antialias: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: false },
    ];
    for (const params of contextAttempts) {
      try {
        renderer = new THREE.WebGLRenderer(params);
        break;
      } catch (err) {
        console.error("Truck3D: WebGL context attempt failed:", params, err);
      }
    }
    if (!renderer) {
      fail();
      return;
    }
    // Adaptive resolution: start at a plain 1.0 pixel ratio so the
    // first frame renders fast on any device, then step the ratio up
    // toward the display's (capped at 1.25) while frames stay cheap —
    // and step it back down if frames get expensive (see the render
    // loop). A fixed high ratio on a weak GPU or a software-rendered
    // webview makes each frame so slow that the main thread saturates
    // and the truck effectively never turns on; adapting keeps it
    // alive at whatever quality the device can sustain.
    const maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
    let pixelRatio = Math.min(window.devicePixelRatio || 1, 1);
    renderer.setPixelRatio(pixelRatio);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.touchAction = "none";
    mount.appendChild(renderer.domElement);
    renderer.domElement.addEventListener("webglcontextlost", fail);

    const scene = new THREE.Scene();
    scene.background = null;

    // Environment reflections, best path first: the PMREM room gives
    // the nicest studio reflections; if that GPU path throws, fall
    // back to the tiny gradient environment; if even that fails, the
    // truck still renders under its lights. Nothing inside this
    // effect may throw — an uncaught effect error unmounts the whole
    // page (the white-screen bug).
    const pmrem = new THREE.PMREMGenerator(renderer);
    try {
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    } catch (err) {
      console.error("Truck3D: PMREM environment failed, using gradient environment:", err);
      scene.environment = gradientEnvironment();
    }

    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 300);

    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(6, 10, 7);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xbfd4ff, 0.75);
    fill.position.set(-7, 4, -5);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffffff, 1.15);
    rim.position.set(-4, 6, -9);
    scene.add(rim);

    // Centre pivot: yaw group -> pitch group -> model offset so the
    // tractor's own centre sits at the origin and it tumbles in place.
    const yawGroup = new THREE.Group();
    const pitchGroup = new THREE.Group();
    yawGroup.add(pitchGroup);
    scene.add(yawGroup);

    // Soft contact shadow + warm orange underglow: two transparent
    // gradient pools on the ground that turn with the truck's heading
    // and fade as it tips over.
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: glowTexture("rgba(255,116,32,0.55)", "rgba(255,90,20,0.18)"),
        transparent: true,
        depthWrite: false,
        opacity: 0.42,
      }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.renderOrder = 1;
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: glowTexture("rgba(2,6,14,0.88)", "rgba(2,6,14,0.38)"),
        transparent: true,
        depthWrite: false,
        opacity: 0.42,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.renderOrder = 2;
    yawGroup.add(glow);
    yawGroup.add(shadow);

    let corners: THREE.Vector3[] = [];
    let groundY = -2;
    let dist = 14;
    let targetDist = 14;
    let modelReady = false;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let targetYaw = 0.62;
    let targetPitch = 0;
    let yaw = targetYaw;
    let pitch = 0;
    // The idle turntable is already "warm" at mount, so the truck is
    // slowly turning from the very first frame it renders — it reads
    // as ON the moment the site opens, not only after a 3 s wait. Any
    // real steering input stamps lastMoveAt with the current time and
    // pauses the drift for 3 s as before.
    let lastMoveAt = performance.now() - 4000;

    // Steering, path 1: plain mouse movement anywhere in the window —
    // no press, no need for the pointer to be over the canvas.
    let dragging = false;
    let hoverX: number | null = null;
    let hoverY: number | null = null;
    const onWindowMove = (e: PointerEvent) => {
      if (e.pointerType === "touch" || dragging) return;
      if (hoverX === null || hoverY === null) {
        hoverX = e.clientX;
        hoverY = e.clientY;
        return;
      }
      const dx = e.clientX - hoverX;
      const dy = e.clientY - hoverY;
      hoverX = e.clientX;
      hoverY = e.clientY;
      targetYaw += dx * 0.009;
      targetPitch += dy * 0.009;
      lastMoveAt = performance.now();
    };
    window.addEventListener("pointermove", onWindowMove, { passive: true });

    // Steering, path 2: drag on the viewer itself (mouse or touch) with
    // pointer capture, so a drag keeps steering even if the pointer
    // slips off the canvas mid-gesture.
    let dragX = 0;
    let dragY = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      dragX = e.clientX;
      dragY = e.clientY;
      mount.setPointerCapture?.(e.pointerId);
      lastMoveAt = performance.now();
    };
    const onDragMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - dragX;
      const dy = e.clientY - dragY;
      dragX = e.clientX;
      dragY = e.clientY;
      targetYaw += dx * 0.011;
      targetPitch += dy * 0.011;
      lastMoveAt = performance.now();
    };
    const onUp = () => {
      dragging = false;
    };
    mount.addEventListener("pointerdown", onDown);
    mount.addEventListener("pointermove", onDragMove);
    mount.addEventListener("pointerup", onUp);
    mount.addEventListener("pointercancel", onUp);

    const onKey = (e: KeyboardEvent) => {
      const step = 0.22;
      if (e.key === "ArrowLeft") targetYaw -= step;
      else if (e.key === "ArrowRight") targetYaw += step;
      else if (e.key === "ArrowUp") targetPitch -= step;
      else if (e.key === "ArrowDown") targetPitch += step;
      else return;
      e.preventDefault();
      lastMoveAt = performance.now();
    };
    mount.addEventListener("keydown", onKey);

    const fitDistance = (y: number, p: number): number => {
      if (corners.length === 0) return targetDist;
      const w = mount.clientWidth || 1;
      const h = mount.clientHeight || 1;
      const vFov = THREE.MathUtils.degToRad(camera.fov) / 2;
      const hFov = Math.atan(Math.tan(vFov) * (w / h));
      const euler = new THREE.Euler(p, y, 0, "YXZ");
      let need = 4;
      for (const c of corners) {
        const v = c.clone().applyEuler(euler);
        need = Math.max(need, v.z + Math.abs(v.x) / Math.tan(hFov), v.z + Math.abs(v.y) / Math.tan(vFov));
      }
      return need * 1.1;
    };

    const resize = () => {
      if (!renderer) return;
      const w = mount.clientWidth || 1;
      const h = mount.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    // Only spend GPU time while the viewer is actually on screen.
    let onScreen = true;
    const io = new IntersectionObserver(
      (entries) => {
        onScreen = entries.some((en) => en.isIntersecting);
      },
      { threshold: 0.02 },
    );
    io.observe(mount);

    // Frame watchdog: a GPU path can accept the context and load the
    // model yet still crawl — a frame every several seconds on a
    // capped software renderer — which to the visitor reads exactly
    // like "the 360 view doesn't work": the truck sits frozen. If the
    // model is ready and the stage is on screen but fewer than 2
    // frames complete in four consecutive 4 s windows, hand over to
    // the software fallback, which always moves. Deliberately patient
    // so a merely slow device never trips it: the audit's software
    // WebGL renderer completes frames far more often than this.
    let framesRendered = 0;
    let lastWatchdogFrames = 0;
    let stalledWindows = 0;
    const watchdog = window.setInterval(() => {
      if (disposed) return;
      if (!modelReady || framesRendered === 0 || !onScreen || document.hidden) {
        lastWatchdogFrames = framesRendered;
        stalledWindows = 0;
        return;
      }
      if (framesRendered - lastWatchdogFrames < 2) {
        stalledWindows += 1;
        if (stalledWindows >= 4) {
          console.error("Truck3D: WebGL frames stalled — switching to the software fallback.");
          fail();
        }
      } else {
        stalledWindows = 0;
      }
      lastWatchdogFrames = framesRendered;
    }, 4000);

    // Patient, self-retrying load. Each attempt gets 30 s; a failed or
    // timed-out attempt retries with backoff, up to 4 attempts, and
    // only when every attempt has failed does the viewer give up (via
    // fail()). A one-shot give-up is why the truck "never turned on"
    // on slow connections: the model was still on its way when the
    // viewer permanently abandoned it.
    const MAX_LOAD_ATTEMPTS = 4;
    let loadAttempt = 0;
    let attemptTimer = 0;
    let retryTimer = 0;

    const retryOrFail = () => {
      if (disposed || modelReady) return;
      window.clearTimeout(attemptTimer);
      if (loadAttempt >= MAX_LOAD_ATTEMPTS) {
        fail();
        return;
      }
      const delay = Math.min(1000 * 2 ** loadAttempt, 8000);
      retryTimer = window.setTimeout(tryLoad, delay);
    };

    const loader = new GLTFLoader();
    function tryLoad() {
      if (disposed || modelReady) return;
      loadAttempt += 1;
      attemptTimer = window.setTimeout(() => {
        if (!modelReady) {
          console.error(`Truck3D: model load attempt ${loadAttempt} timed out`);
          retryOrFail();
        }
      }, 30000);
      loader.load(
        truckGlbUrl,
        (gltf) => {
        if (disposed) return;
        try {
        const model = gltf.scene;
        // Bobtail, like the owner's truck: detach the trailer entirely
        // (removing it, not just hiding it, so the bounding box used for
        // centring and camera framing is the tractor's alone).
        const trailer = model.getObjectByName("trailer");
        if (trailer) trailer.removeFromParent();
        model.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              if (m instanceof THREE.MeshStandardMaterial) {
                m.envMapIntensity = 1.15;
              }
            }
          }
        });
        void repairModelTextures(model);
        const box = new THREE.Box3().setFromObject(model);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        model.position.sub(center);
        pitchGroup.add(model);
        const hx = size.x / 2;
        const hy = size.y / 2;
        const hz = size.z / 2;
        corners = [];
        for (const sx of [-1, 1])
          for (const sy of [-1, 1])
            for (const sz of [-1, 1]) corners.push(new THREE.Vector3(sx * hx, sy * hy, sz * hz));
        groundY = -hy - 0.03;
        glow.position.y = groundY;
        shadow.position.y = groundY + 0.012;
        glow.scale.set(size.z * 1.08, size.x * 1.45, 1);
        shadow.scale.set(size.z * 1.0, size.x * 1.3, 1);
        dist = targetDist = fitDistance(yaw, pitch);
        modelReady = true;
        window.clearTimeout(attemptTimer);
        } catch (err) {
          console.error("Truck3D: model setup failed:", err);
          fail();
        }
        },
        undefined,
        (err) => {
          console.error(`Truck3D: model load attempt ${loadAttempt} failed:`, err);
          retryOrFail();
        },
      );
    }
    tryLoad();

    let lastT = performance.now();
    let frameAvgMs = 16;
    let nextDprCheck = performance.now() + 1200;
    const loop = (now: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(loop);
      if (!onScreen || document.hidden) {
        lastT = now;
        return;
      }
      const dt = Math.min((now - lastT) / 1000, 0.05);
      lastT = now;
      // Adaptive resolution (see renderer setup): track the real frame
      // cost and trade pixels for smoothness in either direction.
      frameAvgMs = frameAvgMs * 0.92 + dt * 1000 * 0.08;
      if (renderer && now >= nextDprCheck) {
        if (frameAvgMs > 40 && pixelRatio > 0.6) {
          pixelRatio = Math.max(0.6, pixelRatio - 0.25);
          renderer.setPixelRatio(pixelRatio);
          resize();
          nextDprCheck = now + 1500;
        } else if (frameAvgMs < 14 && pixelRatio < maxPixelRatio) {
          pixelRatio = Math.min(maxPixelRatio, pixelRatio + 0.25);
          renderer.setPixelRatio(pixelRatio);
          resize();
          nextDprCheck = now + 1500;
        }
      }
      // Idle turntable: the truck slowly keeps turning from the first
      // frame and resumes a few seconds after any steering, so it is
      // visibly alive; any steering input takes over instantly.
      if (!reduced && now - lastMoveAt > 3000) {
        targetYaw += dt * 0.25;
      }
      const ease = 1 - Math.exp(-dt * 7);
      yaw += (targetYaw - yaw) * ease;
      pitch += (targetPitch - pitch) * ease;
      yawGroup.rotation.y = yaw;
      pitchGroup.rotation.x = pitch;
      targetDist = fitDistance(yaw, pitch);
      dist += (targetDist - dist) * (1 - Math.exp(-dt * 5));
      const dir = new THREE.Vector3(0, 0.3, 1).normalize();
      camera.position.copy(dir.multiplyScalar(dist));
      camera.lookAt(0, 0, 0);
      const tip = Math.abs(Math.sin(pitch));
      (shadow.material as THREE.MeshBasicMaterial).opacity = 0.42 * (1 - 0.72 * tip);
      (glow.material as THREE.MeshBasicMaterial).opacity = 0.42 * (1 - 0.6 * tip);
      try {
        renderer?.render(scene, camera);
        framesRendered += 1;
      } catch (err) {
        // A render throw (e.g. the GPU context dying mid-session) must
        // degrade to the empty stage via fail(), never escape the loop.
        console.error("Truck3D: render failed:", err);
        fail();
      }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.clearInterval(watchdog);
      window.clearTimeout(attemptTimer);
      window.clearTimeout(retryTimer);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onWindowMove);
      mount.removeEventListener("pointerdown", onDown);
      mount.removeEventListener("pointermove", onDragMove);
      mount.removeEventListener("pointerup", onUp);
      mount.removeEventListener("pointercancel", onUp);
      mount.removeEventListener("keydown", onKey);
      renderer?.domElement.removeEventListener("webglcontextlost", fail);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m instanceof THREE.MeshStandardMaterial) {
              m.map?.dispose();
              m.normalMap?.dispose();
              m.metalnessMap?.dispose();
              m.roughnessMap?.dispose();
            }
            m.dispose();
          }
        }
      });
      pmrem.dispose();
      renderer?.dispose();
      if (renderer && mount.contains(renderer.domElement)) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [useFallback]);

  return (
    <section
      aria-label="RoadxSolutions black semi truck — a real 3D model that turns and tips a full 360 degrees in real time as you move your mouse over it"
      className={SECTION_CLASS}
    >
      <div className={STAGE_CLASS}>
        {useFallback ? (
          <TruckFallback2D />
        ) : (
          <div
            ref={mountRef}
            tabIndex={0}
            className="absolute inset-0 h-full w-full cursor-grab outline-none [touch-action:none] active:cursor-grabbing"
          />
        )}
      </div>
    </section>
  );
}
