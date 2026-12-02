import { EditorView, basicSetup } from 'codemirror';
import { StreamLanguage } from '@codemirror/language';
import { shader } from '@codemirror/legacy-modes/mode/clike';
import { oneDark } from '@codemirror/theme-one-dark';
import { examples } from './examples.js';
import { shaderMode, colorHex, hexColor, errorSummary } from './utils.js';

const $ = (selector) => document.querySelector(selector);
const state = { ready: false, current: 'aurora', filename: 'aurora.gdshader', callback: null, compiling: null, queued: false, id: 0, paused: false, uniforms: [], overrides: {}, textures: new Map(), mode: 'canvas_item', docs: {}, includes: {} };
let runTimer, toastTimer, compileTimer, engine;
try {
  state.docs = JSON.parse(localStorage.getItem('shaderlab.documents.v1') || '{}');
  const last = localStorage.getItem('shaderlab.active.v1');
  if (last && state.docs[last]?.code) state.current = last;
} catch { /* Fresh session if storage is unavailable. */ }
state.filename = state.docs[state.current]?.filename || `${state.current}.gdshader`;
$('#filename').textContent = state.filename;
const initial = state.docs[state.current]?.code ?? examples.find(item => item.id === state.current)?.code ?? examples[0].code;
let switching = false;
const editor = new EditorView({
  doc: initial,
  extensions: [basicSetup, StreamLanguage.define(shader), oneDark, EditorView.lineWrapping,
    EditorView.contentAttributes.of({ 'aria-label': 'Godot Shader 源码', spellcheck: 'false' }),
    EditorView.updateListener.of(update => {
      if (update.docChanged && !switching) {
        persist();
        $('#compile-status').textContent = '等待编译';
        $('#compile-status').className = 'status pending';
        scheduleCompile();
      }
      if (update.selectionSet || update.docChanged) {
        const pos = update.state.selection.main.head, line = update.state.doc.lineAt(pos);
        $('#cursor-position').textContent = `Ln ${line.number}, Col ${pos - line.from + 1}`;
      }
    }),
    EditorView.domEventHandlers({ keydown(event) {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); compile(); return true; }
      if ((event.ctrlKey || event.metaKey) && event.key === 's') { event.preventDefault(); download(); return true; }
      return false;
    }})
  ], parent: $('#editor')
});

