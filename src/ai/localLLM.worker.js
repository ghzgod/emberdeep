// On-device chat model worker (item 1040). Hosts a small instruct model through
// transformers.js on WebGPU. The main thread (localLLM.js) posts
//   {type:'load', model}            load weights, reports progress then ready
//   {type:'generate', id, messages, maxTokens, temperature}
//   {type:'abort', id}
// and receives progress / ready / error / token / done messages.
const MODELS = {
  '1.7B': 'onnx-community/Qwen3-1.7B-ONNX',
  '0.6B': 'onnx-community/Qwen3-0.6B-ONNX',
};

let tk = null;
let model = null;
let lib = null;
let stopper = null;
let busy = false;
let currentId = null;
const queue = [];

function stripThink(t) {
  return String(t || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/<think>[\s\S]*$/, '').trim();
}

async function loadOne(key, device, progress_callback) {
  const id = MODELS[key];
  // q4f16 needs shader-f16 on WebGPU; wasm has no f16 kernels, so it takes the 8-bit build.
  const dtype = device === 'webgpu' ? 'q4f16' : 'q8';
  tk = await lib.AutoTokenizer.from_pretrained(id, { progress_callback });
  model = await lib.AutoModelForCausalLM.from_pretrained(id, { dtype, device, progress_callback });
  // warm the kernels so the first real line is not slow
  const warm = tk('hi');
  await model.generate({ ...warm, max_new_tokens: 1, do_sample: false });
}

async function load(key, device) {
  lib = await import('@huggingface/transformers');
  const progress_callback = (p) => {
    if (p.status === 'progress' && p.total) {
      self.postMessage({ type: 'progress', file: p.file, loaded: p.loaded || 0, total: p.total });
    }
  };
  // Attempt chain: the planned model, then the 0.6B on wasm. A webgpu failure is
  // usually f16 or session setup, which the 0.6B on webgpu would hit again (1040).
  const tries = [[key, device]];
  if (device !== 'wasm') tries.push(['0.6B', 'wasm']);
  else if (key !== '0.6B') tries.push(['0.6B', 'wasm']);
  let last = null;
  for (const [k, d] of tries) {
    try {
      self.postMessage({ type: 'reset' }); // drop the failed attempt's file totals from the progress sum
      await loadOne(k, d, progress_callback);
      self.postMessage({ type: 'ready', model: k, device: d });
      return;
    } catch (err) { last = err; tk = null; model = null; }
  }
  throw last || new Error('model load failed');
}

async function generate(job) {
  const { id, messages, maxTokens, temperature } = job;
  currentId = id;
  stopper = new lib.InterruptableStoppingCriteria();
  let acc = '';
  try {
    const inputs = tk.apply_chat_template(messages, {
      add_generation_prompt: true,
      return_dict: true,
      enable_thinking: false,
    });
    const streamer = new lib.TextStreamer(tk, {
      skip_prompt: true,
      skip_special_tokens: true,
      callback_function: (text) => {
        acc += text;
        self.postMessage({ type: 'token', id, text });
      },
    });
    const temp = typeof temperature === 'number' ? temperature : 0.7;
    await model.generate({
      ...inputs,
      max_new_tokens: maxTokens || 200,
      do_sample: temp > 0,
      temperature: temp > 0 ? temp : undefined,
      top_p: 0.9,
      streamer,
      stopping_criteria: stopper,
    });
    self.postMessage({ type: 'done', id, text: stripThink(acc) });
  } catch (err) {
    self.postMessage({ type: 'error', id, message: String(err && err.message ? err.message : err) });
  } finally {
    currentId = null;
    stopper = null;
  }
}

async function pump() {
  if (busy) return;
  busy = true;
  while (queue.length) await generate(queue.shift());
  busy = false;
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') {
      await load(MODELS[m.model] ? m.model : '0.6B', m.device === 'webgpu' ? 'webgpu' : 'wasm');
    } else if (m.type === 'generate') {
      if (!model) { self.postMessage({ type: 'error', id: m.id, message: 'model not loaded' }); return; }
      queue.push(m);
      pump();
    } else if (m.type === 'abort') {
      if (currentId === m.id && stopper) stopper.interrupt();
      else {
        const i = queue.findIndex((q) => q.id === m.id);
        if (i >= 0) { queue.splice(i, 1); self.postMessage({ type: 'done', id: m.id, text: '' }); }
      }
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: m.id, message: String(err && err.message ? err.message : err) });
  }
};
