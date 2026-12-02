/**
 * 手机端页面：由主进程的 HTTP 服务直接吐出一段自包含的 HTML。
 * 手机浏览器扫码打开即可用，不需要装任何 App —— 这是本项目的核心卖点。
 *
 * 页面分两屏：
 *  1. 配对屏：扫码带来的令牌直接换取绑定，或者手输电脑上显示的 6 位码
 *  2. 主屏：配对成功后才出现，所有请求都带 x-pair-token
 */
export function mobilePage(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="theme-color" content="#14100f" />
<link rel="manifest" href="/manifest.webmanifest" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-title" content="闪传" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
<title>闪传 · 手机互传</title>
<style>
  /* 手机端：墨黑 + 血红的漫画风格，和电脑端一套视觉 */
  :root {
    --ink: #120d0e;
    --card: #1c1416;
    --line: rgba(255, 255, 255, 0.08);
    --text: #f3e9e9;
    --dim: #a99c9f;
    --red: #e11d2a;
    --red-soft: rgba(225, 29, 42, 0.16);
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    background: var(--ink); color: var(--text); padding-bottom: 40px;
    -webkit-text-size-adjust: 100%;
  }
  .hero {
    position: relative; overflow: hidden;
    background:
      radial-gradient(120% 140% at 86% 118%, rgba(225, 29, 42, .55) 0%, rgba(120, 10, 18, .22) 40%, rgba(18, 12, 13, 0) 68%),
      linear-gradient(150deg, #1a1012 0%, #241013 55%, #2b0d10 100%);
    color: #fff; padding: 26px 20px 82px; border-radius: 0 0 26px 26px;
  }
  /* 集中线：漫画的"发力"感 */
  .hero::before {
    content: ""; position: absolute; inset: -70% -30%;
    background: repeating-conic-gradient(from 0deg at 84% 60%,
      rgba(255, 86, 86, .14) 0deg .9deg, rgba(255, 86, 86, 0) .9deg 3.6deg);
    pointer-events: none;
  }
  .hero::after {
    content: ""; position: absolute; right: -56px; top: -64px; width: 180px; height: 180px;
    background: radial-gradient(circle, rgba(255, 70, 70, .5), rgba(255, 70, 70, 0) 70%);
    border-radius: 50%;
  }
  /* 伞骨放射：十二等分，对应千机伞的十二形态 */
  .hero-fan {
    position: absolute; right: -18%; top: -50%; width: 78%; height: 190%;
    pointer-events: none;
    background: repeating-conic-gradient(from 196deg at 100% 4%,
      rgba(255, 90, 99, .22) 0deg .6deg, rgba(255, 90, 99, 0) .6deg 7.2deg);
    -webkit-mask-image: radial-gradient(circle at 100% 4%, #000 0%, rgba(0,0,0,.3) 50%, transparent 74%);
    mask-image: radial-gradient(circle at 100% 4%, #000 0%, rgba(0,0,0,.3) 50%, transparent 74%);
  }
  /* CRT 扫描线 */
  .hero-scan {
    position: absolute; inset: 0; pointer-events: none;
    background: repeating-linear-gradient(180deg, rgba(255,255,255,.05) 0 1px, rgba(255,255,255,0) 1px 3px);
    opacity: .6;
  }
  .hero h1 {
    position: relative; margin: 0; font-size: 21px; font-weight: 800;
    font-style: italic; letter-spacing: .4px;
    text-shadow: 0 2px 16px rgba(225, 29, 42, .6);
  }
  .hero p { position: relative; margin: 7px 0 0; font-size: 12.5px; color: rgba(255, 214, 216, .78); }
  /* 标题下的签名条：一伞千机。放在 hero 内、卡片之上，别被上移的卡片盖住 */
  .hero-sign {
    position: relative; z-index: 3; display: flex; align-items: center; gap: 8px; margin-top: 11px;
    font-size: 10.5px; letter-spacing: .18em; color: rgba(255, 190, 194, .9);
    font-family: ui-monospace, Menlo, Consolas, monospace;
    text-shadow: 0 1px 6px rgba(0, 0, 0, .55);
  }
  .hero-sign::before {
    content: ""; flex: none; width: 7px; height: 7px; background: #ff2d3f;
    transform: rotate(45deg); box-shadow: 0 0 9px rgba(255, 45, 63, .8);
  }
  .badge {
    position: relative; display: inline-flex; align-items: center; gap: 6px; margin-top: 11px;
    background: rgba(225, 29, 42, .2); border: 1px solid rgba(255, 130, 140, .34);
    border-radius: 20px; padding: 4px 11px; font-size: 11.5px; color: #ffc2c5;
  }
  .badge i { width: 6px; height: 6px; border-radius: 50%; background: #4ade80; display: inline-block; }
  .wrap { padding: 0 14px; margin-top: -30px; position: relative; z-index: 1; }
  .card {
    position: relative;
    background: var(--card); border: 1px solid var(--line);
    border-radius: 16px; padding: 16px; margin-bottom: 12px;
    box-shadow: 0 10px 24px rgba(0, 0, 0, .35);
  }
  /* 卡片上沿一道 HUD 刻度线 */
  .card::after {
    content: ""; position: absolute; left: 14px; right: 14px; top: -1px; height: 2px;
    pointer-events: none;
    background-image: repeating-linear-gradient(90deg, rgba(255, 90, 99, .5) 0 1px, rgba(255, 90, 99, 0) 1px 7px);
  }
  .card h2 {
    margin: 0 0 12px; font-size: 13.5px; font-weight: 700; color: #f0dfe0;
    display: flex; align-items: center; gap: 7px;
  }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--red); display: inline-block;
    box-shadow: 0 0 8px rgba(225, 29, 42, .8); }
  .big-btn {
    display: flex; align-items: center; justify-content: center; gap: 9px;
    width: 100%; padding: 15px; border: none; border-radius: 13px; cursor: pointer;
    background: linear-gradient(135deg, #e11d2a, #ff5a1f); color: #fff;
    font-size: 15px; font-weight: 700; font-family: inherit; letter-spacing: .3px;
    box-shadow: 0 10px 22px rgba(225, 29, 42, .34);
  }
  .big-btn:active { transform: scale(.985); }
  .big-btn:disabled { opacity: .5; }
  .hint { margin: 10px 0 0; font-size: 11.5px; color: var(--dim); text-align: center; line-height: 1.6; }
  .tip {
    display: flex; gap: 10px; align-items: flex-start; background: #1f1517;
    border: 1px solid rgba(255, 130, 140, .2); border-radius: 12px; padding: 10px 12px;
    margin: 0 0 12px; font-size: 11.5px; color: #cfbfc1; line-height: 1.6;
  }
  .tip button {
    border: 0; background: transparent; color: #8d7f82; font-size: 17px;
    line-height: 1; padding: 0 2px; cursor: pointer; flex: none;
  }
  .task { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px solid var(--line); }
  .task:last-child { border-bottom: none; }
  .task .name { flex: 1; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .task .pct { font-size: 11.5px; color: #ff8b8b; font-variant-numeric: tabular-nums; }
  /* 能量条：和电脑端同一套斜纹 */
  .bar { position: relative; height: 6px; background: #2a1c1e; border-radius: 3px; overflow: hidden; margin-top: 5px; }
  .bar > i {
    display: block; height: 100%; width: 0; border-radius: 3px;
    background: linear-gradient(90deg, #b30d19, #e11d2a 55%, #ff7a18);
    box-shadow: 0 0 10px rgba(225, 29, 42, .6);
    transition: width .18s;
    background-image: repeating-linear-gradient(-45deg, rgba(255,255,255,.28) 0 4px, rgba(255,255,255,0) 4px 9px),
      linear-gradient(90deg, #b30d19, #e11d2a 55%, #ff7a18);
    background-size: 13px 13px, 100% 100%;
  }
  /* 只有正在传的时候才流动，传完停住，不然「已送达」旁边还在转很怪 */
  .bar > i.run { animation: energy .65s linear infinite; }
  @keyframes energy { from { background-position: 0 0, 0 0; } to { background-position: 13px 0, 0 0; } }
  .file-row { display: flex; align-items: center; gap: 10px; padding: 11px 0; border-bottom: 1px solid var(--line); }
  .file-row:last-child { border-bottom: none; }
  .file-icon {
    width: 34px; height: 34px; border-radius: 9px; background: var(--red-soft); color: #ff8f8f;
    display: flex; align-items: center; justify-content: center; font-size: 15px; flex-shrink: 0;
  }
  .file-meta { flex: 1; min-width: 0; }
  .file-meta b { display: block; font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .file-meta span { font-size: 11px; color: var(--dim); }
  a.dl {
    font-size: 12.5px; color: #ff9a9a; text-decoration: none; padding: 6px 11px; border-radius: 9px;
    background: var(--red-soft); border: 1px solid rgba(255, 130, 140, .26); flex-shrink: 0;
  }
  textarea {
    width: 100%; min-height: 76px; resize: vertical; border: 1px solid var(--line); border-radius: 12px;
    padding: 11px; font-size: 13.5px; font-family: inherit; color: var(--text); background: #241a1c;
  }
  textarea:focus { outline: none; border-color: rgba(255, 110, 120, .55); background: #2a1e20; }
  .send-btn {
    margin-top: 9px; width: 100%; padding: 12px; border-radius: 11px; border: none;
    background: var(--red-soft); color: #ff9a9a; font-size: 14px; font-weight: 700; font-family: inherit;
  }
  .empty { text-align: center; color: #a5989c; font-size: 12.5px; padding: 20px 0; }
  .toast {
    position: fixed; left: 50%; bottom: 34px; transform: translate(-50%, 20px);
    background: rgba(28, 20, 22, .96); color: #fff; padding: 10px 18px; border-radius: 22px;
    border: 1px solid rgba(255, 130, 140, .3);
    font-size: 13px; opacity: 0; pointer-events: none; transition: all .24s; z-index: 99;
    max-width: 82vw; text-align: center; line-height: 1.5;
  }
  .toast.show { opacity: 1; transform: translate(-50%, 0); }

  /* ---------- 配对屏 ---------- */
  #screenPair { display: none; }
  #screenPair.on { display: block; }
  .pair-card { text-align: center; padding: 22px 18px; }
  .pair-card h2 { justify-content: center; font-size: 15px; margin-bottom: 6px; }
  .pair-card .sub { font-size: 12.5px; color: var(--dim); margin: 0 0 18px; line-height: 1.6; }
  .code-input {
    width: 100%; text-align: center; font-size: 30px; letter-spacing: 12px; font-weight: 700;
    border: 1.5px solid var(--line); border-radius: 14px; padding: 14px 0 14px 12px;
    font-family: ui-monospace, Menlo, monospace; color: #fff; background: #241a1c;
  }
  .code-input:focus { outline: none; border-color: var(--red); background: #2a1e20; }
  .pair-btn {
    margin-top: 14px; width: 100%; padding: 14px; border-radius: 13px; border: none;
    background: linear-gradient(135deg, #e11d2a, #ff5a1f); color: #fff; font-size: 15px;
    font-weight: 700; font-family: inherit; box-shadow: 0 10px 22px rgba(225, 29, 42, .32);
  }
  .pair-btn:disabled { opacity: .55; box-shadow: none; }
  .pair-state { margin-top: 14px; font-size: 12.5px; color: var(--dim); line-height: 1.6; min-height: 20px; }
  .spinner {
    width: 26px; height: 26px; margin: 0 auto 12px; border-radius: 50%;
    border: 2.5px solid rgba(255, 255, 255, .12); border-top-color: var(--red);
    animation: spin .8s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  .divider { display: flex; align-items: center; gap: 10px; margin: 18px 0 4px; color: #96898c; font-size: 11.5px; }
  .divider::before, .divider::after { content: ""; flex: 1; height: 1px; background: var(--line); }
  .unbind { display: block; margin: 18px auto 0; background: none; border: none; color: #a2959a; font-size: 12px; font-family: inherit; text-decoration: underline; }
  #screenMain { display: none; }
  #screenMain.on { display: block; }
  .warn {
    background: rgba(120, 80, 10, .22); color: #f0c473; border: 1px solid rgba(240, 196, 115, .26);
    border-radius: 12px; padding: 11px 13px; font-size: 12px; line-height: 1.6; margin-bottom: 12px;
  }
  .wx-url {
    display: block; margin-top: 8px; padding: 7px 9px; border-radius: 8px;
    background: #241a1c; border: 1px solid rgba(240, 196, 115, .3); color: #f0c473;
    font-size: 12px; word-break: break-all; user-select: all; -webkit-user-select: all;
    font-family: ui-monospace, Menlo, Consolas, monospace;
  }
</style>
</head>
<body>

<!-- ======================= 配对屏 ======================= -->
<div id="screenPair">
  <div class="hero">
    <span class="hero-fan"></span>
    <span class="hero-scan"></span>
    <h1 id="pairTitle">连接到电脑</h1>
    <p>首次连接需要电脑端确认一次，之后就自动记住了</p>
    <div class="hero-sign">一伞千机 · 十二形态</div>
  </div>
  <div class="wrap">
    <div id="pairWxTip" class="warn" style="display:none">
      你现在在微信里打开这个页面。小文件可以直接传；大文件建议点右上角「在浏览器中打开」后再传，成功率更高。
    </div>
    <div class="card pair-card">
      <h2><span class="dot"></span>输入配对码</h2>
      <p class="sub">在电脑上打开「手机扫码」面板，把上面显示的 6 位数字填进来</p>
      <input class="code-input" id="code" inputmode="numeric" maxlength="6" placeholder="——————" autocomplete="one-time-code" />
      <button class="pair-btn" id="pairBtn">连接这台电脑</button>
      <div class="pair-state" id="pairState"></div>
      <div class="divider">或</div>
      <button class="unbind" id="retryScan">重新扫一次电脑上的二维码</button>
    </div>
  </div>
</div>

<!-- ======================= 主屏 ======================= -->
<div id="screenMain">
  <div class="hero">
    <span class="hero-fan"></span>
    <span class="hero-scan"></span>
    <h1 id="devName">闪传</h1>
    <p>手机 ↔ 电脑 · 同一网络内直传，不经过服务器</p>
    <span class="badge"><i></i><span id="boundAs">已绑定</span></span>
    <div class="hero-sign">千机伞 · 直连通道</div>
  </div>

  <div class="wrap">
    <div id="banner"></div>

    <div id="installTip" class="tip" style="display:none">
      <span>把本页「添加到主屏幕」，下次点图标就能用，不用再扫码；配对记录也会留着。</span>
      <button id="tipClose" type="button" aria-label="知道了">×</button>
    </div>

    <div class="card">
      <h2><span class="dot"></span>传到电脑</h2>
      <button class="big-btn" id="pick">
        <span style="font-size:17px">＋</span> 选择文件 / 照片
      </button>
      <input type="file" id="file" multiple hidden />
      <p class="hint">文件只在局域网内传输，不会上传到任何云服务</p>
      <div id="tasks"></div>
    </div>

    <div class="card">
      <h2><span class="dot"></span>可下载的文件</h2>
      <div id="outbox"><div class="empty">电脑分享的文件、其他手机传上来的文件都会出现在这里</div></div>
    </div>

    <div class="card">
      <h2><span class="dot"></span>文字速递</h2>
      <textarea id="text" placeholder="粘贴一段文字，直接进电脑剪贴板…"></textarea>
      <button class="send-btn" id="sendText">发送到电脑剪贴板</button>
    </div>

    <button class="unbind" id="unbind">解除这台手机的绑定</button>
  </div>
</div>

<div class="toast" id="toast"></div>

<script>
(function () {
  var TOKEN_KEY = 'fd_token';
  var token = localStorage.getItem(TOKEN_KEY) || '';
  var deviceInfo = null;
  var outboxTimer = null;

  function toast(msg) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }
  function fmt(n) {
    if (!n && n !== 0) return '';
    var u = ['B', 'KB', 'MB', 'GB'];
    var i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (i === 0 ? n : n.toFixed(1)) + ' ' + u[i];
  }
  function ua() { return navigator.userAgent || ''; }
  function platformKind() {
    if (/iPhone|iPad|iPod/i.test(ua())) return 'ios';
    if (/Android/i.test(ua())) return 'android';
    return 'desktop';
  }
  function deviceLabel() {
    var u = ua();
    var model = /iPhone/i.test(u) ? 'iPhone'
      : /iPad/i.test(u) ? 'iPad'
      : /Android/i.test(u) ? 'Android 手机'
      : /Macintosh/i.test(u) ? 'Mac'
      : /Windows/i.test(u) ? 'Windows 电脑'
      : '手机';
    var br = /MicroMessenger/i.test(u) ? '微信'
      : /Edg\\//i.test(u) ? 'Edge'
      : /Chrome\\//i.test(u) ? 'Chrome'
      : /Firefox\\//i.test(u) ? 'Firefox'
      : /Safari\\//i.test(u) ? 'Safari'
      : '浏览器';
    return model + ' · ' + br;
  }

  /** 所有受保护接口都带令牌 */
  function api(url, opts) {
    opts = opts || {};
    opts.headers = Object.assign({}, opts.headers || {});
    if (token) opts.headers['x-pair-token'] = token;
    return fetch(url, opts).then(function (res) {
      if (res.status === 401) {
        token = '';
        localStorage.removeItem(TOKEN_KEY);
        showPair('电脑端已经解除了绑定，请重新配对');
        throw new Error('unauthorized');
      }
      return res;
    });
  }

  function showPair(msg) {
    document.getElementById('screenPair').classList.add('on');
    document.getElementById('screenMain').classList.remove('on');
    if (outboxTimer) { clearInterval(outboxTimer); outboxTimer = null; }
    if (msg) document.getElementById('pairState').textContent = msg;
  }

  function showMain(info) {
    deviceInfo = info;
    document.getElementById('screenPair').classList.remove('on');
    document.getElementById('screenMain').classList.add('on');
    document.getElementById('devName').textContent = (info && info.name) || '闪传';
    document.getElementById('boundAs').textContent = '已绑定 ' + ((info && info.device && info.device.name) || '');
    renderBanner();
    maybeShowInstallTip();
    loadOutbox();
    if (outboxTimer) clearInterval(outboxTimer);
    outboxTimer = setInterval(loadOutbox, 4000);
  }

  /* 只在「不是主屏幕图标打开」且用户没关过时提示一次，扫码的复购摩擦就消失在这 */
  function maybeShowInstallTip() {
    var tip = document.getElementById('installTip');
    if (!tip) return;
    var dismissed = false;
    try { dismissed = localStorage.getItem('flashdrop.installTip') === 'off'; } catch (e) {}
    if (dismissed) return;
    var standalone = window.navigator.standalone === true ||
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    if (standalone) return;
    tip.style.display = 'flex';
    var close = document.getElementById('tipClose');
    if (close) close.onclick = function () {
      tip.style.display = 'none';
      try { localStorage.setItem('flashdrop.installTip', 'off'); } catch (e) {}
    };
  }

  function renderBanner() {
    var b = document.getElementById('banner');
    var d = (deviceInfo && deviceInfo.device) || {};
    var parts = [];
    if (d.allowUpload === false) parts.push('电脑端关闭了这台手机的上传权限，你可以下载但不能发文件');
    if (d.allowDownload === false) parts.push('电脑端关闭了这台手机的下载权限');
    var inWechat = /MicroMessenger/i.test(ua());
    if (inWechat) parts.push('微信内置浏览器上传大文件容易失败，建议点右上角「在浏览器中打开」');
    b.innerHTML = '';
    parts.forEach(function (p) {
      var div = document.createElement('div');
      div.className = 'warn';
      div.textContent = p;
      b.appendChild(div);
    });
    // 微信里再给一条可长按复制的地址，省得用户找不到「在浏览器中打开」
    if (inWechat) {
      var tip = document.createElement('div');
      tip.className = 'warn';
      tip.appendChild(document.createTextNode('长按下面这段地址可以复制，粘到浏览器里打开：'));
      var code = document.createElement('code');
      code.className = 'wx-url';
      code.textContent = location.origin + '/';
      tip.appendChild(code);
      b.appendChild(tip);
    }
    document.getElementById('pick').disabled = d.allowUpload === false;
  }

  /* ---------------------------- 配对 ---------------------------- */

  function doPair(payload) {
    payload.deviceName = deviceLabel();
    payload.platform = platformKind();
    return fetch('/api/pair', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (r) { return r.json(); });
  }

  function enterMain() {
    return api('/api/me').then(function (r) { return r.json(); }).then(function (info) {
      if (info && info.ok) { showMain(info); return true; }
      showPair('绑定信息已失效，请重新配对');
      return false;
    }).catch(function () { return false; });
  }

  function submitPair(payload, stateEl, btn) {
    stateEl.innerHTML = '<div class="spinner"></div>等待电脑上点「允许」…';
    if (btn) btn.disabled = true;
    doPair(payload).then(function (res) {
      if (res && res.ok && res.token) {
        token = res.token;
        localStorage.setItem(TOKEN_KEY, token);
        stateEl.textContent = '已连接，正在进入…';
        return enterMain();
      }
      stateEl.textContent = (res && res.error) || '配对失败，请重试';
      if (btn) btn.disabled = false;
      return false;
    }).catch(function () {
      stateEl.textContent = '连不上电脑，确认手机和电脑在同一个 Wi-Fi';
      if (btn) btn.disabled = false;
    });
  }

  document.getElementById('pairBtn').addEventListener('click', function () {
    var code = (document.getElementById('code').value || '').replace(/\\D/g, '');
    if (code.length !== 6) { toast('请输入电脑上显示的 6 位数字'); return; }
    submitPair({ code: code }, document.getElementById('pairState'), this);
  });
  document.getElementById('retryScan').addEventListener('click', function () {
    toast('请在电脑上刷新二维码后重新扫描');
  });

  /* ---------------------------- 主屏逻辑 ---------------------------- */

  var input = document.getElementById('file');
  var taskBox = document.getElementById('tasks');
  document.getElementById('pick').addEventListener('click', function () { input.click(); });
  input.addEventListener('change', function () {
    var files = Array.prototype.slice.call(input.files || []);
    files.forEach(upload);
    input.value = '';
  });

  function upload(file) {
    var row = document.createElement('div');
    row.className = 'task';
    row.innerHTML = '<div class="name"></div><div class="pct">0%</div>';
    row.querySelector('.name').textContent = file.name;
    var bar = document.createElement('div');
    bar.className = 'bar';
    bar.innerHTML = '<i></i>';
    var holder = document.createElement('div');
    holder.appendChild(row);
    holder.appendChild(bar);
    taskBox.insertBefore(holder, taskBox.firstChild);

    var pct = row.querySelector('.pct');
    var fill = bar.querySelector('i');

    function sendIt() {
      fill.classList.add('run');
      var xhr = new XMLHttpRequest();
      xhr.open('PUT', '/api/upload?name=' + encodeURIComponent(file.name));
      xhr.setRequestHeader('content-type', 'application/octet-stream');
      if (token) xhr.setRequestHeader('x-pair-token', token);
      xhr.upload.onprogress = function (e) {
        if (!e.lengthComputable) return;
        var p = Math.round(e.loaded / e.total * 100);
        pct.textContent = p + '%';
        fill.style.width = p + '%';
      };
      xhr.onload = function () {
        if (xhr.status === 200) {
          pct.textContent = '已送达';
          pct.style.color = '#45d38a';
          fill.style.width = '100%';
          fill.classList.remove('run');
          toast(file.name + ' 已传到电脑');
        } else if (xhr.status === 401) {
          pct.textContent = '已解绑';
          pct.style.color = '#ff6b6b';
          showPair('电脑端已经解除了绑定，请重新配对');
        } else {
          var msg = '传输失败';
          try { msg = (JSON.parse(xhr.responseText) || {}).error || msg; } catch (e) {}
          pct.textContent = '失败';
          pct.style.color = '#ff6b6b';
          toast(msg);
        }
      };
      xhr.onerror = function () {
        pct.textContent = '失败';
        pct.style.color = '#ff6b6b';
        toast('连接中断');
      };
      xhr.send(file);
    }

    // 秒传：先算采样指纹问电脑要一份，命中就一个字节都不用传
    fileFingerprint(file).then(function (sig) {
      return api('/api/exists?name=' + encodeURIComponent(file.name) + '&size=' + file.size + '&sig=' + sig)
        .then(function (r) { return r.json(); });
    }).then(function (info) {
      if (info && info.exists) {
        pct.textContent = '电脑上已有（秒传）';
        pct.style.color = '#45d38a';
        fill.style.width = '100%';
        fill.classList.remove('run');
        toast(file.name + ' 电脑上已经有了，秒传完成');
        return;
      }
      sendIt();
    }).catch(function () {
      sendIt();
    });
  }

  /* ---- 极简 SHA-256：局域网走的是 http，不是安全上下文，crypto.subtle 用不了 ---- */
  var SHA_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function sha256Hex(bytes) {
    function ror(x, n) { return (x >>> n) | (x << (32 - n)); }
    var len = bytes.length;
    var padded = new Uint8Array((((len + 9) >> 6) + 1) << 6);
    padded.set(bytes);
    padded[len] = 0x80;
    var bits = len * 8;
    var view = new DataView(padded.buffer);
    view.setUint32(padded.length - 4, bits >>> 0);
    view.setUint32(padded.length - 8, Math.floor(bits / 4294967296));

    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Array(64);
    for (var off = 0; off < padded.length; off += 64) {
      for (var i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
      for (i = 16; i < 64; i++) {
        var s0 = ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (i = 0; i < 64; i++) {
        var S1 = ror(e, 6) ^ ror(e, 11) ^ ror(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (hh + S1 + ch + SHA_K[i] + w[i]) >>> 0;
        var S0 = ror(a, 2) ^ ror(a, 13) ^ ror(a, 22);
        var mj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + mj) >>> 0;
        hh = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
      h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
    }
    return h.map(function (x) { return ('00000000' + x.toString(16)).slice(-8); }).join('');
  }

  /** 与电脑端 fingerprint.ts 一致的采样指纹：大小 + 头 256KB + 尾 256KB */
  function fileFingerprint(file) {
    var SAMPLE = 262144;
    var headEnd = Math.min(SAMPLE, file.size);
    var tailStart = Math.max(0, file.size - SAMPLE);
    return Promise.all([
      file.slice(0, headEnd).arrayBuffer(),
      file.slice(tailStart, file.size).arrayBuffer()
    ]).then(function (parts) {
      var head = new Uint8Array(parts[0]);
      var tail = new Uint8Array(parts[1]);
      var buf = new Uint8Array(8 + head.length + tail.length);
      var n = file.size;
      for (var i = 0; i < 8; i++) { buf[i] = n % 256; n = Math.floor(n / 256); }
      buf.set(head, 8);
      buf.set(tail, 8 + head.length);
      return sha256Hex(buf);
    });
  }

  function loadOutbox() {
    api('/api/outbox').then(function (r) { return r.json(); }).then(function (data) {
      var box = document.getElementById('outbox');
      if (data && data.denied) {
        box.innerHTML = '<div class="empty">电脑端关闭了这台手机的下载权限</div>';
        return;
      }
      var files = (data && data.files) || [];
      if (!files.length) {
        box.innerHTML = '<div class="empty">电脑上点「发送到手机」后会出现这里</div>';
        return;
      }
      box.innerHTML = '';
      files.forEach(function (f) {
        var row = document.createElement('div');
        row.className = 'file-row';
        var icon = document.createElement('div');
        icon.className = 'file-icon';
        icon.textContent = '📄';
        var meta = document.createElement('div');
        meta.className = 'file-meta';
        var b = document.createElement('b');
        b.textContent = f.name;
        var s = document.createElement('span');
        s.textContent = fmt(f.size) + (f.origin === 'mobile' ? ' · 来自 ' + (f.from || '另一台手机') : '');
        meta.appendChild(b);
        meta.appendChild(s);
        var a = document.createElement('a');
        a.className = 'dl';
        a.textContent = '下载';
        a.setAttribute('download', f.name);
        a.href = '/api/outbox/' + encodeURIComponent(f.id) + '?pt=' + encodeURIComponent(token);
        row.appendChild(icon);
        row.appendChild(meta);
        row.appendChild(a);
        box.appendChild(row);
      });
    }).catch(function () {});
  }

  document.getElementById('sendText').addEventListener('click', function () {
    var el = document.getElementById('text');
    var text = el.value.trim();
    if (!text) { toast('先输入点内容'); return; }
    api('/api/clipboard', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: text })
    }).then(function (r) { return r.json(); }).then(function (res) {
      if (res && res.ok) { toast('已复制到电脑剪贴板'); el.value = ''; }
      else toast((res && res.error) || '发送失败');
    }).catch(function () {});
  });

  document.getElementById('unbind').addEventListener('click', function () {
    if (!confirm('解除后需要重新扫码或输入配对码才能连接，确定吗？')) return;
    api('/api/unpair', { method: 'POST' }).catch(function () {}).then(function () {
      token = '';
      localStorage.removeItem(TOKEN_KEY);
      showPair('已解除绑定');
    });
  });

  /* ---------------------------- 启动 ---------------------------- */

  var urlToken = new URLSearchParams(location.search).get('t') || '';
  fetch('/api/info').then(function (r) { return r.json(); }).then(function (info) {
    if (info && info.name) {
      document.getElementById('pairTitle').textContent = '连接到 ' + info.name;
      document.getElementById('devName').textContent = info.name;
    }
    if (info && info.allowMobile === false) {
      showPair('电脑端已关闭手机访问');
      document.getElementById('pairBtn').disabled = true;
      return;
    }
    if (token) {
      enterMain();
      return;
    }
    if (urlToken) {
      // 扫二维码进来的：令牌直接换绑定，不用手输
      showPair('正在请求连接，请在电脑上点「允许」…');
      submitPair({ token: urlToken }, document.getElementById('pairState'), document.getElementById('pairBtn'));
      return;
    }
    showPair('');
  }).catch(function () {
    showPair('连不上电脑，确认手机和电脑在同一个 Wi-Fi');
  });

  // 微信内置浏览器：配对屏就先提醒一次，别等绑完了才发现大文件传不上
  if (/MicroMessenger/i.test(ua())) {
    var wxTip = document.getElementById('pairWxTip');
    if (wxTip) wxTip.style.display = 'block';
  }
})();
</script>
</body>
</html>`
}
