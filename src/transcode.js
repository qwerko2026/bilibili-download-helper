/*
 * B站下载助手 - 本地转码工作台
 * 使用随扩展打包的 FFmpeg（WebAssembly）在浏览器内完成音视频格式转换，
 * 全程不上传文件、不依赖任何第三方在线服务。
 */
import { FFmpeg } from './lib/ffmpeg-wrapper/index.js';

const CORE_URL = chrome.runtime.getURL('src/lib/ffmpeg/ffmpeg-core.js');
const WASM_URL = chrome.runtime.getURL('src/lib/ffmpeg/ffmpeg-core.wasm');

const AUDIO_EXT = ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'wma', 'aiff', 'aif'];
const VIDEO_EXT = ['mp4', 'mkv', 'mov', 'webm', 'avi', 'flv', 'm4v', 'ts', 'wmv', '3gp', 'mpg', 'mpeg'];

const AUDIO_FORMATS = [
  { id: 'mp3', label: 'MP3（192kbps）', ext: 'mp3', args: ['-vn', '-c:a', 'libmp3lame', '-b:a', '192k'] },
  { id: 'wav', label: 'WAV（PCM 16bit）', ext: 'wav', args: ['-vn', '-c:a', 'pcm_s16le'] },
  { id: 'flac', label: 'FLAC（无损）', ext: 'flac', args: ['-vn', '-c:a', 'flac'] },
  { id: 'm4a', label: 'M4A（AAC 192kbps）', ext: 'm4a', args: ['-vn', '-c:a', 'aac', '-b:a', '192k'] }
];

const VIDEO_FORMATS = [
  {
    id: 'mp4',
    label: 'MP4（H.264 + AAC）',
    ext: 'mp4',
    args: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart'],
    fallback: ['-c:v', 'mpeg4', '-q:v', '4', '-c:a', 'aac', '-b:a', '192k']
  },
  {
    id: 'webm',
    label: 'WebM（VP9 + Opus）',
    ext: 'webm',
    args: ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '32', '-deadline', 'good', '-cpu-used', '4', '-c:a', 'libopus', '-b:a', '128k'],
    fallback: ['-c:v', 'libvpx', '-b:v', '1M', '-c:a', 'libvorbis', '-b:a', '128k']
  },
  {
    id: 'mkv',
    label: 'MKV（H.264 + AAC）',
    ext: 'mkv',
    args: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-b:a', '192k'],
    fallback: ['-c:v', 'mpeg4', '-q:v', '4', '-c:a', 'aac', '-b:a', '192k']
  },
  { id: 'gif', label: 'GIF（480px，12fps）', ext: 'gif', args: ['-vf', 'fps=12,scale=480:-1:flags=lanczos', '-loop', '0'] },
  { id: 'mp3', label: '仅提取音频 → MP3', ext: 'mp3', args: ['-vn', '-c:a', 'libmp3lame', '-b:a', '192k'] },
  { id: 'wav', label: '仅提取音频 → WAV', ext: 'wav', args: ['-vn', '-c:a', 'pcm_s16le'] }
];

const MIME = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  gif: 'image/gif'
};

const MAX_FILE_SIZE = 1.2 * 1024 * 1024 * 1024; // 1.2GB，避免 WASM 内存耗尽

const el = {
  drop: document.getElementById('drop'),
  input: document.getElementById('fileInput'),
  list: document.getElementById('fileList'),
  start: document.getElementById('startBtn'),
  stop: document.getElementById('stopBtn'),
  clear: document.getElementById('clearBtn'),
  auto: document.getElementById('autoDownload'),
  queueHint: document.getElementById('queueHint'),
  loadHint: document.getElementById('loadHint'),
  log: document.getElementById('log')
};

const state = {
  items: [],
  seq: 0,
  running: false,
  stopRequested: false,
  current: null
};

let ffmpeg = null;
let loadPromise = null;
const logLines = [];

/* ---------------- 日志 ---------------- */
function appendLog(line) {
  if (!line) return;
  logLines.push(line);
  if (logLines.length > 400) logLines.splice(0, logLines.length - 400);
  if (el.log) {
    el.log.textContent = logLines.join('\n');
    el.log.scrollTop = el.log.scrollHeight;
  }
}

