/* Slotchinko settings, saved best score and full-screen overlays. */
(() => {
  "use strict";
  const KEY = "slotchinko-save";
  const $ = id => document.getElementById(id);
  const read = () => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY));
      return v && typeof v === "object" && !Array.isArray(v) ? v : {};
    } catch {
      return {};
    }
  };
  const write = data => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      /* private mode: play on, unsaved */
    }
  };
  const num = n => Number(n).toLocaleString("en-US");

  /* One tile in the Collection or Loadout grids: an icon, a name, a line of text, and anything extra. */
  const Icons = window.SlotchinkoIcons;
  const tile = ({ classes, icon, name, desc, extra = "", after = "" }) =>
    `<li class="col-tile ${classes}"><span class="col-icon">${icon}</span>` +
    `<span><b>${name}</b><small>${desc}</small>${extra}</span>${after}</li>`;
  /* One titled section of those sheets. */
  const family = (icon, title, note, body) =>
    `<section class="col-family"><h3><span>${icon}</span>${title}${note}</h3>${body}</section>`;
  const small = text => `<small>${text}</small>`;
  const COL_LEAD =
    "Chips of one family form a set: 2 is Regular, 4 is VIP, 6 is Whale. Reach VIP and your run has a build. " +
    "Locked items open from milestones.";

  /* What Lou takes beyond coins when a rush is lost, keyed by the cut's "chips" (data.js RUSH.CUTS). */
  const RUSH_CUT = {
    0: "",
    1: " and your newest Chip",
    2: " and your two newest Chips",
    family: " and every Chip outside your biggest family"
  };
  // 2: bingo prizes. Everyone starts level, so earlier saves are cleared (John's call; Lou explains on the title).
  const SAVE_VERSION = 2,
    // what a cleared save keeps: how the player likes the game set up, and that they have done the tutorial
    KEPT = ["motion", "tips", "vibration", "coached", "tipsSeen"];
  const FRESH = () => ({
    v: SAVE_VERSION,
    best: 0,
    bestRound: 0,
    wins: 0,
    found: [],
    deckBest: {},
    setsFound: [],
    buildWins: {},
    hybridWins: 0,
    endless: { bestScore: 0, bestRound: 0, runs: 0, unlocked: [], feats: [] }
  });
  class Prefs {
    constructor() {
      const saved = read(),
        old = Object.keys(saved).length > 0 && saved.v !== SAVE_VERSION;
      // A save from before SAVE_VERSION starts over: progress goes, settings stay, and Lou says so once (showTitle).
      const kept = Object.fromEntries(KEPT.filter(k => k in saved).map(k => [k, saved[k]]));
      this.data = old ? { ...FRESH(), ...kept, wiped: true } : { ...FRESH(), ...saved };
      if (!this.data.endless || typeof this.data.endless !== "object" || Array.isArray(this.data.endless))
        this.data.endless = { bestScore: 0, bestRound: 0, runs: 0, unlocked: [], feats: [] };
      else this.data.endless = { bestScore: 0, bestRound: 0, runs: 0, unlocked: [], feats: [], ...this.data.endless };
      if (!this.data.buildWins || typeof this.data.buildWins !== "object" || Array.isArray(this.data.buildWins))
        this.data.buildWins = {};
      if (!Number.isFinite(this.data.hybridWins) || this.data.hybridWins < 0) this.data.hybridWins = 0;
      this.data.v = SAVE_VERSION;
      if (old) {
        try {
          localStorage.removeItem("slotchinko-run");
        } catch {
          /* private mode */
        }
        write(this.data);
      }
      const sys = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (this.data.motion === undefined) this.data.motion = sys ? "reduced" : "full";
      this.apply();
    }
    reducedMotion() {
      return this.data.motion === "reduced";
    }
    vibration() {
      return this.data.vibration !== false && !this.reducedMotion();
    }
    setReduced(on) {
      this.data.motion = on ? "reduced" : "full";
      this.apply();
      write(this.data);
    }
    /* Clear save data: best scores, wins, unlocks, Ascension and the Collection (motion preference kept). */
    reset() {
      const motion = this.data.motion;
      this.data = { ...FRESH(), motion };
      this.apply();
      write(this.data);
    }
    apply() {
      document.documentElement.classList.toggle("reduce-motion", this.reducedMotion());
      // The felt being worn (a bingo blackout prize) dresses the board: polish.css has one rule per felt.
      if (document.body) document.body.dataset.felt = this.felt() || "";
    }
    /* A rush won: the reward for that boss at that Ascension level. True the first time on this save. */
    rushWon(boss, ng) {
      const won = this.data.rush || {},
        levels = won[boss] || [];
      if (levels.includes(ng)) return false;
      this.data.rush = { ...won, [boss]: [...levels, ng] };
      write(this.data);
      return true;
    }
    /* Lou's one-line tips after the tutorial: on unless switched off in Settings. */
    tipsOn() {
      return this.data.tips !== false;
    }
    setTips(on) {
      this.data.tips = !!on;
      write(this.data);
    }
    seenTips() {
      return this.data.tipsSeen || [];
    }
    tipSeen(id) {
      if (this.seenTips().includes(id)) return;
      this.data.tipsSeen = [...this.seenTips(), id];
      write(this.data);
    }
    /* First-hand tips: for someone who has never finished a run, until they finish the first blind or hide them. */
    coachOn() {
      const d = this.data;
      return !d.coached && (!!d.coachAsked || (!d.best && !d.wins));
    }
    coachDone() {
      if (this.data.coached) return;
      this.data.coached = true;
      delete this.data.coachAsked;
      write(this.data);
    }
    /* TUTORIAL on the title screen: anyone can ask for the tips again; they run for the next first round. */
    coachStart() {
      this.data.coached = false;
      this.data.coachAsked = true;
      write(this.data);
    }
    /* Opens one unlock right away (a milestone met mid-run). True only the first time on this save. */
    find(id) {
      if (this.data.found.includes(id)) return false;
      this.data.found.push(id);
      write(this.data);
      return true;
    }
    /* Ids still locked in the unlock pool, for a new run. */
    /* Items not yet open on this save: milestone unlocks not found, and rush rewards not yet won. */
    locked() {
      const won = u => (this.data.rush?.[u.rush.boss] || []).includes(u.rush.level),
        // a bingo prize is open once its line (or its card's blackout) is finished
        paid = u =>
          u.bingo.line === "blackout" ? this.card(u.bingo.card).blackout : this.card(u.bingo.card).lines[u.bingo.line],
        shut = u => (u.rush ? !won(u) : u.bingo ? !paid(u) : !this.data.found.includes(u.id));
      return window.SlotchinkoData.UNLOCKS.filter(shut).map(u => u.id);
    }
    /* Bingo (bingo-data.js): the squares daubed on this save. The free square is always daubed. */
    daubed(id) {
      return id.endsWith(":free") || (this.data.bingo || []).includes(id);
    }
    /* One card as it stands: which squares are daubed, which lines are finished, and whether it is blacked out. */
    card(id) {
      const B = window.SlotchinkoData.BINGO,
        hit = B.CARDS.find(c => c.id === id).squares.map(q => this.daubed(q.id)),
        lines = B.LINES.map(l => l.at.every(i => hit[i]));
      return { hit, lines, count: hit.filter(Boolean).length, blackout: hit.every(Boolean) };
    }
    /* Daubs squares. Returns what is new, in order: each fresh square, then any line or blackout it finished.
       Squares read from the save itself (Full Deck, Comped for Life) are checked on the way out. */
    daub(ids) {
      const B = window.SlotchinkoData.BINGO,
        d = this.data,
        news = [];
      const mark = id => {
        const at = B.square(id);
        if (!at || this.daubed(id)) return;
        const before = this.card(at.card.id);
        d.bingo = [...(d.bingo || []), id];
        // Marked as new on its card until that card is next looked at.
        d.bingoNew = [...(d.bingoNew || []), id];
        const after = this.card(at.card.id);
        news.push({ kind: "square", card: at.card, square: at.square });
        after.lines.forEach((done, i) => {
          if (done && !before.lines[i])
            news.push({ kind: "line", card: at.card, line: B.LINES[i], prize: at.card.prizes[i] });
        });
        if (after.blackout) news.push({ kind: "blackout", card: at.card, prize: at.card.blackout });
      };
      ids.forEach(mark);
      const bosses = B.CARDS.filter(c => c.boss),
        derived = {
          // every deck but a prize deck: Lou's own deck needs this very square
          fulldeck: () => window.SlotchinkoData.DECKS.every(k => k.prize || d.deckBest?.[k.id] != null),
          comped: () => bosses.every(c => this.card(c.id).blackout)
        };
      for (const c of B.CARDS) for (const q of c.squares) if (q.derive && derived[q.derive]()) mark(q.id);
      if (news.length) write(d);
      return news;
    }
    /* Every prize paid so far, in card order: { card, line, prize }. Worked out from the cards, never stored. */
    prizes() {
      const B = window.SlotchinkoData.BINGO;
      return B.CARDS.flatMap(c => {
        const state = this.card(c.id),
          lines = c.prizes
            .map((prize, i) => ({ card: c, line: B.LINES[i].name, prize }))
            .filter((_, i) => state.lines[i]);
        return state.blackout ? [...lines, { card: c, line: "BLACKOUT", prize: c.blackout }] : lines;
      });
    }
    /* The title and the felt being worn, if still earned. */
    title() {
      const t = this.data.title;
      return t && this.prizes().some(p => p.prize.kind === "title" && p.prize.name === t) ? t : null;
    }
    felt() {
      const f = this.data.felt;
      return f && this.prizes().some(p => p.prize.kind === "felt" && p.prize.id === f) ? f : null;
    }
    /* Wears a title or a felt; wearing the one already on takes it off. */
    wear(kind, value) {
      const key = kind === "felt" ? "felt" : "title";
      this.data[key] = this.data[key] === value ? null : value;
      write(this.data);
      this.apply();
    }
    wipeSeen() {
      delete this.data.wiped;
      write(this.data);
    }
    seenBingo(card) {
      const d = this.data,
        left = (d.bingoNew || []).filter(id => !id.startsWith(`${card}:`));
      if (left.length === (d.bingoNew || []).length) return;
      d.bingoNew = left;
      write(d);
    }
    /* Adds one to a count kept across runs, and daubs any square that count has now earned. */
    tally(key) {
      const d = this.data,
        B = window.SlotchinkoData.BINGO;
      d.tally = { ...(d.tally || {}), [key]: (d.tally?.[key] || 0) + 1 };
      write(d);
      const due = B.CARDS.flatMap(c => c.squares).filter(q => q.tally === key && d.tally[key] >= q.need);
      return this.daub(due.map(q => q.id));
    }
    /* A deck is open unless its unlock is still waiting (a milestone, or for the Owner's Deck a rush reward). */
    deckOpen(id) {
      return !this.locked().includes(id);
    }
    /* Ascension is climbed deck by deck: a deck's highest open level is one above the highest it has won. */
    ngOpen(deckId = "house") {
      const won = this.data.deckBest?.[deckId];
      return won == null ? 0 : Math.min(window.SlotchinkoData.NG.MAX, won + 1);
    }
    /* The highest level open on any deck (the title screen's line). */
    ngTop() {
      return Math.max(0, ...window.SlotchinkoData.DECKS.map(k => this.ngOpen(k.id)));
    }
    /* Records a finished run: best score, wins, Ascension, sets found and new unlocks. */
    recordRun(s, game) {
      const d = this.data;
      if (s.endless) {
        // Endless runs update only the per-mode bucket; no standard best/wins/Ascension/unlocks/Bingo.
        const e = (d.endless = { bestScore: 0, bestRound: 0, runs: 0, unlocked: [], feats: [], ...(d.endless || {}) });
        const isBest = s.total > e.bestScore;
        if (isBest) e.bestScore = s.total;
        e.bestRound = Math.max(e.bestRound, s.victory ? s.round : s.round - 1);
        e.runs++;
        write(d);
        return { isBest, fresh: [], ascended: false, deckId: s.deckId || "house", bingo: [] };
      }
      const isBest = s.total > d.best;
      if (isBest) d.best = s.total;
      d.bestRound = Math.max(d.bestRound, s.victory ? s.round : s.round - 1);
      let ascended = false;
      if (s.victory) {
        d.wins++;
        const deck = s.deckId || "house",
          before = this.ngOpen(deck);
        d.deckBest[deck] = Math.max(d.deckBest[deck] ?? -1, s.ng || 0);
        ascended = this.ngOpen(deck) > before;
        const hasRunId = typeof s.runId === "string" && s.runId.length > 0;
        if (!s.buildWinsRecorded && !(hasRunId && d.lastBuildRunId === s.runId)) {
          s.buildWinsRecorded = true;
          if (hasRunId) d.lastBuildRunId = s.runId;
          const chips = Array.isArray(s.chips) ? s.chips : Array.isArray(game?.state?.chips) ? game.state.chips : [];
          const counts = {};
          for (const c of chips) {
            if (c && typeof c.family === "string" && c.family.length > 0)
              counts[c.family] = (counts[c.family] || 0) + 1;
          }
          const families = Object.keys(counts);
          for (const f of families) d.buildWins[f] = (d.buildWins[f] || 0) + 1;
          const top = Math.max(0, ...families.map(f => counts[f]));
          if (families.filter(f => counts[f] === top).length >= 2) d.hybridWins++;
        }
      }
      const fresh = game ? game.newUnlocks(d.found) : [];
      d.found.push(...fresh);
      d.setsFound = [...new Set([...(d.setsFound || []), ...(s.stats?.sets || [])])];
      write(d);
      // A win can finish Full Deck, which is read from the record just written.
      return { isBest, fresh, ascended, deckId: s.deckId || "house", bingo: this.daub([]) };
    }
  }

  class Overlays {
    constructor(prefs) {
      this.prefs = prefs;
      this.open = null;
      this.onChange = () => {};
      this.returnTo = null;
    }
    show(id) {
      if (!this.open) this._opener = document.activeElement;
      if (this.open) $(this.open).hidden = true;
      this.open = id;
      const el = $(id);
      el.hidden = false;
      $("app").inert = true;
      // the game behind a sheet cannot be tabbed to, clicked or read out
      this.onChange();
      el.querySelector("[data-focus]")?.focus({ preventScroll: true });
    }
    hide() {
      if (!this.open) return;
      $(this.open).hidden = true;
      this.open = null;
      $("app").inert = false;
      this.live = false;
      this.onChange();
      // A finished run always ends on its summary: closing How to Play or any sheet opened over it brings it back
      // (as it was; the run is recorded once), so the game is never left with nothing to press.
      const s = window.slotchinko?.state;
      const prev = this._opener;
      this._opener = null;
      if (this.endShown && s && (s.victory || (s.phase === "roundEnd" && !s.won))) this.show("end-screen");
      else prev?.focus?.({ preventScroll: true });
    }
    get pausing() {
      return !!this.open;
    }
    /* The ✦ in the top bar: the main menu over a run in play. CONTINUE goes back to that run as it stands. */
    showMenu() {
      if (this.open || this.prefs.coachOn()) return;
      this.live = true;
      this.showTitle();
    }
    showTitle() {
      const d = this.prefs.data,
        title = this.prefs.title();
      $("title-best").textContent = d.best
        ? `BEST ${num(d.best)} · ${d.wins} WIN${d.wins === 1 ? "" : "S"}${this.prefs.ngTop() ? ` · ASCENSION ${this.prefs.ngTop()}` : ""}`
        : "NO RUNS YET";
      // The title being worn (a bingo prize) sits over the record.
      $("title-worn").textContent = title ? `“${title.toUpperCase()}”` : "";
      $("title-worn").hidden = !title;
      const daily = window.SlotchinkoRNG?.dailySeed?.();
      if ($("daily-date") && daily) $("daily-date").textContent = `${daily.date} · SAME SEED FOR EVERYONE`;
      const saved = this.live ? { state: window.slotchinko.state } : window.SlotchinkoSave?.read(),
        c = $("continue-button");
      if (c) {
        c.hidden = !saved;
        if (saved) {
          const st = saved.state;
          $("continue-detail").textContent = st.endless
            ? `ENDLESS BLIND ${st.round} of ∞ · ${num(st.total || 0)} PTS${st.ng ? ` · ASC ${st.ng}` : ""}`
            : `BLIND ${st.round}/${window.SlotchinkoData.BALANCE.FINAL_BLIND} · ${num(st.total || 0)} PTS${st.ng ? ` · ASC ${st.ng}` : ""}`;
        }
      }
      $("play-button").setAttribute("data-focus", "");
      if (saved) $("play-button").removeAttribute("data-focus");
      if (c) c.toggleAttribute("data-focus", !!saved);
      this.show("title-screen");
      // A save cleared by an update: Lou says why, once, and the title comes back when he is done.
      if (this.prefs.data.wiped) {
        this.prefs.wipeSeen();
        this.rushCard({
          face: "host",
          title: "FRESH CARDS",
          text: "“New cards on the table, so everyone's starting fresh. Sorry about that, kid. House rules.”",
          lines: [
            "Decks, Ascension levels, rush rewards and the Collection start over",
            "Your settings are kept",
            "New: every bingo line now pays a prize"
          ],
          ok: "DEAL ME IN",
          kicker: "A WORD FROM LOU",
          then: () => this.showTitle()
        });
      }
    }
    showHowTo() {
      this.returnTo = this.open === "title-screen" ? "title" : null;
      $("motion-toggle").checked = this.prefs.reducedMotion();
      // The hand chart is written from the game's own table, so it can never disagree with play.
      const LOOKS = {
        "High Card": "nothing matches",
        "One Pair": "7 7",
        "Two Pair": "7 7 · K K",
        "Three of a Kind": "7 7 7",
        Straight: "5 6 7 8 9",
        Flush: "five of one suit",
        "Full House": "7 7 7 · K K",
        "Four of a Kind": "7 7 7 7",
        "Straight Flush": "5 6 7 8 9, one suit",
        "Royal Flush": "10 J Q K A, one suit",
        "The Cinco": "A A A A A"
      };
      $("hand-chart").tBodies[0].innerHTML = Object.entries(window.SlotchinkoData.HANDS)
        .map(
          ([name, h]) =>
            `<tr><th scope="row">${name}</th><td>${LOOKS[name] || ""}</td><td>${h.balls}</td><td>×${h.power}</td></tr>`
        )
        .join("");
      this.show("howto-screen");
    }
    closeHowTo() {
      if (this.returnTo === "title") {
        this.returnTo = null;
        this.showTitle();
      } else this.hide();
    }
    showSettings() {
      this.settingsReturn = this.open && this.open !== "settings-screen" ? this.open : null;
      $("tips-toggle").checked = this.prefs.tipsOn();
      this.show("settings-screen");
    }
    closeSettings() {
      const back = this.settingsReturn;
      this.settingsReturn = null;
      if (back === "title-screen") this.showTitle();
      else if (back) this.show(back);
      else this.hide();
    }
    showPause() {
      if (!this.open) this.show("pause-screen");
    }
    /* Deck select and Ascension level. Locked decks show the milestone that opens them. */
    showDecks(opts) {
      if (opts && "endless" in opts) this.endlessPick = !!opts.endless;
      const d = this.prefs.data,
        D = window.SlotchinkoData;
      if (this.deckPick == null || !this.prefs.deckOpen(this.deckPick)) this.deckPick = "house";
      // Each deck has its own ladder: the level on show never passes what this deck has opened.
      const top = this.prefs.ngOpen(this.deckPick),
        deck = D.DECKS.find(k => k.id === this.deckPick);
      this.ngPick = Math.max(0, Math.min(this.ngPick || 0, top));
      const hint = id => D.UNLOCKS.find(u => u.id === id)?.hint || "";
      $("deck-list").innerHTML = D.DECKS.map(k => {
        const open = this.prefs.deckOpen(k.id),
          picked = this.deckPick === k.id,
          best = d.deckBest?.[k.id];
        // A deck opened by a rush reward is the trophy of the set: it is drawn in gold and carries the reward's name.
        const classes = `deck-card ${k.reward ? "is-deed" : ""} ${picked ? "is-picked" : ""} ${open ? "" : "is-locked"}`;
        const bestMark = best != null ? `<span class="deck-best" title="Best Ascension won">★ ${best}</span>` : "";
        const tag = k.reward ? `<span class="deck-tag">${k.reward.toUpperCase()}</span>` : "";
        return `<button type="button" class="${classes}" data-deck="${k.id}" ${open ? "" : "disabled"} aria-pressed="${picked}">
          <span class="deck-head"><span class="deck-icon">${open ? Icons.deck(k) : "?"}</span>${tag}${bestMark}</span>
          <b>${open ? k.name : "Locked"}</b><small>${open ? k.desc : hint(k.id)}</small></button>`;
      }).join("");
      const n = this.ngPick,
        mods = D.NG.MODS.slice(0, n),
        pct = Math.round(((1 + D.NG.TARGET_STEP * n) * (n >= 8 ? D.NG.HIGH_STAKES : 1) - 1) * 100);
      $("ng-level").textContent = n ? `ASCENSION ${n}` : "STANDARD";
      const next = n === top && n < D.NG.MAX ? ` · Win with the ${deck.name} to open ${n + 1}` : "";
      $("ng-detail").textContent = n
        ? `${pct ? `Targets +${pct}% · ` : ""}${n} rule${n === 1 ? "" : "s"}${next}`
        : top
          ? "Press + to raise the stakes."
          : `Win a run with the ${deck.name} to open its Ascension 1.`;
      // Newest rule in full; earlier ones as a compact row.
      const last = mods[n - 1],
        older = mods.slice(0, -1);
      $("ng-mods").innerHTML =
        (last ? `<li class="is-new"><span>${last.icon}</span><b>${last.name}</b> ${last.desc}</li>` : "") +
        (older.length
          ? `<li class="ng-older">Also: ${older.map(m => `<b>${m.icon} ${m.name}</b>`).join(" · ")}</li>`
          : "");
      $("ng-mods").hidden = !n;
      $("ng-down").disabled = n <= 0;
      $("ng-up").disabled = n >= top;
      const found = D.DECKS.filter(k => this.prefs.deckOpen(k.id)).length;
      $("deck-count").textContent = `${found}/${D.DECKS.length} OPEN`;
      $("deck-start").textContent = this.endlessPick ? "START ENDLESS" : "START RUN";
      this.show("deck-screen");
    }
    /* Loadout sheet: every Chip you own with what it does and its Sell button, then run-long buffs and active sets.
       Opening it pauses a live drop like any other sheet. */
    showLoadout(game) {
      const s = game.state,
        B = window.SlotchinkoData.BALANCE,
        stacks = new Map(),
        can = game.canSell();
      s.chips.forEach(c => {
        const e = stacks.get(c.id) || { chip: c, n: 0, value: 0 };
        e.n++;
        e.value = Math.max(e.value, game.sellValue(c));
        stacks.set(c.id, e);
      });
      const sellButton = (c, n, value) =>
        `<button type="button" class="sell-chip" data-sell="${c.id}" ` +
        `aria-label="Sell ${n > 1 ? "one " : ""}${c.name} for ${value} coins">` +
        `<span>SELL${n > 1 ? " ONE" : ""}</span><b>+${value}¢</b></button>`;
      const row = ({ chip: c, n, value }) =>
        tile({
          classes: `loadout-row rarity-${c.rarity}`,
          icon: Icons.of(c),
          name: `${c.name}${n > 1 ? ` ×${n}` : ""}`,
          desc: c.desc,
          extra: value ? "" : `<small class="loadout-note">Part of your deck. It can't be sold.</small>`,
          after: value && can ? sellButton(c, n, value) : ""
        });
      const buffs = (s.runBuffs || [])
        .map(c => tile({ classes: `rarity-${c.rarity}`, icon: Icons.of(c), name: c.name, desc: c.desc }))
        .join("");
      // Each family owned: where it stands, what its reached steps do, and what the next one adds.
      const Sets = window.SlotchinkoSets,
        does = (x, i) => x.family.steps[i].text,
        setRow = x => {
          const have = x.family.steps.slice(0, x.step).map((_, i) => does(x, i)),
            next = x.step < x.family.steps.length ? `Next: ${does(x, x.step)}` : "";
          const words = [...have, next].filter(Boolean).join(" · ");
          return `<li class="${x.step ? "is-found" : ""}"><b>${Icons.family(x.family)} ${Sets.standing(x)}</b><small>${words}</small></li>`;
        };
      const sets = game._effects().sets.map(setRow).join(""),
        build = game.build();
      $("loadout-sheet-count").textContent =
        `${s.chips.length}/${typeof game.maxChips === "function" ? game.maxChips() : B.MAX_CHIPS} CHIPS · ${s.coins}¢`;
      const chipList = stacks.size
        ? `<ul class="col-grid">${[...stacks.values()].map(row).join("")}</ul>`
        : `<p class="loadout-empty">No Chips yet. Buy them in the shop after a blind.</p>`;
      const setList = sets
        ? `<ul class="col-sets is-rows">${sets}</ul>`
        : `<p class="loadout-empty">No sets yet. Two Chips of one family make a set.</p>`;
      $("loadout-body").innerHTML =
        family("✦", "Chips", small(can ? "Sells for half its price" : "Sell when the drop is over"), chipList) +
        (buffs ? family("◍", "Whole-run buffs", "", `<ul class="col-grid">${buffs}</ul>`) : "") +
        family("∞", build ? `Sets · ${build.name}` : "Sets", small("2 Regular · 4 VIP · 6 Whale"), setList);
      if (this.open !== "loadout-screen") this.show("loadout-screen");
    }
    closeLoadout() {
      if (this.open === "loadout-screen") this.hide();
    }
    /* What the run just unlocked, with the words shown when a chip on the Run Over screen is tapped. */
    _unlockInfo(rec, d) {
      const D = window.SlotchinkoData,
        items = [...D.CHIP_CATALOG, ...D.CARD_CATALOG, ...D.BUFF_CATALOG, ...D.CONSUMABLE_CATALOG],
        deck = D.DECKS.find(k => k.id === (rec.deckId || "house")),
        level = this.prefs.ngOpen(deck.id),
        mod = D.NG.MODS[level - 1];
      const list = rec.fresh.map(id => {
        const u = D.UNLOCKS.find(x => x.id === id);
        // a bingo prize that is not an item (a board, an event) is described by the prize itself
        if (u.kind === "board" || u.kind === "event") {
          const c = D.BINGO.CARDS.find(x => x.id === u.bingo.card),
            z = u.bingo.line === "blackout" ? c.blackout : c.prizes[u.bingo.line];
          return { icon: "★", name: z.name, kind: z.what, desc: z.note };
        }
        const deck = u.kind === "deck",
          it = deck ? D.DECKS.find(k => k.id === id) : items.find(x => x.id === id),
          kind = deck ? "Deck · pick it when you start a run" : "Now turns up in the shop";
        return { icon: Icons.of(it), name: it.name, kind, desc: it.desc };
      });
      if (rec.ascended)
        list.unshift({
          asc: true,
          icon: "♛",
          name: `${deck.name} · Ascension ${level}`,
          kind: "Harder run with this deck · pick it when you start a run",
          desc: `Adds ${mod.name}: ${mod.desc}`
        });
      return list;
    }
    /* A tapped unlock chip shows what it does under the chips; tapping it again puts it away. */
    toggleUnlock(i) {
      const u = this.unlockInfo[i],
        box = $("end-unlock-desc"),
        buttons = [...$("end-unlock-list").querySelectorAll("button")],
        open = box.hidden || box.dataset.at !== String(i);
      buttons.forEach((b, n) => b.setAttribute("aria-expanded", String(open && n === +i)));
      box.hidden = !open;
      box.dataset.at = i;
      if (open) box.innerHTML = `<b>${u.name}</b><small>${u.kind}</small><span>${u.desc}</span>`;
    }
    /* Collection: the builds, every Chip by family, the other items and decks. Locked tiles show their milestone. */
    showCollection(tab = this.colTab || "items") {
      // Opened from the title, or over a run by a bingo banner: closing goes back to wherever it came from.
      if (this.open !== "collection-screen") this.colReturn = this.open;
      else if (tab !== "bingo") this.seenBingo();
      this.colTab = tab;
      this.markNew();
      $("col-tab-items").setAttribute("aria-pressed", String(tab === "items"));
      $("col-tab-bingo").setAttribute("aria-pressed", String(tab === "bingo"));
      if (tab === "bingo") {
        this.bingoPick = this.bingoPick || { card: "sonny", square: null };
        // Shown first: the card measures its squares to fit the names.
        if (this.open !== "collection-screen") this.show("collection-screen");
        window.SlotchinkoBingoView.render(this.prefs, this.bingoPick);
        return;
      }
      const d = this.prefs.data,
        D = window.SlotchinkoData,
        locked = this.prefs.locked(),
        hint = id => D.UNLOCKS.find(u => u.id === id)?.hint || "";
      const isOpen = x => !locked.includes(x.id);
      const openOf = list => `${list.filter(isOpen).length}/${list.length}`;
      // A locked tile hides what it is and shows how to earn it.
      const lockable = (classes, it, open) =>
        tile({
          classes: `${classes}${open ? "" : "is-locked"}`,
          icon: open ? Icons.of(it) : "?",
          name: open ? it.name : "Locked",
          desc: open ? it.desc : hint(it.id)
        });
      const itemTile = it => lockable(`rarity-${it.rarity} `, it, isOpen(it));
      const grid = list => `<ul class="col-grid">${list.map(itemTile).join("")}</ul>`;
      const all = [...D.CHIP_CATALOG, ...D.CARD_CATALOG, ...D.BUFF_CATALOG, ...D.CONSUMABLE_CATALOG];
      const openCount = all.filter(isOpen).length;
      const fams = D.FAMILIES.map(f => {
        const items = D.CHIP_CATALOG.filter(c => c.family === f.id);
        if (!items.length) return "";
        return family(Icons.family(f), f.name, small(openOf(items)), grid(items));
      }).join("");
      const other = [
        ["Deck Cards", D.CARD_CATALOG, "▤"],
        ["Board Buffs", D.BUFF_CATALOG, "◍"],
        ["Bag Items", D.CONSUMABLE_CATALOG, "▣"]
      ]
        .map(([name, list, icon]) => family(icon, name, small(openOf(list)), grid(list)))
        .join("");
      // Builds: each family's set, with the highest step this save has reached.
      const tiers = D.BALANCE.SET_TIERS,
        label = (f, i) => `${f.name.toUpperCase()} ${tiers[i]}`,
        reached = f => tiers.filter((_, i) => (d.setsFound || []).includes(label(f, i))).length;
      const winsWord = n => (n === 1 ? "win" : "wins"),
        hybrid = d.hybridWins || 0;
      const sets = D.FAMILIES.map(f => {
        const n = reached(f),
          best = n ? `Reached ${tiers[n - 1]}` : "Not found yet",
          wins = d.buildWins?.[f.id] || 0;
        const line = `${f.name} · ${best} · ${wins} ${winsWord(wins)}`;
        return `<li class="${n ? "is-found" : ""}"><b>${Icons.family(f)} ${f.build}</b><small>${line}</small></li>`;
      }).join("");
      const decks = D.DECKS.map(k => {
        return lockable("", { ...k, icon: Icons.deck(k) }, this.prefs.deckOpen(k.id));
      }).join("");
      const setsFound = D.FAMILIES.reduce((n, f) => n + reached(f), 0),
        setsTotal = D.FAMILIES.length * tiers.length;
      $("collection-count").textContent = `${openCount}/${all.length} ITEMS · ${setsFound}/${setsTotal} SETS`;
      $("collection-body").innerHTML = `<p class="col-lead">${COL_LEAD}</p>
        <section class="col-family"><h3><span>✦</span>Builds</h3>
        <p class="col-hybrid">${hybrid} hybrid ${winsWord(hybrid)}</p>
        <ul class="col-sets">${sets}</ul>
        ${fams}${other}
        <section class="col-family"><h3><span>♠</span>Decks</h3><ul class="col-grid">${decks}</ul></section>`;
      $("collection-body").scrollTop = 0;
      if (this.open !== "collection-screen") this.show("collection-screen");
    }
    /* Bingo tab: another card (its squares start unpicked), or a square whose feat to show (again to put it away). */
    closeCollection() {
      const back = this.colReturn;
      this.colReturn = null;
      this.seenBingo();
      if (back === "title-screen") this.showTitle();
      else if (back) this.show(back);
      else this.hide();
    }
    /* A pressed bingo banner: the Collection opens on that card, with the square it named picked. */
    openBingo(card, square) {
      this.bingoPick = { card, square };
      this.showCollection("bingo");
    }
    /* The card on show has been looked at: its squares stop being marked as new. */
    seenBingo() {
      if (this.colTab === "bingo" && this.bingoPick) this.prefs.seenBingo(this.bingoPick.card);
      this.markNew();
    }
    /* A dot on the ways into the bingo cards (the top bar's Collection button, the Bingo tab) while a square is new. */
    markNew() {
      const any = !!this.prefs.data.bingoNew?.length;
      $("col-tab-bingo").classList.toggle("has-new", any);
      $("collection-button").classList.toggle("has-new", any);
    }
    pickBingo({ card, square, line, wear }) {
      const p = this.bingoPick;
      if (card) this.seenBingo();
      if (wear) this.prefs.wear(wear.kind, wear.value);
      else if (line != null) Object.assign(p, { square: null, line: p.line === line ? null : line });
      else if (card) this.bingoPick = { card, square: null };
      else Object.assign(p, { line: null, square: p.square === square ? null : square });
      window.SlotchinkoBingoView.render(this.prefs, this.bingoPick);
    }
    /* Path choice after the shop. */
    showPath(game) {
      const s = game.state,
        D = window.SlotchinkoData;
      if (!s.path) return;
      if (s.event) return this.showEvent(game);
      const next = s.path.start ? 1 : s.round + 1;
      $("path-back").hidden = !!s.path.start;
      // A blind whose jackpot has moved says so before you commit to it.
      const remix = game.remixOffer(),
        layout = remix || (s.path.start ? "classic" : game._layoutFor(next)),
        names = D.BOSS_TUNE.LAYOUT_NAMES;
      const board = layout === "classic" || remix ? "" : ` · Board: ${names[layout]}`;
      // The Remix: the next blind's board is the player's to choose, one step at a time.
      $("path-remix").hidden = !remix;
      if (remix) $("path-remix").innerHTML = `<b>THE REMIX</b><span>Board: ${names[remix]}</span><i>CHANGE ›</i>`;
      $("path-sub").textContent = s.endless
        ? `Blind ${next} · ∞${board}`
        : `Blind ${next} of ${D.BALANCE.FINAL_BLIND}${board}`;
      window.SlotchinkoBossView.pathPreview(game);
      $("path-boss-label").hidden = $("path-boss").hidden;
      // A boss that can be rushed from here says so: its box opens the offer.
      const rush = !!game.rushOffer();
      $("path-boss-label").textContent = rush ? "HEADS UP · THIS BOSS CAN BE RUSHED" : "HEADS UP · NOT A CHOICE";
      $("path-boss").classList.toggle("is-rush", rush);
      for (const [k, v] of [
        ["role", "button"],
        ["tabindex", "0"]
      ])
        rush ? $("path-boss").setAttribute(k, v) : $("path-boss").removeAttribute(k);
      // Tutorial, last step: Lou says what can be picked (those glow) and what the boss box is for.
      // After the tutorial: the first time a boss can be rushed, Lou says what that means. It stays up for this
      // visit to the sheet (the sheet is drawn again when the path changes) and is never shown again.
      const fresh = rush && this.prefs.tipsOn() && !this.prefs.seenTips().includes("rush");
      if (fresh) {
        this.prefs.tipSeen("rush");
        this.rushTip = { run: s, round: s.round };
      }
      const rushTip = rush && this.rushTip?.run === s && this.rushTip.round === s.round;
      const C = window.SlotchinkoCoach,
        coach = !!this.prefs.coachOn?.() && s.round === 1 && !s.path.start,
        boss = D.BOSSES.find(x => x.round > s.round),
        words = window.SlotchinkoCopy?.words || (x => x);
      $("path-coach").hidden = !coach && !rushTip;
      $("path-list").closest(".path-card").classList.toggle("is-coach", coach);
      $("path-list").classList.toggle("coach-pick", coach);
      $("path-boss-note").hidden = !(coach && boss);
      if (coach) {
        const pcf = $("path-coach-face");
        if (!pcf.firstChild) {
          pcf.dataset.art = "host";
          pcf.innerHTML = window.SlotchinkoBossArt?.host || "";
        }
        $("path-coach-step").textContent = `${C.HOST} · ${C.PATH.n} OF ${C.PATH.of}`;
        $("path-coach-text").textContent = words(C.PATH.text);
        if (boss) $("path-boss-note").textContent = C.PATH.boss(boss.round, boss.round === next);
      } else if (rushTip) {
        const pcf = $("path-coach-face");
        if (!pcf.firstChild) {
          pcf.dataset.art = "host";
          pcf.innerHTML = window.SlotchinkoBossArt?.host || "";
        }
        $("path-coach-step").textContent = C.HOST;
        $("path-coach-text").textContent = words(C.FIRSTS.rush);
      }
      const ev = id => id && game.eventDef(id);
      $("path-list").innerHTML = s.path.choices
        .map((c, i) => {
          const n = D.NODES[c.type],
            e = c.type === "event" ? ev(c.event) : null;
          const desc = e ? `${e.name}. ${n.desc}` : n.desc;
          return (
            `<button type="button" class="path-node is-${c.type}" data-path="${i}" ${i === 0 ? "data-focus" : ""}>` +
            `<span class="path-icon">${n.icon}</span>` +
            `<span class="path-copy"><b>${n.name}</b><small>${desc}</small></span>` +
            `<i aria-hidden="true">›</i></button>`
          );
        })
        .join("");
      this.show("path-screen");
    }
    /* Tapping the boss box does nothing in the game, so it answers instead: a shake, a line saying where the boss is,
       and a flash on the things that can be picked. */
    bossNudge(game) {
      const s = game.state,
        b = window.SlotchinkoData.BOSSES.find(x => x.round > s.round),
        note = $("path-boss-note");
      if (!b) return;
      const who = b.name;
      note.textContent =
        b.round === s.round + 1
          ? `${who} is your next round. Pick one of the boxes below to go in.`
          : `${who} is waiting at blind ${b.round}. Pick a round below to get there.`;
      note.hidden = false;
      for (const el of [$("path-boss"), $("path-list")]) {
        el.classList.remove("nudge");
        void el.offsetWidth;
        el.classList.add("nudge");
      }
      window.clearTimeout(this._nudge);
      this._nudge = window.setTimeout(() => {
        $("path-boss").classList.remove("nudge");
        $("path-list").classList.remove("nudge");
      }, 900);
    }
    /* Tapping a boss that can be rushed: the offer, with what a win pays and what Lou takes. Nothing happens until
       RUSH is pressed. */
    showRushOffer(game) {
      const o = game.rushOffer();
      if (!o) return;
      const takes = RUSH_CUT[o.cut.chips] || RUSH_CUT[0],
        coins =
          o.cut.coins === 1 ? "all your coins" : o.cut.coins === 0.5 ? "half your coins" : "a quarter of your coins",
        harder = o.climb > 1 ? ` The target is ${Math.round((o.climb - 1) * 100)}% higher.` : "";
      this.rushCard({
        offer: true,
        face: o.boss.id,
        title: `RUSH ${o.boss.name.toUpperCase()}?`,
        text: `Skip three blinds and fight at blind ${o.boss.round} now.${harder}`,
        lines: [
          `Win: +${o.wages}¢ from Lou and the reward ${o.boss.rewards[game.state.ng - 1]}`,
          `Lose: Lou takes ${coins}${takes}, then deals you blind ${o.from + 1}`,
          "One try per boss each run"
        ],
        ok: "RUSH"
      });
    }
    rushCard({ offer = false, face, title, text, lines, ok, then = null, kicker = "RUSH THE BOSS" }) {
      this.rushOffered = offer;
      $("rush-kicker").textContent = kicker;
      // what the card's button does instead of going back to the game (ui.js)
      this.cardThen = then;
      const rf = $("rush-face");
      rf.dataset.art = face || "";
      rf.innerHTML = (window.SlotchinkoBossArt || {})[face] || "";
      $("rush-title").textContent = title;
      $("rush-text").textContent = text;
      $("rush-list").innerHTML = lines.map(t => `<li>${t}</li>`).join("");
      $("rush-ok").textContent = ok;
      $("rush-no").hidden = !offer;
      this.show("rush-screen");
    }
    /* After a rush: what was won, or what Lou took. Shown once, then the game goes on underneath. */
    showRush(game) {
      const s = game.state,
        r = s.rush?.result,
        b = r && window.SlotchinkoData.BOSSES.find(x => x.id === r.boss);
      if (!b) return;
      const reward = b.rewards[s.ng - 1],
        deck = window.SlotchinkoData.DECKS.find(k => k.reward === reward),
        lines = r.won
          ? [
              `+${r.wages}¢ from Lou for the blinds you skipped`,
              `${r.fresh ? "Reward earned" : "Reward already yours"}: ${reward}`,
              ...(deck ? [`The ${deck.name} is open. Pick it when you choose your deck.`] : [])
            ]
          : [
              r.coins ? `Lou takes ${r.coins}¢` : "You had no coins for Lou to take",
              ...r.chips.map(name => `Chip lost: ${name}`),
              `Back to blind ${r.next}. ${b.name} is still waiting at blind ${b.round}, with no reward this run.`
            ];
      this.rushCard({
        face: r.won ? b.id : "host",
        title: r.won ? "RUSH WON" : "LOU TAKES HIS CUT",
        text: r.won ? `${b.name} is beaten three blinds early.` : `${b.name} wins this one. “Nothing personal, kid.”`,
        lines,
        ok: r.won ? "TO THE SHOP" : "DEAL ME IN"
      });
    }
    showEvent(game) {
      const s = game.state,
        e = game.eventDef();
      if (!e) return;
      $("event-icon").textContent = e.icon;
      $("event-title").textContent = e.name;
      $("event-text").textContent = e.text;
      $("event-options").innerHTML = e.options
        .map((o, i) => {
          const ok = game.eventOptionOk(i);
          const blocked = o.need ? `Needs ${o.need}¢. You have ${s.coins}¢.` : "You have no Chip to swap.";
          const attrs = `data-event="${i}" ${ok ? "" : "disabled"} ${i === 0 && ok ? "data-focus" : ""}`;
          return (
            `<button type="button" class="event-option ${i === 0 ? "is-main" : ""}" ${attrs}>` +
            `<b>${o.label}</b><small>${ok ? o.detail : blocked}</small></button>`
          );
        })
        .join("");
      $("event-coins").textContent = `¢ ${s.coins}`;
      this.show("event-screen");
    }
    showEnd(s, sum) {
      if (!s.victory && !(s.phase === "roundEnd" && !s.won)) return;
      this.endShown = true;
      const game = window.slotchinko,
        rec = this.prefs.recordRun(s, game),
        best = rec.isBest,
        d = this.prefs.data,
        cleared = s.victory ? s.round : s.round - 1,
        D = window.SlotchinkoData;
      window.SlotchinkoBingoView.pop(rec.bingo, game?.view);
      sum = sum || game.summary();
      $("end-hand").textContent = sum.bestHand;
      $("end-coins").textContent = `${num(sum.coinsEarned)}¢`;
      $("end-chip").textContent = sum.topChip
        ? sum.topChip.name + (sum.topChip.times ? ` ×${sum.topChip.times}` : "")
        : "—";
      $("end-drop").textContent = num(sum.bestDrop);
      const deck = D.DECKS.find(k => k.id === (s.deckId || "house"));
      $("end-ng").hidden = false;
      const build = game.build(),
        played = build ? ` · ${build.name.toUpperCase()}${build.tier ? ` (${build.tier})` : ""}` : "";
      const worn = this.prefs.title(),
        prefix = `${worn ? `“${worn.toUpperCase()}” · ` : ""}${s.daily ? `DAILY ${s.daily} · ` : ""}`;
      $("end-ng").textContent =
        `${prefix}${s.endless ? "ENDLESS · " : ""}${deck.name.toUpperCase()}${s.ng ? ` · ASCENSION ${s.ng}` : ""}${played}`;
      this.unlockInfo = this._unlockInfo(rec, d);
      const chip = (u, i) => {
        const face = `<span>${u.icon}</span>${u.name}`;
        return `<li${u.asc ? ' class="is-asc"' : ""}><button type="button" data-unlock="${i}" aria-expanded="false">${face}</button></li>`;
      };
      $("end-unlocks").hidden = !this.unlockInfo.length;
      $("end-unlock-list").innerHTML = this.unlockInfo.map(chip).join("");
      $("end-unlock-desc").hidden = true;
      const canNg = s.victory && (s.ng || 0) < D.NG.MAX;
      $("ng-button").hidden = !canNg;
      if (canNg) $("ng-button-level").textContent = `${(s.ng || 0) + 1}`;
      const choose = D.DECKS.some(k => k.id !== "house" && this.prefs.deckOpen(k.id)) || this.prefs.ngTop() > 0;
      $("deck-button").hidden = !choose;
      $("restart-button").classList.toggle("btn-primary", !canNg);
      $("restart-button").classList.toggle("btn-secondary", canNg);
      $("restart-button").toggleAttribute("data-focus", !canNg);
      $("ng-button").toggleAttribute("data-focus", canNg);
      $("end-title").textContent = s.victory ? "YOU BEAT THE HOUSE" : "RUN OVER";
      $("end-screen").classList.toggle("is-win", !!s.victory);
      $("end-message").textContent = s.victory
        ? canNg
          ? `Every blind cleared. Ascension ${(s.ng || 0) + 1} awaits.`
          : "Every blind cleared. The table is yours."
        : `Blind ${s.round} wanted ${num(s.target)}. You had ${num(s.score)}.`;
      $("end-score").textContent = num(s.total);
      $("end-blinds").textContent = s.endless ? `${cleared}/∞` : `${cleared}/${D.BALANCE.FINAL_BLIND}`;
      $("end-best").textContent = num(s.endless ? d.endless.bestScore : d.best);
      $("end-new-best").hidden = !best;
      $("end-seed").textContent = `SEED ${game.rng.seed}`;
      window.SlotchinkoBossView.endScreen(s, game);
      this.show("end-screen");
    }
    formatReceipt(s, sum, game) {
      const D = window.SlotchinkoData,
        deck = D.DECKS.find(k => k.id === (s.deckId || "house")),
        cleared = s.victory ? s.round : s.round - 1,
        build = game?.build?.(),
        head = s.daily
          ? `✦ SLOTCHINKO · DAILY ${s.daily}`
          : `✦ SLOTCHINKO · ${deck.name.toUpperCase()}${s.ng ? ` · ASC ${s.ng}` : ""}`,
        status = s.victory
          ? `🏆 VICTORY · ${cleared}/${s.endless ? "∞" : D.BALANCE.FINAL_BLIND} Blinds`
          : `🎰 RUN OVER · Blind ${s.round}/${s.endless ? "∞" : D.BALANCE.FINAL_BLIND}`,
        chip = sum.topChip ? `${sum.topChip.name}${sum.topChip.times ? ` ×${sum.topChip.times}` : ""}` : "—",
        tail = [
          build ? `Build: ${build.name.toUpperCase()}${build.tier ? ` (${build.tier})` : ""}` : "",
          "tinyhousegames.com/slotchinko"
        ]
          .filter(Boolean)
          .join(" · ");
      return [
        head,
        status,
        `Score: ${num(s.total)} · Best Drop: ${num(sum.bestDrop)}`,
        `Best Hand: ${sum.bestHand} · Top Chip: ${chip}`,
        tail
      ].join("\n");
    }
  }
  window.SlotchinkoPrefs = Prefs;
  window.SlotchinkoOverlays = Overlays;
})();
