# B站下载助手 · 本地直下

一个遵循 **Manifest V3** 的 Bilibili 网页版下载扩展。在 B 站任意页面右下角提供可自由拖拽的悬浮按钮，点击后打开下载面板，支持**视频 / 音频 / 封面**独立下载、格式选择，以及**列表页 / 合集页批量下载**；并内置**本地转码工作台**，可把本地音视频文件转换为 MP3 / WAV / FLAC / M4A / MP4 / WebM / MKV / GIF。

所有资源捕获、转码与保存均在浏览器本地完成，**不依赖任何第三方下载服务或云端接口**。

---

## 功能概览

| 能力 | 说明 |
| --- | --- |
| 悬浮按钮 | 右下角可拖拽，位置跨页面记忆，自动限制在可视区域内 |
| 资源识别 | 优先读取播放器真实播放请求（含大会员画质），失败时回退官方接口 |
| 资源类型 | 视频、音频、封面可分别勾选下载，也可用「全资源」一键下载三者 |
| 格式选择 | 视频按画质 + 编码选择（H.264 / H.265 / AV1）；音频可选 M4A、MP3（本地转码 192kbps）、WAV 转码（无损音轨保持 FLAC）；封面可选 JPG / PNG / WEBP |
| 分P支持 | 视频页可选择任意分 P |
| 批量下载 | 自动扫描列表页、合集页、个人主页等页面中的视频链接，勾选后依次下载 |
| 任务队列 | 实时进度、单任务取消、全部停止、清除已完成 |
| 转码工作台 | 独立扩展页面，上传本地音视频后可转码为 MP3 / WAV / FLAC / M4A / MP4 / WebM / MKV / GIF，视频可仅提取音轨；全部本地处理 |
| 入口 | 点击浏览器工具栏中的扩展图标，或面板右上角 `⇄` 按钮打开转码工作台 |
| 浏览器兼容 | Chrome / Edge（Manifest V3），Firefox 128+（使用独立的 Firefox manifest） |
| 页面隔离 | 面板运行在 Shadow DOM 中，不注入样式、不修改页面结构 |

---

## 目录结构

```
哔哩哔哩下载助手/
├─ manifest.json              # Chrome / Edge 使用
├─ manifest.firefox.json      # Firefox 使用（加载前替换 manifest.json）
├─ icons/                     # 扩展图标
├─ pages/
│  └─ transcode.html          # 转码工作台页面
├─ src/
│  ├─ background.js           # 后台：默认设置、小文件代理抓取、打开转码页
│  ├─ interceptor.js          # 页面世界：拦截播放器 playurl / __playinfo__
│  ├─ content.js              # 主流程：页面识别、下载、批量队列
│  ├─ transcode.js            # 转码工作台逻辑（FFmpeg 队列、进度、保存）
│  ├─ lib/
│  │  ├─ utils.js             # 存储、格式化、WAV / MP3 转码、封面转换等
│  │  ├─ lame.min.js          # 本地 MP3 编码器（lamejs，LGPL-3.0）
│  │  ├─ lamejs.LICENSE.txt   # 第三方组件许可说明
│  │  ├─ api.js               # WBI 签名、视频信息 / 播放地址、DASH 解析
│  │  ├─ ffmpeg/              # FFmpeg WASM 内核（GPL-2.0-or-later）与 NOTICE
│  │  └─ ffmpeg-wrapper/      # @ffmpeg/ffmpeg 包装层（MIT）
│  └─ ui/
│     └─ panel.js             # 悬浮按钮 + 下载面板（Shadow DOM）
└─ docs/
   └─ USAGE.md                # 详细使用文档
```

---

## 安装说明

### Chrome / Edge

1. 打开浏览器扩展管理页：
   - Chrome：地址栏输入 `chrome://extensions/`
   - Edge：地址栏输入 `edge://extensions/`
2. 打开右上角 / 左侧的 **开发者模式**。
3. 点击 **加载已解压的扩展程序**（Chrome）或 **加载解压缩的扩展**（Edge）。
4. 选择本项目根目录（包含 `manifest.json` 的文件夹）。
5. 打开任意 `https://www.bilibili.com/` 页面，右下角出现粉色悬浮按钮即安装成功。

