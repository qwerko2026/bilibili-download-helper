/*
 * B站下载助手 - 后台脚本（Service Worker / Firefox Event Page）
 * 职责：
 *   1. 首次安装时写入默认设置；
 *   2. 为封面等小体积跨域资源提供代理抓取（媒体流由页面上下文直接抓取，不经过这里）。
 */
'use strict';

const STORAGE_KEY_SETTINGS = 'bdm:settings';
const MAX_PROXY_SIZE = 20 * 1024 * 1024; // 20MB，仅用于封面等小文件

const DEFAULT_SETTINGS = {
  video: { enabled: true, key: null },
  audio: { enabled: true, key: null, format: 'm4a' },
  cover: { enabled: false, format: 'jpeg' }
};

try {
  chrome.runtime.onInstalled.addListener(function () {
    chrome.storage.local.get([STORAGE_KEY_SETTINGS], function (res) {
      if (!res || !res[STORAGE_KEY_SETTINGS]) {
        chrome.storage.local.set({ [STORAGE_KEY_SETTINGS]: DEFAULT_SETTINGS });
      }
    });
  });
} catch (e) {
  /* 忽略：非扩展环境 */
}

/* 打开本地转码工作台（扩展内页面） */
function openTranscodePage() {
  try {
    chrome.tabs.create({ url: chrome.runtime.getURL('pages/transcode.html') });
  } catch (e) {
    /* 忽略：非扩展环境 */
  }
}

try {
  if (chrome.action && chrome.action.onClicked) {
    chrome.action.onClicked.addListener(openTranscodePage);
  }
} catch (e) {
  /* 忽略 */
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

async function fetchBinary(url) {
  if (!/^https?:/i.test(url)) throw new Error('不支持的地址');
  const res = await fetch(url, { credentials: 'include' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const length = Number(res.headers.get('content-length') || 0);
  if (length > MAX_PROXY_SIZE) throw new Error('文件过大，请直接在页面中下载');
  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  const buffer = await res.arrayBuffer();
  if (buffer.byteLength > MAX_PROXY_SIZE) throw new Error('文件过大，请直接在页面中下载');
  return { base64: arrayBufferToBase64(buffer), contentType };
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || !msg.type) return;

  if (msg.type === 'bdm:fetch-binary') {
    fetchBinary(msg.url)
      .then(function (result) {
        sendResponse(Object.assign({ ok: true }, result));
      })
      .catch(function (err) {
        sendResponse({ ok: false, error: (err && err.message) || String(err) });
      });
    return true; // 异步响应
  }

  if (msg.type === 'bdm:open-transcode') {
    openTranscodePage();
    sendResponse({ ok: true });
    return true;
  }

  if (msg.type === 'bdm:ping') {
    sendResponse({ ok: true, version: chrome.runtime.getManifest().version });
    return true;
  }
});
