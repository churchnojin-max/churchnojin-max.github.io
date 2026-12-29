/* 운영자만 보는 시험 화면. 고칠 때는 이 파일이 아니라 js/church-docs.js 의 새 판을 고쳐 다시 만든다. 확인이 끝나면 지운다. */
/* 운영자 시험 화면의 막기: 읽기만 지나가고 승인·거절·보내기·저장은 보내지 않는다.
 * 화면에서 실수를 막는 장치일 뿐이다. 자료를 지키는 것은 언제나 서버 규칙이다. */
var CHECK = (function () {
  var MSG = '시험 화면이라 보내지 않았습니다';
  var SB = String(window.SUPABASE_URL || '').replace(/\/$/, ''), AK = window.SUPABASE_ANON_KEY || '';
  var MEMBER = /[?&]view=member(&|$)/.test(location.search);   // 성도 화면 모양: 내 자료만 읽는다
  var real = window.fetch.bind(window), log = {}, family = null, sayT;
  var READ = ' am_owner am_full_member am_member_level my_perms my_gyojeok my_family my_vouch_requests can_score list_access admin_special_requests doc_req_list doc_req_mine doc_req_catalog catechism_list catechism_open church_docs_me church_doc_viewers_list church_doc_log_list bible_readers_count qt_check_rank ';
  var QUIET = ' log_visit visit_stats ';   // 저절로 나가는 방문 기록: 막되 알리지 않는다
  // 성도 화면 모양에서는 서버가 운영자에게만 주는 답을 받지 않고, 일반 성도가 받는 답으로 바꾼다
  var PLAIN = { am_owner: false, can_score: false, my_perms: {}, list_access: [], admin_special_requests: [], my_vouch_requests: [], doc_req_list: [], catechism_list: null, church_docs_me: { view: false, owner: false }, church_doc_viewers_list: [], church_doc_log_list: [] };

  function session() {
    try {
      var s = JSON.parse(sessionStorage.getItem('sb-' + new URL(SB).hostname.split('.')[0] + '-auth-token')); s = s.currentSession || s;
      var p = JSON.parse(atob(s.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return { token: s.access_token, id: String(p.sub || ''), user: String((s.user && s.user.id) || '') };
    } catch (e) { return null; }
  }
  function say(t) {
    var e = document.getElementById('ckSay');
    if (!e) { e = document.createElement('div'); e.id = 'ckSay'; e.className = 'ck-say'; e.setAttribute('role', 'alert'); document.body.appendChild(e); }
    e.textContent = t; e.hidden = false; clearTimeout(sayT); sayT = setTimeout(function () { e.hidden = true; }, 3500);
  }
  function answer(o, code) { return Promise.resolve(new Response(JSON.stringify(o), { status: code || 200, headers: { 'Content-Type': 'application/json' } })); }
  function deny(name, quiet) { log[name] = (log[name] || 0) + 1; if (!quiet) say(MSG); return answer({ code: 'P0001', message: MSG }, 403); }
  function ask(path) {
    var s = session(); if (!s) return Promise.reject(new Error('로그인이 필요합니다'));
    return real(SB + '/rest/v1/' + path, { headers: { apikey: AK, Authorization: 'Bearer ' + s.token }, cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('읽지 못했습니다'); return r.json(); });
  }
  function myFamily() { return family || (family = ask('rpc/my_family').catch(function (e) { family = null; throw e; })); }
  function myLink() { return ask('member_links?select=member_status,member_name,member_key,spouse_key,can_finance&limit=1&user_id=eq.' + encodeURIComponent(session().id)).then(function (r) { return (r && r[0]) || {}; }); }
  // my_profile 은 배우자 번호가 다르면 고쳐 적는 함수라 부르지 않는다. 같은 답을 읽기만으로 짠다
  function profile() {
    return myLink().then(function (l) {
      return (l.member_status === '정회원' && l.member_key ? myFamily() : Promise.resolve([])).then(function (f) {
        var me = (f || []).filter(function (x) { return String(x.member_key) === String(l.member_key); })[0];
        return answer({ status: l.member_status || '준회원', memberName: l.member_name || '', memberKey: l.member_key || '', spouse: (me && me.spouse) || '', spouseKey: (me && me.spouse_key) || '', canFinance: !!l.can_finance });
      });
    }).catch(function (e) { return answer({ message: e.message }, 502); });
  }
  // 성도 화면 모양의 표 읽기: 서버는 운영자에게 다른 성도의 줄까지 주므로, 내 것으로 좁힌 요청만 보낸다
  function mine(u, s) {
    var t = u.pathname.split('/').pop(), q = u.searchParams, ids = [s.id, s.user].filter(Boolean);
    var isMe = function (k) { var v = q.getAll(k); return v.length === 1 && ids.some(function (i) { return v[0] === 'eq.' + i; }); };
    if (q.has('or') || q.has('and')) return Promise.resolve(false);
    if (t === 'bible_reading') { q.delete('user_id'); q.set('user_id', 'eq.' + s.id); return Promise.resolve(true); }
    if (t === 'site_messages' || t === 'qt_checks' || t === 'member_links') return Promise.resolve(isMe('user_id'));
    if (t === 'profiles') return Promise.resolve(isMe('id'));
    if (t === 'offerings' || t === 'member_files') return myFamily().then(function (f) {
      var m = /^in\.\((.*)\)$/.exec(q.getAll('member_key').length === 1 ? q.get('member_key') : ''), own = {};
      (f || []).forEach(function (x) { if (x.member_key) own[x.member_key] = 1; });
      return !!m && m[1].split(',').every(function (k) { return own[k.replace(/^"|"$/g, '')]; });
    });
    if (t === 'edu_records') return myLink().then(function (l) {
      if (!l.member_key || /["*%_,\\]/.test(l.member_key)) return false;   // 교적 번호는 「이름|생년월일」 꼴
      q.delete('participants'); q.set('participants', 'like.*"' + l.member_key + '"*'); return true;
    });
    if (t === 'edu_materials') return Promise.resolve(/^eq\./.test(q.get('edu_id') || ''));
    return Promise.resolve(/^(qt_published|bulletins_public|church_settings)$/.test(t));
  }
  function guard(input, init) {
    init = init || {};
    var req = typeof Request !== 'undefined' && input instanceof Request ? input : null, u;
    try { u = new URL(req ? req.url : String(input), location.href); } catch (e) { return deny('알 수 없는 주소'); }
    var m = String(init.method || (req && req.method) || 'GET').toUpperCase(), p = u.pathname, read = m === 'GET' || m === 'HEAD';
    if (!(u.href.indexOf(SB + '/') === 0 && /^\/(auth|rest|storage|functions|realtime|graphql)\//.test(p))) {
      return u.origin === location.origin && read ? real(input, init) : deny('다른 곳으로 보내기');
    }
    var h = new Headers(init.headers || (req && req.headers) || {});
    if (p.indexOf('/auth/v1/') === 0) {
      var a = p.slice(9);
      if ((m === 'GET' && (a === 'user' || a === 'settings')) || (m === 'POST' && (a === 'logout' || (a === 'token' && u.searchParams.get('grant_type') === 'refresh_token')))) return real(input, init);
      return deny('로그인/' + a);
    }
    if (p.indexOf('/storage/v1/object/public/') === 0 && read) return real(input, init);
    if (p.indexOf('/rest/v1/rpc/') === 0) {
      var n = p.slice(13);
      if (n === 'my_profile' && m === 'POST') return profile();
      if (READ.indexOf(' ' + n + ' ') < 0 || !/^\w+$/.test(n) || (m !== 'GET' && m !== 'POST')) return deny('rpc/' + n, QUIET.indexOf(' ' + n + ' ') >= 0);
      if (MEMBER && Object.prototype.hasOwnProperty.call(PLAIN, n)) return answer(PLAIN[n]);
      // GET 으로 바꿔 보낸다. 서버가 GET 을 읽기 전용으로 돌리므로 자료가 바뀔 수 없다. 주소에 이름이 남지 않게 날짜 말고는 싣지 않는다
      var b = {}; try { b = init.body ? JSON.parse(init.body) : {}; } catch (e) { return deny('rpc/' + n); }
      if (req && m === 'POST') return deny('rpc/' + n);
      for (var k in b) { if (b[k] === null) continue; if (!/^\d{4}-\d\d-\d\d$/.test(String(b[k]))) return deny('rpc/' + n); u.searchParams.set(k, b[k]); }
      ['content-type', 'content-profile', 'prefer'].forEach(function (x) { h.delete(x); });
      return real(u.href, { headers: h, cache: 'no-store', signal: init.signal });
    }
    if (/^\/rest\/v1\/\w+$/.test(p) && read) {
      var go = function () { return real(u.href, { method: m, headers: h, cache: 'no-store', signal: init.signal }); }, s = session();
      var au = h.get('authorization');
      if (!MEMBER || !au || au === 'Bearer ' + AK) return go();   // 로그인 없이도 보이는 자료는 그대로
      if (!s) return deny('표 읽기', true);
      return mine(u, s).then(function (ok) { if (ok) return go(); log['내 것이 아님/' + p.slice(9)] = 1; return answer([]); }, function () { return answer({ message: '읽지 못했습니다' }, 502); });
    }
    return deny(p.indexOf('/storage/') === 0 ? '파일 받기와 올리기' : m + ' ' + p.split('/').pop());
  }
  function arm() {
    window.fetch = guard;
    XMLHttpRequest.prototype.open = function () { deny('XMLHttpRequest'); throw new Error(MSG); };
    if (navigator.sendBeacon) navigator.sendBeacon = function () { deny('sendBeacon', true); return false; };
    HTMLFormElement.prototype.submit = function () { deny('양식 보내기'); };
    window.addEventListener('submit', function (e) { if (!e.defaultPrevented) { e.preventDefault(); deny('양식 보내기'); } });
    // 이 화면에서 정해진 표시가 실제 홈페이지 화면에 남지 않게, 로그인 유지 말고는 기기에 적지 않는다
    ['setItem', 'removeItem'].forEach(function (f) { var o = Storage.prototype[f]; Storage.prototype[f] = function (k) { if (/^sb-/.test(k)) return o.apply(this, arguments); }; });
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href]'); if (!a || a.closest('#ckBar')) return;
      var u; try { u = new URL(a.href, location.href); } catch (x) { return; }
      if (!/^https?:$/.test(u.protocol) || (u.origin === location.origin && u.pathname === location.pathname)) return;
      if (u.origin === location.origin && !confirm('여기부터는 실제 홈페이지입니다. 누르시는 대로 처리됩니다. 넘어갈까요?')) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
  }
  function bar() {
    var docs = /church-docs-check/.test(location.pathname), b = document.createElement('div'); b.id = 'ckBar'; b.className = 'ck-bar';
    b.innerHTML = '<b>시험 화면</b><span>보기만 됩니다</span>' + [['dashboard-check.html', '목사님 화면', !docs && !MEMBER], ['dashboard-check.html?view=member', '성도 화면 모양', !docs && MEMBER], ['church-docs-check.html', '교회 서류', docs]]
      .map(function (x) { return '<a href="' + x[0] + '"' + (x[2] ? ' aria-current="page"' : '') + '>' + x[1] + '</a>'; }).join('');
    document.body.appendChild(b); document.body.classList.add('ck');
  }
  function load(list) { return list.reduce(function (p, src) { return p.then(function () { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { no(new Error('화면을 불러오지 못했습니다')); }; document.body.appendChild(s); }); }); }, Promise.resolve()); }
  // 최고 운영자인지 서버에 먼저 묻는다. 아니면 다른 것은 하나도 읽지 않고 지금 대시보드로 보낸다
  function start(list, run) {
    var away = function () { location.replace('dashboard.html'); };
    if (!SB || !AK || !session()) return away();
    ask('rpc/am_owner').then(function (ok) { return ok === true; }, function () { return false; }).then(function (ok) {
      if (!ok) return away();
      arm(); bar(); document.documentElement.classList.remove('ck-wait');
      return load(list).then(run).catch(function (e) { say(e.message); });
    });
  }
  return { start: start, blocked: log };
})();

CHECK.start(['js/bulletins.js?v=20261005member',
  'js/layout.js?v=20261229ord',
  'js/main.js?v=20261126word',
  'js/finance-api.js?v=20261010cap'], function () {
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function lock(t, m) { return '<div class="member-lock"><h3>' + esc(t) + '</h3><p>' + esc(m) + '</p></div>'; }
  function dashRest(path, method, data) {
    var url = window.SUPABASE_URL, ak = window.SUPABASE_ANON_KEY, tok = window.WPF && WPF.token();
    if (!url || !ak || !tok) return Promise.reject(new Error('no session'));
    return fetch(url.replace(/\/$/, '') + '/rest/v1/' + path, {
      method: method || 'GET',
      headers: { apikey: ak, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: data === undefined ? undefined : JSON.stringify(data)
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text().then(function (t) { return t ? JSON.parse(t) : null; });
    });
  }
  /* ================= 교회 서류 (2026-11-26) =================
     고유번호증·통장 사본 같은 교회 서류 사본. 목회 작업실(사무실 PC)에서만 올리고, 여기서는 보기만 한다.
     볼 수 있는 사람 = 최고 운영자 + 최고 운영자가 지정한 분(DB 규칙 church_docs_can_view). 파일은 비공개 저장소라
     [열기]를 누를 때마다 5분짜리 열람 주소를 받고, 누가 언제 열었는지 기록이 남는다. */
  function loadChurchDocs() {
    var box = document.getElementById('churchDocs'); if (!box) return;
    var url = window.SUPABASE_URL.replace(/\/$/, ''), ak = window.SUPABASE_ANON_KEY;
    dashRest('rpc/church_docs_me', 'POST', {}).then(function (me) {
      if (!me || !me.view) { box.innerHTML = lock('볼 수 있는 분이 정해져 있습니다', '교회 서류는 담임목사님과 담임목사님이 지정한 분만 볼 수 있습니다.'); return; }
      return dashRest('church_docs?select=id,doc_key,name,issued,note,file_name,size,current,uploaded_at&order=uploaded_at.desc').then(function (rows) {
        rows = rows || [];
        var cur = rows.filter(function (r) { return r.current; }), old = {};
        rows.filter(function (r) { return !r.current; }).forEach(function (r) { (old[r.doc_key] = old[r.doc_key] || []).push(r); });
        function d(t) { return String(t || '').slice(0, 10); }
        function size(n) { return !n ? '' : n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.round(n / 1024) + 'KB'; }
        function openBtn(r, label) { return '<button type="button" class="btn btn-line cd-open" data-id="' + r.id + '" style="padding:4px 11px;font-size:.82rem;white-space:nowrap">' + (label || '🔍 열기') + '</button>'; }
        var html = '<div class="form-card" style="padding:16px 18px"><h3 style="margin:0 0 6px;font-size:1rem;color:var(--accent,#1A3A2F)">🔒 교회 서류</h3>' +
          '<p style="margin:0 0 12px;font-size:.84rem;color:#5a6b82">' + (me.owner ? '목사님과 목사님이 지정한 분만 보입니다.' : '담임목사님이 지정한 분께만 보입니다.') + ' 다른 곳에 옮기거나 돌리지 마세요. 열 때마다 기록이 남습니다.</p>';
        if (!cur.length) html += '<p style="color:#9aa5b1;font-size:.9rem;margin:0">아직 올라온 서류가 없습니다. 목회 작업실 › 공문서 제작 › 교회 서류 보관함에서 올립니다.</p>';
        else html += '<div style="overflow:auto"><table class="fin-table" style="font-size:.88rem"><thead><tr><th>서류</th><th>발급일</th><th>메모</th><th>올린 날</th><th></th></tr></thead><tbody>' +
          cur.map(function (r) {
            var past = old[r.doc_key] || [];
            return '<tr><td><b>' + esc(r.name) + '</b>' + (r.size ? ' <span style="color:#9aa5b1;font-size:.76rem">' + size(r.size) + '</span>' : '') + '</td><td style="white-space:nowrap">' + esc(d(r.issued)) + '</td><td>' + esc(r.note || '') + '</td><td style="white-space:nowrap">' + esc(d(r.uploaded_at)) + '</td><td style="text-align:right;white-space:nowrap">' + openBtn(r) + '</td></tr>' +
              (past.length ? '<tr><td colspan="5" style="padding-top:0"><details><summary style="cursor:pointer;font-size:.8rem;color:#7a8696">지난 판 ' + past.length + '</summary>' +
                past.map(function (o) { return '<div style="display:flex;gap:10px;align-items:center;padding:4px 0;font-size:.82rem;color:#5a6b82">발급 ' + esc(d(o.issued) || '—') + ' · 올림 ' + esc(d(o.uploaded_at)) + ' ' + openBtn(o, '열기') + '</div>'; }).join('') + '</details></td></tr>' : '');
          }).join('') + '</tbody></table></div>';
        if (me.owner) html += '<div id="cdOwner" style="margin-top:16px;border-top:1px dashed #dde3ec;padding-top:12px"><p class="qt-loading">열람자 목록을 불러오는 중…</p></div>';
        box.innerHTML = html + '</div>';
        Array.prototype.forEach.call(box.querySelectorAll('.cd-open'), function (b) {
          b.onclick = function () {
            var r = rows.filter(function (x) { return String(x.id) === b.dataset.id; })[0]; if (!r) return;
            var w = window.open('', '_blank'), oldTxt = b.textContent; b.textContent = '여는 중…';
            dashRest('rpc/church_doc_opened', 'POST', { p_doc: r.id }).then(function () {
              return dashRest('church_docs?select=file_key&id=eq.' + r.id);
            }).then(function (k) {
              var key = k && k[0] && k[0].file_key; if (!key) throw new Error('파일 정보를 찾지 못했습니다');
              return fetch(url + '/storage/v1/object/sign/church-docs/' + key.split('/').map(encodeURIComponent).join('/'), {
                method: 'POST', headers: { apikey: ak, Authorization: 'Bearer ' + WPF.token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 300 })
              }).then(function (x) { return x.json(); });
            }).then(function (sg) {
              b.textContent = oldTxt;
              if (!sg || !sg.signedURL) throw new Error((sg && sg.message) || '열람 주소를 받지 못했습니다');
              var to = url + '/storage/v1' + sg.signedURL;
              if (w) w.location.href = to; else location.href = to;
            }).catch(function (e) { b.textContent = oldTxt; if (w) w.close(); alert('열지 못했습니다: ' + ((e && e.message) || e)); });
          };
        });
        if (me.owner) loadChurchDocOwner();
      });
    }).catch(function () { box.innerHTML = lock('불러오지 못했습니다', '잠시 뒤 다시 열어 주세요.'); });
  }
  /* 최고 운영자만: 열람자 지정·해제 + 기록 */
  function loadChurchDocOwner() {
    var el = document.getElementById('cdOwner'); if (!el) return;
    Promise.all([dashRest('rpc/church_doc_viewers_list', 'POST', {}), dashRest('rpc/church_doc_log_list', 'POST', {}).catch(function () { return []; })]).then(function (res) {
      var vs = res[0] || [], logs = res[1] || [];
      function when(t) { var x = new Date(t); return isNaN(x) ? '' : (x.getMonth() + 1) + '/' + x.getDate() + ' ' + ('0' + x.getHours()).slice(-2) + ':' + ('0' + x.getMinutes()).slice(-2); }
      el.innerHTML = '<h4 style="margin:0 0 8px;font-size:.92rem;color:var(--accent,#1A3A2F)">👥 볼 수 있는 분 (목사님이 지정)</h4>' +
        (vs.length ? vs.map(function (v) {
          return '<div style="display:flex;gap:10px;align-items:center;padding:5px 0;border-top:1px solid #f0f3f7;font-size:.88rem"><b>' + esc(v.name || v.email) + '</b><span style="color:#7a8696">' + esc(v.role || '') + '</span><span style="color:#9aa5b1;font-size:.78rem">' + esc(v.email || '') + '</span><span style="flex:1"></span>' +
            '<button type="button" class="btn btn-line cd-off" data-uid="' + esc(v.uid) + '" data-name="' + esc(v.name || v.email) + '" style="padding:3px 10px;font-size:.8rem;color:#c0392b">빼기</button></div>';
        }).join('') : '<p style="margin:0 0 6px;color:#9aa5b1;font-size:.86rem">아직 지정한 분이 없습니다. 지금은 목사님만 보십니다.</p>') +
        '<div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap"><input type="text" id="cdQ" placeholder="이름으로 찾기 (두 글자 이상)" style="flex:1;min-width:160px;font:inherit;font-size:.9rem;border:1px solid #dde3ec;border-radius:8px;padding:7px 10px"><button type="button" class="btn btn-line" id="cdFind" style="font-size:.86rem">찾기</button></div>' +
        '<div id="cdFound" style="margin-top:6px"></div>' +
        '<details style="margin-top:12px"><summary style="cursor:pointer;font-size:.86rem;color:#5a6b82">📜 열람 · 지정 기록 (최근 ' + logs.length + '건)</summary>' +
        (logs.length ? '<div style="max-height:260px;overflow:auto;margin-top:6px">' + logs.map(function (l) { return '<div style="font-size:.8rem;color:#5a6b82;padding:3px 0;border-top:1px solid #f4f6f9">' + esc(when(l.at)) + ' · <b>' + esc(l.who) + '</b> · ' + esc(l.action) + (l.what ? ' — ' + esc(l.what) : '') + '</div>'; }).join('') + '</div>' : '<p style="font-size:.82rem;color:#9aa5b1">기록이 없습니다.</p>') + '</details>';
      Array.prototype.forEach.call(el.querySelectorAll('.cd-off'), function (b) {
        b.onclick = function () {
          if (!confirm(b.dataset.name + '님이 교회 서류를 더 이상 못 보게 할까요?')) return;
          dashRest('rpc/church_doc_viewer_set', 'POST', { p_uid: b.dataset.uid, p_on: false }).then(loadChurchDocOwner, function (e) { alert('빼지 못했습니다: ' + e.message); });
        };
      });
      function find() {
        var q = (document.getElementById('cdQ').value || '').trim(), out = document.getElementById('cdFound');
        if (q.length < 2) { out.innerHTML = '<p style="font-size:.82rem;color:#9aa5b1;margin:4px 0">이름을 두 글자 이상 적어 주세요.</p>'; return; }
        dashRest('rpc/church_doc_people', 'POST', { q: q }).then(function (ps) {
          ps = (ps || []).filter(function (p) { return !vs.some(function (v) { return v.uid === p.uid; }); });
          out.innerHTML = ps.length ? ps.map(function (p) {
            return '<div style="display:flex;gap:10px;align-items:center;padding:4px 0;font-size:.86rem"><b>' + esc(p.name || p.email) + '</b><span style="color:#7a8696">' + esc(p.role || '') + '</span><span style="color:#9aa5b1;font-size:.78rem">' + esc(p.email || '') + '</span><span style="flex:1"></span>' +
              '<button type="button" class="btn btn-solid cd-on" data-uid="' + esc(p.uid) + '" data-name="' + esc(p.name || p.email) + '" style="padding:3px 10px;font-size:.8rem">볼 수 있게 지정</button></div>';
          }).join('') : '<p style="font-size:.82rem;color:#9aa5b1;margin:4px 0">찾는 분이 없습니다(홈페이지에 가입한 분만 지정할 수 있습니다).</p>';
          Array.prototype.forEach.call(out.querySelectorAll('.cd-on'), function (b) {
            b.onclick = function () {
              if (!confirm(b.dataset.name + '님이 고유번호증·통장 사본 같은 교회 서류를 볼 수 있게 할까요?')) return;
              dashRest('rpc/church_doc_viewer_set', 'POST', { p_uid: b.dataset.uid, p_on: true }).then(loadChurchDocOwner, function (e) { alert('지정하지 못했습니다: ' + e.message); });
            };
          });
        }, function (e) { out.innerHTML = '<p style="font-size:.82rem;color:#c0392b">찾지 못했습니다: ' + esc(e.message) + '</p>'; });
      }
      document.getElementById('cdFind').onclick = find;
      document.getElementById('cdQ').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); find(); } };
    }).catch(function (e) { el.innerHTML = '<p style="font-size:.84rem;color:#c0392b">열람자 목록을 불러오지 못했습니다: ' + esc(e.message) + '</p>'; });
  }

  var tries = 0;
  (function start() {
    if (window.WPF && WPF.token()) { loadChurchDocs(); return; }
    if (tries++ < 20) { setTimeout(start, 400); return; }
    document.getElementById('churchDocs').innerHTML = lock('로그인이 필요합니다', '로그인한 뒤에 볼 수 있습니다.');
  })();
});