> 需要 Chrome / Edge 111 及以上版本（`content_scripts` 的 MAIN world 支持）。

### Firefox（128 及以上）

Firefox 的 Manifest V3 后台使用 Event Page，而非 Service Worker，因此需要换用 Firefox 专用清单：

1. 复制整个项目文件夹（例如复制为 `哔哩哔哩下载助手-firefox`）。
2. 在副本中用 `manifest.firefox.json` 覆盖 `manifest.json`：

   ```powershell
   Copy-Item .\manifest.firefox.json .\manifest.json -Force
   ```

3. 打开 `about:debugging#/runtime/this-firefox`。
4. 点击 **临时载入附加组件**，选择该副本中的 `manifest.json`。
5. 打开 B 站页面即可使用。

> Firefox 临时载入的扩展在浏览器重启后会失效，需要重新载入；如需长期使用，可自行打包并签名。
> Firefox 128 以下版本不支持 `world: "MAIN"` 的静态内容脚本，请升级浏览器。

---

## 快速使用

1. 打开任意 B 站视频、番剧或课程页面。
2. 点击右下角悬浮按钮打开面板（拖动按钮可调整位置，面板会自动避开屏幕边缘）。
3. 在「当前视频」中勾选需要的资源：
   - **视频**：选择画质与编码，保存为独立 MP4 文件。
   - **音频**：选择音轨与输出格式（M4A / MP3 / WAV），保存为独立音频文件。
   - **封面**：选择 JPG / PNG / WEBP。
4. 点击 **开始下载**（或点 **全资源** 一键下载视频 + 音频 + 封面），在「任务」标签查看进度。
5. 在列表页 / 合集页切换到「批量下载」，点击 **扫描** 后勾选视频，即可批量下载。
6. 需要转换本地音视频格式时，点击浏览器工具栏中的扩展图标（或面板右上角 `⇄` 按钮）打开**转码工作台**，把文件拖入页面或在页面上点击选择，选好目标格式后开始转换。

详细操作与故障排查见 [使用文档](docs/USAGE.md)。

---

## 技术说明

