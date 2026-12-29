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

export function createTerrariumState() {
  return {
    registry: createStarterRegistry(),
    grid: createGrid(WIDTH, HEIGHT),
    rng: createSeededRng(123456789),
    tick: 0,
    paused: false,
    tool: 'sand',
  };
}

export function initTerrarium(doc = document, win = window) {
  const state = createTerrariumState();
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
  function paintAt(event) {
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * WIDTH);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * HEIGHT);
    if (!state.grid.inBounds(x, y)) return;
    const id = state.tool === 'erase' ? 0 : state.registry.byName(state.tool).id;
    state.grid.set(x, y, id, 0);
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
    button.addEventListener('click', () => { state.tool = button.dataset.tool; });
  }
  doc.getElementById('pause').addEventListener('click', () => { state.paused = !state.paused; });
  doc.getElementById('step').addEventListener('click', () => {
    state.tick = stepWorld(state.grid, state.registry, state.rng, { tick: state.tick });
    draw();
  });
  doc.getElementById('clear').addEventListener('click', () => { state.grid.clear(); draw(); });
  draw();
  win.requestAnimationFrame(frame);
  return state;
}

if (typeof document !== 'undefined') {
  initTerrarium();
}
