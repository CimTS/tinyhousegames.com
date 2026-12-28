/* Slotchinko adaptive music. Procedural Web Audio, no files.
 * API: SlotchinkoMusic(ctx, out) -> { start(), stop(), setIntensity(0..1), setMood(name), accent(type),
 *                                      chordAt(time), stats(), renderTimeline(seconds,fn) }
 * accent types: "big" (big hand / x4 bucket), "target" (score passes the blind's goal), "win" (round cleared),
 *               "fail" (run over), "reset" (new round).
 * moods: "play" (a blind), "boss" (a boss blind), "last" (the last hand of a blind), "shop", "fail".
 * Every 8 bars is a section: it picks a drum pattern, an arpeggio shape and a lead motif, so no two stretches
 * of a run are arranged the same way. Everything stays in A minor pentatonic over diatonic chords. */
(() => {
  "use strict";
  const A = 220,
    // was 88; slowed ~10% (owner, 2026-11-01)
    BPM = 79;
  const hz = semi => A * Math.pow(2, semi / 12);
  // Progressions in A minor (semitones from A3). Chords as triads + bass root.
  const PROGS = [
    // Am  F  C  G
    [
      [0, 3, 7],
      [-4, 0, 3],
      [3, 7, 10],
      [-2, 2, 5]
    ],
    // Am  Dm F  G(sus)
    [
      [0, 3, 7],
      [5, 8, 12],
      [-4, 0, 3],
      [-2, 2, 7]
    ],
    // F   C  G  Am
    [
      [-4, 0, 3],
      [3, 7, 10],
      [-2, 2, 5],
      [0, 3, 7]
    ],
    // Am  C  F  G
    [
      [0, 3, 7],
      [3, 7, 10],
      [-4, 0, 3],
      [-2, 2, 5]
    ],
    // Am  G  F  Em
    [
      [0, 3, 7],
      [-2, 2, 5],
      [-4, 0, 3],
      [-5, -2, 2]
    ],
    // Dm  G  C  Am
    [
      [5, 8, 12],
      [-2, 2, 5],
      [3, 7, 10],
      [0, 3, 7]
    ]
  ];
  // Boss blinds stay on the minor side and never settle on C.
  const BOSS_PROGS = [
    // Am  Am F  Em
    [
      [0, 3, 7],
      [0, 3, 7],
      [-4, 0, 3],
      [-5, -2, 2]
    ],
    // Am  F  Dm Em
    [
      [0, 3, 7],
      [-4, 0, 3],
      [5, 8, 12],
      [-5, -2, 2]
    ]
  ];
  // The shop is a lounge: seventh chords, no drums.
  const SHOP_PROGS = [
    // Cmaj7 Fmaj7 Dm7 G7
    [
      [3, 7, 10, 14],
      [-4, 0, 3, 7],
      [5, 8, 12, 15],
      [-2, 2, 5, 10]
    ],
    // Fmaj7 Cmaj7 Am7 G7
    [
      [-4, 0, 3, 7],
      [3, 7, 10, 14],
      [0, 3, 7, 10],
      [-2, 2, 5, 10]
    ]
  ];
  // Per-boss themes: distinct tempos and harmonic palettes.
  const BOSS_TEMPO = { sonny: 1.18, undertow: 1.52, mirror: 1.06, house: 1.38 };
  const BOSS_THEMES = {
    // Heartless rugged Miami Vice: cold A Phrygian / minor-2nd tension.
    sonny: [
      [
        [0, 3, 7],
        [1, 5, 8],
        [-2, 1, 5],
        [0, 3, 7]
      ],
      [
        [0, 3, 7],
        [0, 3, 7],
        [1, 5, 8],
        [-5, -2, 2]
      ]
    ],
    // Pumping clubscene soundtrack: driving Dorian / minor club lift.
    undertow: [
      [
        [0, 3, 7],
        [-2, 2, 5],
        [-4, 0, 3],
        [-2, 2, 5]
      ],
      [
        [0, 3, 7],
        [-4, 0, 3],
        [5, 8, 12],
        [-2, 2, 5]
      ]
    ],
    // Mathematical reflection: palindromic chords (bar 0<->3, bar 1<->2).
    mirror: [
      [
        [0, 3, 7],
        [-4, 0, 3],
        [-4, 0, 3],
        [0, 3, 7]
      ],
      [
        [0, 3, 7],
        [5, 8, 12],
        [5, 8, 12],
        [0, 3, 7]
      ]
    ],
    // Dynamic celebratory finale that plays with the player.
    house: [
      [
        [0, 3, 7],
        [3, 7, 10],
        [-4, 0, 3],
        [-2, 2, 5]
      ],
      [
        [-4, 0, 3],
        [-2, 2, 5],
        [0, 3, 7],
        [3, 7, 10]
      ]
    ]
  };
  const FORM = ["A", "B", "A", "C"];
  const MIRROR_AXIS = 24;
  const mirrorReflect = (events, axis = MIRROR_AXIS) =>
    events
      .map(e => ({ at: Math.max(0, +(4 - e.at - e.len).toFixed(4)), semi: 2 * axis - e.semi, len: e.len }))
      .sort((a, b) => a.at - b.at);
  const progsFor = (mood, boss) =>
    mood === "boss" || (mood === "last" && BOSS_THEMES[boss])
      ? BOSS_THEMES[boss] || BOSS_PROGS
      : mood === "shop"
        ? SHOP_PROGS
        : PROGS;
  // Arpeggio shapes: which chord tone the k-th step plays, for a chord of n tones.
  const ARPS = [
    // the original skip pattern
    (k, n) => (k * (k % 3 === 2 ? 2 : 1)) % n,
    // up
    (k, n) => k % n,
    // down
    (k, n) => n - 1 - (k % n),
    // up and back
    (k, n) => {
      const p = k % (2 * n - 2);
      return p < n ? p : 2 * n - 2 - p;
    }
  ];
  // Lead rhythms: [beat, length in beats].
  const LEAD_RHYTHMS = [
    [
      [0, 1],
      [1.5, 0.5],
      [2, 1.5]
    ],
    [
      [0, 0.5],
      [0.5, 0.5],
      [1, 1],
      [2.5, 1.5]
    ],
    [
      [0.5, 0.5],
      [1, 0.5],
      [2, 1],
      [3, 1]
    ]
  ];
  // C major lift
  const WIN_CHORD = [3, 7, 10, 15];
  // A minor pentatonic
  const PENTA = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22];

  function build(ctx, out) {
    const bus = ctx.createGain();
    bus.gain.value = 0.9;
    bus.connect(out);
    // master filter opened by intensity
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 1400;
    tone.Q.value = 0.5;
    tone.connect(bus);
    // chorus for pad: short modulated delays L/R
    const padIn = ctx.createGain();
    padIn.gain.value = 1;
    const merger = ctx.createChannelMerger(2);
    [0, 1].forEach(ch => {
      const d = ctx.createDelay(0.05);
      d.delayTime.value = 0.012 + ch * 0.006;
      const lfo = ctx.createOscillator(),
        dep = ctx.createGain();
      lfo.frequency.value = 0.23 + ch * 0.11;
      dep.gain.value = 0.0025;
      lfo.connect(dep).connect(d.delayTime);
      lfo.start();
      padIn.connect(d);
      d.connect(merger, 0, ch);
    });
    const dry = ctx.createGain();
    dry.gain.value = 0.6;
    padIn.connect(dry).connect(tone);
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    merger.connect(wet).connect(tone);
    // ping-pong delay for lead + arp
    const ppIn = ctx.createGain(),
      dl = ctx.createDelay(1),
      dr = ctx.createDelay(1),
      fb = ctx.createGain(),
      pm = ctx.createChannelMerger(2),
      damp = ctx.createBiquadFilter();
    const beat = 60 / BPM;
    dl.delayTime.value = beat * 0.75;
    dr.delayTime.value = beat * 0.75;
    fb.gain.value = 0.32;
    damp.type = "lowpass";
    damp.frequency.value = 2600;
    ppIn.connect(dl);
    dl.connect(damp).connect(dr);
    dr.connect(fb).connect(dl);
    dl.connect(pm, 0, 0);
    dr.connect(pm, 0, 1);
    const ppWet = ctx.createGain();
    ppWet.gain.value = 0.35;
    pm.connect(ppWet).connect(tone);
    const leadBus = ctx.createGain();
    leadBus.connect(tone);
    leadBus.connect(ppIn);
    // sub/bass bypasses chorus, mono
    const bassBus = ctx.createGain();
    bassBus.gain.value = 1;
    bassBus.connect(bus);
    const drumBus = ctx.createGain();
    drumBus.gain.value = 1;
    drumBus.connect(bus);
    // layer gains (ramped)
    const layer = {};
    ["pad", "bass", "drums", "hats", "arp", "lead", "shimmer"].forEach(k => {
      layer[k] = ctx.createGain();
      layer[k].gain.value = 0;
    });
    layer.pad.connect(padIn);
    layer.bass.connect(bassBus);
    layer.drums.connect(drumBus);
    layer.hats.connect(drumBus);
    layer.arp.connect(leadBus);
    layer.lead.connect(leadBus);
    layer.shimmer.connect(leadBus);
    // shared noise
    const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate),
      nd = nb.getChannelData(0);
    let seed = 7;
    for (let i = 0; i < nd.length; i++) {
      seed = (seed * 16807) % 2147483647;
      nd[i] = seed / 1073741823.5 - 1;
    }
    return { bus, tone, layer, noise: nb };
  }

  function env(ctx, g, t, a, peak, hold, r) {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + r);
    // land on true zero before the source stops
    g.gain.linearRampToValueAtTime(0, t + a + hold + r + 0.01);
  }

  // fx (optional): { out, on() } — event stingers (big-hand chord, win flourish/chord, riser) are effects,
  // so they play into fx.out (the Effects volume) and only while fx.on(). Without fx they use the music bus.
  function create(ctx, out, shared, fx) {
    const n = build(ctx, out);
    const st = shared || {
      intensity: 0.15,
      target: 0.15,
      prog: 0,
      bar: 0,
      tempo: 1,
      mood: "play",
      boss: null,
      tier: 0,
      close: false,
      hype: 0,
      mirrorPhrase: null,
      seed: 1,
      nextBar: 0,
      timer: null,
      running: false,
      pendingBig: 0,
      late: 0,
      bars: 0,
      slow: 0,
      tl: []
    };
    // Pre-rendered chunk contexts share st: start their layers/filter where the previous bar left them.
    if (shared && st.lv) {
      for (const k in st.lv) if (n.layer[k]) n.layer[k].gain.value = st.lv[k];
      if (st.fq) n.tone.frequency.value = st.fq;
    }
    const rnd = () => {
      st.seed = (st.seed * 48271) % 2147483647;
      return st.seed / 2147483647;
    };
    const effTempo = () =>
      (st.mood === "boss" || st.mood === "last") && BOSS_TEMPO[st.boss] ? BOSS_TEMPO[st.boss] : st.tempo;
    const beat = () => 60 / (BPM * effTempo());
    // Optional "Vice" voice set (?music=vice): same composition, different voices, through a tape-wow bus.
    const V =
      typeof location !== "undefined" && /[?&]music=vice(&|$)/.test(location.search) && window.SlotchinkoVice
        ? window.SlotchinkoVice(ctx, n, rnd, hz)
        : null;
    if (V) {
      n.bus.disconnect();
      n.bus.connect(V.tape(out).input);
    }
    // Pre-render mode is the default (?music=live opts out): each bar (plus its tails) is rendered ahead of time in an
    // OfflineAudioContext with the same voices and state, then played as one AudioBuffer. Chunks overlap by
    // their tails, so they sum seamlessly; the phone runs ~1-3 buffer sources instead of ~150 live nodes.
    const PR =
      !shared &&
      typeof location !== "undefined" &&
      !/[?&]music=(live|vice)(&|$)/.test(location.search) &&
      typeof OfflineAudioContext !== "undefined";
    // bars rendered ahead (was 2: a busy phone main thread made chunks late)
    const PR_AHEAD = 3,
      PR_FADE = 0.015;
    // seconds after the bar: pad release (2.6 s) and the ping-pong delay die out
    const PR_TAIL = 5;
    // A mood change cuts to a fresh bar this soon (seconds), while what was playing fades out this fast.
    const CUT_FADE = 0.35,
      CUT_LEAD_MAX = 0.6,
      CUT_TOTAL_MAX = 0.8,
      cutLead = () => Math.min(CUT_LEAD_MAX, Math.max(0.3, 0.15 + (1.2 * (recentMs || 250)) / 1000));
    // gen: bumped by every mood change, so a bar still being prepared for the old mood is dropped when it arrives.
    let prBusy = false,
      recentMs = 0,
      gen = 0,
      pending = null;
    // bars rendered and waiting to play, or playing: { T, s, g, snap }
    const chunks = [];
    // Only sequential musical cursor fields belong in SNAP; externally-set state (mood, tempo, boss, tier, close, hype)
    // must NOT be overwritten when flush() rewinds to a dropped pre-rendered bar.
    const SNAP = [
      "bar",
      "prog",
      "seed",
      "intensity",
      "fq",
      "drum",
      "arp",
      "motif",
      "rhythm",
      "pendingBig",
      "mirrorPhrase"
    ];
    const cloneSnap = v => (v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v);
    const snapshot = () => {
      const o = { lv: { ...(st.lv || {}) } };
      for (const k of SNAP) o[k] = cloneSnap(st[k]);
      return o;
    };
    /* A change of mood should be heard right away, not at the next bar line (up to three seconds off) with the old
       bar's five-second tail still ringing. So the music cuts: bars not yet started are thrown away, what is
       sounding fades out, and a fresh bar in the new mood starts as soon as it can be prepared. */
    function flush() {
      if (!PR || !st.running) return;
      const now = ctx.currentTime,
        T0 = now + Math.min(CUT_TOTAL_MAX, cutLead() + (prBusy ? (recentMs || 250) / 1000 : 0));
      gen++;
      const waiting = chunks.filter(c => c.T - 0.05 > now),
        dropped = [...waiting, ...(pending ? [pending] : [])].sort((a, b) => a.T - b.T);
      for (const c of waiting) {
        try {
          c.s.stop();
        } catch (e) {
          /* never started */
        }
        chunks.splice(chunks.indexOf(c), 1);
      }
      // (a bar already fading from an earlier change is left to finish)
      for (const c of chunks.filter(x => !x.fading)) {
        c.fading = true;
        c.g.gain.cancelScheduledValues(T0);
        c.g.gain.setValueAtTime(1, T0);
        c.g.gain.linearRampToValueAtTime(0, T0 + CUT_FADE);
        try {
          c.s.stop(T0 + CUT_FADE + 0.02);
        } catch (e) {
          /* already stopped */
        }
      }
      // Carry on from the earliest bar thrown away, so bars and chords keep their order.
      if (dropped.length) Object.assign(st, dropped[0].snap, { lv: { ...dropped[0].snap.lv } });
      pending = null;
      st.nextBar = T0;
      st.cut = true;
      st.tl = st.tl.filter(x => x.t < T0 - 0.01);
      prPump();
    }
    function prPump() {
      if (!st.running || prBusy || st.nextBar > ctx.currentTime + PR_AHEAD * 4 * beat()) return;
      prBusy = true;
      const T = st.nextBar,
        barLen = 4 * beat(),
        sr = ctx.sampleRate,
        snap = snapshot(),
        began = typeof performance !== "undefined" ? performance.now() : 0;
      st.nextBar = T + barLen;
      st.gT = T;
      const mine = gen;
      pending = { T, snap };
      const oc = new OfflineAudioContext(2, Math.ceil(sr * (barLen + PR_TAIL)), sr);
      // exactly one bar at local 0.05
      create(oc, oc.destination, st).renderTimeline(0.05 + barLen - 0.001);
      st.gT = null;
      oc.startRendering()
        .then(buf => {
          if (began) {
            const ms = Math.round(performance.now() - began);
            st.slow = Math.max(st.slow || 0, ms);
            recentMs = recentMs ? Math.round(recentMs * 0.5 + ms * 0.5) : ms;
          }
          // the mood changed while this bar was being prepared: it is not played
          if (mine !== gen) return;
          pending = null;
          st.bars = (st.bars || 0) + 1;
          // 100 ms fade on the (already near-silent) tail end
          const fl = Math.floor(sr * 0.1);
          for (let c = 0; c < buf.numberOfChannels; c++) {
            const d = buf.getChannelData(c);
            for (let i = 0; i < fl; i++) d[d.length - 1 - i] *= i / fl;
          }
          const s = ctx.createBufferSource(),
            g = ctx.createGain();
          s.buffer = buf;
          s.connect(g).connect(out);
          const at = T - 0.05,
            now = ctx.currentTime;
          if (at >= now) s.start(at);
          else {
            // Late chunk: joining mid-waveform is a hard click (snare hits were the worst). Fade it in over 15 ms.
            g.gain.setValueAtTime(0, now);
            g.gain.linearRampToValueAtTime(1, now + PR_FADE);
            s.start(now, now - at);
            st.late = (st.late || 0) + 1;
          }
          const chunk = { T, s, g, snap };
          chunks.push(chunk);
          s.onended = () => {
            s.disconnect();
            g.disconnect();
            const i = chunks.indexOf(chunk);
            if (i >= 0) chunks.splice(i, 1);
          };
        })
        .catch(e => console.warn("[music] prerender failed", e))
        .finally(() => {
          prBusy = false;
          prPump();
        });
    }

    function padVoice(t, semi, dur, vel, bright, dest) {
      if (V && !dest) return V.pad(t, semi, dur, vel, bright);
      const g = ctx.createGain(),
        f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.setValueAtTime(500 + bright * 1800, t);
      f.Q.value = 0.7;
      [-9, 0, 8].forEach((cents, i) => {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = hz(semi);
        o.detune.value = cents + (rnd() - 0.5) * 3;
        const og = ctx.createGain();
        og.gain.value = i === 1 ? 0.5 : 0.35;
        o.connect(og).connect(f);
        o.start(t);
        o.stop(t + dur + 2.6);
      });
      f.connect(g).connect(dest || n.layer.pad);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vel, t + Math.min(1.4, dur * 0.4));
      g.gain.setValueAtTime(vel, t + dur);
      g.gain.linearRampToValueAtTime(0, t + dur + 2.4);
    }
    function bass(t, semi, dur, vel) {
      if (V) return V.bass(t, semi, dur, vel);
      const o = ctx.createOscillator(),
        o2 = ctx.createOscillator(),
        g = ctx.createGain(),
        f = ctx.createBiquadFilter();
      o.type = "sine";
      o.frequency.value = hz(semi - 24);
      o2.type = "triangle";
      o2.frequency.value = hz(semi - 12);
      const g2 = ctx.createGain();
      g2.gain.value = 0.18;
      f.type = "lowpass";
      f.frequency.value = 320;
      o.connect(g);
      o2.connect(g2).connect(f).connect(g);
      g.connect(n.layer.bass);
      env(ctx, g, t, 0.02, vel, dur * 0.6, dur * 0.5);
      o.start(t);
      o2.start(t);
      o.stop(t + dur * 1.3);
      o2.stop(t + dur * 1.3);
    }
    function kick(t, vel) {
      const o = ctx.createOscillator(),
        g = ctx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(110, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
      env(ctx, g, t, 0.004, vel, 0.02, 0.32);
      o.connect(g).connect(n.layer.drums);
      o.start(t);
      o.stop(t + 0.45);
    }
    function snare(t, vel) {
      if (V) return V.snare(t, vel);
      const s = ctx.createBufferSource(),
        f = ctx.createBiquadFilter(),
        g = ctx.createGain();
      s.buffer = n.noise;
      f.type = "bandpass";
      f.frequency.value = 1700;
      f.Q.value = 0.8;
      env(ctx, g, t, 0.003, vel, 0.01, 0.2);
      s.connect(f).connect(g).connect(n.layer.drums);
      s.start(t, rnd() * 0.5);
      s.stop(t + 0.3);
    }
    function hat(t, vel, open) {
      const s = ctx.createBufferSource(),
        hp = ctx.createBiquadFilter(),
        lp = ctx.createBiquadFilter(),
        g = ctx.createGain();
      s.buffer = n.noise;
      hp.type = "highpass";
      hp.frequency.value = 6500;
      lp.type = "lowpass";
      lp.frequency.value = 9500;
      env(ctx, g, t, 0.002, vel, 0, open ? 0.22 : 0.05);
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      s.connect(hp).connect(lp).connect(g);
      if (p) {
        p.pan.value = 0.25;
        g.connect(p).connect(n.layer.hats);
      } else g.connect(n.layer.hats);
      s.start(t, rnd() * 0.5);
      s.stop(t + 0.3);
    }
    function pluck(t, semi, dur, vel, dest, type) {
      if (V && dest !== FX) return V.pluck(t, semi, dur, vel, dest);
      const o = ctx.createOscillator(),
        o2 = ctx.createOscillator(),
        g = ctx.createGain(),
        f = ctx.createBiquadFilter();
      o.type = type || "triangle";
      o2.type = "sine";
      o.frequency.value = hz(semi);
      o2.frequency.value = hz(semi + 12);
      o2.detune.value = 4;
      const g2 = ctx.createGain();
      g2.gain.value = 0.25;
      f.type = "lowpass";
      f.frequency.setValueAtTime(3200, t);
      f.frequency.exponentialRampToValueAtTime(900, t + dur);
      o.connect(f);
      o2.connect(g2).connect(f);
      f.connect(g).connect(dest);
      env(ctx, g, t, 0.008, vel, 0.02, dur);
      o.start(t);
      o2.start(t);
      o.stop(t + dur + 0.1);
      o2.stop(t + dur + 0.1);
    }
    // Warm Rhodes-style electric piano for the Shop/Lounge groove: sine body + fast-decaying bell tine.
    function rhodes(t, semi, dur, vel, dest) {
      const body = ctx.createOscillator(),
        tine = ctx.createOscillator(),
        bg = ctx.createGain(),
        tg = ctx.createGain(),
        f = ctx.createBiquadFilter();
      body.type = "sine";
      body.frequency.value = hz(semi);
      tine.type = "triangle";
      tine.frequency.value = hz(semi + 19);
      f.type = "lowpass";
      f.frequency.setValueAtTime(1900, t);
      f.frequency.exponentialRampToValueAtTime(700, t + Math.max(0.2, dur));
      body.connect(bg).connect(f);
      tine.connect(tg).connect(f);
      f.connect(dest || n.layer.pad);
      env(ctx, bg, t, 0.012, vel, dur * 0.45, Math.min(0.8, dur * 0.5));
      env(ctx, tg, t, 0.004, vel * 0.22, 0.01, 0.14);
      body.start(t);
      tine.start(t);
      body.stop(t + dur + 0.9);
      tine.stop(t + 0.25);
    }
    // Subtle filtered-noise tension swell for last hand or within 15% of the blind target.
    function tensionRiser(t, dur, dest) {
      const s = ctx.createBufferSource(),
        f = ctx.createBiquadFilter(),
        g = ctx.createGain();
      s.buffer = n.noise;
      s.loop = true;
      f.type = "bandpass";
      f.Q.value = 3.5;
      f.frequency.setValueAtTime(320, t);
      f.frequency.exponentialRampToValueAtTime(2400, t + dur * 0.85);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.032, t + dur * 0.8);
      g.gain.linearRampToValueAtTime(0, t + dur);
      s.connect(f).connect(g).connect(dest);
      s.start(t);
      s.stop(t + dur + 0.05);
    }

    function setLayers(t, i) {
      // Hold the real level at t (not a stale .value read) before ramping.
      const r = (k, v) => {
        const p = n.layer[k].gain;
        if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t);
        else {
          p.cancelScheduledValues(t);
          p.setValueAtTime(st.lv && st.lv[k] != null ? st.lv[k] : p.value, t);
        }
        n.layer[k].gain.linearRampToValueAtTime(v, t + (st.cut ? 0.2 : 1.2));
        (st.lv || (st.lv = {}))[k] = v;
      };
      const fail = st.mood === "fail",
        shop = st.mood === "shop",
        boss = st.mood === "boss",
        last = st.mood === "last",
        bossKey = (boss || last) && BOSS_THEMES[st.boss] ? st.boss : null,
        sec = FORM[Math.floor((st.bar % 16) / 4)],
        hype = bossKey === "house" ? st.hype || 0 : 0;
      const padLv = shop ? 0.18 : bossKey === "sonny" ? 0.08 : bossKey === "undertow" ? 0.09 : 0.11;
      const bassLv = fail ? 0.12 : shop ? 0.26 : bossKey === "undertow" ? 0.4 : boss || bossKey ? 0.36 : 0.32;
      r("pad", padLv);
      r("bass", bassLv);
      // The last hand always has its heartbeat; the shop never has drums.
      r("drums", fail || shop ? 0 : last ? 0.5 : bossKey ? 0.72 : i > 0.33 ? 0.5 + (i - 0.33) * 0.5 : 0);
      const hatLv =
        fail || shop
          ? 0
          : bossKey === "undertow"
            ? 0.095
            : bossKey
              ? 0.075
              : last
                ? st.close
                  ? 0.04
                  : 0
                : i > 0.4
                  ? 0.045 + (i - 0.4) * 0.05
                  : 0;
      r("hats", hatLv);
      const arpLv = fail ? 0 : shop ? 0.03 : bossKey ? 0.11 : i > 0.2 ? 0.07 + i * 0.05 : 0;
      r("arp", arpLv);
      const leadLv = fail || shop ? 0 : bossKey === "house" ? 0.1 + hype * 0.05 : bossKey ? 0.095 : i > 0.7 ? 0.09 : 0;
      r("lead", leadLv);
      const shimLv = fail ? 0 : st.tier >= 3 ? 0.13 : st.tier >= 2 ? 0.075 : hype > 0.2 ? 0.09 : 0;
      r("shimmer", shimLv);
      const secLift = sec === "B" ? 1.12 : sec === "C" ? 1.06 : 1;
      const lastScale = last ? (bossKey ? 0.85 : 0.6) : 1;
      const baseFq = fail ? 500 : shop ? 1650 : (1100 + i * i * 5200) * lastScale * secLift;
      const fq =
        bossKey === "sonny" ? Math.min(baseFq, 2600) : bossKey === "undertow" ? Math.max(baseFq, 3200) : baseFq;
      n.tone.frequency.cancelScheduledValues(t);
      n.tone.frequency.setValueAtTime(n.tone.frequency.value, t);
      n.tone.frequency.exponentialRampToValueAtTime(fq, t + (st.cut ? 0.3 : 2));
      st.fq = fq;
    }

    function scheduleBar(t) {
      const b = beat(),
        bar = b * 4,
        i = (st.intensity = st.intensity + (st.target - st.intensity) * 0.6);
      const mood = st.mood,
        shop = mood === "shop",
        boss = mood === "boss",
        last = mood === "last",
        bossKey = (boss || last) && BOSS_THEMES[st.boss] ? st.boss : null,
        secIdx = Math.floor((st.bar % 16) / 4),
        sec = FORM[secIdx],
        phBar = st.bar % 4,
        hype = bossKey === "house" ? st.hype || 0 : 0;
      // A new section every 8 bars: its own drum pattern, arpeggio shape, lead motif and rhythm.
      if (st.bar % 8 === 0 || st.motif == null) {
        st.drum = Math.floor(rnd() * 3);
        st.arp = Math.floor(rnd() * ARPS.length);
        st.rhythm = Math.floor(rnd() * LEAD_RHYTHMS.length);
        let idx = 4 + Math.floor(rnd() * 3);
        st.motif = [idx];
        for (let k = 0; k < 3; k++) {
          idx = Math.max(2, Math.min(9, idx + Math.floor(rnd() * 3) - 1));
          st.motif.push(idx);
        }
      }
      const set = progsFor(mood, bossKey),
        progIdx = (st.prog + (sec === "C" && bossKey !== "mirror" && set.length > 1 ? 1 : 0)) % set.length,
        chord = set[progIdx][phBar];
      st.tl.push({ t: st.gT != null ? st.gT : t, chord });
      if (st.tl.length > 16) st.tl.shift();
      // the first bar after a mood change snaps its levels and tone into place instead of easing over a bar
      setLayers(t, i);
      st.cut = false;
      // Pad / Rhodes: Shop uses stripped-down filtered Rhodes comping; bosses shape pad brightness & density.
      if (shop) {
        chord.forEach(s => rhodes(t, s, b * 2.1, 0.2));
        chord.forEach(s => rhodes(t + b * 2.5, s, b * 1.35, 0.14));
      } else if (bossKey === "undertow") {
        chord.forEach(s => padVoice(t, s, b * 1.4, 0.17, 0.65));
        chord.forEach(s => padVoice(t + b * 2.5, s, b * 1.2, 0.15, 0.75));
      } else {
        const bright = bossKey === "sonny" ? 0.2 : bossKey === "mirror" ? 0.35 : i;
        chord.forEach(s => padVoice(t, s, bar * 0.92, chord.length > 3 ? 0.18 : 0.22, bright));
        padVoice(t, chord[0] - 12, bar * 0.92, bossKey === "sonny" ? 0.08 : 0.12, i * 0.5);
      }
      // Bass: per-boss grooves, shop walking groove, or adaptive play groove with section-C turnaround.
      if (bossKey === "sonny") {
        for (let x = 0; x < 4; x += 0.5) {
          const note = x === 3.5 ? chord[0] + 1 : chord[0];
          bass(t + x * b, note, b * 0.36, x % 2 === 0 ? 0.85 : 0.48);
        }
      } else if (bossKey === "undertow") {
        // Sidechain-pumping club bass on off-beats.
        for (let k = 0; k < 4; k++) bass(t + (k + 0.5) * b, chord[0], b * 0.42, 0.86);
        bass(t + b * 3.75, chord[0] + 12, b * 0.22, 0.58);
      } else if (bossKey === "mirror") {
        // Symmetrical steady bass pulse (beats 0, 1.5, 2.5 mirror around beat 2).
        bass(t, chord[0], b * 1.2, 0.76);
        bass(t + b * 1.5, chord[0] + 7, b * 0.45, 0.5);
        bass(t + b * 2.5, chord[0] + 7, b * 0.45, 0.5);
      } else if (bossKey === "house") {
        const pts = [0, 0.75, 1.5, 2, 2.75, 3.5];
        pts.forEach((x, idx) => {
          const jump = hype > 0.25 && idx % 2 === 1 ? 12 : idx === 5 ? 7 : 0;
          bass(t + x * b, chord[0] + jump, b * 0.42, x % 2 === 0 ? 0.82 : 0.58);
        });
      } else {
        if (boss) for (let x = 0; x < 4; x += 0.5) bass(t + x * b, chord[0], b * 0.42, x % 1 ? 0.42 : 0.7);
        else {
          bass(t, chord[0], b * 1.8, 0.8);
          bass(t + b * 2, shop ? chord[2] - 12 : chord[0], b * 1.2, 0.6);
          if (shop) bass(t + b * 3, chord[0] - 2, b * 0.8, 0.45);
          else if ((i > 0.45 || sec === "C") && !last) {
            const turn = sec === "C" && phBar === 3 ? chord[0] - 2 : chord[0] + 7;
            bass(t + b * 3.5, turn, b * 0.45, 0.45);
          }
        }
      }
      // Drums: boss signatures (kept through last hand), last-hand heartbeat, or 3 procedural patterns with fills.
      if (bossKey) {
        if (bossKey === "sonny") {
          [0, 1.5, 2.5].forEach(x => kick(t + x * b, x === 0 ? 0.92 : 0.72));
          snare(t + b, 0.32);
          snare(t + b * 3, 0.32);
          if (st.bar % 4 === 3) snare(t + b * 3.5, 0.22);
          for (let x = 0; x < 4; x += 0.5) hat(t + x * b, x % 1 ? 0.7 : 0.45, false);
        } else if (bossKey === "undertow") {
          for (let k = 0; k < 4; k++) kick(t + k * b, 0.92);
          snare(t + b, 0.24);
          snare(t + b * 3, 0.24);
          if (st.bar % 8 === 7) for (let k = 0; k < 8; k++) snare(t + (2 + k * 0.25) * b, 0.08 + k * 0.03);
          for (let x = 0; x < 4; x += 0.25) {
            const off = Math.abs((x % 1) - 0.5) < 0.01;
            hat(t + x * b, off ? 0.88 : 0.32, off);
          }
        } else if (bossKey === "mirror") {
          kick(t, 0.8);
          kick(t + b * 2, 0.8);
          snare(t + b, 0.16);
          snare(t + b * 3, 0.16);
          const fwdHats = [0, 0.5, 1.5, 2, 3];
          const hats = phBar < 2 ? fwdHats : fwdHats.map(x => +(3.5 - x).toFixed(4)).sort((a, c) => a - c);
          hats.forEach(x => hat(t + x * b, x % 1 ? 0.65 : 0.42, false));
        } else if (bossKey === "house") {
          [0, 1.5, 2.5, 3.25].forEach(x => kick(t + x * b, x === 0 ? 0.9 : 0.68));
          snare(t + b, 0.24);
          snare(t + b * 2.75, 0.12);
          snare(t + b * 3, 0.26);
          if (hype > 0.35 || st.bar % 4 === 3)
            for (let k = 0; k < 4; k++) snare(t + (3 + k * 0.25) * b, 0.1 + k * 0.045);
          for (let x = 0; x < 4; x += 0.25)
            hat(t + x * b, (x % 1 === 0.5 ? 0.78 : 0.42) * (0.8 + rnd() * 0.2), x === 1.5 || x === 3.5);
        }
      } else if (last)
        for (let k = 0; k < 4; k += 2) {
          kick(t + k * b, 0.8);
          kick(t + (k + 0.38) * b, 0.5);
        }
      else if (!shop) {
        const busy = i > 0.55;
        for (let k = 0; k < 4; k++) {
          if (st.drum === 2 && busy)
            // four on the floor
            kick(t + k * b, k % 2 ? 0.6 : 0.85);
          // the original
          else if (k === 0 || (k === 2 && busy && st.drum === 0)) kick(t + k * b, 0.85);
          if (k === 1 || k === 3) snare(t + k * b, boss ? 0.22 : 0.18);
        }
        // pushed
        if (st.drum === 1 && busy) {
          kick(t + b * 1.5, 0.55);
          kick(t + b * 2.5, 0.7);
        }
        if (i > 0.75 && st.drum !== 2) kick(t + b * 2.5, 0.5);
        // 8-bar fill and 16-bar section-C turnaround fill
        if (st.bar % 16 === 15) {
          kick(t + b * 2.5, 0.75);
          for (let k = 0; k < 6; k++) snare(t + (2.5 + k * 0.25) * b, 0.08 + k * 0.032);
        } else if (st.bar % 8 === 7 && i > 0.5)
          for (let k = 0; k < 4; k++) snare(t + (3 + k * 0.25) * b, 0.07 + k * 0.035);
        const hatStep = i > 0.75 ? 0.25 : 0.5;
        for (let x = 0; x < 4; x += hatStep)
          hat(
            t + x * b + (Math.round(x / hatStep) % 2 ? b * 0.03 : 0),
            (x % 1 === 0 ? 0.5 : 0.8) * (0.7 + rnd() * 0.3),
            x === 3.5
          );
      }
      // Arp & Lead: Mirror computes exact retrograde-inversion across bars 0-1 -> 2-3.
      const tones = chord.concat(chord[0] + 12);
      if (bossKey === "mirror") {
        if (phBar === 0 || !st.mirrorPhrase) st.mirrorPhrase = { arp: [[], []], lead: [[], []] };
        const pat = LEAD_RHYTHMS[st.rhythm];
        if (phBar < 2) {
          const arpEv = [];
          const shape = ARPS[st.arp];
          for (let x = 0, k = 0; x < 4; x += 0.5, k++) {
            const ev = { at: x, semi: tones[shape(k, tones.length)] + 12, len: 0.5 };
            arpEv.push(ev);
            pluck(t + ev.at * b, ev.semi, ev.len * b * 1.3, 0.48, n.layer.arp);
          }
          const leadEv = [];
          if (phBar === 1) {
            pat.forEach(([at, len], k) => {
              const ev = { at, semi: PENTA[st.motif[k % st.motif.length]] + 12, len };
              leadEv.push(ev);
              pluck(t + ev.at * b, ev.semi, ev.len * b, 0.68, n.layer.lead, "sine");
            });
          }
          st.mirrorPhrase.arp[phBar] = arpEv;
          st.mirrorPhrase.lead[phBar] = leadEv;
        } else {
          const srcIdx = 3 - phBar;
          const arpRef = mirrorReflect(st.mirrorPhrase.arp[srcIdx] || []);
          const leadRef = mirrorReflect(st.mirrorPhrase.lead[srcIdx] || []);
          arpRef.forEach(ev => pluck(t + ev.at * b, ev.semi, ev.len * b * 1.3, 0.48, n.layer.arp));
          leadRef.forEach(ev => pluck(t + ev.at * b, ev.semi, ev.len * b, 0.68, n.layer.lead, "sine"));
        }
      } else {
        // Arp: section B shifts the arp shape for contrast; bosses tune density & phrasing.
        const arpShapeIdx = shop ? 1 : (st.arp + (sec === "B" ? 1 : 0)) % ARPS.length;
        const shape = ARPS[arpShapeIdx];
        if (bossKey === "sonny") {
          [0.5, 2.5].forEach((x, k) => {
            pluck(t + x * b, chord[k % chord.length] + 12, b * 0.32, 0.56, n.layer.arp);
            pluck(t + x * b, chord[0] + 13, b * 0.25, 0.28, n.layer.arp);
          });
        } else {
          const step = bossKey === "undertow" || bossKey === "house" ? 0.25 : i > 0.7 && !shop ? 0.25 : 0.5;
          const octLift = bossKey === "house" && hype > 0.3 ? 24 : 12;
          for (let x = 0, k = 0; x < 4; x += step, k++)
            pluck(t + x * b, tones[shape(k, tones.length)] + octLift, step * b * 1.4, 0.5, n.layer.arp);
        }
        // Lead: section B answers in call-and-response (+1 degree on odd notes); House responds to hype.
        const leadBar = shop ? false : bossKey === "house" && hype > 0.2 ? true : st.bar % 2 === 1;
        if (leadBar) {
          const pat = LEAD_RHYTHMS[st.rhythm];
          pat.forEach(([at, len], k) => {
            let idx = st.motif[k % st.motif.length];
            if (sec === "B" && k % 2 === 1) idx = Math.min(9, idx + 1);
            if (k === pat.length - 1) idx = Math.max(2, Math.min(9, idx + Math.floor(rnd() * 3) - 1));
            const reg = bossKey === "sonny" ? 0 : 12;
            pluck(t + at * b, PENTA[idx] + reg, len * b, 0.7, n.layer.lead, "sine");
            if ((i > 0.85 || (bossKey === "house" && hype > 0.25)) && !shop) {
              const harm = bossKey === "house" ? PENTA[idx] + 24 : PENTA[Math.min(9, idx + 2)] + 12;
              pluck(t + at * b, harm, len * b, 0.34, n.layer.lead, "sine");
            }
          });
        }
      }
      // VIP / Whale shimmer stem (and House hype sparkle): deterministic high-octave chord tones.
      if (!shop && (st.tier >= 2 || (bossKey === "house" && hype > 0.2))) {
        const sStep = st.tier >= 3 || hype > 0.45 ? 0.5 : 1;
        for (let x = 0.5, k = 0; x < 4; x += sStep, k++) {
          const note = chord[(k + st.bar) % chord.length] + 24;
          pluck(t + x * b, note, sStep * b * 1.6, 0.36, n.layer.shimmer, "sine");
        }
      }
      // Tension pulse & riser when on last hand or within 15% of the blind target.
      if (!shop && mood !== "fail" && (last || st.close)) {
        for (let k = 0; k < 4; k++) hat(t + (k + 0.5) * b, 0.36, false);
        if (phBar === 3) tensionRiser(t + bar * 0.5, bar * 0.5, n.bus);
      }
      if (st.pendingBig && !fx) {
        riser(t, n.bus);
        st.pendingBig = 0;
      }
      if (st.hype > 0) st.hype = st.hype < 0.03 ? 0 : +(st.hype * 0.78).toFixed(3);
      st.bar++;
      if (st.bar % 16 === 0) st.prog = (st.prog + 1) % 6;
      return t + bar;
    }

    function riser(t, dest) {
      const s = ctx.createBufferSource(),
        f = ctx.createBiquadFilter(),
        g = ctx.createGain();
      s.buffer = n.noise;
      s.loop = true;
      f.type = "bandpass";
      f.Q.value = 3;
      f.frequency.setValueAtTime(400, t);
      f.frequency.exponentialRampToValueAtTime(5000, t + 0.9);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.06, t + 0.7);
      g.gain.linearRampToValueAtTime(0, t + 1.1);
      s.connect(f).connect(g).connect(dest);
      s.start(t);
      s.stop(t + 1.2);
    }
    function sweep(t) {
      const fq = n.tone.frequency;
      fq.cancelScheduledValues(t);
      fq.setValueAtTime(fq.value, t);
      fq.exponentialRampToValueAtTime(7000, t + 0.35);
      fq.exponentialRampToValueAtTime(1100 + st.intensity * st.intensity * 5200, t + 2.2);
    }
    function flourish(t, notes, gap, vel) {
      notes.forEach((s, k) => pluck(t + k * gap, s, 1.4, vel, FX, "triangle"));
    }

    function tick() {
      while (st.nextBar < ctx.currentTime + 0.4) st.nextBar = scheduleBar(Math.max(st.nextBar, ctx.currentTime + 0.05));
    }
    const FX = fx ? fx.out : n.bus,
      fxOn = () => !fx || fx.on();
    const api = {
      get state() {
        return st;
      },
      // Pre-render starts 0.7 s out: time to prepare the first bar, so it is not joined late.
      start() {
        if (st.running) return;
        if (PR) {
          st.running = true;
          st.nextBar = ctx.currentTime + 0.7;
          prPump();
          st.timer = setInterval(prPump, 250);
          return;
        }
        st.running = true;
        st.nextBar = ctx.currentTime + 0.1;
        tick();
        st.timer = setInterval(tick, 100);
      },
      stop() {
        st.running = false;
        clearInterval(st.timer);
      },
      setIntensity(v) {
        st.target = Math.max(0, Math.min(1, Number(v) || 0));
      },
      /* The mood re-arranges the same music: boss, last hand, shop, play. Heard within about half a second. */
      setMood(mood) {
        if (!["play", "boss", "last", "shop", "fail"].includes(mood) || st.mood === mood) return;
        st.mood = mood;
        st.tempo = mood === "fail" ? 0.8 : 1;
        flush();
      },
      /* Select the active boss theme ("sonny" | "undertow" | "mirror" | "house" | null). */
      setBoss(boss) {
        const next = BOSS_THEMES[boss] ? boss : null;
        if (st.boss === next) return;
        st.boss = next;
        st.mirrorPhrase = null;
        if (st.mood === "boss" || st.mood === "last") flush();
      },
      /* Dynamic run-state stems: tier (0..3 for Regular/VIP/Whale), close (within 15% of blind), boss. */
      setRunState(opts) {
        if (!opts || typeof opts !== "object") return;
        if ("tier" in opts) st.tier = Math.max(0, Math.min(3, Number(opts.tier) || 0));
        if ("close" in opts) st.close = !!opts.close;
        if ("boss" in opts) api.setBoss(opts.boss);
      },
      /* The chord sounding at a time (now by default), as semitones from A: lets the effects play in key. */
      chordAt(time = ctx.currentTime) {
        let hit = null;
        for (const x of st.tl) if (x.t <= time + 0.02) hit = x;
        return hit ? [...hit.chord] : [0, 3, 7];
      },
      /* How the music is keeping up: bars played, bars that arrived late, the slowest bar to prepare (ms),
         the audio clock, and when the bar now being heard began (so a test can time a mood change). */
      stats() {
        const now = ctx.currentTime,
          heard = st.tl.filter(x => x.t <= now).at(-1);
        return {
          bars: st.bars || 0,
          late: st.late || 0,
          slow: st.slow || 0,
          prerender: PR,
          mood: st.mood,
          time: now,
          barBegan: heard ? heard.t : null,
          boss: st.boss,
          section: FORM[Math.floor((st.bar % 16) / 4)],
          tier: st.tier || 0,
          close: !!st.close,
          hype: st.hype || 0
        };
      },
      accent(type, at, step) {
        const t = at ?? ctx.currentTime + 0.02;
        if (type === "big" || type === "climb" || type === "target") {
          st.hype = Math.min(1, +((st.hype || 0) + (type === "target" ? 0.5 : 0.35)).toFixed(3));
        }
        if (type === "big") {
          sweep(t);
          if (!fx) st.pendingBig = 1;
          // live: the riser plays right away as an effect
          else if (fxOn()) riser(t + 0.1, FX);
          if (fxOn()) WIN_CHORD.forEach(s => pluck(t, s + 12, 1.2, 0.09, FX, "sine"));
        } else if (type === "sweep") {
          sweep(t);
          if (!fx) st.pendingBig = 1;
          else if (fxOn()) riser(t + 0.1, FX);
        } else if (type === "chord") {
          if (fxOn()) WIN_CHORD.forEach(s => pluck(t, s + 12, 1.2, 0.09, FX, "sine"));
        } else if (type === "climb") {
          // The chord the music is on, turned over once more for each x4 ball in the drop, so the stab climbs.
          // Played in the chord's own octave: an octave up it was too bright (owner, listening test 2026-11-14).
          if (!fxOn()) return;
          const notes = api
            .chordAt(t)
            .slice(0, 4)
            .sort((a, b) => a - b);
          for (let k = 0; k < Math.min(6, step || 0); k++) notes.push(notes.shift() + 12);
          notes.forEach(s => {
            let v = s;
            while (v > 36) v -= 12;
            pluck(t, v, 1.2, 0.09, FX, "sine");
          });
        } else if (type === "target") {
          // The score has passed the blind's goal: the chord the music is on, low, three notes, with the riser.
          // It used to be the fixed C major sting an octave up, which clashed with whatever chord was playing.
          sweep(t);
          if (!fx) st.pendingBig = 1;
          else if (fxOn()) riser(t + 0.1, FX);
          if (fxOn())
            api
              .chordAt(t)
              .slice(0, 3)
              .sort((a, b) => a - b)
              .forEach(s => pluck(t, s, 1.2, 0.1, FX, "sine"));
        } else if (type === "win") {
          sweep(t);
          if (fxOn()) {
            flourish(t, [3, 7, 10, 15, 19], 0.09, 0.14);
            WIN_CHORD.forEach(s => padVoice(t, s, 2.2, 0.1, 0.8, fx ? FX : null));
          }
          st.prog = (st.prog + 1) % 6;
          st.bar = 0;
        } else if (type === "fail") {
          st.mood = "fail";
          st.tempo = 0.8;
          setLayers(t, 0);
          st.target = 0.1;
          flush();
        } else if (type === "reset") {
          if (st.mood === "fail") {
            st.mood = "play";
            st.tempo = 1;
            flush();
          }
          st.target = 0.15;
        }
      },
      // Offline render helper: fn(seconds) -> optional {intensity, accent, mood, boss, runState}
      renderTimeline(seconds, fn) {
        let t = 0.05;
        const evs = [];
        while (t < seconds) {
          const e = fn ? fn(t) : null;
          if (e) {
            if (e.mood != null) api.setMood(e.mood);
            if (e.boss !== undefined) api.setBoss(e.boss);
            if (e.runState) api.setRunState(e.runState);
            if (e.intensity != null) api.setIntensity(e.intensity);
            if (e.accent) api.accent(e.accent, t);
          }
          t = scheduleBar(t);
        }
        return evs;
      }
    };
    return api;
  }
  create.mirrorReflect = mirrorReflect;
  create.BOSS_TEMPO = BOSS_TEMPO;
  create.FORM = FORM;
  window.SlotchinkoMusic = create;
})();
