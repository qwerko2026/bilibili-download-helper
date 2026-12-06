/*
 * B站下载助手 - Bilibili 接口封装（隔离世界）
 *  - WBI 签名（w_rid）
 *  - 视频信息 / 播放地址获取
 *  - DASH 流解析与格式归一化
 */
(function () {
  'use strict';

  const BDM = (window.BDM = window.BDM || {});

  /* ---------------- MD5（WBI 签名需要） ---------------- */
  function md5(input) {
    const bytes = new TextEncoder().encode(String(input));
    const len = bytes.length;
    const bitLen = len * 8;
    const totalLen = (((len + 8) >> 6) + 1) * 64;
    const buffer = new Uint8Array(totalLen);
    buffer.set(bytes);
    buffer[len] = 0x80;
    const view = new DataView(buffer.buffer);
    view.setUint32(totalLen - 8, bitLen >>> 0, true);
    view.setUint32(totalLen - 4, Math.floor(bitLen / 4294967296) >>> 0, true);

    let a = 0x67452301;
    let b = 0xefcdab89;
    let c = 0x98badcfe;
    let d = 0x10325476;

    const S = [
      7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
      5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
      4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
      6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
    ];
    const K = new Int32Array(64);
    for (let i = 0; i < 64; i += 1) {
      K[i] = (Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
    }
    const M = new Int32Array(16);

    for (let offset = 0; offset < totalLen; offset += 64) {
      for (let i = 0; i < 16; i += 1) {
        M[i] = view.getInt32(offset + i * 4, true);
      }
      let A = a;
      let B = b;
      let C = c;
      let D = d;
      for (let i = 0; i < 64; i += 1) {
        let F;
        let g;
        if (i < 16) {
          F = (B & C) | (~B & D);
          g = i;
        } else if (i < 32) {
          F = (D & B) | (~D & C);
          g = (5 * i + 1) % 16;
        } else if (i < 48) {
          F = B ^ C ^ D;
          g = (3 * i + 5) % 16;
        } else {
          F = C ^ (B | ~D);
          g = (7 * i) % 16;
        }
        const tmp = D;
        D = C;
        C = B;
        const sum = (A + F + K[i] + M[g]) | 0;
        B = (B + ((sum << S[i]) | (sum >>> (32 - S[i])))) | 0;
        A = tmp;
      }
      a = (a + A) | 0;
      b = (b + B) | 0;
      c = (c + C) | 0;
      d = (d + D) | 0;
    }

    return [a, b, c, d]
      .map(function (word) {
        let text = '';
        for (let i = 0; i < 4; i += 1) {
          const byte = (word >>> (i * 8)) & 0xff;
          text += (byte < 16 ? '0' : '') + byte.toString(16);
        }
        return text;
      })
      .join('');
  }

  /* ---------------- WBI 签名 ---------------- */
  const MIXIN_TABLE = [
    46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
    27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
    37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
    22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52
  ];

  let navCache = null;
  let navCacheAt = 0;
  let wbiCache = null;
  let wbiCacheAt = 0;

  async function getNav(force) {
    if (!force && navCache && Date.now() - navCacheAt < 5 * 60 * 1000) return navCache;
    const res = await fetch('https://api.bilibili.com/x/web-interface/nav', {
      credentials: 'include',
      cache: 'no-store'
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    navCache = json;
    navCacheAt = Date.now();
    return json;
  }

  async function getWbiKeys(force) {
    if (!force && wbiCache && Date.now() - wbiCacheAt < 3 * 60 * 60 * 1000) return wbiCache;
    const nav = await getNav(force);
    const img = nav && nav.data && nav.data.wbi_img;
    if (!img || !img.img_url || !img.sub_url) throw new Error('无法获取 WBI 签名密钥');
    const extract = function (url) {
      return String(url || '')
        .split('/')
        .pop()
        .split('.')[0];
    };
    const raw = extract(img.img_url) + extract(img.sub_url);
    const key = MIXIN_TABLE.map(function (index) {
      return raw[index] || '';
    })
      .join('')
      .slice(0, 32);
    wbiCache = { key: key, raw: raw };
    wbiCacheAt = Date.now();
    return wbiCache;
  }

  function encodeValue(value) {
    return encodeURIComponent(String(value).replace(/[!'()*]/g, ''));
  }

  function plainQuery(params) {
    return Object.keys(params)
      .filter(function (key) {
        const value = params[key];
        return value !== undefined && value !== null && value !== '';
      })
      .sort()
      .map(function (key) {
        return encodeURIComponent(key) + '=' + encodeValue(params[key]);
      })
      .join('&');
  }

  function signedQuery(params, mixinKey) {
    const copy = {};
    Object.keys(params).forEach(function (key) {
      if (key === 'w_rid') return;
      const value = params[key];
      if (value === undefined || value === null || value === '') return;
      copy[key] = value;
    });
    copy.wts = Math.floor(Date.now() / 1000);
    const query = plainQuery(copy);
    return query + '&w_rid=' + md5(query + mixinKey);
  }

  async function requestJSON(url, params, options) {
    const opts = options || {};
    let query = '';
    if (params) {
      if (opts.wbi) {
        try {
          const keys = await getWbiKeys();
          query = signedQuery(params, keys.key);
        } catch (e) {
          query = plainQuery(params);
        }
      } else {
        query = plainQuery(params);
      }
    }
    const fullUrl = query ? url + '?' + query : url;
    const res = await fetch(fullUrl, { credentials: 'include', cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    if (opts.raw) return json;
    if (!json || json.code !== 0) {
      const error = new Error((json && json.message) || '接口返回异常');
      error.code = json && json.code;
      throw error;
    }
    return json;
  }

  /* ---------------- 视频信息 / 播放地址 ---------------- */
  const viewCache = new Map();
  const playCache = new Map();

  async function getVideoView(bvid, force) {
    if (!bvid) throw new Error('缺少 BV 号');
    const cached = viewCache.get(bvid);
    if (!force && cached && Date.now() - cached.at < 5 * 60 * 1000) return cached.data;
    const json = await requestJSON('https://api.bilibili.com/x/web-interface/view', { bvid: bvid });
    if (!json.data) throw new Error('视频信息为空');
    viewCache.set(bvid, { at: Date.now(), data: json.data });
    return json.data;
  }

  async function getBangumiSeason(epId, seasonId) {
    const params = {};
    if (epId) params.ep_id = Number(epId);
    else if (seasonId) params.season_id = Number(seasonId);
    else throw new Error('缺少剧集信息');
    const json = await requestJSON('https://api.bilibili.com/pgc/view/web/season', params);
    return json.result;
  }

  async function getPlayurl(options) {
    const opts = options || {};
    const key = (opts.bvid || '') + ':' + (opts.cid || '') + ':' + (opts.epId || '') + ':' + (opts.seasonId || '');
    const cached = playCache.get(key);
    if (!opts.force && cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.data;

    let data = null;

    if (opts.epId || opts.seasonId) {
      const params = { qn: 127, fnval: 4048, fnver: 0, fourk: 1 };
      if (opts.epId) params.ep_id = Number(opts.epId);
      else params.season_id = Number(opts.seasonId);
      const json = await requestJSON('https://api.bilibili.com/pgc/player/web/playurl', params, { raw: true });
      if (json && json.result) data = json.result;
      else if (json && json.data) data = json.data;
      else throw new Error((json && json.message) || '获取番剧播放地址失败');
    } else {
      if (!opts.bvid || !opts.cid) throw new Error('缺少视频编号或分P信息');
      const params = {
        bvid: opts.bvid,
        cid: opts.cid,
        qn: 127,
        fnval: 4048,
        fnver: 0,
        fourk: 1
      };
      try {
        const json = await requestJSON('https://api.bilibili.com/x/player/wbi/playurl', params, { wbi: true });
        data = json.data;
      } catch (e) {
        const json = await requestJSON('https://api.bilibili.com/x/player/playurl', params, { raw: true });
        if (!json || json.code !== 0 || !json.data) {
          throw new Error((json && json.message) || (e && e.message) || '获取播放地址失败');
        }
        data = json.data;
      }
    }

    if (!data) throw new Error('获取播放地址失败');
    playCache.set(key, { at: Date.now(), data: data });
    return data;
  }

  /* ---------------- 播放数据解析 ---------------- */
  const QN_LABELS = {
    127: '8K 超高清',
    126: '杜比视界',
    125: 'HDR 真彩',
    120: '4K 超清',
    116: '1080P60',
    112: '1080P+ 高码率',
    80: '1080P 高清',
    74: '720P60',
    64: '720P 准高清',
    32: '480P 标清',
    16: '360P 流畅',
    6: '240P 极速'
  };

  const FAMILY_ORDER = { avc: 0, hevc: 1, av1: 2, other: 3 };

  function asArray(value) {
    if (!value) return [];
    return Array.isArray(value) ? value : [value];
  }

  function codecFamily(codecs) {
    const text = String(codecs || '').toLowerCase();
    if (text.indexOf('avc1') === 0) return 'avc';
    if (text.indexOf('hev1') === 0 || text.indexOf('hvc1') === 0) return 'hevc';
    if (text.indexOf('av01') === 0) return 'av1';
    return 'other';
  }

  function codecLabel(family, codecs) {
    if (family === 'avc') return 'H.264';
    if (family === 'hevc') return 'H.265';
    if (family === 'av1') return 'AV1';
    return codecs || '未知编码';
  }

  function unwrapPlayurl(raw) {
    let node = raw;
    if (node && node.data && (node.data.dash || node.data.durl)) node = node.data;
    if (node && node.result && (node.result.dash || node.result.durl)) node = node.result;
    if (node && node.data && node.data.result && (node.data.result.dash || node.data.result.durl)) {
      node = node.data.result;
    }
    return node || {};
  }

  function analyzePlayurl(raw) {
    const data = unwrapPlayurl(raw);
    const dash = data.dash || null;
    const result = {
      videos: [],
      audios: [],
      durls: [],
      duration: data.timelength ? data.timelength / 1000 : 0,
      qualityLabels: {}
    };

    const labelMap = {};
    asArray(data.support_formats).forEach(function (item) {
      if (item && item.quality) {
        labelMap[item.quality] = item.new_description || item.description || QN_LABELS[item.quality] || '画质 ' + item.quality;
      }
    });
    if (Array.isArray(data.accept_quality) && Array.isArray(data.accept_description)) {
      data.accept_quality.forEach(function (qn, index) {
        if (!labelMap[qn]) labelMap[qn] = data.accept_description[index] || QN_LABELS[qn] || '画质 ' + qn;
      });
    }
    result.qualityLabels = labelMap;

    if (dash && Array.isArray(dash.video)) {
      dash.video.forEach(function (item) {
        const url = item.baseUrl || item.base_url;
        if (!url) return;
        const qn = Number(item.id);
        const family = codecFamily(item.codecs);
        const backups = asArray(item.backupUrl || item.backup_url).filter(Boolean);
        result.videos.push({
          qn: qn,
          qualityLabel: labelMap[qn] || QN_LABELS[qn] || '画质 ' + qn,
          family: family,
          codec: item.codecs || '',
          codecLabel: codecLabel(family, item.codecs),
          urls: [url].concat(backups),
          bandwidth: Number(item.bandwidth) || 0,
          width: item.width || 0,
          height: item.height || 0,
          frameRate: item.frameRate || '',
          mime: item.mimeType || 'video/mp4',
          key: qn + '|' + family
        });
      });
    }

    if (dash && dash.duration && !result.duration) result.duration = Number(dash.duration) || 0;

    const audioKeys = new Set();
    function pushAudio(item, kind) {
      if (!item) return;
      const url = item.baseUrl || item.base_url;
      if (!url) return;
      const id = Number(item.id) || 0;
      const bandwidth = Number(item.bandwidth) || 0;
      const key = kind + '|' + id + '|' + bandwidth;
      if (audioKeys.has(key)) return;
      audioKeys.add(key);
      const kbps = bandwidth ? Math.round(bandwidth / 1000) : 0;
      let label;
      if (kind === 'flac') label = 'Hi-Res 无损';
      else if (kind === 'dolby') label = '杜比全景声';
      else if (id === 30280) label = '高码率 AAC';
      else if (id === 30232) label = '标准 AAC';
      else if (id === 30216) label = '流畅 AAC';
      else label = 'AAC';
      if (kbps) label += ' · ' + kbps + ' kbps';
      result.audios.push({
        id: id,
        kind: kind,
        key: key,
        label: label,
        codec: item.codecs || '',
        urls: [url].concat(asArray(item.backupUrl || item.backup_url).filter(Boolean)),
        bandwidth: bandwidth,
        mime: item.mimeType || (kind === 'flac' ? 'audio/flac' : 'audio/mp4')
      });
    }

    if (dash) {
      asArray(dash.audio).forEach(function (item) {
        pushAudio(item, 'aac');
      });
      if (dash.dolby && dash.dolby.audio) {
        asArray(dash.dolby.audio).forEach(function (item) {
          pushAudio(item, 'dolby');
        });
      }
      if (dash.flac && dash.flac.audio) {
        asArray(dash.flac.audio).forEach(function (item) {
          pushAudio(item, 'flac');
        });
      }
    }

    asArray(data.durl).forEach(function (item, index) {
      if (!item || !item.url) return;
      result.durls.push({
        index: index,
        urls: [item.url].concat(asArray(item.backup_url).filter(Boolean)),
        size: Number(item.size) || 0,
        length: Number(item.length) || 0,
        isFlv: /\.flv(\?|$)/i.test(item.url),
        key: 'durl|' + index,
        label: '完整视频（含音轨）' + (index > 0 ? ' ' + (index + 1) : '')
      });
    });

    result.videos.sort(function (a, b) {
      if (b.qn !== a.qn) return b.qn - a.qn;
      const rankA = FAMILY_ORDER[a.family] === undefined ? 9 : FAMILY_ORDER[a.family];
      const rankB = FAMILY_ORDER[b.family] === undefined ? 9 : FAMILY_ORDER[b.family];
      if (rankA !== rankB) return rankA - rankB;
      return b.bandwidth - a.bandwidth;
    });

    result.audios.sort(function (a, b) {
      if (b.bandwidth !== a.bandwidth) return b.bandwidth - a.bandwidth;
      return a.label.localeCompare(b.label);
    });

    /* 识别账号无权获取的“登录 / 大会员专属”画质，用于界面提示 */
    const availableQns = new Set(result.videos.map(function (item) {
      return item.qn;
    }));
    const vipLabels = [];
    const loginLabels = [];
    asArray(data.support_formats).forEach(function (item) {
      if (!item || !item.quality) return;
      const qn = Number(item.quality);
      if (availableQns.has(qn)) return;
      const label = item.new_description || item.description || QN_LABELS[qn] || '画质 ' + qn;
      if (item.need_vip) {
        if (vipLabels.indexOf(label) < 0) vipLabels.push(label);
      } else if (item.need_login) {
        if (loginLabels.indexOf(label) < 0) loginLabels.push(label);
      }
    });
    result.needVipQualities = vipLabels;
    result.needLoginQualities = loginLabels;

    /* 部分接口不返回 need_vip / need_login，使用 support_formats 与可用流的差值推断 */
    const blocked = [];
    asArray(data.support_formats).forEach(function (item) {
      if (!item || !item.quality) return;
      const qn = Number(item.quality);
      if (availableQns.has(qn)) return;
      const label = item.new_description || item.description || QN_LABELS[qn] || '画质 ' + qn;
      if (blocked.indexOf(label) < 0) blocked.push(label);
    });
    result.blockedQualities = blocked;
    result.bestAvailableLabel = result.videos.length ? result.videos[0].qualityLabel : '';

    /* 番剧 / 课程试看片段识别 */
    result.isPreview = !!(Number(data.is_preview) === 1 || Number(data.isPreview) === 1);

    return result;
  }

  function pickVideo(analysis, key) {
    if (!analysis) return null;
    if (key && key.indexOf('durl|') === 0 && analysis.durls.length) {
      const index = Number(key.split('|')[1]) || 0;
      return analysis.durls[index] || analysis.durls[0] || null;
    }
    if (!analysis.videos.length) {
      return analysis.durls[0] || null;
    }
    if (key) {
      const parts = String(key).split('|');
      const qn = Number(parts[0]);
      const family = parts[1];
      const exact = analysis.videos.find(function (item) {
        return item.qn === qn && item.family === family;
      });
      if (exact) return exact;
      const sameQuality = analysis.videos.filter(function (item) {
        return item.qn === qn;
      });
      if (sameQuality.length) return sameQuality[0];
      const lower = analysis.videos.filter(function (item) {
        return item.qn <= qn;
      });
      if (lower.length) return lower[0];
    }
    return analysis.videos[0];
  }

  function pickAudio(analysis, key) {
    if (!analysis || !analysis.audios.length) return null;
    if (key) {
      const exact = analysis.audios.find(function (item) {
        return item.key === key;
      });
      if (exact) return exact;
    }
    const aac = analysis.audios.find(function (item) {
      return item.kind === 'aac';
    });
    return aac || analysis.audios[0];
  }

  BDM.api = {
    md5: md5,
    getNav: getNav,
    getWbiKeys: getWbiKeys,
    getVideoView: getVideoView,
    getBangumiSeason: getBangumiSeason,
    getPlayurl: getPlayurl,
    analyzePlayurl: analyzePlayurl,
    pickVideo: pickVideo,
    pickAudio: pickAudio,
    QN_LABELS: QN_LABELS
  };
})();
