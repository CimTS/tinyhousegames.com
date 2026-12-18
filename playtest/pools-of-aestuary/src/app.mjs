import { NAME, FOOTER } from './brand.mjs';
import { dailyLevel, getLevel, LEVEL_COUNT, utcDate } from './levels.mjs';
import { legalPieces, PHASES, shellRating, simulate, SPECIES } from './rules.mjs';
import { createSaveStore } from './saves.mjs';
import { solve } from './solver.mjs';

const $ = id => document.getElementById(id);
const ASSETS = new URL('../assets/kenney/', import.meta.url);
const DIRECTIONS = { N: 'north', E: 'east', S: 'south', W: 'west' };
const ARROWS = { N: '↑', E: '→', S: '↓', W: '←' };
const HABITATS = {
  crab: '<path d="M12 19V6m0 9C7 15 4 12 4 7c5 0 8 3 8 7m0-2c0-5 3-8 8-8 0 5-3 8-8 8m-5 8h10"/>',
  starfish: '<path d="m12 3 3 6 6 1-4.5 4.5 1 6.5-5.5-3-5.5 3 1-6.5L3 10l6-1z"/>',
  snail: '<path d="M4 17c0-5 3-10 8-10a5 5 0 0 1 0 10c-2 0-4-2-4-4a3 3 0 0 1 6 0c0 1-.7 2-1.5 2M4 17v2h16l-2-4"/>',
  anemone: '<path d="M8 20h8m-6-1-2-9-4-3m10 12 2-9 4-3m-8 9V4m3 8c1-4 4-5 4-9M9 12C8 8 5 7 5 3"/>',
};
const BEHAVIORS = {
  crab: 'Follows currents at Flood and Ebb. Shelters in kelp.',
  starfish: 'Follows currents at High. Settles on sand.',
  snail: 'Follows placed channels at Ebb. Looks for shells.',
  anemone: 'Rides a placed channel at Flood, then anchors. Looks for reef.',
};
const SHELL = '<svg aria-hidden="true" class="shell" viewBox="0 0 24 24"><path d="M5 15c-3-2-2-5 1-6 0-3 3-5 6-3 3-2 6 0 6 3 3 1 4 4 1 6l-5 4h-4z"/><path d="m8 10 3 6m1-7v7m4-6-3 6"/></svg>';
const CURRENT = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 12h15m-6-6 6 6-6 6"/></svg>';
const STILL = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 10h10M7 14h10"/></svg>';
const toolNames = ['stone', 'channel', 'erase'];
const toolButtons = toolNames.map(tool => $(`tool-${tool}`));
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const store = createSaveStore();

let saved = store.read();
let level;
let daily = false;
let layout = [];
let historyOfEdits = [];
let preview;
let step = 0;
let tool = 'stone';
let focusCell = 0;
let hintCell = -1;
let timer;
let watching = false;
let particles;
let sparkleRun = 0;

document.title = NAME;
for (const node of document.querySelectorAll('[data-brand]')) node.textContent = NAME;
for (const node of document.querySelectorAll('[data-footer]')) node.textContent = FOOTER;
document.querySelector('.brand').setAttribute('aria-label', `${NAME} home`);

function cellName(cell) {
  return `row ${Math.floor(cell / level.size) + 1}, column ${cell % level.size + 1}`;
}

function announce(message) {
  $('status-message').textContent = message;
}

function scoreText(moves) {
  return `${moves} ${moves === 1 ? 'piece' : 'pieces'}`;
}

function renderShells(id, count) {
  const element = $(id);
  element.innerHTML = SHELL.repeat(3);
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', `${count} out of 3 shells`);
  [...element.children].slice(0, count).forEach(shell => shell.classList.add('earned'));
}

function renderRecord() {
  const score = (daily ? saved.daily : saved.campaign)[level.id];
  $('record-text').textContent = score ? `Best ${scoreText(score.moves)} · Par ${level.par}` : `Par ${level.par} ${level.par === 1 ? 'piece' : 'pieces'}`;
  renderShells('record-shells', score ? shellRating(score.moves, level.par) : 0);
}

