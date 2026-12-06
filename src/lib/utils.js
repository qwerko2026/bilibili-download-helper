/*
 * B站下载助手 - 通用工具（隔离世界）
 */
(function () {
  'use strict';

  const BDM = (window.BDM = window.BDM || {});
  const LOCAL_PREFIX = 'bdm_';
  const canExtStorage =
    typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;

  function readLocal(key) {
    try {
      const raw = localStorage.getItem(LOCAL_PREFIX + key);
      return raw ? JSON.parse(raw) : undefined;
    } catch (e) {
      return undefined;
    }
  }

  function writeLocal(key, value) {
    try {
      localStorage.setItem(LOCAL_PREFIX + key, JSON.stringify(value));
    } catch (e) {
      /* ignore */
    }
  }

  const storage = {
    get(key, fallback) {
      if (canExtStorage) {
        return new Promise(function (resolve) {
          try {
            chrome.storage.local.get([key], function (res) {
              if (chrome.runtime.lastError) {
                resolve(fallback !== undefined ? fallback : readLocal(key));
                return;
              }
              const value = res && res[key];
              resolve(value === undefined ? (fallback !== undefined ? fallback : readLocal(key)) : value);
            });
          } catch (e) {
            const local = readLocal(key);
            resolve(local === undefined ? fallback : local);
          }
        });
      }
      const local = readLocal(key);
      return Promise.resolve(local === undefined ? fallback : local);
    },
    set(key, value) {
      writeLocal(key, value);
      if (canExtStorage) {
        return new Promise(function (resolve) {
          try {
            chrome.storage.local.set({ [key]: value }, function () {
              resolve();
            });
          } catch (e) {
            resolve();
          }
        });
      }
      return Promise.resolve();
    }
  };

  function esc(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    let v = n;
    while (v >= 1024 && i < units.length - 1) {
      v /= 1024;
      i += 1;
    }
    return (i === 0 ? Math.round(v) : v.toFixed(v >= 100 ? 0 : 1)) + ' ' + units[i];
  }

  function fmtDuration(seconds) {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = function (n) {
      return n < 10 ? '0' + n : String(n);
    };
    return h > 0 ? h + ':' + pad(m) + ':' + pad(s) : m + ':' + pad(s);
  }

  function sanitizeFileName(name, maxLength) {
    const limit = maxLength || 120;
    let result = String(name || '未命名')
      .replace(/[\\/:*?"<>|\r\n\t]+/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^\.+/, '');
    if (result.length > limit) result = result.slice(0, limit).trim();
    return result || '未命名';
  }

  function normalizeUrl(url) {
    const value = String(url || '').trim();
    if (!value) return '';
    if (value.indexOf('//') === 0) return 'https:' + value;
    if (value.indexOf('http://') === 0) return 'https://' + value.slice(7);
    return value;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function sleep(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function throttle(fn, wait) {
    let lastTime = 0;
    let timer = null;
    let lastArgs = null;
    return function () {
      lastArgs = arguments;
      const self = this;
      const now = Date.now();
      const remaining = wait - (now - lastTime);
      if (remaining <= 0) {
        lastTime = now;
        fn.apply(self, lastArgs);
      } else if (!timer) {
        timer = setTimeout(function () {
          timer = null;
          lastTime = Date.now();
          fn.apply(self, lastArgs);
        }, remaining);
      }
    };
  }

  function sendMessage(message) {
    return new Promise(function (resolve, reject) {
      try {
        chrome.runtime.sendMessage(message, function (response) {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          resolve(response);
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  function base64ToBlob(base64, contentType) {
    const binary = atob(base64);
    const length = binary.length;
    const bytes = new Uint8Array(length);
    for (let i = 0; i < length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: contentType || 'application/octet-stream' });
  }

  /* 封面格式转换：jpeg / png / webp */
  async function convertImage(blob, format) {
    if (!format || format === 'original') return blob;
    let type = 'image/jpeg';
    if (format === 'png') type = 'image/png';
    else if (format === 'webp') type = 'image/webp';

    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (type === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(bitmap, 0, 0);
    try {
      if (bitmap.close) bitmap.close();
    } catch (e) {
      /* ignore */
    }

    return new Promise(function (resolve, reject) {
      canvas.toBlob(
        function (out) {
          if (out) resolve(out);
          else reject(new Error('封面格式转换失败'));
        },
        type,
        0.94
      );
    });
  }

  /* 音频解码（WAV / MP3 转码共用） */
  async function decodeAudio(blob) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) throw new Error('当前浏览器不支持音频解码');
    const ctx = new Ctx();
    try {
      if (ctx.state === 'suspended' && ctx.resume) {
        try {
          await ctx.resume();
        } catch (e) {
          /* ignore */
        }
      }
      const buffer = await blob.arrayBuffer();
      return await ctx.decodeAudioData(buffer);
    } finally {
      try {
        ctx.close();
      } catch (e) {
        /* ignore */
      }
    }
  }

  function floatToInt16(input) {
    const output = new Int16Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      let sample = input[i];
      if (sample > 1) sample = 1;
      else if (sample < -1) sample = -1;
      output[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    }
    return output;
  }

  /* 音轨转 WAV（PCM 16bit）：完全本地解码 */
  async function audioToWav(blob) {
    const audio = await decodeAudio(blob);
    const channels = Math.min(audio.numberOfChannels || 1, 2);
    const sampleRate = audio.sampleRate;
    const frames = audio.length;
    const dataSize = frames * channels * 2;
    const out = new ArrayBuffer(44 + dataSize);
    const view = new DataView(out);

    const writeString = function (offset, text) {
      for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
    };

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * channels * 2, true);
    view.setUint16(32, channels * 2, true);
    view.setUint16(34, 16, true);
    writeString(36, 'data');
    view.setUint32(40, dataSize, true);

    const channelData = [];
    for (let c = 0; c < channels; c += 1) channelData.push(audio.getChannelData(c));

    let offset = 44;
    for (let i = 0; i < frames; i += 1) {
      for (let c = 0; c < channels; c += 1) {
        let sample = channelData[c][i];
        if (sample > 1) sample = 1;
        else if (sample < -1) sample = -1;
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
    }

    return new Blob([out], { type: 'audio/wav' });
  }

  const MP3_SAMPLE_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];

  async function resampleForMp3(audio) {
    if (MP3_SAMPLE_RATES.indexOf(audio.sampleRate) >= 0) return audio;
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OfflineCtx) throw new Error('当前浏览器不支持音频重采样，无法转为 MP3');
    const channels = Math.min(audio.numberOfChannels || 1, 2);
    const sampleRate = 48000;
    const length = Math.max(1, Math.ceil(audio.duration * sampleRate));
    const offline = new OfflineCtx(channels, length, sampleRate);
    const source = offline.createBufferSource();
    source.buffer = audio;
    source.connect(offline.destination);
    source.start(0);
    return await offline.startRendering();
  }

  /* 音轨转 MP3（192kbps）：使用随扩展本地加载的 lamejs 编码器，不联网 */
  async function audioToMp3(blob, bitrate) {
    if (!window.lamejs && typeof lamejs !== 'undefined') window.lamejs = lamejs;
    const Encoder = window.lamejs && window.lamejs.Mp3Encoder;
    if (!Encoder) throw new Error('MP3 编码器未加载');

    const audio = await resampleForMp3(await decodeAudio(blob));
    const channels = Math.min(audio.numberOfChannels || 1, 2);
    const encoder = new Encoder(channels, audio.sampleRate, bitrate || 192);
    const left = floatToInt16(audio.getChannelData(0));
    const right = channels > 1 ? floatToInt16(audio.getChannelData(1)) : null;
    const blockSize = 1152;
    const chunks = [];
    let blocks = 0;

    for (let start = 0; start < left.length; start += blockSize) {
      const end = Math.min(left.length, start + blockSize);
      const leftBlock = left.subarray(start, end);
      const audioBuffer = right
        ? encoder.encodeBuffer(leftBlock, right.subarray(start, end))
        : encoder.encodeBuffer(leftBlock);
      if (audioBuffer && audioBuffer.length) chunks.push(audioBuffer);
      blocks += 1;
      /* 定期让出主线程，避免转码时面板卡住 */
      if (blocks % 40 === 0) {
        await new Promise(function (resolve) {
          setTimeout(resolve, 0);
        });
      }
    }

    const tail = encoder.flush();
    if (tail && tail.length) chunks.push(tail);
    return new Blob(chunks, { type: 'audio/mpeg' });
  }

  BDM.utils = {
    storage,
    esc,
    fmtBytes,
    fmtDuration,
    sanitizeFileName,
    normalizeUrl,
    clamp,
    sleep,
    throttle,
    sendMessage,
    base64ToBlob,
    convertImage,
    audioToWav,
    audioToMp3
  };
})();
