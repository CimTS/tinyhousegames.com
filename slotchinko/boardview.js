/* Slotchinko board drawing. Reads the simulation, never changes it. The canvas scales the
 * fixed logical world to its CSS size, so a resize or rotation cannot disturb a drop. */
(() => {
  "use strict";
  const COLORS = window.PlinkoPhysics.COLORS;
  const FLOAT_MS = 800;

  /* A pocket's background by what it is right now. The first match wins. */
  function pocketFill({ smash, drain, my, die, big, jack }) {
    if (smash) return "#c4d5ff2e";
    if (drain) return "#ff4fa31f";
    if (my) return "#a78bfa38";
    if (die) return "#45f3e22e";
    if (big) return "#ffd16630";
    if (jack) return "#ffd16624";
    return "#ffd16610";
  }
  /* ...and what is written in it. */
  function pocketLabel({ smash, drain, my }, value) {
    if (smash) return `♠×${smash}`;
    if (drain) return "DRAIN";
    if (my && !my.shown) return "?";
    return `×${value}`;
  }

  class BoardView {
    constructor(canvas, getPhysics, reducedMotion, getGame = null) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.getPhysics = getPhysics;
      this.reducedMotion = reducedMotion;
      this.getGame = getGame;
      this.floats = [];
      this.flashes = new Map();
      this.scale = 1;
      this.resize();
      if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => this.resize()).observe(canvas);
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(rect.width * dpr);
      this.canvas.height = Math.round(rect.height * dpr);
      this.scale = this.canvas.width / this.getPhysics().width;
    }

    /* Floating "+points" over the pocket a ball landed in. */
    score(pocket, text, good) {
      const e =
        this.getPhysics().pocketEdges?.() || [0, 1, 2, 3, 4, 5, 6, 7].map(i => (i * this.getPhysics().width) / 7);
      this.floats.push({
        x: (e[pocket] + e[pocket + 1]) / 2,
        y: this.getPhysics().height - 40,
        text,
        good,
        born: performance.now()
      });
      if (this.floats.length > 14) this.floats.shift();
      this.flashes.set(pocket, performance.now());
    }

    draw() {
      const { ctx } = this,
        ph = this.getPhysics(),
        now = performance.now();
      ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      ctx.clearRect(0, 0, ph.width, ph.height);
      for (const well of ph.wells) {
        ctx.beginPath();
        ctx.arc(well.x, well.y, well.radius, 0, Math.PI * 2);
        ctx.strokeStyle = "#a78bfa33";
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      this._buckets(ph, now);
      for (const peg of ph.pegs.values()) {
        if (peg.plugin.tide && !peg.plugin.gold) {
          this._circle(peg, "#ffd166", "#fff6cf", 0.8);
          continue;
        }
        if (!peg.plugin.gold) {
          this._circle(peg, peg.render.fillStyle, "#dbe8ff", 0.55);
          continue;
        }
        // Golden Peg: gold, with a ring so it reads at a glance.
        this._circle(peg, "#ffd166", "#fff6cf", 1);
        ctx.beginPath();
        ctx.arc(peg.position.x, peg.position.y, peg.circleRadius + 3.5, 0, Math.PI * 2);
        ctx.strokeStyle = "#ffd166cc";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      for (const b of ph.bumpers || []) {
        const lit = ph.clock - b.plugin.hitAt < 8 && !this.reducedMotion();
        this._circle(b, lit ? "#c8fff8" : "#123b44", "#45f3e2", 1.6);
        ctx.beginPath();
        ctx.arc(b.position.x, b.position.y, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = "#45f3e2";
        ctx.fill();
      }
      for (const mover of ph.movers) this._circle(mover, COLORS.hazard, "#ffd1e6", 1);
      for (const ball of ph.balls.values()) this._circle(ball, ball.render.fillStyle, "#ffffff", 1);
      this._aimPreview(ph);
      this._floats(now);
    }

    /* Subtle dotted launch preview while aiming, widening with launchSpread and tightening on Dead Aim. */
    _aimPreview(ph) {
      const g = this.getGame?.(),
        s = g?.state;
      if (!s || s.phase !== "slot") return;
      const { ctx } = this,
        x = 24 + (s.aim ?? 0.5) * (ph.width - 48),
        y0 = 12,
        len = 54,
        fx = g._effects?.() || {},
        spread = fx.steady ? 0 : Math.min(26, (fx.launchSpread || 0) * 140 + 4);
      ctx.save();
      if (spread > 0) {
        ctx.beginPath();
        ctx.moveTo(x, y0);
        ctx.lineTo(x - spread, y0 + len);
        ctx.lineTo(x + spread, y0 + len);
        ctx.closePath();
        ctx.fillStyle = "#45f3e218";
        ctx.fill();
      }
      ctx.beginPath();
      ctx.setLineDash([3, 4]);
      ctx.moveTo(x, y0);
      ctx.lineTo(x, y0 + len);
      ctx.strokeStyle = fx.steady ? "#ffd166aa" : "#45f3e299";
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    _circle(body, fill, stroke, width) {
      const { ctx } = this;
      ctx.beginPath();
      ctx.arc(body.position.x, body.position.y, body.circleRadius, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }

    _buckets(ph, now) {
      const { ctx } = this,
        top = ph.height - 37,
        e = ph.pocketEdges(),
        wide = ph.wideCenter;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ph.bucketValues.forEach((value, i) => {
        const x0 = e[i],
          w = e[i + 1] - e[i],
          mid = x0 + w / 2,
          big = wide && ph.jackpots().includes(i);
        const drain = ph.drainPockets.includes(i),
          lit = now - (this.flashes.get(i) || -1e6);
        const my = ph.mystery && ph.mystery.index === i ? ph.mystery : null,
          die = ph.die === i && !my;
        // A heavy (spade) hand smashes through the outer pockets: they pay their own value, drain or not.
        const smash = !!ph.heavyHand && (i === 0 || i === 6) && !my;
        const jack = !my && !drain && ph.jackpots().includes(i);
        ctx.fillStyle = pocketFill({ smash, drain, my, die, big, jack });
        ctx.fillRect(x0 + 1.5, top, w - 3, 37);
        // The jackpot wears a gold cap and a soft glow, so a moved jackpot is easy to spot. A spade hand's
        // outer pockets, which pay it just as much, glow the same way in steel.
        if (jack || smash) this._glow(x0 + 1.5, top, w - 3, jack ? "255,209,102" : "196,213,255", now);
        if (jack) {
          ctx.fillStyle = "#ffd166";
          ctx.fillRect(x0 + 1.5, top, w - 3, 2.5);
        }
        if (smash) {
          ctx.strokeStyle = "#c4d5ffcc";
          ctx.lineWidth = 1;
          ctx.strokeRect(x0 + 2, top + 0.5, w - 4, 36);
        }
        if (my || die) {
          ctx.strokeStyle = my ? "#a78bfacc" : "#45f3e2cc";
          ctx.lineWidth = 1;
          ctx.strokeRect(x0 + 2, top + 0.5, w - 4, 36);
        }
        if (big) {
          ctx.strokeStyle = "#ffd166aa";
          ctx.lineWidth = 1;
          ctx.strokeRect(x0 + 2, top + 0.5, w - 4, 36);
        }
        if (lit < 260 && !this.reducedMotion()) {
          ctx.fillStyle = `rgba(255,209,102,${0.4 * (1 - lit / 260)})`;
          ctx.fillRect(x0 + 1.5, top, w - 3, 37);
        }
        ctx.fillStyle = smash ? "#dfe8ff" : drain ? "#ff8cc4" : my ? "#d6c8ff" : die ? "#8ff8ec" : "#ffd166";
        // Narrow neighbours of a wide x4 get a smaller label so it still fits.
        ctx.font = `700 ${smash ? 13 : drain ? 11 : big ? 15 : w < 30 ? 10 : 13}px 'Barlow Condensed',sans-serif`;
        const label = pocketLabel(
          { smash: smash && ph.edgePay(), drain, my },
          +(ph.pocketValue?.(i) ?? value).toFixed(2)
        );
        ctx.fillText(label, mid, ph.height - 14);
        if (die) {
          ctx.font = "700 9px 'Barlow Condensed',sans-serif";
          ctx.fillText("DIE ×2", mid, top + 8);
        }
        if (i) {
          ctx.fillStyle = "#34445f";
          ctx.fillRect(x0 - 1.5, top, 3, 19);
        }
      });
    }

    /* A soft light rising out of a pocket, breathing slowly (held steady when motion is reduced). */
    _glow(x, top, w, rgb, now) {
      const { ctx } = this,
        breath = this.reducedMotion() ? 0.5 : 0.5 + 0.5 * Math.sin(now / 700),
        rise = 26,
        g = ctx.createLinearGradient(0, top, 0, top - rise);
      g.addColorStop(0, `rgba(${rgb},${0.2 + 0.14 * breath})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x, top - rise, w, rise);
    }

    _floats(now) {
      const { ctx } = this;
      this.floats = this.floats.filter(f => now - f.born < FLOAT_MS);
      ctx.font = "800 15px 'Barlow Condensed',sans-serif";
      ctx.textAlign = "center";
      for (const f of this.floats) {
        const t = (now - f.born) / FLOAT_MS,
          rise = this.reducedMotion() ? 0 : 26 * t;
        ctx.globalAlpha = 1 - t * t;
        ctx.fillStyle = f.good ? "#45f3e2" : "#ff8cc4";
        ctx.fillText(f.text, f.x, f.y - rise);
        ctx.globalAlpha = 1;
      }
    }
  }
  window.BoardView = BoardView;
})();
