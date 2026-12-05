// Performance overlay (TODO 991). Off by default; enable with ?perf in the URL
// or toggle with F3. Every 5s it reports, for the frames rendered in that
// window: the typical (p50), 95th-percentile and worst frame interval, the
// p95 of the JS work inside frame(), and renderer.info counts (draw calls,
// triangles, shader programs, live geometries/textures). Average FPS hides
// hitches, so the percentiles are what the perf work is measured against.
// The last report is kept on perfHud.last so a headless probe can read it.

const WINDOW_MS = 5000;

const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : 0);

export const perfHud = {
  enabled: false,
  last: null,
  _el: null,
  _intervals: [],
  _work: [],
  _lastT: 0,
  _winStart: 0,
  _workStart: 0,

  init() {
    if (import.meta.env.DEV) window.__perfHud = this; // dev-only probe handle
    try { this.enabled = new URLSearchParams(location.search).has('perf'); } catch { /* no location */ }
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F3') { e.preventDefault(); this.setEnabled(!this.enabled); }
    });
    if (this.enabled) this._ensureEl();
  },

  setEnabled(on) {
    this.enabled = on;
    this._intervals.length = 0; this._work.length = 0; this._lastT = 0; this._winStart = 0;
    if (on) this._ensureEl();
    else if (this._el) this._el.style.display = 'none';
  },

  _ensureEl() {
    if (!this._el) {
      const el = document.createElement('pre');
      el.id = 'perf-hud';
      el.style.cssText = 'position:fixed;left:6px;top:6px;z-index:500;margin:0;padding:6px 8px;'
        + 'background:rgba(8,6,12,0.82);color:#cfe8a8;font:11px/1.35 ui-monospace,Menlo,monospace;'
        + 'pointer-events:none;white-space:pre;border-radius:4px';
      el.textContent = 'perf: collecting...';
      document.body.appendChild(el);
      this._el = el;
    }
    this._el.style.display = 'block';
  },

  // call at the top of an accepted (not frame-capped) frame
  begin(now) {
    if (!this.enabled) return;
    if (this._lastT) this._intervals.push(now - this._lastT);
    this._lastT = now;
    if (!this._winStart) this._winStart = now;
    this._workStart = performance.now();
  },

  // call after the frame's render
  end(renderer) {
    if (!this.enabled || !this._workStart) return;
    this._work.push(performance.now() - this._workStart);
    this._workStart = 0;
    const now = this._lastT;
    if (now - this._winStart < WINDOW_MS) return;
    const iv = this._intervals.slice().sort((a, b) => a - b);
    const wk = this._work.slice().sort((a, b) => a - b);
    const info = renderer.info;
    this.last = {
      frames: iv.length + 1,
      p50: +pct(iv, 0.5).toFixed(1),
      p95: +pct(iv, 0.95).toFixed(1),
      worst: +(iv[iv.length - 1] || 0).toFixed(1),
      workP95: +pct(wk, 0.95).toFixed(2),
      calls: info.render.calls,
      tris: info.render.triangles,
      programs: info.programs ? info.programs.length : 0,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
    };
    const l = this.last;
    this._el.textContent = `frame ms  p50 ${l.p50}  p95 ${l.p95}  worst ${l.worst}\n`
      + `js p95 ${l.workP95} ms   frames ${l.frames}\n`
      + `draws ${l.calls}  tris ${l.tris}\n`
      + `programs ${l.programs}  geo ${l.geometries}  tex ${l.textures}`;
    this._intervals.length = 0; this._work.length = 0; this._winStart = now;
  },
};
