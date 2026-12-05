// On-device chat model (item 1040). Opt-in, desktop WebGPU only. The worker is
// created on load(); every method here resolves instead of throwing, with null
// meaning "use the remote fallback".
const MODEL_KEYS = ['1.7B', '0.6B'];

class LocalLLM {
  constructor() {
    this.state = 'off'; // 'off' | 'downloading' | 'ready' | 'error'
    this.progress = 0;  // 0..1 across all model files
    this.error = '';
    this.onStatus = null; // (state, progress) => void
    this._worker = null;
    this._files = new Map();
    this._jobs = new Map(); // id -> {resolve, onText, text}
    this._nextId = 1;
    this._loadPromise = null;
    this.model = null;
    this.device = null;
    this._gen = 0;
    this._pref = '1.7B';
    this._timeouts = 0; // consecutive generate timeouts; a hung worker gets restarted
  }

  // True when a request of this size can finish in time without queueing behind
  // another job. The worker is a single FIFO, and wasm decodes about 10 tok/s (1040).
  canServe(maxTokens) {
    if (this.state !== 'ready' || !this._worker || this._jobs.size > 0) return false;
    return !(this.device === 'wasm' && maxTokens > 80);
  }

  // Replace a worker that stopped answering. It reloads from the browser cache;
  // until then state is 'downloading' so requests go to the remote path.
  _restart() {
    this._timeouts = 0;
    for (const j of this._jobs.values()) j.finish(null);
    this._jobs.clear();
    try { this._worker?.terminate(); } catch { /* ignore */ }
    this._worker = null;
    this._loadPromise = null;
    this.load(this._pref);
  }

  // Desktop-class devices only (no coarse pointer). WebGPU is not required: without
  // it the small model runs on wasm. Synchronous so nothing probes the GPU at startup.
  supported() {
    try { return !(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); } catch { return true; }
  }

  // Pick the model: the 1.7B on WebGPU when there is an adapter and enough memory,
  // otherwise the 0.6B (on wasm when there is no WebGPU).
  async plan(preferred = '1.7B') {
    // The q4f16 build needs shader-f16, so WebGPU without it runs the 0.6B on wasm (1040).
    let gpu = false;
    try {
      const ad = navigator.gpu && await navigator.gpu.requestAdapter();
      gpu = !!(ad && ad.features && ad.features.has('shader-f16'));
    } catch { gpu = false; }
    const mem = navigator.deviceMemory || 0; // GB, capped at 8; undefined (Firefox, Safari) is unknown, so take the small model
    const big = gpu && mem >= 8 && preferred !== '0.6B';
    return { model: big ? '1.7B' : '0.6B', device: gpu ? 'webgpu' : 'wasm', mb: big ? 1400 : 620 };
  }

  get ready() { return this.state === 'ready'; }

  _set(state) {
    this.state = state;
    try { this.onStatus?.(state, this.progress); } catch { /* listener bug */ }
  }

  load(modelKey = '1.7B') {
    if (this._loadPromise) return this._loadPromise;
    const pref = MODEL_KEYS.includes(modelKey) ? modelKey : '1.7B';
    this._pref = pref;
    const gen = ++this._gen;
    this.progress = 0;
    this._set('downloading'); // shows 'Starting...' while the adapter probe runs
    this._loadPromise = this.plan(pref).then((plan) => new Promise((resolve) => {
      if (gen !== this._gen) { resolve(false); return; } // turned off while planning
      let w;
      try {
        w = new Worker(new URL('./localLLM.worker.js', import.meta.url), { type: 'module' });
      } catch (err) {
        this.error = String(err && err.message || err);
        this._set('error');
        this._loadPromise = null;
        resolve(false);
        return;
      }
      this._worker = w;
      this.progress = 0;
      this._files.clear();
      this._set('downloading');
      w.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'reset') {
          this._files.clear();
          this.progress = 0;
        } else if (m.type === 'progress') {
          this._files.set(m.file, { loaded: m.loaded, total: m.total });
          let l = 0, t = 0;
          for (const f of this._files.values()) { l += f.loaded; t += f.total; }
          this.progress = t ? Math.min(1, l / t) : 0;
          this._set('downloading');
        } else if (m.type === 'ready') {
          this.model = m.model || null;
          this.device = m.device || null;
          this._timeouts = 0;
          this.progress = 1;
          this._set('ready');
          resolve(true);
        } else if (m.type === 'token') {
          const j = this._jobs.get(m.id);
          if (j) { j.text += m.text; try { j.onText?.(j.text); } catch { /* ignore */ } }
        } else if (m.type === 'done') {
          const j = this._jobs.get(m.id);
          if (j) { this._jobs.delete(m.id); this._timeouts = 0; j.finish(m.text || null); }
        } else if (m.type === 'error') {
          const j = m.id != null ? this._jobs.get(m.id) : null;
          if (j) { this._jobs.delete(m.id); j.finish(null); return; }
          this.error = m.message || 'error';
          console.warn('[localLLM]', this.error);
          this._fail();
          resolve(false);
        }
      };
      w.onerror = (ev) => { this.error = String(ev && ev.message || 'worker error'); this._fail(); resolve(false); };
      w.postMessage({ type: 'load', model: plan.model, device: plan.device });
    }));
    return this._loadPromise;
  }

  _fail() {
    for (const j of this._jobs.values()) j.finish(null);
    this._jobs.clear();
    try { this._worker?.terminate(); } catch { /* ignore */ }
    this._worker = null;
    this._loadPromise = null;
    this._set('error');
  }

  // Stop the worker and release the model (toggle turned off).
  unload() {
    this._gen++;
    for (const j of this._jobs.values()) j.finish(null);
    this._jobs.clear();
    try { this._worker?.terminate(); } catch { /* ignore */ }
    this._worker = null;
    this._loadPromise = null;
    this.progress = 0;
    this._set('off');
  }

  chatStream(messages, { onText, signal, maxTokens = 200, temperature = 0.7, timeout = 30000 } = {}) {
    if (this.state !== 'ready' || !this._worker) return Promise.resolve(null);
    return new Promise((resolve) => {
      const id = this._nextId++;
      let timer = null;
      let settled = false;
      const job = {
        text: '', onText,
        finish: (val) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          signal?.removeEventListener?.('abort', onAbort);
          resolve(val);
        },
      };
      const abort = () => { try { this._worker?.postMessage({ type: 'abort', id }); } catch { /* ignore */ } };
      const onAbort = () => { abort(); this._jobs.delete(id); job.finish(null); };
      if (signal?.aborted) { resolve(null); return; }
      signal?.addEventListener?.('abort', onAbort, { once: true });
      if (timeout > 0) timer = setTimeout(() => {
        abort(); this._jobs.delete(id); job.finish(null);
        if (++this._timeouts >= 2) this._restart();
      }, timeout);
      this._jobs.set(id, job);
      try {
        this._worker.postMessage({ type: 'generate', id, messages, maxTokens, temperature });
      } catch {
        this._jobs.delete(id);
        job.finish(null);
      }
    });
  }

  chat(messages, opts = {}) {
    return this.chatStream(messages, { ...opts, onText: undefined });
  }
}

export const localLLM = new LocalLLM();
