/*
 * B站下载助手 - 悬浮按钮与下载面板（Shadow DOM 隔离）
 */
(function () {
  'use strict';

  const BDM = (window.BDM = window.BDM || {});
  const utils = BDM.utils;

  const POSITION_KEY = 'bdm:position';
  const SETTINGS_KEY = 'bdm:settings';

  const CSS = `
    .bdm-layer, .bdm-layer * { box-sizing: border-box; }
    .bdm-layer {
      position: fixed; inset: 0; pointer-events: none; z-index: 2147483600;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      font-size: 13px; line-height: 1.45; color: #eef1f7; text-align: left;
      -webkit-font-smoothing: antialiased;
    }
    .bdm-layer button, .bdm-layer select, .bdm-layer input { font-family: inherit; }

    /* ---------- 悬浮按钮 ---------- */
    .fab {
      position: fixed; left: 0; top: 0; width: 56px; height: 56px; border-radius: 50%;
      border: none; pointer-events: auto; cursor: grab; touch-action: none;
      -webkit-user-select: none; user-select: none;
      background: linear-gradient(135deg, #fb7299 0%, #a06bff 100%);
      box-shadow: 0 10px 28px rgba(251, 114, 153, .38), 0 2px 8px rgba(0, 0, 0, .45);
      display: flex; align-items: center; justify-content: center; z-index: 2;
      transition: transform .18s ease, box-shadow .18s ease;
    }
    .fab:hover { transform: translateY(-1px) scale(1.04); }
    .fab.dragging { cursor: grabbing; transform: scale(1.08); box-shadow: 0 16px 40px rgba(251, 114, 153, .5); }
    .fab svg { width: 26px; height: 26px; fill: #fff; pointer-events: none; }
    .fab-badge {
      position: absolute; top: -4px; right: -4px; min-width: 20px; height: 20px; padding: 0 5px;
      border-radius: 10px; background: #0f1117; border: 2px solid rgba(255, 255, 255, .35);
      font-size: 11px; line-height: 16px; color: #fff; display: none; font-weight: 600;
    }
    .fab-badge.show { display: block; }

    /* ---------- 面板 ---------- */
    .panel {
      position: fixed; left: 0; top: 0; width: 400px; max-width: calc(100vw - 24px);
      max-height: min(660px, calc(100vh - 24px));
      display: flex; flex-direction: column; pointer-events: auto;
      border-radius: 18px; background: rgba(20, 22, 30, .97);
      border: 1px solid rgba(255, 255, 255, .08);
      box-shadow: 0 24px 60px rgba(0, 0, 0, .55), inset 0 0 0 1px rgba(255, 255, 255, .03);
      -webkit-backdrop-filter: blur(18px) saturate(1.2); backdrop-filter: blur(18px) saturate(1.2);
      overflow: hidden; z-index: 1; animation: bdm-pop .18s ease;
    }
    .panel[hidden] { display: none; }
    @keyframes bdm-pop {
      from { opacity: 0; transform: translateY(8px) scale(.97); }
      to { opacity: 1; transform: none; }
    }

    .ph { display: flex; align-items: center; justify-content: space-between; padding: 13px 13px 9px; gap: 10px; }
    .brand { display: flex; gap: 9px; align-items: center; min-width: 0; }
    .logo {
      width: 30px; height: 30px; border-radius: 9px; flex: 0 0 auto;
      background: linear-gradient(135deg, #fb7299, #a06bff);
      display: flex; align-items: center; justify-content: center;
      font-weight: 800; font-size: 16px; color: #fff;
      box-shadow: 0 4px 12px rgba(251, 114, 153, .35);
    }
    .brand-txt b { display: block; font-size: 14px; white-space: nowrap; }
    .brand-txt small { display: block; font-size: 10.5px; color: #8b93a7; margin-top: 1px; white-space: nowrap; }
    .ph-actions { display: flex; align-items: center; gap: 5px; flex: 0 0 auto; }
    .account {
      font-size: 10px; padding: 3px 7px; border-radius: 999px; white-space: nowrap;
      background: rgba(255, 255, 255, .06); color: #9aa3b5; border: 1px solid rgba(255, 255, 255, .06);
    }
    .account.vip { color: #ffd479; background: rgba(255, 196, 84, .12); border-color: rgba(255, 196, 84, .25); }
    .ph-actions button {
      width: 24px; height: 24px; border-radius: 7px; border: none; background: transparent;
      color: #8b93a7; cursor: pointer; font-size: 13px; display: flex; align-items: center; justify-content: center;
      padding: 0;
    }
    .ph-actions button:hover { background: rgba(255, 255, 255, .08); color: #fff; }
    .ph-actions .tc-btn {
      width: auto; height: 26px; padding: 0 10px 0 8px; gap: 4px; flex: 0 0 auto;
      display: inline-flex; align-items: center; justify-content: center;
      border-radius: 999px; color: #fff; font-size: 11.5px; font-weight: 600; letter-spacing: .3px;
      background: linear-gradient(135deg, #fb7299, #a06bff);
      box-shadow: 0 3px 12px rgba(251, 114, 153, .45);
    }
    .ph-actions .tc-btn i { font-style: normal; font-size: 13px; line-height: 1; }
    .ph-actions .tc-btn:hover {
      color: #fff; background: linear-gradient(135deg, #ff85a9, #b07dff);
      box-shadow: 0 4px 14px rgba(251, 114, 153, .55);
    }

    .tabs { display: flex; gap: 2px; padding: 0 12px; border-bottom: 1px solid rgba(255, 255, 255, .06); }
    .tab {
      flex: 1; background: none; border: none; padding: 10px 0; color: #8b93a7; font-size: 12.5px;
      cursor: pointer; position: relative; font-weight: 500;
    }
    .tab.active { color: #fff; }
    .tab.active::after {
      content: ''; position: absolute; left: 50%; transform: translateX(-50%); bottom: -1px;
      width: 26px; height: 2px; border-radius: 2px; background: linear-gradient(90deg, #fb7299, #a06bff);
    }
    .tab-badge {
      display: inline-block; margin-left: 5px; min-width: 16px; height: 16px; line-height: 16px;
      padding: 0 4px; border-radius: 9px; background: #fb7299; color: #fff; font-size: 10px;
      vertical-align: 1px;
    }
    .tab-badge[hidden] { display: none; }

    .body {
      padding: 12px; overflow-y: auto; overflow-x: hidden; flex: 1;
      scrollbar-width: thin; scrollbar-color: rgba(255, 255, 255, .14) transparent;
    }
    .body::-webkit-scrollbar { width: 8px; }
    .body::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, .12); border-radius: 4px; }

    .video-card {
      display: flex; gap: 10px; align-items: center; padding: 9px; border-radius: 12px;
      background: rgba(255, 255, 255, .035); border: 1px solid rgba(255, 255, 255, .06); margin-bottom: 10px;
    }
    .cover { width: 76px; height: 48px; border-radius: 8px; object-fit: cover; background: #252a36; flex: 0 0 auto; }
    .cover-fallback {
      width: 76px; height: 48px; border-radius: 8px; flex: 0 0 auto;
      background: linear-gradient(135deg, #fb7299 0%, #a06bff 100%);
      display: flex; align-items: center; justify-content: center;
      font-weight: 800; font-size: 20px; color: #fff; opacity: .85;
    }
    .vc-main { min-width: 0; flex: 1; }
    .vc-title {
      font-size: 12.8px; font-weight: 600; line-height: 1.35;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    }
    .vc-meta { font-size: 10.5px; color: #8b93a7; margin-top: 3px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pill { font-size: 10px; padding: 3px 7px; border-radius: 999px; white-space: nowrap; flex: 0 0 auto; }
    .pill.ok { background: rgba(52, 199, 123, .14); color: #4ade80; border: 1px solid rgba(74, 222, 128, .25); }
    .pill.warn { background: rgba(255, 196, 84, .12); color: #ffd479; border: 1px solid rgba(255, 196, 84, .25); }

    .field { margin-bottom: 10px; }
    .field > label { display: block; font-size: 11px; color: #8b93a7; margin-bottom: 5px; }
    .bdm-select {
      width: 100%; height: 32px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, .1);
      background-color: #10121a; color: #eef1f7; font-size: 12px; padding: 0 28px 0 9px;
      appearance: none; -webkit-appearance: none; cursor: pointer; outline: none;
      background-image: url("data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath fill='%238b93a7' d='M0 0l5 6 5-6z'/%3E%3C/svg%3E");
      background-repeat: no-repeat; background-position: right 9px center; background-size: 10px;
    }
    .bdm-select:focus { border-color: #fb7299; }
    .bdm-select:disabled { opacity: .45; cursor: not-allowed; }
    .bdm-select option, .bdm-select optgroup { background: #14161c; color: #eef1f7; }

    .section-title {
      font-size: 11px; color: #8b93a7; margin: 2px 0 7px; letter-spacing: .3px;
      display: flex; justify-content: space-between; gap: 8px;
    }
    .section-title span:last-child { color: #6d7488; }

    .opt-card {
      display: flex; gap: 10px; padding: 10px; border-radius: 12px;
      border: 1px solid rgba(255, 255, 255, .07);
      background: linear-gradient(180deg, rgba(255, 255, 255, .035), rgba(255, 255, 255, .012));
      margin-bottom: 8px; transition: border-color .15s, opacity .15s;
    }
    .opt-card.on { border-color: rgba(251, 114, 153, .32); }
    .switch { position: relative; width: 36px; height: 21px; flex: 0 0 auto; margin-top: 2px; }
    .switch input { position: absolute; inset: 0; opacity: 0; margin: 0; cursor: pointer; z-index: 2; }
    .switch i { position: absolute; inset: 0; border-radius: 999px; background: #333a4a; transition: background .18s; }
    .switch i::after {
      content: ''; position: absolute; width: 15px; height: 15px; border-radius: 50%; background: #fff;
      top: 3px; left: 3px; transition: transform .18s;
    }
    .switch input:checked + i { background: linear-gradient(135deg, #fb7299, #a06bff); }
    .switch input:checked + i::after { transform: translateX(15px); }
    .opt-main { flex: 1; min-width: 0; }
    .opt-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; gap: 8px; }
    .opt-head b { font-size: 12.5px; }
    .opt-head .tag {
      font-size: 9.5px; color: #8b93a7; background: rgba(255, 255, 255, .05);
      padding: 2px 6px; border-radius: 5px; white-space: nowrap;
    }
    .opt-note { font-size: 10px; color: #7a8297; margin-top: 5px; line-height: 1.5; }
    .sub-row { display: flex; gap: 8px; margin-top: 7px; }
    .sub-row > div { flex: 1; min-width: 0; }
    .sub-row label { display: block; font-size: 10px; color: #7a8297; margin-bottom: 3px; }

    .actions { display: flex; gap: 8px; margin-top: 12px; }
    .btn {
      border: none; border-radius: 9px; height: 34px; padding: 0 14px; font-size: 12.5px;
      font-weight: 600; cursor: pointer; transition: filter .15s, opacity .15s, background .15s;
      display: flex; align-items: center; justify-content: center; gap: 6px;
    }
    .btn:disabled { opacity: .45; cursor: not-allowed; }
    .btn.primary {
      flex: 1; background: linear-gradient(135deg, #fb7299, #a06bff); color: #fff;
      box-shadow: 0 6px 18px rgba(251, 114, 153, .28);
    }
    .btn.primary:hover:not(:disabled) { filter: brightness(1.06); }
    .btn.ghost { background: rgba(255, 255, 255, .07); color: #cfd6e4; border: 1px solid rgba(255, 255, 255, .08); }
    .btn.ghost:hover:not(:disabled) { background: rgba(255, 255, 255, .11); }

    .tip { margin: 10px 1px 2px; font-size: 10.5px; color: #7a8297; line-height: 1.55; }
    .vip-hint {
      margin: 0 0 9px; padding: 7px 9px; border-radius: 8px; font-size: 10px; line-height: 1.55;
      color: #ffd479; background: rgba(255, 196, 84, .09); border: 1px solid rgba(255, 196, 84, .18);
    }
    .empty { padding: 26px 12px; text-align: center; color: #7a8297; font-size: 12px; line-height: 1.7; }
    .empty .big { font-size: 24px; margin-bottom: 4px; opacity: .75; }
    .empty small { font-size: 10.5px; color: #6a7286; }

    .batch-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
    .batch-head .cnt { font-size: 11.5px; color: #8b93a7; }
    .batch-head .cnt b { color: #fff; font-size: 13px; }
    .bh-actions { display: flex; gap: 5px; }
    .bh-actions button, .task-head button {
      background: rgba(255, 255, 255, .06); border: 1px solid rgba(255, 255, 255, .07);
      color: #b9c1d1; border-radius: 7px; height: 25px; padding: 0 8px; font-size: 10.5px; cursor: pointer;
    }
    .bh-actions button:hover, .task-head button:hover { background: rgba(255, 255, 255, .1); }
    .batch-list {
      max-height: 288px; overflow-y: auto; border: 1px solid rgba(255, 255, 255, .06);
      border-radius: 11px; background: rgba(0, 0, 0, .16); scrollbar-width: thin;
    }
    .batch-list::-webkit-scrollbar { width: 7px; }
    .batch-list::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, .12); border-radius: 4px; }
    .batch-item {
      display: flex; gap: 9px; align-items: center; padding: 8px;
      border-bottom: 1px solid rgba(255, 255, 255, .045); cursor: pointer;
    }
    .batch-item:last-child { border-bottom: none; }
    .batch-item:hover { background: rgba(255, 255, 255, .03); }
    .batch-item input[type=checkbox] { width: 14px; height: 14px; accent-color: #fb7299; flex: 0 0 auto; margin: 0; }
    .bi-thumb {
      width: 56px; height: 36px; border-radius: 6px; flex: 0 0 auto;
      background: #252a36 center/cover no-repeat;
    }
    .bi-main { flex: 1; min-width: 0; display: block; }
    .bi-title {
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
      font-size: 11.5px; line-height: 1.35;
    }
    .bi-sub { display: block; font-size: 9.5px; color: #7a8297; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .bi-state { font-size: 9.5px; color: #7a8297; white-space: nowrap; flex: 0 0 auto; }
    .bi-state.running { color: #7cc4ff; }
    .bi-state.done { color: #4ade80; }
    .bi-state.error { color: #ff8a8a; }
    .batch-foot { margin-top: 10px; }
    .checkline { display: flex; align-items: center; gap: 6px; font-size: 10.5px; color: #8b93a7; margin-bottom: 9px; }
    .checkline input { accent-color: #fb7299; margin: 0; }

    .task-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; font-size: 11px; color: #8b93a7; }
    .task-head .th-actions { display: flex; gap: 5px; }
    .task {
      border: 1px solid rgba(255, 255, 255, .06); border-radius: 10px; padding: 9px 10px;
      margin-bottom: 7px; background: rgba(255, 255, 255, .025);
    }
    .task-top { display: flex; align-items: center; gap: 8px; font-size: 11.5px; }
    .task-kind {
      font-size: 9.5px; padding: 1px 5px; border-radius: 4px; flex: 0 0 auto;
      background: rgba(251, 114, 153, .16); color: #ff9fbc;
    }
    .task-kind.audio { background: rgba(0, 174, 236, .14); color: #7cc4ff; }
    .task-kind.cover { background: rgba(255, 196, 84, .14); color: #ffd479; }
    .task-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .task-state { font-size: 10px; color: #8b93a7; white-space: nowrap; }
    .task-bar { height: 4px; border-radius: 3px; background: rgba(255, 255, 255, .08); margin: 7px 0 5px; overflow: hidden; }
    .task-bar i { display: block; height: 100%; width: 0; border-radius: 3px; transition: width .2s; background: linear-gradient(90deg, #fb7299, #a06bff); }
    .task.success .task-bar i { background: linear-gradient(90deg, #34d399, #10b981); }
    .task.error .task-bar i, .task.canceled .task-bar i { background: #5b6170; }
    .task-sub { display: flex; justify-content: space-between; align-items: center; font-size: 9.5px; color: #7a8297; gap: 8px; }
    .task-sub .sizes { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .task-sub .err { color: #ff8a8a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .task-sub button { background: none; border: none; color: #ff9fbc; font-size: 9.5px; cursor: pointer; padding: 0; flex: 0 0 auto; }

    .pf {
      padding: 7px 13px; border-top: 1px solid rgba(255, 255, 255, .06);
      font-size: 10px; color: #7a8297; background: rgba(0, 0, 0, .12);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .pf.warn { color: #ffd479; }
    .pf.error { color: #ff8a8a; }

    .toasts {
      position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%);
      display: flex; flex-direction: column; gap: 6px; align-items: center;
      pointer-events: none; z-index: 3;
    }
    .toast {
      background: rgba(20, 23, 31, .97); border: 1px solid rgba(255, 255, 255, .12);
      color: #eef1f7; font-size: 11.5px; padding: 8px 14px; border-radius: 9px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, .5); animation: bdm-in .18s ease; max-width: 80vw;
    }
    .toast.error { border-color: rgba(255, 99, 99, .45); color: #ffb3b3; }
    .toast.warn { border-color: rgba(255, 196, 84, .45); color: #ffe0a3; }
    @keyframes bdm-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  `;

  const KIND_LABELS = {
    video: '视频',
    bangumi: '番剧',
    cheese: '课程',
    other: '页面'
  };

  const TASK_KIND_LABELS = { video: '视频', audio: '音频', cover: '封面' };

  function batchStateLabel(status) {
    if (status === 'running') return '进行中';
    if (status === 'done') return '已完成';
    if (status === 'error') return '失败';
    if (status === 'canceled') return '已停止';
    return '';
  }

  function taskStateText(task) {
    switch (task.status) {
      case 'pending':
        return '等待中';
      case 'running':
        return task.progress > 0 ? Math.round(task.progress * 100) + '%' : '下载中';
      case 'converting':
        return '转码中';
      case 'success':
        return '已完成';
      case 'error':
        return '失败';
      case 'canceled':
        return '已取消';
      default:
        return '';
    }
  }

  class Panel {
    constructor() {
      this.hostEl = null;
      this.shadow = null;
      this.layer = null;
      this.fab = null;
      this.badgeEl = null;
      this.panelEl = null;
      this.bodyEl = null;
      this.statusEl = null;
      this.accountEl = null;
      this.tabBadgeEl = null;
      this.pos = null;
      this.drag = null;
      this.suppressClick = false;
      this.tab = 'current';
      this.page = null;
      this.analysis = null;
      this.streamMeta = null;
      this.loading = false;
      this.batch = [];
      this.batchChecked = new Set();
      this.tasks = [];
      this.handlers = {};
      this.busy = false;
      this.account = { isLogin: false, vip: false, name: '' };
      this.status = { text: '就绪', kind: '' };
      this.selection = {
        video: { enabled: true, key: null },
        audio: { enabled: true, key: null, format: 'm4a' },
        cover: { enabled: false, format: 'jpeg' }
      };
    }

    mount() {
      if (this.hostEl) return;

      const host = document.createElement('div');
      host.id = 'bdm-extension-root';
      host.style.cssText = 'position: fixed; inset: 0; z-index: 2147483600; pointer-events: none;';

      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = CSS;

      const layer = document.createElement('div');
      layer.className = 'bdm-layer';
      layer.innerHTML = `
        <button class="fab" type="button" title="B站下载助手（可拖动）" aria-label="B站下载助手">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M11 3h2v9.17l2.59-2.58L17 11l-5 5-5-5 1.41-1.41L11 12.17V3zM4 19h16v2H4z"/>
          </svg>
          <span class="fab-badge"></span>
        </button>
        <section class="panel" hidden>
          <header class="ph">
            <div class="brand">
              <div class="logo">B</div>
              <div class="brand-txt"><b>B站下载助手</b><small>本地直下 · 无第三方服务</small></div>
            </div>
            <div class="ph-actions">
              <span class="account">未登录</span>
              <button type="button" class="tc-btn" data-act="transcode" title="打开转码工作台（转换本地音视频格式）"><i>&#8644;</i><span>转码</span></button>
              <button type="button" data-act="reset-pos" title="重置悬浮按钮位置">&#8634;</button>
              <button type="button" data-act="close" title="收起面板">&#10005;</button>
            </div>
          </header>
          <nav class="tabs">
            <button type="button" class="tab active" data-tab="current">当前视频</button>
            <button type="button" class="tab" data-tab="batch">批量下载</button>
            <button type="button" class="tab" data-tab="tasks">任务<span class="tab-badge" hidden>0</span></button>
          </nav>
          <div class="body" data-role="body"></div>
          <footer class="pf"><span data-role="status">就绪</span></footer>
        </section>
        <div class="toasts"></div>
      `;

      shadow.appendChild(style);
      shadow.appendChild(layer);
      (document.body || document.documentElement).appendChild(host);

      this.hostEl = host;
      this.shadow = shadow;
      this.layer = layer;
      this.fab = shadow.querySelector('.fab');
      this.badgeEl = shadow.querySelector('.fab-badge');
      this.panelEl = shadow.querySelector('.panel');
      this.bodyEl = shadow.querySelector('[data-role="body"]');
      this.statusEl = shadow.querySelector('[data-role="status"]');
      this.accountEl = shadow.querySelector('.account');
      this.tabBadgeEl = shadow.querySelector('.tab-badge');

      this.bindEvents();
      this.restorePosition();
      this.loadSettings();
      this.render();
    }

    on(name, handler) {
      this.handlers[name] = handler;
    }

    emit(name, payload) {
      const handler = this.handlers[name];
      if (typeof handler === 'function') {
        try {
          handler(payload);
        } catch (e) {
          console.error('[BDM] handler error', name, e);
        }
      }
    }

    bindEvents() {
      this.fab.addEventListener('pointerdown', (event) => this.onFabPointerDown(event));
      this.fab.addEventListener('pointermove', (event) => this.onFabPointerMove(event));
      this.fab.addEventListener('pointerup', (event) => this.onFabPointerUp(event));
      this.fab.addEventListener('pointercancel', (event) => this.onFabPointerUp(event));
      this.fab.addEventListener('click', (event) => {
        if (this.suppressClick) {
          event.preventDefault();
          return;
        }
        this.toggle();
      });

      this.shadow.addEventListener('click', (event) => this.onClick(event));
      this.shadow.addEventListener('change', (event) => this.onChange(event));
      window.addEventListener('resize', () => this.clampAndPlace());
    }

    /* ---------------- 拖拽与定位 ---------------- */
    onFabPointerDown(event) {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      const rect = this.fab.getBoundingClientRect();
      this.drag = { startX: event.clientX, startY: event.clientY, x: rect.left, y: rect.top, moved: false };
      try {
        this.fab.setPointerCapture(event.pointerId);
      } catch (e) {
        /* ignore */
      }
    }

    onFabPointerMove(event) {
      if (!this.drag) return;
      const dx = event.clientX - this.drag.startX;
      const dy = event.clientY - this.drag.startY;
      if (!this.drag.moved && Math.sqrt(dx * dx + dy * dy) > 4) {
        this.drag.moved = true;
        this.fab.classList.add('dragging');
      }
      if (this.drag.moved) {
        this.setPosition(this.drag.x + dx, this.drag.y + dy);
        if (!this.panelEl.hidden) this.placePanel();
      }
    }

    onFabPointerUp() {
      if (!this.drag) return;
      const moved = this.drag.moved;
      this.drag = null;
      this.fab.classList.remove('dragging');
      if (moved) {
        this.suppressClick = true;
        setTimeout(() => {
          this.suppressClick = false;
        }, 320);
        this.savePosition();
      }
    }

    setPosition(x, y) {
      const width = 56;
      const height = 56;
      const nextX = utils.clamp(x, 8, Math.max(8, window.innerWidth - width - 8));
      const nextY = utils.clamp(y, 8, Math.max(8, window.innerHeight - height - 8));
      this.pos = { x: nextX, y: nextY };
      this.fab.style.left = Math.round(nextX) + 'px';
      this.fab.style.top = Math.round(nextY) + 'px';
    }

    restorePosition() {
      this.setPosition(window.innerWidth - 56 - 24, window.innerHeight - 56 - 120);
      utils.storage.get(POSITION_KEY, null).then((saved) => {
        if (saved && typeof saved.x === 'number' && typeof saved.y === 'number') {
          this.setPosition(saved.x, saved.y);
        }
      });
    }

    resetPosition() {
      this.setPosition(window.innerWidth - 56 - 24, window.innerHeight - 56 - 120);
      this.savePosition();
      if (!this.panelEl.hidden) this.placePanel();
      this.toast('悬浮按钮位置已重置');
    }

    savePosition() {
      if (this.pos) utils.storage.set(POSITION_KEY, { x: Math.round(this.pos.x), y: Math.round(this.pos.y) });
    }

    clampAndPlace() {
      if (this.pos) this.setPosition(this.pos.x, this.pos.y);
      if (!this.panelEl.hidden) this.placePanel();
    }

    placePanel() {
      if (!this.panelEl || this.panelEl.hidden) return;
      const rect = this.fab.getBoundingClientRect();
      const pw = this.panelEl.offsetWidth || 400;
      const ph = this.panelEl.offsetHeight || 480;

      let left = rect.left - pw - 14;
      if (left < 8) left = rect.right + 14;
      if (left + pw > window.innerWidth - 8) left = window.innerWidth - pw - 8;
      if (left < 8) left = 8;

      let top = rect.top + rect.height - ph;
      if (top + ph > window.innerHeight - 8) top = window.innerHeight - ph - 8;
      if (top < 8) top = 8;

      this.panelEl.style.left = Math.round(left) + 'px';
      this.panelEl.style.top = Math.round(top) + 'px';
    }

    toggle(force) {
      const isHidden = this.panelEl.hasAttribute('hidden');
      const open = force === undefined ? isHidden : !!force;
      if (open) {
        this.panelEl.removeAttribute('hidden');
        this.render();
        requestAnimationFrame(() => this.placePanel());
        this.emit('open');
        if (this.tab === 'batch' && !this.batch.length) this.emit('scanBatch');
      } else {
        this.panelEl.setAttribute('hidden', '');
      }
    }

    /* ---------------- 事件处理 ---------------- */
    onClick(event) {
      const actionEl = event.target.closest('[data-act]');
      if (actionEl) {
        this.handleAction(actionEl.dataset.act);
        return;
      }
      const tabEl = event.target.closest('[data-tab]');
      if (tabEl) {
        this.setTab(tabEl.dataset.tab);
        return;
      }
      const cancelEl = event.target.closest('[data-task-cancel]');
      if (cancelEl) {
        this.emit('cancelTask', cancelEl.dataset.taskCancel);
      }
    }

    handleAction(action) {
      switch (action) {
        case 'close':
          this.toggle(false);
          break;
        case 'reset-pos':
          this.resetPosition();
          break;
        case 'transcode':
          this.emit('openTranscode');
          break;
        case 'refresh':
          this.emit('refreshStreams');
          break;
        case 'download-current':
          this.emit('downloadCurrent');
          break;
        case 'download-all':
          this.selection.video.enabled = true;
          this.selection.audio.enabled = true;
          this.selection.cover.enabled = true;
          this.saveSettings();
          this.render();
          this.emit('downloadAll');
          break;
        case 'scan-batch':
          this.emit('scanBatch');
          break;
        case 'select-all':
          this.selectAllBatch(true);
          break;
        case 'select-none':
          this.selectAllBatch(false);
          break;
        case 'download-batch':
          this.emit('downloadBatch', this.getSelectedBatch());
          break;
        case 'stop-all':
          this.emit('stopAll');
          break;
        case 'clear-done': {
          const kept = this.tasks.filter((task) => ['pending', 'running', 'converting'].indexOf(task.status) >= 0);
          this.tasks = kept;
          this.render();
          this.emit('clearDone');
          break;
        }
        case 'go-batch':
          this.setTab('batch');
          break;
        default:
          break;
      }
    }

    onChange(event) {
      const target = event.target;
      if (!target || !target.matches) return;

      if (target.matches('[data-opt]')) {
        const kind = target.dataset.opt;
        if (this.selection[kind]) this.selection[kind].enabled = !!target.checked;
        this.saveSettings();
        this.render();
        return;
      }
      if (target.matches('[data-role="video-stream"]')) {
        this.selection.video.key = target.value || null;
        this.saveSettings();
        return;
      }
      if (target.matches('[data-role="audio-track"]')) {
        this.selection.audio.key = target.value || null;
        this.saveSettings();
        return;
      }
      if (target.matches('[data-role="audio-format"]')) {
        this.selection.audio.format = target.value || 'm4a';
        this.saveSettings();
        return;
      }
      if (target.matches('[data-role="cover-format"]')) {
        this.selection.cover.format = target.value || 'jpeg';
        this.saveSettings();
        return;
      }
      if (target.matches('[data-role="page-select"]')) {
        this.emit('pageChange', Number(target.value) || 0);
        return;
      }
      if (target.matches('[data-batch-check]')) {
        const bvid = target.dataset.batchCheck;
        if (target.checked) this.batchChecked.add(bvid);
        else this.batchChecked.delete(bvid);
        this.updateBatchCount();
      }
    }

    setTab(tab) {
      if (this.tab === tab) {
        this.render();
        return;
      }
      this.tab = tab;
      this.render();
      this.emit('tabChange', tab);
    }

    /* ---------------- 数据入口 ---------------- */
    setAccount(account) {
      this.account = Object.assign({ isLogin: false, vip: false, name: '' }, account || {});
      this.render();
    }

    setPage(page) {
      this.page = page;
      this.render();
    }

    setStreams(analysis, meta) {
      this.analysis = analysis || null;
      this.streamMeta = meta || null;
      this.loading = false;

      if (analysis) {
        const videoKeys = new Set(analysis.videos.map((item) => item.key));
        const durlKeys = new Set(analysis.durls.map((item) => item.key));
        if (!videoKeys.has(this.selection.video.key) && !durlKeys.has(this.selection.video.key)) {
          if (analysis.videos.length) this.selection.video.key = analysis.videos[0].key;
          else if (analysis.durls.length) this.selection.video.key = analysis.durls[0].key;
          else this.selection.video.key = null;
        }

        const audioKeys = new Set(analysis.audios.map((item) => item.key));
        if (!audioKeys.has(this.selection.audio.key)) {
          const aac = analysis.audios.find((item) => item.kind === 'aac');
          this.selection.audio.key = (aac || analysis.audios[0] || {}).key || null;
        }
        this.saveSettings();
      }

      this.render();
    }

    setLoading(loading) {
      this.loading = !!loading;
      this.render();
    }

    setBusy(busy) {
      this.busy = !!busy;
      this.render();
    }

    setStatus(text, kind) {
      this.status = { text: text || '就绪', kind: kind || '' };
      if (this.statusEl) {
        this.statusEl.textContent = this.status.text;
        const footer = this.statusEl.parentElement;
        if (footer) footer.className = 'pf' + (this.status.kind ? ' ' + this.status.kind : '');
      }
    }

    setBatch(items) {
      const prev = new Map();
      this.batch.forEach((item) => prev.set(item.bvid, item));
      this.batch = (items || []).map((item) => {
        const old = prev.get(item.bvid) || {};
        return Object.assign({ status: 'idle', statusText: '' }, old, item, {
          status: old.status || 'idle',
          statusText: old.statusText || ''
        });
      });
      this.batchChecked = new Set(this.batch.map((item) => item.bvid));
      this.render();
    }

    setBatchItemState(bvid, status, statusText) {
      const item = this.batch.find((entry) => entry.bvid === bvid);
      if (!item) return;
      item.status = status;
      item.statusText = statusText || '';
      if (this.tab === 'batch') this.render();
    }

    getSelectedBatch() {
      const selected = this.batchChecked;
      return this.batch.filter((item) => selected.has(item.bvid)).map((item) => item.bvid);
    }

    selectAllBatch(checked) {
      if (checked) this.batchChecked = new Set(this.batch.map((item) => item.bvid));
      else this.batchChecked = new Set();
      this.render();
      this.updateBatchCount();
    }

    updateBatchCount() {
      const count = this.batch.filter((item) => this.batchChecked.has(item.bvid)).length;
      const button = this.bodyEl.querySelector('[data-act="download-batch"]');
      if (button) {
        button.textContent = '下载选中 (' + count + ')';
        button.disabled = count === 0;
      }
      const countEl = this.bodyEl.querySelector('[data-role="selected-count"]');
      if (countEl) countEl.textContent = String(count);
    }

    upsertTask(task) {
      const index = this.tasks.findIndex((item) => item.id === task.id);
      if (index >= 0) this.tasks[index] = Object.assign({}, this.tasks[index], task);
      else this.tasks.push(Object.assign({}, task));

      this.syncBadges();

      if (this.tab === 'tasks') {
        const row = this.bodyEl.querySelector('[data-task-id="' + task.id + '"]');
        const merged = this.tasks.find((item) => item.id === task.id);
        if (row && merged) row.outerHTML = this.taskRowHtml(merged);
        else this.render();
      }
    }

    setTasks(tasks) {
      this.tasks = (tasks || []).map((task) => Object.assign({}, task));
      this.syncBadges();
      if (this.tab === 'tasks') this.render();
    }

    syncBadges() {
      const running = this.tasks.filter((task) => task.status === 'running' || task.status === 'converting').length;
      if (this.badgeEl) {
        this.badgeEl.textContent = running > 0 ? String(running) : '';
        this.badgeEl.classList.toggle('show', running > 0);
      }
      if (this.tabBadgeEl) {
        this.tabBadgeEl.textContent = running > 0 ? String(running) : '0';
        this.tabBadgeEl.hidden = running <= 0;
      }
    }

    toast(text, kind) {
      if (!this.shadow) return;
      const container = this.shadow.querySelector('.toasts');
      if (!container) return;
      const el = document.createElement('div');
      el.className = 'toast' + (kind ? ' ' + kind : '');
      el.textContent = text;
      container.appendChild(el);
      setTimeout(() => {
        try {
          el.remove();
        } catch (e) {
          /* ignore */
        }
      }, 3400);
    }

    getSelection() {
      return {
        video: { enabled: !!this.selection.video.enabled, key: this.selection.video.key },
        audio: {
          enabled: !!this.selection.audio.enabled,
          key: this.selection.audio.key,
          format: this.selection.audio.format || 'm4a'
        },
        cover: { enabled: !!this.selection.cover.enabled, format: this.selection.cover.format || 'jpeg' }
      };
    }

    /* ---------------- 设置持久化 ---------------- */
    loadSettings() {
      utils.storage.get(SETTINGS_KEY, null).then((saved) => {
        if (saved && typeof saved === 'object') {
          if (saved.video) Object.assign(this.selection.video, saved.video);
          if (saved.audio) Object.assign(this.selection.audio, saved.audio);
          if (saved.cover) Object.assign(this.selection.cover, saved.cover);
          this.render();
        }
      });
    }

    saveSettings() {
      utils.storage.set(SETTINGS_KEY, this.selection);
    }

    /* ---------------- 渲染 ---------------- */
    render() {
      if (!this.shadow) return;

      this.accountEl.textContent = !this.account.isLogin ? '未登录' : this.account.vip ? '大会员' : '已登录';
      this.accountEl.className = 'account' + (this.account.vip ? ' vip' : '');
      this.accountEl.title = this.account.name || '';

      this.shadow.querySelectorAll('[data-tab]').forEach((button) => {
        button.classList.toggle('active', button.dataset.tab === this.tab);
      });

      if (this.statusEl) {
        this.statusEl.textContent = this.status.text;
        const footer = this.statusEl.parentElement;
        if (footer) footer.className = 'pf' + (this.status.kind ? ' ' + this.status.kind : '');
      }

      if (this.tab === 'current') this.renderCurrent();
      else if (this.tab === 'batch') this.renderBatch();
      else this.renderTasks();

      this.syncBadges();
      if (!this.panelEl.hidden) requestAnimationFrame(() => this.placePanel());
    }

    renderCurrent() {
      const page = this.page;
      if (!page) {
        this.bodyEl.innerHTML =
          '<div class="empty"><div class="big">&#9711;</div>正在识别当前页面…</div>';
        return;
      }

      if (page.kind === 'other') {
        this.bodyEl.innerHTML =
          '<div class="empty"><div class="big">&#9635;</div>当前页面不是视频播放页' +
          '<br><small>仍可在列表页、合集页使用「批量下载」</small>' +
          '<div class="actions"><button class="btn primary" data-act="go-batch">去批量下载</button></div></div>';
        return;
      }

      const analysis = this.analysis;
      const hasStreams = !!(analysis && (analysis.videos.length || analysis.durls.length));
      const cover = utils.normalizeUrl(page.cover);
      const metaParts = [];
      if (page.owner) metaParts.push(page.owner);
      if (page.bvid) metaParts.push(page.bvid);
      if (page.duration) metaParts.push(utils.fmtDuration(page.duration));
      const stateLabel = hasStreams ? '已就绪' : this.loading ? '获取中' : '未捕获';

      const pages = page.pages || [];
      const pageSelect =
        pages.length > 1
          ? '<div class="field"><label>选择分P</label><select class="bdm-select" data-role="page-select">' +
            pages
              .map((item) => {
                const selected = item.index === page.pageIndex ? ' selected' : '';
                return '<option value="' + item.index + '"' + selected + '>' + utils.esc(item.label) + '</option>';
              })
              .join('') +
            '</select></div>'
          : '';

      const videoOptions = this.buildVideoOptions(analysis);
      const audioOptions = this.buildAudioOptions(analysis);
      const isDurlOnly = !!(analysis && !analysis.videos.length && analysis.durls.length);
      const videoTag = isDurlOnly ? 'MP4 / FLV · 完整流' : 'DASH · MP4';
      const videoHint = hasStreams ? '' : this.loading ? '正在读取播放器资源…' : '请播放视频或点击「刷新资源」';

      this.bodyEl.innerHTML = `
        <div class="video-card">
          ${cover ? '<img class="cover" src="' + utils.esc(cover) + '" alt="">' : '<div class="cover-fallback">B</div>'}
          <div class="vc-main">
            <div class="vc-title" title="${utils.esc(page.title)}">${utils.esc(page.title || '未识别到标题')}</div>
            <div class="vc-meta">${utils.esc(metaParts.join(' · ') || (KIND_LABELS[page.kind] || '页面'))}</div>
          </div>
          <span class="pill ${hasStreams ? 'ok' : 'warn'}">${stateLabel}</span>
        </div>
        ${pageSelect}
        ${this.buildPrivilegeHint(analysis)}
        <div class="section-title">
          <span>下载资源</span>
          <span>${hasStreams ? analysis.videos.length + ' 视频流 · ' + analysis.audios.length + ' 音轨' : ''}</span>
        </div>

        <div class="opt-card ${this.selection.video.enabled ? 'on' : ''}">
          <label class="switch"><input type="checkbox" data-opt="video" ${this.selection.video.enabled ? 'checked' : ''}><i></i></label>
          <div class="opt-main">
            <div class="opt-head"><b>视频</b><span class="tag">${videoTag}</span></div>
            <select class="bdm-select" data-role="video-stream" ${videoOptions ? '' : 'disabled'}>
              ${videoOptions || '<option>' + utils.esc(videoHint) + '</option>'}
            </select>
            <div class="opt-note">仅画面轨（不含音频），可同时勾选下方音频；下载为独立 MP4 文件。</div>
          </div>
        </div>

        <div class="opt-card ${this.selection.audio.enabled ? 'on' : ''}">
          <label class="switch"><input type="checkbox" data-opt="audio" ${this.selection.audio.enabled ? 'checked' : ''}><i></i></label>
          <div class="opt-main">
            <div class="opt-head"><b>音频</b><span class="tag">独立音轨</span></div>
            <select class="bdm-select" data-role="audio-track" ${audioOptions ? '' : 'disabled'}>
              ${audioOptions || '<option>暂无独立音轨</option>'}
            </select>
            <div class="sub-row">
              <div>
                <label>输出格式</label>
                <select class="bdm-select" data-role="audio-format">
                  <option value="m4a" ${this.selection.audio.format === 'm4a' ? 'selected' : ''}>M4A 原轨封装</option>
                  <option value="mp3" ${this.selection.audio.format === 'mp3' ? 'selected' : ''}>MP3（本地转码 192kbps）</option>
                  <option value="wav" ${this.selection.audio.format === 'wav' ? 'selected' : ''}>WAV（本地转码）</option>
                </select>
              </div>
            </div>
            <div class="opt-note">无损音轨会保存为 .flac；MP3 由内置编码器本地转码，WAV 会解码为 PCM，文件较大。</div>
          </div>
        </div>

        <div class="opt-card ${this.selection.cover.enabled ? 'on' : ''}">
          <label class="switch"><input type="checkbox" data-opt="cover" ${this.selection.cover.enabled ? 'checked' : ''}><i></i></label>
          <div class="opt-main">
            <div class="opt-head"><b>封面</b><span class="tag">图片</span></div>
            <select class="bdm-select" data-role="cover-format">
              <option value="jpeg" ${this.selection.cover.format === 'jpeg' ? 'selected' : ''}>JPG</option>
              <option value="png" ${this.selection.cover.format === 'png' ? 'selected' : ''}>PNG</option>
              <option value="webp" ${this.selection.cover.format === 'webp' ? 'selected' : ''}>WEBP</option>
            </select>
            <div class="opt-note">封面由浏览器 Canvas 本地转换，不经过第三方服务。</div>
          </div>
        </div>

        <div class="actions">
          <button class="btn primary" data-act="download-current" ${hasStreams ? '' : 'disabled'}>${this.busy ? '下载中…' : '开始下载'}</button>
          <button class="btn ghost" data-act="download-all" ${hasStreams ? '' : 'disabled'}>全资源</button>
          <button class="btn ghost" data-act="refresh">刷新</button>
        </div>
        <p class="tip">
          登录后可获取更高画质；大会员专属画质取决于账号权限，扩展不会绕过会员限制。<br>
          批量下载时浏览器可能会询问“是否允许多个文件下载”，请选择允许。
        </p>
      `;
    }

    buildPrivilegeHint(analysis) {
      if (!analysis) return '';
      const lines = [];
      if (analysis.isPreview) {
        lines.push('当前账号只能获取试看片段，完整内容需大会员或购买后观看');
      }
      if (analysis.needVipQualities && analysis.needVipQualities.length) {
        lines.push(
          '大会员画质：' + analysis.needVipQualities.join('、') +
            (this.account.vip ? '' : '（当前账号未开通大会员）')
        );
      }
      if (analysis.needLoginQualities && analysis.needLoginQualities.length) {
        lines.push(
          '登录后可解锁：' + analysis.needLoginQualities.join('、') +
            (this.account.isLogin ? '' : '（当前未登录）')
        );
      }
      if (
        !lines.length &&
        analysis.blockedQualities &&
        analysis.blockedQualities.length &&
        analysis.bestAvailableLabel
      ) {
        const blocked = analysis.blockedQualities.slice(0, 4).join('、');
        lines.push(
          '当前可下载最高为 ' + analysis.bestAvailableLabel + '；' + blocked +
            ' 等画质不可用（需登录 / 大会员，或以账号实际权限为准）'
        );
      }
      if (!lines.length) return '';
      return '<p class="vip-hint">' + utils.esc(lines.join('；')) + '</p>';
    }

    buildVideoOptions(analysis) {
      if (!analysis) return '';
      const parts = [];
      const selectedKey = this.selection.video.key;

      if (analysis.videos.length) {
        const groups = new Map();
        analysis.videos.forEach((item) => {
          if (!groups.has(item.qn)) groups.set(item.qn, { label: item.qualityLabel, items: [] });
          groups.get(item.qn).items.push(item);
        });
        Array.from(groups.keys())
          .sort((a, b) => b - a)
          .forEach((qn) => {
            const group = groups.get(qn);
            parts.push('<optgroup label="' + utils.esc(group.label) + '">');
            group.items.forEach((item) => {
              const frameRate = item.frameRate ? ' · ' + String(item.frameRate).replace(/fps$/i, '') + 'fps' : '';
              const bitrate = item.bandwidth ? ' · ' + (item.bandwidth / 1000000).toFixed(1) + ' Mbps' : '';
              const selected = item.key === selectedKey ? ' selected' : '';
              parts.push(
                '<option value="' + utils.esc(item.key) + '"' + selected + '>' +
                  utils.esc(item.codecLabel + frameRate + bitrate) +
                '</option>'
              );
            });
            parts.push('</optgroup>');
          });
      }

      analysis.durls.forEach((item) => {
        const selected = item.key === selectedKey ? ' selected' : '';
        parts.push('<option value="' + utils.esc(item.key) + '"' + selected + '>' + utils.esc(item.label) + '</option>');
      });

      return parts.join('');
    }

    buildAudioOptions(analysis) {
      if (!analysis || !analysis.audios.length) return '';
      const selectedKey = this.selection.audio.key;
      return analysis.audios
        .map((item) => {
          const selected = item.key === selectedKey ? ' selected' : '';
          return '<option value="' + utils.esc(item.key) + '"' + selected + '>' + utils.esc(item.label) + '</option>';
        })
        .join('');
    }

    renderBatch() {
      const items = this.batch;
      const total = items.length;
      const selectedCount = items.filter((item) => this.batchChecked.has(item.bvid)).length;

      let listHtml;
      if (!total) {
        listHtml =
          '<div class="empty"><div class="big">&#9906;</div>当前页面未扫描到视频链接' +
          '<br><small>打开列表页 / 合集页 / 个人主页后重新扫描</small>' +
          '<div class="actions"><button class="btn primary" data-act="scan-batch">扫描当前页面</button></div></div>';
      } else {
        listHtml =
          '<div class="batch-list">' +
          items
            .map((item) => {
              const checked = this.batchChecked.has(item.bvid);
              const cover = utils.normalizeUrl(item.cover);
              const status = item.status || 'idle';
              const stateLabel = batchStateLabel(status);
              return (
                '<label class="batch-item">' +
                '<input type="checkbox" data-batch-check="' + utils.esc(item.bvid) + '"' + (checked ? ' checked' : '') + '>' +
                '<span class="bi-thumb"' + (cover ? ' style="background-image:url(&quot;' + utils.esc(cover) + '&quot;)"' : '') + '></span>' +
                '<span class="bi-main">' +
                '<span class="bi-title">' + utils.esc(item.title || item.bvid) + '</span>' +
                '<span class="bi-sub">' + utils.esc(item.bvid) + (item.statusText ? ' · ' + utils.esc(item.statusText) : '') + '</span>' +
                '</span>' +
                '<span class="bi-state ' + status + '">' + stateLabel + '</span>' +
                '</label>'
              );
            })
            .join('') +
          '</div>';
      }

      this.bodyEl.innerHTML = `
        <div class="batch-head">
          <div class="cnt">共 <b>${total}</b> 个视频，已选 <b data-role="selected-count">${selectedCount}</b></div>
          <div class="bh-actions">
            <button type="button" data-act="select-all">全选</button>
            <button type="button" data-act="select-none">清空</button>
            <button type="button" data-act="scan-batch">扫描</button>
          </div>
        </div>
        ${listHtml}
        ${total ? `
        <div class="batch-foot">
          <div class="checkline">使用「当前视频」页选择的音视频画质与格式设置</div>
          <div class="actions">
            <button class="btn primary" data-act="download-batch" ${selectedCount ? '' : 'disabled'}>下载选中 (${selectedCount})</button>
          </div>
        </div>` : ''}
        <p class="tip">多P视频默认下载第 1P；批量任务会依次进行，以降低内存占用。</p>
      `;
    }

    taskRowHtml(task) {
      const kindLabel = TASK_KIND_LABELS[task.kind] || '资源';
      const percent = Math.round((task.progress || 0) * 100);
      const running = task.status === 'running' || task.status === 'converting';
      let subLeft = '';
      if (task.status === 'running' || task.status === 'success') {
        const total = task.total ? ' / ' + utils.fmtBytes(task.total) : '';
        subLeft = utils.fmtBytes(task.received || 0) + total;
      } else if (task.status === 'error') {
        subLeft = '<span class="err">' + utils.esc(task.error || '下载失败') + '</span>';
      } else if (task.status === 'converting') {
        subLeft = '本地转码中，请稍候…';
      } else if (task.status === 'canceled') {
        subLeft = '已取消';
      } else {
        subLeft = '等待开始';
      }

      return `
        <div class="task ${task.status}" data-task-id="${utils.esc(task.id)}">
          <div class="task-top">
            <span class="task-kind ${task.kind}">${kindLabel}</span>
            <span class="task-name" title="${utils.esc(task.title)}">${utils.esc(task.title)}</span>
            <span class="task-state">${taskStateText(task)}</span>
          </div>
          <div class="task-bar"><i style="width:${Math.max(percent, task.status === 'success' ? 100 : 0)}%"></i></div>
          <div class="task-sub">
            <span class="sizes">${subLeft}</span>
            ${running ? '<button type="button" data-task-cancel="' + utils.esc(task.id) + '">取消</button>' : ''}
          </div>
        </div>
      `;
    }

    renderTasks() {
      const tasks = this.tasks;
      const head = `
        <div class="task-head">
          <span>共 ${tasks.length} 个任务</span>
          <span class="th-actions">
            <button type="button" data-act="stop-all">全部停止</button>
            <button type="button" data-act="clear-done">清除已完成</button>
          </span>
        </div>
      `;

      if (!tasks.length) {
        this.bodyEl.innerHTML =
          head + '<div class="empty"><div class="big">&#8595;</div>暂无下载任务<br><small>在「当前视频」或「批量下载」中开始下载</small></div>';
        return;
      }

      this.bodyEl.innerHTML = head + tasks.map((task) => this.taskRowHtml(task)).join('');
    }
  }

  BDM.Panel = Panel;
})();