function persist() {
  state.docs[state.current] = { code: editor.state.doc.toString(), filename: state.filename };
  try { localStorage.setItem('shaderlab.documents.v1', JSON.stringify(state.docs)); localStorage.setItem('shaderlab.active.v1', state.current); $('#dirty').textContent = '已保存'; }
  catch { $('#dirty').textContent = '未保存'; }
}
function toast(message) { $('#toast').textContent = message; $('#toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 3200); }
function log(message, kind = 'info') {
  const row = document.createElement('div'); row.className = `log-line ${kind}`;
  const time = document.createElement('span'); time.className = 'log-time'; time.textContent = new Date().toLocaleTimeString('en-GB');
  const text = document.createElement('span'); text.textContent = message; row.append(time, text); $('#logs').append(row);
  while ($('#logs').childElementCount > 60) $('#logs').firstElementChild.remove();
  $('#logs').scrollTop = $('#logs').scrollHeight;
}
function send(message) { if (state.callback) state.callback(JSON.stringify(message)); }
function scheduleCompile() { clearTimeout(runTimer); if ($('#auto-run').checked) runTimer = setTimeout(compile, 650); }
function compile() {
  clearTimeout(runTimer);
  if (!state.ready) return;
  if (state.compiling) { state.queued = true; return; }
  const code = editor.state.doc.toString();
  const mode = shaderMode(code);
  if (mode && !['canvas_item', 'spatial'].includes(mode)) {
    $('#compile-status').textContent = '不支持的预览类型'; $('#compile-status').className = 'status error';
    log(`当前预览器支持 canvas_item / spatial，暂不支持 ${mode}。`, 'error'); return;
  }
  state.compiling = { id: ++state.id, errors: [], start: performance.now(), code };
  $('#compile-status').textContent = '编译中…'; $('#compile-status').className = 'status pending';
  $('#run').disabled = true;
  send({ type: 'compile', code, id: state.id });
  clearTimeout(compileTimer);
  compileTimer = setTimeout(() => {
    if (!state.compiling) return;
    log('编译未在预期时间内完成。可重新运行；若 GPU 停止响应，请重新加载页面。', 'error');
    $('#compile-status').textContent = '编译超时'; $('#compile-status').className = 'status error';
    $('#run').disabled = false; state.compiling = null;
  }, 15000);
}
function onCompiled(event) {
  const attempt = state.compiling;
  if (!attempt || attempt.id !== event.id) return;
  clearTimeout(compileTimer);
  if (attempt.errors.length) {
    send({ type: 'rollback' });
    $('#compile-status').textContent = '编译失败 · 保留上次效果'; $('#compile-status').className = 'status error';
    log(errorSummary(attempt.errors), 'error');
  } else {
    state.mode = event.mode;
    state.uniforms = event.uniforms;
    updateMode();
    renderUniforms();
    $('#compile-status').textContent = '编译成功'; $('#compile-status').className = 'status';
    log(`编译成功 · ${event.mode} · ${Math.round(performance.now() - attempt.start)} ms`, 'success');
    $('#reset-params').disabled = false;
    for (const [name, value] of Object.entries(state.overrides)) {
      if (state.uniforms.some(u => u.name === name)) send({ type: 'uniform', name, value });
    }
    for (const [name, data] of state.textures) {
      if (name === 'TEXTURE' || state.uniforms.some(u => u.name === name)) send({ type: 'texture', name, data });
    }
  }
  state.compiling = null; $('#run').disabled = false;
  if (state.queued) { state.queued = false; compile(); }
}
function updateMode() {
  const spatial = state.mode === 'spatial';
  $('#shader-type').textContent = state.mode;
  $('#mode-badge').textContent = spatial ? '3D SPATIAL' : '2D CANVAS';
  $('#shape-controls').hidden = !spatial; $('#canvas-label').hidden = spatial;
  $('#base-texture').hidden = spatial; $('#spin-label').hidden = !spatial;
  $('#preview-hint').textContent = spatial ? '拖动旋转 · 滚轮缩放' : 'UV · TIME · 想象力';
}

window.shaderLab = {
  connectRuntime(callback) { state.callback = callback; },
  onEvent(raw) {
    const event = JSON.parse(raw);
    if (event.type === 'ready') {
      state.ready = true; $('#engine-loading').hidden = true;
      $('#run').disabled = false; $('#pause').disabled = false; $('#upload-texture').disabled = false;
      $('#runtime-status').textContent = '实时渲染'; log(`Godot ${event.version} · Compatibility 已就绪`, 'success');
      for (const [name, code] of Object.entries(state.includes)) send({ type: 'include', name, code });
      compile();
    } else if (event.type === 'compiled') onCompiled(event);
    else if (event.type === 'stats') { $('#fps').textContent = `${event.fps} FPS`; $('#time').textContent = `${event.time.toFixed(1)} s`; }
    else if (event.type === 'error') { log(event.message, 'error'); toast(event.message); }
  }
};

function numberInput(value, step = 0.01) {
  const input = document.createElement('input'); input.type = 'number'; input.className = 'number-input'; input.step = step; input.value = Number(Number(value ?? 0).toPrecision(6)); return input;
}
function changeUniform(name, value) { state.overrides[name] = value; send({ type: 'uniform', name, value }); }
function renderUniforms() {
  const root = $('#uniforms'); root.replaceChildren();
  for (const field of state.uniforms) {
    const value = state.overrides[field.name] ?? field.value;
    const box = document.createElement('div'); box.className = 'uniform';
    const top = document.createElement('div'); top.className = 'uniform-top';
    const label = document.createElement('label'); label.textContent = field.name; label.title = field.name; top.append(label); box.append(top);
    const id = `param-${field.name}`;
    if (field.type === 1) {
      const input = document.createElement('input'); input.type = 'checkbox'; input.checked = !!value;
      input.id = id; label.htmlFor = id; input.onchange = () => changeUniform(field.name, input.checked); top.append(input);
    } else if ([2, 3].includes(field.type)) {
      const range = field.hint === 1 ? field.hint_string.split(',').map(Number) : null;
      const step = field.type === 2 ? 1 : (range?.[2] > 0 ? range[2] : 0.01);
      const input = numberInput(value, step); input.id = id; label.htmlFor = id; top.append(input);
      let slider;
      if (range && Number.isFinite(range[0]) && Number.isFinite(range[1])) {
        slider = document.createElement('input'); slider.type = 'range'; slider.min = range[0]; slider.max = range[1]; slider.step = step; slider.value = value ?? 0; slider.setAttribute('aria-label', `${field.name} 滑块`);
        slider.oninput = () => { input.value = slider.value; changeUniform(field.name, Number(slider.value)); }; box.append(slider);
      }
      input.onchange = () => { if (!Number.isFinite(input.valueAsNumber)) return; if (slider) slider.value = input.value; changeUniform(field.name, input.valueAsNumber); };
    } else if (field.type === 20 || (field.hint === 20 && Array.isArray(value))) {
      const rgba = Array.isArray(value) ? [...value] : [1, 1, 1, 1];
      const control = document.createElement('div'); control.className = 'color-control';
      const picker = document.createElement('input'); picker.type = 'color'; picker.value = colorHex(rgba); picker.id = id; label.htmlFor = id;
      const hex = document.createElement('span'); hex.textContent = picker.value.toUpperCase();
      const alpha = numberInput(rgba[3], 0.01); alpha.min = 0; alpha.max = 1; alpha.title = 'Alpha'; alpha.setAttribute('aria-label', `${field.name} alpha`);
      picker.oninput = () => { rgba.splice(0, 3, ...hexColor(picker.value)); hex.textContent = picker.value.toUpperCase(); changeUniform(field.name, [...rgba]); };
      alpha.onchange = () => { rgba[3] = Math.max(0, Math.min(1, alpha.valueAsNumber || 0)); changeUniform(field.name, [...rgba]); };
      control.append(picker, hex, alpha); box.append(control);
    } else if ([5, 6, 9, 10, 12, 13].includes(field.type) && Array.isArray(value)) {
      const row = document.createElement('div'); row.className = 'vector-control'; const parts = [...value];
      parts.forEach((part, index) => { const input = numberInput(part, [6,10,13].includes(field.type) ? 1 : 0.01); input.setAttribute('aria-label', `${field.name} ${'xyzw'[index]}`); input.onchange = () => { if (!Number.isFinite(input.valueAsNumber)) return; parts[index] = input.valueAsNumber; changeUniform(field.name, [...parts]); }; row.append(input); }); box.append(row);
    } else if (field.type === 24 && /Texture2D/.test(field.hint_string)) {
      const button = document.createElement('button'); button.className = 'button compact'; button.textContent = state.textures.has(field.name) ? '更换贴图' : '上传贴图'; button.onclick = () => chooseTexture(field.name); box.append(button);
    } else {
      const message = document.createElement('span'); message.className = 'empty-state'; message.textContent = '此参数类型暂不提供编辑控件'; box.append(message);
    }
    root.append(box);
  }
  if (!root.children.length) { const empty = document.createElement('p'); empty.className = 'empty-state'; empty.textContent = '没有可调参数。添加 uniform 即可在这里调节。'; root.append(empty); }
}

for (const sample of examples) {
  const button = document.createElement('button'); button.className = `example${sample.id === state.current ? ' active' : ''}`; button.dataset.id = sample.id; button.title = sample.description;
  const swatch = document.createElement('span'); swatch.className = `swatch ${sample.color}`; swatch.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span'), name = document.createElement('span'), sub = document.createElement('span'); name.className = 'example-name'; name.textContent = sample.name; sub.className = 'example-sub'; sub.textContent = sample.english; text.append(name, sub); button.append(swatch, text);
  button.onclick = () => selectExample(sample); $('#examples').append(button);
}
function selectExample(sample) {
  persist(); state.current = sample.id; state.filename = state.docs[sample.id]?.filename || `${sample.id}.gdshader`;
  state.overrides = {}; state.textures.clear();
  send({ type: 'default_texture' }); $('#texture-name').textContent = 'TEXTURE · 内置测试图';
  switching = true; editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: state.docs[sample.id]?.code ?? sample.code } }); switching = false;
  $('#filename').textContent = state.filename; document.querySelectorAll('.example').forEach(el => el.classList.toggle('active', el.dataset.id === sample.id));
  persist(); compile();
}
function download() {
  const blob = new Blob([editor.state.doc.toString()], { type: 'text/plain;charset=utf-8' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = state.filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); toast('已导出 Godot Shader');
}
$('#run').onclick = compile; $('#auto-run').onchange = () => { if ($('#auto-run').checked) compile(); else clearTimeout(runTimer); };
$('#export').onclick = download; $('#import').onclick = () => $('#shader-file').click();
$('#shader-file').onchange = async event => {
  const files = Array.from(event.target.files || []); event.target.value = '';
  const main = files.find(file => /\.gdshader$/i.test(file.name));
  try {
    for (const file of files.filter(file => /\.gdshaderinc$/i.test(file.name))) {
      if (file.size > 1024 * 1024) throw new Error('包含文件不能超过 1 MB');
      const code = await file.text(); state.includes[file.name] = code;
      if (state.ready) send({ type: 'include', name: file.name, code });
      log(`已导入 include：${file.name}`);
    }
    if (main) {
      if (main.size > 1024 * 1024) throw new Error('Shader 文件不能超过 1 MB');
      const code = await main.text(); persist(); state.current = 'imported'; state.filename = main.name; state.overrides = {}; state.textures.clear();
      switching = true; editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: code } }); switching = false;
      $('#filename').textContent = main.name; document.querySelectorAll('.example').forEach(el => el.classList.remove('active')); persist();
    }
    compile();
  } catch (error) { toast(error.message); log(error.message, 'error'); }
};
let textureTarget = 'TEXTURE';
function chooseTexture(name) { textureTarget = name; $('#texture-file').click(); }
$('#upload-texture').onclick = () => chooseTexture('TEXTURE');
$('#texture-file').onchange = async event => {
  const file = event.target.files[0]; event.target.value = ''; if (!file) return;
  const target = textureTarget;
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error('图片不能超过 20 MB');
    const bitmap = await createImageBitmap(file); const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale)); canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
    const data = canvas.toDataURL('image/png').split(',')[1]; state.textures.set(target, data); send({ type: 'texture', name: target, data });
    if (target === 'TEXTURE') $('#texture-name').textContent = `TEXTURE · ${file.name}`;
    renderUniforms(); toast(`已载入 ${file.name}`);
  } catch (error) { toast(`图片加载失败：${error.message}`); }
};
$('#reset-params').onclick = () => {
  state.overrides = {};
  for (const field of state.uniforms) if (field.type !== 24 && field.value !== null) send({ type: 'uniform', name: field.name, value: field.value });
  renderUniforms(); toast('数值参数已恢复至本次编译的默认值');
};
$('#pause').onclick = () => { state.paused = !state.paused; send({ type: 'pause', value: state.paused }); $('#pause').textContent = state.paused ? '▶' : 'Ⅱ'; $('#pause').title = state.paused ? '继续动画' : '暂停动画'; $('#pause').setAttribute('aria-label', $('#pause').title); $('#runtime-status').textContent = state.paused ? '动画已暂停' : '实时渲染'; };
$('#spin').onchange = () => send({ type: 'spin', value: $('#spin').checked });
for (const button of document.querySelectorAll('[data-shape]')) button.onclick = () => { document.querySelectorAll('[data-shape]').forEach(el => el.classList.toggle('selected', el === button)); send({ type: 'mesh', value: button.dataset.shape }); };
$('#expand').onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await $('#preview-stage').requestFullscreen(); } catch { toast('此浏览器不支持全屏预览'); } };
$('#clear-log').onclick = () => $('#logs').replaceChildren(); $('#help').onclick = () => $('#help-dialog').showModal(); $('#close-help').onclick = () => $('#help-dialog').close();
$('#help-dialog').onclick = event => { if (event.target === $('#help-dialog')) { const rect = event.target.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.target.close(); } };
$('#retry').onclick = () => location.reload();
let drag;
const canvas = $('#godot-canvas');
canvas.addEventListener('pointerdown', event => { if (state.mode !== 'spatial') return; drag = { x: event.clientX, y: event.clientY }; canvas.setPointerCapture(event.pointerId); });
canvas.addEventListener('pointermove', event => { if (!drag) return; send({ type: 'orbit', x: -(event.clientX - drag.x) * 0.008, y: (event.clientY - drag.y) * 0.008 }); drag = { x: event.clientX, y: event.clientY }; });
canvas.addEventListener('pointerup', () => drag = null); canvas.addEventListener('pointercancel', () => drag = null);
canvas.addEventListener('wheel', event => { if (state.mode !== 'spatial') return; event.preventDefault(); send({ type: 'zoom', value: event.deltaY * 0.003 }); }, { passive: false });
function resizeCanvas() {
  const rect = $('.canvas-wrap').getBoundingClientRect();
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(rect.width * ratio));
  canvas.height = Math.max(1, Math.round(rect.height * ratio));
  $('#resolution').textContent = `${canvas.width} × ${canvas.height}`;
}
new ResizeObserver(resizeCanvas).observe($('.canvas-wrap'));
canvas.addEventListener('webglcontextlost', () => { log('WebGL 上下文丢失，请重新加载页面。', 'error'); failLoading('图形上下文丢失，请重新加载。'); });
updateMode();

