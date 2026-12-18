// An interactive longsword, modelled entirely in code with Three.js.
// Drag sideways to turn it, up/down to roll it, click for a flourish.

import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const stage = document.getElementById("sword-stage");
const canvas = document.getElementById("sword-canvas");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Renderer, scene, camera ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
} catch {
  stage.classList.add("is-unsupported");
}

if (renderer) init();

function init() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 2, 0.1, 100);

  // Studio reflections for the metal
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(3, 4, 5);
  const rim = new THREE.DirectionalLight(0x5b7bff, 2.4); // blueprint-blue rim light
  rim.position.set(-4, 1.5, -3);
  const glint = new THREE.PointLight(0xffffff, 0, 1.4, 2);
  scene.add(key, rim, glint);

  // ---------- Materials ----------
  const steel = new THREE.MeshPhysicalMaterial({
    color: 0xdfe4ec, metalness: 1, roughness: 0.14, clearcoat: 0.4, clearcoatRoughness: 0.08,
  });
  const fullerSteel = new THREE.MeshPhysicalMaterial({ color: 0xaab2c0, metalness: 1, roughness: 0.32 });
  const brass = new THREE.MeshPhysicalMaterial({ color: 0xc9a25e, metalness: 1, roughness: 0.26, clearcoat: 0.2 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x3b2417, roughness: 0.82, metalness: 0 });
  const leatherCore = new THREE.MeshStandardMaterial({ color: 0x2a190f, roughness: 0.9, metalness: 0 });

  // ---------- Blade ----------
  const BLADE_LEN = 3.3;
  const BLADE_W = 0.2;
  const BLADE_T = 0.034;

  // Width and thickness along the blade (s = 0 at the guard, 1 at the tip)
  function bladeWidth(s) {
    let w = BLADE_W * (1 - 0.2 * s);
    const taper = 0.8;
    if (s > taper) {
      const k = (s - taper) / (1 - taper);
      w *= Math.pow(Math.cos((k * Math.PI) / 2), 0.85);
    }
    return Math.max(w, 0);
  }
  function bladeThick(s, w) {
    return Math.max(BLADE_T * (1 - 0.45 * s) * Math.min(1, w / (BLADE_W * 0.35)), 0.0005);
  }

  // Hexagonal cross-section: sharp edges, bevels, flat centre
  function section(w, t) {
    return [[-w, 0], [-w * 0.42, t], [w * 0.42, t], [w, 0], [w * 0.42, -t], [-w * 0.42, -t]];
  }

  function bladeGeometry(segments = 90) {
    const rings = [];
    for (let i = 0; i <= segments; i++) {
      const s = i / segments;
      const w = bladeWidth(s);
      const t = bladeThick(s, w);
      rings.push(section(w, t).map(([x, z]) => new THREE.Vector3(x, s * BLADE_LEN, z)));
    }
    const pos = [];
    const tri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let i = 0; i < segments; i++) {
      const r0 = rings[i], r1 = rings[i + 1];
      for (let j = 0; j < 6; j++) {
        const j2 = (j + 1) % 6;
        tri(r0[j], r0[j2], r1[j2]);
        tri(r0[j], r1[j2], r1[j]);
      }
    }
    const base = rings[0]; // cap at the guard end
    for (let j = 1; j < 5; j++) tri(base[0], base[j + 1], base[j]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }

  // The fuller: a darker, satin channel down the flat of the blade (both faces)
  function fullerGeometry(side, segments = 60) {
    const s0 = 0.03, s1 = 0.64;
    const pos = [];
    const pt = (s, u) => {
      const w = bladeWidth(s);
      const t = bladeThick(s, w);
      const half = 0.17 * w * (s > s1 - 0.08 ? (s1 - s) / 0.08 : 1);
      return new THREE.Vector3(u * half, s * BLADE_LEN, side * (t + 0.0007));
    };
    for (let i = 0; i < segments; i++) {
      const a = s0 + ((s1 - s0) * i) / segments;
      const b = s0 + ((s1 - s0) * (i + 1)) / segments;
      const p = [pt(a, -1), pt(a, 1), pt(b, 1), pt(b, -1)];
      const order = side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
      for (const k of order) pos.push(p[k].x, p[k].y, p[k].z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }

  const sword = new THREE.Group();
  sword.add(new THREE.Mesh(bladeGeometry(), steel));
  sword.add(new THREE.Mesh(fullerGeometry(1), fullerSteel));
  sword.add(new THREE.Mesh(fullerGeometry(-1), fullerSteel));

  // ---------- Crossguard ----------
  const guardCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.62, 0.1, 0),
    new THREE.Vector3(-0.32, 0.005, 0),
    new THREE.Vector3(0, -0.02, 0),
    new THREE.Vector3(0.32, 0.005, 0),
    new THREE.Vector3(0.62, 0.1, 0),
  ]);
  const guard = new THREE.Mesh(new THREE.TubeGeometry(guardCurve, 80, 0.042, 20), brass);
  guard.position.y = -0.04;
  sword.add(guard);
  const block = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.13, 0.11, 4, 0.03), brass);
  block.position.y = -0.04;
  sword.add(block);
  for (const x of [-1, 1]) {
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.068, 32, 24), brass);
    finial.position.set(0.63 * x, 0.06, 0);
    sword.add(finial);
  }

  // ---------- Grip: leather wrap over a core, with brass ferrules ----------
  const GRIP_TOP = -0.13, GRIP_LEN = 0.86;
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.056, GRIP_LEN, 32), leatherCore);
  core.position.y = GRIP_TOP - GRIP_LEN / 2;
  sword.add(core);
  const wrapCount = 17;
  const wrapGeo = new THREE.TorusGeometry(0.054, 0.013, 10, 40);
  for (let i = 0; i < wrapCount; i++) {
    const ring = new THREE.Mesh(wrapGeo, leather);
    ring.rotation.x = Math.PI / 2;
    ring.rotation.y = 0.22; // slight angle reads as a spiral wrap
    ring.position.y = GRIP_TOP - 0.04 - (i * (GRIP_LEN - 0.08)) / (wrapCount - 1);
    sword.add(ring);
  }
  for (const y of [GRIP_TOP, GRIP_TOP - GRIP_LEN]) {
    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.05, 32), brass);
    ferrule.position.y = y;
    sword.add(ferrule);
  }

  // ---------- Pommel ----------
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.12, 48, 32), brass);
  pommel.scale.set(1, 0.82, 0.72);
  pommel.position.y = GRIP_TOP - GRIP_LEN - 0.1;
  sword.add(pommel);
  const peen = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.05, 20), brass);
  peen.position.y = pommel.position.y - 0.11;
  sword.add(peen);

  // Centre the sword on its middle so it turns around its balance point
  const bottom = peen.position.y - 0.03;
  const centre = (BLADE_LEN + bottom) / 2;
  sword.position.y = -centre;

  // Hierarchy: turntable (yaw/pitch) > tilt (lay it sideways) > roll (spin along the blade) > sword
  const roll = new THREE.Group();
  roll.add(sword);
  const tilt = new THREE.Group();
  tilt.rotation.z = -Math.PI / 2 + 0.16;
  tilt.add(roll);
  const turntable = new THREE.Group();
  turntable.add(tilt);
  scene.add(turntable);

  const swordLength = BLADE_LEN - bottom;

  // ---------- Sizing ----------
  function resize() {
    const { clientWidth: w, clientHeight: h } = stage;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    // Leave more air around the sword on narrow screens
    const margin = w < 600 ? 0.72 : 0.58;
    const fitWidth = (swordLength * margin) / (Math.tan(halfFov) * camera.aspect);
    camera.position.set(0, 0.15, Math.max(5.2, fitWidth));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  // ---------- Interaction ----------
  const state = {
    yaw: 0.25, roll: -0.35, pitch: 0,
    vYaw: 0, vRoll: 0,
    targetPitch: 0, pointerX: 0,
    dragging: false, lastX: 0, lastY: 0, moved: 0,
    lastInput: -Infinity,
    flourishStart: -1, flourishFrom: 0,
  };

  // On touch screens a vertical swipe must scroll the page, so touch only
  // turns the sword sideways and never captures the pointer.
  stage.addEventListener("pointerdown", (e) => {
    state.dragging = true;
    state.touch = e.pointerType !== "mouse";
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    state.moved = 0;
    state.vYaw = state.vRoll = 0;
    if (!state.touch) {
      stage.setPointerCapture(e.pointerId);
      stage.classList.add("is-dragging");
    }
  });
  stage.addEventListener("pointermove", (e) => {
    const rect = stage.getBoundingClientRect();
    if (e.pointerType === "mouse") {
      state.targetPitch = ((e.clientY - rect.top) / rect.height - 0.5) * 0.35;
      state.pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    }
    if (!state.dragging) return;
    const dx = e.clientX - state.lastX;
    const dy = e.clientY - state.lastY;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    state.moved += Math.abs(dx) + Math.abs(dy);
    state.vYaw = dx * 0.008;
    state.vRoll = state.touch ? 0 : dy * 0.012;
    state.yaw += state.vYaw;
    state.roll += state.vRoll;
    state.lastInput = performance.now();
  });
  const endDrag = (e) => {
    if (!state.dragging) return;
    state.dragging = false;
    stage.classList.remove("is-dragging");
    state.lastInput = performance.now();
    if (state.moved < 6 && e.type === "pointerup") flourish();
  };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);
  stage.addEventListener("pointerleave", () => { state.targetPitch = 0; state.pointerX = 0; });
  stage.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flourish(); }
    if (e.key === "ArrowLeft") { state.yaw -= 0.2; state.lastInput = performance.now(); }
    if (e.key === "ArrowRight") { state.yaw += 0.2; state.lastInput = performance.now(); }
  });

  function flourish() {
    if (state.flourishStart >= 0) return;
    state.flourishStart = performance.now();
    state.flourishFrom = state.roll;
    state.lastInput = performance.now();
  }

  // ---------- Render loop (only while visible) ----------
  const clock = new THREE.Clock();
  const tmp = new THREE.Vector3();
  let visible = false;
  let raf = 0;

  function frame() {
    raf = requestAnimationFrame(frame);
    const t = clock.getElapsedTime();
    const now = performance.now();
    const idle = now - state.lastInput > 2500;

    if (state.flourishStart >= 0) {
      const p = Math.min((now - state.flourishStart) / 950, 1);
      const ease = 1 - Math.pow(1 - p, 3);
      state.roll = state.flourishFrom + ease * Math.PI * 2;
      if (p >= 1) state.flourishStart = -1;
    } else if (!state.dragging) {
      // inertia after a drag, then a slow idle drift
      state.yaw += state.vYaw;
      state.roll += state.vRoll;
      state.vYaw *= 0.94;
      state.vRoll *= 0.94;
      if (idle && !reduceMotion) {
        state.roll += 0.0035;
        state.yaw += (Math.sin(t * 0.25) * 0.35 + state.pointerX * 0.15 - state.yaw) * 0.01;
      }
    }

    state.pitch += (state.targetPitch - state.pitch) * 0.06;
    turntable.rotation.set(state.pitch, state.yaw, 0);
    roll.rotation.y = state.roll;
    turntable.position.y = reduceMotion ? 0 : Math.sin(t * 1.1) * 0.05;

    // A glint that runs from the guard to the tip every few seconds
    const cycle = (t % 4.5) / 1.4;
    if (cycle < 1 && !reduceMotion) {
      tmp.set(0, cycle * BLADE_LEN, 0.25);
      sword.localToWorld(tmp);
      glint.position.copy(tmp);
      glint.intensity = Math.sin(cycle * Math.PI) * 7;
    } else {
      glint.intensity = 0;
    }

    renderer.render(scene, camera);
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !raf) {
      clock.getDelta();
      frame();
    } else if (!visible && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }).observe(stage);

  renderer.render(scene, camera);
  stage.classList.add("is-ready");
}
