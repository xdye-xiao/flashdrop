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
<meta name="theme-color" content="#2f6bff" />
<link rel="manifest" href="/manifest.webmanifest" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-title" content="闪传" />
<meta name="apple-mobile-web-app-status-bar-style" content="default" />
<title>闪传 · 手机互传</title>
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    background: #f2f4f8; color: #1a2233; padding-bottom: 40px;
    -webkit-text-size-adjust: 100%;
  }
  .hero {
    background: linear-gradient(135deg, #2f6bff 0%, #6a4bff 100%);
    color: #fff; padding: 26px 20px 46px; border-radius: 0 0 26px 26px;
    position: relative; overflow: hidden;
  }
  .hero::after {
    content: ""; position: absolute; right: -50px; top: -60px; width: 180px; height: 180px;
    background: rgba(255,255,255,.13); border-radius: 50%;
  }
  .hero h1 { margin: 0; font-size: 19px; font-weight: 650; letter-spacing: .3px; }
  .hero p { margin: 6px 0 0; font-size: 12.5px; opacity: .82; }
  .badge {
    display: inline-flex; align-items: center; gap: 5px; margin-top: 10px;
    background: rgba(255,255,255,.19); border-radius: 20px; padding: 4px 11px;
    font-size: 11.5px; letter-spacing: .2px;
  }
  .badge i { width: 6px; height: 6px; border-radius: 50%; background: #7ef0b0; display: inline-block; }
  .wrap { padding: 0 14px; margin-top: -30px; position: relative; z-index: 1; }
  .card {
    background: #fff; border-radius: 16px; padding: 16px; margin-bottom: 12px;
    box-shadow: 0 6px 20px rgba(31, 51, 97, .07);
  }
  .card h2 { margin: 0 0 12px; font-size: 13.5px; font-weight: 650; color: #47506a; display: flex; align-items: center; gap: 7px; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: #2f6bff; display: inline-block; }
  .big-btn {
    display: flex; align-items: center; justify-content: center; gap: 9px;
    width: 100%; padding: 15px; border: none; border-radius: 13px; cursor: pointer;
    background: linear-gradient(135deg, #2f6bff, #5a52ff); color: #fff;
    font-size: 15px; font-weight: 600; font-family: inherit;
    box-shadow: 0 8px 18px rgba(47, 107, 255, .28);
  }
  .big-btn:active { transform: scale(.985); }
  .big-btn:disabled { opacity: .5; }
  .hint { margin: 10px 0 0; font-size: 11.5px; color: #8b93a8; text-align: center; line-height: 1.6; }
  .tip {
    display: flex; gap: 10px; align-items: flex-start; background: #fff;
    border: 1px solid #dfe6f5; border-radius: 12px; padding: 10px 12px;
    margin: 0 0 12px; font-size: 11.5px; color: #5a6478; line-height: 1.6;
  }
  .tip button {
    border: 0; background: transparent; color: #9aa4b8; font-size: 17px;
    line-height: 1; padding: 0 2px; cursor: pointer; flex: none;
  }
  .task { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px solid #f0f2f7; }
  .task:last-child { border-bottom: none; }
  .task .name { flex: 1; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .task .pct { font-size: 11.5px; color: #2f6bff; font-variant-numeric: tabular-nums; }
  .bar { height: 4px; background: #eef1f7; border-radius: 3px; overflow: hidden; margin-top: 5px; }
  .bar > i { display: block; height: 100%; width: 0; background: linear-gradient(90deg, #2f6bff, #6a4bff); transition: width .18s; }
  .file-row { display: flex; align-items: center; gap: 10px; padding: 11px 0; border-bottom: 1px solid #f0f2f7; }
  .file-row:last-child { border-bottom: none; }
  .file-icon { width: 34px; height: 34px; border-radius: 9px; background: #eef3ff; color: #2f6bff; display: flex; align-items: center; justify-content: center; font-size: 15px; flex-shrink: 0; }
  .file-meta { flex: 1; min-width: 0; }
  .file-meta b { display: block; font-size: 13px; font-weight: 550; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .file-meta span { font-size: 11px; color: #8b93a8; }
  a.dl { font-size: 12.5px; color: #2f6bff; text-decoration: none; padding: 6px 11px; border-radius: 9px; background: #eef3ff; flex-shrink: 0; }
  textarea {
    width: 100%; min-height: 76px; resize: vertical; border: 1px solid #e3e8f2; border-radius: 12px;
    padding: 11px; font-size: 13.5px; font-family: inherit; color: #1a2233; background: #fafbfd;
  }
  textarea:focus { outline: none; border-color: #b9cdff; background: #fff; }
  .send-btn { margin-top: 9px; width: 100%; padding: 12px; border-radius: 11px; border: none; background: #eef3ff; color: #2f6bff; font-size: 14px; font-weight: 600; font-family: inherit; }
  .empty { text-align: center; color: #a2a9bb; font-size: 12.5px; padding: 20px 0; }
  .toast {
    position: fixed; left: 50%; bottom: 34px; transform: translate(-50%, 20px);
    background: rgba(26, 34, 51, .92); color: #fff; padding: 10px 18px; border-radius: 22px;
    font-size: 13px; opacity: 0; pointer-events: none; transition: all .24s; z-index: 99;
    max-width: 82vw; text-align: center; line-height: 1.5;
  }
  .toast.show { opacity: 1; transform: translate(-50%, 0); }

  /* ---------- 配对屏 ---------- */
  #screenPair { display: none; }
  #screenPair.on { display: block; }
  .pair-card { text-align: center; padding: 22px 18px; }
  .pair-card h2 { justify-content: center; font-size: 15px; margin-bottom: 6px; }
  .pair-card .sub { font-size: 12.5px; color: #8b93a8; margin: 0 0 18px; line-height: 1.6; }
  .code-input {
    width: 100%; text-align: center; font-size: 30px; letter-spacing: 12px; font-weight: 650;
    border: 1.5px solid #e3e8f2; border-radius: 14px; padding: 14px 0 14px 12px;
    font-family: ui-monospace, Menlo, monospace; color: #1a2233; background: #fafbfd;
  }
  .code-input:focus { outline: none; border-color: #2f6bff; background: #fff; }
  .pair-btn {
    margin-top: 14px; width: 100%; padding: 14px; border-radius: 13px; border: none;
    background: linear-gradient(135deg, #2f6bff, #5a52ff); color: #fff; font-size: 15px;
    font-weight: 600; font-family: inherit; box-shadow: 0 8px 18px rgba(47, 107, 255, .26);
  }
  .pair-btn:disabled { opacity: .55; box-shadow: none; }
  .pair-state { margin-top: 14px; font-size: 12.5px; color: #8b93a8; line-height: 1.6; min-height: 20px; }
  .spinner {
    width: 26px; height: 26px; margin: 0 auto 12px; border-radius: 50%;
    border: 2.5px solid #e3e8f2; border-top-color: #2f6bff; animation: spin .8s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  .divider { display: flex; align-items: center; gap: 10px; margin: 18px 0 4px; color: #b3bacb; font-size: 11.5px; }
  .divider::before, .divider::after { content: ""; flex: 1; height: 1px; background: #eef1f7; }
  .unbind { display: block; margin: 18px auto 0; background: none; border: none; color: #a2a9bb; font-size: 12px; font-family: inherit; text-decoration: underline; }
  #screenMain { display: none; }
  #screenMain.on { display: block; }
  .warn { background: #fff7e8; color: #9a6b00; border-radius: 12px; padding: 11px 13px; font-size: 12px; line-height: 1.6; margin-bottom: 12px; }
  .wx-url {
    display: block; margin-top: 8px; padding: 7px 9px; border-radius: 8px;
    background: #fff; border: 1px solid #f0d9a8; color: #6b4a00;
    font-size: 12px; word-break: break-all; user-select: all; -webkit-user-select: all;
    font-family: ui-monospace, Menlo, Consolas, monospace;
  }
</style>
</head>
<body>

<!-- ======================= 配对屏 ======================= -->
<div id="screenPair">
  <div class="hero">
    <h1 id="pairTitle">连接到电脑</h1>
    <p>首次连接需要电脑端确认一次，之后就自动记住了</p>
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
    <h1 id="devName">闪传</h1>
    <p>手机 ↔ 电脑 · 同一网络内直传，不经过服务器</p>
    <span class="badge"><i></i><span id="boundAs">已绑定</span></span>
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
      <h2><span class="dot"></span>电脑发来的文件</h2>
      <div id="outbox"><div class="empty">电脑上点「发送到手机」后会出现这里</div></div>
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
        pct.style.color = '#12a150';
        fill.style.width = '100%';
        toast(file.name + ' 已传到电脑');
      } else if (xhr.status === 401) {
        pct.textContent = '已解绑';
        pct.style.color = '#e5484d';
        showPair('电脑端已经解除了绑定，请重新配对');
      } else {
        var msg = '传输失败';
        try { msg = (JSON.parse(xhr.responseText) || {}).error || msg; } catch (e) {}
        pct.textContent = '失败';
        pct.style.color = '#e5484d';
        toast(msg);
      }
    };
    xhr.onerror = function () {
      pct.textContent = '失败';
      pct.style.color = '#e5484d';
      toast('连接中断');
    };
    xhr.send(file);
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
        s.textContent = fmt(f.size);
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
