/*
 * B站下载助手 - 内容脚本主流程
 *  - 页面上下文识别（视频 / 番剧 / 课程 / 其他）
 *  - 资源获取（优先使用播放器真实请求，其次调用官方接口）
 *  - 视频 / 音频 / 封面下载、批量队列、进度展示
 */
(function () {
  'use strict';

  const BDM = window.BDM;
  if (!BDM || !BDM.Panel || !BDM.api || !BDM.utils) return;

  const utils = BDM.utils;
  const api = BDM.api;

  const TASK_KIND_LABELS = { video: '视频', audio: '音频', cover: '封面' };
  const CAPTURE_TTL = 20 * 60 * 1000;

  const state = {
    page: { kind: 'other', title: '', cover: '', bvid: '', epId: '', seasonId: '', owner: '', duration: 0, pages: [] },
    view: null,
    pageIndex: 0,
    cid: null,
    analysis: null,
    captured: null,
    capturedAt: 0,
    capturedCid: null,
    capturedHref: '',
    fetching: false,
    streamSeq: 0,
    batch: [],
    tasks: [],
    taskSeq: 0,
    running: false,
    stopAll: false,
    currentController: null,
    applyTimer: null
  };

  const panel = new BDM.Panel();
  panel.mount();
  bindPanel();

  window.addEventListener('message', onPageMessage);
  init();

  async function init() {
    loadAccount();
    await refreshPageContext();

    let lastHref = location.href;
    setInterval(function () {
      if (location.href !== lastHref) {
        lastHref = location.href;
        onNavigate();
      }
    }, 800);
  }

  function bindPanel() {
    panel.on('refreshStreams', function () {
      refreshStreams({ force: true });
    });
    panel.on('downloadCurrent', downloadCurrent);
    panel.on('downloadAll', downloadCurrent);
    panel.on('pageChange', selectPage);
    panel.on('scanBatch', scanBatch);
    panel.on('downloadBatch', downloadBatch);
    panel.on('cancelTask', cancelTask);
    panel.on('stopAll', stopAll);
    panel.on('clearDone', clearDone);
    panel.on('openTranscode', function () {
      utils.sendMessage({ type: 'bdm:open-transcode' }).catch(function () {
        /* 后台不可用时忽略 */
      });
    });
    panel.on('tabChange', function (tab) {
      if (tab === 'batch' && !state.batch.length) scanBatch();
    });
    panel.on('open', function () {
      if (state.page.kind !== 'other' && !state.analysis && !state.fetching) {
        refreshStreams({ silent: true });
      }
    });
  }

  /* ---------------- 页面识别 ---------------- */
  function detectPage() {
    const url = location.href;
    const bvMatch = url.match(/\/video\/(BV[0-9A-Za-z]+)/);
    const epMatch = url.match(/\/(?:bangumi|cheese)\/play\/ep(\d+)/);
    const ssMatch = url.match(/\/(?:bangumi|cheese)\/play\/ss(\d+)/);
    const pMatch = url.match(/[?&]p=(\d+)/);

    let kind = 'other';
    if (bvMatch) kind = 'video';
    else if (epMatch || ssMatch) kind = /\/cheese\//.test(url) ? 'cheese' : 'bangumi';

    return {
      kind: kind,
      bvid: bvMatch ? bvMatch[1] : '',
      epId: epMatch ? epMatch[1] : '',
      seasonId: ssMatch ? ssMatch[1] : '',
      pageIndex: pMatch ? Math.max(0, Number(pMatch[1]) - 1) : 0,
      url: url
    };
  }

  function domTitle() {
    const meta = document.querySelector('meta[property="og:title"]');
    let title = meta && meta.content;
    if (!title) {
      const heading = document.querySelector(
        'h1.video-title, .video-title h1, #viewbox_report h1, .mediainfo_mediaTitle, h1[title], h1'
      );
      title = heading && (heading.getAttribute('title') || heading.textContent);
    }
    if (!title) title = document.title;
    return String(title || '')
      .replace(/\s*[-—]\s*哔哩哔哩.*$/, '')
      .trim();
  }

  function domCover() {
    const meta =
      document.querySelector('meta[property="og:image"]') ||
      document.querySelector('meta[itemprop="image"]');
    return meta ? utils.normalizeUrl(meta.content) : '';
  }

  function buildPageInfo() {
    const view = state.view;
    let pages = [];
    if (view && Array.isArray(view.pages) && view.pages.length) {
      pages = view.pages.map(function (item, index) {
        return {
          index: index,
          label: ('P' + item.page + ' ' + (item.part || '')).trim(),
          cid: item.cid
        };
      });
    } else if (Array.isArray(state.page.pages) && state.page.pages.length) {
      pages = state.page.pages;
    }

    return {
      kind: state.page.kind,
      title: state.page.title || (view && view.title) || domTitle(),
      cover: state.page.cover || (view && view.pic) || domCover(),
      owner: state.page.owner || (view && view.owner && view.owner.name) || '',
      duration: state.page.duration || (view && view.duration) || 0,
      bvid: state.page.bvid || '',
      epId: state.page.epId || '',
      seasonId: state.page.seasonId || '',
      pages: pages,
      pageIndex: state.pageIndex
    };
  }

  async function loadAccount() {
    try {
      const nav = await api.getNav();
      const data = (nav && nav.data) || {};
      panel.setAccount({
        isLogin: !!data.isLogin,
        vip: data.vipStatus === 1 || data.vipStatus === 2,
        name: data.uname || ''
      });
    } catch (e) {
      panel.setAccount({ isLogin: false, vip: false, name: '' });
    }
  }

  function onNavigate() {
    state.streamSeq += 1;
    state.fetching = false;
    state.view = null;
    state.analysis = null;
    state.captured = null;
    state.capturedAt = 0;
    state.capturedCid = null;
    state.capturedHref = '';
    state.pageIndex = 0;
    state.cid = null;
    state.batch = [];
    panel.setBatch([]);
    refreshPageContext();
  }

  async function refreshPageContext() {
    state.streamSeq += 1;
    state.fetching = false;
    const detected = detectPage();
    state.page = {
      kind: detected.kind,
      title: domTitle(),
      cover: domCover(),
      bvid: detected.bvid,
      epId: detected.epId,
      seasonId: detected.seasonId,
      owner: '',
      duration: 0,
      pages: []
    };
    state.pageIndex = detected.pageIndex;
    state.cid = null;
    state.view = null;
    state.analysis = null;
    panel.setPage(buildPageInfo());
    panel.setStreams(null);

    if (detected.kind !== 'video' && detected.kind !== 'bangumi' && detected.kind !== 'cheese') {
      return;
    }

    if (detected.kind === 'video' && detected.bvid) {
      try {
        const view = await api.getVideoView(detected.bvid);
        if (state.page.bvid !== detected.bvid) return;
        state.view = view;
        const pages = Array.isArray(view.pages) && view.pages.length ? view.pages : [];
        if (pages.length) {
          state.pageIndex = Math.min(state.pageIndex, pages.length - 1);
          const current = pages[state.pageIndex] || pages[0];
          state.cid = current.cid;
          state.page.pages = pages.map(function (item, index) {
            return {
              index: index,
              label: ('P' + item.page + ' ' + (item.part || '')).trim(),
              cid: item.cid
            };
          });
        } else {
          state.cid = view.cid || null;
        }
        state.page.title = view.title || state.page.title;
        state.page.cover = utils.normalizeUrl(view.pic) || state.page.cover;
        state.page.owner = (view.owner && view.owner.name) || '';
        state.page.duration = view.duration || 0;
        panel.setPage(buildPageInfo());

        if (state.captured) {
          state.capturedCid = state.cid;
          state.capturedHref = location.href;
          applyPlayurl(state.captured, '页面播放器');
        } else {
          refreshStreams({ silent: true });
        }
      } catch (error) {
        panel.setStatus('视频信息获取失败：' + (error.message || '未知错误'), 'warn');
        if (state.captured) applyPlayurl(state.captured, '页面播放器');
      }
      return;
    }

    /* 番剧 / 课程：优先使用播放器捕获的数据 */
    if (state.captured) applyPlayurl(state.captured, '页面播放器');
    else refreshStreams({ silent: true });
  }

  /* ---------------- 页面消息 ---------------- */
  function onPageMessage(event) {
    if (event.source !== window) return;
    const message = event.data;
    if (!message || message.__BDM__ !== true) return;

    if (message.kind === 'playurl') {
      const data = message.payload && message.payload.data;
      if (!data) return;
      state.captured = data;
      state.capturedAt = Date.now();
      state.capturedCid = state.cid;
      state.capturedHref = location.href;
      scheduleApplyCaptured();
      return;
    }

    if (message.kind === 'playinfo') {
      const payload = message.payload && message.payload.data;
      const data = payload && payload.data ? payload.data : payload;
      if (!data) return;
      state.captured = data;
      state.capturedAt = Date.now();
      state.capturedCid = state.cid;
      state.capturedHref = location.href;
      scheduleApplyCaptured();
      return;
    }

    if (message.kind === 'state') {
      const info = message.payload || {};
      if (!info.bvid) return;
      if (state.page.bvid && state.page.bvid !== info.bvid) return;
      if (!state.page.bvid) state.page.bvid = info.bvid;
      if (!state.page.title && info.title) state.page.title = info.title;
      if (!state.page.cover && info.cover) state.page.cover = utils.normalizeUrl(info.cover);
      if (!state.page.owner && info.owner) state.page.owner = info.owner;

      if (!state.view && Array.isArray(info.pages) && info.pages.length) {
        state.page.pages = info.pages.map(function (item, index) {
          return {
            index: index,
            label: ('P' + item.page + ' ' + (item.part || '')).trim(),
            cid: item.cid
          };
        });
        state.pageIndex = Math.min(state.pageIndex, info.pages.length - 1);
        state.cid = state.cid || info.pages[state.pageIndex].cid;
      }
      panel.setPage(buildPageInfo());

      if (!state.analysis && !state.fetching && !state.captured) {
        setTimeout(function () {
          if (!state.analysis && !state.fetching && !state.captured) refreshStreams({ silent: true });
        }, 900);
      }
    }
  }

  function scheduleApplyCaptured() {
    clearTimeout(state.applyTimer);
    state.applyTimer = setTimeout(function () {
      if (!state.captured) return;
      if (state.capturedHref !== location.href) return;
      if (state.page.kind !== 'video' && state.page.kind !== 'bangumi' && state.page.kind !== 'cheese') return;
      applyPlayurl(state.captured, '页面播放器');
    }, 350);
  }

  function applyPlayurl(raw, source) {
    if (state.page.kind === 'other') return;
    const analysis = api.analyzePlayurl(raw);
    if (!analysis.videos.length && !analysis.durls.length) {
      panel.setStreams(null);
      panel.setStatus('未捕获到可用视频流：请确认已播放视频，或账号是否有观看权限', 'warn');
      return;
    }
    state.analysis = analysis;
    state.fetching = false;
    panel.setStreams(analysis, { source: source, at: Date.now() });
    panel.setStatus(
      '资源就绪：' + analysis.videos.length + ' 条视频流 · ' + analysis.audios.length + ' 条音轨' +
        (source ? ' · 来源：' + source : '')
    );
  }

  function currentCid() {
    if (state.cid) return state.cid;
    if (state.view && state.view.pages && state.view.pages[state.pageIndex]) {
      return state.view.pages[state.pageIndex].cid;
    }
    return null;
  }

  async function refreshStreams(options) {
    const opts = options || {};
    if (state.fetching) return;
    if (state.page.kind === 'other') {
      panel.setStatus('当前页面不是视频播放页', 'warn');
      return;
    }

    const ctx = state.page;
    const freshCapture =
      state.captured &&
      Date.now() - state.capturedAt < CAPTURE_TTL &&
      state.capturedHref === location.href;

    if (!opts.force && freshCapture && !state.analysis) {
      state.capturedCid = currentCid();
      applyPlayurl(state.captured, '页面播放器');
      return;
    }

    state.fetching = true;
    panel.setLoading(true);
    panel.setStatus('正在获取播放资源…');

    const seq = state.streamSeq;
    const href = location.href;

    try {
      if (!opts.force && freshCapture) {
        applyPlayurl(state.captured, '页面播放器');
        return;
      }

      const data = await api.getPlayurl({
        bvid: ctx.bvid,
        cid: ctx.kind === 'video' ? currentCid() : null,
        epId: ctx.epId,
        seasonId: ctx.seasonId,
        force: opts.force
      });
      if (seq !== state.streamSeq || href !== location.href) return;
      applyPlayurl(data, '官方接口');
    } catch (error) {
      if (seq !== state.streamSeq || href !== location.href) return;
      if (state.captured) {
        applyPlayurl(state.captured, '页面播放器（缓存）');
        panel.toast('接口获取失败，已使用播放器捕获的数据', 'warn');
      } else {
        panel.setStreams(null);
        panel.setStatus('获取失败：' + (error.message || '未知错误') + '。请播放视频后点击刷新', 'error');
      }
    } finally {
      if (seq === state.streamSeq) {
        state.fetching = false;
        panel.setLoading(false);
      }
    }
  }

  function selectPage(index) {
    const pages = (state.view && state.view.pages) || [];
    const target = pages[index];
    if (!target) return;
    state.streamSeq += 1;
    state.fetching = false;
    state.pageIndex = index;
    state.cid = target.cid;
    state.captured = null;
    state.capturedAt = 0;
    state.capturedCid = null;
    state.analysis = null;
    panel.setPage(buildPageInfo());
    panel.setStreams(null);
    refreshStreams({ force: true });
  }

  /* ---------------- 下载任务 ---------------- */
  function createTask(spec) {
    state.taskSeq += 1;
    const task = {
      id: 'task-' + state.taskSeq,
      kind: spec.kind,
      title: spec.name,
      label: spec.label || '',
      status: 'pending',
      progress: 0,
      received: 0,
      total: 0,
      error: '',
      controller: null
    };
    state.tasks.push(task);
    panel.upsertTask(task);
    return task;
  }

  function abortError() {
    const error = new Error('已停止');
    error.name = 'AbortError';
    return error;
  }

  async function runSpecs(specs) {
    let failed = 0;
    for (let i = 0; i < specs.length; i += 1) {
      if (state.stopAll) throw abortError();
      const spec = specs[i];
      const task = createTask(spec);
      const controller = new AbortController();
      task.controller = controller;
      state.currentController = controller;

      try {
        await executeSpec(spec, task, controller.signal);
      } catch (error) {
        if (error && error.name === 'AbortError') {
          task.status = 'canceled';
          panel.upsertTask(task);
          /* 仅“全部停止”中断整个队列；取消单个任务时继续后续资源 */
          if (state.stopAll) throw abortError();
        } else {
          task.status = 'error';
          task.error = (error && error.message) || '下载失败';
          panel.upsertTask(task);
          failed += 1;
          panel.toast((TASK_KIND_LABELS[spec.kind] || '资源') + '下载失败：' + task.error, 'error');
        }
      } finally {
        if (state.currentController === controller) state.currentController = null;
      }
      await utils.sleep(150);
    }
    return failed;
  }

  async function executeSpec(spec, task, signal) {
    task.status = 'running';
    panel.upsertTask(task);

    const onProgress = utils.throttle(function (progress) {
      task.received = progress.received || 0;
      task.total = progress.total || 0;
      task.progress = task.total ? Math.min(1, task.received / task.total) : 0;
      panel.upsertTask(task);
    }, 150);

    let blob;
    if (spec.kind === 'cover') {
      blob = await fetchCoverBlob(spec.urls[0], signal);
      task.progress = 0.5;
      panel.upsertTask(task);
      if (spec.format && spec.format !== 'original') {
        blob = await utils.convertImage(blob, spec.format);
      }
    } else {
      blob = await fetchFirstAvailable(spec.urls, signal, onProgress);
      if (spec.kind === 'audio' && (spec.format === 'wav' || spec.format === 'mp3')) {
        task.status = 'converting';
        task.progress = 0;
        panel.upsertTask(task);
        blob = spec.format === 'mp3' ? await utils.audioToMp3(blob) : await utils.audioToWav(blob);
      }
    }

    task.received = blob.size;
    task.total = blob.size;
    task.progress = 1;
    saveBlob(blob, spec.name);
    task.status = 'success';
    panel.upsertTask(task);
  }

  async function fetchFirstAvailable(urls, signal, onProgress) {
    let lastError = null;
    const list = (urls || []).filter(Boolean);
    for (let i = 0; i < list.length; i += 1) {
      try {
        return await fetchBlob(list[i], signal, onProgress);
      } catch (error) {
        if (error && error.name === 'AbortError') throw error;
        lastError = error;
      }
    }
    throw lastError || new Error('没有可用的下载地址');
  }

  async function fetchBlob(url, signal, onProgress) {
    const response = await fetch(url, {
      credentials: 'include',
      referrerPolicy: 'strict-origin-when-cross-origin',
      signal: signal
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const contentType = response.headers.get('content-type') || '';
    if (/text\/html/i.test(contentType)) throw new Error('服务器返回了网页而不是媒体数据');
    const total = Number(response.headers.get('content-length') || 0);
    const type = contentType.split(';')[0] || 'application/octet-stream';

    if (!response.body || typeof response.body.getReader !== 'function') {
      const blob = await response.blob();
      if (onProgress) onProgress({ received: blob.size, total: blob.size || total });
      return blob;
    }

    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    for (;;) {
      const step = await reader.read();
      if (step.done) break;
      chunks.push(step.value);
      received += step.value.length;
      if (onProgress) onProgress({ received: received, total: total });
    }
    return new Blob(chunks, { type: type });
  }

  async function fetchCoverBlob(url, signal) {
    if (!url) throw new Error('缺少封面地址');
    try {
      return await fetchBlob(url, signal);
    } catch (error) {
      if (error && error.name === 'AbortError') throw error;
      /* 跨域受限时，交由后台脚本代理抓取（仅小文件） */
      const result = await utils.sendMessage({ type: 'bdm:fetch-binary', url: url });
      if (!result || !result.ok) {
        throw new Error((result && result.error) || error.message || '封面获取失败');
      }
      return utils.base64ToBlob(result.base64, result.contentType);
    }
  }

  function saveBlob(blob, filename) {
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = utils.sanitizeFileName(filename, 150);
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    (document.body || document.documentElement).appendChild(anchor);
    anchor.click();
    setTimeout(function () {
      try {
        anchor.remove();
        URL.revokeObjectURL(objectUrl);
      } catch (e) {
        /* ignore */
      }
    }, 60000);
  }

  function namingBase() {
    const title = state.page.title || (state.view && state.view.title) || 'bilibili视频';
    let name = utils.sanitizeFileName(title, 80);
    if (state.page.bvid) name += ' [' + state.page.bvid + ']';
    if (state.view && state.view.pages && state.view.pages.length > 1) {
      const current = state.view.pages[state.pageIndex];
      if (current) name += ' P' + current.page;
    }
    return name;
  }

  function buildSpecs(selection, analysis, coverUrl, baseName) {
    const specs = [];

    if (selection.video.enabled) {
      if (selection.video.key && selection.video.key.indexOf('durl|') === 0) {
        const index = Number(selection.video.key.split('|')[1]) || 0;
        const item = analysis.durls[index] || analysis.durls[0];
        if (item) {
          specs.push({
            kind: 'video',
            name: baseName + (item.isFlv ? '-视频.flv' : '-视频.mp4'),
            urls: item.urls,
            label: '完整视频'
          });
        }
      } else {
        const item = api.pickVideo(analysis, selection.video.key);
        if (item) {
          specs.push({
            kind: 'video',
            name: baseName + '-视频.mp4',
            urls: item.urls,
            label: item.qualityLabel + ' · ' + item.codecLabel
          });
        }
      }
    }

    if (selection.audio.enabled && analysis.audios.length) {
      const item = api.pickAudio(analysis, selection.audio.key);
      if (item) {
        const wantWav = selection.audio.format === 'wav';
        const wantMp3 = selection.audio.format === 'mp3';
        let ext = 'm4a';
        if (wantWav) ext = 'wav';
        else if (wantMp3) ext = 'mp3';
        else if (item.kind === 'flac') ext = 'flac';
        specs.push({
          kind: 'audio',
          name: baseName + '-音频.' + ext,
          urls: item.urls,
          format: wantWav ? 'wav' : wantMp3 ? 'mp3' : 'raw',
          label: item.label
        });
      }
    }

    if (selection.cover.enabled && coverUrl) {
      const format = selection.cover.format || 'jpeg';
      const ext = format === 'png' ? 'png' : format === 'webp' ? 'webp' : 'jpg';
      specs.push({
        kind: 'cover',
        name: baseName + '-封面.' + ext,
        urls: [coverUrl],
        format: format,
        label: '封面'
      });
    }

    return specs;
  }

  async function downloadCurrent() {
    if (state.running) {
      panel.toast('已有下载任务进行中', 'warn');
      return;
    }
    if (!state.analysis) {
      await refreshStreams({ force: true });
    }
    if (!state.analysis) {
      panel.toast('暂未获取到可下载资源', 'error');
      return;
    }

    const selection = panel.getSelection();
    if (!selection.video.enabled && !selection.audio.enabled && !selection.cover.enabled) {
      panel.toast('请至少勾选一种资源', 'warn');
      return;
    }

    const coverUrl =
      utils.normalizeUrl(state.page.cover) ||
      utils.normalizeUrl(state.view && state.view.pic) ||
      domCover();
    const specs = buildSpecs(selection, state.analysis, coverUrl, namingBase());
    if (!specs.length) {
      panel.toast('当前资源中没有可下载的内容', 'error');
      return;
    }

    state.running = true;
    state.stopAll = false;
    panel.setBusy(true);
    panel.setStatus('开始下载…');

    let failed = 0;
    try {
      failed = await runSpecs(specs);
    } catch (error) {
      if (!(error && error.name === 'AbortError')) {
        panel.toast('下载失败：' + (error.message || '未知错误'), 'error');
      }
    } finally {
      state.running = false;
      panel.setBusy(false);
      if (state.stopAll) panel.setStatus('下载已停止');
      else if (failed > 0) panel.setStatus('下载完成，但有 ' + failed + ' 个资源失败', 'warn');
      else panel.setStatus('下载完成');
    }
  }

  /* ---------------- 批量下载 ---------------- */
  function scanBatch() {
    const found = new Map();
    const anchors = document.querySelectorAll('a[href*="/video/"]');

    for (let i = 0; i < anchors.length && found.size < 200; i += 1) {
      const anchor = anchors[i];
      const href = anchor.href || '';
      const match = href.match(/\/video\/(BV[0-9A-Za-z]+)/);
      if (!match) continue;
      const bvid = match[1];
      if (found.has(bvid)) continue;

      let title = (anchor.getAttribute('title') || anchor.textContent || '').replace(/\s+/g, ' ').trim();
      const scope = anchor.closest('li, .bili-video-card, .video-item, .small-item, div');
      if (!title && scope) {
        title = (scope.textContent || '').replace(/\s+/g, ' ').trim();
      }

      let cover = '';
      const img =
        anchor.querySelector('img') ||
        (scope ? scope.querySelector('img') : null);
      if (img) cover = img.getAttribute('src') || img.getAttribute('data-src') || '';

      found.set(bvid, {
        bvid: bvid,
        title: title.slice(0, 90) || bvid,
        cover: utils.normalizeUrl(cover)
      });
    }

    if (state.page.bvid && !found.has(state.page.bvid)) {
      found.set(state.page.bvid, {
        bvid: state.page.bvid,
        title: state.page.title || state.page.bvid,
        cover: state.page.cover || ''
      });
    }

    state.batch = Array.from(found.values());
    panel.setBatch(state.batch);
    panel.setStatus('已扫描到 ' + state.batch.length + ' 个视频');
    if (!state.batch.length) panel.toast('当前页面没有找到视频链接', 'warn');
  }

  async function downloadBatch(bvids) {
    if (!bvids || !bvids.length) {
      panel.toast('请先选择要下载的视频', 'warn');
      return;
    }
    if (state.running) {
      panel.toast('已有下载任务进行中', 'warn');
      return;
    }

    const selection = panel.getSelection();
    if (!selection.video.enabled && !selection.audio.enabled && !selection.cover.enabled) {
      panel.toast('请至少勾选一种资源', 'warn');
      return;
    }

    state.running = true;
    state.stopAll = false;
    panel.setBusy(true);

    let success = 0;
    let failed = 0;

    for (let i = 0; i < bvids.length; i += 1) {
      if (state.stopAll) break;
      const bvid = bvids[i];
      const item = state.batch.find(function (entry) {
        return entry.bvid === bvid;
      });
      panel.setBatchItemState(bvid, 'running', '准备中');
      panel.setStatus('正在处理 ' + (item ? item.title : bvid) + ' …');

      try {
        const view = await api.getVideoView(bvid, true);
        const pages = (view.pages && view.pages.length ? view.pages : [{ cid: view.cid }]);
        const cid = pages[0].cid;
        const raw = await api.getPlayurl({ bvid: bvid, cid: cid });
        const analysis = api.analyzePlayurl(raw);
        if (!analysis.videos.length && !analysis.durls.length) {
          throw new Error('没有可用的视频流（可能需要登录或大会员）');
        }

        const cover = utils.normalizeUrl(view.pic);
        const base = utils.sanitizeFileName(view.title || bvid, 80) + ' [' + bvid + ']';
        const specs = buildSpecs(selection, analysis, cover, base);
        if (!specs.length) throw new Error('未选中可下载的资源');

        panel.setBatchItemState(bvid, 'running', '下载中');
        const taskFailed = await runSpecs(specs);
        if (taskFailed > 0) throw new Error(taskFailed + ' 个资源下载失败');

        panel.setBatchItemState(bvid, 'done', '已完成');
        success += 1;
      } catch (error) {
        if (state.stopAll || (error && error.name === 'AbortError')) {
          panel.setBatchItemState(bvid, 'canceled', '已停止');
          break;
        }
        panel.setBatchItemState(bvid, 'error', (error && error.message) || '失败');
        panel.toast(bvid + '：' + ((error && error.message) || '下载失败'), 'error');
        failed += 1;
      }

      await utils.sleep(400);
    }

    state.running = false;
    panel.setBusy(false);
    if (state.stopAll) {
      panel.setStatus('批量下载已停止');
    } else {
      panel.setStatus(
        '批量完成：成功 ' + success + ' 个' + (failed ? '，失败 ' + failed + ' 个' : ''),
        failed && !success ? 'error' : ''
      );
    }
  }

  function cancelTask(id) {
    const task = state.tasks.find(function (entry) {
      return entry.id === id;
    });
    if (task && task.controller) task.controller.abort();
  }

  function stopAll() {
    state.stopAll = true;
    if (state.currentController) state.currentController.abort();
    panel.setStatus('正在停止…', 'warn');
  }

  function clearDone() {
    state.tasks = state.tasks.filter(function (task) {
      return task.status === 'pending' || task.status === 'running' || task.status === 'converting';
    });
    panel.setTasks(state.tasks);
  }
})();