/* ---------------- 文件与格式 ---------------- */
function extOf(name) {
  const idx = String(name || '').lastIndexOf('.');
  return idx >= 0 ? String(name).slice(idx + 1).toLowerCase() : '';
}

function kindOf(file) {
  const ext = extOf(file.name);
  if (file.type && file.type.indexOf('video/') === 0) return 'video';
  if (file.type && file.type.indexOf('audio/') === 0) return 'audio';
  if (VIDEO_EXT.indexOf(ext) >= 0) return 'video';
  if (AUDIO_EXT.indexOf(ext) >= 0) return 'audio';
  return '';
}

function formatsOf(kind) {
  return kind === 'video' ? VIDEO_FORMATS : AUDIO_FORMATS;
}

function formatById(kind, id) {
  return formatsOf(kind).find((f) => f.id === id) || formatsOf(kind)[0];
}

function sanitizeBase(name) {
  return String(name || '输出')
    .replace(/\.[^.]+$/, '')
    .replace(/[\\/:*?"<>|\r\n\t]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || '输出';
}

function fmtSize(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return (i === 0 ? Math.round(v) : v.toFixed(v >= 100 ? 0 : 1)) + ' ' + units[i];
}

/* ---------------- 列表渲染 ---------------- */
function escapeHtml(text) {
  return String(text == null ? '' : text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function describeItem(item) {
  if (item.status === 'done') return { cls: 'ok', text: '已完成 · ' + fmtSize(item.outSize) + (item.downloaded ? ' · 已保存' : '') };
  if (item.status === 'error') return { cls: 'err', text: item.error || '转换失败' };
  if (item.status === 'running') return { cls: '', text: '转换中…' };
  return { cls: '', text: '等待转换' };
}

function renderList() {
  if (!state.items.length) {
    el.list.innerHTML = '<div class="empty">尚未添加文件</div>';
    el.start.disabled = true;
    updateQueueHint();
    return;
  }

  el.list.innerHTML = state.items.map(function (item) {
    const formats = formatsOf(item.kind);
    const options = formats.map(function (f) {
      return '<option value="' + f.id + '"' + (f.id === item.format ? ' selected' : '') + '>' + escapeHtml(f.label) + '</option>';
    }).join('');
    const desc = describeItem(item);
    const saveBtn = item.status === 'done'
      ? '<button type="button" class="mini" data-save="' + item.id + '">保存</button>'
      : '';
    return (
      '<div class="file-row" data-id="' + item.id + '">' +
        '<div class="f-ico">' + (item.kind === 'video' ? 'VIDEO' : 'AUDIO') + '</div>' +
        '<div class="f-main">' +
          '<div class="f-name" title="' + escapeHtml(item.file.name) + '">' + escapeHtml(item.file.name) + '</div>' +
          '<div class="f-meta">' + fmtSize(item.file.size) + ' · ' + escapeHtml(extOf(item.file.name).toUpperCase() || '未知格式') + '</div>' +
          '<div class="f-status ' + desc.cls + '">' + escapeHtml(desc.text) + '</div>' +
          '<div class="bar ' + (item.status === 'running' ? 'on' : '') + '"><i style="width:' + Math.round((item.progress || 0) * 100) + '%"></i></div>' +
        '</div>' +
        '<select data-format="' + item.id + '"' + (state.running ? ' disabled' : '') + '>' + options + '</select>' +
        saveBtn +
        '<button type="button" class="mini" data-remove="' + item.id + '"' + (state.running ? ' disabled' : '') + '>移除</button>' +
      '</div>'
    );
  }).join('');

  updateQueueHint();
}

function updateQueueHint() {
  const total = state.items.length;
  const done = state.items.filter(function (i) { return i.status === 'done'; }).length;
  el.start.disabled = state.running || !state.items.some(function (i) { return i.status !== 'done'; });
  el.stop.disabled = !state.running;
  el.queueHint.textContent = total ? '已完成 ' + done + ' / ' + total : '';
}

function updateItemRow(item) {
  const row = el.list.querySelector('[data-id="' + item.id + '"]');
  if (!row) return;
  const statusEl = row.querySelector('.f-status');
  const desc = describeItem(item);
  if (statusEl) {
    statusEl.className = 'f-status ' + desc.cls;
    statusEl.textContent = desc.text;
  }
  const bar = row.querySelector('.bar');
  if (bar) {
    if (item.status === 'running') bar.classList.add('on');
    const fill = bar.querySelector('i');
    if (fill) fill.style.width = Math.round((item.progress || 0) * 100) + '%';
  }
}

/* ---------------- 添加文件 ---------------- */
function addFiles(fileList) {
  const rejected = [];
  Array.prototype.forEach.call(fileList || [], function (file) {
    const kind = kindOf(file);
    if (!kind) {
      rejected.push(file.name + '（不支持的格式）');
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      rejected.push(file.name + '（超过 1.2GB）');
      return;
    }
    state.seq += 1;
    state.items.push({
      id: 'f' + state.seq,
      file: file,
      kind: kind,
      format: kind === 'video' ? 'mp4' : 'mp3',
      status: 'idle',
      progress: 0,
      error: '',
      outBlob: null,
      outSize: 0,
      outName: '',
      downloaded: false
    });
  });
  if (rejected.length) appendLog('已跳过：' + rejected.join('、'));
  renderList();
}

/* ---------------- FFmpeg 生命周期 ---------------- */
function createFFmpeg() {
  const inst = new FFmpeg();
  inst.on('log', function (event) {
    appendLog(event && event.message ? event.message : String(event));
  });
  inst.on('progress', function (event) {
    const item = state.current;
    if (!item) return;
    const value = event && typeof event.progress === 'number' ? event.progress : 0;
    item.progress = Math.max(0, Math.min(1, value));
    updateItemRow(item);
  });
  return inst;
}

async function ensureFFmpeg() {
  if (ffmpeg && ffmpeg.loaded) return ffmpeg;
  if (loadPromise) return loadPromise;
  if (!ffmpeg) ffmpeg = createFFmpeg();
  const instance = ffmpeg;
  el.loadHint.textContent = '正在加载 FFmpeg 内核（约 31MB，本地读取）…';
  loadPromise = instance
    .load({ coreURL: CORE_URL, wasmURL: WASM_URL })
    .then(function () {
      el.loadHint.textContent = 'FFmpeg 内核已就绪（本次会话内复用）。';
      return instance;
    })
    .catch(function (err) {
      el.loadHint.textContent = 'FFmpeg 内核加载失败，请重新打开本页面重试。';
      if (ffmpeg === instance) ffmpeg = null;
      throw err;
    })
    .finally(function () {
      loadPromise = null;
    });
  return loadPromise;
}

/* ---------------- 转换执行 ---------------- */
function buildArgs(item, format, inputName, outputName) {
  return ['-y', '-i', inputName].concat(format.args, [outputName]);
}

async function execWithFallback(item, format, inputName, outputName) {
  const attempt = async function (args, tag) {
    appendLog('▶ ' + tag + '：' + args.filter(function (a) { return a !== '-y'; }).join(' '));
    const ret = await ffmpeg.exec(args);
    if (ret !== 0) throw new Error('FFmpeg 返回代码 ' + ret);
    const data = await ffmpeg.readFile(outputName, 'binary');
    if (!data || !data.length) throw new Error('输出文件为空');
    return data;
  };

  try {
    return { data: await attempt(buildArgs(item, format, inputName, outputName), '开始转换'), format: format };
  } catch (err) {
    if (!format.fallback) throw err;
    appendLog('⚠ 首选编码器不可用，改用备用编码重试：' + ((err && err.message) || err));
    const fallback = Object.assign({}, format, { args: format.fallback });
    return { data: await attempt(buildArgs(item, fallback, inputName, outputName), '备用编码'), format: fallback };
  }
}

async function convertOne(item) {
  state.current = item;
  item.status = 'running';
  item.progress = 0;
  item.error = '';
  updateItemRow(item);
  updateQueueHint();

  const inputExt = extOf(item.file.name) || 'bin';
  const inputName = 'in_' + item.id + '.' + inputExt;
  let outputName = '';

  try {
    await ensureFFmpeg();
    const format = formatById(item.kind, item.format);
    outputName = 'out_' + item.id + '.' + format.ext;

    const buffer = new Uint8Array(await item.file.arrayBuffer());
    await ffmpeg.writeFile(inputName, buffer);

    const result = await execWithFallback(item, format, inputName, outputName);
    const blob = new Blob([result.data], { type: MIME[result.format.ext] || 'application/octet-stream' });
    item.outBlob = blob;
    item.outSize = blob.size;
    item.outName = sanitizeBase(item.file.name) + '.' + result.format.ext;
    item.status = 'done';
    item.progress = 1;
    item.downloaded = false;

    if (el.auto.checked) saveItem(item);
  } catch (err) {
    item.status = 'error';
    item.error = state.stopRequested ? '已停止' : ('转换失败：' + ((err && err.message) || err));
    appendLog('✖ ' + ((err && err.message) || String(err)));
  } finally {
    state.current = null;
    try {
      await ffmpeg.deleteFile(inputName);
    } catch (e) { /* ignore */ }
    if (outputName) {
      try {
        await ffmpeg.deleteFile(outputName);
      } catch (e) { /* ignore */ }
    }
    updateItemRow(item);
  }
}

async function startAll() {
  if (state.running) return;
  state.running = true;
  state.stopRequested = false;
  renderList();
  updateQueueHint();

  const queue = state.items.filter(function (i) { return i.status !== 'done'; });
  for (let i = 0; i < queue.length; i += 1) {
    if (state.stopRequested) break;
    await convertOne(queue[i]);
  }

  state.running = false;
  state.stopRequested = false;
  renderList();
  updateQueueHint();
  appendLog('任务结束。');
}

function stopAll() {
  if (!state.running) return;
  state.stopRequested = true;
  appendLog('⏹ 正在停止当前任务…');
  try {
    if (ffmpeg) ffmpeg.terminate();
  } catch (e) { /* ignore */ }
  ffmpeg = null;
  loadPromise = null;
}

function saveItem(item) {
  if (!item.outBlob) return;
  const url = URL.createObjectURL(item.outBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = item.outName || 'output';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 60 * 1000);
  item.downloaded = true;
  updateItemRow(item);
}

/* ---------------- 事件绑定 ---------------- */
el.drop.addEventListener('click', function () { el.input.click(); });
el.input.addEventListener('change', function () {
  addFiles(el.input.files);
  el.input.value = '';
});

['dragenter', 'dragover'].forEach(function (name) {
  el.drop.addEventListener(name, function (event) {
    event.preventDefault();
    el.drop.classList.add('over');
  });
});
['dragleave', 'drop'].forEach(function (name) {
  el.drop.addEventListener(name, function (event) {
    event.preventDefault();
    el.drop.classList.remove('over');
  });
});
el.drop.addEventListener('drop', function (event) {
  if (event.dataTransfer && event.dataTransfer.files) addFiles(event.dataTransfer.files);
});

el.list.addEventListener('click', function (event) {
  const saveEl = event.target.closest('[data-save]');
  if (saveEl) {
    const item = state.items.find(function (i) { return i.id === saveEl.dataset.save; });
    if (item) saveItem(item);
    return;
  }
  const removeEl = event.target.closest('[data-remove]');
  if (removeEl) {
    if (state.running) return;
    state.items = state.items.filter(function (i) { return i.id !== removeEl.dataset.remove; });
    renderList();
  }
});

el.list.addEventListener('change', function (event) {
  const select = event.target.closest('[data-format]');
  if (!select) return;
  const item = state.items.find(function (i) { return i.id === select.dataset.format; });
  if (item) {
    item.format = select.value;
    if (item.status === 'done') {
      item.status = 'idle';
      item.outBlob = null;
      item.outSize = 0;
      item.progress = 0;
      renderList();
    }
  }
});

el.start.addEventListener('click', startAll);
el.stop.addEventListener('click', stopAll);
el.clear.addEventListener('click', function () {
  if (state.running) return;
  state.items = [];
  renderList();
});

renderList();
appendLog('转码工作台已就绪。所有转换均在本地浏览器内完成。');
