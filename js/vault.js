// 목회자 보안함 — 담임목사(최고 운영자)만 (2026-12-23). 목회행정 › 보안함 탭에서 연다.
// 파일은 비공개 보관함(owner-vault)에 있고 서버가 최고 운영자만 통과시킨다. 열 때마다 1분짜리 주소를 새로 받는다.
(function () {
  'use strict';
  var IDLE = 5 * 60000, timer = null, open = false;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function size(n) { return !n ? '' : n < 1048576 ? Math.max(1, Math.round(n / 1024)) + 'KB' : (n / 1048576).toFixed(1) + 'MB'; }
  function when(t) { var d = new Date(t), p = function (x) { return ('0' + x).slice(-2); }; return d.getFullYear() + '.' + p(d.getMonth() + 1) + '.' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  function ext(n) { return (String(n).match(/\.([a-z0-9]+)$/i) || ['', ''])[1].toLowerCase(); }
  function device() { return /Mobi|Android|iPhone/i.test(navigator.userAgent) ? '휴대폰' : 'PC'; }
  window.OwnerVault = function (panel, api, sess) {
    var SB = window.SUPABASE_URL, AK = window.SUPABASE_ANON_KEY, FILES = [];
    function store(method, path, body, headers) {
      return api('POST', 'rpc/am_owner', {}).then(function (ok) {      // 만료된 로그인도 여기서 새로 고쳐진다
        if (!ok) throw new Error('담임목사님 계정으로만 열 수 있습니다.');
        return fetch(SB + '/storage/v1/' + path, { method: method, headers: Object.assign({ apikey: AK, Authorization: 'Bearer ' + sess().token }, headers || {}), body: body });
      }).then(function (r) { if (!r.ok) throw new Error('보관함이 대답하지 않습니다(' + r.status + ').'); return r.json(); });
    }
    function log(act, title) { return api('POST', 'owner_file_log', { act: act, title: title, device: device() }).catch(function () { }); }
    function lock(msg) {
      open = false; clearTimeout(timer); FILES = [];
      if (!panel.isConnected) return;
      panel.innerHTML = '<div class="fin-card vt"><h2>보안함</h2><p>담임목사님만 볼 수 있는 문서입니다. 관리자와 재정부에게도 보이지 않습니다.</p>' + (msg ? '<p class="vt-m">' + esc(msg) + '</p>' : '') + '<button class="btn btn-solid vt-b" id="vtO">보안함 열기</button></div>' + CSS;
      panel.querySelector('#vtO').onclick = load;
    }
    function touch() { if (!open) return; clearTimeout(timer); timer = setTimeout(function () { lock('5분 동안 쓰지 않아 닫았습니다.'); }, IDLE); }
    function fail(e) { var m = panel.querySelector('.vt-m'); if (m) m.textContent = String(e.message || e).slice(0, 160); else lock(String(e.message || e).slice(0, 160)); }
    function load() {
      Promise.all([api('GET', 'owner_files?select=*&order=folder,title,file_name'), api('GET', 'owner_file_log?select=*&order=id.desc&limit=15')]).then(function (r) {
        if (!open) { open = true; log('보안함 엶'); }
        FILES = r[0] || []; draw(r[1] || []); touch();
      }).catch(fail);
    }
    function draw(logs) {
      var by = {}; FILES.forEach(function (f) { var k = f.folder + '\u0001' + f.title; (by[k] = by[k] || []).push(f); });
      var last = '', h = Object.keys(by).map(function (k) {
        var fs = by[k], f0 = fs[0], top = f0.folder !== last ? '<h3>' + esc(f0.folder) + '</h3>' : ''; last = f0.folder;
        return top + '<div class="vt-i"><div><b>' + esc(f0.title) + '</b>' + (f0.note ? '<small>' + esc(f0.note) + '</small>' : '') + '</div><div class="vt-a">' + fs.map(function (f) {
          var e = ext(f.file_name), v = /^(pdf|png|jpe?g|webp)$/.test(e);
          return '<button class="btn ' + (v ? 'btn-solid' : 'btn-line') + ' vt-b" data-o="' + f.id + '">' + (v ? '보기' : (/^hwpx?$/.test(e) ? '한글 파일 받기' : esc(e) + ' 받기')) + ' <small>' + size(f.size) + '</small></button>';
        }).join('') + '<button class="btn btn-line vt-b vt-x" data-x="' + esc(k) + '">지우기</button></div></div>';
      }).join('');
      panel.innerHTML = '<div class="fin-card vt"><div class="vt-h"><h2>보안함</h2><button class="btn btn-line vt-b" id="vtL">닫기</button></div><p class="vt-m" aria-live="polite">5분 동안 쓰지 않으면 저절로 닫힙니다.</p>' + (h || '<p>아직 넣은 문서가 없습니다.</p>') + '</div>' +
        '<div class="fin-card vt"><h3>문서 넣기</h3><div class="vt-f"><label>묶음<input id="vtF" value="통장" list="vtFs"></label><label>제목<input id="vtT" placeholder="비워 두면 파일 이름"></label><label>파일(30MB까지, 여러 개 가능)<input type="file" id="vtU" multiple></label></div><datalist id="vtFs">' + Object.keys(FILES.reduce(function (a, f) { a[f.folder] = 1; return a; }, {})).map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist><button class="btn btn-solid vt-b" id="vtP">넣기</button></div>' +
        '<div class="fin-card vt"><h3>연 기록</h3><ul>' + logs.map(function (l) { return '<li>' + when(l.at) + ' · ' + esc(l.act) + (l.title ? ' · ' + esc(l.title) : '') + ' · ' + esc(l.device) + '</li>'; }).join('') + '</ul></div>' + CSS;
      var q = function (s) { return panel.querySelector(s); }, say = function (t) { q('.vt-m').textContent = t; q('.vt-m').scrollIntoView({ block: 'nearest' }); };
      q('#vtL').onclick = function () { lock(); };
      panel.querySelectorAll('[data-o]').forEach(function (b) { b.onclick = function () {
        var f = FILES.filter(function (x) { return String(x.id) === b.dataset.o; })[0], view = b.classList.contains('btn-solid'), w = view ? window.open('', '_blank') : null; touch();
        store('POST', 'object/sign/owner-vault/' + f.path, JSON.stringify({ expiresIn: 60 }), { 'Content-Type': 'application/json' }).then(function (d) {
          var u = SB + '/storage/v1' + d.signedURL; log(view ? '봄' : '받음', f.title);
          if (view) { if (w) { w.opener = null; w.location.replace(u); } else location.href = u; } else { var a = document.createElement('a'); a.href = u + '&download=' + encodeURIComponent(f.file_name); document.body.appendChild(a); a.click(); a.remove(); }
        }).catch(function (e) { if (w) w.close(); say(e.message); });
      }; });
      panel.querySelectorAll('[data-x]').forEach(function (b) { b.onclick = function () {
        var fs = by[b.dataset.x]; touch(); if (!confirm('「' + fs[0].title + '」 문서(파일 ' + fs.length + '개)를 보안함에서 지웁니다. 되돌릴 수 없습니다.')) return;
        store('DELETE', 'object/owner-vault', JSON.stringify({ prefixes: fs.map(function (f) { return f.path; }) }), { 'Content-Type': 'application/json' }).then(function () { return api('DELETE', 'owner_files?id=in.(' + fs.map(function (f) { return f.id; }).join(',') + ')'); }).then(function () { return log('지움', fs[0].title); }).then(load).catch(function (e) { say(e.message); });
      }; });
      q('#vtP').onclick = function () {
        var fl = [].slice.call(q('#vtU').files), folder = q('#vtF').value.trim() || '기타', title = q('#vtT').value.trim(); if (!fl.length) return say('넣을 파일을 먼저 골라 주세요.');
        var big = fl.filter(function (f) { return f.size > 30 * 1048576; })[0]; if (big) return say('「' + big.name + '」 파일이 30MB를 넘습니다.');
        q('#vtP').disabled = true; var n = 0;
        fl.reduce(function (p, f) { return p.then(function () {
          say('넣는 중… ' + (++n) + '/' + fl.length); touch(); var path = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)) + '.' + (ext(f.name) || 'bin');
          return store('POST', 'object/owner-vault/' + path, f, { 'Content-Type': f.type || 'application/octet-stream' }).then(function () { return api('POST', 'owner_files', { folder: folder, title: title || f.name.replace(/\.[^.]+$/, ''), path: path, file_name: f.name, size: f.size }); });
        }); }, Promise.resolve()).then(function () { return log('넣음', title || fl[0].name); }).then(load).catch(function (e) { q('#vtP').disabled = false; say(e.message); });
      };
      panel.onpointerdown = panel.onkeydown = touch;
    }
    lock();
  };
  var CSS = '<style>.vt h2{margin:0 0 8px;color:#1A3A2F;font-size:1.25rem}.vt h3{margin:16px 0 8px;color:#1A3A2F;font-size:1.05rem}.vt p{margin:0 0 12px;line-height:1.6;color:#4d5a52}.vt-h{display:flex;justify-content:space-between;align-items:center;gap:10px}.vt-b{min-height:44px;padding:8px 16px;font-size:.98rem}.vt-i{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 0;border-top:1px solid #e3e3d8}.vt-i>div:first-child{flex:1 1 240px;min-width:0}.vt-i b{display:block;overflow-wrap:anywhere}.vt-i div>small{display:block;color:#5d675f;margin-top:3px;line-height:1.5}.vt-a{display:flex;gap:8px;flex-wrap:wrap}.vt-x{color:#a33a2c;border-color:#d9b4ae}.vt-f{display:grid;grid-template-columns:1fr 1.4fr 1.6fr;gap:12px;margin-bottom:12px}.vt-f label{display:block;font-size:.92rem;color:#4d5a52;min-width:0}.vt-f input{display:block;width:100%;box-sizing:border-box;margin-top:5px;min-height:44px;padding:8px 10px;border:1px solid #c9cdbf;border-radius:8px;font:inherit;font-size:16px;background:#fff}.vt ul{margin:0;padding:0;list-style:none;font-size:.92rem;color:#4d5a52;line-height:1.9}@media(max-width:700px){.vt-f{grid-template-columns:1fr}.vt-a{width:100%}.vt-a .vt-b:not(.vt-x){flex:1 1 40%}}</style>';
})();