// The exported loader uses this scoped fetch hook only for its engine assets.
// Keeping the compressed WASM below the static host's per-file limit also cuts download time.
window.godotAssetFetch = async (input, options) => {
  const url = typeof input === 'string' ? input : input.url;
  if (!url.split('?')[0].endsWith('.wasm')) return fetch(input, options);
  const response = await fetch(`${url}.gz`, options);
  if (!response.ok) throw new Error(`引擎下载失败 (${response.status})`);
  const total = Number(response.headers.get('content-length')) || 10000000;
  const reader = response.body.getReader(); const chunks = []; let count = 0;
  while (true) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); count += value.byteLength; $('#loading-progress').style.width = `${Math.min(90, count / total * 90)}%`; $('#loading-detail').textContent = `${(count / 1048576).toFixed(1)} MB 已下载`; }
  $('#loading-text').textContent = '正在初始化 WebAssembly 与渲染器';
  const decompressed = new Blob(chunks).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(await new Response(decompressed).arrayBuffer(), { headers: { 'Content-Type': 'application/wasm' } });
};
function failLoading(message) {
  state.ready = false; $('#engine-loading').hidden = false; $('#loading-title').textContent = '引擎未能启动'; $('#loading-text').textContent = message; $('#loading-detail').textContent = '需要支持 WebAssembly、WebGL 2 和 gzip 解压的现代浏览器。'; $('#retry').hidden = false; $('#runtime-status').textContent = '运行时不可用'; $('#compile-status').textContent = '引擎错误'; $('#compile-status').className = 'status error';
}
async function boot() {
  try {
    if (!window.WebAssembly || !window.DecompressionStream) throw new Error('浏览器缺少所需功能，请更新 Chrome、Edge 或 Firefox。');
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('WebGL 2 不可用，请开启浏览器硬件加速。');
    if (!window.Engine) throw new Error('Godot 引擎脚本加载失败。');
    engine = new window.Engine({ executable: './runtime/godot', mainPack: './runtime/godot.pck', canvas,
      canvasResizePolicy: 0, focusCanvas: false, experimentalVK: false, persistentPaths: [],
      onPrint: (...args) => { console.debug('[Godot]', ...args); const line = args.join(' '); if (state.compiling && /^E\s+\d+\s*->/.test(line)) state.compiling.errors.push(line); },
      onPrintError: (...args) => { const message = args.join(' '); console.error('[Godot]', message); if (state.compiling) state.compiling.errors.push(message); else if (/error|failed/i.test(message)) log(message, 'error'); },
      onExit: code => { if (state.ready) failLoading(`Godot 已退出 (${code})`); }
    });
    await engine.startGame();
    $('#loading-progress').style.width = '100%';
  } catch (error) { log(error.message, 'error'); failLoading(error.message); }
}
boot();
