/* 운영자만 보는 시험 화면. 고칠 때는 이 파일이 아니라 js/dashboard.js 의 새 판을 고쳐 다시 만든다. 확인이 끝나면 지운다. */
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
  'js/finance-api.js?v=20261010cap',
  'js/bible-plan-data.js?v=20260730',
  'js/bible-plan-notes.js?v=20261002kjv',
  'js/upload.js?v=20261005conti'], function () {
  var root = document.getElementById('dashRoot');
  if (!root) return;

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var won = function (n) { return (Number(n) || 0).toLocaleString('ko-KR'); };
  function pad2(n) { return ('0' + n).slice(-2); }
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

  // 성경 본문(줄마다 "번호 내용")을 절 목록으로 정돈
  function bibleVersesHTML(text) {
    var lines = String(text || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    return lines.map(function (ln) {
      var m = ln.match(/^(\d+)\s*(.*)$/);
      if (m) return '<div class="qtc-verse"><span class="qtc-vn">' + m[1] + '</span><span>' + esc(m[2]) + '</span></div>';
      return '<div class="qtc-verse"><span>' + esc(ln) + '</span></div>';
    }).join('');
  }
  // ── 갓피아(GODpia) 성경 듣기 딥링크 (main.js의 QT 위젯 내부 스코프라 접근 불가 → 자체 보유) ──
  var GODPIA_BASE = 'https://www.godpia.com/read/reading.asp';
  var GODPIA_VOL = {
    '창세기':'gen','출애굽기':'exo','레위기':'lev','민수기':'num','신명기':'deu',
    '여호수아':'jos','사사기':'jdg','룻기':'rut','사무엘상':'1sa','사무엘하':'2sa',
    '열왕기상':'1ki','열왕기하':'2ki','역대상':'1ch','역대하':'2ch','에스라':'ezr',
    '느헤미야':'neh','에스더':'est','욥기':'job','시편':'psa','잠언':'pro',
    '전도서':'ecc','아가':'sng','이사야':'isa','예레미야':'jer','예레미야애가':'lam',
    '에스겔':'ezk','다니엘':'dan','호세아':'hos','요엘':'jol','아모스':'amo',
    '오바댜':'oba','요나':'jnh','미가':'mic','나훔':'nam','하박국':'hab',
    '스바냐':'zep','학개':'hag','스가랴':'zec','말라기':'mal','마태복음':'mat',
    '마가복음':'mrk','누가복음':'luk','요한복음':'jhn','사도행전':'act','로마서':'rom',
    '고린도전서':'1co','고린도후서':'2co','갈라디아서':'gal','에베소서':'eph','빌립보서':'php',
    '골로새서':'col','데살로니가전서':'1th','데살로니가후서':'2th','디모데전서':'1ti','디모데후서':'2ti',
    '디도서':'tit','빌레몬서':'phm','히브리서':'heb','야고보서':'jas','베드로전서':'1pe',
    '베드로후서':'2pe','요한일서':'1jn','요한이서':'2jn','요한삼서':'3jn','유다서':'jud','요한계시록':'rev',
    '창':'gen','출':'exo','레':'lev','민':'num','신':'deu','수':'jos','삿':'jdg','룻':'rut',
    '삼상':'1sa','삼하':'2sa','왕상':'1ki','왕하':'2ki','대상':'1ch','대하':'2ch','스':'ezr',
    '느':'neh','에':'est','욥':'job','시':'psa','잠':'pro','전':'ecc','아':'sng','사':'isa',
    '렘':'jer','애':'lam','겔':'ezk','단':'dan','호':'hos','욜':'jol','암':'amo','옵':'oba',
    '욘':'jnh','미':'mic','나':'nam','합':'hab','습':'zep','학':'hag','슥':'zec','말':'mal',
    '마':'mat','막':'mrk','눅':'luk','요':'jhn','행':'act','롬':'rom','고전':'1co','고후':'2co',
    '갈':'gal','엡':'eph','빌':'php','골':'col','살전':'1th','살후':'2th','딤전':'1ti','딤후':'2ti',
    '딛':'tit','몬':'phm','히':'heb','약':'jas','벧전':'1pe','벧후':'2pe','요일':'1jn','요이':'2jn',
    '요삼':'3jn','유':'jud','계':'rev'
  };
  function godpiaUrl(ref) {
    if (!ref) return GODPIA_BASE;
    var m = String(ref).replace(/\s+/g, ' ').trim().match(/([가-힣]+)\s*(\d+)\s*[:：]/);
    if (!m) return GODPIA_BASE;
    var code = GODPIA_VOL[m[1]];
    return code ? (GODPIA_BASE + '?vol=' + code + '&chap=' + m[2]) : GODPIA_BASE;
  }

  // 묵상/기도(HTML 또는 줄바꿈 텍스트)를 문단 블록으로 변환
  function toParaHTML(text) {
    var s = String(text || '');
    if (!s.trim()) return '';
    if (/<[a-z][\s\S]*>/i.test(s)) return s; // 이미 HTML(리치텍스트)이면 그대로
    return s.split(/\n{2,}/).map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join('');
  }

  function sbUser() {
    try {
      var ref = new URL(window.SUPABASE_URL).hostname.split('.')[0];
      var raw = sessionStorage.getItem('sb-' + ref + '-auth-token');
      if (!raw) return null;
      var s = JSON.parse(raw); s = s.currentSession || s;
      return (s && s.user) || null;
    } catch (e) { return null; }
  }

  // ── 로그인 대기 → 정회원 확인 ──
  var tries = 0;
  function waitLogin() {
    if (!(window.SUPABASE_URL && window.SUPABASE_ANON_KEY)) { showLocked('준비 중', '대시보드를 사용하려면 Supabase 연결이 필요합니다.'); return; }
    if (window.WPF && WPF.token()) { boot(); return; }
    if (tries++ < 20) { setTimeout(waitLogin, 400); return; }
    showLocked('로그인이 필요합니다', '대시보드는 정회원 로그인 후 이용할 수 있습니다.', true);
  }
  function showLocked(title, msg, offerProfileLink) {
    root.innerHTML = '<div class="member-lock"><div class="lock-icon">🔒</div><h3>' + esc(title) + '</h3><p>' + esc(msg) + '</p></div>';
    var lock = root.querySelector('.member-lock');
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'btn btn-line'; b.style.marginTop = '12px';
    if (offerProfileLink) {
      b.textContent = '로그인';
      b.onclick = function () { var m = document.getElementById('authModal'); if (m) { m.hidden = false; document.body.style.overflow = 'hidden'; } };
    } else {
      b.textContent = '내 정보로 이동 →';
      b.onclick = function () { location.href = 'admin.html'; };
    }
    lock.appendChild(b);
  }

  function boot() {
    root.innerHTML = '<p class="qt-loading">확인 중입니다…</p>';
    WPF.call('me').then(function (me) {
      if (me.status !== '정회원') { showLocked('정회원 전용 페이지입니다', '교적 인증 후 정회원이 되면 대시보드를 이용할 수 있습니다.'); return; }
      renderDashboard(me);
    }).catch(function (e) { showLocked('오류가 발생했습니다', e.message); });
  }

  /* ================= 화면 틀 (2026-12-29 목사님 승인 시안) =================
     목사님: 확인할 일(모든 신청 한곳) + 나의 교회생활 + 바로가기. 신앙생활·큐티는 없음.
     성도: 오늘의 신앙생활 + 나의 교회생활. 헌금 총액은 펼쳤을 때만 보인다(접힌 줄에는 적지 않는다).
     교회 서류 보관함은 교회행정 메뉴의 church-docs.html 로 옮겼다. */
  var OWNER = false, ME = null;
  function honor(n) { n = String(n == null ? '' : n).trim() || '이름 없음'; return /님$/.test(n) ? n : n + '님'; }
  function row(id, title, sub, inner) {
    return '<details class="dn-row" id="row_' + id + '"><summary><span><b>' + title + '</b><small>' + sub + '</small></span><span class="dn-v" id="v_' + id + '"></span></summary><div class="dn-body">' + inner + '</div></details>';
  }
  function setV(id, text, hot) { var e = document.getElementById('v_' + id); if (e) { e.textContent = text || ''; e.className = 'dn-v' + (hot ? ' hot' : ''); } }
  var sayT;
  function say(t) {
    var e = document.getElementById('dnToast');
    if (!e) { e = document.createElement('div'); e.id = 'dnToast'; e.className = 'dn-toast'; e.setAttribute('role', 'status'); document.body.appendChild(e); }
    e.textContent = t; e.hidden = false; clearTimeout(sayT); sayT = setTimeout(function () { e.hidden = true; }, 3200);
  }
  function openMsg(kind, text) {
    if (window.SiteMessage) window.SiteMessage.open({ kind: kind, text: text });
    else alert('아직 준비 중입니다. 잠시 뒤 다시 눌러 주세요.');
  }
  // 주소 뒤의 #docReqOwner 같은 자리로 바로 들어오면 접힌 줄을 펼쳐서 보여 준다(텔레그램 단추·로그인 창이 이 주소를 쓴다)
  function openHash() {
    var id = location.hash.slice(1); if (!id) return;
    var e = document.getElementById(id); if (!e || !root.contains(e)) return;
    for (var d = e.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
    setTimeout(function () { (e.closest('.dn-row') || e).scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 250);
  }
  window.addEventListener('hashchange', openHash);
  function wait() { return '<p class="qt-loading">불러오는 중…</p>'; }
  function setHero(t) { var h = document.querySelector('.page-hero h1'); if (h) h.textContent = t; }
  function setToday() {
    var d = new Date(), p = document.getElementById('dashDate');
    if (p) p.textContent = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + '일월화수목금토'.charAt(d.getDay()) + '요일';
  }

  function renderDashboard(me) {
    ME = me; setToday();
    drq('am_owner').catch(function () { return false; }).then(function (ok) { OWNER = ok === true; if (OWNER) renderOwner(me); else renderMember(me); openHash(); });
  }
  function docReqRow(title, sub) { return row('docreq', title, sub, '<div id="docReq">' + wait() + '</div>'); }
  function lifeRows() {
    return row('offer', '나의 헌금 내역', '눌러서 펼치면 보입니다', '<div id="offeringList">' + wait() + '</div>') +
      row('docs', '내가 발급받은 문서', '증명서와 영수증', '<div id="docTake"></div><div id="myDocs"></div>');
  }
  function infoRow() { return row('info', '내 개인 정보', '교적에 적힌 내용과 우리 가족', '<div id="myGyojeok">' + wait() + '</div><div id="familyTree"></div>'); }

  function renderOwner(me) {
    setHero('목사님, 확인하실 일을 살펴보고 있습니다');
    root.innerHTML = '<div class="dn"><div class="dn-col"><section id="pendingApproval"><h2>확인할 일 <span class="dn-n" id="todoN" hidden></span></h2><div id="todoBox"><div class="dn-panel">' + wait() + '</div></div></section></div>' +
      '<div class="dn-col"><section><h2>나의 교회생활</h2><div class="dn-panel">' +
      row('msg', '받은 메시지', '성도님들이 보낸 글', '<div id="ownerMessages">' + wait() + '</div>') +
      row('docown', '서류 발급 신청', '성도님들이 신청한 교회 서류', '<div id="docReqOwner">' + wait() + '</div><details class="dn-sub"><summary>내 이름으로 서류 신청하기</summary><div id="docReq"></div><div id="myReqs"></div></details>') +
      row('hist', '신청 내역', '가입, 교육, 재정까지 처리한 기록', '<div id="histBox">' + wait() + '</div>') +
      lifeRows() + infoRow() + '</div></section>' +
      '<section><h2>바로가기</h2><nav class="dn-go"><span id="dashScores"></span><a href="gyojeok.html">교적 관리</a><a href="treasury.html">재정부</a><a href="affairs.html">교회 행정</a></nav></section></div></div>';
    refreshOwner(); loadScoreButton(); loadOfferings(me); loadMyDocs(me); loadDocReq(); loadMyGyojeok(); loadFamily(me);
  }
  function refreshOwner() { loadTodo(); loadOwnerMessages(); loadDocReqOwner(); }

  function renderMember(me) {
    setHero(me.memberName ? honor(me.memberName) + ', 평안하신지요' : '평안하신지요');
    root.innerHTML = '<div class="dn"><div class="dn-col">' +
      // 관리자(최고 운영자 아님)에게만 채워지는 승인 대기
      '<section id="pendingApproval" hidden><h2>확인할 일 <span class="dn-n" id="todoN" hidden></span></h2><div id="todoBox"></div></section>' +
      '<section id="referrerRequests" hidden></section>' +
      '<section><h2>오늘의 신앙생활</h2><div id="dashQt"></div></section>' +
      '<section><h2>성경읽기</h2><div class="dn-panel dn-pad" id="bibleRead"></div></section>' +
      '<section><div class="dn-panel">' + row('qtprog', '큐티 진행표', '성경 66권 가운데 묵상한 책', '<div id="qtProgress"></div>') +
      row('edu', '교육', '소요리문답 신청과 진행 중인 교육', '<div id="eduApply"></div><div id="myEdu"></div>') + '</div></section></div>' +
      '<div class="dn-col"><section><h2>나의 교회생활</h2><div class="dn-panel">' +
      row('mymsg', '메시지', '목사님께 보낸 글과 확인', '<div id="myMsgs">' + wait() + '</div>') +
      row('myreq', '나의 신청 내역', '신청한 일이 어디까지 갔는지', '<div id="myReqs">' + wait() + '</div>') +
      lifeRows() + docReqRow('교회 서류 발급 신청', '소속증명서, 고유번호증') + infoRow() + '</div></section>' +
      '<section id="dashScoresSec" hidden><h2>바로가기</h2><nav class="dn-go"><span id="dashScores"></span></nav></section>' +
      '<p class="dn-foot"><a href="index.html#qt">이번 주 말씀과 주보는 첫 화면에서 보기</a></p></div></div>';
    loadTodo(); loadReferrerRequests(); loadScoreButton(); loadWelcomeName(me); loadTodayQt(me); loadBibleReading(me); loadQtProgress(me); loadEduApply(); loadMyEdu(me);
    loadMyMsgs(); loadOfferings(me); loadMyDocs(me); loadDocReq(); loadFamily(me); loadMyGyojeok();
  }

  /* 악보집 단추 (2026-10-07 목사님 요청): '악보' 권한을 받은 분께만. 권한이 없으면 아무것도 그리지 않는다. */
  function loadScoreButton() {
    drq('can_score').then(function (ok) {
      if (ok !== true) return;
      var b = document.getElementById('dashScores'), s = document.getElementById('dashScoresSec');
      if (b) b.outerHTML = '<a href="scores.html" id="dashScores">악보집</a>';
      if (s) s.hidden = false;
    }).catch(function () {});
  }

  /* ================= 확인할 일 =================
     가입 승인·특별 승인·추천인 확인·서류 발급·재정 결재·메시지·교육 신청을 한곳에 모은다.
     승인·거절은 예전과 같은 함수를 쓰고, 한 번 더 물은 뒤에 보낸다. 못 읽은 것이 있으면 「모두 마쳤다」고 하지 않는다. */
  var TODO = { items: [], done: [], fail: [], filter: '전체', open: null, seq: 0, cat: null };
  function dig(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }
  function ago(t) {
    var x = new Date(t); if (!t || isNaN(x)) return '';
    var a = new Date(), day = Math.round((new Date(a.getFullYear(), a.getMonth(), a.getDate()) - new Date(x.getFullYear(), x.getMonth(), x.getDate())) / 864e5);
    return day === 0 ? '오늘 ' + x.getHours() + ':' + pad2(x.getMinutes()) : day === 1 ? '어제' : (x.getFullYear() !== a.getFullYear() ? x.getFullYear() + '년 ' : '') + (x.getMonth() + 1) + '월 ' + x.getDate() + '일';
  }
  function tel(p) { return p ? '<a href="tel:' + esc(dig(p)) + '">' + esc(p) + '</a>' : ''; }
  function fact(k, v) { return v ? '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>' : ''; }

  var SRC = {
    '가입 승인': function () {
      return WPF.call('listAccess').then(function (r) {
        var items = (r.users || []).filter(function (u) { return u.status !== '정회원' && u.status !== '외부성도' && !u.isAdmin && !u.suspended; }).map(function (u) {
          var s = u.signup || {}, m = u.gjMatch, nm = u.realName || u.name || '이름 없음';
          var how = m ? [m.phone ? '전화번호' : '', m.nameBirth ? '이름과 생년월일' : ''].filter(Boolean).join(', ') : '';
          // 이름까지 교적과 같을 때만 여기서 바로 승인한다. 가족 전화번호로 가입한 분을 남의 교적에 잇지 않으려고.
          var direct = m && how && m.name === String(u.realName || '').trim();
          var via = [u.provider === 'kakao' ? '카카오' : '', u.joinVia === 'qr' ? '교회 QR' : ''].filter(Boolean).join(', ');
          return { id: 'u' + u.uid, name: nm, title: '정회원 승인을 기다립니다', at: u.joinedAt,
            note: !s.phone ? '기본 정보를 적지 않으셨습니다. 로그인하면 적어 달라는 창이 뜹니다.' : (m && how ? '교적의 ' + honor(m.name) + '과 ' + how + (/일$/.test(how) ? '이' : '가') + ' 같습니다.' : '교적에서 같은 분을 찾지 못했습니다. 전화로 확인해 보세요.'),
            facts: fact('이메일', esc(u.email)) + fact('휴대폰', tel(s.phone)) + fact('생년월일', esc(s.birth)) + fact('관계', esc(s.relation)) + fact('적은 글', esc(s.intro)) + fact('가입 방법', esc(via)) +
              fact('별명', u.realName && u.name && u.realName !== u.name ? esc(u.name) : '') +
              fact('교적 인증', u.claimName ? esc(u.claimName) + ' ' + esc(String(u.claimBirth || '').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3')) + (u.claimMatched ? ' (교적과 일치)' : ' (교적에 없음)') : ''),
            acts: [
              direct ? { label: '정회원으로 승인', main: 1, prep: function () { return findGyojeok(u); }, ask: function (g) { return honor(nm) + '을 교적의 ' + honor(g.name) + (g.birth ? '(' + String(g.birth).slice(0, 10) + ')' : '') + '과 이어 정회원으로 승인할까요?'; },
                run: function (_, g) { return member(u.uid, '정회원', g.member_key, g.name); }, ok: '정회원으로 승인했습니다' }
                : { label: '교적관리에서 승인', main: 1, href: 'gyojeok.html' },
              { label: '외부 성도로 승인', ask: honor(nm) + '을 외부 성도로 승인할까요? 헌금 명단, 주보 PDF, 교적, 행정은 볼 수 없고 글쓰기와 댓글도 할 수 없습니다.', run: function () { return member(u.uid, '외부성도', '', nm); }, ok: '외부 성도로 승인했습니다' },
              { label: '거절', no: 1, reason: '거절 까닭 (비워도 됩니다)', ask: honor(nm) + '의 가입을 거절할까요? 이 계정은 로그인할 수 없게 됩니다. 교적관리의 권한 관리에서 되돌릴 수 있습니다.',
                run: function (why) { return WPF.call('setSuspend', { uid: u.uid, suspend: true, note: '승인 거절: ' + (why || '까닭 없음') }); }, ok: '가입을 거절했습니다' }] };
        });
        return { items: items };
      });
    },
    '특별 승인': function () {
      return WPF.call('adminSpecialRequests').then(function (r) {
        var all = r.list || [];
        return { items: all.filter(function (q) { return q.status === 'pending'; }).map(function (q) {
          var known = q.vouchKind === 'referrer' || q.vouchKind === 'owner';
          return { id: 's' + q.id, name: q.name, title: '다른 교회 성도', at: q.createdAt,
            note: known ? (q.vouchKind === 'owner' ? '목사님이 아는 분이라고 하셨습니다.' : '추천인 ' + honor(q.vouchedByName || q.referrer) + '이 아는 분이라고 확인했습니다.') : q.vouchKind === 'denied' ? '추천인이 모르는 분이라고 했습니다.' : '추천인이 아직 확인하지 않았습니다.',
            facts: fact('교회', esc(q.church) + ' (' + esc(q.region) + ')') + fact('교단', esc(q.denomination)) + fact('직분', esc(q.office)) + fact('추천인', esc(q.referrer)) + fact('휴대폰', tel(q.phone)) + fact('까닭', esc(q.reason)) +
              fact('살펴볼 점', [q.foreignLogin ? '해외에서 로그인한 적이 있음' : '', +q.sharedAccounts ? '같은 인터넷 주소를 쓴 다른 계정 ' + q.sharedAccounts + '개' : ''].filter(Boolean).join(', ')),
            acts: [
              { label: '승인', main: 1, ask: honor(q.name) + '을 특별 승인할까요? 1년 동안 정회원처럼 쓸 수 있습니다.' + (known ? '' : ' 추천인 확인이 없으니 전화로 먼저 확인해 주세요.'), run: function () { return WPF.call('decideSpecial', { id: q.id, approve: true }); }, ok: '특별 승인했습니다' },
              { label: '교적관리에서 보기', href: 'gyojeok.html' },
              { label: '거절', no: 1, reason: '메모 (본인에게는 보이지 않습니다)', ask: honor(q.name) + '의 특별 승인을 거절할까요?', run: function (why) { return WPF.call('decideSpecial', { id: q.id, approve: false, note: why }); }, ok: '특별 승인을 거절했습니다' }] };
        }), done: all.filter(function (q) { return q.status !== 'pending'; }).map(function (q) { return { name: q.name, title: '특별 승인', at: q.decidedAt, res: q.status === 'approved' ? '승인함' : '거절함' }; }) };
      });
    },
    '추천인 확인': function () {
      return WPF.call('myVouch').then(function (r) {
        return { items: (r.list || []).map(function (q) {
          var go = function (yes) { return function () { return WPF.call('vouchSpecial', { id: q.id, yes: yes }); }; };
          return { id: 'v' + q.id, name: q.name, title: '목사님을 추천인으로 적었습니다', at: q.createdAt, note: '특별 승인을 신청하면서 목사님을 아는 분으로 적었습니다.', facts: fact('교회', esc(q.church) + ' (' + esc(q.region) + ')') + fact('직분', esc(q.office)),
            acts: [{ label: '아는 분입니다', main: 1, ask: honor(q.name) + '을 아는 분이라고 확인할까요?', run: go(true), ok: '아는 분으로 확인했습니다' }, { label: '모르는 분입니다', no: 1, ask: honor(q.name) + '을 모르는 분이라고 할까요?', run: go(false), ok: '모르는 분이라고 했습니다' }] };
        }) };
      });
    },
    '서류 발급': function () {
      return drq('doc_req_list').then(function (rows) {
        rows = rows || [];
        return { items: rows.filter(function (r) { return r.status === '대기'; }).map(function (r) {
          var nm = (r.member_name || r.name || '이름 없음') + (r.role ? ' ' + r.role : '');
          return { id: 'd' + r.id, name: nm, title: r.doc_name, at: r.created_at, note: '용도: ' + r.purpose, facts: '',
            acts: [{ label: '승인', main: 1, ask: honor(nm) + '의 ' + r.doc_name + ' 신청을 승인할까요? 7일 안에 2번 내려받을 수 있습니다.', run: function () { return drq('doc_req_decide', { p_id: +r.id, p_ok: true }); }, ok: '서류 발급을 승인했습니다' },
              { label: '거절', no: 1, reason: '거절 까닭 (신청한 분께 보입니다)', ask: honor(nm) + '의 ' + r.doc_name + ' 신청을 거절할까요?', run: function (why) { return drq('doc_req_decide', { p_id: +r.id, p_ok: false, p_note: why }); }, ok: '서류 발급을 거절했습니다' }] };
        }), done: rows.filter(function (r) { return r.status !== '대기'; }).map(function (r) { return { name: r.member_name || r.name, title: r.doc_name, at: r.decided_at || r.created_at, res: r.status === '승인' ? '승인함' : r.status === '거절' ? '거절함' : '본인이 취소함' }; }) };
      });
    },
    '재정 결재': function () {
      return drq('my_perms').then(function (p) {
        p = p || {}; if (!p.finStaff && !p.isOwner) return { items: [] };
        return dashRest('fin_claims?select=id,claimant_name,dept,item,title,total,status,created_at,updated_at&order=id.desc&limit=200').then(function (rows) {
          rows = rows || [];
          var step = { 1: '재정부 확인을 기다립니다', 2: '재정부 확인을 마쳤습니다. 목사님 결재 차례입니다.', 3: '결재를 마쳤습니다. 지급을 기다립니다.' };
          return { items: rows.filter(function (c) { return (p.finStaff && (+c.status === 1 || +c.status === 3)) || (p.isOwner && +c.status === 2); }).map(function (c) {
            return { id: 'f' + c.id, name: c.claimant_name || '이름 없음', title: c.title + ' ' + won(c.total) + '원', at: c.updated_at || c.created_at, note: step[c.status], facts: fact('부서', esc(c.dept)) + fact('항목', esc(c.item)),
              acts: [{ label: '청구서 보고 결재', main: 1, href: 'claims.html' }] };
          }), done: rows.filter(function (c) { return +c.status === 4 || +c.status === 9; }).slice(0, 30).map(function (c) { return { name: c.claimant_name, title: c.title, at: c.updated_at || c.created_at, res: +c.status === 4 ? '지급함' : '반려함' }; }) };
        });
      });
    },
    '메시지': function () {
      return dashRest('site_messages?select=id,sender_name,kind,body,created_at&checked_at=is.null&order=created_at.desc&limit=60').then(function (rows) {
        return { items: (rows || []).map(function (m) {
          var gj = m.kind === '교적수정';
          return { id: 'm' + m.id, name: m.sender_name || '이름 없음', title: gj ? '교적 수정 요청' : '일반 문의', at: m.created_at, note: m.body, facts: '',
            acts: [{ label: '확인하였습니다', main: 1, run: function () { return dashRest('site_messages?id=eq.' + m.id, 'PATCH', { checked_at: new Date().toISOString() }); }, ok: '보낸 분께 확인하였다고 표시했습니다' }].concat(gj ? [{ label: '교적 열기', href: 'gyojeok.html' }] : []) };
        }) };
      });
    },
    '교육 신청': function () {
      return drq('catechism_list').then(function (d) {
        d = d || {}; var rows = d.rows || []; TODO.cat = { n: rows.length, open: d.open };
        var nm = function (p) { return p.name + (p.office ? ' ' + p.office : ''); };
        return { items: rows.filter(function (p) { return !p.checked; }).map(function (p) {
          return { id: 'c' + p.id, name: nm(p), title: '소요리문답 교육' + (p.again ? ' (다시 신청)' : ''), at: p.at, note: p.church + '에서 신청했습니다.', facts: fact('휴대폰', tel(p.phone)) + fact('교회 주소', esc(p.addr)) + fact('담임목사', esc(p.pastor)),
            acts: [{ label: '확인하였습니다', main: 1, run: function () { return drq('catechism_check', { p_id: +p.id, p_on: true }); }, ok: '확인함으로 표시했습니다' }, { label: '신청 명단 보기', href: 'catechism.html' }] };
        }), done: rows.filter(function (p) { return p.checked; }).map(function (p) { return { name: nm(p), title: '소요리문답 교육', at: p.at, res: '확인함' }; }) };
      });
    }
  };
  function member(uid, status, key, name) {
    return WPF.call('adminSetMember', { uid: uid, status: status, memberKey: key || '', memberName: name }).then(function (r) { if (r && r.ok === false) throw new Error(r.error || '저장하지 못했습니다.'); });
  }
  // 승인하기 바로 앞에 교적을 다시 읽어, 이름이 같고 전화번호나 생년월일도 같은 분이 꼭 한 분일 때만 잇는다
  function findGyojeok(u) {
    var nm = String(u.realName || '').trim(), s = u.signup || {};
    return dashRest('gyojeok?select=member_key,name,birth,phone&name=eq.' + encodeURIComponent(nm)).then(function (rows) {
      var hit = (rows || []).filter(function (g) { return g.member_key && ((dig(s.phone).length >= 10 && dig(g.phone) === dig(s.phone)) || (s.birth && String(g.birth || '').slice(0, 10) === String(s.birth).slice(0, 10))); });
      if (hit.length !== 1) throw new Error('교적에서 꼭 맞는 한 분을 고르지 못했습니다. 교적관리에서 직접 골라 승인해 주세요.');
      return hit[0];
    });
  }

  function loadTodo() {
    var seq = ++TODO.seq, keys = OWNER ? Object.keys(SRC) : ['가입 승인', '특별 승인'];
    TODO.fail = [];
    return Promise.all(keys.map(function (k) {
      return SRC[k]().then(function (r) { (r.items || []).concat(r.done || []).forEach(function (x) { x.kind = k; }); return r; }, function () { if (OWNER) TODO.fail.push(k); return {}; });
    })).then(function (rs) {
      if (seq !== TODO.seq) return;
      var late = function (a, b) { return String(b.at || '').localeCompare(String(a.at || '')); };
      TODO.items = [].concat.apply([], rs.map(function (r) { return r.items || []; })).sort(late);
      TODO.done = [].concat.apply([], rs.map(function (r) { return r.done || []; })).sort(late);
      drawTodo(); if (OWNER) drawHist();
    });
  }
  function drawTodo() {
    var box = document.getElementById('todoBox'); if (!box) return;
    var n = TODO.items.length, bad = TODO.fail.length, badge = document.getElementById('todoN');
    badge.hidden = !n; badge.textContent = n;
    if (OWNER) setHero(n ? '목사님, 확인하실 일이 ' + n + '건 있습니다' : bad ? '목사님, 읽지 못한 신청이 있습니다' : '목사님, 오늘 확인하실 일을 모두 마쳤습니다');
    else { document.getElementById('pendingApproval').hidden = !n; if (!n) return; }
    var kinds = []; TODO.items.forEach(function (x) { if (kinds.indexOf(x.kind) < 0) kinds.push(x.kind); });
    if (kinds.indexOf(TODO.filter) < 0) TODO.filter = '전체';
    var show = TODO.items.filter(function (x) { return TODO.filter === '전체' || x.kind === TODO.filter; });
    if (!show.some(function (x) { return x.id === TODO.open; })) TODO.open = show.length ? show[0].id : null;
    box.innerHTML = (bad ? '<p class="dn-bad">' + TODO.fail.join(', ') + ' 신청을 읽지 못했습니다. <button type="button" class="dn-b" id="todoRetry">다시 읽기</button></p>' : '') +
      (kinds.length > 1 ? '<div class="dn-chips">' + ['전체'].concat(kinds).map(function (k) {
        return '<button type="button" data-k="' + k + '" aria-pressed="' + (k === TODO.filter) + '">' + k + (k === '전체' ? '' : ' ' + TODO.items.filter(function (x) { return x.kind === k; }).length) + '</button>';
      }).join('') + '</div>' : '') +
      '<div class="dn-panel">' + (show.map(function (x) {
        return '<details class="dn-row" data-id="' + esc(x.id) + '"' + (x.id === TODO.open ? ' open' : '') + '><summary><span><b>' + esc(x.name) + '</b><small><i>' + x.kind + '</i> · ' + esc(x.title) + '</small></span><span class="dn-v">' + esc(ago(x.at)) + '</span></summary>' +
          '<div class="dn-body">' + (x.note ? '<p class="dn-say">' + esc(x.note) + '</p>' : '') + (x.facts ? '<dl class="dn-dl">' + x.facts + '</dl>' : '') + '<div class="dn-acts">' + x.acts.map(function (a, i) {
            var c = 'dn-b' + (a.main ? ' on' : a.no ? ' no' : '');
            return a.href ? '<a class="' + c + '" href="' + a.href + '">' + a.label + '</a>' : '<button type="button" class="' + c + '" data-a="' + i + '">' + a.label + '</button>';
          }).join('') + '</div></div></details>';
      }).join('') || '<p class="dn-empty">' + (bad ? '읽은 신청 가운데 기다리는 것은 없습니다.' : '새로 들어온 신청이 없습니다.<br>신청이 들어오면 여기에 나타납니다.') + '</p>') + '</div>';
    var rt = document.getElementById('todoRetry'); if (rt) rt.onclick = function () { rt.disabled = true; loadTodo(); };
    Array.prototype.forEach.call(box.querySelectorAll('[data-k]'), function (b) { b.onclick = function () { TODO.filter = b.dataset.k; drawTodo(); }; });
    Array.prototype.forEach.call(box.querySelectorAll('[data-a]'), function (b) {
      b.onclick = function () {
        var d = b.closest('details'), x = TODO.items.filter(function (y) { return y.id === d.dataset.id; })[0], a = x.acts[+b.dataset.a];
        TODO.open = x.id;
        if (!a.ask) { b.disabled = true; act(a, '', null, b); return; }
        if (!a.prep) { askIn(d, a, null); return; }
        b.disabled = true;
        a.prep().then(function (g) { b.disabled = false; askIn(d, a, g); }, function (e) { b.disabled = false; alert(e.message); });
      };
    });
  }
  function askIn(d, a, extra) {
    var acts = d.querySelector('.dn-acts'), q = document.createElement('div');
    q.className = 'dn-ask' + (a.no ? ' no' : ''); q.setAttribute('role', 'group'); q.setAttribute('aria-label', '한 번 더 확인');
    q.innerHTML = '<p>' + esc(typeof a.ask === 'function' ? a.ask(extra) : a.ask) + '</p>' + (a.reason ? '<label>' + a.reason + '<input type="text" maxlength="200"></label>' : '') +
      '<div class="dn-acts"><button type="button" class="dn-b back">그만두기</button><button type="button" class="dn-b ' + (a.no ? 'no' : 'on') + ' go">' + a.label + '</button></div>';
    acts.hidden = true; acts.after(q); q.querySelector('.back').focus();
    q.querySelector('.back').onclick = function () { q.remove(); acts.hidden = false; };
    q.querySelector('.go').onclick = function () { var i = q.querySelector('input'); this.disabled = true; act(a, i ? i.value.trim() : '', extra, this); };
  }
  function act(a, why, extra, btn) {
    a.run(why, extra).then(function () { say(a.ok); TODO.open = null; if (OWNER) refreshOwner(); else loadTodo(); }, function (e) { btn.disabled = false; alert('처리하지 못했습니다: ' + e.message); });
  }
  function li(a, s, v, c) { return '<div class="dn-li"><span>' + a + '<small>' + s + '</small></span><span class="' + (c || '') + '">' + v + '</span></div>'; }
  function drawHist() {
    var el = document.getElementById('histBox'); if (!el) return;
    setV('hist', TODO.done.length ? '처리 ' + TODO.done.length + '건' : '');
    el.innerHTML = (TODO.cat ? li('소요리문답 교육', '모두 ' + TODO.cat.n + '명 신청 · ' + (TODO.cat.open ? '신청 받는 중' : '신청 마감'), '<a class="dn-b" href="catechism.html">명단 보기</a>') : '') +
      (TODO.done.slice(0, 60).map(function (x) { return li(esc(x.name || ''), esc(x.title) + ' · ' + esc(ago(x.at)), x.res); }).join('') || '<p>처리한 기록이 아직 없습니다.</p>') +
      '<p class="dn-hint">가입 승인과 권한을 바꾼 기록은 <a href="gyojeok.html">교적관리</a>의 권한 관리에 있습니다.</p>';
  }

  /* 특별 승인 신청에서 나를 추천인으로 적은 분 (2026-10-08) */
  function loadReferrerRequests() {
    var box = document.getElementById('referrerRequests'); if (!box) return;
    WPF.call('myVouch').then(function (r) {
      var list = r.list || []; box.hidden = !list.length; if (!list.length) { box.innerHTML = ''; return; }
      box.innerHTML = '<h2>확인 부탁드립니다 <span class="dn-n">' + list.length + '</span></h2><div class="dn-panel">' + list.map(function (q) {
        return '<div class="dn-pad" data-id="' + esc(q.id) + '"><b>' + esc(honor(q.name)) + '을 아시나요?</b><p>' + esc(q.church) + ' (' + esc(q.region) + ') ' + esc(q.office) + '. 홈페이지 특별 승인을 신청하면서 성도님을 추천인으로 적었습니다. 정말 아시는 분일 때만 확인해 주세요.</p>' +
          '<div class="dn-acts"><button type="button" class="dn-b on" data-y="1">아는 분입니다</button><button type="button" class="dn-b" data-y="">모르는 분입니다</button></div></div>';
      }).join('') + '</div>';
      Array.prototype.forEach.call(box.querySelectorAll('[data-y]'), function (b) {
        b.onclick = function () {
          var yes = !!b.dataset.y, id = +b.closest('[data-id]').dataset.id;
          if (!confirm(yes ? '이 분을 아는 분이라고 확인할까요?' : '모르는 분이라고 알릴까요?')) return;
          b.disabled = true;
          WPF.call('vouchSpecial', { id: id, yes: yes }).then(function () { say(yes ? '아는 분으로 확인했습니다. 감사합니다.' : '모르는 분이라고 알렸습니다.'); loadReferrerRequests(); }, function (e) { b.disabled = false; alert('저장하지 못했습니다: ' + e.message); });
        };
      });
    }).catch(function () { box.hidden = true; });
  }

  /* 목사님께 보낸 글 (본인 것만) */
  function loadMyMsgs() {
    var el = document.getElementById('myMsgs'), uid = sbUser() && sbUser().id; if (!el || !uid) return;
    var foot = '<div class="dn-acts"><button type="button" class="dn-b on" id="msgNew">목사님께 글 보내기</button></div>';
    function bind() { document.getElementById('msgNew').onclick = function () { openMsg('일반'); }; }
    dashRest('site_messages?select=id,kind,body,created_at,checked_at&user_id=eq.' + uid + '&order=created_at.desc&limit=10').then(function (rows) {
      rows = rows || []; var w = rows.filter(function (m) { return !m.checked_at; }).length;
      setV('mymsg', w ? '확인 전 ' + w : rows.length ? '모두 확인됨' : '');
      el.innerHTML = (rows.map(function (m) { return li(m.kind === '교적수정' ? '교적 수정 요청' : '일반 문의', esc(ago(m.created_at)) + ' 보냄<br>' + esc(m.body.length > 80 ? m.body.slice(0, 80) + '…' : m.body), m.checked_at ? '확인하셨습니다' : '확인 전', m.checked_at ? 'ok' : 'wait'); }).join('') || '<p>아직 보낸 글이 없습니다.</p>') + foot; bind();
    }).catch(function () { el.innerHTML = '<p>보낸 글을 불러오지 못했습니다.</p>' + foot; bind(); });
  }
  document.addEventListener('toggle', function (e) { if (e.target.id === 'row_mymsg' && e.target.open) loadMyMsgs(); }, true);

  /* 소요리문답 신청하는 길: 모든 성도에게. 몇 명이 신청했는지는 목사님께만 보인다. */
  function loadEduApply() {
    var el = document.getElementById('eduApply'); if (!el) return;
    function draw(open) { el.innerHTML = li('소요리문답 교육', open === false ? '지금은 신청이 마감되었습니다' : '신청서를 적어 보내시면 됩니다', '<a class="dn-b' + (open === false ? '' : ' on') + '" href="catechism.html">' + (open === false ? '안내 보기' : '신청하기') + '</a>'); setV('edu', open === false ? '' : '신청 받는 중'); }
    drq('catechism_open').then(draw, function () { draw(true); });
  }

  /* ================= 나의 성경읽기 (구속사 365 · 우리말성경) ================= */
  var BR = { rows: [], readers: null };   // rows: [{day_no, done_at}] (본인 진도)
  function brFetch(path, opt) {
    var url = window.SUPABASE_URL, ak = window.SUPABASE_ANON_KEY, tok = (window.WPF && WPF.token && WPF.token());
    if (!url || !ak || !tok) return Promise.reject(new Error('no-auth'));
    var o = opt || {};
    var h = { apikey: ak, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
    if (o.headers) { for (var k in o.headers) h[k] = o.headers[k]; }
    o.headers = h;
    return fetch(url + '/rest/v1/' + path, o).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error(t || ('HTTP ' + r.status)); });
      return r.text().then(function (t) { return t ? JSON.parse(t) : null; });
    });
  }
  function brP2(n) { return String(n).padStart(2, '0'); }
  function brDayKey(dt) { return dt.getFullYear() + '-' + brP2(dt.getMonth() + 1) + '-' + brP2(dt.getDate()); }
  // 연속일: 읽은 '날짜'가 오늘(또는 오늘 아직 안 읽었으면 어제)부터 며칠 이어졌는지
  function brStreak(rows) {
    var days = {};
    rows.forEach(function (r) { var d = new Date(r.done_at); if (!isNaN(d)) days[brDayKey(d)] = 1; });
    var cur = new Date(), n = 0;
    if (!days[brDayKey(cur)]) cur.setDate(cur.getDate() - 1);   // 오늘 미체크는 아직 끊긴 게 아님
    while (days[brDayKey(cur)]) { n++; cur.setDate(cur.getDate() - 1); }
    return n;
  }
  // 완주 예상일: 시작일부터의 평균 속도(일차/일)로 남은 분량을 나눔
  function brEta(rows) {
    if (rows.length < 3 || rows.length >= 365) return '';
    var first = Infinity;
    rows.forEach(function (r) { var t = new Date(r.done_at).getTime(); if (t && t < first) first = t; });
    if (!isFinite(first)) return '';
    var elapsed = Math.max(1, (Date.now() - first) / 86400000);
    var rate = rows.length / elapsed;
    if (!(rate > 0)) return '';
    var eta = new Date(Date.now() + Math.ceil((365 - rows.length) / rate) * 86400000);
    return eta.getFullYear() + '.' + brP2(eta.getMonth() + 1) + '.' + brP2(eta.getDate());
  }
  function loadBibleReading(me) {
    var el = document.getElementById('bibleRead'); if (!el) return;
    if (!window.BIBLE_PLAN) { el.innerHTML = ''; return; }
    var head = '<div class="form-card" style="padding:16px 18px"><h3 style="margin:0 0 10px;font-size:1rem;color:var(--accent,#1A3A2F)">📖 나의 성경읽기 <span style="font-weight:400;font-size:.76rem;color:#9aa5b1">구속사 365 · 우리말성경</span></h3>';
    el.innerHTML = head + '<p class="qt-loading">불러오는 중…</p></div>';
    Promise.all([
      brFetch('bible_reading?select=day_no,done_at&user_id=eq.' + encodeURIComponent((sbUser() || {}).id || '') + '&order=day_no'),
      brFetch('rpc/bible_readers_count', { method: 'POST', body: '{}' }).catch(function () { return null; })
    ]).then(function (rs) {
      BR.rows = rs[0] || []; BR.readers = rs[1];
      paintBibleCard(el, head);
    }).catch(function (e) {
      var m = (e && e.message) || '';
      el.innerHTML = head + (/42P01|does not exist|schema cache|Could not find/i.test(m)
        ? '<p style="color:#9aa5b1;font-size:.88rem;margin:0">성경읽기 표가 아직 준비되지 않았습니다 — 관리자가 supabase/bible_reading.sql 을 실행하면 열립니다.</p>'
        : '<p style="color:#9aa5b1;font-size:.88rem;margin:0">성경읽기 진도를 불러오지 못했습니다.</p>') + '</div>';
    });
  }
  function paintBibleCard(el, head) {
    var P = window.BIBLE_PLAN, rows = BR.rows;
    var done = {}; rows.forEach(function (r) { done[r.day_no] = 1; });
    var cnt = rows.length, next = 0;
    for (var i = 1; i <= 365; i++) { if (!done[i]) { next = i; break; } }
    var pct = Math.round(cnt / 365 * 100);
    var day = next ? P.days[next - 1] : null;
    var streak = brStreak(rows), eta = brEta(rows);
    var meta = [];
    if (streak > 0) meta.push('🔥 연속 ' + streak + '일');
    if (eta) meta.push('이 속도면 <b>' + eta + '</b> 완주');
    if (BR.readers != null && BR.readers > 0) meta.push('🙌 함께 읽는 성도 <b>' + BR.readers + '명</b>');
    el.innerHTML = head +
      '<div style="display:flex;justify-content:space-between;align-items:center;font-size:.84rem;color:#5b6b7d;margin-bottom:6px"><span>' + cnt + ' / 365일</span><b style="color:var(--accent,#1A3A2F)">' + pct + '%</b></div>' +
      '<div style="background:#eef2f7;border-radius:7px;height:10px;overflow:hidden;margin-bottom:12px"><div style="width:' + pct + '%;height:100%;background:linear-gradient(90deg,#3a6db5,#1A3A2F)"></div></div>' +
      (day
        ? '<div style="background:#f6f9f3;border:1px solid #e2e8da;border-radius:11px;padding:12px 14px;margin-bottom:12px">' +
          '<div style="font-size:.76rem;color:#5b7a52;font-weight:700;margin-bottom:3px">오늘의 읽기 · Day ' + day.d + '</div>' +
          '<div style="font-size:.8rem;color:#7b8794;margin-bottom:4px">' + esc(P.themes[day.t]) + '</div>' +
          '<div style="font-size:1.06rem;font-weight:700;color:var(--accent,#1A3A2F)">' + esc(day.r) + '</div>' +
          (window.BIBLE_NOTES && window.BIBLE_NOTES.days[day.d - 1]
            ? '<div style="margin-top:9px;padding-top:9px;border-top:1px dashed #d9e2d2;font-size:.87rem;line-height:1.75;color:#3f5240">💬 ' + esc(window.BIBLE_NOTES.days[day.d - 1]) + '</div>'
            : '') +
          '</div>'
        : '<div style="background:#f0f7ef;border:1px solid #d8e8d4;border-radius:11px;padding:14px;text-align:center;margin-bottom:12px;font-weight:700;color:#2f5d3a">🎉 365일 완주를 축하합니다!</div>') +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:' + (meta.length ? '10px' : '0') + '">' +
      (day
        ? '<button type="button" id="brRead" style="padding:9px 18px;border:0;border-radius:9px;background:var(--accent,#1A3A2F);color:#fff;font:inherit;font-weight:700;cursor:pointer">📖 본문 읽기</button>' +
          '<button type="button" class="btn btn-line" id="brDone" style="padding:8px 16px">✓ 읽기 완료</button>'
        : '') +
      '<button type="button" class="btn btn-line" id="brTable" style="padding:8px 16px">전체 표</button></div>' +
      (meta.length ? '<div style="font-size:.8rem;color:#7b8794">' + meta.join(' · ') + '</div>' : '') +
      '</div>';
    var rd = el.querySelector('#brRead'), dn = el.querySelector('#brDone'), tb = el.querySelector('#brTable');
    if (rd) rd.onclick = function () { brReadingModal(day, function () { brCheck(day.d, el, head); }); };
    if (dn) dn.onclick = function () { brCheck(day.d, el, head); };
    if (tb) tb.onclick = function () { brTableModal(el, head); };
  }
  function brCheck(dayNo, el, head) {
    if (BR.rows.some(function (r) { return r.day_no === dayNo; })) return;
    brFetch('bible_reading', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ day_no: dayNo }) })
      .then(function () { BR.rows.push({ day_no: dayNo, done_at: new Date().toISOString() }); paintBibleCard(el, head); })
      .catch(function (e) {
        if (/duplicate|23505/i.test((e && e.message) || '')) { BR.rows.push({ day_no: dayNo, done_at: new Date().toISOString() }); paintBibleCard(el, head); return; }
        alert('저장 실패: ' + ((e && e.message) || '네트워크 오류'));
      });
  }
  function brUncheck(dayNo) {
    return brFetch('bible_reading?day_no=eq.' + dayNo, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
      .then(function () { BR.rows = BR.rows.filter(function (r) { return r.day_no !== dayNo; }); });
  }
  function brLoadUrm() {
    if (window.BIBLE_URM) return Promise.resolve(window.BIBLE_URM);
    return fetch('data/bible-urm.json?v=20260729').then(function (r) { if (!r.ok) throw new Error('성경 본문을 불러오지 못했습니다'); return r.json(); })
      .then(function (d) { window.BIBLE_URM = d; return d; });
  }
  // 브라우저 내장 음성 중 가장 자연스러운 한국어 목소리 선택(AI·비용 없이 즉시 재생)
  function brBestVoice() {
    var vs = (window.speechSynthesis && speechSynthesis.getVoices()) || [];
    var ko = vs.filter(function (v) { return /^ko/i.test(v.lang || ''); });
    function score(v) {
      var n = (v.name || '').toLowerCase();
      if (/google/.test(n)) return 4;                                   // 크롬 '구글 한국어' — 가장 자연스러움
      if (/natural|neural|premium|enhanced|yuna|sora|heami|siri/.test(n)) return 3;
      if (!v.localService) return 2;                                    // 온라인 음성이 대체로 더 자연스러움
      return 1;
    }
    ko.sort(function (a, b) { return score(b) - score(a); });
    return ko[0] || null;
  }
  // 본문 읽기(우리말성경) — 🔊 듣기(절 따라 하이라이트) + 하단 [읽기 완료]까지 한 흐름
  function brReadingModal(day, onDone) {
    var P = window.BIBLE_PLAN;
    var ttsOk = !!window.speechSynthesis;
    var ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(10,15,25,.55);z-index:9600;display:flex;align-items:flex-start;justify-content:center;padding:20px 12px;overflow:auto';
    ov.innerHTML = '<div style="background:#fff;border-radius:14px;max-width:720px;width:100%;padding:22px 24px;box-shadow:0 24px 60px rgba(0,0,0,.32)">' +
      '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px"><div style="min-width:0">' +
      '<div style="font-size:.76rem;color:#5b7a52;font-weight:700">Day ' + day.d + ' · ' + esc(P.themes[day.t]) + '</div>' +
      '<h3 style="margin:4px 0 0;color:var(--accent,#1A3A2F);font-family:\'Noto Serif KR\',serif">' + esc(day.r) + ' <span style="font-size:.72rem;color:#9aa5b1;font-weight:400">우리말성경</span></h3></div>' +
      '<div style="display:flex;gap:6px;flex:0 0 auto">' +
      (ttsOk ? '<button class="btn btn-line" id="brm_tts" style="padding:4px 12px;white-space:nowrap">🔊 듣기</button>' : '') +
      '<button class="btn btn-line" id="brm_close" style="padding:4px 12px;white-space:nowrap">닫기</button></div></div>' +
      (function () {   // 🧭 구속사 파노라마: 지금 성경 전체 이야기의 어디쯤을 읽고 있는지 + 오늘 본문의 의미
        var N = window.BIBLE_NOTES; if (!N) return '';
        var t = N.themes[day.t] || '', dn = N.days[day.d - 1] || '';
        return '<div style="margin-top:12px;background:#f4f7fb;border:1px solid #dde6f2;border-radius:11px;padding:12px 14px">' +
          '<div style="font-size:.74rem;font-weight:700;color:#3a5a8c;margin-bottom:5px">🧭 구속사 파노라마 · 주제 ' + (day.t + 1) + '/38</div>' +
          (t ? '<div style="font-size:.84rem;line-height:1.75;color:#44506a">' + esc(t) + '</div>' : '') +
          (dn ? '<div style="margin-top:8px;padding-top:8px;border-top:1px dashed #d3ddeb;font-size:.86rem;line-height:1.75;color:#3f5240">💬 ' + esc(dn) + '</div>' : '') +
          '</div>';
      })() +
      '<div id="brm_body" style="margin-top:14px;max-height:60vh;overflow:auto;line-height:1.95;font-size:1.02rem;font-family:\'Noto Serif KR\',serif;color:#1f2937"><p class="qt-loading">본문을 불러오는 중…</p></div>' +
      (onDone ? '<div style="margin-top:14px;text-align:center"><button type="button" id="brm_done" style="padding:10px 28px;border:0;border-radius:10px;background:var(--accent,#1A3A2F);color:#fff;font:inherit;font-weight:700;cursor:pointer">✓ 읽기 완료</button></div>' : '') +
      '</div>';
    document.body.appendChild(ov); document.body.style.overflow = 'hidden';

    // ── 성경 듣기: 브라우저 내장 음성(비용·생성 대기 없음). 절 단위로 끊어 읽어 호흡이 자연스럽고,
    //    읽는 절을 하이라이트+자동 스크롤. 절을 누르면 그 절부터 듣는다. 절 번호는 읽지 않음.
    var tts = { on: false, gen: 0, idx: 0, items: [], btn: null };
    var TTS_LSK = 'wpBibleTtsPos';   // 멈춘 위치 저장(일차별) → 다음에 이어 듣기
    function savePos() {
      try {
        if (tts.idx > 0 && tts.idx < tts.items.length) localStorage.setItem(TTS_LSK, JSON.stringify({ d: day.d, i: tts.idx }));
        else { var sv = JSON.parse(localStorage.getItem(TTS_LSK) || 'null'); if (sv && sv.d === day.d) localStorage.removeItem(TTS_LSK); }
      } catch (e) { }
    }
    function ttsBtnLabel() { if (tts.btn) tts.btn.textContent = tts.idx > 0 ? '🔊 이어 듣기' : '🔊 듣기'; }
    function ttsHi(el, on) { if (el) { el.style.background = on ? 'rgba(249,222,116,.5)' : ''; el.style.borderRadius = on ? '6px' : ''; } }
    function ttsStop(finished) {
      tts.gen++; tts.on = false;
      if (tts.items[tts.idx]) ttsHi(tts.items[tts.idx].el, false);
      try { speechSynthesis.cancel(); } catch (e) { }
      if (finished) tts.idx = 0;   // 끝까지 들었으면 처음으로
      savePos();
      ttsBtnLabel();
    }
    function ttsSpeakFrom(i) {
      tts.gen++; var myGen = tts.gen;
      try { speechSynthesis.cancel(); } catch (e) { }
      if (tts.items[tts.idx]) ttsHi(tts.items[tts.idx].el, false);
      tts.on = true; tts.idx = i;
      if (tts.btn) tts.btn.textContent = '⏸ 멈춤';
      (function next() {
        if (!tts.on || myGen !== tts.gen) return;
        if (tts.idx >= tts.items.length) { ttsStop(true); return; }
        var it = tts.items[tts.idx];
        ttsHi(it.el, true);
        try { it.el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { }
        var u = new SpeechSynthesisUtterance(it.text);
        u.lang = 'ko-KR'; var v = brBestVoice(); if (v) u.voice = v;
        u.rate = 0.95; u.pitch = 1.0;                       // 살짝 느리게 — 낭독 톤
        u.onend = function () { if (myGen !== tts.gen) return; ttsHi(it.el, false); tts.idx++; savePos(); next(); };
        u.onerror = function () { if (myGen !== tts.gen) return; ttsHi(it.el, false); tts.idx++; next(); };
        try { speechSynthesis.speak(u); } catch (e) { ttsStop(); }
      })();
    }

    function closeDom() { ttsStop(); ov.remove(); document.body.style.overflow = ''; }
    if (window.ModalNav) window.ModalNav.open(closeDom);
    function close() { if (window.ModalNav && window.ModalNav.close()) return; closeDom(); }
    ov.querySelector('#brm_close').onclick = close;
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    var doneBtn = ov.querySelector('#brm_done');
    if (doneBtn) doneBtn.onclick = function () { close(); if (onDone) onDone(); };

    brLoadUrm().then(function (B) {
      var html = '';
      (day.refs || []).forEach(function (ref) {
        var ab = ref[0], book = B[ab] || [];
        for (var c = ref[1]; c <= ref[2]; c++) {
          var verses = book[c - 1] || [];
          html += '<h4 class="brm-h" style="margin:20px 0 8px;color:var(--accent,#1A3A2F);font-size:1.05rem;border-bottom:1px solid #eef1f5;padding-bottom:6px">' + esc((P.names[ab] || ab) + ' ' + c + (ab === '시' ? '편' : '장')) + '</h4>' +
            verses.map(function (v, i) { return '<p class="brm-v" style="margin:0 0 6px"><sup style="color:#9db4d6;font-size:.72rem;margin-right:4px">' + (i + 1) + '</sup>' + esc(v) + '</p>'; }).join('');
        }
      });
      var body = ov.querySelector('#brm_body');
      if (!body) return;
      body.innerHTML = html || '<p style="color:#c0392b">본문 데이터를 찾지 못했습니다.</p>';
      if (!ttsOk || !html) return;
      // 듣기 목록: 장 제목 + 각 절(절 번호 sup 제외한 본문만 읽음)
      tts.items = [];
      Array.prototype.forEach.call(body.querySelectorAll('.brm-h, .brm-v'), function (el) {
        var text = '';
        if (el.classList.contains('brm-h')) text = el.textContent;
        else Array.prototype.forEach.call(el.childNodes, function (n) { if (n.nodeName !== 'SUP') text += n.textContent; });
        text = String(text || '').trim();
        if (text) tts.items.push({ el: el, text: text });
      });
      // 지난번에 멈춘 절이 있으면 그 자리에서 이어 듣기
      try {
        var sv = JSON.parse(localStorage.getItem(TTS_LSK) || 'null');
        if (sv && sv.d === day.d && sv.i > 0 && sv.i < tts.items.length) tts.idx = sv.i;
      } catch (e) { }
      tts.btn = ov.querySelector('#brm_tts');
      ttsBtnLabel();
      if (tts.btn) tts.btn.onclick = function () { if (tts.on) ttsStop(); else ttsSpeakFrom(tts.idx < tts.items.length ? tts.idx : 0); };
      // 절을 누르면 그 절부터 듣기(듣는 중이 아니어도 그 절부터 시작)
      tts.items.forEach(function (it, i) {
        it.el.style.cursor = 'pointer';
        it.el.addEventListener('click', function () { ttsSpeakFrom(i); });
      });
      // 일부 브라우저는 목소리 목록이 늦게 로드됨 — 미리 한 번 불러 캐시
      if (speechSynthesis.getVoices && !speechSynthesis.getVoices().length && 'onvoiceschanged' in speechSynthesis) {
        speechSynthesis.onvoiceschanged = function () { speechSynthesis.onvoiceschanged = null; };
      }
    }).catch(function (e) { var body = ov.querySelector('#brm_body'); if (body) body.innerHTML = '<p style="color:#c0392b">' + esc((e && e.message) || '오류') + '</p>'; });
  }
  // 전체 표: 38개 구속사 주제별 아코디언 + 일차 체크(해제 가능) + 📖 본문 열기
  function brTableModal(cardEl, head) {
    var P = window.BIBLE_PLAN;
    var done = {}; BR.rows.forEach(function (r) { done[r.day_no] = 1; });
    var ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(10,15,25,.55);z-index:9550;display:flex;align-items:flex-start;justify-content:center;padding:20px 12px;overflow:auto';
    var groups = P.themes.map(function (t, ti) {
      var days = P.days.filter(function (d) { return d.t === ti; });
      var dn = days.filter(function (d) { return done[d.d]; }).length;
      var rowsH = days.map(function (d) {
        return '<div style="display:flex;align-items:center;gap:9px;padding:7px 4px;border-top:1px solid #f2f5f9">' +
          '<input type="checkbox" class="br-ck" data-d="' + d.d + '"' + (done[d.d] ? ' checked' : '') + ' style="width:17px;height:17px;flex:0 0 auto;cursor:pointer">' +
          '<span style="flex:0 0 56px;font-size:.78rem;color:#9aa5b1">Day ' + d.d + '</span>' +
          '<span style="flex:1;font-size:.9rem;color:#1f2937">' + esc(d.r) + '</span>' +
          '<button type="button" class="br-open" data-d="' + d.d + '" title="본문 읽기" style="border:1px solid #dfe5ee;background:#fff;border-radius:7px;padding:3px 8px;cursor:pointer;font-size:.8rem">📖</button>' +
          '</div>';
      }).join('');
      return '<details' + (days.some(function (d) { return !done[d.d]; }) && dn > 0 ? ' open' : '') + ' style="border:1px solid #e6ebf2;border-radius:10px;margin-bottom:8px;background:#fff">' +
        '<summary style="cursor:pointer;padding:10px 12px;font-weight:700;color:var(--accent,#1A3A2F);font-size:.9rem;list-style-position:inside">' + (ti + 1) + '. ' + esc(t) +
        ' <span class="br-gcnt" data-ti="' + ti + '" style="font-weight:400;color:' + (dn === days.length ? '#1e874b' : '#9aa5b1') + ';font-size:.78rem">' + (dn === days.length ? '✓ 완료' : dn + '/' + days.length + '일') + '</span></summary>' +
        '<div style="padding:2px 12px 10px">' +
        (window.BIBLE_NOTES && window.BIBLE_NOTES.themes[ti]
          ? '<div style="margin:4px 0 8px;padding:9px 11px;background:#f4f7fb;border-radius:8px;font-size:.8rem;line-height:1.7;color:#44506a">🧭 ' + esc(window.BIBLE_NOTES.themes[ti]) + '</div>'
          : '') +
        rowsH + '</div></details>';
    }).join('');
    ov.innerHTML = '<div style="background:#f7f9fc;border-radius:14px;max-width:720px;width:100%;padding:20px 18px;box-shadow:0 24px 60px rgba(0,0,0,.32)">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px"><h3 style="margin:0;color:var(--accent,#1A3A2F)">📖 구속사 성경읽기 365 <span id="brt_cnt" style="font-size:.84rem;color:#9aa5b1;font-weight:600">' + BR.rows.length + '/365</span></h3><button class="btn btn-line" id="brt_close" style="padding:4px 12px">닫기</button></div>' +
      '<p style="margin:0 0 12px;font-size:.76rem;color:#9aa5b1">✅ 체크하면 <b>바로 저장</b>되고, 체크를 해제하면 <b>삭제</b>됩니다(별도 저장 버튼이 필요 없어요) · 📖 를 누르면 우리말성경 본문이 열립니다</p>' +
      '<div style="max-height:64vh;overflow:auto"><div id="brt_cov"></div>' + groups + '</div></div>';
    document.body.appendChild(ov); document.body.style.overflow = 'hidden';
    function closeDom() { ov.remove(); document.body.style.overflow = ''; paintBibleCard(cardEl, head); }   // 닫을 때 카드 갱신
    if (window.ModalNav) window.ModalNav.open(closeDom);
    function close() { if (window.ModalNav && window.ModalNav.close()) return; closeDom(); }
    ov.querySelector('#brt_close').onclick = close;
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });

    // ── 성경 전체 커버리지: 66권 각각 몇 장을 읽었는지 한눈에(권별 읽은 장/전체 장) ──
    var ORDER_OT = ['창', '출', '레', '민', '신', '수', '삿', '룻', '삼상', '삼하', '왕상', '왕하', '대상', '대하', '스', '느', '에', '욥', '시', '잠', '전', '아', '사', '렘', '애', '겔', '단', '호', '욜', '암', '옵', '욘', '미', '나', '합', '습', '학', '슥', '말'];
    var ORDER_NT = ['마', '막', '눅', '요', '행', '롬', '고전', '고후', '갈', '엡', '빌', '골', '살전', '살후', '딤전', '딤후', '딛', '몬', '히', '약', '벧전', '벧후', '요일', '요이', '요삼', '유', '계'];
    function paintCov() {
      var box = ov.querySelector('#brt_cov'); if (!box) return;
      var doneNow = {}; BR.rows.forEach(function (r) { doneNow[r.day_no] = 1; });
      var total = {}, read = {};   // 책별 장 집합 (읽기표가 성경 1189장 전체를 정확히 1회 커버함이 검증돼 있어 total=권별 전체 장수)
      P.days.forEach(function (d) {
        var isDone = doneNow[d.d];
        (d.refs || []).forEach(function (rf) {
          var ab = rf[0];
          var t = total[ab] || (total[ab] = {}), rd = read[ab] || (read[ab] = {});
          for (var c = rf[1]; c <= rf[2]; c++) { t[c] = 1; if (isDone) rd[c] = 1; }
        });
      });
      var totCh = 0, readCh = 0;
      Object.keys(total).forEach(function (ab) { totCh += Object.keys(total[ab]).length; readCh += Object.keys(read[ab] || {}).length; });
      function cells(list) {
        var doneBooks = 0;
        var html = list.map(function (ab) {
          var t = Object.keys(total[ab] || {}).length, r = Object.keys(read[ab] || {}).length;
          if (!t) return '';
          var full = r >= t; if (full) doneBooks++;
          var st = full
            ? 'background:#e7f4ea;border-color:#a9d5b3;color:#1e6b35'
            : (r > 0 ? 'background:#eaf1fb;border-color:#b9cff0;color:#2c4a7c' : 'background:#f6f8fb;border-color:#e4e9f1;color:#a6afbd');
          return '<div style="border:1px solid;border-radius:8px;padding:6px 4px;text-align:center;min-height:44px;display:flex;flex-direction:column;justify-content:center;gap:1px;' + st + '">' +
            '<span style="font-size:.76rem;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(P.names[ab] || ab) + '</span>' +
            '<span style="font-size:.68rem;font-weight:600">' + (full ? '✓ ' + t + '장' : (r > 0 ? r + '/' + t + '장' : '·')) + '</span></div>';
        }).join('');
        return { html: html, done: doneBooks };
      }
      var ot = cells(ORDER_OT), nt = cells(ORDER_NT);
      var pct = totCh ? Math.round(readCh / totCh * 100) : 0;
      box.innerHTML = '<div style="border:1px solid #e6ebf2;border-radius:10px;background:#fff;padding:12px;margin-bottom:10px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:7px">' +
        '<b style="color:var(--accent,#1A3A2F);font-size:.9rem">📖 성경 전체 진도</b>' +
        '<span style="font-size:.78rem;color:#5b6b7d">' + readCh + ' / ' + totCh + '장 · <b style="color:var(--accent,#1A3A2F)">' + pct + '%</b></span></div>' +
        '<div style="background:#eef2f7;border-radius:6px;height:9px;overflow:hidden;margin-bottom:11px"><div style="width:' + pct + '%;height:100%;background:linear-gradient(90deg,#3a6db5,#1A3A2F)"></div></div>' +
        '<div style="font-size:.74rem;color:#7b8794;font-weight:700;margin-bottom:5px">구약 <span style="color:#1f6feb">' + ot.done + '</span>/39권 완독</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(72px,1fr));gap:5px;margin-bottom:11px">' + ot.html + '</div>' +
        '<div style="font-size:.74rem;color:#7b8794;font-weight:700;margin-bottom:5px">신약 <span style="color:#d6455a">' + nt.done + '</span>/27권 완독</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(72px,1fr));gap:5px">' + nt.html + '</div>' +
        '</div>';
    }
    paintCov();

    function refreshCnt() {
      var c = ov.querySelector('#brt_cnt'); if (c) c.textContent = BR.rows.length + '/365';
      paintCov();   // 체크가 바뀌면 성경 전체 진도도 함께 갱신
    }
    Array.prototype.forEach.call(ov.querySelectorAll('.br-ck'), function (ck) {
      ck.onchange = function () {
        var d = Number(ck.dataset.d);
        ck.disabled = true;
        var p = ck.checked
          ? brFetch('bible_reading', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ day_no: d }) })
              .then(function () { BR.rows.push({ day_no: d, done_at: new Date().toISOString() }); })
          : brUncheck(d);
        p.then(function () { ck.disabled = false; refreshCnt(); })
          .catch(function (e) { ck.disabled = false; ck.checked = !ck.checked; alert('저장 실패: ' + ((e && e.message) || '오류')); });
      };
    });
    Array.prototype.forEach.call(ov.querySelectorAll('.br-open'), function (b) {
      b.onclick = function () {
        var d = Number(b.dataset.d), day = P.days[d - 1];
        var already = BR.rows.some(function (r) { return r.day_no === d; });
        brReadingModal(day, already ? null : function () {
          brFetch('bible_reading', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ day_no: d }) })
            .then(function () { BR.rows.push({ day_no: d, done_at: new Date().toISOString() }); refreshCnt(); var ck = ov.querySelector('.br-ck[data-d="' + d + '"]'); if (ck) ck.checked = true; })
            .catch(function () { });
        });
      };
    });
  }

  /* ================= 나의 문서 (자료실에서 교회가 보관해 준 본인 자료) ================= */
  function loadMyDocs(me) {
    var el = document.getElementById('myDocs'); if (!el) return;
    var url = window.SUPABASE_URL, ak = window.SUPABASE_ANON_KEY, tok = (window.WPF && WPF.token && WPF.token());
    var head = '<div class="form-card" style="padding:16px 18px"><h3 style="margin:0 0 12px;font-size:1rem;color:var(--accent,#1A3A2F)">📄 나의 문서</h3>';
    var empty = head + '<p style="color:#9aa5b1;font-size:.9rem;margin:0">아직 등록된 문서가 없습니다.</p></div>';
    if (!url || !ak || !tok) { el.innerHTML = ''; return; }
    // 본인(+배우자) 매칭키로만 조회 — 관리자여도 대시보드에선 남의 문서가 보이면 안 됨 (DB 규칙 member_files_select_own 이 한 번 더 막는다)
    var keys = [me.memberKey, me.spouseKey].filter(Boolean);
    if (!keys.length) { el.innerHTML = empty; return; }
    var inlist = keys.map(function (k) { return '"' + encodeURIComponent(k) + '"'; }).join(',');
    el.innerHTML = head + '<p class="qt-loading">불러오는 중…</p></div>';
    var hdr = { headers: { apikey: ak, Authorization: 'Bearer ' + tok } };
    function q(cols, filt) { return fetch(url + '/rest/v1/member_files?select=' + cols + '&member_key=in.(' + inlist + ')' + (filt || '') + '&order=doc_date.desc.nullslast,created_at.desc', hdr).then(function (r) { if (!r.ok) return r.text().then(function (x) { throw new Error(x || ('HTTP ' + r.status)); }); return r.json(); }); }
    // 발급 문서 칸(issued·doc_no·visible, 2026-11-09)이 아직 DB 에 없으면 예전 칸만으로 다시 묻는다
    // 숨김(visible=false)은 빼고 — 관리자는 'admin all' 규칙으로 모든 줄을 읽으므로 DB 규칙만으로는 목사님 대시보드에서 안 빠진다
    q('id,category,title,file_url,file_name,doc_date,created_at,issued,doc_no', '&visible=not.is.false').catch(function (e) { if (/issued|doc_no|visible|42703|column/i.test(e.message || '')) return q('id,category,title,file_url,file_name,doc_date,created_at'); throw e; })
      .then(function (rows) {
        rows = rows || [];
        docCount('file', rows.length);
        if (!rows.length) { el.innerHTML = empty; return; }
        var d = function (f) { return (String(f.doc_date || '').slice(0, 10)) || (String(f.created_at || '').slice(0, 10)); };
        var issued = rows.filter(function (f) { return f.issued; }), others = rows.filter(function (f) { return !f.issued; });
        var html = head;
        if (issued.length) {
          // 교회가 발급한 증명서·영수증 — 번호와 함께, 내려받기 단추로
          html += '<p style="margin:0 0 8px;font-size:.86rem;color:#5a6b82">교회에서 발급한 증명서·영수증입니다. 「내려받기」를 누르면 PDF 가 열립니다(저장·인쇄).</p>' +
            '<div style="overflow:auto"><table class="fin-table" style="font-size:.88rem"><thead><tr><th>문서</th><th>번호</th><th>발급일</th><th></th></tr></thead><tbody>' +
            issued.map(function (f) {
              var nm = (f.category || f.title || '문서');
              var btn = f.file_url ? '<a class="btn btn-line" href="' + esc(f.file_url) + '" target="_blank" rel="noopener noreferrer" style="padding:4px 11px;font-size:.82rem;white-space:nowrap">⬇ 내려받기</a>' : '';
              return '<tr><td><b>' + esc(nm) + '</b></td><td style="white-space:nowrap">' + esc(f.doc_no || '') + '</td><td style="white-space:nowrap">' + esc(d(f)) + '</td><td style="text-align:right">' + btn + '</td></tr>';
            }).join('') + '</tbody></table></div>';
        }
        if (others.length) {
          html += (issued.length ? '<h4 style="margin:16px 0 8px;font-size:.92rem;color:#5a6b82">그 밖의 자료</h4>' : '') +
            '<div style="overflow:auto"><table class="fin-table" style="font-size:.88rem"><thead><tr><th>분류</th><th>파일</th><th>일자</th></tr></thead><tbody>' +
            others.map(function (f) {
              var name = f.file_name || f.title || '문서';
              var cell = f.file_url ? '<a href="' + esc(f.file_url) + '" target="_blank" rel="noopener noreferrer">📎 ' + esc(name) + '</a>' : esc(name);
              return '<tr><td>' + esc(f.category || '') + '</td><td>' + cell + '</td><td style="white-space:nowrap">' + esc(d(f)) + '</td></tr>';
            }).join('') + '</tbody></table></div>';
        }
        el.innerHTML = html + '</div>';
      })
      .catch(function (e) {
        var m = (e && e.message) || '';
        el.innerHTML = head + (/42P01|does not exist|schema cache|Could not find/i.test(m) ? '<p style="color:#9aa5b1;font-size:.88rem;margin:0">문서 보관함이 아직 준비되지 않았습니다.</p>' : '<p style="color:#9aa5b1;font-size:.88rem;margin:0">문서를 불러오지 못했습니다.</p>') + '</div>';
      });
  }

  // 이름 옆에 직책(profiles.role)을 붙여 표시
  function loadWelcomeName(me) {
    
    var uid = sbUser() && sbUser().id;
    var url = window.SUPABASE_URL, ak = window.SUPABASE_ANON_KEY, tok = (window.WPF && WPF.token && WPF.token());
    if (!uid || !url || !ak || !tok) return;
    fetch(url + '/rest/v1/profiles?id=eq.' + uid + '&select=name,role', { headers: { apikey: ak, Authorization: 'Bearer ' + tok } })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) {
        var row = rows && rows[0]; if (!row) return;
        var nm = me.memberName || row.name || '';
        var disp = row.role ? (nm + ' ' + row.role) : nm;
        if (disp) setHero(honor(disp) + ', 평안하신지요');
      })
      .catch(function () {});
  }

  /* ================= 이번 주 말씀 / 주보 (main.js 홈 위젯을 대시보드에서 직접 채움) ================= */
  // main.js는 페이지 로드 시 1회만 #homeSermon/#homeBulletin을 채우는데, 대시보드는
  // 로그인 확인 후 비동기로 이 요소들을 나중에 만들기 때문에 그 타이밍을 놓친다.
  // 그래서 같은 BULLETINS 데이터로 대시보드가 직접 채운다.
  function loadHomeSermon() {
    var el = document.getElementById('homeSermon');
    if (!el || typeof BULLETINS === 'undefined' || !BULLETINS.length) return;
    var b = BULLETINS[0];
    el.style.cursor = 'pointer';
    el.title = '클릭해서 설교 요약 보기';
    el.innerHTML =
      '<span class="hs-date">' + b.dateLabel + ' · 주일 낮 예배</span>' +
      '<h3 class="hs-title">' + b.title + '</h3>' +
      '<p class="hs-ref">' + b.scripture + ' · ' + b.preacher + '</p>' +
      '<blockquote class="hs-quote">' + b.quote + '</blockquote>';
    el.onclick = function () { if (typeof openSermonSummary === 'function') openSermonSummary(0); };
  }
  function loadHomeBulletin() {
    var el = document.getElementById('homeBulletin');
    if (!el || typeof BULLETINS === 'undefined' || !BULLETINS.length) return;
    var b = BULLETINS[0];
    var orderItems = (b.order || []).map(function (o) { return '<li>' + o + '</li>'; }).join('');
    var newsItems = (b.news || []).slice(0, 3).map(function (n) { return '<li><strong>' + n.title + '</strong>' + n.detail + '</li>'; }).join('');
    el.innerHTML =
      '<div class="hb-card">' +
      '<div class="hb-hd"><span class="hb-hd-week">' + b.week + ' · 주일 낮 예배</span><span class="hb-hd-date">' + b.dateLabel + '</span></div>' +
      '<div class="hb-body">' +
      '<div class="hb-col"><p class="hb-col-title">예배 순서</p><ol class="hb-order">' + orderItems + '</ol></div>' +
      '<div class="hb-col"><p class="hb-col-title">이 주의 말씀 강해</p><ul class="hb-extra"><li>' + (b.wed || '') + '</li><li>' + (b.dawn || '') + '</li><li>' + (b.qt || '') + '</li></ul>' +
      (newsItems ? '<p class="hb-col-title">한 주의 소식</p><ul class="hb-news">' + newsItems + '</ul>' : '') +
      '</div></div>' +
      '<div class="hb-ft"><a class="btn btn-line" href="word.html#archive">주보 전체 보기 →</a></div>' +
      '</div>';
  }

  /* ================= 오늘의 큐티 (홈 화면과 동일한 카드) + 아멘 체크 ================= */
  function loadTodayQt(me) {
    var el = document.getElementById('dashQt'); if (!el) return;
    el.innerHTML = '<div class="dn-panel dn-pad"><p class="qt-loading">오늘의 말씀을 불러오는 중입니다…</p></div>';
    var url = window.SUPABASE_URL, ak = window.SUPABASE_ANON_KEY, t = todayStr();
    // 오늘 QT가 없으면 홈 화면처럼 가장 최근(오늘 이전) QT로 대체
    fetch(url + '/rest/v1/qt_published?select=*&sermon_date=lte.' + t + '&order=sermon_date.desc&limit=1', { headers: { apikey: ak, Authorization: 'Bearer ' + ak } })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) {
        var q = rows && rows[0];
        var dailyLinkHTML = '<div class="qt-daily-link-row"><a class="qt-d-daily-link" href="https://sum.su.or.kr:8888/bible/today" target="_blank" rel="noopener">📖 매일성경에서 오늘의 묵상 보기 →</a></div>';
        if (!q) { el.innerHTML = '<div class="dn-panel dn-pad"><p class="qt-loading">아직 등록된 큐티가 없습니다.</p></div>' + dailyLinkHTML; return; }
        var qDate = String(q.sermon_date || t).slice(0, 10);
        var isToday = (qDate === t);
        var dotDate = qDate.replace(/-/g, '.');
        var listenHref = (typeof godpiaUrl === 'function') ? godpiaUrl(q.scripture) : 'https://www.godpia.com/read/reading.asp';
        el.innerHTML = '<div class="dn-qt"><p>' + (isToday ? '오늘의 큐티' : '최근 큐티 · ' + esc(dotDate)) + '</p>' +
          (q.title ? '<h3>' + esc(q.title) + '</h3>' : '') + (q.scripture ? '<p>' + esc(q.scripture) + '</p>' : '') +
          '<div class="dn-acts"><button type="button" class="dn-b on" id="dashQtOpen" aria-expanded="false">말씀 읽기</button><button type="button" class="dn-b" id="dashTtsBtn">소리로 듣기</button><span id="dashAmenBox"></span></div>' +
          '<a class="dn-qtlink" href="https://sum.su.or.kr:8888/bible/today" target="_blank" rel="noopener">매일성경에서 오늘의 묵상 보기</a><div id="qtWeek"></div></div>' +
          '<div id="dashQtFull" hidden></div>';
        loadAmenState(me, qDate); loadQtWeek();
        var opened = false;
        function renderFullOnce() {
          var full = document.getElementById('dashQtFull'); if (!full || full.dataset.loaded) return;
          full.dataset.loaded = '1';
          full.innerHTML =
            '<div class="form-card qtc-card">' +
            (q.qt_bible_text ? '<div class="qtc-bible">' + bibleVersesHTML(q.qt_bible_text) + '</div>' : '') +
            (q.content ? '<div class="qtc-head">📝 묵상</div><div class="qtc-body">' + toParaHTML(q.content) + '</div>' : '') +
            (q.prayer ? '<div class="qtc-head">🙏 기도</div><div class="qtc-body">' + toParaHTML(q.prayer) + '</div>' : '') +
                        '</div>';
        }
        function openFull() { var full = document.getElementById('dashQtFull'); if (!full) return; renderFullOnce(); opened = true; full.hidden = false; label(); }
        function label() { var b = document.getElementById('dashQtOpen'); b.textContent = opened ? '말씀 접기' : '말씀 읽기'; b.setAttribute('aria-expanded', opened); }
        document.getElementById('dashQtOpen').onclick = function () {
          opened = !opened;
          var full = document.getElementById('dashQtFull');
          full.hidden = !opened;
          if (opened) { renderFullOnce(); full.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
          label();
        };
        // 🔊 오늘의 말씀 듣기 — 누르면 본문(묵상 전문)을 자동으로 펼치고 낭독
        (function () {
          var tb = document.getElementById('dashTtsBtn'); if (!tb) return;
          if (!(window.WPCTts && window.WPCTts.supported)) { tb.style.display = 'none'; return; }
          function plain(s) { if (!s) return ''; var d = document.createElement('div'); d.innerHTML = String(s); return (d.textContent || '').replace(/\s+/g, ' ').trim(); }
          var parts = [];
          if (q.title) parts.push(q.title);
          if (q.scripture) parts.push(q.scripture);
          if (q.qt_bible_text) parts.push(plain(q.qt_bible_text));
          if (q.content) parts.push(plain(q.content));
          if (q.prayer) parts.push(plain(q.prayer));
          var readText = parts.join('. ');
          var preText = [q.title || '', q.scripture || ''].filter(Boolean).join(' ');
          tb.onclick = function () {
            var starting = tb.textContent.indexOf('멈춤') < 0 && tb.textContent.indexOf('준비') < 0;
            if (starting) { openFull(); try { document.getElementById('dashQtFull').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {} }
            window.WPCTts.toggle(readText, tb, '소리로 듣기', { date: qDate, trackEl: document.getElementById('dashQtFull'), preText: preText });
          };
        })();
      })
      .catch(function () { el.innerHTML = '<p style="color:#c0392b;font-size:.88rem;">큐티를 불러오지 못했습니다.</p>'; });
  }
  // 이번 주에 아멘 한 날 (본인 것만)
  function loadQtWeek() {
    var el = document.getElementById('qtWeek'), uid = sbUser() && sbUser().id; if (!el || !uid) return;
    var n = new Date(), days = [];
    for (var i = 0; i < 7; i++) { var d = new Date(n.getFullYear(), n.getMonth(), n.getDate() - n.getDay() + i); days.push(d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())); }
    dashRest('qt_checks?select=check_date&user_id=eq.' + uid + '&check_date=gte.' + days[0] + '&check_date=lte.' + days[6]).then(function (rows) {
      var on = (rows || []).map(function (r) { return String(r.check_date).slice(0, 10); });
      el.innerHTML = '<div class="dn-week" role="group" aria-label="이번 주 큐티">' + days.map(function (d, i) { var y = on.indexOf(d) >= 0; return '<span>' + '일월화수목금토'.charAt(i) + '<i class="' + (y ? 'y' : '') + (d === todayStr() ? ' t' : '') + '" aria-label="' + (y ? '묵상함' : '아직') + '">' + (y ? '✓' : '') + '</i></span>'; }).join('') + '</div>';
    }).catch(function () { el.innerHTML = ''; });
  }
  function fetchAmenRank(t, ak, tok, url) {
    return fetch(url + '/rest/v1/rpc/qt_check_rank', {
      method: 'POST', headers: { apikey: ak, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_date: t })
    }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  var AMEN_MSG_FIRST = [
    '오늘 1번째 아멘을 하셨네요! 오늘 하루도 말씀 안에서 승리하세요! 🏆',
    '가장 먼저 아멘하셨어요! 오늘의 첫 열매가 되셨습니다 🌱',
    '1등으로 아멘! 부지런한 새벽이 복되다 하셨죠 ✨',
    '오늘의 첫 아멘의 주인공입니다! 은혜가 넘치는 하루 되세요 🙌'
  ];
  var AMEN_MSG_NEXT = [
    '오늘 {n}번째 아멘을 하셨네요! 축하합니다 🎉',
    '{n}번째로 함께해 주셨네요! 오늘도 은혜 충만하세요 🙏',
    '말씀과 함께한 {n}번째 발걸음이에요! 오늘 하루도 평안하세요 🌿',
    '{n}번째 아멘, 참 귀합니다! 늘 강건하시길 축복합니다 💚',
    '오늘 {n}번째로 큐티를 마치셨네요! 주님과 동행하는 하루 되세요 ✨'
  ];
  function pickAmenMessage(rank) {
    if (!rank) return '오늘의 큐티를 마치고 아멘 하셨습니다';   // ✓는 amenDoneHTML에서 붙임(중복 방지)
    var pool = rank === 1 ? AMEN_MSG_FIRST : AMEN_MSG_NEXT;
    var msg = pool[Math.floor(Math.random() * pool.length)];
    return msg.replace('{n}', rank);
  }
  function amenDoneHTML(rank) {
    return '<span class="qtc-amen-done">✓ ' + esc(pickAmenMessage(rank)) + '</span>';
  }
  function loadAmenState(me, t) {
    var box = document.getElementById('dashAmenBox'); if (!box) return;
    var uid = sbUser() && sbUser().id, tok = WPF.token();
    var url = window.SUPABASE_URL, ak = window.SUPABASE_ANON_KEY;
    if (!uid) { box.innerHTML = ''; return; }
    // 반드시 본인(user_id) 것만 조회 — 관리자는 RLS상 전체 qt_checks를 읽을 수 있어, 필터가 없으면
    // 다른 성도의 아멘이 잡혀 '내가 아멘한 것'처럼 잘못 표시된다.
    fetch(url + '/rest/v1/qt_checks?select=id&user_id=eq.' + uid + '&check_date=eq.' + t, { headers: { apikey: ak, Authorization: 'Bearer ' + tok } })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) {
        if (rows && rows.length) {
          box.innerHTML = amenDoneHTML(null);
          fetchAmenRank(t, ak, tok, url).then(function (rank) { if (rank) box.innerHTML = amenDoneHTML(rank); });
          return;
        }
        box.innerHTML = '<button type="button" class="dn-b" id="dashAmenChk">아멘, 묵상했습니다</button>';
        var chk = document.getElementById('dashAmenChk');
        if (chk) chk.onclick = function () {
          chk.disabled = true;
          fetch(url + '/rest/v1/qt_checks', {
            method: 'POST', headers: { apikey: ak, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
            body: JSON.stringify({ user_id: uid, check_date: t })
          }).then(function (r) {
            if (!r.ok && r.status !== 409) return r.text().then(function (txt) { throw new Error(txt); });
            box.innerHTML = amenDoneHTML(null); loadQtWeek(); loadQtProgress(me);
            fetchAmenRank(t, ak, tok, url).then(function (rank) { if (rank) box.innerHTML = amenDoneHTML(rank); });
          }).catch(function (e) {
            chk.disabled = false;
            var msg = (e && e.message) || '';
            if (/does not exist|42P01|schema cache|Could not find the table/i.test(msg)) {
              alert('저장에 실패했습니다 — Supabase에 qt_checks 테이블이 아직 없습니다.\n관리자는 supabase/qt_checks.sql 을 Supabase SQL Editor에서 1회 실행해 주세요.');
            } else {
              alert('저장에 실패했습니다: ' + (msg || '알 수 없는 오류') + '\n다시 시도해 주세요.');
            }
          });
        };
      })
      .catch(function () { box.innerHTML = ''; });
  }

  /* ================= 진행중인 교육 ================= */
  function fmtSize(n) { if (!n && n !== 0) return ''; if (n < 1024) return n + ' B'; if (n < 1048576) return (n / 1024).toFixed(0) + ' KB'; return (n / 1048576).toFixed(1) + ' MB'; }
  function eduLabel(r) { return esc(r.title) + (r.cohort ? ' · ' + esc(r.cohort) : '') + (r.class_name ? ' · ' + esc(r.class_name) : ''); }
  function loadMyEdu(me) {
    var el = document.getElementById('myEdu'); if (!el) return;
    var url = window.SUPABASE_URL, ak = window.SUPABASE_ANON_KEY, tok = (window.WPF && WPF.token && WPF.token());
    if (!url || !ak || !tok) return;
    var key = String(me.memberKey || ''); if (!key || /["*%_,\\]/.test(key)) { el.innerHTML = ''; return; }   // 교적 번호는 「이름|생년월일」 꼴
    var t = todayStr();
    fetch(url + '/rest/v1/edu_records?select=id,title,cohort,class_name,edu_date,end_date,teacher&edu_date=lte.' + t + '&participants=like.' + encodeURIComponent('*"' + key + '"*'), { headers: { apikey: ak, Authorization: 'Bearer ' + tok } })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) {
        var ongoing = (rows || []).filter(function (r) { return !r.end_date || r.end_date >= t; });
        if (!ongoing.length) { el.innerHTML = ''; return; }
        setV('edu', '진행 중 ' + ongoing.length);
        var box = '<div class="form-card" style="padding:16px 18px;"><h4>진행 중인 교육</h4>';
        el.innerHTML = box + ongoing.map(function (r) {
          return '<div class="my-edu-item" data-id="' + esc(r.id) + '" style="border:1px solid #e8edf3;border-radius:10px;padding:10px 12px;margin-bottom:8px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;cursor:pointer" class="my-edu-head">' +
            '<b style="font-size:.92rem">' + eduLabel(r) + '</b>' +
            '<span style="font-size:.78rem;color:#9aa5b1">' + esc(r.teacher || '') + ' ▾</span></div>' +
            '<div class="my-edu-body" hidden style="margin-top:8px;font-size:.83rem"></div></div>';
        }).join('') + '</div>';
        Array.prototype.forEach.call(el.querySelectorAll('.my-edu-item'), function (box2) {
          var head = box2.querySelector('.my-edu-head'), bodyEl = box2.querySelector('.my-edu-body');
          var loaded = false;
          head.onclick = function () {
            bodyEl.hidden = !bodyEl.hidden;
            if (!bodyEl.hidden && !loaded) { loaded = true; loadMyEduMaterials(box2.dataset.id, bodyEl, tok, url, ak); }
          };
        });
      })
      .catch(function () { el.innerHTML = ''; });
  }
  function loadMyEduMaterials(eduId, bodyEl, tok, url, ak) {
    bodyEl.innerHTML = '<p class="qt-loading">자료 불러오는 중…</p>';
    fetch(url + '/rest/v1/edu_materials?edu_id=eq.' + eduId + '&select=*&order=created_at.desc', { headers: { apikey: ak, Authorization: 'Bearer ' + tok } })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) {
        rows = rows || [];
        if (!rows.length) { bodyEl.innerHTML = '<p style="color:#9aa5b1">등록된 자료가 없습니다.</p>'; return; }
        bodyEl.innerHTML = rows.map(function (r) {
          return '<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-top:1px solid #f0f3f7">' +
            '<span>📎 ' + esc(r.title) + (r.size ? ' <span style="color:#9aa5b1;font-size:.76rem">· ' + fmtSize(r.size) + '</span>' : '') + '</span>' +
            '<a href="#" class="my-mat-dl" data-path="' + esc(r.path) + '" data-title="' + esc(r.title) + '" style="color:var(--accent,#1A3A2F)">다운로드</a></div>';
        }).join('');
        Array.prototype.forEach.call(bodyEl.querySelectorAll('.my-mat-dl'), function (a) {
          a.onclick = function (e) {
            e.preventDefault(); var old = a.textContent; a.textContent = '준비 중…';
            fetch(url + '/storage/v1/object/sign/edu_materials/' + a.dataset.path.split('/').map(encodeURIComponent).join('/'), {
              method: 'POST', headers: { apikey: ak, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 3600 })
            }).then(function (r) { return r.json(); }).then(function (d) {
              a.textContent = old;
              if (!d || !d.signedURL) { alert('다운로드 오류: ' + (d && d.message || '알 수 없는 오류')); return; }
              window.open(url + '/storage/v1' + d.signedURL + '&download=' + encodeURIComponent(a.dataset.title || ''), '_blank');
            }).catch(function (err) { a.textContent = old; alert('다운로드 오류: ' + err.message); });
          };
        });
      })
      .catch(function () { bodyEl.innerHTML = '<p style="color:#9aa5b1">자료를 불러오지 못했습니다.</p>'; });
  }

  /* ================= 헌금 ================= */
  function offeringsFromSupabase(me) {
    var url = window.SUPABASE_URL, ak = window.SUPABASE_ANON_KEY, tok = (window.WPF && WPF.token && WPF.token());
    var keys = [me.memberKey, me.spouseKey].filter(Boolean);
    if (!url || !ak || !tok || !keys.length) return Promise.reject(new Error('no-supabase'));
    var inlist = keys.map(function (k) { return '"' + encodeURIComponent(k) + '"'; }).join(',');
    var q = url + '/rest/v1/offerings?select=offer_date,category,service,giver,member_key,amount&member_key=in.(' + inlist + ')&order=offer_date.desc&limit=5000';
    return fetch(q, { headers: { apikey: ak, Authorization: 'Bearer ' + tok } })
      .then(function (r) { if (!r.ok) return r.text().then(function (t) { throw new Error(t || ('HTTP ' + r.status)); }); return r.json(); });
  }
  // 2026-12-26 재정부 장부로 2026년 1월 4일 주일부터 모두 채움. 그 전 해는 아직 없음을 알린다
  var OFFERING_START_NOTE = '<p class="off-start-note" style="background:#fff8e8;border:1px solid #f0d98c;color:#7a5a12;padding:9px 12px;border-radius:8px;font-size:.84rem;line-height:1.55;margin:0 0 14px;">' +
    'ℹ️ 헌금 내역은 <b>2026년 1월 4일</b> 주일부터 들어 있습니다. 그 전에 드린 헌금은 아직 보이지 않습니다. 다른 점이 있으면 담임목사님께 말씀해 주세요.</p>';
  // 헌금이 안 보이는 분: 그 자리에서 문의하기 (2026-12-29 목사님). 교회 메시지 창을 열어 줄 뿐, 저절로 보내지 않는다
  function offerAsk(el, text) {
    el.innerHTML = '<p>' + text + '</p><p>드린 헌금이 있는데 보이지 않으면 문의해 주세요.</p><div class="dn-acts"><button type="button" class="dn-b on off-ask">문의하기</button></div>';
    bindOfferAsk(el);
  }
  function bindOfferAsk(el) { var b = el.querySelector('.off-ask'); if (b) b.onclick = function () { openMsg('일반', '나의 헌금 내역을 확인해 주세요.\n(보이지 않거나 다른 점을 적어 주세요) '); }; }
  // 기부금영수증: js/config.js 의 TAX_APPLY_OPEN 한 값으로 행정·내 정보 화면과 함께 켜지고 꺼진다
  function taxNote() {
    return window.TAX_APPLY_OPEN === true
      ? '<div class="dn-say">연말정산용 기부금영수증을 홈페이지에서 신청하실 수 있습니다.<div class="dn-acts"><a class="dn-b on" href="admin.html#tax">기부금영수증 신청하기</a></div></div>'
      : '<p class="dn-say">연말정산용 기부금영수증은 재정부로 문의 바랍니다.</p>';
  }
  function loadOfferings(me) {
    var el = document.getElementById('offeringList'); if (!el) return;
    function draw(list, spouse) {
      if (!list.length) { offerAsk(el, '조회된 헌금 내역이 없습니다.'); el.insertAdjacentHTML('beforeend', OFFERING_START_NOTE); return; }
      renderWithFilter(el, list, { spouse: spouse || '' }, me);
    }
    offeringsFromSupabase(me).then(function (rows) {
      draw((rows || []).map(function (o) {
        return { date: o.offer_date, account: o.category || '', service: o.service || '', amount: o.amount, giver: o.giver || '',
                 who: (me.spouseKey && String(o.member_key) === String(me.spouseKey)) ? 'spouse' : 'self' };
      }), me.spouse);
    }).catch(function () {
      WPF.call('myOfferings').then(function (r) { draw(r.offerings || [], r.spouse); })
        .catch(function () { offerAsk(el, '헌금 내역을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.'); });
    });
  }
  function fmtDate(d) { return String(d == null ? '' : d).slice(0, 10); }
  function whoOf(o, selfName, spouseName) {
    if (o.giver) {
      if (spouseName && o.giver === spouseName) return 'spouse';
      if (selfName && o.giver === selfName) return 'self';
    }
    if (o.who === 'self' || o.who === 'spouse') return o.who;
    return 'self';
  }
  // 해 고르기 + 합산·본인·배우자 고르기 + 달별 막대(누르면 그 달 금액) + 항목별 + 날짜별
  function renderWithFilter(el, list, r, me) {
    var self = me.memberName || '본인', sp = r.spouse || '';
    var years = []; list.forEach(function (o) { var y = fmtDate(o.date).slice(0, 4); if (y && years.indexOf(y) < 0) years.push(y); }); years.sort().reverse();
    var both = !!sp && ['self', 'spouse'].every(function (w) { return list.some(function (o) { return whoOf(o, self, sp) === w; }); });
    var S = { y: years[0], w: 'all', m: -1, days: false };
    function chips(k, arr) { return arr.length > 1 ? '<div class="dn-chips">' + arr.map(function (a) { return '<button type="button" data-' + k + '="' + esc(a[0]) + '" aria-pressed="' + (S[k] === a[0]) + '">' + esc(a[1]) + '</button>'; }).join('') + '</div>' : ''; }
    function sum(a) { return a.reduce(function (s, o) { return s + (Number(o.amount) || 0); }, 0); }
    function byAcc(a) { var m = {}; a.forEach(function (o) { var k = o.account || '기타'; (m[k] = m[k] || []).push(o); }); return Object.keys(m).map(function (k) { return { name: k, n: m[k].length, sum: sum(m[k]) }; }).sort(function (x, y) { return y.sum - x.sum; }); }
    function draw() {
      var L = list.filter(function (o) { return fmtDate(o.date).slice(0, 4) === S.y && (S.w === 'all' || whoOf(o, self, sp) === S.w); });
      var M = []; for (var i = 0; i < 12; i++) M.push(L.filter(function (o) { return +fmtDate(o.date).slice(5, 7) === i + 1; }));
      var T = M.map(sum), max = Math.max.apply(null, T.concat(1));
      if (S.m < 0 || !M[S.m].length) { S.m = 0; T.forEach(function (t, i) { if (t) S.m = i; }); }
      var acc = byAcc(M[S.m]), hasG = L.some(function (o) { return o.giver && o.giver !== self; }), hasS = L.some(function (o) { return o.service; });
      el.innerHTML = chips('y', years.map(function (y) { return [y, y + '년']; })) + (both ? chips('w', [['all', '합산'], ['self', self], ['spouse', sp]]) : '') +
        '<div class="dn-sum">' + won(sum(L)) + '원 <small>' + S.y + '년 · ' + L.length + '번' + (sp && S.w === 'all' ? ' · 배우자 ' + esc(honor(sp)) + '과 합산' : '') + '</small></div>' +
        '<div class="dn-bars">' + T.map(function (t, i) { return '<button type="button" data-m="' + i + '" aria-pressed="' + (i === S.m) + '" aria-label="' + (i + 1) + '월 ' + won(t) + '원"><i style="height:' + (t ? Math.max(3, t / max * 100) : 0) + 'px"></i>' + (i + 1) + '</button>'; }).join('') + '</div>' +
        '<div class="dn-mline" role="status"><b>' + (S.m + 1) + '월 ' + won(T[S.m]) + '원</b><small>' + (acc.map(function (a) { return esc(a.name) + ' ' + won(a.sum) + '원'; }).join(', ') || '드린 헌금이 없습니다') + '</small></div><p class="dn-hint">막대를 누르시면 그 달 금액이 나옵니다.</p>' +
        byAcc(L).map(function (a) { return li(esc(a.name), a.n + '번', won(a.sum) + '원'); }).join('') +
        '<div class="dn-acts"><button type="button" class="dn-b" data-days="1" aria-expanded="' + S.days + '">' + (S.days ? '날짜별 내역 접기' : '날짜별로 보기') + '</button><button type="button" class="dn-b off-ask">문의하기</button></div>' +
        (S.days ? '<div class="dn-days"><table><thead><tr><th>날짜</th>' + (hasG ? '<th>드린 분</th>' : '') + '<th>항목</th>' + (hasS ? '<th>예배</th>' : '') + '<th class="r">금액</th></tr></thead><tbody>' +
          L.slice().sort(function (a, b) { return fmtDate(b.date).localeCompare(fmtDate(a.date)); }).map(function (o) { return '<tr><td>' + esc(+fmtDate(o.date).slice(5, 7) + '/' + +fmtDate(o.date).slice(8, 10)) + '</td>' + (hasG ? '<td>' + esc(o.giver || '') + '</td>' : '') + '<td>' + esc(o.account || '') + '</td>' + (hasS ? '<td>' + esc(o.service || '') + '</td>' : '') + '<td class="r">' + won(o.amount) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '') +
        taxNote() + '<p class="dn-hint">본인과 배우자에게만 보입니다.</p>' + OFFERING_START_NOTE;
      ['y', 'w', 'm'].forEach(function (k) { Array.prototype.forEach.call(el.querySelectorAll('[data-' + k + ']'), function (b) { b.onclick = function () { var v = b.dataset[k]; S[k] = k === 'm' ? +v : v; if (k !== 'm') S.m = -1; draw(); var f = el.querySelector('[data-' + k + '="' + v + '"]'); if (f) f.focus(); }; }); });
      el.querySelector('[data-days]').onclick = function () { S.days = !S.days; draw(); el.querySelector('[data-days]').focus(); };
      bindOfferAsk(el);
    }
    draw();
  }

  /* ================= 내 교적 (2026-10-07) =================
     본인 교적 한 줄만(rpc my_gyojeok). 특이사항·심방 같은 목회용 메모는 DB 가 아예 돌려주지 않는다.
     잘못된 곳은 [고칠 곳 알리기] → '교회에 메시지 보내기' 창(교적 수정 요청)으로. */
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
  function loadMyGyojeok() {
    var box = document.getElementById('myGyojeok'); if (!box) return;
    dashRest('rpc/my_gyojeok', 'POST', {}).then(function (rows) {
      var g = rows && rows[0];
      if (!g) { box.innerHTML = '<p>교적과 이어진 정보가 없습니다.</p><div class="dn-acts"><button type="button" class="dn-b" id="gjFixBtn">문의하기</button></div>'; box.querySelector('#gjFixBtn').onclick = function () { openMsg('교적수정'); }; return; }
      function d(v) { return v ? String(v).slice(0, 10).replace(/-/g, '. ') : ''; }
      var bap = g.baptized
        ? ('세례' + (g.baptism_date ? ' · ' + d(g.baptism_date) : (g.baptism_note ? ' · ' + g.baptism_note : '')) + (g.baptism_church ? ' · ' + g.baptism_church : ''))
        : (g.baptized === false ? '미세례' : (g.baptism_note || ''));
      var rows2 = [
        ['이름', g.name],
        ['생년월일', g.birth ? d(g.birth) + (g.birth_lunar ? ' (음력)' : ' (양력)') : ''],
        ['성별', g.sex],
        ['직분', g.role],
        ['신급', g.grade],
        ['구역', g.groups],
        ['구역 직분', g.district_role],
        ['기관 직책', g.org_role],
        ['휴대폰', g.phone],
        ['집 전화', g.home_phone],
        ['주소', g.address],
        ['직장 주소', g.work_address],
        ['직장 전화', g.work_phone],
        ['세례', bap],
        ['임직일', d(g.ordination_date)],
        ['등록일', d(g.reg_date)],
        ['직전 교회', g.prev_church],
        ['세대주 · 관계', [g.head, g.relation].filter(Boolean).join(' · ')]
      ];
      box.innerHTML = '<div class="form-card" style="padding:16px 18px;">' +
        '<h3 style="margin:0 0 4px;color:var(--accent,#1A3A2F);font-size:1rem">📋 내 교적</h3>' +
        '<p style="color:var(--ink-soft);font-size:.82rem;margin:0 0 12px">교회 교적부에 적힌 내용입니다. 잘못된 곳이 있으면 아래 단추로 알려 주세요.</p>' +
        '<table class="my-gj"><tbody>' + rows2.map(function (r) {
          var v = (r[1] == null ? '' : String(r[1])).trim();
          return '<tr><th>' + esc(r[0]) + '</th><td>' + (v ? esc(v) : '<span class="my-gj-empty">비어 있음</span>') + '</td></tr>';
        }).join('') + '</tbody></table>' +
        '<p style="margin:14px 0 0"><button type="button" class="btn btn-solid" id="gjFixBtn" style="padding:9px 18px">✏ 고칠 곳 알리기</button></p>' +
        '</div>';
      box.querySelector('#gjFixBtn').onclick = function () {
        if (window.SiteMessage) window.SiteMessage.open({ kind: '교적수정' });
      };
    }).catch(function () { box.innerHTML = '<p>교적을 불러오지 못했습니다.</p>'; });
  }

  /* ================= 교회 서류 발급 신청 (2026-12-12 목사님) =================
     고유번호증·소속증명서 — 교적 인증된 정회원이 발행 사유를 적어 신청 → 목사님(최고 운영자)이 승인 →
     승인 후 7일 안에 2번까지 내려받기. 내려받는 그림에는 '○○○ 님 · 용도 · 발급일'이 옅게 찍힌다(다른 데 돌려 쓰지 못하게).
     DB 규칙·함수: supabase/doc_requests_20261212.sql. 새 신청 텔레그램 알림: tools/login_watch.py check_doc_requests. */
  function drq(path, data) {
    var url = window.SUPABASE_URL, ak = window.SUPABASE_ANON_KEY, tok = window.WPF && WPF.token();
    if (!url || !ak || !tok) return Promise.reject(new Error('로그인이 필요합니다'));
    return fetch(url.replace(/\/$/, '') + '/rest/v1/rpc/' + path, {
      method: 'POST', headers: { apikey: ak, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(data || {})
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = t; }
        if (!r.ok) throw new Error((j && j.message) || ('HTTP ' + r.status));
        return j;
      });
    });
  }
  function drDay(t) { var x = new Date(t); return isNaN(x) ? '' : x.getFullYear() + '. ' + (x.getMonth() + 1) + '. ' + x.getDate(); }
  function drWhen(t) { var x = new Date(t); return isNaN(x) ? '' : (x.getMonth() + 1) + '/' + x.getDate() + ' ' + ('0' + x.getHours()).slice(-2) + ':' + ('0' + x.getMinutes()).slice(-2); }
  var DR_BADGE = { '대기': ['#fff6e0', '#8a5a00', '⏳ 승인 기다리는 중'], '승인': ['#e6f4ec', '#1d6b4a', '✅ 승인됨'], '거절': ['#fdecea', '#922b21', '거절됨'], '취소': ['#f0f3f7', '#7a8696', '취소함'] };
  function drBadge(st) { var b = DR_BADGE[st] || DR_BADGE['취소']; return '<span style="display:inline-block;background:' + b[0] + ';color:' + b[1] + ';border-radius:999px;padding:2px 10px;font-size:.78rem;font-weight:700;white-space:nowrap">' + b[2] + '</span>'; }

  function loadDocReq() {
    var box = document.getElementById('docReq'); if (!box) return;
    Promise.all([drq('doc_req_catalog'), drq('doc_req_mine')]).then(function (res) {
      var cat = res[0] || [], mine = res[1] || [];
      
      var html = '<div class="form-card" style="padding:16px 18px"><h3 style="margin:0 0 6px;font-size:1rem;color:var(--accent,#1A3A2F)">📑 교회 서류 발급 신청</h3>' +
        '<p style="margin:0 0 12px;font-size:.86rem;color:#5a6b82;line-height:1.6">고유번호증·소속증명서가 필요하시면 어디에 쓰실지 적어 신청해 주세요. 담임목사님이 확인하고 승인하시면 <b>승인 후 7일 안에 2번까지</b> 「내가 발급받은 문서」에서 내려받으실 수 있습니다. 내려받은 서류에는 신청하신 분 이름·용도·발급일이 옅게 찍힙니다.</p>';
      if (!cat.length) html += '<p>지금은 신청할 수 있는 서류가 없습니다.</p>';
      if (cat.length) {
        html += '<div style="display:grid;gap:8px;background:#f7f9f6;border:1px solid #e3e8e1;border-radius:10px;padding:12px">' +
          '<label style="font-size:.86rem;font-weight:700">서류<select id="drDoc" style="display:block;width:100%;margin-top:4px;font:inherit;font-size:.95rem;border:1px solid #dde3ec;border-radius:8px;padding:8px 10px;background:#fff">' +
          cat.map(function (c) { return '<option value="' + esc(c.doc_key) + '">' + esc(c.name) + (c.issued ? ' (발급 ' + esc(String(c.issued).slice(0, 10)) + ')' : '') + '</option>'; }).join('') + '</select></label>' +
          '<label style="font-size:.86rem;font-weight:700">발행 사유 <span style="font-weight:400;color:#7a8696">(어디에 내실지)</span><textarea id="drWhy" rows="2" maxlength="300" placeholder="예: 회사 연말정산 기부금 공제 서류로 제출" style="display:block;width:100%;margin-top:4px;font:inherit;font-size:.95rem;border:1px solid #dde3ec;border-radius:8px;padding:8px 10px;resize:vertical"></textarea></label>' +
          '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button type="button" class="btn btn-solid" id="drSend" style="padding:9px 18px">신청하기</button><span id="drMsg" style="font-size:.85rem;color:#5a6b82"></span></div></div>';
      }
      drawMine(mine);
      box.innerHTML = html + '</div>';
      var send = document.getElementById('drSend');
      if (send) send.onclick = function () {
        var why = (document.getElementById('drWhy').value || '').trim(), msg = document.getElementById('drMsg');
        if (why.length < 4) { msg.style.color = '#c0392b'; msg.textContent = '발행 사유를 적어 주세요.'; return; }
        send.disabled = true; msg.style.color = '#5a6b82'; msg.textContent = '보내는 중…';
        drq('doc_req_apply', { p_doc_key: document.getElementById('drDoc').value, p_purpose: why }).then(function () {
          alert('신청했습니다. 담임목사님이 확인하시면 「내가 발급받은 문서」에 [내려받기] 단추가 생깁니다.'); loadDocReq();
        }, function (e) { send.disabled = false; msg.style.color = '#c0392b'; msg.textContent = e.message; });
      };
    }).catch(function () {
      box.innerHTML = '<p>서류 신청 칸을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>';
      var m = document.getElementById('myReqs'); if (m) m.innerHTML = '<p>신청 내역을 불러오지 못했습니다.</p>';
    });
  }

  // 내 신청: 어디까지 갔는지는 「신청 내역」에, 받을 수 있는 서류는 「내가 발급받은 문서」 맨 위에
  var DOCN = { file: 0, take: 0 };
  function docCount(k, n) { DOCN[k] = n; setV('docs', DOCN.take ? '받을 것 ' + DOCN.take : DOCN.file ? DOCN.file + '건' : '', !!DOCN.take); }
  function drawMine(mine) {
    var live = function (r) { return r.status === '승인' && r.expires_at && new Date(r.expires_at) > new Date() && r.takes_left > 0; };
    var take = document.getElementById('docTake'), list = document.getElementById('myReqs'), L = mine.filter(live), W = mine.filter(function (r) { return r.status === '대기'; }).length;
    docCount('take', L.length); setV('myreq', W ? '진행 중 ' + W : '');
    if (take) take.innerHTML = L.map(function (r) { return li(esc(r.doc_name), drDay(r.expires_at) + '까지 ' + r.takes_left + '번 받을 수 있습니다', '<button type="button" class="dn-b on dr-take" data-id="' + r.id + '">내려받기</button>'); }).join('');
    if (list) list.innerHTML = mine.map(function (r) {
      var sub = '용도: ' + esc(r.purpose) + '<br>신청 ' + drDay(r.created_at);
      if (r.status === '승인') sub += '<br>' + (live(r) ? '「내가 발급받은 문서」에서 내려받으세요' : (r.takes_left > 0 ? '받을 수 있는 기간이 지났습니다' : '2번 모두 받으셨습니다') + ' (필요하면 다시 신청)');
      if (r.status === '거절' && r.decide_note) sub += '<br>까닭: ' + esc(r.decide_note);
      return li(esc(r.doc_name) + ' ' + drBadge(r.status), sub, r.status === '대기' ? '<button type="button" class="dn-b dr-cancel" data-id="' + r.id + '">신청 취소</button>' : '');
    }).join('') || '<p>신청한 서류가 없습니다.</p>';
    if (list) Array.prototype.forEach.call(list.querySelectorAll('.dr-cancel'), function (b) {
      b.onclick = function () { if (!confirm('이 신청을 취소할까요?')) return; drq('doc_req_cancel', { p_id: +b.dataset.id }).then(loadDocReq, function (e) { alert(e.message); }); };
    });
    if (take) Array.prototype.forEach.call(take.querySelectorAll('.dr-take'), function (b) {
      b.onclick = function () {
        if (!confirm('내려받으면 남은 횟수가 하나 줄어듭니다. 지금 받을까요?')) return;
        var t = b.textContent; b.disabled = true; b.textContent = '준비 중…';
        docReqDownload(+b.dataset.id).then(function () { setTimeout(loadDocReq, 800); }, function (e) { b.disabled = false; b.textContent = t; alert('받지 못했습니다: ' + e.message); });
      };
    });
  }

  /* 내려받기: 횟수 하나 쓰기 → 2분짜리 허락으로 1분짜리 열람 주소 → 그림이면 글씨를 찍어 저장 */
  function docReqDownload(id) {
    var url = window.SUPABASE_URL.replace(/\/$/, ''), ak = window.SUPABASE_ANON_KEY;
    return drq('doc_req_take', { p_id: id }).then(function (info) {
      return fetch(url + '/storage/v1/object/sign/church-docs/' + info.file_key.split('/').map(encodeURIComponent).join('/'), {
        method: 'POST', headers: { apikey: ak, Authorization: 'Bearer ' + WPF.token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 60 })
      }).then(function (x) { return x.json(); }).then(function (sg) {
        if (!sg || !sg.signedURL) throw new Error((sg && sg.message) || '파일 주소를 받지 못했습니다');
        return fetch(url + '/storage/v1' + sg.signedURL);
      }).then(function (r) { if (!r.ok) throw new Error('파일을 받지 못했습니다(HTTP ' + r.status + ')'); return r.blob(); })
        .then(function (blob) {
          var today = new Date(), ymd = today.getFullYear() + ('0' + (today.getMonth() + 1)).slice(-2) + ('0' + today.getDate()).slice(-2);
          var base = (info.doc_name || '교회서류').replace(/\s+/g, '') + '_노진교회_' + ymd;
          var mime = info.mime || blob.type || '';
          if (!/^image\//.test(mime)) return drSave(blob, base + (/pdf/.test(mime) ? '.pdf' : ''));   // PDF 는 그대로(글씨 못 찍음)
          return drStamp(blob, info, today).then(function (b2) { return drSave(b2, base + '.jpg'); });
        });
    });
  }
  function drSave(blob, name) {
    var a = document.createElement('a'), u = URL.createObjectURL(blob);
    a.href = u; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 4000);
  }
  function drStamp(blob, info, today) {
    return new Promise(function (ok, no) {
      var img = new Image(), u = URL.createObjectURL(blob);
      img.onload = function () {
        var W = img.naturalWidth, H = img.naturalHeight, c = document.createElement('canvas'); c.width = W; c.height = H;
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(img, 0, 0);
        var day = today.getFullYear() + '. ' + (today.getMonth() + 1) + '. ' + today.getDate() + '.';
        var line = (info.who ? info.who + ' 님 제출용' : '제출용') + ' · ' + (info.purpose || '').slice(0, 40) + ' · ' + day + ' 노진교회 발급';
        // 옅은 비스듬한 글씨를 고르게
        var fs = Math.max(14, Math.round(Math.min(W, H) / 34));
        g.save(); g.translate(W / 2, H / 2); g.rotate(-Math.PI / 7);
        g.font = '700 ' + fs + 'px "Noto Sans KR", "Malgun Gothic", sans-serif'; g.fillStyle = 'rgba(26,58,47,0.13)'; g.textAlign = 'center';
        var step = fs * 5.2, span = Math.hypot(W, H);
        for (var y = -span / 2; y < span / 2; y += step) g.fillText(line, (Math.round(y / step) % 2) * fs * 6, y);
        g.restore();
        // 아래 띠에 또렷하게 한 줄
        var bs = Math.max(13, Math.round(W / 60)), bh = Math.round(bs * 2.1);
        g.fillStyle = 'rgba(255,255,255,0.88)'; g.fillRect(0, H - bh, W, bh);
        g.font = '500 ' + bs + 'px "Noto Sans KR", "Malgun Gothic", sans-serif'; g.fillStyle = '#1A3A2F'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(line, W / 2, H - bh / 2, W - bs * 2);
        URL.revokeObjectURL(u);
        c.toBlob(function (b) { b ? ok(b) : no(new Error('그림을 만들지 못했습니다')); }, 'image/jpeg', 0.92);
      };
      img.onerror = function () { URL.revokeObjectURL(u); no(new Error('그림 파일을 읽지 못했습니다')); };
      img.src = u;
    });
  }

  /* 최고 운영자(목사님)만: 들어온 신청을 보고 승인·거절 */
  function loadDocReqOwner() {
    var box = document.getElementById('docReqOwner'); if (!box) return;
    drq('am_owner').then(function (ok) {
      if (ok !== true) { box.innerHTML = ''; return; }
      return drq('doc_req_list').then(function (rows) {
        rows = rows || [];
        var wait = rows.filter(function (r) { return r.status === '대기'; }), done = rows.filter(function (r) { return r.status !== '대기'; });
        setV('docown', wait.length ? '대기 ' + wait.length : rows.length ? '대기 없음' : '', !!wait.length);
        if (!rows.length) { box.innerHTML = '<p>들어온 신청이 없습니다.</p>'; return; }
        function who(r) { return esc(r.member_name || r.name || '(이름 없음)') + (r.role ? ' <span style="color:#7a8696;font-size:.8rem">' + esc(r.role) + '</span>' : ''); }
        var html = '<div class="form-card" style="padding:16px 18px;' + (wait.length ? 'border:2px solid #d9a441;' : '') + '"><h3 style="margin:0 0 6px;font-size:1rem;color:var(--accent,#1A3A2F)">📥 서류 발급 신청' + (wait.length ? ' <span style="background:#c0392b;color:#fff;border-radius:999px;padding:1px 9px;font-size:.8rem">' + wait.length + '</span>' : '') + '</h3>' +
          '<p style="margin:0 0 10px;font-size:.84rem;color:#5a6b82">승인하시면 그분이 7일 안에 2번까지 내려받습니다. 받은 서류에는 이름·용도·발급일이 찍힙니다.</p>';
        html += wait.length ? wait.map(function (r) {
          return '<div style="padding:10px 0;border-top:1px solid #f0f3f7"><div><b>' + who(r) + '</b> — ' + esc(r.doc_name) + ' <span style="color:#9aa5b1;font-size:.78rem">' + esc(drWhen(r.created_at)) + '</span></div>' +
            '<div style="font-size:.88rem;margin:4px 0 8px;background:#f7f9f6;border-radius:8px;padding:7px 10px">용도: ' + esc(r.purpose) + '</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-solid dro-ok" data-id="' + r.id + '" data-name="' + esc(r.member_name || r.name) + '" style="padding:6px 16px;font-size:.86rem">승인</button>' +
            '<button type="button" class="btn btn-line dro-no" data-id="' + r.id + '" data-name="' + esc(r.member_name || r.name) + '" style="padding:6px 14px;font-size:.86rem;color:#c0392b">거절</button></div></div>';
        }).join('') : '<p style="margin:0;color:#9aa5b1;font-size:.88rem">기다리는 신청이 없습니다.</p>';
        if (done.length) html += '<details style="margin-top:10px"><summary style="cursor:pointer;font-size:.86rem;color:#5a6b82">지난 신청 ' + done.length + '건</summary>' +
          done.map(function (r) {
            return '<div style="font-size:.82rem;color:#5a6b82;padding:5px 0;border-top:1px solid #f4f6f9">' + esc(drWhen(r.created_at)) + ' · <b>' + esc(r.member_name || r.name) + '</b> · ' + esc(r.doc_name) + ' · ' + drBadge(r.status) +
              (r.status === '승인' ? ' 받은 횟수 ' + r.takes + '/' + r.max_takes : '') + '<div style="color:#9aa5b1">용도: ' + esc(r.purpose) + (r.decide_note ? ' · 메모: ' + esc(r.decide_note) : '') + '</div></div>';
          }).join('') + '</details>';
        box.innerHTML = html + '</div>';
        Array.prototype.forEach.call(box.querySelectorAll('.dro-ok'), function (b) {
          b.onclick = function () {
            if (!confirm(b.dataset.name + '님의 신청을 승인할까요? (7일 안에 2번 내려받을 수 있게 됩니다)')) return;
            drq('doc_req_decide', { p_id: +b.dataset.id, p_ok: true }).then(refreshOwner, function (e) { alert('승인하지 못했습니다: ' + e.message); });
          };
        });
        Array.prototype.forEach.call(box.querySelectorAll('.dro-no'), function (b) {
          b.onclick = function () {
            var why = prompt(b.dataset.name + '님께 보일 거절 까닭을 적어 주세요(비워도 됩니다).', '');
            if (why === null) return;
            drq('doc_req_decide', { p_id: +b.dataset.id, p_ok: false, p_note: why }).then(refreshOwner, function (e) { alert('거절하지 못했습니다: ' + e.message); });
          };
        });
      });
    }).catch(function () { box.innerHTML = '<p>불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>'; });
  }

  /* ================= 받은 메시지 (최고 운영자만, 2026-10-07) =================
     [확인하였습니다]를 누르면 보낸 분의 '내가 보낸 메시지'에 그 표시가 뜬다. */
  function loadOwnerMessages() {
    var box = document.getElementById('ownerMessages'); if (!box) return;
    dashRest('rpc/am_owner', 'POST', {}).then(function (ok) {
      if (ok !== true) return;
      return dashRest('site_messages?select=id,sender_name,kind,body,created_at,checked_at&order=created_at.desc&limit=60').then(function (rows) {
        rows = rows || [];
        var open = rows.filter(function (m) { return !m.checked_at; });
        var done = rows.filter(function (m) { return m.checked_at; }).slice(0, 15);
        setV('msg', open.length ? '새 글 ' + open.length : rows.length ? '모두 확인' : '', !!open.length);
        function when(t) { var x = new Date(t); return isNaN(x) ? '' : (x.getMonth() + 1) + '월 ' + x.getDate() + '일 ' + ('0' + x.getHours()).slice(-2) + ':' + ('0' + x.getMinutes()).slice(-2); }
        function item(m) {
          return '<div class="om-item' + (m.checked_at ? ' done' : '') + '">' +
            '<div class="om-top"><b>' + esc(m.sender_name || '') + '</b>' +
            '<span class="om-kind' + (m.kind === '교적수정' ? ' gj' : '') + '">' + (m.kind === '교적수정' ? '교적 수정 요청' : '일반 문의') + '</span>' +
            '<span class="om-when">' + esc(when(m.created_at)) + '</span></div>' +
            '<div class="om-body">' + esc(m.body) + '</div>' +
            (m.checked_at
              ? '<div class="om-state">✓ 확인하였습니다 · ' + esc(when(m.checked_at)) + '</div>'
              : '<button type="button" class="btn btn-solid om-ok" data-id="' + m.id + '">확인하였습니다</button>') +
            '</div>';
        }
        box.innerHTML = '<div class="form-card" style="padding:16px 18px;border:1px solid ' + (open.length ? '#e9c46a' : '#e3e7ee') + '">' +
          '<h3 style="margin:0 0 4px;color:var(--accent,#1A3A2F);font-size:1rem">✉ 받은 메시지' + (open.length ? ' <span class="om-badge">' + open.length + '</span>' : '') + '</h3>' +
          '<p style="color:var(--ink-soft);font-size:.82rem;margin:0 0 12px">성도님들이 보낸 메시지입니다. [확인하였습니다]를 누르면 보낸 분 화면에 그대로 표시됩니다.</p>' +
          (open.length ? open.map(item).join('') : '<p style="color:#9aa5b1;font-size:.88rem;margin:0 0 6px">새 메시지가 없습니다.</p>') +
          (done.length ? '<details class="om-done"><summary>확인한 메시지 ' + done.length + '건</summary>' + done.map(item).join('') + '</details>' : '') +
          '</div>';
        Array.prototype.forEach.call(box.querySelectorAll('.om-ok'), function (b) {
          b.onclick = function () {
            b.disabled = true; b.textContent = '저장 중…';
            dashRest('site_messages?id=eq.' + b.dataset.id, 'PATCH', { checked_at: new Date().toISOString() })
              .then(refreshOwner)
              .catch(function () { b.disabled = false; b.textContent = '다시 시도'; });
          };
        });
      });
    }).catch(function () { box.innerHTML = '<p>불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>'; });
  }

  /* ================= 가계도 ================= */
  function loadFamily(me) {
    var el = document.getElementById('familyTree'); if (!el) return;
    if (!(window.WPF && WPF.call)) return;
    WPF.call('myFamily').then(function (r) {
      var ms = (r && r.members) || [];
      if (!ms.length) { el.innerHTML = ''; return; }
      el.innerHTML = renderFamilyTree(ms, me);
    }).catch(function () { el.innerHTML = ''; });
  }
  function renderFamilyTree(ms, me) {
    var myKeys = [me.memberKey, me.spouseKey].filter(Boolean).map(String);
    function bday(m) { var bd = (String(m.member_key || '').split('|')[1]) || ''; if (bd.length === 8) return bd.slice(0, 4) + '-' + bd.slice(4, 6) + '-' + bd.slice(6, 8); return String(m.birth || '').slice(0, 10); }
    function headOf(m) { return m.head || m.name; }
    var heads = {}, order = [];
    ms.forEach(function (m) { var h = headOf(m); if (!heads[h]) { heads[h] = []; order.push(h); } heads[h].push(m); });
    var myHead = (function () { for (var i = 0; i < ms.length; i++) if (myKeys.indexOf(String(ms[i].member_key)) >= 0) return headOf(ms[i]); return order[0]; })();
    order.sort(function (a, b) { return (b === myHead ? 0 : 1) - (a === myHead ? 0 : 1) || a.localeCompare(b, 'ko'); });
    function isMine(m) { return myKeys.indexOf(String(m.member_key)) >= 0; }
    function person(m, kind) {
      var mine = isMine(m);
      var icon = kind === 'head' ? '⌂ ' : (kind === 'spouse' ? '💑 ' : '');
      return '<span style="display:inline-flex;align-items:center;gap:5px">' + icon +
        '<b style="' + (mine ? 'color:#1e874b' : (kind === 'head' ? 'color:var(--accent,#1A3A2F)' : '')) + '">' + esc(m.name) + '</b>' +
        (mine ? '<span style="font-size:.7rem;background:#e8f6ee;color:#1e874b;border-radius:999px;padding:1px 7px">나</span>' : '') +
        '<span style="font-size:.74rem;color:#7b8794">' + esc(kind === 'head' ? '세대주' : (m.relation || (kind === 'spouse' ? '배우자' : ''))) + (bday(m) ? ' · ' + esc(bday(m)) : '') + '</span></span>';
    }
    function household(h) {
      var fam = heads[h];
      var head = null, spouse = null;
      for (var i = 0; i < fam.length; i++) if (fam[i].name === h) { head = fam[i]; break; }
      for (var j = 0; j < fam.length; j++) { var f = fam[j]; if (f !== head && (f.relation === '배우자' || (head && f.member_key && f.member_key === head.spouse_key))) { spouse = f; break; } }
      var others = fam.filter(function (m) { return m !== head && m !== spouse; }).sort(function (a, b) { return bday(a).localeCompare(bday(b)); });
      var origin = head && head.origin_head ? head.origin_head : '';
      var isMy = (h === myHead);
      return '<div style="border:1px solid ' + (isMy ? '#bfe3cd' : '#e8edf3') + ';border-radius:12px;padding:12px 14px;margin-bottom:10px;background:' + (isMy ? '#f4fbf6' : '#fff') + '">' +
        (origin ? '<div style="font-size:.76rem;color:#9aa5b1;margin-bottom:5px">↑ ' + esc(origin) + '님 가정에서 분가</div>' : '') +
        '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">' + (head ? person(head, 'head') : '') + (spouse ? '<span style="color:#cdd5e1">—</span>' + person(spouse, 'spouse') : '') + '</div>' +
        others.map(function (m) { return '<div style="padding:4px 0 4px 18px;color:#cbd5e1">└ ' + person(m, 'child') + '</div>'; }).join('') +
        '</div>';
    }
    return '<div class="form-card" style="padding:16px 18px;"><h3 style="margin:0 0 4px;color:var(--accent,#1A3A2F);font-size:1rem">👪 우리 가족 가계도</h3>' +
      '<p style="color:var(--ink-soft);font-size:.82rem;margin:0 0 12px">교적에 등록된 우리 가족 관계입니다. (변경은 교회 사무실·관리자에게 문의)</p>' +
      order.map(household).join('') + '</div>';
  }

  /* ================= QT 진행표 (성경 66권 커버리지) ================= */
  var BIBLE_OT = ['창세기', '출애굽기', '레위기', '민수기', '신명기', '여호수아', '사사기', '룻기', '사무엘상', '사무엘하', '열왕기상', '열왕기하', '역대상', '역대하', '에스라', '느헤미야', '에스더', '욥기', '시편', '잠언', '전도서', '아가', '이사야', '예레미야', '예레미야애가', '에스겔', '다니엘', '호세아', '요엘', '아모스', '오바댜', '요나', '미가', '나훔', '하박국', '스바냐', '학개', '스가랴', '말라기'];
  var BIBLE_NT = ['마태복음', '마가복음', '누가복음', '요한복음', '사도행전', '로마서', '고린도전서', '고린도후서', '갈라디아서', '에베소서', '빌립보서', '골로새서', '데살로니가전서', '데살로니가후서', '디모데전서', '디모데후서', '디도서', '빌레몬서', '히브리서', '야고보서', '베드로전서', '베드로후서', '요한일서', '요한이서', '요한삼서', '유다서', '요한계시록'];
  var BOOK_ALIAS = (function () {
    var m = {};
    BIBLE_OT.concat(BIBLE_NT).forEach(function (n) { m[n] = n; });
    var ab = { 창: '창세기', 출: '출애굽기', 레: '레위기', 민: '민수기', 신: '신명기', 수: '여호수아', 삿: '사사기', 룻: '룻기', 삼상: '사무엘상', 삼하: '사무엘하', 왕상: '열왕기상', 왕하: '열왕기하', 대상: '역대상', 대하: '역대하', 스: '에스라', 느: '느헤미야', 에: '에스더', 욥: '욥기', 시: '시편', 잠: '잠언', 전: '전도서', 아: '아가', 사: '이사야', 렘: '예레미야', 애: '예레미야애가', 겔: '에스겔', 단: '다니엘', 호: '호세아', 욜: '요엘', 암: '아모스', 옵: '오바댜', 욘: '요나', 미: '미가', 나: '나훔', 합: '하박국', 습: '스바냐', 학: '학개', 슥: '스가랴', 말: '말라기', 마: '마태복음', 막: '마가복음', 눅: '누가복음', 요: '요한복음', 행: '사도행전', 롬: '로마서', 고전: '고린도전서', 고후: '고린도후서', 갈: '갈라디아서', 엡: '에베소서', 빌: '빌립보서', 골: '골로새서', 살전: '데살로니가전서', 살후: '데살로니가후서', 딤전: '디모데전서', 딤후: '디모데후서', 딛: '디도서', 몬: '빌레몬서', 히: '히브리서', 약: '야고보서', 벧전: '베드로전서', 벧후: '베드로후서', 요일: '요한일서', 요이: '요한이서', 요삼: '요한삼서', 유: '유다서', 계: '요한계시록' };
    Object.keys(ab).forEach(function (k) { m[k] = ab[k]; });
    return m;
  })();
  function bookOf(scripture) {
    var s = String(scripture == null ? '' : scripture).trim();
    var m = s.match(/^([가-힣]+)/);
    if (!m) return null;
    var tok = m[1];
    if (BOOK_ALIAS[tok]) return BOOK_ALIAS[tok];
    for (var len = tok.length; len >= 1; len--) {
      var pre = tok.slice(0, len);
      if (BOOK_ALIAS[pre]) return BOOK_ALIAS[pre];
    }
    return null;
  }
  function loadQtProgress(me) {
    var el = document.getElementById('qtProgress'); if (!el) return;
    el.innerHTML = '<div class="form-card" style="padding:16px 18px;"><h3 style="margin:0 0 4px;font-size:1rem;color:var(--accent,#1A3A2F);">📊 QT 진행표</h3><p style="color:var(--ink-soft);font-size:.82rem;margin:0 0 12px;">아멘한 큐티의 말씀 본문이 성경 66권 중 어디를 지나왔는지 보여줍니다. 표시된 책을 누르면 그때 읽은 큐티를 다시 볼 수 있습니다.</p><div id="qtProgGrid"><p class="qt-loading">불러오는 중…</p></div><div id="qtProgDetail"></div></div>';
    var url = window.SUPABASE_URL, ak = window.SUPABASE_ANON_KEY, tok = (window.WPF && WPF.token && WPF.token());
    var uid = sbUser() && sbUser().id;
    if (!uid || !tok) { el.querySelector('#qtProgGrid').innerHTML = ''; return; }
    fetch(url + '/rest/v1/qt_checks?select=check_date&user_id=eq.' + uid + '&order=check_date.asc', { headers: { apikey: ak, Authorization: 'Bearer ' + tok } })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (checks) {
        var dates = (checks || []).map(function (c) { return c.check_date; }).filter(Boolean);
        if (!dates.length) { drawGrid({}, {}); return; }
        var inlist = dates.map(function (d) { return '"' + d + '"'; }).join(',');
        return fetch(url + '/rest/v1/qt_published?select=sermon_date,title,scripture,qt_bible_text,content,prayer&sermon_date=in.(' + inlist + ')&order=sermon_date.desc', { headers: { apikey: ak, Authorization: 'Bearer ' + ak } })
          .then(function (r) { return r.ok ? r.json() : []; })
          .then(function (rows) {
            // 같은 날짜에 중복 게시된 큐티가 있으면 하루=1건으로 합침(내용이 더 채워진 레코드 우선)
            var seen = {}, uniq = [];
            function score(r) { return (r.content ? 1 : 0) + (r.qt_bible_text ? 1 : 0) + (r.prayer ? 1 : 0); }
            (rows || []).forEach(function (r) {
              var k = r.sermon_date;
              if (!(k in seen)) { seen[k] = uniq.length; uniq.push(r); }
              else if (score(r) > score(uniq[seen[k]])) uniq[seen[k]] = r;
            });
            var covered = {}, byBook = {};
            uniq.forEach(function (r) {
              var bk = bookOf(r.scripture); if (!bk) return;
              covered[bk] = (covered[bk] || 0) + 1;
              (byBook[bk] = byBook[bk] || []).push(r);
            });
            drawGrid(covered, byBook);
          });
      })
      .catch(function () { drawGrid({}, {}); });
    function grpHTML(list, covered) {
      return '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:6px;">' +
        list.map(function (b) {
          var n = covered[b] || 0;
          var on = n > 0;
          return '<div class="qtc-bookcell' + (on ? ' on' : '') + '" data-book="' + esc(b) + '" title="' + esc(b) + (on ? ' · ' + n + '회 · 눌러서 보기' : '') + '" style="padding:7px 4px;text-align:center;border-radius:6px;font-size:.74rem;font-weight:700;background:' + (on ? '#0d9488' : '#eef2f7') + ';color:' + (on ? '#fff' : '#9aa5b1') + ';word-break:keep-all;line-height:1.3;' + (on ? 'cursor:pointer;' : '') + '">' + esc(b) + (on ? '<div style="font-size:.64rem;font-weight:400;opacity:.85;">' + n + '회</div>' : '') + '</div>';
        }).join('') + '</div>';
    }
    function entryHTML(r, i) {
      return '<div class="qtc-bookentry" data-i="' + i + '" style="border:1px solid #e8edf3;border-radius:10px;padding:10px 12px;margin-bottom:8px;cursor:pointer;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;">' +
        '<b style="font-size:.9rem;">' + esc(r.title || '') + '</b>' +
        '<span style="font-size:.76rem;color:#9aa5b1;">' + esc(r.sermon_date) + ' ▾</span></div>' +
        (r.scripture ? '<div style="font-size:.8rem;color:var(--accent,#1A3A2F);margin-top:2px;">' + esc(r.scripture) + '</div>' : '') +
        '<div class="qtc-bookentry-body" hidden style="margin-top:10px;"></div></div>';
    }
    function drawGrid(covered, byBook) {
      var grid = el.querySelector('#qtProgGrid'); if (!grid) return;
      var detail = el.querySelector('#qtProgDetail');
      var totalCovered = BIBLE_OT.concat(BIBLE_NT).filter(function (b) { return covered[b]; }).length;
      setV('qtprog', totalCovered + '권');
      grid.innerHTML =
        '<p style="font-size:.85rem;color:#3a4a63;margin:0 0 10px;font-weight:600;">' + totalCovered + ' / 66권 커버</p>' +
        '<div style="margin-bottom:6px;font-size:.76rem;color:#9aa5b1;font-weight:700;">구약</div>' + grpHTML(BIBLE_OT, covered) +
        '<div style="margin:14px 0 6px;font-size:.76rem;color:#9aa5b1;font-weight:700;">신약</div>' + grpHTML(BIBLE_NT, covered);
      Array.prototype.forEach.call(grid.querySelectorAll('.qtc-bookcell.on'), function (cell) {
        cell.onclick = function () { showBookQt(cell.dataset.book, byBook[cell.dataset.book] || [], detail); };
      });
    }
    function showBookQt(book, rows, detail) {
      if (!detail) return;
      detail.innerHTML = '<div style="border-top:1px solid #eef1f5;margin-top:16px;padding-top:14px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">' +
        '<b style="font-size:.92rem;color:var(--accent,#1A3A2F);">' + esc(book) + ' — 읽은 큐티 ' + rows.length + '건</b>' +
        '<button type="button" id="qtProgDetailClose" class="btn btn-line" style="padding:3px 12px;font-size:.78rem;white-space:nowrap;">✕ 닫기</button></div>' +
        '<div style="margin-top:10px;">' + rows.map(entryHTML).join('') + '</div></div>';
      var closeBtn = detail.querySelector('#qtProgDetailClose');
      if (closeBtn) closeBtn.onclick = function () { detail.innerHTML = ''; };
      Array.prototype.forEach.call(detail.querySelectorAll('.qtc-bookentry'), function (card) {
        var r = rows[Number(card.dataset.i)];
        var body = card.querySelector('.qtc-bookentry-body');
        var loaded = false;
        card.onclick = function () {
          body.hidden = !body.hidden;
          if (!body.hidden && !loaded) {
            loaded = true;
            body.innerHTML =
              (r.qt_bible_text ? '<div class="qtc-bible">' + bibleVersesHTML(r.qt_bible_text) + '</div>' : '') +
              (r.content ? '<div class="qtc-head">📝 묵상</div><div class="qtc-body">' + toParaHTML(r.content) + '</div>' : '') +
              (r.prayer ? '<div class="qtc-head">🙏 기도</div><div class="qtc-body">' + toParaHTML(r.prayer) + '</div>' : '');
          }
        };
      });
      detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', waitLogin);
  else waitLogin();
});
