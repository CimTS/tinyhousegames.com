// Mid-run save and resume. One slot in localStorage; the state is plain JSON.
import { THREATS } from "./threats.js";
import { UNIT_TYPES } from "./units.js";
import { UPGRADE_BY_ID } from "./upgrades.js";

export const SAVE_VERSION = 2;
const KEY = "dronesweeper_save";

export function saveRun(state) {
  try {
    if (state.status === "lost" || state.runComplete) { localStorage.removeItem(KEY); return; }
    localStorage.setItem(KEY, JSON.stringify({ v: SAVE_VERSION, savedAt: Date.now(), state }));
  } catch { /* storage full or blocked: the run is still playable */ }
}

const knownId = (table, id) => typeof id === "string" && Object.hasOwn(table, id);

function playableBoard(board) {
  return Number.isInteger(board?.size) && board.size > 0 &&
    Array.isArray(board.cells) && board.cells.length === board.size ** 2 &&
    board.cells.every((cell, i) => cell?.index === i && (cell.threat == null || knownId(THREATS, cell.threat))) &&
    board.cells[board.exit]?.exit === true;
}

const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);

export function loadRun() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY));
    const s = data?.state;
    if (data?.v !== SAVE_VERSION || !playableBoard(s?.board)) return null;
    if (!["playing", "won"].includes(s.status) || s.runComplete || !isRecord(s.metrics)) return null;
    if (!Number.isInteger(s.floor) || s.floor < 1 || !Number.isInteger(s.turn) || s.turn < 1 ||
        !Number.isInteger(s.maxTurns) || s.maxTurns < 1 || !Number.isFinite(s.seed)) return null;
    if (s.daily && s.date != null && typeof s.date !== "string") return null;
    if (!Array.isArray(s.units) || !s.units.length ||
        !s.units.every(unit => unit && knownId(UNIT_TYPES, unit.id) && Array.isArray(unit.actions) &&
          Number.isInteger(unit.pos) && s.board.cells[unit.pos] &&
          Number.isFinite(unit.hp) && Number.isFinite(unit.maxHp) && unit.maxHp > 0 &&
          typeof unit.alive === "boolean" && Number.isInteger(unit.maxMoves) && unit.maxMoves >= 1)) return null;
    const run = s.run;
    if (!Array.isArray(run?.roster) || run.roster.length > 4 || !run.roster.every(id => knownId(UNIT_TYPES, id))) return null;
    if (!Array.isArray(run.upgrades) || !run.upgrades.every(id => knownId(UPGRADE_BY_ID, id))) return null;
    if (!isRecord(run.mods) || !isRecord(run.stats)) return null;
    return s;
  } catch {
    return null;
  }
}

export function hasSave() { return loadRun() !== null; }

export function clearRun() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