function renderBoard() {
  const board = $('board');
  const focused = board.contains(document.activeElement);
  const positions = preview.frames[step];
  board.dataset.phase = String(step);
  board.style.setProperty('--grid-size', level.size);
  board.classList.toggle('is-compact', level.size >= 5);

  const nodes = level.cells.map((pool, cell) => {
    if (!pool) {
      const rock = document.createElement('div');
      rock.className = 'dry-rock';
      rock.setAttribute('role', 'img');
      rock.setAttribute('aria-label', `Dry rock, ${cellName(cell)}`);
      return rock;
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pool';
    button.dataset.cell = cell;
    button.dataset.piece = layout[cell];
    button.tabIndex = cell === focusCell ? 0 : -1;

    const pieces = legalPieces(level, cell);
    const occupants = level.creatures.map((creature, index) => ({ ...creature, index }))
      .filter(({ index }) => positions[index] === cell);
    const current = layout[cell] === 'channel' ? pool.socket.channel : pool.current;
    const flow = current ? `${DIRECTIONS[current]} current` : 'still water';
    const labels = [`Pool, ${cellName(cell)}`, layout[cell] === 'stone' ? `blocked departure, ${flow}` : flow];
    if (pieces.length) {
      button.classList.add('is-socket');
      const options = pieces.map(piece => piece === 'channel' ? `${DIRECTIONS[pool.socket.channel]} channel` : piece);
      labels.push(`socket for ${options.join(' or ')}`);
    }
    button.setAttribute('aria-disabled', String(!pieces.length));
    if (layout[cell]) labels.push(`${layout[cell]} placed`);
    if (pool.habitat) {
      button.dataset.habitat = pool.habitat;
      labels.push(`${SPECIES[pool.habitat].habitat} habitat for ${SPECIES[pool.habitat].name.toLowerCase()}`);
      if (step === PHASES.length && occupants.some(({ kind }) => kind === pool.habitat)) button.classList.add('is-home');
    }
    if (occupants.length) labels.push(occupants.map(({ kind }) => SPECIES[kind].name).join(' and '));
    if (cell === hintCell) {
      button.classList.add('is-hint');
      labels.push('hint');
    }
    button.setAttribute('aria-label', labels.join(', '));
    button.title = labels.join(' · ');
    button.innerHTML =
      `<span aria-hidden="true" class="current" data-direction="${current ?? ''}">${current ? CURRENT : STILL}</span>` +
      (pieces.length ? `<span class="socket-icon" aria-hidden="true">${pieces.includes('stone') ? '<i class="hole"></i>' : ''}${pool.socket.channel ? ARROWS[pool.socket.channel] : ''}</span>` : '') +
      (pool.habitat ? `<span class="habitat-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${HABITATS[pool.habitat]}</svg></span>` : '') +
      (layout[cell] === 'stone' ? `<img class="piece-stone" alt="" src="${new URL('stone.png', ASSETS)}">` : '') +
      `<span aria-hidden="true" class="creatures${occupants.length > 1 ? ' is-shared' : ''}">${occupants.map(({ index, kind }) => `<img data-creature="${index}" alt="" src="${new URL(`${kind}.png`, ASSETS)}">`).join('')}</span>`;
    return button;
  });

  board.replaceChildren(...nodes);
  if (focused) board.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
}

function renderTools() {
  for (const [index, button] of toolButtons.entries()) {
    const name = toolNames[index];
    button.setAttribute('aria-pressed', String(tool === name));
    button.disabled = name !== 'erase' && !level.cells.some((_, cell) => legalPieces(level, cell).includes(name));
  }
  $('piece-count').textContent = `${scoreText(layout.filter(Boolean).length)} placed`;
  $('undo').disabled = historyOfEdits.length === 0;
}

function renderTide() {
  for (const beat of $('phases').children) {
    const beatNumber = Number(beat.dataset.step);
    beat.classList.toggle('is-past', beatNumber < step);
    if (beatNumber === step) beat.setAttribute('aria-current', 'step');
    else beat.removeAttribute('aria-current');
  }
  $('tide-play-label').textContent = watching ? 'Pause tide' : 'Watch tide';
  $('tide-play-icon').setAttribute('d', watching ? 'M4 3h2.6v10H4zM9.5 3h2.6v10H9.5z' : 'M5 3 13 8 5 13z');
  $('tide-step').disabled = watching || step >= PHASES.length;
  $('rewind').disabled = !step && !watching;
}

function renderSettings() {
  $('setting-sound').checked = saved.settings.sound;
  $('setting-motion').checked = saved.settings.reducedMotion;
  document.body.dataset.motion = saved.settings.reducedMotion ? 'reduce' : 'allow';
  const descriptions = {
    ready: 'Progress is stored on this device and shared across open tabs.',
    recovered: 'Progress recovered from the local backup.',
    memory: 'This browser is using a temporary save.',
    unreadable: 'The saved data could not be read. You can import a backup.',
  };
  $('save-status').textContent = descriptions[saved.status] ?? descriptions.ready;
}

function stopWatching() {
  clearTimeout(timer);
  watching = false;
}

function rewind() {
  stopWatching();
  step = 0;
  renderBoard();
  renderTide();
}

function loadLevel() {
  stopWatching();
  const params = new URLSearchParams(location.search);
  daily = params.has('daily');
  if (daily) {
    try {
      level = dailyLevel(params.get('daily') || utcDate());
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      level = dailyLevel();
    }
  } else {
    const requested = Number(params.get('level'));
    level = getLevel(Number.isInteger(requested) && requested >= 1 && requested <= LEVEL_COUNT ? requested : 1);
  }
  layout = level.cells.map(() => '');
  preview = simulate(level, layout);
  historyOfEdits = [];
  step = 0;
  hintCell = -1;
  tool = level.cells.some(pool => pool?.socket?.stone) ? 'stone' : 'channel';
  focusCell = level.cells.findIndex(pool => Boolean(pool?.socket));
  if (focusCell < 0) focusCell = level.cells.findIndex(Boolean);

  $('level-kicker').textContent = daily ? `Daily puzzle · ${level.id} UTC` : `Campaign · Level ${String(level.id).padStart(2, '0')} / ${LEVEL_COUNT}`;
  $('level-title').textContent = level.title;
  $('level-intro').textContent = level.intro;
  $('board-size').textContent = `${level.size} × ${level.size}`;
  $('previous-level').disabled = daily || level.id === 1;
  $('browse-next').disabled = daily || level.id === LEVEL_COUNT;
  for (const [id, active] of [['daily-open', daily], ['chart-open', !daily]]) {
    if (active) $(id).setAttribute('aria-current', daily ? 'page' : 'true');
    else $(id).removeAttribute('aria-current');
  }
  renderRecord();
  renderBoard();
  renderTools();
  renderTide();
  announce(daily ? 'Today’s tide is ready. Look for the habitat shape that matches each creature.' : 'Follow the arrows, then watch where the tide takes the creatures.');
}

function navigate(query) {
  if ($('success-dialog').open) $('success-dialog').close();
  history.pushState(null, '', query || location.pathname);
  loadLevel();
}

function updateLayout() {
  hintCell = -1;
  preview = simulate(level, layout);
  rewind();
  renderTools();
}

const sounds = {
  placement: new Audio(new URL('placement.ogg', ASSETS)),
  complete: new Audio(new URL('complete.ogg', ASSETS)),
};

for (const audio of Object.values(sounds)) audio.preload = 'none';

function playSound(name) {
  if (!saved.settings.sound) return;
  const audio = sounds[name];
  audio.volume = name === 'placement' ? .17 : .24;
  audio.currentTime = 0;
  audio.play().catch(() => {});
}

function place(cell) {
  const pieces = legalPieces(level, cell);
  if (!pieces.length) return;
  if (tool !== 'erase' && !pieces.includes(tool)) {
    announce(`This socket takes ${pieces.join(' or ')}.`);
    return;
  }
  const next = tool === 'erase' || layout[cell] === tool ? '' : tool;
  if (next === layout[cell]) return;
  historyOfEdits.push({ cell, before: layout[cell] });
  layout[cell] = next;
  updateLayout();
  const direction = next === 'channel' ? ` toward ${DIRECTIONS[level.cells[cell].socket.channel]}` : '';
  announce(next ? `${next === 'stone' ? 'Stone' : 'Channel'} placed${direction} at ${cellName(cell)}.` : `Piece removed from ${cellName(cell)}.`);
  playSound('placement');
}

function focusPool(cell) {
  const board = $('board');
  const previous = board.querySelector('[tabindex="0"]');
  const next = board.querySelector(`[data-cell="${cell}"]`);
  if (!next) return;
  if (previous) previous.tabIndex = -1;
  next.tabIndex = 0;
  focusCell = cell;
  next.focus({ preventScroll: true });
}

$('board').addEventListener('click', event => {
  const pool = event.target.closest('.pool');
  if (!pool) return;
  focusPool(Number(pool.dataset.cell));
  place(focusCell);
});

$('board').addEventListener('keydown', event => {
  const offsets = { ArrowUp: -level.size, ArrowDown: level.size, ArrowLeft: -1, ArrowRight: 1 };
  const delta = offsets[event.key];
  if (!delta) return;
  event.preventDefault();

  let candidate = Number(event.target.dataset.cell);
  if (!Number.isInteger(candidate)) return;
  while (true) {
    if (event.key === 'ArrowLeft' && candidate % level.size === 0) return;
    if (event.key === 'ArrowRight' && candidate % level.size === level.size - 1) return;
    candidate += delta;
    if (candidate < 0 || candidate >= level.cells.length) return;
    if (level.cells[candidate]) {
      focusPool(candidate);
      return;
    }
  }
});

for (const [index, button] of toolButtons.entries()) {
  button.addEventListener('click', () => {
    tool = toolNames[index];
    renderTools();
  });
}

$('undo').addEventListener('click', () => {
  const edit = historyOfEdits.pop();
  if (!edit) return;
  layout[edit.cell] = edit.before;
  updateLayout();
  announce(`Undid the edit at ${cellName(edit.cell)}.`);
});

$('hint').addEventListener('click', () => {
  const answer = solve(level, { from: layout });
  hintCell = answer.layout?.findIndex((piece, index) => piece !== layout[index]) ?? -1;
  if (hintCell < 0) {
    announce(answer.layout ? 'This layout works. Watch the tide carry everyone home.' : 'A route could not be found.');
    return;
  }
  rewind();
  const piece = answer.layout[hintCell];
  const action = piece ? `Place a ${piece}` : 'Erase the piece';
  announce(`Hint · ${action} at ${cellName(hintCell)}.`);
});

function clearSparkles() {
  sparkleRun++;
  particles?.destroy();
  particles = undefined;
}

async function celebrate() {
  if (saved.settings.reducedMotion || motion.matches || !window.tsParticles) return;
  const run = ++sparkleRun;
  try {
    const effect = await window.tsParticles.load({
      id: 'sparkles',
      options: {
        fullScreen: { enable: false },
        detectRetina: true,
        fpsLimit: 35,
        particles: {
          number: { value: 20 },
          color: { value: ['#be8738', '#467d71', '#ceb266'] },
          shape: { type: 'star' },
          size: { value: { min: 1.5, max: 4 } },
          opacity: { value: { min: .25, max: .8 } },
          move: { enable: true, speed: 1.2, direction: 'top', outModes: { default: 'destroy' } },
        },
      },
    });
    if (run !== sparkleRun) effect?.destroy();
    else {
      particles = effect;
      setTimeout(() => {
        if (run === sparkleRun) clearSparkles();
      }, 1700);
    }
  } catch {
    // Completion remains available when an effect cannot initialize.
  }
}

function finishTide() {
  stopWatching();
  renderTide();
  const final = preview.frames.at(-1);
  if (!preview.won) {
    const lost = level.creatures.filter(({ kind }, index) => level.cells[final[index]].habitat !== kind);
    const names = [...new Set(lost.map(({ kind }) => SPECIES[kind].name.toLowerCase()))];
    const remaining = `${lost.length} ${lost.length === 1 ? 'creature is' : 'creatures are'} still looking for a habitat`;
    announce(`Ebb · ${remaining} (${names.join(', ')}). Adjust the layout or rewind to look again.`);
    return;
  }

  const moves = layout.filter(Boolean).length;
  const par = level.par;
  const rating = shellRating(moves, par);
  renderShells('success-shells', rating);
  $('success-score').textContent = `${scoreText(moves)} used · Par ${par}`;
  $('next-level').innerHTML = daily || level.id === LEVEL_COUNT ? 'Tide Chart <span aria-hidden="true">↗</span>' : 'Next pool <span aria-hidden="true">→</span>';
  announce(`Ebb · Everyone found a home. ${rating} out of 3 shells.`);
  $('success-dialog').showModal();
  playSound('complete');
  celebrate();
  store.recordWin(daily ? 'daily' : 'campaign', level.id, { moves, par }).catch(() => {
    announce('Everyone found a home. This score could not be saved.');
  });
}

function showTravel(before, after) {
  if (saved.settings.reducedMotion || motion.matches) return;
  const board = $('board');
  for (const [index, from] of before.entries()) {
    const to = after[index];
    if (from === to) continue;
    const start = board.querySelector(`[data-cell="${from}"]`).getBoundingClientRect();
    const destination = board.querySelector(`[data-cell="${to}"]`);
    const end = destination.getBoundingClientRect();
    const sprite = destination.querySelector(`[data-creature="${index}"]`);
    if (!sprite.animate) continue;
    destination.classList.add('is-traveling');
    const animation = sprite.animate([
      { transform: `translate(${start.x - end.x}px, ${start.y - end.y}px)` },
      { transform: 'translate(0, 0)' },
    ], { duration: 265, easing: 'cubic-bezier(.22,.6,.3,1)' });
    animation.addEventListener('finish', () => destination.classList.remove('is-traveling'), { once: true });
  }
}

function advanceTide() {
  step++;
  const before = preview.frames[step - 1];
  const after = preview.frames[step];
  renderBoard();
  renderTide();
  showTravel(before, after);
  if (step === PHASES.length) {
    finishTide();
    return;
  }

  const moved = before.filter((cell, index) => cell !== after[index]).length;
  announce(`${PHASES[step - 1]} · ${moved ? `${moved} ${moved === 1 ? 'creature moves' : 'creatures move'}.` : 'The creatures stay in place.'}`);
  if (watching) timer = setTimeout(advanceTide, 540);
}

$('tide-play').addEventListener('click', () => {
  if (watching) {
    stopWatching();
    renderTide();
    announce('Tide paused. Watch or step to continue.');
    return;
  }
  if (step === PHASES.length) rewind();
  hintCell = -1;
  watching = true;
  advanceTide();
});
$('tide-step').addEventListener('click', () => {
  hintCell = -1;
  if (!watching && step < PHASES.length) advanceTide();
});
$('rewind').addEventListener('click', () => {
  hintCell = -1;
  rewind();
  announce('The tide is back at the starting pools.');
});

function openChart() {
  const buttons = [];
  for (let number = 1; number <= LEVEL_COUNT; number++) {
    const button = document.createElement('button');
    const score = saved.campaign[number];
    button.textContent = `${number}${score ? ' ✓' : ''}`;
    button.setAttribute('aria-label', `Level ${number}${score ? ', completed' : ''}`);
    if (score) button.classList.add('is-complete');
    if (!daily && number === level.id) button.setAttribute('aria-current', 'true');
    button.addEventListener('click', () => {
      $('chart-dialog').close();
      navigate(`?level=${number}`);
      $('level-title').focus({ preventScroll: true });
    });
    buttons.push(button);
  }
  $('chart-grid').replaceChildren(...buttons);
  $('chart-dialog').showModal();
}

$('chart-open').addEventListener('click', openChart);
$('daily-open').addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(`?daily=${utcDate()}`);
});
$('browse-next').addEventListener('click', () => navigate(`?level=${level.id + 1}`));
$('previous-level').addEventListener('click', () => navigate(`?level=${level.id - 1}`));
$('next-level').addEventListener('click', () => {
  if (daily || level.id === LEVEL_COUNT) {
    $('success-dialog').close();
    openChart();
  } else {
    navigate(`?level=${level.id + 1}`);
    $('tide-play').focus();
  }
});
$('success-dialog').addEventListener('close', clearSparkles);
window.addEventListener('popstate', () => {
  if ($('success-dialog').open) $('success-dialog').close();
  loadLevel();
});