- **资源捕获不依赖页面 DOM 结构**：`interceptor.js` 在页面世界包装 `fetch` / `XMLHttpRequest`，只截获播放器自身的 `playurl` 响应和 `__playinfo__`，因此页面改版一般不影响识别。
- **接口兜底**：视频页通过官方 `x/player/wbi/playurl`（带 WBI 签名）获取 DASH 流；番剧 / 课程走 `pgc/player/web/playurl`。签名异常时自动回退无签名接口。
- **登录态与会员权益**：请求携带当前站点 Cookie，接口按账号实际权限返回可用画质。扩展不会绕过会员限制，只能下载账号有权播放的流。
- **媒体下载**：在页面上下文（content script）中直接 `fetch` 媒体地址，浏览器自动携带正确的 Referer 和 Origin；读取为 Blob 后用 `<a download>` 保存到本地，全程不经过第三方。
- **音频转码（下载链路）**：使用浏览器 Web Audio API 在本地解码；WAV 输出 PCM 16bit，MP3 使用随扩展本地加载的开源编码器 lamejs（192kbps）编码，不联网、不经过外部服务。
- **MP3 组件声明**：`src/lib/lame.min.js` 来自 [lamejs](https://github.com/zhuker/lamejs)（LGPL-3.0），许可原文见 `src/lib/lamejs.LICENSE.txt`。
- **转码工作台**：`pages/transcode.html` + `src/transcode.js` 使用 **FFmpeg WASM** 在扩展页面内完成转换。内核文件（`src/lib/ffmpeg/ffmpeg-core.js` 与约 31 MB 的 `ffmpeg-core.wasm`）随扩展一起本地加载，首次打开页面时才载入，之后在同一页面会话内复用；包装层来自 `@ffmpeg/ffmpeg`。整个过程不连接任何转码服务器，文件不会离开本机。
- **转码许可**：FFmpeg 内核为 [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) 0.12.x 构建，遵循 **GPL-2.0-or-later**；`src/lib/ffmpeg-wrapper/` 来自 `@ffmpeg/ffmpeg`（MIT）。许可说明见 `src/lib/ffmpeg/NOTICE.txt`。如二次分发，请一并遵守 GPL 条款。
- **WebAssembly 与 CSP**：`manifest.json` 的 `content_security_policy.extension_pages` 增加了 `'wasm-unsafe-eval'`，用于在扩展页面中实例化 WebAssembly（Chrome / Edge 111+ 支持）。除此之外仍保持 `script-src 'self'`，不允许远程脚本。
- **封面转码**：使用 Canvas 在本地完成 JPG / PNG / WEBP 转换。
- **权限最小化**：仅申请 `storage` 以及 B 站、B 站媒体域名、封面域名的访问权限，不读取其他网站。

---

## 常见问题

**Q：面板显示「未捕获」，或提示没有可用视频流？**  
先点击播放视频，再点「刷新资源」。部分视频需要登录、大会员或特定地区权限；未登录时只能获取较低画质。

**Q：下载 403 / 失败？**  
媒体地址有时效（约 2 小时）且绑定访问权限，请重新点击「刷新资源」获取新地址后重试。批量任务失败的联系视频通常会标记为失败，可单独重试。

**Q：批量下载时浏览器只下载了第一个文件？**  
Chrome / Edge 会拦截站点连续自动下载。请在地址栏右侧的下载提示中选择「允许」，或到 `chrome://settings/content/automaticDownloads` 允许 `bilibili.com`。Firefox 出现提示时同样选择允许。

**Q：为什么视频和音频是两个文件？**  
B 站网页使用 DASH 分轨播放，视频轨与音频轨分离。本扩展按需求提供独立的视频、音频与封面下载；转码工作台只能转换**单个**本地文件，不提供把视频轨与音频轨合成一个文件的功能，需要合并请使用本地播放器或工具。

**Q：能下载会员 / 付费内容吗？**  
只能下载**当前登录账号有权播放**的内容。扩展请求会带上你浏览器的登录 Cookie，接口按账号真实权限返回清晰度；大会员专享画质、番剧、课程等能否下载取决于你的账号权益。扩展**不绕过付费、不破解 DRM、不伪造会员身份**，也没有「解锁会员」的能力。若视频只能试看，扩展同样只能拿到试看片段。

**Q：转码工作台支持哪些格式？有什么限制？**  
- 音频输出：MP3、WAV、FLAC、M4A；视频输出：MP4、WebM、MKV、GIF，视频也可仅提取音轨。
- 单文件建议不超过约 1.2 GB；FFmpeg 内核在首次打开页面时加载约 31 MB 本地文件，之后同页面会话内复用。
- 纯浏览器内软件编码，速度明显慢于桌面 FFmpeg，长视频（尤其是 WebM / GIF）耗时较长；转换期间可以停止，但会丢弃当前进度。
- 输入编码不受支持时，页面会在日志中给出 FFmpeg 原始报错，可换一种输出格式或先转换为常见编码再试。

**Q：能下载直播吗？**  
当前版本聚焦点播内容（普通视频、番剧、课程）。直播流为实时 HLS / 分片协议，暂未支持。

**Q：下载大视频时浏览器卡顿或崩溃？**  
媒体会在内存中拼装为 Blob 后保存，建议单个视频不超过 2 GB，并避免一次批量勾选过多视频。下载队列本身是串行执行的。

**Q：扩展会不会修改 B 站页面？**  
不会。面板通过 Shadow DOM 隔离，悬浮按钮和面板只覆盖自身区域；不注入全局样式，不修改页面 DOM 结构。

更多问题与排查步骤见 [docs/USAGE.md](docs/USAGE.md)。

---

## 免责声明

本扩展仅用于个人学习、研究与备份**自己有权访问**的内容。请遵守 Bilibili 用户协议、相关法律法规与版权要求，不要将下载内容用于二次传播、商业用途或其他侵权行为。因使用本工具产生的任何法律责任由使用者自行承担。
