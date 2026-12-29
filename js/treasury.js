/* treasury.js — 온라인 재정부 (2026-12-22 목사님)
 *   올리기(엑셀·워드·한글·PDF·사진·직접) → 확인·고치기 → 장부에 올리기 → 고치기·내리기·바꿔 올리기 → 주별·월별·연별 통계 → 월 마감
 *   표·규칙: supabase/fin_treasury_20261222.sql (모든 쓰기는 서버 함수로만) · 읽기: js/treasury-parse.js · 사진·PDF: 함수 ledger-read, 영수증: receipt-read
 *   실제 장부는 재정관리(finance.html)와 같은 offerings·expenses. '연습장'은 실제 장부에 들어가지 않는다.
 */
(function () {
  "use strict";
  var root = document.getElementById("trRoot"); if (!root) return;
  var SB = (window.SUPABASE_URL || "").replace(/\/$/, ""), AK = window.SUPABASE_ANON_KEY || "", V = "20261223";
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var num = function (n) { return (Math.round(+n) || 0).toLocaleString("ko-KR"); }, won = function (n) { return num(n) + "원"; };
  var pad = function (n) { return String(n).padStart(2, "0"); };
  var dt = function (s) { return new Date(s + "T00:00:00Z"); }, iso = function (d) { return d.toISOString().slice(0, 10); };
  var plus = function (s, n) { var d = dt(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  var mEnd = function (ym) { return iso(new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0))); };
  var md = function (s) { return +s.slice(5, 7) + "월 " + +s.slice(8, 10) + "일"; };
  var when = function (t) { var d = new Date(t); return d.getFullYear() + "." + (d.getMonth() + 1) + "." + d.getDate() + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); };
  var STAT = { draft: "확인 중", posted: "장부에 있음", withdrawn: "내림", discarded: "치움" }, KIND = { file: "파일", photo: "장부 사진", receipt: "영수증", hand: "직접 적기" };
  var B = null, TAB = "home", PRAC = false, D = null, PAGE = 0, ONLY = false, busyN = 0;
  var LQ = null, SQ = null;

  // ── 서버 ──
  function tok() { return (window.WPF && WPF.token && WPF.token()) || ""; }
  function call(url, opt, again) {
    opt = Object.assign({}, opt); var h = Object.assign({ apikey: AK, Authorization: "Bearer " + tok() }, opt.headers || {});
    return fetch(url, Object.assign({}, opt, { headers: h })).then(function (r) {
      if (r.status === 401 && !again && window.__sb) return window.__sb.auth.getSession().then(function () { return call(url, opt, true); });
      return r;
    });
  }
  function json(r) { return r.text().then(function (t) { var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {} if (!r.ok) throw new Error((j && (j.message || j.error)) || "서버와 이어지지 않습니다 (" + r.status + ")"); return j; }); }
  function rpc(fn, p) { return call(SB + "/rest/v1/rpc/" + fn, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p || {}) }).then(json); }
  function fn(name, body) { return call(SB + "/functions/v1/" + name, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(json); }
  function put(path, blob, type) {
    return call(SB + "/storage/v1/object/fin-docs/" + path, { method: "POST", headers: { "Content-Type": type || "application/octet-stream", "x-upsert": "false" }, body: blob })
      .then(function (r) { if (r.ok || r.status === 409) return path; return r.text().then(function (t) { if (/exists|Duplicate/i.test(t)) return path; throw new Error("원본 파일을 보관하지 못했습니다. 다시 눌러 주세요."); }); });
  }
  var libs = {}; function lib(src, name) { if (window[name]) return Promise.resolve(); return libs[src] = libs[src] || new Promise(function (ok, no) { var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = function () { delete libs[src]; no(new Error("읽기 도구를 불러오지 못했습니다. 인터넷을 확인해 주세요.")); }; document.head.appendChild(s); }); }
  var needX = function () { return lib("js/vendor/xlsx-0.20.3.full.min.js", "XLSX"); };

  // ── 창 ──
  function modal(title, body, btns) {   // btns:[{t,v,c}] → 고른 값(또는 null). body 안의 [name] 값은 두 번째 인자로
    return new Promise(function (done) {
      var bg = document.createElement("div"), before = document.activeElement; bg.className = "tr tr-bg"; bg.style.maxWidth = "none";
      bg.innerHTML = '<div class="tr-md" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><h3>' + esc(title) + "</h3>" + body + '<p class="tr-err" style="color:#a83a2a;margin:8px 0 0" role="alert"></p><div class="tr-row" style="justify-content:flex-end;margin-top:16px">' +
        btns.map(function (b, i) { return '<button class="b ' + (b.c || "") + '" data-i="' + i + '">' + esc(b.t) + "</button>"; }).join("") + "</div></div>";
      function end(v) { bg.remove(); if (before && before.focus) before.focus(); done(v); }
      function vals() { var o = {}; bg.querySelectorAll("[name]").forEach(function (e) { o[e.name] = e.type === "checkbox" ? e.checked : e.value.trim(); }); return o; }
      bg.addEventListener("click", function (e) {
        var b = e.target.closest("button[data-i]"); if (!b) return; var x = btns[+b.dataset.i];
        if (x.v === null) return end(null);
        var v = vals(), bad = x.check && x.check(v); if (bad) { bg.querySelector(".tr-err").textContent = bad; return; }
        if (!x.run) return end({ v: x.v, f: v });
        b.disabled = true; x.run(v).then(function (r) { end({ v: x.v, f: v, r: r }); }).catch(function (err) { b.disabled = false; bg.querySelector(".tr-err").textContent = err.message; });
      });
      bg.addEventListener("keydown", function (e) { if (e.key === "Escape") end(null); });
      document.body.appendChild(bg); var f = bg.querySelector("[name]") || bg.querySelector(".tr-md button"); if (f) f.focus();
      if (bg.querySelector("[data-money]")) bg.addEventListener("input", function (e) { if (e.target.hasAttribute("data-money")) fmtMoney(e.target); });
    });
  }
  var CANCEL = { t: "그만두기", v: null, c: "w" };
  function say(title, msg) { return modal(title, "<p>" + esc(msg).replace(/\n/g, "<br>") + "</p>", [{ t: "알겠습니다", v: 1 }]); }
  function oops(e) { return say("처리하지 못했습니다", e.message || String(e)); }
  function askWhy(title, text, btn, run) { return modal(title, "<p>" + text + '</p><label class="f">까닭 (기록에 남습니다)<textarea name="why" rows="2"></textarea></label>', [CANCEL, { t: btn, v: 1, c: "r", check: function (f) { return f.why ? "" : "까닭을 적어 주세요."; }, run: function (f) { return run(f.why); } }]); }
  function fmtMoney(el) { var s = el.value, neg = /^\s*-/.test(s), d = s.replace(/[^\d]/g, ""); el.value = d ? (neg ? "-" : "") + (+d).toLocaleString("ko-KR") : (neg ? "-" : ""); }
  function busy(t) { busyN++; main().innerHTML = '<div class="tr-card tr-spin" role="status">' + esc(t) + "</div>"; }

  // ── 시작 ──
  function boot() {
    if (!tok()) { root.innerHTML = '<div class="tr-card">재정부 권한이 있는 분만 쓰는 곳입니다. <a href="login.html">로그인</a>한 뒤 다시 들어와 주세요.</div>'; return; }
    rpc("fin_boot").then(function (b) {
      setB(b); PRAC = b.today < b.start && b.role !== "owner"; try { var s = sessionStorage.getItem("tr_prac"); if (s) PRAC = s === "1"; } catch (e) {}
      frame(); go("home");
      if (location.hash === "#weekly" && B.role === "owner") rpc("fin_weekly_list").then(function (l) { var w = l.filter(function (x) { return x.status === "draft"; }); if (w.length === 1 && TAB === "home") openBatch(w[0].id); }).catch(function () {});
    }).catch(function (e) { root.innerHTML = '<div class="tr-card">' + esc(/권한/.test(e.message) ? e.message : "불러오지 못했습니다. " + e.message) + "</div>"; });
  }
  // 일천번헌금은 통장도 장부도 따로다(2026-12-26 목사님) → 일반 재정 수입·잔액·통계에서 빼고 따로 보인다
  var ILC = "일천번헌금"; function isIlc(x) { return x.typ === "수입" && x.acct === ILC; }
  function setB(b) { B = b; B.ix = TRP.acctIndex(B.accts); B.bud = {}; (B.budget || []).forEach(function (x) { var a = TRP.findAcct(B.ix, x.moku, x.typ); if (a) B.bud[x.typ + a.moku] = (B.bud[x.typ + a.moku] || 0) + +x.amt; }); }
  function reB() { return rpc("fin_boot").then(setB); }
  var isHead = function () { return B.role !== "member"; }, main = function () { return document.getElementById("trMain"); };
  var ROLE = { owner: "담임목사", head: "재정부장", member: "재정부원" };
  function frame() {
    var tabs = [["home", "홈"], ["up", "올리기"], ["list", "올린 자료"], ["ledger", "장부"], ["stats", "통계"], ["close", "마감·기록"]]; if (B.role === "owner") tabs.push(["people", "권한"]);
    root.innerHTML = '<div class="tr-top"><div class="tr-who"><b>' + esc(B.name) + '</b> <span class="mut">' + ROLE[B.role] + '</span></div><div class="tr-mode" role="group" aria-label="장부 고르기"><button data-p="0" class="' + (PRAC ? "" : "on") + '" aria-pressed="' + !PRAC + '">실제 장부</button><button data-p="1" class="' + (PRAC ? "on" : "") + '" aria-pressed="' + PRAC + '">연습장</button></div></div>' +
      '<nav class="tr-tabs" aria-label="온라인 재정부">' + tabs.map(function (t) { return '<button data-t="' + t[0] + '">' + t[1] + "</button>"; }).join("") + "</nav>" +
      (PRAC ? '<div class="tr-note prac"><b>연습장입니다.</b> 여기서 올리고 고치는 것은 실제 장부에 들어가지 않습니다.' + (B.today < B.start ? " 실제 장부는 " + +B.start.slice(0, 4) + "년 " + md(B.start) + " 자료부터 적습니다." : "") + "</div>" : "") + '<div id="trMain"></div><div class="tr-tip" id="trTip"></div>';
    root.querySelector(".tr-tabs").onclick = function (e) { var b = e.target.closest("button"); if (b) leave(function () { go(b.dataset.t); }); };
    root.querySelector(".tr-mode").onclick = function (e) { var b = e.target.closest("button"); if (!b || (b.dataset.p === "1") === PRAC) return; leave(function () { PRAC = b.dataset.p === "1"; try { sessionStorage.setItem("tr_prac", PRAC ? "1" : "0"); } catch (x) {} frame(); go(TAB === "edit" || TAB === "one" ? "home" : TAB); }); };
  }
  function leave(next) {
    if (TAB !== "edit" || !D || !D.dirty) { D = TAB === "edit" ? null : D; return next(); }
    modal("저장하지 않은 자료가 있습니다", "<p>지금 나가면 읽어 온 것과 고친 것이 사라집니다.</p>", [{ t: "계속 고치기", v: null, c: "w" }, { t: "저장하지 않고 나가기", v: 0, c: "r" }, { t: "저장하고 나가기", v: 1, run: function () { return save(); } }]).then(function (r) { if (r) { D = null; next(); } });
  }
  window.addEventListener("beforeunload", function (e) { if (TAB === "edit" && D && D.dirty) { e.preventDefault(); e.returnValue = ""; } });
  function go(t, arg) { var pn = root.querySelector(".tr-note.prac"); if (pn) pn.hidden = t === "edit" && !!(D && D.weekly);
    TAB = t; busyN++; var hi = { edit: "up", one: "list" }[t] || t;
    root.querySelectorAll(".tr-tabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.t === hi); if (b.dataset.t === hi) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    ({ home: vHome, up: vUp, list: vList, edit: vEdit, one: vOne, ledger: vLedger, stats: vStats, close: vClose, people: vPeople })[t](arg);
  }
  // 늦게 온 답이 다른 화면을 덮지 않게
  function load(text, p, then) { busy(text); var k = busyN; return p.then(function (r) { if (k === busyN) then(r); }).catch(function (e) { if (k === busyN) main().innerHTML = '<div class="tr-note bad">' + esc(e.message) + "</div>"; }); }

  // ───────── 홈 ─────────
  function vHome() {
    var ym = B.today.slice(0, 7), y = B.today.slice(0, 4), sun = plus(B.today, -dt(B.today).getUTCDay());
    if (PRAC) { /* 연습장은 넣은 자료의 해를 그대로 본다 */ }
    load("불러오는 중입니다…", Promise.all([rpc("fin_batch_list", { p_practice: PRAC }), rpc("fin_stats", { p_from: y + "-01-01", p_to: y + "-12-31", p_unit: "month", p_practice: PRAC, p_fund: null }), rpc("fin_stats", { p_from: sun, p_to: plus(sun, 6), p_unit: "week", p_practice: PRAC, p_fund: null }), rpc("fin_weekly_list")]), function (r) {
      var ilc = r[1].filter(isIlc).reduce(function (s, x) { return s + +x.amt; }, 0); r[1] = r[1].filter(function (x) { return !isIlc(x); }); r[2] = r[2].filter(function (x) { return !isIlc(x); }); var list = r[0], sum = function (a, t, p) { return a.reduce(function (s, x) { return s + (x.typ === t && (!p || x.p.slice(0, 7) === p) ? +x.amt : 0); }, 0); };
      var drafts = list.filter(function (b) { return b.status === "draft"; });
      main().innerHTML = wkBox(r[3]) + '<div class="tr-kpi"><div><span>이번 주 수입</span><b>' + won(sum(r[2], "수입")) + "</b></div><div><span>" + +ym.slice(5) + "월 수입</span><b>" + won(sum(r[1], "수입", ym)) + "</b></div><div><span>" + +ym.slice(5) + "월 지출</span><b>" + won(sum(r[1], "지출", ym)) + "</b></div><div><span>" + y + "년 수입 − 지출</span><b>" + won(sum(r[1], "수입") - sum(r[1], "지출")) + "</b></div>" + (ilc ? "<div><span>" + y + "년 일천번헌금 (따로)</span><b>" + won(ilc) + "</b></div>" : "") + "</div>" +
        (drafts.length ? '<div class="tr-card"><h2>아직 장부에 올리지 않은 자료 ' + drafts.length + "건</h2>" + batchTable(drafts) + "</div>" : "") +
        '<div class="tr-card"><h2>자료 올리기</h2>' + upBox() + "</div>" + '<div class="tr-card"><h2>최근 올린 자료</h2>' + (list.length ? batchTable(list.filter(function (b) { return b.status !== "draft"; }).slice(0, 8)) : '<p class="mut">아직 올린 자료가 없습니다. 위에서 재정부가 뽑은 파일이나 사진을 올려 보세요.</p>') + "</div>";
      bindUp(); bindBatches(); badge(drafts.length); bindWk();
    });
  }
  function badge(n) { var b = root.querySelector('.tr-tabs [data-t="list"]'); if (b) b.innerHTML = "올린 자료" + (n ? "<i>" + n + "</i>" : ""); }
  function batchTable(list) {
    if (!list.length) return '<p class="mut">없습니다.</p>';
    return '<div class="tr-tw"><table><thead><tr><th>자료</th><th>기간</th><th class="n">수입</th><th class="n">지출</th><th>올린 분</th><th>상태</th></tr></thead><tbody>' + list.map(function (b) {
      return '<tr class="lk" data-b="' + b.id + '" data-s="' + b.status + '"><td><button class="b w s" style="border:0;padding:0;text-align:left;font-weight:600;background:none">' + esc(b.title) + '</button><div class="mut">' + KIND[b.kind] + " · " + num(b.n) + "줄" + (b.fund !== "일반회계" ? " · " + esc(b.fund) : "") + "</div></td><td>" + (b.dmin ? b.dmin.replace(/-/g, ".") + (b.dmax !== b.dmin ? "<br>~ " + b.dmax.replace(/-/g, ".") : "") : "") + '</td><td class="n">' + num(b.income) + '</td><td class="n">' + num(b.expense) + "</td><td>" + esc(b.created_name) + '<div class="mut">' + when(b.created_at) + '</div></td><td><span class="tag ' + b.status + '">' + STAT[b.status] + "</span></td></tr>";
    }).join("") + "</tbody></table></div>";
  }
  function bindBatches() { main().querySelectorAll("tr[data-b]").forEach(function (tr) { tr.onclick = function () { openBatch(+tr.dataset.b); }; }); }
  function openBatch(id) { load("자료를 여는 중입니다…", rpc("fin_batch_get", { p_id: id }), function (r) { if (r.batch.status === "draft" && mine(r.batch)) { toDraft(r); go("edit"); } else go("one", r); }); }
  // 고친 줄: 얼마에서 얼마로, 누가, 언제, 왜 — 장부와 자료 화면의 그 줄에 늘 보인다
  function chgHtml(x) {
    var N = { amount: "금액", d: "날짜", acct: "항목", party: "이름", memo: "적요" }, h = (x.chg || []).map(function (c) { var a = c.before || {}, b = c.after || {}, t = Object.keys(N).filter(function (k) { return String(a[k] == null ? "" : a[k]) !== String(b[k] == null ? "" : b[k]); }).map(function (k) { var f = function (v) { return k === "amount" ? won(v) : v == null || v === "" ? "(빈칸)" : esc(v); }; return N[k] + " <s>" + f(a[k]) + "</s> → <b>" + f(b[k]) + "</b>"; }).join(", "); return t ? '<div class="chg">고침: ' + t + " · " + esc(c.who) + " · " + when(c.at) + (c.reason ? " · " + esc(c.reason) : "") + "</div>" : ""; }).join("");
    if (x.orig && x.orig.amount !== undefined && !(x.chg || []).length && +x.orig.amount !== +x.amount) h += '<div class="chg">올리기 전에 고침: 자료에서 읽은 금액 <s>' + won(x.orig.amount) + "</s> → <b>" + won(x.amount) + "</b></div>";
    return h;
  }
  function mine(b) { return isHead() || b.created_by === B.uid; }

  // ───────── 이번 주 헌금 전체 입력하기 (2026-12-26 목사님) ─────────
  // 헌금 내역서를 찍어 올림 → 읽음 → 확인 → 목사님께 보내기 → 목사님이 확인하면 장부로(fin_weekly_send · fin_batch_post)
  var WK = [];
  function wkBox(list) {
    var wait = (list || []).filter(function (b) { return b.status === "draft"; }), done = (list || []).filter(function (b) { return b.status === "posted"; }), own = B.role === "owner";
    return (wait.length ? '<div class="tr-card" style="border-color:var(--gold)"><h2>' + (own ? "확인을 기다리는 헌금" : "목사님 확인을 기다리는 헌금") + "</h2>" + wait.map(function (b) {
        return '<div class="tr-row sp" style="padding:6px 0"><div><b>' + esc(b.title) + '</b><div class="mut">' + num(b.n) + "줄 · " + won(b.income) + " · " + esc(b.created_name) + " · " + when(b.sent_at || b.created_at) + '</div></div><button class="b" data-wk="' + b.id + '">' + (own ? "보고 확인하기" : "다시 보기") + "</button></div>"; }).join("") + "</div>" : "") +
      '<div class="tr-card"><h2>이번 주 헌금 전체 입력하기</h2><p style="margin:0 0 12px">헌금 내역서를 스캔하거나 찍어 올리면 이름과 금액을 읽어 옵니다. 맞는지 보고 ' + (own ? "확인을 누르면 장부에 들어갑니다." : "목사님께 보내면 끝납니다.") + "</p>" +
      '<div class="tr-row"><button class="b" id="wkPic">스캔 파일·사진 고르기</button><button class="b w" id="wkCam">사진 찍기</button></div><div class="tr-drop" id="wkDrop">스캔한 파일을 여기에 끌어다 놓아도 됩니다</div><div id="wkS" aria-live="polite"></div>' +
      '<p class="mut" style="margin:12px 0 0"><b>사진(JPG·PNG)과 PDF만 받습니다.</b> 다른 파일은 저절로 거절합니다. 종이가 두 장이면 두 장 모두 올려 주세요. 총합계 줄까지 나오게, 그림자 없이 바로 위에서 찍으면 잘 읽힙니다.' + (PRAC ? " 연습장을 보고 있어도 여기서 보낸 것은 실제 장부로 갑니다." : "") + '</p>' +
      (done.length ? '<p class="mut" style="margin:6px 0 0">지난 8일 안에 장부에 들어간 것: ' + done.map(function (b) { return esc(b.title) + " " + won(b.income); }).join(", ") + "</p>" : "") +
      '<input type="file" id="wkFc" accept="image/*" capture="environment" hidden><input type="file" id="wkFp" accept="image/*,.pdf,application/pdf" multiple hidden></div>';
  }
  function bindWk() {
    var m = main(), q = function (s) { return m.querySelector(s); }; if (!q("#wkCam")) return; WK = [];
    q("#wkCam").onclick = function () { q("#wkFc").click(); }; q("#wkPic").onclick = function () { q("#wkFp").click(); };
    q("#wkFc").onchange = q("#wkFp").onchange = function () { var l = [].slice.call(this.files); this.value = ""; take(l); };
    onDrop(q("#wkDrop"), take);
    var line = Promise.resolve(), left = 0;
    function take(l) {   // 하나씩 살펴 사진과 PDF만 담는다. 거절한 것은 까닭을 모아 알린다
      var bad = []; if (!l.length) return; left++; q("#wkS").innerHTML = '<p class="mut" style="margin:12px 0 0">파일을 살펴보는 중입니다…</p>';
      line = l.reduce(function (p, f) { return p.then(function () { return FinGuard.look(f, "사진PDF"); }).then(function (k) { return k.kind === "pdf" ? FinGuard.pages(f, 12) : [f]; }).then(function (a) { a.forEach(function (x) { WK.push(x); }); }).catch(function (e) { bad.push("「" + f.name + "」 " + (e.guard ? e.message : "파일을 읽지 못했습니다.")); }); }, line)
        .then(function () { left--; if (!left && q("#wkS") && q("#wkS").isConnected) show(); if (bad.length) say("받지 않은 파일이 있습니다", bad.join("\n\n")); });
    }
    m.querySelectorAll("[data-wk]").forEach(function (b) { b.onclick = function () { openBatch(+b.dataset.wk); }; });
    function show() {
      var s = q("#wkS"); s.querySelectorAll("img").forEach(function (i) { URL.revokeObjectURL(i.src); });
      s.innerHTML = WK.length ? '<div class="tr-row" style="margin-top:14px">' + WK.map(function (f, i) { return '<div style="text-align:center"><img src="' + URL.createObjectURL(f) + '" alt="올릴 사진 ' + (i + 1) + '" style="width:96px;height:128px;object-fit:cover;border-radius:8px;border:1px solid var(--ln);display:block"><button class="b w s" data-del="' + i + '" style="margin-top:6px">빼기</button></div>'; }).join("") + '</div><div class="tr-row" style="margin-top:12px"><button class="b" id="wkGo">' + WK.length + "장 읽기 시작</button></div>" : "";
      s.querySelectorAll("[data-del]").forEach(function (b) { b.onclick = function () { WK.splice(+b.dataset.del, 1); show(); }; });
      if (q("#wkGo")) q("#wkGo").onclick = function () { readPhotos(WK.slice(), false, true); };
      q("#wkCam").textContent = WK.length ? "한 장 더 찍기" : "사진 찍기"; q("#wkPic").textContent = WK.length ? "더 고르기" : "스캔 파일·사진 고르기";
    }
  }
  function wkTable() {
    var t = {}, o = []; D.rows.forEach(function (r) { if (r.skip) return; var k = r.acct || r.raw || "항목 없음"; if (!t[k]) { t[k] = [0, 0]; o.push(k); } t[k][0]++; t[k][1] += r.amount; });
    return '<div class="tr-tw" style="margin-top:12px"><table><thead><tr><th>항목</th><th class="n">줄</th><th class="n">금액</th></tr></thead><tbody>' + o.map(function (k) { return "<tr><td>" + esc(k) + '</td><td class="n">' + num(t[k][0]) + '</td><td class="n">' + num(t[k][1]) + "</td></tr>"; }).join("") + "</tbody></table></div>";
  }

  // ───────── 올리기 ─────────
  function upBox() {
    return '<div class="tr-up"><button data-u="file"><b>파일 올리기</b><span class="mut">엑셀 · 워드 · 한글(hwpx) · PDF</span></button><button data-u="cam"><b>찍어 올리기</b><span class="mut">장부나 명세를 휴대폰으로 바로 찍기</span></button><button data-u="pic"><b>사진 올리기</b><span class="mut">찍어 둔 장부 사진 고르기 (여러 장)</span></button><button data-u="rcp"><b>영수증 올리기</b><span class="mut">영수증 한 장이 지출 한 줄로</span></button><button data-u="hand"><b>직접 적기</b><span class="mut">빈 표에 적거나 엑셀에서 복사해 붙이기</span></button></div>' +
      '<div class="tr-drop" id="trDrop">파일이나 사진을 여기에 끌어다 놓아도 됩니다</div><input type="file" id="fFile" accept=".xlsx,.xls,.csv,.doc,.rtf,.docx,.hwpx,.pdf" hidden><input type="file" id="fCam" accept="image/*" capture="environment" hidden><input type="file" id="fPic" accept="image/*" multiple hidden><input type="file" id="fRcp" accept="image/*" multiple hidden>';
  }
  function onDrop(el, fn) { ["dragover", "dragleave", "drop"].forEach(function (n) { el.addEventListener(n, function (e) { e.preventDefault(); el.classList.toggle("on", n === "dragover"); if (n === "drop" && e.dataTransfer.files.length) fn([].slice.call(e.dataTransfer.files)); }); }); }
  var REPL = null;
  function bindUp() {
    var m = main(), ids = { file: "fFile", cam: "fCam", pic: "fPic", rcp: "fRcp" };
    m.querySelector(".tr-up").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; if (b.dataset.u === "hand") return hand(); m.querySelector("#" + ids[b.dataset.u]).click(); };
    m.querySelector("#fFile").onchange = function () { if (this.files[0]) readFile(this.files[0]); };
    m.querySelector("#fCam").onchange = m.querySelector("#fPic").onchange = function () { if (this.files.length) readPhotos([].slice.call(this.files), false); };
    m.querySelector("#fRcp").onchange = function () { if (this.files.length) readPhotos([].slice.call(this.files), true); };
    onDrop(m.querySelector("#trDrop"), function (f) { if (f.every(function (x) { return /^image\//.test(x.type); })) readPhotos(f, false); else if (f.length > 1) say("파일은 하나씩 올려 주세요", "한 파일이 한 묶음이 되어야 나중에 고치고 내리기가 쉽습니다."); else readFile(f[0]); });
  }
  function vUp(repl) {
    REPL = repl || null;
    main().innerHTML = (REPL ? '<div class="tr-note"><b>「' + esc(REPL.title) + '」을 새 자료로 바꿉니다.</b> 새 자료를 장부에 올리는 순간 옛 자료는 저절로 내려갑니다.</div>' : "") + '<div class="tr-card"><h2>자료 올리기</h2>' + upBox() + "</div>" +
      '<div class="tr-card"><h2>올리면 이렇게 됩니다</h2><ol style="margin:0;padding-left:1.3em"><li>날짜·항목·이름·금액을 표로 읽어 옵니다.</li><li>자료에 적힌 합계와 맞는지, 이미 장부에 있는 줄인지 살펴 알려 드립니다.</li><li>틀린 곳을 고치고 <b>장부에 올리기</b>를 누르면 끝납니다. 올린 뒤에는 재정부장과 담임목사만 고칠 수 있고, 고친 내용이 그 줄에 남습니다.</li></ol><p class="mut" style="margin:10px 0 0">재정부 프로그램에서 뽑은 엑셀·워드 파일을 그대로 올리면 됩니다. 매크로가 들어갈 수 있는 옛 엑셀·워드 파일과 정해진 종류가 아닌 파일은 받지 않습니다. 그럴 때는 PDF로 저장해 올려 주세요. 원본 파일은 비공개로 보관됩니다.</p></div>';
    bindUp();
  }
  function draft(o) { D = Object.assign({ id: null, title: "", kind: "file", summary: false, fund: "일반회계", practice: PRAC, period_from: "", period_to: "", file_name: "", files: [], file_paths: null, file_hash: "", stated_in: null, stated_out: null, note: "", rows: [], sheets: null, dirty: true, replaces: REPL ? REPL.id : null }, o); if (REPL) { D.title = D.title || REPL.title; D.fund = REPL.fund; } REPL = null; PAGE = 0; ONLY = false; go("edit"); }
  function hash(blob) { return blob.arrayBuffer().then(function (b) { return crypto.subtle.digest("SHA-256", b); }).then(function (h) { return [].map.call(new Uint8Array(h), function (x) { return pad16(x); }).join(""); }); }
  function pad16(x) { return x.toString(16).padStart(2, "0"); }
  function hand() { draft({ kind: "hand", title: "", rows: [blank()] }); }
  function blank(like) { return { typ: like ? like.typ : "수입", d: like ? like.d : "", hang: like ? like.hang : "", acct: like ? like.acct : "", raw: "", party: "", memo: "", method: "", amount: 0, skip: false, orig: null }; }
  function row(r) { return { typ: r.typ, d: r.d, hang: r.hang, acct: r.acct, raw: r.acct ? "" : r.rawAcct || "", party: r.party, memo: r.memo, method: r.method || "", amount: r.amount, skip: false, low: r.low, orig: { typ: r.typ, d: r.d, acct: r.rawAcct, party: r.party, memo: r.memo, amount: r.amount, low: r.low || undefined, line: r.line } }; }
  function fromSheets(sh) {
    var use = sh.filter(function (s) { return s.use; }), si = null, so = null, f = null, t = null, rows = [];
    use.forEach(function (s) { if (s.stated["수입"] !== undefined) si = (si || 0) + s.stated["수입"]; if (s.stated["지출"] !== undefined) so = (so || 0) + s.stated["지출"]; if (s.from && (!f || s.from < f)) f = s.from; if (s.to && (!t || s.to > t)) t = s.to; s.rows.forEach(function (r) { rows.push(row(r)); }); });
    return { rows: rows, stated_in: si, stated_out: so, period_from: f || "", period_to: t || "", summary: use.length > 0 && use.every(function (s) { return s.summary; }), sheets: sh };
  }
  function readFile(f) {
    var ext = (f.name.split(".").pop() || "").toLowerCase(), base = f.name.replace(/\.[^.]+$/, "");
    if (/^image\//.test(f.type)) return readPhotos([f], false);
    if (f.size > 10485760) return say("파일이 너무 큽니다", "10MB까지 올릴 수 있습니다. 기간을 나눠 뽑아 주세요.");
    TAB = "edit"; busy(ext === "pdf" ? "PDF를 읽는 중입니다. 쪽수에 따라 1~2분 걸릴 수 있습니다…" : "파일을 읽는 중입니다…"); var k = busyN, o = { kind: "file", title: base, file_name: f.name, files: [] };
    var opt = { fileDate: TRP.dateInName(f.name), year: B.today < B.start && !PRAC ? B.start.slice(0, 4) : B.today.slice(0, 4) };
    FinGuard.look(f).then(function (g) { if (g.kind === "image") throw new Error("이름이 다른 사진 파일입니다. 「사진 올리기」로 올려 주세요."); o.files = [{ blob: f, ext: g.ext, type: g.type }]; return g.kind === "pdf" ? FinGuard.clean(f) : null; }).then(function () { return hash(f); }).then(function (h) {
      o.file_hash = h;
      if (ext === "pdf") return b64(f).then(function (d) { return ai({ pdf: { data: d } }, opt); }).then(function (r) { return Object.assign(o, r); });
      return needX().then(function () { return window.JSZip || ext === "docx" || ext === "hwpx" ? lib("js/jszip.min.js", "JSZip") : null; }).then(function () { return TRP.sheets(f); }).then(function (sh) {
        var p = TRP.parse(sh, B.accts, opt); if (p.length) return Object.assign(o, fromSheets(p));
        var t = TRP.asText(sh); if (!t.trim()) throw new Error("파일 안에서 글이나 표를 찾지 못했습니다.");
        busyText("표 모양이 낯설어 AI로 다시 읽는 중입니다…"); return ai({ text: t.slice(0, 55000) }, opt).then(function (r) { if (t.length > 55000) r.note = "자료가 길어 앞부분만 읽었습니다. 나눠서 올려 주세요."; return Object.assign(o, r); });
      });
    }).then(function (o) { if (k <= busyN && TAB === "edit") draft(o); }).catch(function (e) { TAB = "up"; go("up", REPL); if (e.guard) say("이 파일은 받지 않습니다", e.message); else oops(e); });
  }
  function busyText(t) { var e = main().querySelector(".tr-spin"); if (e) e.textContent = t; }
  function b64(blob) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(r.result.split(",")[1]); }; r.onerror = no; r.readAsDataURL(blob); }); }
  function ai(src, opt) {
    return fn("ledger-read", Object.assign({ accts: B.accts.map(function (a) { return a.moku; }), year: opt.year }, src)).then(function (r) {
      return { rows: (r.rows || []).map(function (x) { var a = TRP.findAcct(B.ix, x.acct, x.typ), d = /^\d{4}-\d{2}-\d{2}$/.test(x.date) ? x.date : r.summary ? r.period_to : opt.fileDate || ""; return row({ typ: x.typ, d: d || "", hang: a ? a.hang : "", acct: a ? a.moku : "", rawAcct: x.acct, party: x.party, memo: x.memo, amount: Math.round(+x.amount) || 0, low: x.confidence === "low" }); }),
        summary: !!r.summary, period_from: day(r.period_from), period_to: day(r.period_to), stated_in: +r.stated_income || null, stated_out: +r.stated_expense || null, note: r.note || "", ai: true };
    });
  }
  function day(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || "") ? s : ""; }
  // 사진: 읽기 좋은 크기로 줄여서 보낸다(원본 10MB → 1MB 안팎)
  function shrink(f, edge) {
    return createImageBitmap(f, { imageOrientation: "from-image" }).catch(function () { return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { no(new Error("「" + f.name + "」 사진을 열 수 없습니다. 아이폰 사진이면 휴대폰에서 바로 올려 주세요.")); }; i.src = URL.createObjectURL(f); }); }).then(function (b) {
      var k = Math.min(1, edge / Math.max(b.width, b.height)), c = document.createElement("canvas"); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
      var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = "high"; g.drawImage(b, 0, 0, c.width, c.height);
      return new Promise(function (ok) { (function t(q) { c.toBlob(function (x) { if (x.size > 2600000 && q > 0.5) t(q - 0.12); else ok(x); }, "image/jpeg", q); })(0.86); });
    });
  }
  function readPhotos(files, rcp, wk) {
    if (files.length > 12) return say("사진은 한 번에 12장까지입니다", "나눠서 올려 주세요.");
    TAB = "edit"; busy("사진 크기를 줄이는 중입니다…"); var out = [], opt = { year: !wk && B.today < B.start && !PRAC ? B.start.slice(0, 4) : B.today.slice(0, 4) };
    files.reduce(function (p, f) { return p.then(function () { return FinGuard.look(f, "사진PDF"); }).then(function (g) { if (g.kind !== "image") throw new Error("「" + f.name + "」 사진이 아닙니다. PDF는 「파일 올리기」로 올려 주세요."); return shrink(f, rcp ? 1800 : 2400).then(function (b) { return hash(b).then(function (h) { if (!out.some(function (x) { return x.hash === h; })) out.push({ blob: b, ext: "jpg", type: "image/jpeg", hash: h, name: f.name }); }); }); }); }, Promise.resolve()).then(function () {
      var done = 0, tell = function () { busyText("AI가 사진을 읽는 중입니다… (" + done + "/" + out.length + "장) 한 장에 10~40초 걸립니다."); }; tell();
      var res = [], next = 0, one = function () { if (next >= out.length) return Promise.resolve(); var i = next++, x = out[i];
        return b64(x.blob).then(function (d) { return rcp ? fn("receipt-read", { images: [{ data: d, media_type: "image/jpeg" }] }).then(function (r) { return receipt(r.results && r.results[0], x.name); }) : ai({ image: { data: d, media_type: "image/jpeg" } }, opt); })
          .catch(function (e) { return { rows: [], fail: x.name + ": " + e.message }; }).then(function (r) { res[i] = r; done++; tell(); return one(); }); };
      return Promise.all([one(), one(), one()]).then(function () {
        var rows = [], si = null, so = null, notes = []; res.forEach(function (r, i) { r.rows.forEach(function (x) { x.pic = i; rows.push(x); }); if (r.stated_in) si = (si || 0) + r.stated_in; if (r.stated_out) so = (so || 0) + r.stated_out; if (r.fail) notes.push(r.fail); else if (r.note) notes.push(r.note); else if (!r.rows.length) notes.push(out[i].name + ": 읽은 줄이 없습니다."); });
        var ds = rows.map(function (r) { return r.d; }).filter(Boolean).sort();
        if (wk) {
          if (!rows.length) { go("home"); return say("헌금 내역을 읽지 못했습니다", (notes.length ? notes.join("\n") + "\n\n" : "") + "글씨가 또렷하게 나오도록 다시 찍어 주세요."); }
          if (ds.length && ds[0] === ds[ds.length - 1]) rows.forEach(function (x) { if (!x.d) x.d = ds[0]; });
          return draft({ weekly: true, practice: false, kind: "photo", title: (ds[0] ? md(ds[0]) + " " : "") + "헌금", file_name: out.length + "장", files: out, file_hash: out.map(function (x) { return x.hash; }).sort().join("").slice(0, 64), rows: rows, stated_in: si, note: res.filter(function (r) { return r.fail; }).map(function (r) { return "읽지 못한 사진 — " + r.fail; }).join("\n"), ai: true });
        }
        draft({ kind: rcp ? "receipt" : "photo", title: (ds[0] ? md(ds[0]) + " " : "") + (rcp ? "영수증 " : "장부 사진 ") + out.length + "장", file_name: out.length + "장", files: out, file_hash: out.map(function (x) { return x.hash; }).sort().join("").slice(0, 64), rows: rows.length ? rows : [blank()], stated_in: si, stated_out: so, note: notes.join("\n"), ai: true, summary: res.length > 0 && res.every(function (r) { return r.summary; }), period_from: (res[0] || {}).period_from || "", period_to: (res[0] || {}).period_to || "" });
      });
    }).catch(function (e) { go(wk ? "home" : "up", REPL); oops(e); });
  }
  function receipt(r, name) {
    var rows = ((r && r.receipts) || []).map(function (x) { var s = x.store + " " + x.items, g = /주유|경유|휘발유|오일|정비|타이어|세차|주차|하이패스/.test(s) ? "자동차관리비" : /꽃|화원/.test(s) ? "예배장식비" : /한전|전기요금|수도|통신|인터넷|KT/.test(s) ? "공공요금" : /마트|식자재|정육|쌀|부식/.test(s) ? "식당운영비" : /서점|도서/.test(s) ? "목회도서비" : /철물|공구|자재|페인트/.test(s) ? "시설,비품관리비" : "", a = g && TRP.findAcct(B.ix, g, "지출");
      return row({ typ: "지출", d: day(x.date), hang: a ? a.hang : "", acct: a ? a.moku : "", rawAcct: "", party: x.store, memo: x.items, method: x.payment, amount: +x.total || 0, low: x.confidence === "low" || !x.total }); });
    return { rows: rows, fail: rows.length ? "" : name + ": " + ((r && r.note) || "영수증을 읽지 못했습니다.") };
  }

  // ───────── 확인·고치기 ─────────
  function toDraft(r) { var b = r.batch; D = { id: b.id, title: b.title, kind: b.kind, summary: b.summary, fund: b.fund, practice: b.practice, weekly: b.weekly, sent: b.sent_at, period_from: b.period_from || "", period_to: b.period_to || "", file_name: b.file_name, files: [], file_paths: b.file_paths, stated_in: b.stated_in, stated_out: b.stated_out, note: b.note || "", replaces: b.replaces, dirty: false, saved: true, rows: r.rows.map(function (x) { return { id: x.id, typ: x.typ || "", d: x.d || "", hang: x.hang || "", acct: x.acct || "", raw: x.acct && !TRP.findAcct(B.ix, x.acct, x.typ) ? x.acct : !x.acct && x.orig ? x.orig.acct || "" : "", party: x.party || "", memo: x.memo || "", method: x.method || "", amount: +x.amount, skip: x.skip, low: x.orig && x.orig.low, orig: x.orig }; }) }; D.rows.forEach(function (x) { if (x.raw) x.acct = ""; }); PAGE = 0; ONLY = false; }
  function issues(r) {
    var o = []; if (r.skip) return o; if (!r.typ) o.push("수입·지출"); if (!r.d) o.push("날짜"); else if (!D.practice && !D.weekly && r.d < B.start) o.push("실제 장부 시작(" + B.start.replace(/-/g, ".") + ") 전 날짜"); else if ((B.closed || []).some(function (c) { return c.ym === r.d.slice(0, 7); }) && !D.practice) o.push("이미 마감한 달"); if (!r.acct) o.push(r.raw ? "항목(자료에는 「" + r.raw + "」)" : "항목"); if (!r.amount) o.push("금액"); return o;
  }
  function soft(r) { if (r.skip) return ""; var a = []; if (r.low) a.push("글씨가 흐려 확실하지 않습니다. 원본과 견줘 주세요."); if (r.dup === "exact") a.push("장부에 똑같은 줄이 이미 있습니다."); if (r.dup === "sum") a.push("이 항목은 장부에 이미 " + won(r.dupAmt) + "이 있습니다. 합계를 또 넣으면 두 번 계산됩니다."); if (r.amount < 0) a.push("빼는 금액입니다."); return a.join(" "); }
  function acctOpts(typ, sel) { var h = {}, o = '<option value="">항목 고르기</option>'; B.accts.forEach(function (a) { if (typ && a.typ !== typ) return; (h[a.hang] = h[a.hang] || []).push(a); }); Object.keys(h).forEach(function (k) { o += '<optgroup label="' + esc(k) + '">' + h[k].map(function (a) { return '<option value="' + esc(a.typ + "|" + a.moku) + '"' + (sel === a.moku ? " selected" : "") + ">" + esc(a.moku) + "</option>"; }).join("") + "</optgroup>"; }); return o; }
  function sums() { var s = { "수입": 0, "지출": 0, n: 0, bad: 0, chk: 0 }; D.rows.forEach(function (r) { if (r.skip) return; s.n++; if (r.typ) s[r.typ] += r.amount; if (issues(r).length) s.bad++; else if (soft(r)) s.chk++; }); return s; }
  function vEdit() {
    var raws = {}; D.rows.forEach(function (r) { if (!r.skip && r.raw && !r.acct) (raws[r.typ + "|" + r.raw] = raws[r.typ + "|" + r.raw] || []).push(r); }); var rk = Object.keys(raws);
    var noD = D.rows.filter(function (r) { return !r.skip && !r.d; }).length;
    main().innerHTML = '<div class="tr-card"><div class="tr-row sp"><h2 style="margin:0;color:var(--g);font-size:1.15rem">' + (D.weekly ? "이번 주 헌금 확인" : "읽은 내용 확인") + '</h2><span class="mut">' + KIND[D.kind] + (D.file_name ? " · " + esc(D.file_name) : "") + "</span></div>" +
      '<div class="tr-row" style="margin-top:12px;align-items:flex-end"><label class="f" style="flex:2 1 260px">자료 이름<input id="eT" value="' + esc(D.title) + '" placeholder="예: 1월 첫째 주 헌금"></label><label class="f" style="flex:1 1 170px">회계<select id="eF">' + (B.funds || []).concat((B.funds || []).indexOf(D.fund) < 0 ? [D.fund] : []).map(function (f) { return "<option" + (f === D.fund ? " selected" : "") + ">" + esc(f) + "</option>"; }).join("") + '</select></label><span id="eO" class="tr-row"></span></div>' +
      (D.sheets && D.sheets.length > 1 ? '<div class="tr-note" style="margin-top:12px">파일 안에 표가 ' + D.sheets.length + "개 있습니다. 올릴 것만 고르세요. <span class=\"mut\">고르기를 바꾸면 아래에서 고친 내용은 처음으로 돌아갑니다.</span>" + D.sheets.map(function (s, i) { return '<label class="tr-row" style="margin-top:6px"><input type="checkbox" data-sh="' + i + '"' + (s.use ? " checked" : "") + "> <b>" + esc(s.name) + "</b> <span>" + (s.summary ? "항목별 합계표" : "명세") + " · " + num(s.rows.length) + "줄 · " + won(s.sums["수입"] + s.sums["지출"]) + "</span></label>"; }).join("") + "</div>" : "") +
      (D.note ? '<div class="tr-note" style="margin-top:12px">' + esc(D.note).replace(/\n/g, "<br>") + "</div>" : "") +
      (D.summary ? '<div class="tr-note" style="margin-top:12px"><b>항목별 합계만 있는 결산서입니다.</b> 날짜별 명세를 이미 올렸다면 이 자료는 올리지 마세요. 합계는 <label>날짜 <input type="date" id="eS" value="' + esc(D.period_to) + '"></label> 하루에 적힙니다. 주별 통계에는 맞지 않습니다.</div>' : "") + '<div id="eC"></div>' + (D.weekly ? '<div id="eW"></div>' : "") +
      (rk.length ? '<div class="tr-note bad" style="margin-top:12px"><b>항목표에 없는 이름 ' + rk.length + "가지</b> — 한 번 고르면 같은 이름이 모두 바뀝니다." + rk.slice(0, 40).map(function (k, i) { return '<div class="tr-row" style="margin-top:8px"><span style="min-width:150px">「' + esc(k.split("|").slice(1).join("|")) + "」 " + raws[k].length + '줄</span><select data-map="' + i + '" aria-label="바꿀 항목">' + acctOpts(raws[k][0].typ) + '</select><button class="b w s" data-new="' + i + '">새 항목으로 더하기</button></div>'; }).join("") + "</div>" : "") +
      (noD ? '<div class="tr-note bad" style="margin-top:12px"><label>날짜가 없는 ' + num(noD) + '줄에 한꺼번에 넣을 날짜 <input type="date" id="eD"></label></div>' : "") + "</div>" +
      '<div class="tr-card"><div class="tr-row sp" style="margin-bottom:10px"><label class="tr-row"><input type="checkbox" id="eOnly"' + (ONLY ? " checked" : "") + '> 살펴볼 줄만 보기</label><div class="tr-row"><button class="b w s" id="ePaste">엑셀에서 붙여넣기</button><button class="b w s" id="eAdd">한 줄 더하기</button></div></div><div id="eR"></div></div>' +
      '<div class="tr-bar tr-row sp"><div id="eSum" aria-live="polite"></div><div class="tr-row"><button class="b w" id="eSave"' + (D.weekly && !D.id ? " hidden" : "") + '>저장만 하기</button><button class="b" id="ePost">' + postText() + "</button></div></div>";
    var m = main(), q = function (s) { return m.querySelector(s); };
    q("#eT").oninput = function () { D.title = this.value; dirty(); }; q("#eF").onchange = function () { D.fund = this.value; dirty(); };
    m.querySelectorAll("[data-sh]").forEach(function (c) { c.onchange = function () { D.sheets[+c.dataset.sh].use = c.checked; Object.assign(D, fromSheets(D.sheets)); PAGE = 0; dirty(); vEdit(); }; });
    if (q("#eS")) q("#eS").onchange = function () { var v = this.value; if (!v) return; D.period_to = v; if (!D.period_from || D.period_from > v) D.period_from = v.slice(0, 7) + "-01"; D.rows.forEach(function (r) { r.d = v; }); dirty(); vEdit(); };
    if (q("#eD")) q("#eD").onchange = function () { var v = this.value; if (v.length !== 10 || v < "2000") return; D.rows.forEach(function (r) { if (!r.d) r.d = v; }); dirty(); vEdit(); };
    m.querySelectorAll("[data-map]").forEach(function (s) { s.onchange = function () { var a = s.value.split("|"); if (!a[1]) return; mapTo(raws[rk[+s.dataset.map]], a[0], a[1]); }; });
    m.querySelectorAll("[data-new]").forEach(function (b) { b.onclick = function () { var k = rk[+b.dataset.new], rs = raws[k]; newAcct(rs[0].typ || "수입", rs[0].raw).then(function (a) { if (a) mapTo(rs, a.typ, a.moku); }); }; });
    q("#eOnly").onchange = function () { ONLY = this.checked; PAGE = 0; rowsView(); };
    q("#eAdd").onclick = function () { D.rows.push(blank(D.rows[D.rows.length - 1])); ONLY = false; q("#eOnly").checked = false; PAGE = Math.floor((D.rows.length - 1) / 100); dirty(); rowsView(); var l = m.querySelectorAll("#eR [data-f=party]"); if (l.length) l[l.length - 1].focus(); };
    q("#ePaste").onclick = paste; q("#eSave").onclick = function () { var b = this; b.disabled = true; save().then(function () { b.disabled = false; b.textContent = "저장했습니다"; setTimeout(function () { b.textContent = "저장만 하기"; }, 2000); }).catch(function (e) { b.disabled = false; oops(e); }); };
    q("#ePost").onclick = function () { if (D.weekly && B.role !== "owner") send(this); else post(this); };
    origBtns(q("#eO"), D); rowsView();
  }
  function mapTo(rs, typ, moku) { var a = TRP.findAcct({ x: B.accts.filter(function (z) { return z.typ === typ && z.moku === moku; }) }, "x", typ) || B.accts.filter(function (z) { return z.typ === typ && z.moku === moku; })[0]; rs.forEach(function (r) { r.typ = typ; r.acct = moku; r.hang = a ? a.hang : ""; r.raw = ""; }); dirty(); vEdit(); }
  function newAcct(typ, name) {
    var hs = {}; B.accts.forEach(function (a) { hs[a.hang] = 1; });
    return modal("새 항목 더하기", '<div class="g"><label class="f">구분<select name="typ"><option' + (typ === "수입" ? " selected" : "") + ">수입</option><option" + (typ === "지출" ? " selected" : "") + '>지출</option></select></label><label class="f">항(큰 갈래)<input name="hang" list="hs"></label><datalist id="hs">' + Object.keys(hs).map(function (h) { return "<option>" + esc(h) + "</option>"; }).join("") + '</datalist><label class="f w">목(항목 이름)<input name="moku" value="' + esc(name) + '"></label></div>', [CANCEL, { t: "더하기", v: 1, check: function (f) { return f.hang && f.moku ? "" : "항과 목을 적어 주세요."; }, run: function (f) { return rpc("fin_acct_add", { p_typ: f.typ, p_hang: f.hang, p_moku: f.moku }).then(reB); } }]).then(function (r) { return r && { typ: r.f.typ, moku: r.f.moku }; });
  }
  function dirty() { D.dirty = true; }
  function paste() {
    modal("엑셀에서 붙여넣기", '<p>엑셀에서 표를 <b>머리글(날짜·항목·금액…)까지</b> 골라 복사한 뒤 아래에 붙여넣으세요.</p><textarea name="t" rows="9" style="width:100%"></textarea>', [CANCEL, { t: "표로 바꾸기", v: 1, check: function (f) { var p = TRP.parse(TRP.fromText(f.t), B.accts, { year: (PRAC ? B.today : B.today < B.start ? B.start : B.today).slice(0, 4) }); return p.length ? "" : "머리글을 찾지 못했습니다. 날짜·항목·금액 같은 제목 줄도 함께 복사해 주세요."; } }]).then(function (r) {
      if (!r) return; var o = fromSheets(TRP.parse(TRP.fromText(r.f.t), B.accts, { year: (PRAC ? B.today : B.today < B.start ? B.start : B.today).slice(0, 4) }));
      D.rows = D.rows.filter(function (x) { return x.amount || x.party; }).concat(o.rows); dirty(); vEdit();
    });
  }
  function rowsView() {
    var m = main(), box = m.querySelector("#eR"), list = D.rows.map(function (r, i) { return [r, i]; }); if (ONLY) { var some = list.filter(function (x) { return issues(x[0]).length || soft(x[0]); }); if (some.length) list = some; else { ONLY = false; m.querySelector("#eOnly").checked = false; } }
    var pages = Math.max(1, Math.ceil(list.length / 100)); PAGE = Math.min(PAGE, pages - 1);
    box.innerHTML = '<div class="tr-ed"><div class="tr-er h"><span></span><span>구분</span><span>날짜</span><span>항목</span><span>이름·거래처</span><span>적요</span><span style="text-align:right">금액</span><span></span></div>' + (list.slice(PAGE * 100, PAGE * 100 + 100).map(function (x) { return rowHtml(x[0], x[1]); }).join("") || '<p class="mut" style="padding:14px">' + (ONLY ? "살펴볼 줄이 없습니다." : "줄이 없습니다.") + "</p>") + "</div>" +
      (pages > 1 ? '<div class="tr-row" style="justify-content:center;margin-top:12px"><button class="b w s" data-pg="-1"' + (PAGE ? "" : " disabled") + ">앞</button><span>" + (PAGE + 1) + " / " + pages + '쪽</span><button class="b w s" data-pg="1"' + (PAGE < pages - 1 ? "" : " disabled") + ">다음</button></div>" : "");
    box.onclick = function (e) { var p = e.target.closest("[data-pg]"), x = e.target.closest(".x"); if (p) { PAGE += +p.dataset.pg; rowsView(); box.scrollIntoView({ block: "start" }); } if (x) { var i = +x.closest("[data-r]").dataset.r, r = D.rows[i]; if (r.orig) { r.skip = !r.skip; } else D.rows.splice(i, 1); dirty(); rowsView(); } };
    box.oninput = function (e) { var f = e.target.dataset.f; if (f === "amount") fmtMoney(e.target); if (f && f !== "skip" && f !== "acct" && f !== "typ") upd(e.target); }; box.onchange = function (e) { if (e.target.dataset.f) upd(e.target, true); };
    sumView();
  }
  function rowHtml(r, i) {
    var bad = issues(r), so = soft(r), c = function (k) { return bad.some(function (b) { return b.indexOf(k) === 0; }) ? " miss" : ""; };
    return '<div class="tr-er' + (r.skip ? " off" : bad.length ? " bad" : so ? " chk" : "") + '" data-r="' + i + '"><input class="c0" type="checkbox" data-f="skip" aria-label="이 줄 올리기"' + (r.skip ? "" : " checked") + '><select class="c1' + c("수입") + '" data-f="typ" aria-label="구분"><option value=""></option><option' + (r.typ === "수입" ? " selected" : "") + ">수입</option><option" + (r.typ === "지출" ? " selected" : "") + '>지출</option></select><input class="c2' + (c("날짜") || c("실제") || c("이미")) + '" type="date" data-f="d" aria-label="날짜" value="' + esc(r.d) + '"><select class="c3' + c("항목") + '" data-f="acct" aria-label="항목">' + acctOpts(r.typ, r.acct) + '</select><input class="c4" data-f="party" aria-label="이름·거래처" value="' + esc(r.party) + '"><input class="c5" data-f="memo" aria-label="적요" value="' + esc(r.memo) + '"><input class="c6 amt' + c("금액") + '" data-f="amount" inputmode="numeric" aria-label="금액" value="' + (r.amount ? num(r.amount) : "") + '"><button class="x" aria-label="' + (r.skip ? "되살리기" : "이 줄 빼기") + '">' + (r.skip ? "↺" : "×") + "</button>" +
      (bad.length || so ? '<div class="why">' + (bad.length ? "확인: " + esc(bad.join(", ")) + ". " : "") + esc(so) + "</div>" : "") + "</div>";
  }
  function upd(el, redraw) {
    var box = el.closest("[data-r]"), i = +box.dataset.r, r = D.rows[i], f = el.dataset.f; dirty();
    if (f === "skip") r.skip = !el.checked; else if (f === "amount") r.amount = TRP.money(el.value) || 0; else if (f === "acct") { var a = el.value.split("|"); r.acct = a[1] || ""; if (a[1]) { r.typ = a[0]; r.raw = ""; var x = B.accts.filter(function (z) { return z.typ === a[0] && z.moku === a[1]; })[0]; r.hang = x ? x.hang : ""; } } else if (f === "typ") { if (r.typ !== el.value) { r.typ = el.value; r.acct = ""; } } else r[f] = el.value;
    r.dup = null; if (redraw) { var t = document.createElement("div"); t.innerHTML = rowHtml(r, i); var act = f, n = t.firstChild; box.replaceWith(n); if (document.activeElement === document.body) { var g = n.querySelector('[data-f="' + act + '"]'); if (g) g.focus(); } } sumView();
  }
  function sumView() {
    var s = sums(), m = main(), line = function (t, v, st) { if (st === null || st === undefined) return ""; var d = v - st; return '<div class="tr-note ' + (d ? "bad" : "good") + '" style="margin:12px 0 0">' + t + ": 읽은 합계 " + won(v) + " · 자료에 적힌 합계 " + won(st) + (d ? " — <b>" + won(Math.abs(d)) + (d < 0 ? " 모자랍니다" : " 많습니다") + ". 빠지거나 잘못 읽은 줄이 있는지 보세요.</b>" : " — <b>맞습니다.</b>") + "</div>"; };
    m.querySelector("#eSum").innerHTML = "<b>" + num(s.n) + '줄</b> · <span class="dot i"></span>수입 <b>' + won(s["수입"]) + '</b> · <span class="dot o"></span>지출 <b>' + won(s["지출"]) + "</b>" + (s.bad ? ' · <b style="color:var(--red)">고칠 줄 ' + s.bad + "</b>" : "") + (s.chk ? ' · <span style="color:#614500">살펴볼 줄 ' + s.chk + "</span>" : "");
    if (m.querySelector("#eW")) m.querySelector("#eW").innerHTML = wkTable();
    m.querySelector("#eC").innerHTML = line("수입", s["수입"], D.stated_in) + line("지출", s["지출"], D.stated_out);
  }
  function save(send) {
    if (!D.title.trim()) return Promise.reject(new Error("자료 이름을 적어 주세요."));
    var doc = D, up = doc.id || doc.file_paths ? Promise.resolve(doc.file_paths || []) : doc.files.reduce(function (p, f) { return p.then(function (a) { return (f.hash ? Promise.resolve(f.hash) : hash(f.blob)).then(function (h) { return put(B.uid + "/" + B.today.slice(0, 4) + "/" + h.slice(0, 32) + "." + f.ext, f.blob, f.type); }).then(function (x) { a.push(x); return a; }); }); }, Promise.resolve([]));
    return up.then(function (paths) { doc.file_paths = paths; return rpc(send ? "fin_weekly_send" : "fin_batch_save", { p: { id: doc.id, title: doc.title, kind: doc.kind, summary: doc.summary, fund: doc.fund, practice: doc.practice, period_from: doc.period_from, period_to: doc.period_to, file_name: doc.file_name, file_paths: paths, file_hash: doc.file_hash, stated_in: doc.stated_in, stated_out: doc.stated_out, replaces: doc.replaces, note: doc.note, rows: doc.rows.map(function (r) { return { id: r.id, typ: r.typ, d: r.d, hang: r.hang, acct: r.acct || r.raw, party: r.party, memo: r.memo, method: r.method, amount: r.amount, skip: r.skip, orig: r.orig }; }) } }); })
      .then(function (r) { doc.id = r.id; doc.dirty = false; return r.id; });
  }
  function postText() { return D && D.weekly ? (B.role === "owner" ? "확인했습니다 · 장부에 넣기" : D.sent ? "고쳐서 다시 보내기" : "목사님께 보내기") : D && D.practice ? "연습장에 올리기" : "장부에 올리기"; }
  function send(btn) {
    var s = sums(); if (s.bad) { ONLY = true; PAGE = 0; main().querySelector("#eOnly").checked = true; rowsView(); return say("아직 고칠 줄이 있습니다", s.bad + "줄에 날짜·항목·금액이 빠졌거나 맞지 않습니다. 그 줄만 모아 보여 드립니다."); }
    if (!s.n) return say("보낼 줄이 없습니다", "한 줄 이상 있어야 합니다.");
    var off = D.stated_in !== null && D.stated_in !== undefined && +D.stated_in !== s["수입"];
    modal("목사님께 보내기", '<p style="font-size:1.1em">' + num(s.n) + "줄 · <b>" + won(s["수입"]) + "</b></p>" + (off ? '<div class="tr-note bad">내역서에 적힌 총합계(' + won(D.stated_in) + ")와 다릅니다. 그래도 보낼까요?</div>" : "") + "<p>목사님이 확인하시면 장부에 들어갑니다.</p>", [CANCEL, { t: "보내기", v: 1 }]).then(function (ok) {
      if (!ok) return; btn.disabled = true; btn.textContent = "보내는 중…";
      return save(true).then(function () { D = null; go("home"); root.scrollIntoView(); return say("목사님께 보냈습니다", "목사님께 알림이 갑니다. 확인하시면 장부에 들어갑니다."); });
    }).catch(function (e) { btn.disabled = false; btn.textContent = postText(); oops(e); });
  }
  function post(btn, force) {
    var s = sums(); if (s.bad) { ONLY = true; PAGE = 0; main().querySelector("#eOnly").checked = true; rowsView(); return say("아직 고칠 줄이 있습니다", s.bad + "줄에 날짜·항목·금액이 빠졌거나 맞지 않습니다. 그 줄만 모아 보여 드립니다."); }
    if (!s.n) return say("올릴 줄이 없습니다", "한 줄 이상 적어 주세요.");
    var off = [["수입", D.stated_in], ["지출", D.stated_out]].filter(function (x) { return x[1] !== null && x[1] !== undefined && +x[1] !== s[x[0]]; });
    var ask = force ? Promise.resolve(1) : modal(D.practice ? "연습장에 올리기" : "장부에 올리기", '<p style="font-size:1.1em">' + num(s.n) + "줄 · 수입 <b>" + won(s["수입"]) + "</b> · 지출 <b>" + won(s["지출"]) + "</b></p>" + (off.length ? '<div class="tr-note bad">자료에 적힌 ' + off.map(function (x) { return x[0] + " 합계(" + won(x[1]) + ")"; }).join(", ") + "와 다릅니다. 그래도 올릴까요?</div>" : "") + (D.replaces ? "<p>옛 자료는 저절로 내려갑니다.</p>" : ""), [CANCEL, { t: "올리기", v: 1 }]);
    ask.then(function (ok) {
      if (!ok) return; btn.disabled = true; btn.textContent = "올리는 중…"; var id;
      return save(D.weekly && !D.sent).then(function (x) { id = x; if (D.weekly) D.sent = 1; return rpc("fin_batch_post", { p_id: id, p_force: !!force }); }).then(function (r) {
        if (r.ok) { D = null; return reB().then(function () { return rpc("fin_batch_get", { p_id: id }); }).then(function (g) { go("one", g); root.scrollIntoView(); }); }
        btn.disabled = false; btn.textContent = postText(); return dups(r.check, btn);
      });
    }).catch(function (e) { btn.disabled = false; btn.textContent = postText(); oops(e); });
  }
  function dups(c, btn) {
    c.rows.forEach(function (x) { var r = D.rows[x.ord - 1]; if (r) { r.dup = x.why; r.dupAmt = x.amt; } }); rowsView();
    var ex = c.rows.filter(function (x) { return x.why === "exact"; }).length, su = c.rows.length - ex, n = sums().n;
    var all = D.weekly && c.rows.length && +c.day === sums()["수입"], b = [CANCEL, { t: "그래도 모두 올리기", v: "all", c: "r" }]; if (all) b = [CANCEL, { t: "이미 다 있으니 이 자료 치우기", v: "drop" }]; else if (c.rows.length && c.rows.length < n) b.push({ t: "겹친 줄 빼고 올리기", v: "skip" }); else if (D.weekly && c.rows.length) b.push({ t: "이미 다 있으니 이 자료 치우기", v: "drop" });
    return modal("이미 장부에 있는 것과 겹칩니다", "<p>" + (c.files.length ? "같은 파일을 이미 올렸습니다: <b>" + c.files.map(function (f) { return esc(f.title); }).join(", ") + "</b><br>" : "") + (ex ? "날짜·항목·이름·금액이 똑같은 줄 <b>" + ex + "줄</b><br>" : "") + (su ? "장부에 이미 있는 항목의 합계 <b>" + su + "줄</b><br>" : "") + (D.weekly && +c.day ? "그날 장부에 이미 있는 헌금: <b>" + won(c.day) + "</b>" + (all ? " (이 내역서와 같은 금액)" : "") : "") + "</p><p class=\"mut\">그대로 올리면 두 번 계산될 수 있습니다.</p>", b).then(function (r) {
      if (!r) { ONLY = c.rows.length > 0; main().querySelector("#eOnly").checked = ONLY; PAGE = 0; return rowsView(); }
      if (r.v === "drop") return rpc("fin_batch_act", { p_id: D.id, p_act: "discard", p_reason: "장부에 이미 모두 있음" }).then(function () { D = null; go("home"); }).catch(oops);
      if (r.v === "skip") D.rows.forEach(function (x) { if (x.dup) x.skip = true; }); return post(btn, true);
    });
  }
  function origBtns(box, b) {
    if (!box) return; var fs = b.files && b.files.length ? b.files.map(function (f) { return { blob: f.blob, ext: f.ext }; }) : (b.file_paths || []).map(function (p) { return { path: p, ext: p.split(".").pop() }; });
    box.innerHTML = fs.map(function (f, i) { return '<button class="b w s" data-o="' + i + '">원본' + (fs.length > 1 ? " " + (i + 1) : "") + " 보기</button>"; }).join("");
    box.onclick = function (e) {
      var x = e.target.closest("[data-o]"); if (!x) return; var f = fs[+x.dataset.o], seeable = /^(jpg|png|pdf)$/.test(f.ext), w = seeable ? window.open("", "_blank") : null;
      (f.blob ? Promise.resolve(f.blob) : call(SB + "/storage/v1/object/authenticated/fin-docs/" + f.path).then(function (r) { if (!r.ok) throw new Error("원본을 불러오지 못했습니다."); return r.blob(); })).then(function (bl) {
        var u = URL.createObjectURL(seeable ? new Blob([bl], { type: f.ext === "pdf" ? "application/pdf" : "image/jpeg" }) : bl); if (w) w.location = u; else { var a = document.createElement("a"); a.href = u; a.download = b.file_name || "원본." + f.ext; a.click(); }
      }).catch(function (er) { if (w) w.close(); oops(er); });
    };
  }

  // ───────── 올린 자료 ─────────
  function vList() {
    load("불러오는 중입니다…", rpc("fin_batch_list", { p_practice: PRAC }), function (list) {
      var f = "live"; main().innerHTML = '<div class="tr-card"><div class="tr-row sp" style="margin-bottom:12px"><h2 style="margin:0;font-size:1.15rem;color:var(--g)">올린 자료</h2><select id="lF" aria-label="보기"><option value="live">확인 중 + 장부에 있는 것</option><option value="draft">확인 중</option><option value="posted">장부에 있음</option><option value="gone">내리거나 치운 것</option></select></div><div id="lB"></div></div>';
      function show() { main().querySelector("#lB").innerHTML = batchTable(list.filter(function (b) { var gone = b.status === "withdrawn" || b.status === "discarded"; return f === "live" ? !gone : f === "gone" ? gone : b.status === f; })); bindBatches(); }
      main().querySelector("#lF").onchange = function () { f = this.value; show(); }; show(); badge(list.filter(function (b) { return b.status === "draft"; }).length);
    });
  }
  function vOne(r) {
    var b = r.batch, can = mine(b), live = r.rows.filter(function (x) { return !x.skip; }), s = { "수입": 0, "지출": 0 }; live.forEach(function (x) { if (x.typ) s[x.typ] += +x.amount; }); var pg = 0;
    var bt = ""; if (can) { if (b.status === "posted" && isHead()) bt = '<button class="b w" data-a="replace">새 자료로 바꾸기</button><button class="b r" data-a="withdraw">장부에서 내리기</button>'; if (b.status === "withdrawn" || b.status === "discarded") bt = '<button class="b" data-a="reopen">다시 고쳐 올리기</button>' + (b.status === "withdrawn" ? '<button class="b w" data-a="discard">치우기</button>' : ""); if (b.status === "draft") bt = '<button class="b" data-a="edit">고치기</button>'; }
    main().innerHTML = '<div class="tr-card"><div class="tr-row sp"><div><h2 style="margin:0;font-size:1.25rem;color:var(--g)">' + esc(b.title) + ' <span class="tag ' + b.status + '">' + STAT[b.status] + '</span></h2><div class="mut">' + KIND[b.kind] + " · " + esc(b.fund) + " · " + esc(b.created_name) + " 올림 · " + when(b.created_at) + '</div></div><div class="tr-row" id="oB">' + bt + '</div></div><div class="tr-row" style="margin-top:12px"><span><b>' + num(live.length) + '줄</b></span><span><span class="dot i"></span>수입 <b>' + won(s["수입"]) + '</b></span><span><span class="dot o"></span>지출 <b>' + won(s["지출"]) + '</b></span><span id="oO" class="tr-row"></span></div></div>' +
      '<div class="tr-card"><div id="oR"></div></div><div class="tr-card"><h2>이 자료의 기록</h2>' + histHtml(r.hist, true) + "</div>";
    origBtns(main().querySelector("#oO"), b);
    function rows() {
      var pages = Math.max(1, Math.ceil(r.rows.length / 200)), ed = isHead() && b.status === "posted";
      main().querySelector("#oR").innerHTML = '<div class="tr-tw"><table><thead><tr><th>날짜</th><th>항목</th><th>이름·거래처</th><th>적요</th><th class="n">금액</th>' + (ed ? "<th></th>" : "") + "</tr></thead><tbody>" + r.rows.slice(pg * 200, pg * 200 + 200).map(function (x) { return "<tr" + (x.skip ? ' style="opacity:.45;text-decoration:line-through"' : "") + "><td>" + esc((x.d || "").replace(/-/g, ".")) + '</td><td><span class="dot ' + (x.typ === "수입" ? "i" : "o") + '"></span>' + esc(x.acct) + "</td><td>" + esc(x.party) + "</td><td>" + esc(x.memo) + chgHtml(x) + '</td><td class="n">' + num(x.amount) + "</td>" + (ed ? '<td class="n">' + (x.skip ? "뺀 줄" : '<button class="b w s" data-e="' + x.id + '">고치기</button>') + "</td>" : "") + "</tr>"; }).join("") + "</tbody></table></div>" + (pages > 1 ? '<div class="tr-row" style="justify-content:center;margin-top:12px"><button class="b w s" data-pg="-1"' + (pg ? "" : " disabled") + ">앞</button><span>" + (pg + 1) + " / " + pages + '</span><button class="b w s" data-pg="1"' + (pg < pages - 1 ? "" : " disabled") + ">다음</button></div>" : "");
    }
    rows(); var again = function () { openBatch(b.id); };
    main().querySelector("#oR").onclick = function (e) { var p = e.target.closest("[data-pg]"), x = e.target.closest("[data-e]"); if (p) { pg += +p.dataset.pg; rows(); } if (x) editRow(r.rows.filter(function (y) { return y.id === +x.dataset.e; })[0], again); };
    main().querySelector("#oB").onclick = function (e) {
      var a = (e.target.closest("[data-a]") || {}).dataset; if (!a) return; a = a.a;
      if (a === "edit") return again(); if (a === "replace") return go("up", b);
      if (a === "withdraw") return askWhy("장부에서 내리기", "「" + esc(b.title) + "」의 " + num(live.length) + "줄(수입 " + won(s["수입"]) + ", 지출 " + won(s["지출"]) + ")이 장부와 통계에서 빠집니다. 내린 자료는 남아 있어 다시 올릴 수 있습니다.", "내리기", function (w) { return rpc("fin_batch_act", { p_id: b.id, p_act: "withdraw", p_reason: w }); }).then(function (x) { if (x) again(); });
      rpc("fin_batch_act", { p_id: b.id, p_act: a, p_reason: null }).then(function () { if (a === "discard") go("list"); else again(); }).catch(oops);
    };
  }
  function editRow(x, then) {
    var W = function (f) { return f.why ? "" : "고치는 까닭을 적어 주세요."; }, id = x.row_id || x.id;
    return modal("한 줄 고치기", '<div class="g"><label class="f">날짜<input type="date" name="d" value="' + esc(x.d) + '"></label><label class="f">항목<select name="acct">' + acctOpts(x.typ, x.acct) + '</select></label><label class="f">이름·거래처<input name="party" value="' + esc(x.party) + '"></label><label class="f">금액<input name="amount" inputmode="numeric" data-money value="' + num(x.amount) + '" style="text-align:right"></label><label class="f w">적요<input name="memo" value="' + esc(x.memo) + '"></label><label class="f w">고치는 까닭 (기록에 남습니다)<input name="why" placeholder="예: 금액을 잘못 셈"></label></div>',
      [{ t: "이 줄 빼기", v: 2, c: "r", check: W, run: function (f) { return rpc("fin_row_edit", { p_row: id, p: { remove: true }, p_reason: f.why }); } }, CANCEL, { t: "고치기", v: 1, check: function (f) { return !f.d ? "날짜를 적어 주세요." : !f.acct ? "항목을 골라 주세요." : !TRP.money(f.amount) ? "금액을 적어 주세요." : W(f); }, run: function (f) { return rpc("fin_row_edit", { p_row: id, p: { d: f.d, acct: f.acct.split("|")[1], party: f.party, amount: TRP.money(f.amount), memo: f.memo }, p_reason: f.why }); } }]).then(function (r) { if (r) then(); });
  }

  // ───────── 장부 ─────────
  function vLedger() {
    if (!LQ) { var y = B.today.slice(0, 4); LQ = { from: y + "-01-01", to: y + "-12-31", typ: "지출", acct: "", fund: "", q: "", off: 0 }; }
    main().innerHTML = '<div class="tr-card"><div class="tr-mode" id="gM" role="group" aria-label="볼 내역" style="margin-bottom:14px">' + [["지출", "지출 내역"], ["수입", "수입 내역"], ["일천번", "일천번헌금"], ["", "함께 보기"]].map(function (x) { return '<button data-t="' + x[0] + '" class="' + (LQ.typ === x[0] ? "on" : "") + '" aria-pressed="' + (LQ.typ === x[0]) + '">' + x[1] + "</button>"; }).join("") + '</div><div class="tr-row" style="align-items:flex-end"><label class="f">부터<input type="date" id="gA" value="' + LQ.from + '"></label><label class="f">까지<input type="date" id="gB" value="' + LQ.to + '"></label><label class="f" style="display:none">구분<select id="gT"><option value="">모두</option><option>수입</option><option>지출</option><option>일천번</option></select></label><label class="f">항목<select id="gK"></select></label><label class="f">회계<select id="gF"><option value="">모두</option>' + (B.funds || []).map(function (f) { return "<option" + (LQ.fund === f ? " selected" : "") + ">" + esc(f) + "</option>"; }).join("") + '</select></label><label class="f" style="flex:1 1 160px">찾기<input id="gQ" value="' + esc(LQ.q) + '" placeholder="이름, 적요, 금액"></label><button class="b" id="gGo">보기</button><button class="b w" id="gX">엑셀로 받기</button></div></div><div class="tr-card" id="gR"></div>';
    var m = main(), q = function (s) { return m.querySelector(s); }; q("#gT").value = LQ.typ; var ko = function () { q("#gK").innerHTML = acctOpts(q("#gT").value === "일천번" ? "수입" : q("#gT").value).replace("항목 고르기", "모두"); }; ko(); if (LQ.acct) q("#gK").value = LQ.typ + "|" + LQ.acct; q("#gM").onclick = function (e) { var b = e.target.closest("button"); if (!b || b.dataset.t === LQ.typ) return; q("#gT").value = b.dataset.t; ko(); read(); q("#gM").querySelectorAll("button").forEach(function (x) { x.className = x === b ? "on" : ""; x.setAttribute("aria-pressed", x === b); }); show(); };
    var P = function (o) { var il = LQ.typ === "일천번"; return { p: Object.assign({ from: LQ.from, to: LQ.to, typ: il ? "수입" : LQ.typ, acct: il ? ILC : LQ.acct, fund: LQ.fund, q: LQ.q, practice: PRAC, limit: 20000, offset: 0 }, o) }; };
    // 한 번에 받아 일천번을 가른다(일천번을 고른 때만 일천번, 그 밖에는 뺀다)
    function fetchL() { var il = LQ.typ === "일천번" || LQ.acct === ILC; return rpc("fin_ledger", P()).then(function (r) { var more = r.n > r.rows.length; if (!il) { r.rows = r.rows.filter(function (x) { return !isIlc(x); }); r.n = r.rows.length; } var S = { "수입": 0, "지출": 0 }; r.rows.forEach(function (x) { S[x.typ] += +x.amount; }); if (!more) { r.income = S["수입"]; r.expense = S["지출"]; } r.more = more; return r; }); }
    function read() { var k = q("#gK").value.split("|"); LQ = { from: q("#gA").value || LQ.from, to: q("#gB").value || LQ.to, typ: q("#gT").value, acct: k[1] || "", fund: q("#gF").value, q: q("#gQ").value.trim(), off: 0 }; }
    function show() {
      var k = busyN; q("#gR").innerHTML = '<p class="tr-spin">찾는 중입니다…</p>'; fetchL().then(function (r) {
        if (k !== busyN) return; var all = r.rows; r.rows = all.slice(LQ.off, LQ.off + 500); var pages = Math.ceil(r.n / 500) || 1, pg = LQ.off / 500, one = LQ.typ;
        q("#gR").innerHTML = '<div class="tr-row" style="margin-bottom:10px"><b>' + num(r.n) + '건</b>' + (one !== "지출" ? '<span><span class="dot i"></span>수입 <b>' + won(r.income) + "</b></span>" : "") + (one !== "수입" && one !== "일천번" ? '<span><span class="dot o"></span>지출 <b>' + won(r.expense) + "</b></span>" : "") + (one ? "" : "<span>차액 <b>" + won(r.income - r.expense) + "</b></span>") + "</div>" + (r.rows.length ? '<div class="tr-tw"><table><thead><tr><th>날짜</th><th>항</th><th>항목</th><th>이름·거래처</th><th>적요</th>' + (one ? '<th class="n">금액</th>' : '<th class="n">수입</th><th class="n">지출</th>') + '<th></th></tr></thead><tbody>' + r.rows.map(function (x, i) { return "<tr><td>" + x.d.replace(/-/g, ".") + "</td><td>" + esc(x.hang) + "</td><td>" + esc(x.acct) + "</td><td>" + esc(x.party) + "</td><td>" + esc(x.memo) + chgHtml(x) + '</td><td class="n">' + (one ? num(x.amount) : (x.typ === "수입" ? num(x.amount) : "") + '</td><td class="n">' + (x.typ === "지출" ? num(x.amount) : "")) + '</td><td class="n">' + (x.row_id ? (isHead() ? '<button class="b w s" data-e="' + i + '">고치기</button>' : "") : '<span class="mut">재정관리</span>') + "</td></tr>"; }).join("") + "</tbody></table></div>" + (pages > 1 ? '<div class="tr-row" style="justify-content:center;margin-top:12px"><button class="b w s" data-pg="-1"' + (pg ? "" : " disabled") + ">앞</button><span>" + (pg + 1) + " / " + pages + '</span><button class="b w s" data-pg="1"' + (pg < pages - 1 ? "" : " disabled") + ">다음</button></div>" : "") + '<p class="mut" style="margin:10px 0 0">「재정관리」라고 적힌 줄은 재정관리나 청구·결재에서 들어온 것이라 그곳에서 고칩니다.</p>' : '<p class="mut">이 조건에 맞는 줄이 없습니다.</p>');
        q("#gR").onclick = function (e) { var p = e.target.closest("[data-pg]"), x = e.target.closest("[data-e]"); if (p) { LQ.off += 500 * +p.dataset.pg; show(); } if (x) editRow(r.rows[+x.dataset.e], show); };
      }).catch(function (e) { if (k === busyN) q("#gR").innerHTML = '<div class="tr-note bad">' + esc(e.message) + "</div>"; });
    }
    q("#gGo").onclick = function () { read(); show(); }; q("#gQ").onkeydown = function (e) { if (e.key === "Enter") { read(); show(); } };
    q("#gX").onclick = function () { read(); Promise.all([needX(), fetchL()]).then(function (z) { var r = z[1]; excel("장부_" + LQ.from + "_" + LQ.to, [["장부", [["날짜", "구분", "항", "목", "이름·거래처", "적요", "수입", "지출", "회계", "고친 기록"]].concat(r.rows.slice().reverse().map(function (x) { return [x.d, x.typ, x.hang, x.acct, x.party, x.memo, x.typ === "수입" ? +x.amount : null, x.typ === "지출" ? +x.amount : null, x.fund, (x.chg || []).map(function (c) { return num(c.before && c.before.amount) + " → " + num(c.after && c.after.amount) + " (" + c.who + ", " + when(c.at) + ", " + (c.reason || "") + ")"; }).join(" / ")]; })).concat([["합계", "", "", "", "", "", +r.income, +r.expense, "", ""]])]]); if (r.more) say("일부만 받았습니다", "2만 건까지 받을 수 있습니다. 기간을 나눠 주세요."); }).catch(oops); }; show();
  }
  function excel(name, sheets) { var wb = XLSX.utils.book_new(); sheets.forEach(function (s) { var ws = XLSX.utils.aoa_to_sheet(s[1]); Object.keys(ws).forEach(function (k) { if (ws[k].t === "n") ws[k].z = "#,##0"; }); ws["!cols"] = (s[1][0] || []).map(function (_, i) { return { wch: Math.min(36, Math.max.apply(null, s[1].slice(0, 300).map(function (r) { return String(r[i] == null ? "" : r[i]).length * 1.7 + 2; }))) }; }); XLSX.utils.book_append_sheet(wb, ws, s[0]); }); XLSX.writeFile(wb, "노진교회_" + name + (PRAC ? "_연습" : "") + ".xlsx"); }

  // ───────── 통계 ─────────
  function vStats() {
    if (!SQ) SQ = { unit: "month", year: +B.today.slice(0, 4), m: 0, fund: "" };
    var cur = +B.today.slice(0, 4), ys = []; for (var y = Math.max(cur, +B.start.slice(0, 4)); y >= 2026; y--) ys.push(y); if (ys.indexOf(SQ.year) < 0) ys.push(SQ.year);
    var from, to; if (SQ.unit === "year") { from = "2017-01-01"; to = (cur + 1) + "-12-31"; } else if (SQ.unit === "week") { if (SQ.m) { from = SQ.year + "-" + pad(SQ.m) + "-01"; to = mEnd(from.slice(0, 7)); } else { from = SQ.year + "-01-01"; to = SQ.year + "-12-31"; } } else { from = SQ.year + "-01-01"; to = SQ.year + "-12-31"; }
    load("통계를 내는 중입니다…", rpc("fin_stats", { p_from: from, p_to: to, p_unit: SQ.unit, p_practice: PRAC, p_fund: SQ.fund || null }), function (st) {
      var ilc = 0; if (SQ.fund !== ILC) st = st.filter(function (x) { if (isIlc(x)) ilc += +x.amt; return !isIlc(x); });
      var ps = [], lab = {}, d;
      if (SQ.unit === "month") for (var i = 1; i <= 12; i++) { d = SQ.year + "-" + pad(i) + "-01"; ps.push(d); lab[d] = i + "월"; }
      else if (SQ.unit === "week") for (d = plus(from, -dt(from).getUTCDay()); d <= to; d = plus(d, 7)) { ps.push(d); lab[d] = +d.slice(5, 7) + "/" + +d.slice(8, 10); }
      else { st.forEach(function (x) { if (ps.indexOf(x.p) < 0) ps.push(x.p); }); ps.sort(); ps.forEach(function (p) { lab[p] = p.slice(0, 4) + "년"; }); }
      var T = {}, A = {}, I = 0, E = 0; ps.forEach(function (p) { T[p] = { i: 0, e: 0 }; });
      st.forEach(function (x) { var a = +x.amt, k = x.typ + "|" + x.hang + "|" + x.acct; if (!T[x.p]) return; if (x.typ === "수입") { T[x.p].i += a; I += a; } else { T[x.p].e += a; E += a; } var z = A[k] = A[k] || { typ: x.typ, hang: x.hang, acct: x.acct, sum: 0, by: {} }; z.sum += a; z.by[x.p] = (z.by[x.p] || 0) + a; });
      var ord = {}; B.accts.forEach(function (a, i) { ord[a.typ + a.moku] = i; }); var items = Object.keys(A).map(function (k) { return A[k]; }).sort(function (a, b) { return (ord[a.typ + a.acct] === undefined ? 999 : ord[a.typ + a.acct]) - (ord[b.typ + b.acct] === undefined ? 999 : ord[b.typ + b.acct]); });
      var whole = SQ.unit !== "year" && !(SQ.unit === "week" && SQ.m), main1 = !SQ.fund || SQ.fund === "일반회계", carry = !PRAC && main1 ? B.carry[SQ.year] : undefined, hasC = carry !== undefined && carry !== null && carry !== "";
      var bud = whole && !PRAC && main1 && SQ.year === cur ? B.bud : whole && main1 ? B.bud : {};
      var title = SQ.unit === "year" ? "연별" : SQ.unit === "week" ? SQ.year + "년 " + (SQ.m ? SQ.m + "월 " : "") + "주별" : SQ.year + "년 월별";
      main().innerHTML = '<div class="tr-card"><div class="tr-row sp"><div class="tr-row"><div class="tr-mode" id="sU" role="group" aria-label="단위">' + [["week", "주별"], ["month", "월별"], ["year", "연별"]].map(function (u) { return '<button data-u="' + u[0] + '" class="' + (SQ.unit === u[0] ? "on" : "") + '" aria-pressed="' + (SQ.unit === u[0]) + '">' + u[1] + "</button>"; }).join("") + "</div>" + (SQ.unit !== "year" ? '<select id="sY" aria-label="연도">' + ys.map(function (y) { return '<option value="' + y + '"' + (y === SQ.year ? " selected" : "") + ">" + y + "년</option>"; }).join("") + "</select>" : "") + (SQ.unit === "week" ? '<select id="sM" aria-label="달"><option value="0">한 해 모두</option>' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (m) { return '<option value="' + m + '"' + (m === SQ.m ? " selected" : "") + ">" + m + "월</option>"; }).join("") + "</select>" : "") + '<select id="sF" aria-label="회계"><option value="">모든 회계</option>' + (B.funds || []).map(function (f) { return "<option" + (SQ.fund === f ? " selected" : "") + ">" + esc(f) + "</option>"; }).join("") + '</select></div><div class="tr-row"><button class="b w s" id="sX">엑셀로 받기</button><button class="b w s" id="sP">보고서 인쇄</button></div></div></div>' +
        '<div class="tr-kpi">' + (hasC && whole ? "<div><span>지난해에서 넘어온 돈</span><b>" + won(carry) + "</b></div>" : "") + '<div><span><span class="dot i"></span>수입</span><b>' + won(I) + '</b></div><div><span><span class="dot o"></span>지출</span><b>' + won(E) + "</b></div><div><span>" + (hasC && whole ? "남은 돈 (이월금 + 수입 − 지출)" : "수입 − 지출") + "</span><b>" + won(I - E + (hasC && whole ? +carry : 0)) + "</b></div>" + (ilc ? "<div><span>일천번헌금 (따로 관리)</span><b>" + won(ilc) + "</b></div>" : "") + "</div>" +
        (!st.length ? '<div class="tr-card">이 기간에는 장부에 적힌 것이 없습니다.</div>' : '<div class="tr-card"><div class="tr-row sp"><h2 style="margin:0;font-size:1.15rem;color:var(--g)">' + title + ' 수입과 지출</h2><span><span class="dot i"></span>수입 &nbsp; <span class="dot o"></span>지출</span></div><div class="tr-ch" id="sC"></div></div>' +
        '<div class="tr-two">' + ["수입", "지출"].map(function (t) { var l = items.filter(function (x) { return x.typ === t && x.sum > 0; }).sort(function (a, b) { return b.sum - a.sum; }), tot = t === "수입" ? I : E, top = l.slice(0, 9), rest = l.slice(9).reduce(function (s, x) { return s + x.sum; }, 0); if (rest) top.push({ acct: "그 밖", sum: rest }); var mx = Math.max.apply(null, top.map(function (x) { return x.sum; }).concat(1)); return '<div class="tr-card"><h2>' + t + ' 항목별</h2><div class="tr-hb">' + (top.map(function (x) { return "<span>" + esc(x.acct) + '</span><i style="width:' + (x.sum / mx * 100).toFixed(1) + "%;background:var(--" + (t === "수입" ? "in" : "out") + ')"></i><span style="text-align:right;white-space:nowrap">' + num(x.sum) + ' <span class="mut">' + (x.sum / tot * 100).toFixed(0) + "%</span></span>"; }).join("") || '<span class="mut">없습니다.</span>') + "</div></div>"; }).join("") + "</div>" +
        '<div class="tr-card"><h2>' + title + ' 표</h2><div class="tr-tw">' + matrix(ps, lab, items, T, bud) + "</div></div>");
      var m = main(), q = function (s) { return m.querySelector(s); }; q("#sU").onclick = function (e) { var b = e.target.closest("button"); if (b) { SQ.unit = b.dataset.u; go("stats"); } }; if (q("#sY")) q("#sY").onchange = function () { SQ.year = +this.value; go("stats"); }; if (q("#sM")) q("#sM").onchange = function () { SQ.m = +this.value; go("stats"); }; q("#sF").onchange = function () { SQ.fund = this.value; go("stats"); };
      if (q("#sC")) chart(q("#sC"), ps, lab, T);
      q("#sX").onclick = function () { needX().then(function () { excel(title.replace(/\s/g, "") + "통계", [[title, [["구분", "항", "목", "합계"].concat(ps.map(function (p) { return lab[p]; }))].concat(items.map(function (x) { return [x.typ, x.hang, x.acct, x.sum].concat(ps.map(function (p) { return x.by[p] || 0; })); })).concat([["수입 합계", "", "", I].concat(ps.map(function (p) { return T[p].i; })), ["지출 합계", "", "", E].concat(ps.map(function (p) { return T[p].e; })), ["차액", "", "", I - E].concat(ps.map(function (p) { return T[p].i - T[p].e; }))])]]); }).catch(oops); };
      q("#sP").onclick = function () { report(title, items, I, E, bud, hasC && whole ? +carry : null, ps, lab, T); };
    });
  }
  function matrix(ps, lab, items, T, bud) {
    var hasB = Object.keys(bud).length > 0, h = "<table><thead><tr><th>항목</th>" + (hasB ? '<th class="n">예산</th><th class="n">집행률</th>' : "") + '<th class="n">합계</th>' + ps.map(function (p) { return '<th class="n">' + lab[p] + "</th>"; }).join("") + "</tr></thead><tbody>";
    ["수입", "지출"].forEach(function (t) {
      var key = t === "수입" ? "i" : "e", l = items.filter(function (x) { return x.typ === t; }), hang = ""; if (!l.length) return;
      l.forEach(function (x, k) { if (x.hang !== hang) { hang = x.hang; var g = l.filter(function (y) { return y.hang === hang; }), gs = function (p) { return g.reduce(function (s, y) { return s + (p ? y.by[p] || 0 : y.sum); }, 0); }; h += '<tr class="sub"><td><span class="dot ' + (t === "수입" ? "i" : "o") + '"></span>' + esc(hang) + "</td>" + (hasB ? "<td></td><td></td>" : "") + '<td class="n">' + num(gs()) + "</td>" + ps.map(function (p) { return '<td class="n">' + (gs(p) ? num(gs(p)) : "") + "</td>"; }).join("") + "</tr>"; }
        var b = bud[t + x.acct]; h += '<tr><td style="padding-left:26px">' + esc(x.acct) + "</td>" + (hasB ? '<td class="n">' + (b ? num(b) : "") + '</td><td class="n">' + (b ? Math.round(x.sum / b * 100) + "%" : "") + "</td>" : "") + '<td class="n">' + num(x.sum) + "</td>" + ps.map(function (p) { return '<td class="n">' + (x.by[p] ? num(x.by[p]) : "") + "</td>"; }).join("") + "</tr>"; });
      h += '<tr class="tot"><td>' + t + " 합계</td>" + (hasB ? "<td></td><td></td>" : "") + '<td class="n">' + num(ps.reduce(function (s, p) { return s + T[p][key]; }, 0)) + "</td>" + ps.map(function (p) { return '<td class="n">' + num(T[p][key]) + "</td>"; }).join("") + "</tr>";
    });
    return h + '<tr class="tot"><td>수입 − 지출</td>' + (hasB ? "<td></td><td></td>" : "") + '<td class="n">' + num(ps.reduce(function (s, p) { return s + T[p].i - T[p].e; }, 0)) + "</td>" + ps.map(function (p) { return '<td class="n">' + num(T[p].i - T[p].e) + "</td>"; }).join("") + "</tr></tbody></table>";
  }
  function chart(box, ps, lab, T) {
    var W = Math.max(box.clientWidth || 700, ps.length * 26 + 80), H = 270, L = 64, Bm = 30, Tp = 14, mx = Math.max.apply(null, ps.map(function (p) { return Math.max(T[p].i, T[p].e); }).concat(1));
    var e = Math.pow(10, Math.floor(Math.log10(mx / 4))), step = [1, 2, 2.5, 5, 10].map(function (k) { return k * e; }).filter(function (s) { return s * 4 >= mx; })[0] || mx / 4, top = Math.ceil(mx / step) * step, X = (W - L - 8) / ps.length, y = function (v) { return Tp + (H - Tp - Bm) * (1 - v / top); }, bw = Math.max(5, Math.min(24, (X - 8) / 2)), s = "";
    var short = function (v) { return v >= 1e8 ? +(v / 1e8).toFixed(1) + "억" : v >= 1e4 ? num(v / 1e4) + "만" : num(v); };
    for (var g = 0; g <= top + 1; g += step) s += '<line x1="' + L + '" x2="' + W + '" y1="' + y(g) + '" y2="' + y(g) + '" stroke="#e8e5da"/><text x="' + (L - 8) + '" y="' + (y(g) + 4) + '" text-anchor="end" font-size="12" fill="#66675f">' + short(g) + "</text>";
    var bar = function (x, v, c) { if (v <= 0) return ""; var h = y(0) - y(v), r = Math.min(4, h, bw / 2); return '<path d="M' + x + " " + y(0) + "v" + -(h - r) + "q0 " + -r + " " + r + " " + -r + "h" + (bw - 2 * r) + "q" + r + " 0 " + r + " " + r + "v" + (h - r) + 'z" fill="' + c + '"/>'; };
    ps.forEach(function (p, i) { var c = L + X * i + X / 2; s += '<g data-p="' + p + '"><rect x="' + (L + X * i) + '" y="' + Tp + '" width="' + X + '" height="' + (H - Tp - Bm) + '" fill="transparent"/>' + bar(c - bw - 1, T[p].i, "#1f7a55") + bar(c + 1, T[p].e, "#c07a1e") + "</g>"; if (X > 38 || i % Math.ceil(38 / X) === 0) s += '<text x="' + c + '" y="' + (H - 9) + '" text-anchor="middle" font-size="12" fill="#66675f">' + lab[p] + "</text>"; });
    box.innerHTML = '<svg width="' + W + '" height="' + H + '" role="img" aria-label="수입과 지출 막대그래프. 같은 숫자가 아래 표에 있습니다.">' + s + "</svg>"; var tip = document.getElementById("trTip");
    box.onpointermove = box.onpointerdown = function (e) { var g = e.target.closest("[data-p]"); if (!g) { tip.style.display = "none"; return; } var p = g.dataset.p; tip.innerHTML = "<b>" + (SQ.unit === "week" ? md(p) + " 주일부터 한 주" : lab[p]) + "</b><br>수입 " + won(T[p].i) + "<br>지출 " + won(T[p].e) + "<br>차액 " + won(T[p].i - T[p].e); tip.style.display = "block"; tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + "px"; tip.style.top = Math.max(8, e.clientY - tip.offsetHeight - 10) + "px"; }; box.onpointerleave = function () { tip.style.display = "none"; };
  }
  function report(title, items, I, E, bud, carry, ps, lab, T) {
    var old = document.getElementById("trPrint"); if (old) old.remove(); var d = document.createElement("div"); d.id = "trPrint"; var hasB = Object.keys(bud).length > 0;
    var tb = function (t, tot) { var l = items.filter(function (x) { return x.typ === t; }), h = "", hang = ""; l.forEach(function (x) { if (x.hang !== hang) { hang = x.hang; h += '<tr class="s"><td>' + esc(hang) + "</td>" + (hasB ? "<td></td><td></td>" : "") + '<td class="n">' + num(l.filter(function (y) { return y.hang === hang; }).reduce(function (s, y) { return s + y.sum; }, 0)) + "</td></tr>"; } var b = bud[t + x.acct]; h += "<tr><td>&nbsp;&nbsp;" + esc(x.acct) + "</td>" + (hasB ? '<td class="n">' + (b ? num(b) : "") + '</td><td class="n">' + (b ? Math.round(x.sum / b * 100) + "%" : "") + "</td>" : "") + '<td class="n">' + num(x.sum) + "</td></tr>"; }); return "<div><h3>" + t + "부</h3><table><tr><th>항목</th>" + (hasB ? "<th>예산</th><th>집행률</th>" : "") + "<th>금액</th></tr>" + h + '<tr class="t"><td>합계</td>' + (hasB ? "<td></td><td></td>" : "") + '<td class="n">' + num(tot) + "</td></tr></table></div>"; };
    var church = (window.CHURCH && (CHURCH.name || CHURCH.churchName)) || "노진교회";
    d.innerHTML = "<style>@page{size:A4;margin:14mm}#trPrint{font-family:'Noto Sans KR',sans-serif;color:#111;font-size:10pt}#trPrint h1{text-align:center;font-size:17pt;margin:0 0 4mm}#trPrint h3{margin:5mm 0 2mm;font-size:11pt}#trPrint table{width:100%;border-collapse:collapse}#trPrint th,#trPrint td{border:.3mm solid #777;padding:1.2mm 2mm}#trPrint th,#trPrint .s td{background:#f1efe7;-webkit-print-color-adjust:exact;print-color-adjust:exact}#trPrint .n{text-align:right}#trPrint .t td{font-weight:700}#trPrint tr{break-inside:avoid}#trPrint .two{display:grid;grid-template-columns:1fr 1fr;gap:5mm;align-items:start}#trPrint .sg td{height:15mm;text-align:center;vertical-align:top}</style><h1>" + esc(church) + " " + esc(title) + " 재정 보고</h1><p style=\"text-align:right\">" + (SQ.fund ? esc(SQ.fund) + " · " : "") + B.today.replace(/-/g, ".") + " 뽑음" + (PRAC ? " · <b>연습 자료</b>" : "") + "</p><table><tr>" + (carry !== null ? "<th>이월금</th>" : "") + "<th>수입</th><th>지출</th><th>" + (carry !== null ? "잔액" : "차액") + '</th></tr><tr class="t">' + (carry !== null ? '<td class="n">' + won(carry) + "</td>" : "") + '<td class="n">' + won(I) + '</td><td class="n">' + won(E) + '</td><td class="n">' + won(I - E + (carry || 0)) + '</td></tr></table><div class="two">' + tb("수입", I) + tb("지출", E) + "</div><h3>" + esc(title) + " 흐름</h3><table><tr><th>기간</th><th>수입</th><th>지출</th><th>차액</th></tr>" + ps.filter(function (p) { return T[p].i || T[p].e; }).map(function (p) { return "<tr><td>" + lab[p] + '</td><td class="n">' + num(T[p].i) + '</td><td class="n">' + num(T[p].e) + '</td><td class="n">' + num(T[p].i - T[p].e) + "</td></tr>"; }).join("") + '</table><table class="sg" style="width:60%;margin:8mm 0 0 auto"><tr><td>회계</td><td>재정부장</td><td>담임목사</td></tr></table>';
    document.body.appendChild(d); window.print();
  }

  // ───────── 마감·기록 ─────────
  function histHtml(h, one) {
    if (!h.length) return '<p class="mut">아직 기록이 없습니다.</p>'; var N = { d: "날짜", acct: "항목", party: "이름", amount: "금액", memo: "적요" };
    var det = function (x) { var d = x.detail || {}; if (d["전"] && typeof d["전"] === "object") return Object.keys(N).filter(function (k) { return String(d["전"][k] == null ? "" : d["전"][k]) !== String(d["후"][k] == null ? "" : d["후"][k]); }).map(function (k) { var f = function (v) { return k === "amount" ? won(v) : v == null || v === "" ? "(빈칸)" : v; }; return N[k] + " " + f(d["전"][k]) + " → " + f(d["후"][k]); }).join(", "); if (x.act === "한 줄 뺌") return [d.d, d.acct, d.party, won(d.amount)].filter(Boolean).join(" "); var R = { head: "재정부장", member: "재정부원" }; return Object.keys(d).filter(function (k) { return d[k] !== null; }).map(function (k) { return k + " " + (typeof d[k] === "number" && k !== "연도" && k !== "줄" ? won(d[k]) : R[d[k]] || d[k]); }).join(" · "); };
    return '<div class="tr-tw"><table><thead><tr><th>때</th><th>누가</th><th>한 일</th><th>내용</th></tr></thead><tbody>' + h.map(function (x) { return '<tr><td style="white-space:nowrap">' + when(x.at) + "</td><td>" + esc(x.who) + "</td><td>" + esc(x.act) + (!one && x.practice ? ' <span class="tag">연습</span>' : "") + "</td><td>" + (!one && x.title ? "「" + esc(x.title) + "」 " : "") + esc(det(x)) + (x.reason ? '<div class="mut">까닭: ' + esc(x.reason) + "</div>" : "") + "</td></tr>"; }).join("") + "</tbody></table></div>";
  }
  function vClose() {
    var y = +(B.today >= B.start ? B.today : B.start).slice(0, 4), cl = {}; (B.closed || []).forEach(function (c) { cl[c.ym] = c; });
    load("불러오는 중입니다…", Promise.all([rpc("fin_hist_list", { p_limit: 200 }), rpc("fin_stats", { p_from: y + "-01-01", p_to: y + "-12-31", p_unit: "month", p_practice: false, p_fund: null })]), function (r) {
      var S = {}; r[1].forEach(function (x) { var k = x.p.slice(0, 7); S[k] = S[k] || { "수입": 0, "지출": 0 }; S[k][x.typ] += +x.amt; }); var c = B.carry[y];
      main().innerHTML = '<div class="tr-card"><h2>' + y + '년 월 마감</h2><p class="mut" style="margin-top:0">마감한 달은 재정부원도 재정부장도 장부를 바꿀 수 없습니다. 마감은 재정부장이, 풀기는 담임목사만 합니다. 실제 장부에만 적용됩니다.</p><div class="tr-cal">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (m) { var ym = y + "-" + pad(m), s = S[ym] || { "수입": 0, "지출": 0 }, past = mEnd(ym) < B.today; return "<div><b>" + m + "월</b> " + (cl[ym] ? '<span class="tag posted">마감함</span>' : "") + '<div class="mut">수입 ' + num(s["수입"]) + "<br>지출 " + num(s["지출"]) + "</div>" + (cl[ym] ? '<div class="mut">' + esc(cl[ym].who) + " · " + when(cl[ym].at) + "</div>" + (B.role === "owner" ? '<button class="b r s" data-op="' + ym + '">마감 풀기</button>' : "") : isHead() && past && mEnd(ym) >= B.start ? '<button class="b w s" data-cl="' + ym + '">마감하기</button>' : "") + "</div>"; }).join("") + "</div></div>" +
        '<div class="tr-card"><h2>지난해에서 넘어온 돈(이월금)</h2><div class="tr-row sp"><span>' + y + "년 이월금: <b>" + (c === undefined || c === null || c === "" ? "아직 적지 않았습니다" : won(c)) + "</b></span>" + (isHead() ? '<button class="b w s" id="cC">이월금 적기</button>' : "") + "</div></div>" + '<div class="tr-card"><h2>모든 기록</h2><p class="mut" style="margin-top:0">누가 언제 무엇을 바꿨는지 남습니다. 이 기록은 화면에서 지우거나 고칠 수 없습니다.</p>' + histHtml(r[0]) + "</div>";
      var again = function (x) { if (x) reB().then(function () { go("close"); }); };
      main().onclick = function (e) { if (TAB !== "close") return; var a = e.target.closest("[data-cl]"), o = e.target.closest("[data-op]");
        if (a) { var s = S[a.dataset.cl] || { "수입": 0, "지출": 0 }; modal(+a.dataset.cl.slice(5) + "월 마감", "<p>수입 <b>" + won(s["수입"]) + "</b>, 지출 <b>" + won(s["지출"]) + "</b>으로 마감합니다. 통장 잔액과 맞춰 보셨나요?</p>", [CANCEL, { t: "마감하기", v: 1, run: function () { return rpc("fin_month_close", { p_ym: a.dataset.cl, p_close: true, p_reason: null }); } }]).then(again); }
        if (o) askWhy(+o.dataset.op.slice(5) + "월 마감 풀기", "이 달 장부를 다시 고칠 수 있게 됩니다.", "마감 풀기", function (w) { return rpc("fin_month_close", { p_ym: o.dataset.op, p_close: false, p_reason: w }); }).then(again);
        if (e.target.id === "cC") modal(y + "년 이월금", '<label class="f">지난해 말 남은 돈<input name="a" inputmode="numeric" data-money value="' + (c ? num(c) : "") + '"></label>', [CANCEL, { t: "저장", v: 1, check: function (f) { return TRP.money(f.a) === null ? "금액을 적어 주세요." : ""; }, run: function (f) { return rpc("fin_carry_set", { p_year: y, p_amt: TRP.money(f.a) }); } }]).then(again); };
    });
  }

  // ───────── 권한(담임목사) ─────────
  function vPeople() {
    load("불러오는 중입니다…", rpc("fin_people"), function (l) {
      main().innerHTML = '<div class="tr-card"><h2>재정부 권한</h2><div class="tr-tw"><table><thead><tr><th></th><th>자료 넣고 올리기</th><th>장부에 올린 것 고치기·내리기</th><th>월 마감·이월금</th><th>권한 주기·마감 풀기</th></tr></thead><tbody><tr><td><b>재정부원</b></td><td>할 수 있음</td><td>못 함</td><td>못 함</td><td>못 함</td></tr><tr><td><b>재정부장</b></td><td>할 수 있음</td><td>할 수 있음</td><td>할 수 있음</td><td>못 함</td></tr><tr><td><b>담임목사</b></td><td>할 수 있음</td><td>할 수 있음</td><td>할 수 있음</td><td>할 수 있음</td></tr></tbody></table></div><p class="mut" style="margin:10px 0 0">재정부원은 입력만 합니다. 재정부장이 고치면 얼마에서 얼마로 고쳤는지가 그 줄에 남습니다. 두 권한 모두 헌금자 이름이 담긴 장부를 볼 수 있습니다. 거두면 그 자리에서 바로 막힙니다.</p></div><div class="tr-card"><label class="f">이름으로 찾기 (홈페이지 정회원만 나옵니다)<input id="pQ" placeholder="이름"></label><div id="pL" style="margin-top:12px"></div></div>';
      var q = main().querySelector("#pQ"); function show() { var s = q.value.trim(), v = l.filter(function (p) { return s ? (p.name || "").indexOf(s) >= 0 : p.role; }); main().querySelector("#pL").innerHTML = (s ? "" : "<b>지금 권한이 있는 분</b>") + (v.length ? '<div class="tr-tw"><table><tbody>' + v.slice(0, 50).map(function (p) { return "<tr><td><b>" + esc(p.name) + '</b> <span class="mut">' + esc(p.office || "") + '</span></td><td class="n"><select data-u="' + p.uid + '" aria-label="' + esc(p.name) + ' 권한"><option value="">권한 없음</option><option value="member"' + (p.role === "member" ? " selected" : "") + '>재정부원</option><option value="head"' + (p.role === "head" ? " selected" : "") + ">재정부장</option></select></td></tr>"; }).join("") + "</tbody></table></div>" : '<p class="mut">' + (s ? "찾는 분이 없습니다. 홈페이지에 가입해 정회원으로 승인된 분만 나옵니다." : "아직 없습니다. 위에서 이름을 찾아 권한을 주세요.") + "</p>"); }
      q.oninput = show; show();
      main().querySelector("#pL").onchange = function (e) { var s = e.target, p = l.filter(function (x) { return x.uid === s.dataset.u; })[0]; if (!p) return; var nv = s.value, R = { "": "거두기", member: "재정부원 권한 주기", head: "재정부장 권한 주기" };
        modal(p.name + " — " + R[nv], "<p>" + (nv ? (nv === "head" ? "이분이 헌금자 이름과 금액이 담긴 장부를 보고, 올리고, 고칠 수 있게 됩니다." : "이분이 자료를 입력하고, 헌금자 이름과 금액이 담긴 장부를 볼 수 있게 됩니다. 올린 뒤에는 고치지 못합니다.") : "이분은 온라인 재정부에 더 들어올 수 없습니다. 올린 자료는 그대로 남습니다.") + "</p>", [CANCEL, { t: nv ? "권한 주기" : "거두기", v: 1, run: function () { return rpc("fin_role_set", { p_uid: p.uid, p_role: nv || null }); } }]).then(function (r) { if (r) p.role = nv || null; show(); }); };
    });
  }
  if (window.__sb || !window.SUPABASE_URL) boot(); else { var on = false, st = function () { if (!on) { on = true; boot(); } }; window.addEventListener("sb-ready", st); document.addEventListener("sb-ready", st); setTimeout(st, 1500); }
})();
