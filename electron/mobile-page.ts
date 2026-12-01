/**
 * 手机端页面：由主进程的 HTTP 服务直接吐出一段自包含的 HTML。
 * 手机浏览器扫码打开即可用，不需要装任何 App —— 这是本项目的核心卖点。
 */
export function mobilePage(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="theme-color" content="#2f6bff" />
<title>闪传 · 手机互传</title>
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    background: #f2f4f8; color: #1a2233; padding-bottom: 40px;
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
  .hint { margin: 10px 0 0; font-size: 11.5px; color: #8b93a8; text-align: center; line-height: 1.6; }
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
  }
  .toast.show { opacity: 1; transform: translate(-50%, 0); }
  .offline { display: none; }
</style>
</head>
<body>
  <div class="hero">
    <h1 id="devName">闪传</h1>
    <p>手机 ↔ 电脑 · 同一网络内直传，不经过服务器</p>
  </div>

  <div class="wrap">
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
  </div>

  <div class="toast" id="toast"></div>

<script>
(function () {
  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1900);
  }
  function fmt(n) {
    if (!n && n !== 0) return '';
    var u = ['B', 'KB', 'MB', 'GB'];
    var i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (i === 0 ? n : n.toFixed(1)) + ' ' + u[i];
  }

  fetch('/api/info').then(function (r) { return r.json(); }).then(function (info) {
    if (info && info.name) document.getElementById('devName').textContent = info.name;
    if (info && info.allowMobile === false) {
      document.getElementById('pick').disabled = true;
      document.getElementById('pick').textContent = '电脑端已关闭手机访问';
    }
  }).catch(function () {});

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
      } else {
        pct.textContent = '失败';
        pct.style.color = '#e5484d';
        toast('传输失败，请检查网络');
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
    fetch('/api/outbox').then(function (r) { return r.json(); }).then(function (data) {
      var box = document.getElementById('outbox');
      var files = (data && data.files) || [];
      if (!files.length) {
        box.innerHTML = '<div class="empty">电脑上点「发送到手机」后会出现这里</div>';
        return;
      }
      box.innerHTML = '';
      files.forEach(function (f) {
        var row = document.createElement('div');
        row.className = 'file-row';
        row.innerHTML =
          '<div class="file-icon">📄</div>' +
          '<div class="file-meta"><b></b><span></span></div>' +
          '<a class="dl" href="/api/outbox/' + encodeURIComponent(f.id) + '" download>下载</a>';
        row.querySelector('b').textContent = f.name;
        row.querySelector('span').textContent = fmt(f.size);
        box.appendChild(row);
      });
    }).catch(function () {});
  }
  loadOutbox();
  setInterval(loadOutbox, 4000);

  document.getElementById('sendText').addEventListener('click', function () {
    var el = document.getElementById('text');
    var text = el.value.trim();
    if (!text) { toast('先输入点内容'); return; }
    fetch('/api/clipboard', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: text })
    }).then(function (r) { return r.json(); }).then(function (res) {
      if (res && res.ok) { toast('已复制到电脑剪贴板'); el.value = ''; }
      else toast('发送失败');
    }).catch(function () { toast('连接失败'); });
  });
})();
</script>
</body>
</html>`
}
