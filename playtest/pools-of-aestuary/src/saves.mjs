const FORMAT = "pools-of-aestuary-save";
const VERSION = 1;
const MAX_SAVE_BYTES = 1024 * 1024;
const DEFAULT_SETTINGS = Object.freeze({ sound: false, reducedMotion: false });
const SETTING_NAMES = Object.keys(DEFAULT_SETTINGS);
const ORIGIN = Object.freeze({ clock: 0, writer: "" });

export const SAVE_KEYS = Object.freeze({
  primary: "aestuary:save",
  backup: "aestuary:save:backup",
  reset: "aestuary:save:reset",
  journal: "aestuary:save:writer:",
});

export class SaveError extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.name = "SaveError";
    this.code = code;
  }
}

function emptySave(epoch = ORIGIN) {
  return {
    format: FORMAT,
    version: VERSION,
    revision: epoch.clock,
    epoch,
    campaign: {},
    daily: {},
    settings: { ...DEFAULT_SETTINGS },
    settingStamps: { sound: ORIGIN, reducedMotion: ORIGIN },
  };
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function isStamp(value) {
  if (!isRecord(value) || !isCount(value.clock)) return false;
  if (value.clock === 0) return value.writer === "";
  return typeof value.writer === "string" && /^[a-z0-9-]{1,80}$/.test(value.writer);
}

function copyStamp({ clock, writer }) {
  return { clock, writer };
}

function newer(left, right) {
  return left.clock > right.clock || (left.clock === right.clock && left.writer > right.writer);
}

function sameStamp(left, right) {
  return left.clock === right.clock && left.writer === right.writer;
}

function isPuzzleId(kind, id) {
  if (kind === "campaign") return /^(?:[1-9]|[1-4][0-9]|50)$/.test(id);
  if (kind !== "daily" || !/^\d{4}-\d{2}-\d{2}$/.test(id)) return false;
  const date = new Date(`${id}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === id;
}

function isScore(value) {
  return isRecord(value) && isCount(value.moves) && isCount(value.par) && value.par <= value.moves;
}

function copyScore({ moves, par }) {
  return { moves, par };
}

function copyScores(scores) {
  return Object.fromEntries(Object.keys(scores).sort().map((id) => [id, copyScore(scores[id])]));
}

function parse(raw, validate) {
  if (typeof raw !== "string" || raw.length > MAX_SAVE_BYTES) return null;
  try {
    return validate(JSON.parse(raw));
  } catch {
    return null;
  }
}

function validateSave(value) {
  if (!isRecord(value) || value.format !== FORMAT || value.version !== VERSION) return null;
  if (!isCount(value.revision) || !isStamp(value.epoch) || value.epoch.clock > value.revision) return null;

  const clean = emptySave(copyStamp(value.epoch));
  clean.revision = value.revision;
  for (const kind of ["campaign", "daily"]) {
    if (!isRecord(value[kind])) return null;
    for (const [id, score] of Object.entries(value[kind])) {
      if (!isPuzzleId(kind, id) || !isScore(score)) return null;
      clean[kind][id] = copyScore(score);
    }
  }

  if (!isRecord(value.settings) || !isRecord(value.settingStamps)) return null;
  for (const name of SETTING_NAMES) {
    const stamp = value.settingStamps[name];
    if (typeof value.settings[name] !== "boolean" || !isStamp(stamp) || stamp.clock > value.revision) return null;
    clean.settings[name] = value.settings[name];
    clean.settingStamps[name] = copyStamp(stamp);
  }
  return clean;
}

function saveScore(scores, id, value) {
  const best = scores[id];
  if (best && (best.moves < value.moves || (best.moves === value.moves && best.par <= value.par))) return;
  scores[id] = copyScore(value);
}

function mergeSave(target, source) {
  target.revision = Math.max(target.revision, source.revision);
  for (const kind of ["campaign", "daily"]) {
    for (const [id, score] of Object.entries(source[kind])) saveScore(target[kind], id, score);
  }
  for (const name of SETTING_NAMES) {
    if (newer(source.settingStamps[name], target.settingStamps[name])) {
      target.settings[name] = source.settings[name];
      target.settingStamps[name] = source.settingStamps[name];
    }
  }
}

function load(storage, persistent) {
  const primaryRaw = storage.getItem(SAVE_KEYS.primary);
  const backupRaw = storage.getItem(SAVE_KEYS.backup);
  const resetRaw = storage.getItem(SAVE_KEYS.reset);
  const primary = parse(primaryRaw, validateSave);
  const backup = parse(backupRaw, validateSave);
  const reset = parse(resetRaw, (value) => isStamp(value) ? copyStamp(value) : null);
  const copies = [primary, backup].filter(Boolean);

  // Without Web Locks, a tab keeps its own copy so a simultaneous primary write cannot lose progress.
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key?.startsWith(SAVE_KEYS.journal)) continue;
    const copy = parse(storage.getItem(key), validateSave);
    if (copy) copies.push(copy);
  }

  let epoch = reset ?? ORIGIN;
  for (const copy of copies) {
    if (newer(copy.epoch, epoch)) epoch = copy.epoch;
  }
  const save = emptySave(epoch);
  for (const copy of copies) {
    if (sameStamp(copy.epoch, epoch)) mergeSave(save, copy);
  }

  let status = persistent ? "ready" : "memory";
  if (persistent && (!primary || !sameStamp(primary.epoch, epoch))) {
    if (copies.length || reset) status = "recovered";
    else if (primaryRaw !== null || backupRaw !== null || resetRaw !== null) status = "unreadable";
  }
  return { save, status };
}

function clearOldJournals(storage, epoch) {
  for (let index = storage.length - 1; index >= 0; index -= 1) {
    const key = storage.key(index);
    if (!key?.startsWith(SAVE_KEYS.journal)) continue;
    const copy = parse(storage.getItem(key), validateSave);
    if (copy && newer(epoch, copy.epoch)) storage.removeItem(key);
  }
}

function memoryStorage() {
  const items = new Map();
  return {
    get length() { return items.size; },
    key(index) { return Array.from(items.keys())[index] ?? null; },
    getItem(key) { return items.get(key) ?? null; },
    setItem(key, value) { items.set(key, value); },
  };
}

function openStorage(storage) {
  try {
    const candidate = storage === undefined ? globalThis.localStorage : storage;
    if (candidate) {
      candidate.getItem(SAVE_KEYS.primary);
      return { storage: candidate, persistent: true };
    }
  } catch {
    // Storage can be blocked by the browser's privacy settings.
  }
  return { storage: memoryStorage(), persistent: false };
}

function publicSnapshot({ save, status }) {
  return {
    version: save.version,
    revision: save.revision,
    resetId: `${save.epoch.clock}:${save.epoch.writer}`,
    status,
    campaign: copyScores(save.campaign),
    daily: copyScores(save.daily),
    settings: { ...save.settings },
  };
}

export function createSaveStore({
  storage: candidate,
  events = globalThis,
  locks = globalThis.navigator?.locks,
} = {}) {
  const { storage, persistent } = openStorage(candidate);
  const writer = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const hasLocks = typeof locks?.request === "function";
  const changes = new EventTarget();
  let current = load(storage, persistent);
  let signature = JSON.stringify(publicSnapshot(current));

  function notify(next) {
    current = next;
    const snapshot = publicSnapshot(current);
    const nextSignature = JSON.stringify(snapshot);
    if (nextSignature !== signature) {
      signature = nextSignature;
      changes.dispatchEvent(new Event("change"));
    }
    return snapshot;
  }

  function refresh() {
    return notify(load(storage, persistent));
  }

  events?.addEventListener?.("storage", (event) => {
    if (event.storageArea && event.storageArea !== storage) return;
    if (event.key === null || Object.values(SAVE_KEYS).includes(event.key) || event.key?.startsWith(SAVE_KEYS.journal)) {
      refresh();
    }
  });

  async function update(change, { reset = false } = {}) {
    const expectedEpoch = current.save.epoch;
    const write = () => {
      const latest = load(storage, persistent);
      if (!reset && !sameStamp(latest.save.epoch, expectedEpoch)) {
        notify(latest);
        throw new SaveError("reset-conflict", "Progress was reset in another tab. Try this action again.");
      }

      const clock = latest.save.revision + 1;
      if (!isCount(clock)) throw new SaveError("storage-error", "The save revision limit was reached.");
      const stamp = { clock, writer };
      const next = emptySave(reset ? stamp : latest.save.epoch);
      if (!reset) mergeSave(next, latest.save);
      next.revision = clock;
      change(next, stamp);
      const raw = JSON.stringify(next);
      if (raw.length > MAX_SAVE_BYTES) throw new SaveError("storage-error", "The save is too large for this browser.");

      const backup = reset ? raw : JSON.stringify(latest.save);
      const hasJournal = !hasLocks && persistent;
      if (hasJournal) {
        const { clock: epochClock, writer: epochWriter } = next.epoch;
        storage.setItem(`${SAVE_KEYS.journal}${epochClock}:${epochWriter}:${writer}`, raw);
      } else if (reset) {
        storage.setItem(SAVE_KEYS.reset, JSON.stringify(next.epoch));
      }

      try {
        if (reset && hasJournal) storage.setItem(SAVE_KEYS.reset, JSON.stringify(next.epoch));
        storage.setItem(SAVE_KEYS.backup, backup);
        storage.setItem(SAVE_KEYS.primary, raw);
        if (reset) clearOldJournals(storage, next.epoch);
      } catch (error) {
        // A successful journal or reset marker already committed the change.
        if (!hasJournal && !reset) throw error;
      }
      return refresh();
    };

    try {
      return hasLocks ? await locks.request(SAVE_KEYS.primary, write) : write();
    } catch (error) {
      if (error instanceof SaveError) throw error;
      throw new SaveError("storage-error", "The browser could not write the save. Check its storage settings or free space.", { cause: error });
    }
  }

  return {
    read: refresh,
    subscribe(listener) {
      const onChange = () => listener(publicSnapshot(current));
      changes.addEventListener("change", onChange);
      return () => changes.removeEventListener("change", onChange);
    },
    async recordWin(kind, id, score) {
      const key = String(id);
      if (!isPuzzleId(kind, key) || !isScore(score)) {
        throw new SaveError("invalid-score", "The puzzle score is invalid.");
      }
      const result = copyScore(score);
      return update((save) => saveScore(save[kind], key, result));
    },
    async setSetting(name, value) {
      if (!SETTING_NAMES.includes(name) || typeof value !== "boolean") {
        throw new SaveError("invalid-setting", "The preference is invalid.");
      }
      return update((save, stamp) => {
        save.settings[name] = value;
        save.settingStamps[name] = stamp;
      });
    },
    exportSave() {
      refresh();
      const pretty = `${JSON.stringify(current.save, null, 2)}\n`;
      return pretty.length <= MAX_SAVE_BYTES ? pretty : JSON.stringify(current.save);
    },
    async importSave(raw) {
      const imported = parse(raw, validateSave);
      if (!imported) throw new SaveError("invalid-save", "Choose a valid progress file from this version of the game.");
      return update((save, stamp) => {
        for (const kind of ["campaign", "daily"]) {
          for (const [id, score] of Object.entries(imported[kind])) saveScore(save[kind], id, score);
        }
        for (const name of SETTING_NAMES) {
          save.settings[name] = imported.settings[name];
          save.settingStamps[name] = stamp;
        }
      });
    },
    reset() {
      return update(() => {}, { reset: true });
    },
  };
}
