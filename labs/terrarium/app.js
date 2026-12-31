import { createRegistry } from './engine/registry.js';
import { createGrid, createSeededRng } from './engine/grid.js';
import { stepWorld } from './engine/step.js';
import { empty } from './engine/elements/empty.js';
import { stone } from './engine/elements/stone.js';
import { sand } from './engine/elements/sand.js';
import { water } from './engine/elements/water.js';
import { soil } from './engine/elements/soil.js';
import { seed } from './engine/elements/seed.js';
import { sprout } from './engine/elements/sprout.js';
import { renderGridToPixels } from './render.js';

export const WIDTH = 96;
export const HEIGHT = 64;

export function createStarterRegistry() {
  return createRegistry([empty, stone, sand, water, soil, seed, sprout]);
}

export function seedStarterJar(grid, registry) {
  grid.clear();
  const id = (name) => registry.byName(name).id;
  const stoneId = id('stone');
  const sandId = id('sand');
  const waterId = id('water');
  const soilId = id('soil');
  const seedId = id('seed');
  for (let x = 0; x < grid.width; x++) {
    for (let y = 58; y < grid.height; y++) grid.set(x, y, stoneId, 0);
    for (let y = 54; y <= 57; y++) grid.set(x, y, sandId, 0);
  }
  for (const x of [10, 30, 50, 70, 85]) grid.set(x, 57, stoneId, 0);
  const surface = (x) => (x >= 68 && x <= 84 ? 47 : x >= 48 ? 45 : 44);
  for (let x = 0; x < grid.width; x++) {
    for (let y = surface(x); y <= 53; y++) grid.set(x, y, soilId, 0);
  }
  for (let x = 70; x <= 82; x++) grid.set(x, surface(x) - 1, waterId, 0);
  for (const x of [8, 20, 35, 55, 90]) grid.set(x, surface(x) - 1, seedId, 0);
}

export function createTerrariumState() {
  return {
    registry: createStarterRegistry(),
    grid: createGrid(WIDTH, HEIGHT),
    rng: createSeededRng(123456789),
    tick: 0,
    paused: false,
    tool: 'sand',
    brush: 0,
  };
}

export function initTerrarium(doc = document, win = window) {
  const state = createTerrariumState();
  seedStarterJar(state.grid, state.registry);
  const canvas = doc.getElementById('terrarium');
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(WIDTH, HEIGHT);
  const prefersReducedMotion = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  state.paused = prefersReducedMotion;
  let painting = false;

  function draw() {
    renderGridToPixels(state.grid, state.registry, image.data);
    ctx.putImageData(image, 0, 0);
  }
  function syncTools() {
    for (const button of doc.querySelectorAll('[data-tool]')) {
      button.setAttribute('aria-pressed', button.dataset.tool === state.tool ? 'true' : 'false');
    }
  }
  function syncBrush() {
    for (const button of doc.querySelectorAll('[data-brush]')) {
      button.setAttribute('aria-pressed', Number(button.dataset.brush) === state.brush ? 'true' : 'false');
    }
  }
  function syncPause() {
    const pauseButton = doc.getElementById('pause');
    pauseButton.setAttribute('aria-pressed', state.paused ? 'true' : 'false');
    pauseButton.textContent = state.paused ? 'Resume' : 'Pause';
  }
  function paintAt(event) {
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * WIDTH);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * HEIGHT);
    if (!state.grid.inBounds(x, y)) return;
    const id = state.tool === 'erase' ? 0 : state.registry.byName(state.tool).id;
    const brush = state.brush;
    for (let dy = -brush; dy <= brush; dy++) {
      for (let dx = -brush; dx <= brush; dx++) {
        if (dx * dx + dy * dy <= brush * brush && state.grid.inBounds(x + dx, y + dy)) {
          state.grid.set(x + dx, y + dy, id, 0);
        }
      }
    }
    draw();
  }
  function frame() {
    if (!state.paused) {
      state.tick = stepWorld(state.grid, state.registry, state.rng, { tick: state.tick });
      draw();
    }
    win.requestAnimationFrame(frame);
  }
  canvas.addEventListener('pointerdown', (event) => {
    painting = true;
    canvas.setPointerCapture(event.pointerId);
    paintAt(event);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (painting) paintAt(event);
  });
  canvas.addEventListener('pointerup', () => { painting = false; });
  canvas.addEventListener('pointercancel', () => { painting = false; });
  for (const button of doc.querySelectorAll('[data-tool]')) {
    button.addEventListener('click', () => { state.tool = button.dataset.tool; syncTools(); });
  }
  for (const button of doc.querySelectorAll('[data-brush]')) {
    button.addEventListener('click', () => { state.brush = Number(button.dataset.brush); syncBrush(); });
  }
  doc.getElementById('pause').addEventListener('click', () => { state.paused = !state.paused; syncPause(); });
  syncTools();
  syncBrush();
  syncPause();
  doc.getElementById('step').addEventListener('click', () => {
    state.tick = stepWorld(state.grid, state.registry, state.rng, { tick: state.tick });
    draw();
  });
  doc.getElementById('clear').addEventListener('click', () => { state.grid.clear(); draw(); });
  doc.getElementById('reset').addEventListener('click', () => { seedStarterJar(state.grid, state.registry); state.tick = 0; draw(); });
  draw();
  win.requestAnimationFrame(frame);
  return state;
}

if (typeof document !== 'undefined') {
  initTerrarium();
}
