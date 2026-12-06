/*
 * B站下载助手 - 页面世界（MAIN world）网络拦截器
 *
 * 只做一件事：在网络层捕获 B 站播放器自己请求的 playurl / __playinfo__ 数据，
 * 通过 window.postMessage 交给扩展的隔离世界脚本。
 *
 * 不解析页面 DOM、不修改播放器行为，因此不随页面结构改版而失效；
 * 页面脚本也可通过 window.__BDM_PAGE_BRIDGE__ 判断桥接是否已注入。
 */
(function () {
  'use strict';

  const BRIDGE_FLAG = '__BDM_PAGE_BRIDGE__';
  if (window[BRIDGE_FLAG]) return;
  try {
    Object.defineProperty(window, BRIDGE_FLAG, { value: true, configurable: false });
  } catch (e) {
    window[BRIDGE_FLAG] = true;
  }

  const TAG = '__BDM__';
  const PLAYURL_RE = /\/playurl(\?|$)/i;

  function post(kind, payload) {
    try {
      window.postMessage({ [TAG]: true, kind: kind, payload: payload }, location.origin);
    } catch (e) {
      /* 忽略消息通道异常 */
    }
  }

  function isPlayurl(url) {
    return typeof url === 'string' && PLAYURL_RE.test(url);
  }

  function getRequestUrl(input) {
    try {
      if (typeof input === 'string') return input;
      if (input && typeof input.url === 'string') return input.url;
      if (input && typeof input.href === 'string') return input.href;
    } catch (e) {
      /* ignore */
    }
    return '';
  }

  /* ---------- fetch 拦截 ---------- */
  try {
    const nativeFetch = window.fetch;
    if (typeof nativeFetch === 'function') {
      window.fetch = function () {
        const args = arguments;
        const url = getRequestUrl(args[0]);
        const promise = nativeFetch.apply(this, args);
        if (isPlayurl(url)) {
          promise
            .then(function (res) {
              try {
                res
                  .clone()
                  .json()
                  .then(function (data) {
                    if (data) post('playurl', { url: url, data: data });
                  })
                  .catch(function () {});
              } catch (e) {
                /* ignore */
              }
              return res;
            })
            .catch(function () {});
        }
        return promise;
      };
    }
  } catch (e) {
    /* 保持页面原生 fetch */
  }

  /* ---------- XMLHttpRequest 拦截（播放器旧链路兜底） ---------- */
  try {
    const NativeXHR = window.XMLHttpRequest;
    if (NativeXHR && NativeXHR.prototype) {
      const nativeOpen = NativeXHR.prototype.open;
      const nativeSend = NativeXHR.prototype.send;

      NativeXHR.prototype.open = function (method, url) {
        try {
          this.__bdmRequestUrl = url;
        } catch (e) {
          /* ignore */
        }
        return nativeOpen.apply(this, arguments);
      };

      NativeXHR.prototype.send = function () {
        const xhr = this;
        try {
          xhr.addEventListener('load', function () {
            try {
              const url = xhr.responseURL || xhr.__bdmRequestUrl;
              if (!isPlayurl(url)) return;
              let data = null;
              const type = xhr.responseType;
              if (type === '' || type === 'text') {
                data = JSON.parse(xhr.responseText);
              } else if (type === 'json') {
                data = xhr.response;
              }
              if (data) post('playurl', { url: url, data: data });
            } catch (e) {
              /* ignore */
            }
          });
        } catch (e) {
          /* ignore */
        }
        return nativeSend.apply(this, arguments);
      };
    }
  } catch (e) {
    /* 保持页面原生 XHR */
  }

  /* ---------- 初始播放信息 __playinfo__ 捕获 ---------- */
  function sendPlayinfo(value) {
    try {
      if (value && value.data) post('playinfo', { url: location.href, data: value });
    } catch (e) {
      /* ignore */
    }
  }

  try {
    const existing = window.__playinfo__;
    if (existing) sendPlayinfo(existing);

    let stored = existing;
    Object.defineProperty(window, '__playinfo__', {
      configurable: true,
      enumerable: true,
      get: function () {
        return stored;
      },
      set: function (value) {
        stored = value;
        sendPlayinfo(value);
      }
    });
  } catch (e) {
    /* 页面自行定义了不可配置属性时放弃，不影响后续 fetch 拦截 */
  }

  /* ---------- 页面初始状态 __INITIAL_STATE__（标题/分P等提示信息） ---------- */
  function readInitialState() {
    try {
      const state = window.__INITIAL_STATE__;
      if (!state) return null;
      const videoData = state.videoData || {};
      const pages = Array.isArray(videoData.pages) ? videoData.pages : [];
      return {
        bvid: state.bvid || videoData.bvid || '',
        aid: state.aid || videoData.aid || 0,
        title: videoData.title || '',
        cover: videoData.pic || '',
        owner: (videoData.owner && videoData.owner.name) || '',
        duration: videoData.duration || 0,
        p: state.p || 1,
        pages: pages.map(function (p) {
          return { cid: p.cid, page: p.page, part: p.part || '', duration: p.duration || 0 };
        })
      };
    } catch (e) {
      return null;
    }
  }

  function postState() {
    const brief = readInitialState();
    if (brief) post('state', brief);
  }

  postState();
  setTimeout(postState, 600);
  setTimeout(postState, 2000);
  window.addEventListener('load', function () {
    setTimeout(postState, 400);
    setTimeout(function () {
      try {
        sendPlayinfo(window.__playinfo__);
      } catch (e) {
        /* ignore */
      }
    }, 1000);
  });

  /* ---------- SPA 路由变化通知 ---------- */
  let lastHref = location.href;
  setInterval(function () {
    if (location.href !== lastHref) {
      lastHref = location.href;
      post('nav', { url: lastHref });
      setTimeout(postState, 400);
      setTimeout(postState, 1800);
    }
  }, 900);
})();
