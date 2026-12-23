// Entry point: creates the renderer, camera, scene scenery and every game
// system, wires the menu buttons and runs the fixed-timestep render loop.

import { buildWorld } from './world.js';
import { Track } from './track.js';
import { ParticleSystem } from './particles.js';
import { AudioEngine } from './audio.js';
import { Input } from './input.js';
import { ItemSystem } from './items.js';
import { Hud } from './hud.js';
import { Race } from './race.js';

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.3, 2600);

const world = buildWorld(scene, renderer);
const track = new Track(scene);
const particles = new ParticleSystem(scene);
const audio = new AudioEngine();
const input = new Input();
const items = new ItemSystem({ scene, track, particles });
const hud = new Hud(track);
const race = new Race({ scene, camera, track, input, audio, particles, items, hud });

if (!race.shot) race._menuCamera(10);

// Expose the live systems for debugging and automated screenshot capture.
globalThis.__apex = { race, track, items, hud, world, renderer, scene, camera };

const btnStart = document.getElementById('btn-start');
btnStart.addEventListener('click', () => {
  audio.start();
  race.startRace();
});

const btnAgain = document.getElementById('btn-again');
btnAgain.addEventListener('click', () => {
  audio.start();
  race.startRace();
});

window.addEventListener('pointerdown', () => audio.start(), { once: true });
window.addEventListener('keydown', () => audio.start(), { once: true });

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
});

let last = performance.now();
let elapsed = 0;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.0001, (now - last) / 1000));
  last = now;
  elapsed += dt;

  race.update(dt, elapsed);
  world.update(dt, elapsed);
  renderer.render(scene, camera);
  input.endFrame();

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