$('species-guide').innerHTML = Object.entries(SPECIES).map(([kind, species]) =>
  `<li><img alt="" src="${new URL(`${kind}.png`, ASSETS)}"><div><strong>${species.name}</strong><p>${BEHAVIORS[kind]}</p></div><span class="guide-habitat" data-habitat="${kind}"><span class="habitat-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${HABITATS[kind]}</svg></span>${species.habitat}</span></li>`
).join('');
$('guide-open').addEventListener('click', () => $('guide-dialog').showModal());
$('settings-open').addEventListener('click', () => {
  renderSettings();
  $('settings-dialog').showModal();
});

function reportSaveError(error) {
  $('save-status').textContent = error.code === 'invalid-save'
    ? 'This file is incompatible or damaged. Choose an exported save.'
    : 'The save could not be updated. Try again or export a copy of your progress.';
}

for (const [id, key] of [['setting-sound', 'sound'], ['setting-motion', 'reducedMotion']]) {
  $(id).addEventListener('change', async event => {
    try {
      await store.setSetting(key, event.target.checked);
      if (key === 'sound' && saved.settings.sound) playSound('placement');
    } catch (error) {
      renderSettings();
      reportSaveError(error);
    }
  });
}

$('save-export').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([store.exportSave()], { type: 'application/json' }));
  const download = document.createElement('a');
  download.href = url;
  download.download = `tide-record-${utcDate()}.json`;
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('save-import').addEventListener('click', () => $('save-file').click());
$('save-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    await store.importSave(await file.text());
    $('save-status').textContent = 'Save imported. Your best results are preserved.';
  } catch (error) {
    reportSaveError(error);
  }
});
$('reset-open').addEventListener('click', () => $('reset-dialog').showModal());
$('reset-confirm').addEventListener('click', async () => {
  try {
    await store.reset();
    $('reset-dialog').close();
    $('save-status').textContent = 'Progress reset.';
  } catch (error) {
    $('reset-dialog').close();
    reportSaveError(error);
  }
});

function renderOffline() {
  const label = $('offline-state');
  label.textContent = navigator.serviceWorker?.controller ? (navigator.onLine ? 'Ready offline' : 'Playing offline') : 'Local puzzle';
}

renderSettings();
loadLevel();
store.subscribe(snapshot => {
  const reset = snapshot.resetId !== saved.resetId;
  saved = snapshot;
  renderRecord();
  renderSettings();
  if (reset) announce('The saved tide record was reset.');
});
for (const event of ['online', 'offline']) addEventListener(event, renderOffline);
renderOffline();
navigator.serviceWorker?.addEventListener('controllerchange', renderOffline);
navigator.serviceWorker?.register('./sw.js', { updateViaCache: 'none' }).catch(() => {
  $('offline-state').textContent = 'Offline cache unavailable';
});
