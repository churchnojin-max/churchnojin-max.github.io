/* claims-practice.js — 「재정 청구 연습하기」 (2026-12-27 목사님: 위원장들이 먼저 연습해 보게)
 * 손으로 고치지 말 것: D:\클코저장소\재정부전산화\단계별청구\연습판_만들기.py 가 js/claims.js 로 만든다.
 * 권한은 서버의 my_perms().practice (supabase/fin_practice_20261227.sql). 연습 내용은 서버에 보내지 않고 횟수만 센다(fin_practice_count_20261229.sql). */
(function () {
  "use strict";
  var SB = function () { return (window.SUPABASE_URL || "").replace(/\/$/, ""); };
  var AK = function () { return window.SUPABASE_ANON_KEY || ""; };
  var root = document.getElementById("clmRoot");
  var $ = function (s) { return root.querySelector(s); };
  var won = function (n) { return (Math.round(+n) || 0).toLocaleString("ko-KR") + "원"; };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var pad = function (n) { return String(n).padStart(2, "0"); };
  var today = function () { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
  var fmtT = function (iso) { var d = new Date(iso); return isNaN(d) ? "" : d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); };
  var STATUS = { 1: "재정부 검토", 2: "담임목사 결재", 3: "지급 대기", 4: "지급 완료", 9: "반려" };
  // 지출 청구서 양식(2026-12-19 목사님 최종본 — PC 영수증청구\도구\만들기.py 와 같은 모양): 항목 다섯 가지, 줄마다 결제
  var CATS = ["비품·시설보수", "목활비", "차량유지보수", "주유비", "기타"];
  var PAYS = ["롯데카드", "KB카드", "신한카드", "하나카드", "삼성카드", "네이버페이", "카카오페이", "현금", "계좌이체"];
  function guessCat(t) {
    t = String(t || "");
    if (/주유|경유|휘발유|오일뱅크|GS칼텍스|S-?OIL|SK에너지/i.test(t)) return "주유비";
    if (/하이패스|통행료|요소수|워셔액|세차|주차|정비|타이어|카센터/.test(t)) return "차량유지보수";
    if (/식사|식당|접대|다과|카페|커피|구독|claude|anthropic/i.test(t)) return "목활비";
    if (/용지|문구|도장|통신|인터넷|전화|신문|일보|가습기|온풍기|멀티탭|HDMI|케이블|부품|공구|페인트|자재|철물|다이소|쿠팡/i.test(t)) return "비품·시설보수";
    return "기타";
  }
  var OWNERS = [];   // 담임목사 uid — 본인 청구는 결재란에 재정부장 전결

  // ── 서버 부르기(로그인 열쇠는 finance-api.js 의 WPF.token, 끝났으면 supabase-js 로 새로 받음) ──
  function tok() { return (window.WPF && WPF.token && WPF.token()) || ""; }
  function refresh() { var sb = window.__sb; return (sb && sb.auth) ? sb.auth.getSession().then(function () {}, function () {}) : Promise.resolve(); }
  function call(url, opt, retried) {
    opt = opt || {}; opt.headers = Object.assign({ apikey: AK(), Authorization: "Bearer " + tok() }, opt.headers || {});
    return fetch(url, opt).then(function (r) {
      if (r.status === 401 && !retried) return refresh().then(function () { return call(url, opt, true); });
      if (!r.ok) return r.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) {} throw new Error((j && (j.message || j.error)) || t || ("HTTP " + r.status)); });
      return r.status === 204 ? null : r.text().then(function (t) { return t ? JSON.parse(t) : null; });
    });
  }
  function rest(path) { return call(SB() + "/rest/v1/" + path); }
  function rpc(fn, params) { return call(SB() + "/rest/v1/rpc/" + fn, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params || {}) }); }
  function myUid() { try { return JSON.parse(atob(tok().split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub; } catch (e) { return ""; } }

  // ── 상태 ──
  var P = {}, ME = { uid: "", name: "" }, TAB = "claim";
  var BUD = [];        // 지출 예산 목: {code, dept, item, amt}
  var INC = [];        // 수입(헌금) 계정 이름
  var CLAIMS = [];     // 청구서들(줄·기록 포함)
  var SPENT = {};      // 계정 이름 -⁠> 올해 지출 장부 합계
  var SVC = [];        // 예배 이름
  var MEMBERS = null;  // 헌금 계수 이름 찾기용 [{name,key}]
  var FY = { from: "", to: "", label: "" };
  var DRAFT = null, OD = null;

  function boot() {
    if (!tok()) { root.innerHTML = '<div class="clm-card">로그인한 뒤에 쓸 수 있습니다.</div>'; return; }
    rpc("my_perms").then(function (p) {
      P = p || {};
      if (!P.canClaims && !P.finStaff) { root.innerHTML = '<div class="clm-card">준비 중인 화면입니다.</div>'; return; }
      ME.uid = myUid();
      return Promise.all([
        rpc("fin_my_name").then(function (n) { ME.name = n || ""; }),
        rest("app_settings?select=key,value&key=eq.fy_start_month").then(function (r) { setFY(r && r[0] && +r[0].value); }).catch(function () { setFY(1); }),
        rest("services?select=name,active&order=sort").then(function (r) { SVC = (r || []).filter(function (s) { return s.active !== false; }).map(function (s) { return s.name; }); }).catch(function () {}),
        loadBudget(), loadClaims(),
        rpc("fin_owner_uids").then(function (u) { OWNERS = u || []; }).catch(function () { OWNERS = P.isOwner ? [ME.uid] : []; })
      ]).then(function () { if (!FY.from) setFY(1); return loadSpent(); }).then(render);
    }).catch(function (e) { root.innerHTML = '<div class="clm-card warn">불러오지 못했습니다: ' + esc(e.message) + "</div>"; });
  }
  function setFY(m) {
    m = m >= 1 && m <= 12 ? m : 1;
    var d = new Date(), y = d.getFullYear(); if (d.getMonth() + 1 < m) y--;
    var end = new Date(y + 1, m - 1, 0);
    FY = { from: y + "-" + pad(m) + "-01", to: end.getFullYear() + "-" + pad(end.getMonth() + 1) + "-" + pad(end.getDate()), label: (m === 1 ? y + "년" : y + "년도") };
  }
  function loadBudget() {
    return rest("budget?select=code,name,atype,budget&order=code&limit=5000").then(function (rows) {
      rows = rows || []; var byCode = {}, hasChild = {};
      rows.forEach(function (b) { byCode[b.code] = b; var c = String(b.code); if (c.slice(-4) !== "0000") hasChild[c.slice(0, 3) + "0000"] = true; });
      var leaf = function (b) { var c = String(b.code); return c.slice(-4) !== "0000" || !hasChild[c]; };
      BUD = rows.filter(function (b) { return b.atype === "지출" && leaf(b); }).map(function (b) {
        var c = String(b.code), g = c.slice(-4) === "0000" ? null : byCode[c.slice(0, 3) + "0000"];
        return { code: b.code, dept: g ? g.name : b.name, item: b.name, amt: +b.budget || 0 };
      });
      INC = rows.filter(function (b) { return b.atype === "수입" && leaf(b); }).map(function (b) { return b.name; });
    });
  }
  function loadClaims() {
    return rest("fin_claims?select=*,fin_claim_lines(*),fin_claim_log(*)&order=id.desc&limit=1000").then(function (rows) {
      CLAIMS = (rows || []).map(function (c) {
        c.lines = (c.fin_claim_lines || []).sort(function (a, b) { return a.id - b.id; });
        c.log = (c.fin_claim_log || []).sort(function (a, b) { return a.id - b.id; });
        return c;
      });
    });
  }
  function loadSpent() {
    SPENT = {};
    if (!P.finStaff && !P.canFinance) return Promise.resolve();
    return rest("expenses?select=account,amount&exp_date=gte." + FY.from + "&exp_date=lte." + FY.to + "&limit=20000").then(function (rows) {
      (rows || []).forEach(function (r) { SPENT[r.account || ""] = (SPENT[r.account || ""] || 0) + (+r.amount || 0); });
    }).catch(function () {});
  }
  function pendingFor(code) { var s = 0; CLAIMS.forEach(function (c) { if (c.budget_code === code && c.status >= 1 && c.status <= 3) s += +c.total || 0; }); return s; }
  function budOf(code) { for (var i = 0; i < BUD.length; i++) if (BUD[i].code === code) return BUD[i]; return null; }

  // ── 탭 ──
  function myTurn(c) { return (P.finStaff && (c.status === 1 || c.status === 3)) || (P.isOwner && c.status === 2); }
  // ───────── 화면 틀: 위에서 아래로(2026-12-29 목사님 승인 「가1~가4」) ─────────
  // 컴퓨터에서는 청구서를 한 쪽에서 위부터 차례로, 휴대폰에서는 한 단계씩.
  var WIDE = true, OPEN = 0, HELP = document.getElementById("prGuide");
  var TITLE = {
    home: ["재정 현황", "수입과 지출, 결재 대기, 예산 집행을 한눈에 봅니다"], claim: ["지출 청구서 작성", "위에서부터 차례로 적고, 청구서를 확인한 뒤 상신합니다"], own: ["담임목사 지출 청구", "본인은 결재하지 않고 재정부장이 전결합니다"],
    mine: ["청구 내역", "상신한 청구서가 어디까지 갔는지 봅니다"], approve: ["결재함", "한 건을 누르면 바로 아래에 청구서가 펼쳐집니다"], income: ["수입", "헌금과 입금을 구분해 적고 목적헌금의 남은 돈을 봅니다"], month: ["월 마감", "장부와 통장이 맞는지 보고 그달을 마감합니다"], close: ["결산", "예산과 결산을 대조하고 문서로 내보냅니다"], help: ["사용법", "화면을 보면서 차례대로 따라 해 보세요"] };
  function render() {
    WIDE = window.innerWidth >= 860;
    var wait = CLAIMS.filter(myTurn).length, list = [];
    if (P.isOwner) list.push(["home", "재정 현황"]);
    list.push(["claim", "지출 청구"]);
    if (P.isOwner) list.push(["own", "담임목사 청구"]);
    list.push(["mine", "청구 내역"]);
    if (P.finStaff) list.push(["approve", "결재함" + (wait ? "<i>" + wait + "</i>" : "")]);
    if (P.isOwner) list.push(["income", "수입"], ["month", "월 마감"], ["close", "결산"]);
    if (HELP) list.push(["help", "사용법"]);
    if (!list.some(function (t) { return t[0] === TAB; })) TAB = "claim";
    root.innerHTML = '<div class="hd"><h1>' + TITLE[TAB][0] + "</h1><p>" + TITLE[TAB][1] + '</p></div><nav class="clm-tabs' + (list.length > 5 ? " many" : "") + '" aria-label="재정 메뉴">' +
      list.map(function (t) { return '<button type="button" data-t="' + t[0] + '" class="' + (t[0] === TAB ? 'on" aria-current="page' : "") + '">' + t[1] + "</button>"; }).join("") + '</nav><div class="test"></div><div id="clmMain"></div>';
    $(".clm-tabs").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; TAB = b.dataset.t; OPEN = 0; render(); };
    OWNTAB = TAB === "own";
    ({ home: vHome, claim: vClaim, own: vClaim, mine: vMine, approve: vApprove, income: vIncome, month: vMonth, close: vClose, help: function () { HELP.hidden = false; main().appendChild(HELP); } })[TAB]();
  }
  window.addEventListener("resize", function () { if (P.canClaims && $(".clm-tabs") && window.innerWidth >= 860 !== WIDE) render(); });

  function main() { return root.querySelector("#clmMain"); }
  function reload(tab) { return Promise.all([loadClaims(), loadBudget()]).then(loadSpent).then(function () { if (tab) TAB = tab; render(); }); }

  // ───────── 1. 영수증 청구 (단계별, 2026-12-27 목사님: 위원회 -⁠> 부서 -⁠> 항목 · 사용처 · 받을 계좌 · 영수증 · 청구) ─────────
  // 2027 조직표(6판) 지출 세부 그대로. 사례비는 영수증으로 청구하는 돈이 아니라서 뺐다.
  var ORG = [
    { name: "예배·교육위원회", depts: [
      { name: "예배부", items: ["특별예배비", "부흥회비"] }, { name: "안내·새가족", items: ["새가족 선물"] }, { name: "찬양부", items: ["찬양대비"] },
      { name: "다음세대부", items: ["주일학교 교육"] }, { name: "미디어부", items: ["방송·음향·자막·주보·현수막"] }] },
    { name: "섬김위원회", depts: [
      { name: "교구부", items: ["구역지출", "경조비", "심방비"] }, { name: "봉사부", items: ["식당운영비", "예배장식비", "교회행사비"] },
      { name: "선교구제부", items: ["전도·선교비"] }, { name: "차량부", items: ["자동차관리비"] }] },
    { name: "시설관리", depts: [
      { name: "시설부", items: ["시설·비품관리비", "비품수리비", "사무행정비"] }, { name: "전기 및 소방", items: ["전기 설비·소방 점검"] }] },
    { name: "재정부", depts: [
      { name: "목회 지원", items: ["목회활동비", "목회도서비", "목회수양비", "후생비", "자녀교육비"] }, { name: "상회비", items: ["상회비"] },
      { name: "공공요금·보험", items: ["공공요금", "연료비", "부지 이용비"] }, { name: "사역지원", items: ["선물", "접대비"] },
      { name: "청지기 교육", items: ["청지기 교육"] }, { name: "차량 구입", items: ["차량 구입"] }, { name: "기타", items: ["기타지출"] }, { name: "통장·장부 정리", items: ["통장 수수료"] }] },
    { name: "자치기관", depts: [
      { name: "엘림회", items: ["엘림회"] }, { name: "남전도회", items: ["남전도회"] }, { name: "여전도회", items: ["여전도회"] }] }
  ];
  var STEPS = ["예산과목", "적요·계좌", "증빙서류", "상신"];
  // 담임목사 본인 청구(2026-12-29 목사님: "내가 내 거 지출 청구를 못하니까"): 본인은 검토·결재하지 않고 재정부장이 전결한다.
  var OWN_ITEMS = [["재정부", "목회 지원", "목회활동비"], ["재정부", "목회 지원", "목회도서비"], ["재정부", "목회 지원", "목회수양비"], ["재정부", "목회 지원", "후생비"], ["재정부", "목회 지원", "자녀교육비"], ["재정부", "사역지원", "선물"], ["재정부", "사역지원", "접대비"]];
  var OWNTAB = false;
  function isOwn(c) { return !!c.own || OWNERS.indexOf(c.claimant) >= 0; }
  function stText(c) { return isOwn(c) ? { 1: "전결 대기", 3: "지급 대기", 4: "지급 완료", 9: "반려" }[c.status] || STATUS[c.status] : STATUS[c.status]; }
  function actName(a, own) { return a === "제출" ? "상신" : a === "재정부 확인" ? (own ? "재정부장 전결" : "재정부 검토") : a === "최종 결재" ? "담임목사 결재" : a; }
  function apprLine(c) {   // 결재란: 상신 | 재정부 | 담임목사 (본인 청구면 재정부장 전결, 담임목사 칸은 빗금)
    var own = isOwn(c), log = function (re) { return (c.log || []).filter(function (g) { return re.test(g.act); }).pop(); };
    var cell = function (g) { return g ? (g.sig ? '<img class="sig" src="' + g.sig + '" alt="서명">' : "<b>" + esc(g.who_name) + "</b>") + "<small>" + esc(fmtT(g.at).slice(5, 10).replace("-", ".")) + "</small>" : ""; };
    var rv = log(/^재정부 확인/), cells = [cell(log(/^제출/)), (own ? "<em>전결</em>" : "") + cell(rv), own ? "" : cell(log(/^최종 결재/))];
    return '<table class="appr"><tr>' + ["상신", own ? "재정부장" : "재정부", "담임목사"].map(function (h) { return "<th>" + h + "</th>"; }).join("") + "</tr><tr>" + cells.map(function (x, i) { return "<td" + (own && i === 2 ? ' class="slash"' : "") + ">" + x + "</td>"; }).join("") + "</tr></table>";
  }
  var DONE = null;
  function orgOf(list, name) { return list.filter(function (x) { return x.name === name; })[0] || null; }
  function newDraft() {
    var d = { own: OWNTAB, step: 1, comm: "", dept: "", item: "", code: "", title: "", account: "", memo: "", lines: [] };
    var last = CLAIMS.filter(function (c) { return c.claimant === ME.uid && c.bank_account; })[0];
    if (last) d.account = last.bank_account;
    return d;
  }
  function whereText(d) { return [d.comm, d.dept, d.item === d.dept ? "" : d.item].filter(Boolean).join(" -⁠> "); }
  function missing(n) {   // 그 단계에서 아직 빠진 것(없으면 "")
    var d = DRAFT;
    if (n === 1) return !d.comm ? "위원회를 눌러 주세요." : !d.dept ? "부서를 눌러 주세요." : !d.item ? "예산과목을 눌러 주세요." : "";
    if (n === 2) return !d.title.trim() ? "적요를 적어 주세요." : !d.account.trim() ? "지급계좌를 적어 주세요." : "";
    if (n === 3) return !d.lines.length ? "영수증을 올려 주세요." : d.lines.some(function (l) { return l.hard; }) ? "이미 청구한 영수증이 있습니다. 그 줄의 「삭제」를 눌러 주세요." : d.lines.some(function (l) { return !(+l.amt > 0); }) ? "금액이 비어 있는 줄이 있습니다." : d.lines.some(function (l) { return l.dup && !l.okdup; }) ? "겹치는 영수증이 있습니다. 맞는지 보고 표시해 주세요." : "";
    return missing(1) || missing(2) || missing(3);
  }
  // 고르는 칸: 컴퓨터는 이름표 옆에 나란히, 휴대폰은 큰 줄로(고른 것은 접히고, 다시 누르면 바꿀 수 있음)
  function pick(kind, no, label, list, cur, last) {
    var bt = list.map(function (x) { return '<button type="button" data-pick="' + kind + '" data-v="' + esc(x) + '" class="' + (x === cur ? "on" : "") + '" aria-pressed="' + (x === cur) + '">' + esc(x) + "</button>"; }).join("");
    if (WIDE) return "<tr><th>" + label + '</th><td><div class="op">' + bt + "</div></td></tr>";
    var shut = cur && !last && list.length > 1;
    return '<section class="box pk"><h2' + (shut ? ' data-back="' + kind + '" role="button" tabindex="0"' : "") + ">" + no + " " + (cur ? label : label + "을 누르세요".replace("을", /[회서]$/.test(label) ? "를" : "을")) + (shut ? "<small>" + esc(cur) + "<u>바꾸기</u></small>" : "") + "</h2>" + (shut ? "" : bt) + "</section>";
  }
  function draftDoc() { var d = DRAFT; return docView({ draft: true, own: d.own, log: [], dept: [d.comm, d.dept].filter(Boolean).join(" -⁠> "), item: d.item, title: d.title.trim(), bank_account: d.account.trim(), memo: (d.memo || "").trim(), total: sumL(d.lines), lines: d.lines.map(function (l) { return { store: l.store, rdate: l.date, amount: l.amt, img_path: l.img, pay: l.pay, memo: dupMemo(l) }; }) }); }
  // 같은 영수증 두 번 막기(2026-12-29): 같은 사진이면 상신할 수 없고, 날짜와 금액이 같으면 다른 영수증인지 직접 표시해야 한다. 반려된 청구서는 다시 낼 수 있게 세지 않는다.
  function dupMemo(l) { return l.dup && l.okdup ? "겹침 확인: " + l.dup + " 청구인이 다른 영수증이라고 표시함" : ""; }
  function dupScan() {
    var d = DRAFT; if (!d || !d.lines.length) return Promise.resolve();
    return rpc("fin_dup_check", { p_lines: d.lines.map(function (l) { return { hash: l.img ? l.hash : "", date: l.date, amt: +l.amt || 0 }; }) }).catch(function () { return []; }).then(function (r) {
      if (DRAFT !== d) return;
      d.lines.forEach(function (l, i) {
        var h = null; (r || []).forEach(function (x) { if (x.i === i) h = { hard: x.hard || /같은 사진/.test(x.msg), msg: x.msg }; });
        d.lines.slice(0, i).forEach(function (x) { if (h && h.hard) return; if (l.img && x.img && x.hash === l.hash) h = { hard: true, msg: "이 청구서에 같은 사진이 이미 있습니다." }; else if (!h && +l.amt > 0 && +x.amt === +l.amt && x.date === l.date) h = { msg: "이 청구서에 날짜와 금액이 같은 줄이 또 있습니다." }; });
        var m = h ? h.msg : ""; if (m !== (l.dup || "")) l.okdup = false; l.dup = m; l.hard = !!(h && h.hard);
      });
      root.querySelectorAll("[data-note]").forEach(function (n) { var l = d.lines[+n.dataset.note]; if (l) n.innerHTML = noteOf(l, +n.dataset.note); });
      if ($("#whyNot")) toggleSubmit();
    });
  }
  function noteOf(l, i) {
    return (l.err ? '<span class="warn">' + esc(l.err) + " </span>" : "") + (l.unsure ? '<span class="warn">금액을 확인해 주세요 </span>' : "") + (l.raw ? '<span class="mut">읽은 내용: ' + esc(l.raw) + "</span>" : "") +
      (l.dup ? '<div class="dup"><b>' + esc(l.dup) + "</b>" + (l.hard ? "두 번 청구할 수 없습니다. 이 줄을 삭제해 주세요." : '<label><input type="checkbox" data-okd="' + i + '"' + (l.okdup ? " checked" : "") + "> 확인했습니다. 서로 다른 영수증입니다</label>") + "</div>" : "");
  }
  function showDoc() { if (!$("#docv")) return; $("#docv").innerHTML = draftDoc(); root.querySelectorAll("#docv img[data-path]").forEach(function (i) { i.src = i.dataset.path; i.onclick = function () { zoom(i.src); }; }); }
  function vClaim() {
    if (DONE) return vDone();
    if (!DRAFT || !!DRAFT.own !== OWNTAB) DRAFT = newDraft();
    var d = DRAFT, n = d.step, C = orgOf(ORG, d.comm), D = C && orgOf(C.depts, d.dept), nm = function (l) { return l.map(function (x) { return x.name; }); };
    var box = function (k, h, sub, inner) { return '<section class="box" id="s' + k + '"><h2>' + (WIDE ? k + ". " : "") + h + (sub ? "<small>" + sub + "</small>" : "") + "</h2>" + inner + "</section>"; };
    var p1 = d.own ? pick("own", "①", "예산과목", OWN_ITEMS.map(function (o) { return o[2]; }), d.item, true)
      : pick("comm", "①", "위원회", nm(ORG), d.comm) + (C ? pick("dept", "②", "부서", nm(C.depts), d.dept) : WIDE ? '<tr><th>부서</th><td class="mut">위원회를 먼저 고릅니다</td></tr>' : "") + (D ? pick("item", "③", "예산과목", D.items, d.item, true) : WIDE ? '<tr><th>예산과목</th><td class="mut">부서를 고르면 나옵니다</td></tr>' : "");
    var S = {
      1: function () { return WIDE ? box(1, "예산과목", d.item ? esc(whereText(d)) : "어디에 쓴 돈인지 고릅니다", '<table class="ft">' + p1 + "</table>") : '<div id="s1">' + p1 + "</div>"; },
      2: function () { var f = function (id, h, hint, v) { return '<tr><th><label for="' + id + '">' + h + '</label></th><td><input id="' + id + '" placeholder="' + hint + '" value="' + esc(v) + '"></td></tr>'; };
        return box(2, "적요와 지급계좌", "", '<table class="ft">' + f("c_title", "적요", "무엇에 썼는지 적습니다. 예: 주일학교 간식", d.title) + f("c_acct", "지급계좌", "은행, 계좌번호, 예금주. 예: 농협 000-0000-0000 홍길동", d.account) + f("c_memo", "비고", "안 적어도 됩니다", d.memo || "") + '</table><div class="pad mut">지급계좌는 돈을 받을 계좌입니다. 한 번 적으면 다음부터 저절로 채워집니다.</div>'); },
      3: function () { return box(3, "증빙서류", "영수증 사진을 올립니다", '<div class="pad"><button type="button" class="drop" id="drop"><b>영수증 사진 올리기</b><span>휴대폰에서는 바로 찍을 수 있고, 여러 장을 한꺼번에 골라도 됩니다</span></button><input type="file" id="file" accept="image/*" multiple hidden>' +
        '<label class="chk"><input type="checkbox" id="oneRcp"> 긴 영수증 한 장을 여러 번 나눠 찍었습니다</label><div id="ocrmsg" class="mut"></div></div><div id="lines">' + d.lines.map(lineRow).join("") + '</div><datalist id="payList">' + PAYS.map(function (p) { return '<option value="' + p + '">'; }).join("") + "</datalist>" +
        '<div class="act"><button type="button" class="b line sm" id="addline">증빙 없는 지출 추가</button><span class="mut">영수증이 없으면 지출결의서를 따로 냅니다</span><span class="sp"></span><span>합계 <b class="tot" id="tot">' + won(sumL(d.lines)) + "</b></span></div>"); },
      4: function () { return box(4, "확인하고 상신", "상신은 결재를 올린다는 뜻입니다", '<div id="docv"></div><div class="pad mut">상신하면 <b>' + (d.own ? "재정부장 전결 -⁠> 지급" : "재정부 검토 -⁠> 담임목사 결재 -⁠> 지급") + "</b> 순서로 넘어갑니다.</div>" + (WIDE ? '<div class="act"><span class="mut" id="whyNot"></span><span class="sp"></span><button type="button" class="b" id="submit">청구서 상신</button></div>' : "")); } };
    main().innerHTML = WIDE ? S[1]() + S[2]() + S[3]() + S[4]() : '<div class="steps">' + STEPS.map(function (t, k) { return '<span class="' + (k + 1 === n ? "on" : k + 1 < n ? "ok" : "") + '">' + t + "</span>"; }).join("") + "</div>" + S[n]() +
      '<div class="mut why" id="whyNot"></div><div class="go">' + (n > 1 ? '<button type="button" class="b line" id="prev">이전</button>' : "") + (n < 4 ? '<button type="button" class="b" id="next">다음</button>' : '<button type="button" class="b" id="submit">청구서 상신</button>') + "</div>";
    main().oninput = null;
    main().onclick = function (e) {
      var k0 = e.target.closest("[data-back]"); if (k0) { if (k0.dataset.back === "comm") d.comm = d.dept = d.item = ""; else d.dept = d.item = ""; return vClaim(); }
      var b = e.target.closest("[data-pick]"); if (!b) return;
      var k = b.dataset.pick, v = b.dataset.v;
      if (k === "comm") { d.comm = v; d.dept = d.item = ""; var c = orgOf(ORG, v); if (c.depts.length === 1) d.dept = c.depts[0].name; }
      if (k === "dept") { d.dept = v; var x = orgOf(orgOf(ORG, d.comm).depts, v); d.item = x.items.length === 1 ? x.items[0] : ""; }
      if (k === "item") d.item = v;
      if (k === "own") { var o = OWN_ITEMS.filter(function (y) { return y[2] === v; })[0]; d.comm = o[0]; d.dept = o[1]; d.item = o[2]; }
      var m = BUD.filter(function (y) { return y.item === d.item; })[0]; d.code = m ? m.code : "";
      vClaim();
    };
    if ($("#prev")) $("#prev").onclick = function () { d.step--; vClaim(); top0(); };
    if ($("#next")) $("#next").onclick = function () { if (!missing(n)) { d.step++; vClaim(); top0(); } };
    if ($("#submit")) $("#submit").onclick = submitClaim;
    if ($("#s2")) [["#c_title", "title"], ["#c_acct", "account"], ["#c_memo", "memo"]].forEach(function (x) { $(x[0]).oninput = function (e) { d[x[1]] = e.target.value; toggleSubmit(); showDoc(); }; });
    if ($("#s3")) {
      $("#drop").onclick = function () { $("#file").click(); };
      $("#file").onchange = function (e) { var one = $("#oneRcp").checked; readReceipts(Array.prototype.slice.call(e.target.files), one); e.target.value = ""; $("#oneRcp").checked = false; };
      $("#addline").onclick = function () { d.lines.push({ date: today(), store: "", amt: 0, img: null, cat: "기타", pay: "" }); vClaim(); };
      var L = $("#lines");
      L.oninput = function (e) { var t = e.target; if (!t.dataset.k) return; var l = d.lines[+t.dataset.i]; l[t.dataset.k] = t.dataset.k === "amt" ? +String(t.value).replace(/[^\d]/g, "") : t.value; if (t.dataset.k === "amt") l.unsure = false; $("#tot").textContent = won(sumL(d.lines)); toggleSubmit(); showDoc(); };
      L.onchange = function (e) { var t = e.target; if (t.dataset.okd !== undefined) { d.lines[+t.dataset.okd].okdup = t.checked; toggleSubmit(); showDoc(); } else if (/^(date|amt)$/.test(t.dataset.k)) dupScan(); };
      dupScan();
      L.onclick = function (e) { var t = e.target; if (t.dataset.del !== undefined) { d.lines.splice(+t.dataset.del, 1); vClaim(); } else if (t.dataset.zoom !== undefined) zoom(d.lines[+t.dataset.zoom].img); };
    }
    showDoc(); toggleSubmit();
  }
  function lineRow(l, i) {
    return '<div class="ln">' + (l.img ? '<img class="thumb" src="' + l.img + '" data-zoom="' + i + '">' : '<span class="thumb no">증빙<br>없음</span>') +
      '<label class="f">날짜<input type="date" data-k="date" data-i="' + i + '" value="' + esc(l.date) + '"></label>' +
      '<label class="f w">상호·내용<input data-k="store" data-i="' + i + '" value="' + esc(l.store) + '"></label>' +
      '<label class="f">금액<input class="amt" data-k="amt" data-i="' + i + '" value="' + (l.amt || "") + '" inputmode="numeric"></label>' +
      '<label class="f">결제<input data-k="pay" data-i="' + i + '" list="payList" size="9" value="' + esc(l.pay || "") + '"></label>' +
      '<button type="button" class="b red sm" data-del="' + i + '">삭제</button>' +
      '<div class="nt" data-note="' + i + '">' + noteOf(l, i) + "</div></div>";
  }
  function top0() { try { ((DONE && $(".prc")) || $(WIDE ? ".hd" : ".steps") || $(".hd") || root).scrollIntoView({ block: "start" }); } catch (e) {} }
  function sumL(lines) { return lines.reduce(function (a, l) { return a + (+l.amt || +l.amount || 0); }, 0); }
  function toggleSubmit() { var why = missing(WIDE ? 4 : DRAFT.step), b = $("#next") || $("#submit"); if (b) b.disabled = !!why; if ($("#whyNot")) $("#whyNot").textContent = why; }
  function vDone() {
    var F = [["상신", "청구서를 올리셨습니다"], ["재정부 검토", "재정부가 증빙서류와 청구금액을 대조하고 서명합니다"], ["담임목사 결재", "담임목사가 최종 결재합니다"], ["지급", "재정부가 지급계좌로 이체합니다"], ["장부 기장", "지출 장부에 저절로 적힙니다"]];
    if (DONE.own) F.splice(1, 2, ["재정부장 전결", "재정부장이 증빙서류를 대조하고 전결합니다. 담임목사 결재는 없습니다"]);
    main().innerHTML = '<section class="box"><h2>청구서를 상신했습니다<small>문서번호 ' + esc(DONE.no) + '</small></h2><div class="pad">' + esc(DONE.title) + ' · 청구금액 <b class="tot">' + won(DONE.total) + '</b></div><ol class="flow">' +
      F.map(function (f, i) { return '<li class="' + (i === 0 ? "done" : i === 1 ? "now" : "") + '"><b>' + (i + 1) + ". " + f[0] + (i === 1 ? " (지금 여기)" : "") + "</b><span>" + f[1] + "</span></li>"; }).join("") + "</ol>" +
      '<div class="pad mut">고칠 곳이 있으면 재정부가 사유를 적어 되돌려 보냅니다(반려). 어디까지 갔는지는 「청구 내역」에서 봅니다.</div>' +
      '<div class="act"><button type="button" class="b line" data-go="' + (DONE.own ? "own" : "claim") + '">새 청구서 작성</button><button type="button" class="b line" data-go="mine">청구 내역 보기</button>' + (P.finStaff ? '<span class="sp"></span><button type="button" class="b" data-go="approve">결재함으로 가기</button>' : "") + "</div></section>";
    main().onclick = function (e) { var b = e.target.closest("[data-go]"); if (!b) return; DONE = null; TAB = b.dataset.go; render(); top0(); };
  }

  // ── 휴대폰 사진 줄이기·긴 영수증 조각 (연습판과 같은 셈, 시험: D:\클코저장소\재정부전산화\긴영수증시험\) ──
  var AI_MAX_EDGE = 1568, AI_MAX_PIXELS = 1150000, AI_MAX_BYTES = 1500000;
  function decodeImage(file) {
    return createImageBitmap(file, { imageOrientation: "from-image" }).catch(function () {
      return new Promise(function (res, rej) { var u = URL.createObjectURL(file), im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { rej(new Error("decode")); }; im.src = u; });
    });
  }
  function jpegUnder(c) { var q = 0.85, url = c.toDataURL("image/jpeg", q); while (url.length * 0.75 > AI_MAX_BYTES && q > 0.5) { q -= 0.1; url = c.toDataURL("image/jpeg", q); } return url; }
  function optimizeForAI(file) {
    return decodeImage(file).then(function (bmp) {
      var W = bmp.width, H = bmp.height, k = Math.min(1, AI_MAX_EDGE / Math.max(W, H), Math.sqrt(AI_MAX_PIXELS / (W * H)));
      var c = document.createElement("canvas"); c.width = Math.round(W * k); c.height = Math.round(H * k);
      var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = "high"; g.drawImage(bmp, 0, 0, c.width, c.height);
      var url = jpegUnder(c), tl = tilesForAI(bmp);
      var parts = tl || [{ b64: url.split(",")[1] }];
      return { dataUrl: url, b64: url.split(",")[1], parts: parts, bytes: parts.reduce(function (s, p) { return s + Math.round(p.b64.length * 0.75); }, 0), origBytes: file.size };
    });
  }
  function cropPaper(bmp) {
    var W = bmp.width, H = bmp.height, s = 400 / Math.max(W, H), w = Math.max(1, Math.round(W * s)), h = Math.max(1, Math.round(H * s));
    var c = document.createElement("canvas"); c.width = w; c.height = h; var g = c.getContext("2d"); g.drawImage(bmp, 0, 0, w, h);
    var d = g.getImageData(0, 0, w, h).data, L = new Uint8Array(w * h), i, x, y;
    for (i = 0; i < w * h; i++) L[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) | 0;
    var sorted = Array.from(L).sort(function (a, b) { return a - b; }), med = sorted[(sorted.length * 0.5) | 0], hi = sorted[(sorted.length * 0.98) | 0], thr = med + (hi - med) * 0.5;
    var cols = new Array(w).fill(0), rows = new Array(h).fill(0);
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) if (L[y * w + x] > thr) { cols[x]++; rows[y]++; }
    var xs = [], ys = []; for (x = 0; x < w; x++) if (cols[x] > h * 0.15) xs.push(x);
    for (y = 0; y < h; y++) if (rows[y] > Math.max(3, xs.length * 0.3)) ys.push(y);
    var all = { x: 0, y: 0, w: W, h: H };
    if (!xs.length || !ys.length) return all;
    var x0 = xs[0], x1 = xs[xs.length - 1] + 1, y0 = ys[0], y1 = ys[ys.length - 1] + 1;
    if ((x1 - x0) * (y1 - y0) > 0.85 * w * h || (x1 - x0) < w * 0.08) return all;
    var p = 0.03 * Math.max(w, h), bx = Math.max(0, Math.round((x0 - p) / s)), by = Math.max(0, Math.round((y0 - p) / s));
    return { x: bx, y: by, w: Math.min(W, Math.round((x1 + p) / s)) - bx, h: Math.min(H, Math.round((y1 + p) / s)) - by };
  }
  function tilesForAI(bmp) {
    var b; try { b = cropPaper(bmp); } catch (e) { return null; }
    var vert = b.h >= b.w, Lng = vert ? b.h : b.w, Sh = vert ? b.w : b.h;
    if (!vert || !Sh || Lng / Sh <= 2.5) return null;     // 보통 영수증·가로로 긴 캡처는 통째로
    var k = Math.min(1, 900 / Sh), across = Math.round(Sh * k), along = Math.round(Lng * k);
    var th = Math.round(across * 1.4), ov = Math.round(th * 0.12), n = Math.ceil((along - ov) / (th - ov));
    if (n > 8) { n = 8; th = Math.ceil((along + ov * (n - 1)) / n); }
    var step = n > 1 ? (along - th) / (n - 1) : 0, out = [];
    for (var i = 0; i < n; i++) {
      var top = Math.round(i * step), len = Math.min(th, along - top), cw = across, ch = len;
      var kk = Math.min(1, AI_MAX_EDGE / Math.max(cw, ch), Math.sqrt(AI_MAX_PIXELS / (cw * ch))); cw = Math.round(cw * kk); ch = Math.round(ch * kk);
      var c = document.createElement("canvas"); c.width = cw; c.height = ch;
      var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cw, ch); g.imageSmoothingQuality = "high";
      g.drawImage(bmp, b.x, b.y + top / k, b.w, len / k, 0, 0, cw, ch);
      out.push({ b64: jpegUnder(c).split(",")[1] });
    }
    return out;
  }
  var kb = function (n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + "MB" : Math.round(n / 1024) + "KB"; };
  function aiRead(groups, kinds) {
    var items = groups.map(function (g, i) { return g.length === 1 ? { data: g[0].b64, media_type: "image/jpeg" } : { kind: kinds[i] || "tiles", parts: g.map(function (p) { return { data: p.b64, media_type: "image/jpeg" }; }) }; });
    var chunks = [], cur = [], np = 0;   // 서버: 한 번에 영수증 10장·조각 24개까지
    items.forEach(function (it) { var n = it.parts ? it.parts.length : 1; if (cur.length && (cur.length >= 10 || np + n > 24)) { chunks.push(cur); cur = []; np = 0; } cur.push(it); np += n; });
    if (cur.length) chunks.push(cur);
    return Promise.all(chunks.map(function (ch) {
      return call(SB() + "/functions/v1/receipt-read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ images: ch }) }).then(function (d) { if (!d || !d.results) throw new Error((d && d.error) || "읽기 실패"); return d.results; });
    })).then(function (parts) { return [].concat.apply([], parts); });
  }
  function fileHash(f) {
    return f.arrayBuffer().then(function (buf) { return crypto.subtle.digest("SHA-256", buf); })
      .then(function (b) { return Array.from(new Uint8Array(b)).slice(0, 12).map(function (x) { return x.toString(16).padStart(2, "0"); }).join(""); })
      .catch(function () { return (f.name + "_" + f.size).replace(/[^0-9a-z_]/gi, ""); });
  }
  function readReceipts(files, oneReceipt) {
    var msg = $("#ocrmsg"), opt = [];
    var seq = files.reduce(function (p, f, k) {
      return p.then(function () { msg.innerHTML = (k + 1) + "/" + files.length + "번째 사진 크기 맞추는 중…"; return optimizeForAI(f).then(function (o) { opt.push(o); }, function () { opt.push(null); }); });
    }, Promise.resolve());
    seq.then(function () {
      var sizeNote = opt.map(function (o, i) { return o ? files[i].name + ": " + kb(o.origBytes) + " -⁠> " + kb(o.bytes) + (o.parts.length > 1 ? " (긴 영수증 " + o.parts.length + "조각)" : "") : files[i].name + ": 열 수 없는 사진"; }).join(" · ");
      var groups = [];
      if (oneReceipt && files.length > 1) {
        var idx = opt.map(function (o, k) { return o ? k : -1; }).filter(function (k) { return k >= 0; }), parts = [];
        idx.forEach(function (k) { parts = parts.concat(opt[k].parts); });
        if (parts.length > 8) parts = idx.map(function (k) { return { b64: opt[k].b64 }; });
        if (idx.length) groups.push({ idx: idx, parts: parts.slice(0, 8), kind: "shots" });
        opt.forEach(function (o, k) { if (!o) groups.push({ idx: [k], parts: null }); });
      } else opt.forEach(function (o, k) { groups.push({ idx: [k], parts: o ? o.parts : null, kind: "tiles" }); });
      var good = groups.filter(function (g) { return g.parts; });
      var nT = good.reduce(function (s, g) { return s + g.parts.length; }, 0);
      msg.innerHTML = "클로드가 영수증 " + good.length + "장을 읽는 중…" + (nT > good.length ? " (긴 영수증은 나눠서 읽어 조금 더 걸립니다)" : "") + " (보통 10~20초)";
      var aiErr = "";
      return (good.length ? aiRead(good.map(function (g) { return g.parts; }), good.map(function (g) { return g.kind; })).catch(function (e) { aiErr = e.message; return null; }) : Promise.resolve(null)).then(function (ai) {
        var gi = 0, added = [];
        return groups.reduce(function (p, G) {
          return p.then(function () {
            var o = opt[G.idx[0]];
            if (!o) { DRAFT.lines.push({ date: today(), store: "", amt: 0, img: null, unsure: true, err: "사진을 열 수 없습니다(아이폰 HEIC 라면 휴대폰에서 바로 올려 주세요)" }); return; }
            return Promise.all(G.idx.map(function (k) { return fileHash(files[k]); })).then(function (hs) {
              var hash = hs[0] + (hs.length > 1 ? "_" + hs.slice(1).map(function (h) { return h.slice(0, 12); }).join("_") : "");
              var recs;
              if (ai) { var res = ai[gi]; recs = (res && res.receipts) || []; if (!recs.length) recs = [{ date: "", store: "", total: 0, confidence: "low", note: (res && res.note) || "읽지 못함" }]; }
              else recs = [{ date: "", store: "", total: 0, confidence: "low", note: "자동 읽기 실패 — 직접 넣어 주세요" }];
              gi++;
              if (G.idx.length > 1) recs.forEach(function (rc) { rc.note = ["사진 " + G.idx.length + "장을 영수증 한 장으로 읽음", rc.note].filter(Boolean).join(" · "); });
              recs.forEach(function (rc, ri) {
                var line = { date: rc.date || today(), store: rc.store || "", amt: +rc.total || 0, img: o.dataUrl, hash: ri ? hash + "_" + ri : hash, fileHash: hash,
                  raw: [rc.items, rc.payment, rc.card_last4 ? "카드 끝 " + rc.card_last4 : "", rc.note].filter(Boolean).join(" · "), unsure: !rc.total || rc.confidence === "low",
                  cat: guessCat([rc.store, rc.items].join(" ")), pay: rc.payment || "" };
                if (DRAFT.lines.some(function (x) { return x.hash && x.hash === line.hash; })) line.dup = "이 청구서에 같은 사진이 두 번 들어갔습니다";
                DRAFT.lines.push(line); added.push(line);
              });
            });
          });
        }, Promise.resolve()).then(function () {
          if (!added.length) return;
          return rpc("fin_dup_check", { p_lines: added.map(function (l) { return { hash: l.hash, date: l.date, amt: l.amt }; }) }).then(function (r) {
            (r || []).forEach(function (x) { if (added[x.i] && !added[x.i].dup) added[x.i].dup = x.msg; });
          }).catch(function () {});
        }).then(function () {
          vClaim();
          var nGem = ai ? ai.filter(function (r) { return r && r.engine === "gemini"; }).length : 0;
          $("#ocrmsg").innerHTML = files.length + "장 읽기 끝 (" + (ai ? "클로드로 읽음" + (nGem ? " — " + nGem + "장은 제미나이로 읽음" : "") : "자동 읽기 실패" + (aiErr ? ": " + esc(aiErr) : "") + " — 칸에 직접 넣어 주세요") + "). <b>금액이 맞는지 꼭 한 번 보시고</b> 틀리면 칸을 눌러 고쳐 주세요.<br><span class=\"mut\">사진 크기: " + esc(sizeNote) + "</span>";
        });
      });
    });
  }
  function dataURLtoBlob(u) { var a = u.split(","), bin = atob(a[1]), arr = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i); return new Blob([arr], { type: "image/jpeg" }); }
  function uploadImg(line) {   // 비공개 보관함에 넣기(같은 사진이 이미 있으면 그대로 씀)
    if (!line.img) return Promise.resolve(null);
    var path = ME.uid + "/" + (line.date || today()).slice(0, 4) + "/" + String(line.fileHash || line.hash).replace(/[^0-9a-z_]/gi, "") + ".jpg";
    return fetch(SB() + "/storage/v1/object/receipts/" + path, { method: "POST", headers: { apikey: AK(), Authorization: "Bearer " + tok(), "Content-Type": "image/jpeg", "x-upsert": "false" }, body: dataURLtoBlob(line.img) })
      .then(function (r) { if (r.ok) return path; return r.text().then(function (t) { if (/exists|Duplicate|409/i.test(t) || r.status === 409) return path; throw new Error("사진 올리기 실패: " + t); }); });
  }
  function submitClaim() {
    var d = DRAFT, btn = $("#submit"); btn.disabled = true; btn.textContent = "사진 올리는 중…";
    var paths = {};
    d.lines.reduce(function (p, l) { return p.then(function () { var key = l.fileHash || l.hash; if (!l.img || paths[key] !== undefined) return; return uploadImg(l).then(function (pth) { paths[key] = pth; }); }); }, Promise.resolve())
      .then(function () {
        btn.textContent = "청구서 내는 중…";
        return rpc("fin_claim_submit", { p: { own: !!d.own, budget_code: d.code || null, committee: d.comm, dept: d.dept, item: d.item, title: d.title.trim(), bank_account: d.account.trim(), memo: (d.memo || "").trim(),
          lines: d.lines.map(function (l) { return { date: l.date, store: l.store, amt: +l.amt || 0, img_path: l.img ? paths[l.fileHash || l.hash] : null, img_hash: l.img ? l.hash : null, note: l.raw || "", cat: l.cat || "기타", pay: l.pay || "", memo: dupMemo(l) || l.memo || "" }; }) } });
      })
      .then(function (r) { DONE = { own: !!d.own, no: r.claim_no || "", title: d.title.trim(), total: r.total }; DRAFT = null; return reload(d.own ? "own" : "claim").then(top0); })
      .catch(function (e) { alert("청구서를 내지 못했습니다: " + e.message); btn.disabled = false; btn.textContent = "청구서 상신"; });
  }

  // ───────── 2. 청구서 모양·목록 (한 건을 누르면 바로 아래에 펼쳐짐) ─────────
  function feeOf(acct) { return /농협|축협|NH/i.test(acct || "") ? 0 : 500; }   // 교회 통장이 농협: 농협끼리는 0원, 다른 은행은 500원
  function docView(c) {   // c.draft = 아직 상신하지 않은 것
    var row = function (h, v) { return "<tr><th>" + h + "</th><td>" + v + "</td></tr>"; }, own = isOwn(c), none = '<span class="mut">아직 적지 않았습니다</span>';
    var ev = c.lines.map(function (l) { return '<li>' + (l.img_path ? '<img class="thumb" data-path="' + esc(l.img_path) + '" alt="영수증 사진 크게 보기">' : '<span class="thumb no">증빙<br>없음</span>') + "<div>" + esc(l.store || "상호 없음") + "<small>" + esc(l.rdate || "") + (l.pay ? " · " + esc(l.pay) : "") + "</small></div><b>" + won(l.amount) + "</b>" + (l.note ? '<small class="nt">' + esc(l.note) + "</small>" : "") + (/^겹침 확인/.test(l.memo || "") ? '<small class="nt warn">' + esc(l.memo) + "</small>" : "") + "</li>"; }).join("");
    return '<div class="doc"><div class="dt"><div><h3>지출청구서</h3><p>' + (c.draft ? "상신하면 문서번호가 붙습니다" : "문서번호 " + esc(c.claim_no) + " · 청구인 " + esc(c.claimant_name)) + "</p></div>" + apprLine(c) + "</div>" +
      '<table class="dl">' + row("예산과목", c.item ? esc(c.dept === c.item ? c.item : c.dept + " -⁠> " + c.item) : none) + row("적요", esc(c.title) || none) + row("지급계좌", esc(c.bank_account) || none) + row("증빙서류", ev ? '<ul class="ev">' + ev + "</ul>" : none) +
      row("청구금액", '<span class="tot">' + won(c.total) + "</span>") + (c.memo ? row("비고", esc(c.memo)) : "") +
      (c.status === 4 ? row("지급", esc(c.paid_at) + " 이체 · 이체 수수료 " + won(c.fee || 0) + '<small class="mut">' + (c.fund ? "지급 재원: " + esc(c.fund) + " (적립 통장)" + (+c.fee ? ". 수수료도 이 헌금에서 나갔습니다" : "") : "지급 재원: 일반 재정" + (+c.fee ? ". 수수료는 「통장 수수료」 과목으로 따로 기장됩니다" : "")) + "</small>") : "") +
      (c.draft ? "" : row("처리 기록", c.log.map(function (g) { return '<div class="lg">' + fmtT(g.at) + " " + esc(g.who_name) + " · " + esc(actName(g.act, own)) + (g.memo ? '<br><span class="warn">반려 사유: ' + esc(g.memo) + "</span>" : "") + "</div>"; }).join(""))) + "</table></div>";
  }
  function claimList(list, o) {   // o: { none, act(c) = 처리 단추, flat = 누르면 청구 내역으로 }
    if (!list.length) return '<div class="pad mut">' + o.none + "</div>";
    var st = function (c) { return '<span class="st s' + c.status + '">' + stText(c) + "</span>"; }, on = function (c) { return !o.flat && OPEN === c.id; };
    var where = function (c) { return c.dept; }, at = function (c) { return esc(fmtT(c.created_at).slice(5, 10).replace("-", ".")); };
    var body = function (c) { return docView(c) + (o.act ? o.act(c) : "") + '<div class="act"><button type="button" class="b line" data-print="' + c.id + '">청구서 인쇄·PDF</button>' + (o.btn ? o.btn(c) : "") + "</div>"; };
    var name = function (c) { return '<button type="button" class="lk" aria-expanded="' + on(c) + '">' + esc(c.title) + "</button>"; }, go = o.flat ? "data-see" : "data-open";
    if (!WIDE) return list.map(function (c) { return '<div class="cd' + (on(c) ? " on" : "") + '" ' + go + '="' + c.id + '"><div>' + name(c) + st(c) + '</div><div><span class="mut">' + at(c) + " · " + esc(c.claimant_name) + "</span><b>" + won(c.total) + "</b></div></div>" + (on(c) ? '<div class="opn">' + body(c) + "</div>" : ""); }).join("");
    return '<table class="lst"><tr><th>문서번호</th><th>적요</th><th>예산과목</th><th>청구인</th><th class="num">금액(원)</th><th>진행</th></tr>' + list.map(function (c) {
      return '<tr class="r' + (on(c) ? " on" : "") + '" ' + go + '="' + c.id + '"><td>' + esc(c.claim_no) + "<small>" + at(c) + "</small></td><td>" + name(c) + "<small>" + esc(where(c)) + "</small></td><td>" + esc(c.item) + "</td><td>" + esc(c.claimant_name) + '</td><td class="num"><b>' + won(c.total).slice(0, -1) + "</b></td><td>" + st(c) + "</td></tr>" + (on(c) ? '<tr class="open"><td colspan="6">' + body(c) + "</td></tr>" : ""); }).join("") + "</table>";
  }
  function bindList(more) {
    fillThumbs();
    main().onclick = function (e) {
      if (e.target.closest("img[data-path],[data-print],.doc,.pay")) return more && more(e);
      var s = e.target.closest("[data-see]"), r = e.target.closest("[data-open]");
      if (s) { TAB = "mine"; OPEN = +s.dataset.see; return render(); }
      if (r) { OPEN = OPEN === +r.dataset.open ? 0 : +r.dataset.open; return render(); }
      if (more) more(e);
    };
  }
  function vMine() {
    var mine = CLAIMS.filter(function (c) { return c.claimant === ME.uid; });
    var sum = function (f) { return mine.filter(f).reduce(function (a, c) { return a + (+c.total || 0); }, 0); }, tot = sum(function (c) { return c.status !== 9; }), paid = sum(function (c) { return c.status === 4; });
    var k = function (h, v) { return "<div><span>" + h + "</span><b>" + won(v).slice(0, -1) + "<small>원</small></b></div>"; };
    main().innerHTML = '<section class="box kpi k3">' + k("청구금액", tot) + k("지급액", paid) + k("미지급액", tot - paid) + '</section><section class="box"><h2>상신한 청구서 ' + mine.length + "건</h2>" + claimList(mine, { none: "아직 상신한 청구서가 없습니다." }) + "</section>";
    bindList();
  }

  // ───────── 3. 결재함: 재정부 검토 -⁠> 담임목사 결재 -⁠> 지급(이체 수수료) ─────────
  function fundLeft(n) { return fundSum().filter(function (f) { return f.name === n; })[0].left; }
  var FEE = {}, SRC = {};   // SRC = 지급 재원(빈 값 = 일반 재정, 아니면 목적헌금 이름)
  function vApprove() {
    var pick = function (f) { return CLAIMS.filter(f); }, wait = pick(function (c) { return myTurn(c) && c.status < 3; }), pay = pick(function (c) { return myTurn(c) && c.status === 3; }), rest = pick(function (c) { return !myTurn(c); });
    if (!OPEN && (wait[0] || pay[0])) OPEN = (wait[0] || pay[0]).id;
    var bt = function (a, c, t, k) { return '<button type="button" class="b ' + (k || "") + '" data-act="' + a + '" data-id="' + c.id + '">' + t + "</button>"; };
    var turn = function (t) { return '<div class="turn">' + t + "</div>"; };
    var act = function (c) {
      if (P.finStaff && c.status === 1) return turn("지금은 <b>" + (isOwn(c) ? "재정부장 전결" : "재정부 검토") + "</b> 차례입니다. 증빙서류와 청구금액이 맞는지 대조합니다.");
      if (P.isOwner && c.status === 2) return turn("지금은 <b>담임목사 결재</b> 차례입니다.");
      if (P.finStaff && c.status === 3) {
        var f = FEE[c.id] == null ? feeOf(c.bank_account) : FEE[c.id], op = function (v, t) { return '<button type="button" data-fee="' + v + '" data-id="' + c.id + '" class="' + (f === v ? "on" : "") + '" aria-pressed="' + (f === v) + '">' + t + "</button>"; };
        return turn("지금은 <b>지급</b> 차례입니다. 은행에서 먼저 이체한 뒤 아래를 적고 「지급 완료」를 누릅니다.") +
          '<table class="ft pay"><tr><th>지급 재원</th><td><div class="op">' + [""].concat(FUNDS.map(function (x) { return x.name; })).map(function (v) { var o = (SRC[c.id] || "") === v; return '<button type="button" data-src="' + v + '" data-id="' + c.id + '" class="' + (o ? "on" : "") + '" aria-pressed="' + o + '">' + (v || "일반 재정") + "</button>"; }).join("") + '</div><small class="mut">' + (SRC[c.id] ? "적립 통장에서 보냅니다. 지금 남은 돈은 " + won(fundLeft(SRC[c.id])) + "입니다." : "목적헌금으로 쓰는 돈이면 그 헌금을 누릅니다.") + '</small></td></tr><tr><th>이체일</th><td><input type="date" id="pd_' + c.id + '" value="' + today() + '"></td></tr><tr><th>이체 수수료</th><td><div class="op">' + op(0, "수수료 없음") + op(500, "500원") + '<label>다른 금액 <input class="amt" inputmode="numeric" id="fe_' + c.id + '" value="' + (f !== 0 && f !== 500 ? f : "") + '"></label></div><small class="mut">' + (feeOf(c.bank_account) ? "농협이 아닌 계좌라서 500원으로 골라 두었습니다." : "농협 계좌라서 수수료 없음으로 골라 두었습니다.") + " 통장에 찍힌 금액과 다르면 바꿉니다.</small></td></tr>" +
          '<tr><th>통장 출금액</th><td><b class="tot" id="fo_' + c.id + '">' + won(+c.total + f) + '</b><small class="mut">' + (SRC[c.id] ? "청구금액과 수수료가 모두 " + SRC[c.id] + "에서 나갑니다" : "장부에는 청구금액과 수수료(재정부 -⁠> 통장 수수료)가 따로 기장됩니다") + '</small></td></tr></table>';
      }
      return "";
    };
    var btn = function (c) {
      var no = '<span class="sp"></span>' + bt("reject", c, "반려", "red");
      if (P.finStaff && c.status === 1) return no + bt("confirm", c, isOwn(c) ? "재정부장 전결" : "검토 서명"); if (P.isOwner && c.status === 2) return no + bt("approve", c, "결재"); if (P.finStaff && c.status === 3) return no + bt("pay", c, "지급 완료");
      return "";
    };
    var sum = function (l) { return won(l.reduce(function (a, c) { return a + (+c.total || 0); }, 0)); }, sec = function (h, l, none) { return '<section class="box"><h2>' + h + " " + l.length + "건<small>" + sum(l) + "</small></h2>" + claimList(l, { none: none, act: act, btn: btn }) + "</section>"; };
    main().innerHTML = sec("결재 대기", wait, "결재를 기다리는 청구서가 없습니다.") + sec("지급 대기", pay, "지급을 기다리는 청구서가 없습니다.") + (rest.length ? sec("처리한 청구서", rest, "") : "") +
      '<p class="mut">재정부 검토 -⁠> 담임목사 결재 -⁠> 지급 -⁠> 장부 기장 순서입니다. 담임목사 본인 청구는 재정부장이 전결합니다.</p>';
    var feeNow = function (id) { var c = CLAIMS.filter(function (x) { return x.id === id; })[0]; return FEE[id] == null ? feeOf(c.bank_account) : FEE[id]; };
    main().oninput = function (e) { if (!/^fe_/.test(e.target.id)) return; var id = +e.target.id.slice(3), v = String(e.target.value).replace(/[^\d]/g, ""), c = CLAIMS.filter(function (x) { return x.id === id; })[0]; FEE[id] = v === "" ? null : +v; $("#fo_" + id).textContent = won(+c.total + feeNow(id)); root.querySelectorAll('[data-fee][data-id="' + id + '"]').forEach(function (b) { b.classList.toggle("on", +b.dataset.fee === feeNow(id)); }); };
    bindList(function (e) {
      var sb = e.target.closest("[data-src]"); if (sb) { SRC[+sb.dataset.id] = sb.dataset.src; return vApprove(); }
      var fb = e.target.closest("[data-fee]"); if (fb) { FEE[+fb.dataset.id] = +fb.dataset.fee; return vApprove(); }
      var t = e.target.closest("button[data-act]"); if (!t) return;
      var id = +t.dataset.id, a = t.dataset.act;
      var go = function (params) { t.disabled = true; return rpc("fin_claim_act", Object.assign({ p_id: id, p_act: a }, params)).then(function () { return reload("approve"); }).catch(function (er) { alert(er.message); t.disabled = false; }); };
      if (a === "confirm" || a === "approve") signPad(ME.name, function (sig) { go({ p_sig: sig }); });
      else if (a === "reject") { var why = prompt("반려 사유를 적어 주세요 (청구인에게 보입니다)"); if (why && why.trim()) go({ p_memo: why.trim() }); }
      else if (a === "pay") { var pd = (root.querySelector("#pd_" + id) || {}).value || today(), f = feeNow(id); if (confirm(pd + " " + (SRC[id] || "일반 재정") + "에서 이체, 수수료 " + won(f) + "으로 지급 완료 처리하고 지출 장부에 넣을까요? (연습이라 실제로는 안 들어갑니다)")) go({ p_paid: pd, p_fee: f, p_fund: SRC[id] || "" }); }
    });
  }

  // ───────── 지출 청구서(인쇄용) — 2026-12-19 목사님 최종본과 같은 모양 ─────────
  //   1. 받으실 분별 합계 + 결재란(재정부장 | 담임목사: 서명 그림, 담임목사 본인 청구면 재정부장 「전결」·담임목사 칸 빗금)
  //   2. 항목별 내역(항목 칸 묶기 · 날짜 · 내용 · 결제 · 금액 · 붙임 · 비고, 소계·합계, 메모 노란 상자)  붙임. 영수증(3칸, 테두리)
  var CIRC = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳㉑㉒㉓㉔㉕㉖㉗㉘㉙㉚㉛㉜㉝㉞㉟㊱㊲㊳㊴㊵㊶㊷㊸㊹㊺㊻㊼㊽㊾㊿";
  function circ(n) { return n >= 1 && n <= CIRC.length ? CIRC.charAt(n - 1) : "(" + n + ")"; }
  function md(d) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || ""); return m ? m[2] + "/" + m[3] : ""; }
  function claimDocHTML(c, urls) {
    var n = function (v) { return (Math.round(+v) || 0).toLocaleString("ko-KR"); };
    var cd = new Date(c.created_at || Date.now());
    var own = isOwn(c);
    var sigOf = function (act) { var g = (c.log || []).filter(function (x) { return x.act === act && x.sig; }).pop(); return g ? '<img src="' + g.sig + '" style="max-width:90%;max-height:60px">' : ""; };
    var byCat = {};
    c.lines.forEach(function (l) { var k = CATS.indexOf(l.cat) >= 0 ? l.cat : "기타"; (byCat[k] = byCat[k] || []).push(l); });
    var no = 0, pics = [], body = "";
    CATS.forEach(function (k) {
      var ls = byCat[k]; if (!ls) return;
      var sub = 0;
      ls.forEach(function (l, i) {
        var mark = "—";
        if (l.img_path) { no++; mark = circ(no); pics.push({ no: no, l: l }); }
        sub += +l.amount || 0;
        body += "<tr>" + (i === 0 ? '<td class="cat" rowspan="' + ls.length + '">' + esc(k) + "</td>" : "") +
          '<td class="c">' + esc(md(l.rdate)) + "</td><td>" + esc(l.store) + '</td><td class="c">' + esc(l.pay || "") + '</td><td class="r">' + n(l.amount) +
          '</td><td class="c">' + mark + '</td><td class="note">' + esc(l.memo || "") + "</td></tr>";
      });
      if (ls.length > 1) body += '<tr class="sub"><td></td><td></td><td class="r">' + esc(k) + ' 소계</td><td></td><td class="r">' + n(sub) + "</td><td></td><td></td></tr>";
    });
    body += '<tr class="tot"><td class="c">합계</td><td></td><td></td><td></td><td class="r">' + n(c.total) + "</td><td></td><td></td></tr>";
    if (c.memo) body += '<tr class="memo"><td colspan="7">' + String(c.memo).split(/\n\s*\n/).map(function (p) {
      return "<p>" + esc(p.trim()).replace(/^※\s*/, "").replace(/\n/g, "<br>&nbsp;&nbsp;&nbsp;").replace(/^/, "※ ") + "</p>"; }).join("") + "</td></tr>";
    var grid = "";
    for (var i = 0; i < pics.length; i += 3) {
      grid += "<tr>" + [0, 1, 2].map(function (j) {
        var p = pics[i + j]; if (!p) return "<td></td>";
        return '<td><b>' + circ(p.no) + " " + n(p.l.amount) + '원</b><div class="cap">' + esc(md(p.l.rdate) + " " + (p.l.store || "")) + "</div>" +
          (urls[p.l.img_path] ? '<img src="' + urls[p.l.img_path] + '">' : '<div class="cap">(사진을 열지 못함)</div>') + "</td>";
      }).join("") + "</tr>";
    }
    return '<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>' + esc(c.claim_no) + " 지출 청구서</title><style>" +
      "@page{size:A4;margin:15mm 18mm 12mm}body{font-family:'Malgun Gothic','맑은 고딕',sans-serif;color:#111;margin:0;font-size:9.5pt}" +
      "h1{text-align:center;color:#1F3864;font-size:20pt;margin:0 0 4px}.subt{text-align:right;color:#666;font-size:10pt;margin-bottom:8px}" +
      "h2{color:#1F3864;font-size:12pt;margin:10px 0 4px}table{border-collapse:collapse}td,th{border:0.12mm solid #000;padding:3px 5px;vertical-align:middle}" +
      "th{background:#DCE6F0;font-weight:700}.c{text-align:center}.r{text-align:right}.cat{text-align:center;font-weight:700}.note{font-size:8.5pt}" +
      ".sub td{background:#F2F2F2;font-weight:700}.tot td{background:#FFF2CC;font-weight:700;font-size:10.5pt}" +
      ".memo td{background:#FFF2CC;font-size:13pt;font-weight:700;padding:4mm 3mm;line-height:1.5}.memo p{margin:0 0 1em}.memo p:last-child{margin:0}" +
      ".top{display:flex;justify-content:space-between;align-items:flex-start}.who td,.who th{height:8mm;text-align:center}.who .r{text-align:right}" +
      ".ok th{width:26mm}.ok td{height:20mm;vertical-align:top;text-align:center}.slash{background:linear-gradient(to top right,transparent calc(50% - .6px),#000 50%,transparent calc(50% + .6px))}" +
      ".foot{font-size:8.5pt;color:#666;text-align:right;margin-top:2px}.grid{width:100%;table-layout:fixed;page-break-before:always}.grid td{text-align:center;vertical-align:top;padding:6px}" +
      ".grid img{max-width:100%;max-height:100mm}.cap{font-size:8.5pt;color:#666}.bar{margin:10px 0;text-align:center}@media print{.bar{display:none}}</style></head><body>" +
      '<div class="bar"><button onclick="print()" style="font-size:14px;padding:8px 18px">인쇄 · PDF로 저장</button></div>' +
      "<h1>지출 청구서 (" + cd.getFullYear() + "년 " + (cd.getMonth() + 1) + "월)</h1>" +
      '<div class="subt">노진교회 재정부 귀중 &nbsp;·&nbsp; 작성일 ' + cd.getFullYear() + "년 " + (cd.getMonth() + 1) + "월 " + cd.getDate() + "일 &nbsp;·&nbsp; [재정부 제출용] &nbsp;·&nbsp; " + esc(c.claim_no) + "</div>" +
      '<div style="font-size:9pt;color:#444;margin-bottom:4px">' + esc(c.title) + (c.budget_code && c.item ? " · 예산 항목 " + esc(c.dept === c.item ? c.item : (c.dept || "") + " -⁠> " + c.item) : "") + "</div>" +
      "<h2>1. 받으실 분별 합계</h2>" +
      '<div class="top"><table class="who"><tr><th style="width:40mm">받으실 분</th><th style="width:35mm">금액(원)</th></tr>' +
      "<tr><td>" + esc(c.claimant_name || "") + '</td><td class="r">' + n(c.total) + '</td></tr><tr class="tot"><td>합계</td><td class="r">' + n(c.total) + "</td></tr></table>" +
      '<div><table class="ok"><tr><th>재정부장</th><th>담임목사</th></tr><tr>' +
      (own ? '<td style="text-align:left;font-size:8.5pt;font-weight:700;color:#666">전결<div style="text-align:center">' + sigOf("재정부 확인") + '</div></td><td class="slash"></td>'
           : "<td>" + sigOf("재정부 확인") + "</td><td>" + sigOf("최종 결재") + "</td>") + "</tr></table>" +
      (own ? '<div class="foot">※ 담임목사 본인 청구이므로 재정부장이 전결합니다.</div>' : "") + "</div></div>" +
      '<h2>2. 항목별 내역</h2><table style="width:100%"><colgroup><col style="width:26mm"><col style="width:13mm"><col style="width:36mm"><col style="width:36mm"><col style="width:21mm"><col style="width:12mm"><col style="width:28mm"></colgroup>' +
      "<tr><th>항목</th><th>날짜</th><th>내용</th><th>결제</th><th>금액(원)</th><th>붙임</th><th>비고</th></tr>" + body + "</table>" +
      (pics.length ? '<div style="page-break-before:always"><h2>붙임. 영수증</h2><div style="font-size:9pt;color:#666;margin-bottom:4px">※ 붙임 칸의 번호는 아래 영수증 번호와 같습니다. \'—\'는 영수증이 따로 없는 건입니다.</div>' +
        '<table class="grid" style="page-break-before:auto">' + grid + "</table></div>" : "") +
      "</body></html>";
  }
  function printClaim(id) {
    var c = CLAIMS.filter(function (x) { return x.id === id; })[0]; if (!c) return;
    var w = window.open("", "_blank"); if (!w) { alert("새 창이 막혀 있습니다. 팝업을 허용해 주세요."); return; }
    w.document.write("<p style='font-family:sans-serif;padding:20px'>청구서를 만드는 중입니다…</p>");
    var paths = c.lines.filter(function (l) { return l.img_path; }).map(function (l) { return l.img_path; });
    (paths.length ? call(SB() + "/storage/v1/object/sign/receipts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 3600, paths: paths }) }) : Promise.resolve([]))
      .then(function (arr) { var m = {}; (arr || []).forEach(function (x) { if (x.signedURL) m[x.path] = SB() + "/storage/v1" + x.signedURL; }); return m; }, function () { return {}; })
      .then(function (urls) { w.document.open(); w.document.write(claimDocHTML(c, urls)); w.document.close(); });
  }
  root.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-print]"); if (b) printClaim(+b.dataset.print); });
  function fillThumbs() {   // 보관함 사진은 1시간짜리 열람 주소로
    var imgs = Array.prototype.slice.call(main().querySelectorAll("img[data-path]"));
    if (!imgs.length) return;
    var paths = imgs.map(function (i) { return i.dataset.path; }).filter(function (p, i, a) { return a.indexOf(p) === i; });
    call(SB() + "/storage/v1/object/sign/receipts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 3600, paths: paths }) }).then(function (arr) {
      var map = {}; (arr || []).forEach(function (x) { if (x.signedURL) map[x.path] = SB() + "/storage/v1" + x.signedURL; });
      imgs.forEach(function (i) { var u = map[i.dataset.path]; if (u) { i.src = u; i.onclick = function () { zoom(u); }; } });
    }).catch(function () {});
  }

  function signPad(name, done) {
    var m = document.createElement("div"); m.className = "clm-modal";
    var W = Math.min(360, window.innerWidth - 60), H = 150, dpr = window.devicePixelRatio || 1;
    m.innerHTML = '<div class="box clm"><h2 style="margin:0 0 8px;font-size:1.1rem">서명해 주세요</h2><canvas width="' + W * dpr + '" height="' + H * dpr + '" style="width:' + W + "px;height:" + H + 'px"></canvas>' +
      '<div class="row"><button class="b line" data-x="clr">지우기</button><button class="b" data-x="ok">서명 완료</button><button class="b red" data-x="no">취소</button></div><div class="mut">' + esc(name) + " · " + fmtT(new Date().toISOString()) + " 로 남습니다</div></div>";
    document.body.appendChild(m);
    var cv = m.querySelector("canvas"), g = cv.getContext("2d"); g.scale(dpr, dpr); g.lineWidth = 2.5; g.lineCap = "round"; g.lineJoin = "round";
    var drawing = false, inked = false;
    var pos = function (e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.onpointerdown = function (e) { drawing = true; cv.setPointerCapture(e.pointerId); g.beginPath(); var p = pos(e); g.moveTo(p[0], p[1]); };
    cv.onpointermove = function (e) { if (!drawing) return; var p = pos(e); g.lineTo(p[0], p[1]); g.stroke(); inked = true; };
    cv.onpointerup = cv.onpointercancel = function () { drawing = false; };
    m.onclick = function (e) {
      var x = e.target.dataset && e.target.dataset.x; if (!x) return;
      if (x === "clr") { g.clearRect(0, 0, W, H); inked = false; }
      if (x === "no") m.remove();
      if (x === "ok") {
        if (!inked) { g.font = "700 72px serif"; g.textAlign = "center"; g.fillText(name || "서명", W / 2, 100, W - 20); }
        // 저장 크기를 줄이려고 작은 그림으로 다시 그림
        var s = document.createElement("canvas"); s.width = 240; s.height = 100; var sg = s.getContext("2d"); sg.drawImage(cv, 0, 0, 240, 100);
        done(s.toDataURL("image/png")); m.remove();
      }
    };
  }

  // ───────── 수입(헌금 구분)·월 마감(통장 잔액 대조) (2026-12-29 목사님 「세 가지 넣기」) ─────────
  // 통장이 둘이다: 일반 재정 통장 | 적립 통장(목적헌금). 목적헌금은 일반 재정과 섞지 않고 들어온 돈·쓴 돈·남은 돈을 따로 센다.
  // 아래 이름과 금액은 모두 지어낸 예시. 진짜 화면으로 옮길 때 BOOK 을 서버(offerings·fin_closed)에 잇는다.
  var GEN = ["십일조헌금", "주일헌금", "감사헌금", "선교헌금", "절기헌금", "기타수입"];
  var FUNDS = [{ name: "차량헌금", carry: 6000000, in: 2400000, out: 0 }, { name: "선교 특별헌금", carry: 800000, in: 1200000, out: 1500000 }, { name: "구제헌금", carry: 300000, in: 600000, out: 450000 }];
  var BOOK = { inc: [], no: 0, closed: null, rec: {}, log: [], m: null };   // closed = 첫 달부터 몇 달을 마감했나(차례로만 마감)
  function monOf(d) { return String(d).slice(0, 4) === FY.from.slice(0, 4) ? +String(d).slice(5, 7) - 1 : -1; }
  function closedN() { if (BOOK.closed == null) BOOK.closed = Math.max(0, monOf(today())); return BOOK.closed; }
  function lockMsg(d) { var k = monOf(d); return k < 0 ? "올해(" + FY.from.slice(0, 4) + "년) 날짜만 적을 수 있습니다." : k < closedN() ? k + 1 + "월은 마감해서 고칠 수 없습니다. 아직 마감하지 않은 달의 날짜로 적어 주세요." : ""; }
  function cut12(t) { var W = [8, 7, 8, 9, 8, 8, 7, 8, 9, 9, 9, 10], left = t; return W.map(function (w, i) { var v = i < 11 ? Math.round(t * w / 100 / 1000) * 1000 : left; left -= v; return v; }); }
  function paidIn(k, fund) { return CLAIMS.filter(function (c) { return c.status === 4 && monOf(c.paid_at) === k && !!c.fund === !!fund; }); }
  function fundSum() {
    return FUNDS.map(function (f) {
      var i = f.in, o = f.out; BOOK.inc.forEach(function (e) { if (e.kind === f.name) i += e.amt; }); CLAIMS.forEach(function (c) { if (c.status === 4 && c.fund === f.name) o += (+c.total || 0) + (+c.fee || 0); });
      return { name: f.name, carry: f.carry, in: i, out: o, left: f.carry + i - o };
    });
  }
  function ledger() {   // 달마다 두 통장의 장부 잔액. [일반, 적립]
    var R = reportData(), add = function (l, f) { return l.reduce(function (a, x) { return a + f(x); }, 0); }, inG = cut12(R.base.inc), outG = cut12(R.base.exp), inF = cut12(add(FUNDS, function (f) { return f.in; })), outF = cut12(add(FUNDS, function (f) { return f.out; }));
    var prev = [R.carry, add(FUNDS, function (f) { return f.carry; })], isF = function (e) { return GEN.indexOf(e.kind) < 0; };
    return R.fee.months.map(function (m, k) {
      var ent = function (f) { return add(BOOK.inc.filter(function (e) { return monOf(e.date) === k && isF(e) === f; }), function (e) { return e.amt; }); }, tot = function (c) { return +c.total || 0; }, fee = function (c) { return +c.fee || 0; };
      var r = { carry: prev, in: [inG[k] + ent(false), inF[k] + ent(true)], out: [outG[k] + add(paidIn(k, false), tot), outF[k] + add(paidIn(k, true), tot)], fee: [m.sum, add(paidIn(k, true), fee)] };
      prev = r.bal = [0, 1].map(function (i) { return r.carry[i] + r.in[i] - r.out[i] - r.fee[i]; }); return r;
    });
  }
  function yearBank() { if (closedN() < 12) return null; var L = ledger()[11], r = BOOK.rec[11]; return { g: L.bal[0], f: L.bal[1], cash: r ? r.cash[0] + r.cash[1] : 0 }; }   // 차액이 0이어야 마감되므로 장부 잔액 = 통장 + 입금 전 현금
  // ── 여기까지 셈, 아래는 화면 ──
  var wn = function (v) { return (v < 0 ? "△" : "") + won(Math.abs(v)).slice(0, -1); }, digits = function (v) { return +String(v == null ? "" : v).replace(/[^\d]/g, "") || 0; }, comma = function (v) { return v ? won(v).slice(0, -1) : ""; };
  var WHO = ["우리 성도", "외부 성도", "이름 모름"], HOW = ["현금", "통장 입금"], IN = null, INMSG = "";
  function newIn() { return { date: today(), kind: "", who: WHO[0], name: "", amt: 0, how: HOW[0], memo: "" }; }
  function inMissing() { var d = IN; return !d.kind ? "헌금 구분을 골라 주세요." : d.who !== WHO[2] && !d.name.trim() ? "낸 분 이름을 적어 주세요. 모르면 「이름 모름」을 누릅니다." : !(d.amt > 0) ? "금액을 적어 주세요." : lockMsg(d.date); }
  function vIncome() {
    IN = IN || newIn(); var d = IN, F = fundSum(), un = BOOK.inc.filter(function (e) { return e.who === WHO[2]; }), sum = function (l, k) { return l.reduce(function (a, x) { return a + x[k]; }, 0); };
    var op = function (k, l) { return l.map(function (v) { return '<button type="button" data-in="' + k + '" data-v="' + v + '" class="' + (d[k] === v ? "on" : "") + '" aria-pressed="' + (d[k] === v) + '">' + v + "</button>"; }).join(""); }, tr = function (h, v) { return "<tr><th>" + h + "</th><td>" + v + "</td></tr>"; };
    var kpi = function (h, v, u) { return "<div><span>" + h + "</span><b>" + v + "<small>" + u + "</small></b></div>"; }, whoOf = function (e) { return e.who === WHO[2] ? '<span class="st s1">이름 모름</span>' : esc(e.name) + (e.who === WHO[1] ? ' <span class="st s2">외부 성도</span>' : ""); };
    var gen = sum(BOOK.inc.filter(function (e) { return GEN.indexOf(e.kind) >= 0; }), "amt"), del = function (e) { return lockMsg(e.date) ? '<span class="mut">마감됨</span>' : '<button type="button" class="b red sm" data-undo="' + e.id + '">취소</button>'; };
    main().innerHTML = '<section class="box kpi k3">' + kpi("일반헌금 등록", wn(gen), "원") + kpi("목적헌금 등록", wn(sum(BOOK.inc, "amt") - gen), "원") + kpi("이름 찾을 입금", un.length, "건") + "</section>" +
      '<section class="box"><h2>입금 등록<small>헌금과 그 밖의 입금을 적습니다</small></h2><table class="ft pay">' + tr("입금일", '<input type="date" id="in_date" value="' + esc(d.date) + '">') + tr("일반헌금", '<div class="op">' + op("kind", GEN) + '</div><small class="mut">일반 재정으로 들어갑니다</small>') + tr("목적헌금", '<div class="op">' + op("kind", FUNDS.map(function (f) { return f.name; })) + '</div><small class="mut">정한 곳에만 쓰도록 적립 통장에서 따로 셉니다</small>') +
      tr("낸 분", '<div class="op">' + op("who", WHO) + "</div>" + (d.who === WHO[2] ? '<small class="mut">나중에 누구인지 알면 이름을 넣습니다. 금액은 지금 장부에 들어갑니다</small>' : '<input id="in_name" class="nm" placeholder="' + (d.who === WHO[1] ? "이름과 교회. 예: 홍길동 (예시교회)" : "이름") + '" value="' + esc(d.name) + '">')) +
      tr("금액", '<input class="amt" inputmode="numeric" id="in_amt" value="' + comma(d.amt) + '"> 원') + tr("받은 방법", '<div class="op">' + op("how", HOW) + "</div>") + tr("비고", '<input id="in_memo" class="nm" placeholder="안 적어도 됩니다" value="' + esc(d.memo) + '">') + '</table><div class="act"><button type="button" class="b line sm" id="inFill">연습용 입금 채우기</button><span class="mut" id="inWhy"></span><span class="sp"></span><button type="button" class="b" id="inAdd">입금 등록</button></div>' + (INMSG ? '<div class="turn">' + INMSG + "</div>" : "") + "</section>" +
      (un.length ? '<section class="box"><h2>이름을 찾을 입금 ' + un.length + "건<small>" + won(sum(un, "amt")) + "</small></h2>" + un.map(function (e) { return '<div class="ln"><div class="f w"><b>' + esc(e.kind) + " " + won(e.amt) + "</b>" + esc(e.date) + " · " + e.how + (e.memo ? " · " + esc(e.memo) : "") + '</div><label class="f w">낸 분<input id="un_' + e.id + '" placeholder="이름"></label><button type="button" class="b line sm" data-find="' + e.id + '" data-w="0">우리 성도로 넣기</button><button type="button" class="b line sm" data-find="' + e.id + '" data-w="1">외부 성도로 넣기</button></div>'; }).join("") + "</section>" : "") +
      '<section class="box"><h2>목적헌금 잔액<small>' + EXM + '<span class="nw">단위: 원</span></small></h2><div class="rp-t"><table class="fd"><tr><th>목적헌금</th><th class="num">이월</th><th class="num">들어온 돈</th><th class="num">쓴 돈</th><th class="num">남은 돈</th></tr>' + F.concat([{ name: "합계", carry: sum(F, "carry"), in: sum(F, "in"), out: sum(F, "out"), left: sum(F, "left"), t: 1 }]).map(function (f) { return '<tr class="' + (f.t ? "tot" : "") + '"><td data-c="이월 ' + wn(f.carry) + '">' + f.name + "</td>" + ["carry", "in", "out", "left"].map(function (k) { return '<td class="num">' + (k === "left" ? "<b>" + wn(f[k]) + "</b>" : wn(f[k])) + "</td>"; }).join("") + "</tr>"; }).join("") + '</table></div><div class="pad mut">쓸 때는 결재함에서 지급할 때 「지급 재원」을 그 헌금으로 고릅니다. 남은 돈보다 많이 쓸 수 없습니다.</div></section>' +
      '<section class="box"><h2>등록한 입금 ' + BOOK.inc.length + "건<small>" + won(sum(BOOK.inc, "amt")) + "</small></h2>" + (!BOOK.inc.length ? '<div class="pad mut">아직 등록한 입금이 없습니다.</div>' : WIDE ? '<table class="lst"><tr><th>입금일</th><th>구분</th><th>낸 분</th><th>받은 방법</th><th class="num">금액(원)</th><th></th></tr>' + BOOK.inc.map(function (e) { return "<tr><td>" + esc(e.date) + "</td><td>" + esc(e.kind) + (e.memo ? "<small>" + esc(e.memo) + "</small>" : "") + "</td><td>" + whoOf(e) + "</td><td>" + e.how + '</td><td class="num"><b>' + wn(e.amt) + '</b></td><td class="num">' + del(e) + "</td></tr>"; }).join("") + "</table>"
        : BOOK.inc.map(function (e) { return '<div class="cd st0"><div><b>' + esc(e.kind) + "</b><b>" + won(e.amt) + '</b></div><div><span class="mut">' + esc(e.date.slice(5).replace("-", ".")) + " · " + e.how + "</span><span>" + whoOf(e) + "</span></div><div>" + (e.memo ? '<span class="mut">' + esc(e.memo) + "</span>" : "") + del(e) + "</div></div>"; }).join("")) + "</section>";
    var why = function () { var w = inMissing(); $("#inWhy").textContent = w; $("#inAdd").disabled = !!w; }; why();
    main().oninput = function (e) { var k = { in_date: "date", in_name: "name", in_amt: "amt", in_memo: "memo" }[e.target.id]; if (!k) return; d[k] = k === "amt" ? digits(e.target.value) : e.target.value; if (k === "amt") e.target.value = comma(d.amt); why(); };
    main().onclick = function (e) {
      var b = e.target.closest("button"); if (!b) return; INMSG = "";
      if (b.dataset.in) { d[b.dataset.in] = b.dataset.v; return vIncome(); }
      if (b.id === "inFill") { IN = Object.assign(newIn(), BOOK.no % 2 ? { kind: "차량헌금", who: WHO[1], name: "홍길동 (예시교회)", amt: 100000, how: HOW[1] } : { kind: "주일헌금", who: WHO[2], amt: 50000, how: HOW[1], memo: "통장에 「감사」로만 찍힘" }); return vIncome(); }
      if (b.id === "inAdd") { if (inMissing()) return why(); BOOK.no++; BOOK.inc.unshift(Object.assign({}, d, { id: BOOK.no, name: d.who === WHO[2] ? "" : d.name.trim(), memo: d.memo.trim() })); INMSG = "<b>" + esc(d.kind) + " " + won(d.amt) + "을 등록했습니다.</b> " + (GEN.indexOf(d.kind) < 0 ? "아래 목적헌금 잔액에 더해졌습니다." : "일반 재정 수입에 더해졌습니다."); IN = newIn(); return vIncome(); }
      if (b.dataset.find) { var x = BOOK.inc.filter(function (y) { return y.id === +b.dataset.find; })[0], nm = $("#un_" + x.id).value.trim(); if (!nm) { alert("낸 분 이름을 적어 주세요."); return; } x.who = WHO[+b.dataset.w]; x.name = nm; return vIncome(); }
      if (b.dataset.undo && confirm("이 입금을 취소할까요?")) { BOOK.inc = BOOK.inc.filter(function (y) { return y.id !== +b.dataset.undo; }); return vIncome(); }
    };
  }
  // ── 월 마감: 장부 잔액 = 통장 잔액 + 아직 입금하지 않은 현금 이어야 마감된다. 마감한 달은 잠긴다. ──
  function hint(df) {
    if (!df) return ""; var a = Math.abs(df);
    if (df < 0 && a % 500 === 0 && a <= 5000) return "통장이 " + won(a) + " 적습니다. 이체 수수료 " + a / 500 + "건을 빠뜨렸는지 먼저 봅니다.";
    return df < 0 ? "통장이 " + won(a) + " 적습니다. 장부에 안 적은 출금(자동이체, 수수료)이 있는지, 아직 은행에 넣지 않은 현금이 있는지 봅니다." : "통장이 " + won(a) + " 많습니다. 이자나 이름 모르는 입금이 있으면 「수입」에서 등록합니다.";
  }
  function vMonth() {
    var now = monOf(today()), N = closedN(), k = BOOK.m == null ? Math.min(N, Math.max(0, now)) : BOOK.m, L = ledger()[k], shut = k < N, r = BOOK.rec[k] || (shut ? { bank: L.bal.slice(), cash: [0, 0] } : BOOK.rec[k] = { bank: ["", ""], cash: [0, 0] });
    var df = function (i) { return r.bank[i] === "" ? null : r.bank[i] + r.cash[i] - L.bal[i]; }, AC = ["일반 재정 통장", "적립 통장"], row = function (h, v, c, sg) { return '<tr class="' + (c || "") + '"><td>' + h + "</td>" + v.map(function (x) { return '<td class="num">' + (typeof x === "number" ? (sg && x ? sg + " " : "") + wn(x) : x) + "</td>"; }).join("") + "</tr>"; };
    var inp = function (key, h) { return [0, 1].map(function (i) { return shut ? r[key][i] || 0 : '<input class="amt" inputmode="numeric" data-rec="' + key + '" data-i="' + i + '" aria-label="' + AC[i] + " " + h + '" value="' + (r[key][i] === "" || (key === "cash" && !r[key][i]) ? "" : won(r[key][i]).slice(0, -1)) + '">'; }); };
    var wait = CLAIMS.filter(function (c) { return c.status < 4; }).length, un = BOOK.inc.filter(function (e) { return e.who === WHO[2]; }).length, noev = CLAIMS.filter(function (c) { return c.status === 4 && monOf(c.paid_at) === k && c.lines.some(function (l) { return !l.img_path; }); }).length;
    var chk = function (n, a, b) { return '<li class="' + (n ? "now" : "done") + '"><b>' + (n ? a.replace("#", n) : b) + "</b></li>"; };
    main().innerHTML = '<section class="box"><h2>마감할 달<small>' + (N ? N + "월까지 마감했습니다" : "아직 마감한 달이 없습니다") + '</small></h2><div class="pad mo">' + ledger().map(function (_, i) { return '<button type="button" data-m="' + i + '" class="' + (i === k ? "on" : "") + '"' + (i > now ? " disabled" : "") + ">" + (i + 1) + "월<small>" + (i < N ? "마감" : i > now ? "아직" : "진행") + "</small></button>"; }).join("") + "</div></section>" +
      '<section class="box"><h2>' + (k + 1) + "월 통장 잔액 대조<small>" + EXM + '<span class="nw">단위: 원</span></small></h2><div class="rp-t"><table class="rc"><tr><th>구분</th><th class="num">' + AC[0] + '</th><th class="num">' + AC[1] + "</th></tr>" + row("전월 이월", L.carry) + row("수입", L.in, "", "+") + row("지출", L.out, "", "-") + row("이체 수수료", L.fee, "", "-") + row("장부 잔액", L.bal, "tot") + row("통장 잔액", inp("bank", "잔액")) + row("입금 전 현금", inp("cash", "입금 전 현금")) + '<tr class="sub"><td>차액</td><td class="num" id="df0"></td><td class="num" id="df1"></td></tr></table></div>' + (shut ? "" : '<div class="pad mut">통장 잔액은 그달 마지막 날의 잔액을 적습니다. 헌금을 세었지만 아직 은행에 넣지 않은 돈은 「입금 전 현금」에 적습니다. 적립 통장에는 목적헌금만 들어 있습니다.</div>') + '<div class="turn" id="hint" hidden></div></section>' +
      '<section class="box"><h2>마감 전에 볼 것</h2><ul class="flow">' + chk(wait, "아직 처리하지 않은 청구서가 #건 있습니다. 이달에 이체했으면 먼저 「지급 완료」를 누릅니다.", "처리하지 않은 청구서가 없습니다") + chk(un, "이름을 찾을 입금이 #건 있습니다. 금액은 맞으니 마감한 뒤에 이름을 넣어도 됩니다.", "이름을 모르는 입금이 없습니다") + chk(noev, "증빙서류 없이 지급한 청구서가 #건 있습니다. 지출결의서를 붙입니다.", "지급한 청구서에 증빙서류가 모두 있습니다") + "</ul>" +
      '<div class="act">' + (shut ? '<span>' + (k + 1) + "월은 마감했습니다. 이 달의 수입과 지출은 고칠 수 없습니다.</span>" + '<span class="sp"></span>' + (k === N - 1 ? '<button type="button" class="b red" id="reopen">마감 풀기</button>' : "") : '<button type="button" class="b line sm" id="bkFill">연습용 통장 잔액 채우기</button><span class="mut" id="whyC"></span><span class="sp"></span><button type="button" class="b" id="closeM">' + (k + 1) + "월 마감하기</button>") + "</div></section>" +
      (BOOK.log.length ? '<section class="box"><h2>마감 기록</h2><div class="pad">' + BOOK.log.map(function (g) { return '<div class="lg">' + g + "</div>"; }).join("") + "</div></section>" : "");
    var why = function () {
      var D = [df(0), df(1)], H = []; D.forEach(function (v, i) { var c = $("#df" + i); c.innerHTML = v == null ? '<span class="mut">통장 잔액을 적으면 나옵니다</span>' : v ? '<span class="warn">' + wn(v) + "</span>" : "0 (일치)"; if (v) H.push("<b>" + AC[i] + ":</b> " + hint(v)); });
      $("#hint").hidden = !H.length; $("#hint").innerHTML = H.join("<br>"); if (shut) return;
      var w = k > N ? N + 1 + "월을 먼저 마감합니다." : D[0] == null || D[1] == null ? "두 통장의 잔액을 적어 주세요." : D[0] || D[1] ? "차액이 0원이 되어야 마감할 수 있습니다." : ""; $("#whyC").textContent = w; $("#closeM").disabled = !!w;
    }; why();
    main().oninput = function (e) { var t = e.target; if (!t.dataset.rec) return; var raw = t.value.replace(/[^\d]/g, ""); r[t.dataset.rec][+t.dataset.i] = raw === "" && t.dataset.rec === "bank" ? "" : +raw; t.value = raw === "" ? "" : won(+raw).slice(0, -1); why(); };
    main().onclick = function (e) {
      var b = e.target.closest("button"), t = fmtT(new Date().toISOString()); if (!b) return;
      if (b.dataset.m) { BOOK.m = +b.dataset.m; return vMonth(); }
      if (b.id === "bkFill") { r.bank = L.bal.slice(); r.cash = [0, 0]; return vMonth(); }
      if (b.id === "closeM" && confirm(k + 1 + "월을 마감할까요? 마감하면 이 달의 수입과 지출을 고칠 수 없습니다.")) { BOOK.closed = k + 1; BOOK.m = k; BOOK.log.unshift(t + " 담임목사 · " + (k + 1) + "월 마감 (일반 " + wn(L.bal[0]) + "원, 적립 " + wn(L.bal[1]) + "원)"); return vMonth(); }
      if (b.id === "reopen") { var y = prompt("마감을 푸는 사유를 적어 주세요 (기록에 남습니다)"); if (y && y.trim()) { BOOK.closed = k; BOOK.rec[k] = r; BOOK.log.unshift(t + " 담임목사 · " + (k + 1) + '월 마감 풀기 <span class="warn">사유: ' + esc(y.trim()) + "</span>"); return vMonth(); } }
    };
  }

  // ───────── 재정 현황·결산 (2026-12-29 목사님: 결산을 문서로 내보내기·이체 수수료 결산·성도 공개용은 만들어만 두고 꺼 둠) ─────────
  // 아래 금액은 모두 지어낸 예시다. 여기서 연습으로 지급한 청구서와 수수료는 그 위에 더해진다.
  function reportData() {
    var B = [120, 200, 30, 80, 150, 240, 60, 100, 90, 180, 40, 110], U = [.92, .75, 1, .6, .98, .83, 1.04], i = 0, ex = [], paid = CLAIMS.filter(function (c) { return c.status === 4; });
    ORG.forEach(function (c) { c.depts.forEach(function (d) { d.items.forEach(function (t) { var b = B[i % 12] * 10000; ex.push({ comm: c.name, dept: d.name, item: t, budget: b, actual: Math.round(b * U[i % 7] / 1000) * 1000 }); i++; }); }); });
    var M = [6, 5, 8, 7, 6, 9, 5, 4, 8, 7, 6, 9].map(function (n, k) { return { m: k + 1 + "월", n: n, sum: n * 500 }; }), free = 96, evid = { n: 214, ok: 211, none: 3, noneSum: 45000 }, FEE = ex.filter(function (r) { return r.item === "통장 수수료"; })[0];
    FEE.budget = 50000;
    FEE.actual = 0; var base = { exp: ex.reduce(function (a, x) { return a + x.actual; }, 0) }, fundFee = 0;   // 월 마감에서 달마다 나눌 예시 합계(연습으로 더한 것은 빼고)
    paid.forEach(function (c) {
      if (c.fund) { if (+c.fee) fundFee += +c.fee; else free++; return ev(c); }   // 목적헌금으로 쓴 돈은 일반 재정 지출에 넣지 않는다
      var r = ex.filter(function (x) { return x.item === c.item; })[0]; if (r) r.actual += +c.total || 0;
      if (+c.fee) { var m = M[+String(c.paid_at).slice(5, 7) - 1]; m.n++; m.sum += +c.fee; } else free++;
      ev(c);
    });
    function ev(c) { evid.n++; if (c.lines.every(function (l) { return l.img_path; })) evid.ok++; else { evid.none++; evid.noneSum += c.lines.reduce(function (a, l) { return a + (l.img_path ? 0 : +l.amount || 0); }, 0); } }
    FEE.actual = M.reduce(function (a, m) { return a + m.sum; }, 0);
    var XB = ex.reduce(function (a, x) { return a + x.budget; }, 0), left = XB;   // 예시 예산은 수입과 지출이 같게
    var inc = [["십일조헌금", .47, 1.02], ["주일헌금", .15, .97], ["감사헌금", .19, 1.07], ["선교헌금", .08, .96], ["절기헌금", .09, 1.06], ["기타수입", 0, .87]].map(function (x, k) { var b = k < 5 ? Math.round(XB * x[1] / 100000) * 100000 : left; left -= b; return { name: x[0], budget: b, actual: Math.round(b * x[2] / 1000) * 1000 }; });
    base.inc = inc.reduce(function (a, x) { return a + x.actual; }, 0); BOOK.inc.forEach(function (e) { var r = inc.filter(function (x) { return x.name === e.kind; })[0]; if (r) r.actual += e.amt; });
    return { church: "노진교회", title: FY.label + (/도$/.test(FY.label) ? "" : "도") + " 결산서", period: FY.from.replace(/-/g, ".") + " ~ " + FY.to.replace(/-/g, "."), asof: today().replace(/-/g, "."), sample: true, carry: 5000000, bank: null, base: base, funds: fundSum(), income: inc, expense: ex, fee: { months: M, free: free, fund: fundFee }, evid: evid };
  }
  function fullReport() { var R = reportData(), y = yearBank(); if (y) { R.bank = y.g; R.fundBank = y.f; R.cash = y.cash; } return R; }
  var EXM = '<span class="ex">예시 숫자입니다</span>', OPENV = false, frJob = null;
  function needReport() { return window.FINR ? Promise.resolve() : frJob = frJob || new Promise(function (ok, no) { var s = document.createElement("script"); s.src = "js/fin-report.js?v=20261229b"; s.onload = ok; s.onerror = function () { frJob = null; no(new Error("결산 화면을 불러오지 못했습니다. 인터넷을 확인해 주세요.")); }; document.head.appendChild(s); }); }
  function withReport(tab, f) { main().innerHTML = '<div class="box pad mut">불러오는 중입니다.</div>'; needReport().then(function () { if (TAB === tab) f(window.FINR, fullReport()); }).catch(function (e) { if (TAB === tab) main().innerHTML = '<div class="box pad warn">' + esc(e.message) + "</div>"; }); }
  function vHome() {
    withReport("home", function (F, R) {
      var c = F.calc(R), wait = CLAIMS.filter(function (x) { return x.status < 4; }).length;
      main().innerHTML = '<section class="box kpi"><div><span>결재·지급 대기</span><b>' + wait + "<small>건</small></b></div><div><span>수입총액</span><b>" + F.n(c.inA) + "<small>원</small></b></div><div><span>지출총액</span><b>" + F.n(c.exA) + "<small>원</small></b></div><div><span>예산 집행률</span><b>" + F.pct(c.exA, c.exB) + "</b></div></section>" +
        '<section class="box"><h2>최근 지출 청구<small>연습으로 상신한 청구서</small></h2>' + claimList(CLAIMS.slice(0, 5), { flat: true, none: "아직 상신한 청구서가 없습니다." }) + "</section>" +
        '<section class="box"><h2>위원회별 예산 집행<small>' + EXM + '<span class="nw">단위: 원</span>' + "</small></h2>" + '<div class="rp-t hm"><table><tr><th>위원회</th><th class="num">예산액</th><th class="num">집행액</th><th class="num">예산 잔액</th><th>집행률</th></tr>' +
        c.comm.concat([{ name: "합계", b: c.exB, a: c.exA, t: 1 }]).map(function (g) { var p = g.b ? g.a / g.b * 100 : 0; return '<tr class="' + (g.t ? "tot" : "") + '"><td>' + esc(g.name) + '</td><td class="num">' + F.n(g.b) + '</td><td class="num">' + F.n(g.a) + '</td><td class="num">' + F.neg(g.b - g.a) + '</td><td class="nw"><span class="bar"><i style="width:' + Math.min(100, p) + '%"' + (p > 100 ? ' class="over"' : "") + "></i></span>" + F.pct(g.a, g.b) + "</td></tr>"; }).join("") + "</table></div></section>";
      bindList();
    });
  }
  function vClose() {
    withReport("close", function (F, R) {
      var b = function (k, t) { return '<button class="b line" data-x="' + k + '">' + t + "</button>"; };
      main().innerHTML = '<section class="box"><h2>결산서 내보내기<small>' + EXM + '</small></h2><div class="pad">화면에 보이는 결산서가 그대로 문서가 됩니다. 한글과 워드는 서류철용, 파워포인트는 보고용입니다.<div class="row">' + b("hwpx", "한글 파일") + b("docx", "워드 파일") + b("pptx", "파워포인트") + '</div><div class="mut" id="xmsg"></div></div></section>' +
        '<section class="box"><h2>성도 공개용 재정 보고<small>지금은 닫혀 있습니다</small></h2><div class="pad">목사님만 보시는 미리보기입니다. 헌금 합계와 위원회별 지출까지만 나옵니다. 이름, 예산과목, 계좌, 영수증은 나오지 않습니다.<div class="row">' + b("view", OPENV ? "결산서 전체 보기" : "공개용으로 보기") + (OPENV ? b("ohwpx", "공개용 한글 파일") : "") + '<button class="b" disabled>성도에게 공개하기</button><span class="mut">나중에 여시기로 하면 켜집니다</span></div></div></section>' +
        (R.bank == null ? '<div class="box turn">12월까지 마감하면 결산서의 통장 잔액이 채워집니다. 지금은 「확인 전」으로 나옵니다. <button type="button" class="lk go1" data-x="month">월 마감으로 가기</button></div>' : "") + '<section class="box rp"><p class="mut side">표는 옆으로 밀어서 봅니다</p>' + F.html(OPENV ? F.openBlocks(R) : F.blocks(R)) + "</section>";
      main().onclick = function (e) {
        var t = e.target.closest("[data-x]"); if (!t) return; var k = t.dataset.x;
        if (k === "month") { TAB = "month"; return render(); }
        if (k === "view") { OPENV = !OPENV; return vClose(); }
        t.disabled = true; $("#xmsg").textContent = "문서를 만드는 중입니다.";
        F.save(k.replace(/^o/, ""), R, k[0] === "o").then(function () { $("#xmsg").textContent = "문서를 내려받았습니다. 「내려받기」 폴더에서 여시면 됩니다."; }, function (er) { $("#xmsg").textContent = er.message; }).then(function () { t.disabled = false; });
      };
    });
  }

  function zoom(src) { if (!src) return; var m = document.createElement("div"); m.className = "clm-modal"; m.innerHTML = '<div class="box"><img src="' + src + '" style="max-width:88vw;max-height:80vh;display:block"><div style="margin-top:8px;text-align:right"><button class="b" style="background:#1A3A2F;color:#fff;border:0;border-radius:8px;padding:8px 16px">닫기</button></div></div>'; m.onclick = function () { m.remove(); }; document.body.appendChild(m); }

  var MODE = "위원장", PC = null, realRpc = null, PLIST = null;   // PC = 연습 횟수
  function startPractice() {

  // ===== 연습판: 서버에 보내지 않음 =====
  tok = function () { return "x"; }; myUid = function () { return "me"; };
  var PR = { claims: [], id: 0 };
  var GQ = new URLSearchParams(location.search).get("guide") || "";   // 안내 그림을 캡처할 때만: claim = 청구하는 분, fin = 재정부
  function prNow() { return new Date().toISOString(); }
  function find(id) { return PR.claims.filter(function (c) { return c.id === id; })[0]; }
  rest = function (p) { return Promise.resolve(/^fin_claims/.test(p) ? JSON.parse(JSON.stringify(PR.claims)) : []); };
  rpc = function (fn, a) {
    if (fn === "my_perms") return Promise.resolve({ canClaims: true, finStaff: GQ !== "claim" && MODE !== "위원장", isOwner: !GQ && MODE !== "위원장" });
    if (fn === "fin_my_name") return Promise.resolve(GQ ? (GQ === "fin" ? "재정부" : "홍길동") : "연습");
    if (fn === "fin_dup_check") {   // 서버 규칙과 같게: 반려된 것은 빼고, 같은 사진이면 막고 같은 날짜·금액이면 알린다
      return Promise.resolve(a.p_lines.map(function (e, i) {
        var hit = null; PR.claims.forEach(function (c) { if (c.status !== 9) c.fin_claim_lines.forEach(function (l) { if (e.hash && l.img_hash === e.hash) hit = { i: i, hard: true, msg: "이미 청구한 영수증 사진입니다 (" + c.claim_no + " " + c.claimant_name + ")." }; else if (!hit && e.amt > 0 && l.amount === e.amt && l.rdate === e.date) hit = { i: i, msg: "날짜와 금액이 같은 영수증을 이미 청구했습니다 (" + c.claim_no + " " + c.claimant_name + ")." }; }); });
        return hit;
      }).filter(Boolean));
    }
    if (fn === "fin_claim_submit") {
      if (PR.claims.some(function (c) { return c.status !== 9 && c.fin_claim_lines.some(function (l) { return l.img_hash && a.p.lines.some(function (x) { return x.img_hash === l.img_hash; }); }); })) return Promise.reject(new Error("이미 청구한 영수증 사진이 들어 있습니다."));
      var p = a.p, id = ++PR.id, tot = p.lines.reduce(function (s, l) { return s + l.amt; }, 0), no = (GQ ? "C-2026-" : "연습-") + String(id).padStart(4, "0");
      PR.claims.unshift({ id: id, own: !!p.own, claim_no: no, claimant: "me", claimant_name: GQ ? "홍길동" : p.own ? "담임목사" : "연습", budget_code: null, dept: p.committee + (p.dept ? " -⁠> " + p.dept : ""), item: p.item, title: p.title, bank_account: p.bank_account, memo: p.memo, total: tot, status: 1, created_at: prNow(),
        fin_claim_lines: p.lines.map(function (l, i) { return { id: i + 1, rdate: l.date, store: l.store, amount: l.amt, img_path: l.img_path, img_hash: l.img_hash, note: l.note, cat: l.cat, pay: l.pay, memo: l.memo }; }),
        fin_claim_log: [{ id: 1, at: prNow(), who_name: GQ ? "홍길동" : p.own ? "담임목사" : "연습", act: "제출" }] });
      var res = { ok: true, id: id, claim_no: no, total: tot };
      if (PC && PC.local) PC.done++;
      else if (PC && realRpc) return realRpc("fin_practice_done").then(function (r) { if (r && typeof r.done === "number") PC = r; }, function () {}).then(function () { return res; });
      return Promise.resolve(res);
    }
    if (fn === "fin_claim_act") {
      var c = find(a.p_id), N = { confirm: [2, "재정부 확인"], approve: [3, "최종 결재"], pay: [4, "지급 완료"], reject: [9, "반려"] }[a.p_act];
      if (a.p_act === "confirm" && c.own) N = [3, "재정부 확인"];   // 담임목사 본인 청구 = 재정부장 전결
      if (a.p_act === "pay") {
        var lk = lockMsg(a.p_paid); if (lk) return Promise.reject(new Error(lk));
        if (a.p_fund && fundLeft(a.p_fund) < c.total + (+a.p_fee || 0)) return Promise.reject(new Error(a.p_fund + "에 남은 돈이 " + won(fundLeft(a.p_fund)) + "이라 모자랍니다."));
        c.paid_at = a.p_paid; c.fee = +a.p_fee || 0; c.fund = a.p_fund || "";
      }
      c.status = N[0];
      c.fin_claim_log.push({ id: c.fin_claim_log.length + 1, at: prNow(), who_name: a.who || (GQ ? "재정부" : { confirm: c.own ? "재정부장" : "재정부", approve: "담임목사", pay: "재정부", reject: "재정부" }[a.p_act]), act: N[1], sig: a.p_sig, memo: a.p_memo });
      return Promise.resolve({ ok: true });
    }
    return Promise.resolve([]);
  };
  call = function () { return Promise.reject(new Error("연습판에서는 자동 읽기를 하지 않습니다")); };
  uploadImg = function (l) { return Promise.resolve(l.img); };
  fillThumbs = function () { root.querySelectorAll("img[data-path]").forEach(function (i) { i.src = i.dataset.path; i.onclick = function () { zoom(i.src); }; }); };
  var doc0 = claimDocHTML;
  claimDocHTML = function (c) { var u = {}; c.lines.forEach(function (l) { if (l.img_path) u[l.img_path] = l.img_path; }); return doc0(c, u).replace('<h1>지출 청구서', '<h1>[연습] 지출 청구서'); };
  function sampleReceipt(dt) {   // 날짜를 하루씩 달리해야 겹치는 영수증으로 걸리지 않는다
    var c = document.createElement("canvas"), g = c.getContext("2d"); c.width = 360; c.height = 460;
    g.fillStyle = "#fff"; g.fillRect(0, 0, 360, 460); g.fillStyle = "#222"; g.textAlign = "center"; g.font = "bold 26px sans-serif"; g.fillText("연습용 영수증", 180, 50);
    g.font = "20px sans-serif"; g.fillText("(진짜 영수증이 아닙니다)", 180, 84); g.textAlign = "left";
    [GQ ? "한마음 마트" : "연습 마트", dt || today(), "귤 1상자        20,000", "과자            15,000", "합계            35,000"].forEach(function (t, i) { g.fillText(t, 36, 150 + i * 52); });
    return c.toDataURL("image/jpeg", .85);
  }
  function countBar() {   // 「5번 중 2번」 + 다섯 번을 채우면 활성화 단추
    if (!PC) return "";
    var n = Math.min(PC.done, PC.goal), dots = ""; for (var i = 0; i < PC.goal; i++) dots += '<i class="' + (i < n ? "on" : "") + '">' + (i + 1) + "</i>";
    return '<div class="prc"><div class="dots">' + dots + "</div><div>" + (!n ? "<b>" + PC.goal + "번 연습해 보세요.</b> 한 번 마칠 때마다 하나씩 채워집니다." : n < PC.goal ? "<b>" + PC.goal + "번 중 " + n + "번 연습하셨습니다.</b> " + (PC.goal - n) + "번 더 하시면 됩니다."
      : "<b>연습 " + PC.goal + "번을 모두 마치셨습니다.</b> 예산이 통과되고 담임목사님이 열어 주시면 단추를 누를 수 있습니다.</div><button class=\"b gold\" id=\"prOpen\" disabled>실제 청구 활성화하기</button><div>") + "</div></div>";
  }
  function listBox() {
    if (!PLIST || !PLIST.length) return "";
    return '<details class="prl"><summary>연습 현황 보기 (목사님만 보입니다)</summary><table><tr><th>이름</th><th>연습</th><th>마지막</th></tr>' + PLIST.map(function (x) { return "<tr><td>" + esc(x.name) + "</td><td>" + x.done + "번</td><td>" + (x.last_at ? esc(fmtT(x.last_at)) : "아직") + "</td></tr>"; }).join("") + "</table></details>";
  }
  var easy = function () { return !PC || PC.done < 2; };   // 처음 두 번만 연습용 단추, 세 번째부터는 직접
  var vDone0 = vDone;
  vDone = function () {
    vDone0(); if (GQ) return;
    $(".flow").insertAdjacentHTML("beforebegin", '<div class="turn">연습을 잘 마치셨습니다. <b>연습이라서 실제로는 아무 데도 가지 않았습니다.</b> 진짜로 상신하면 아래 순서로 넘어갑니다.</div>');
    var again = root.querySelector('[data-go="claim"],[data-go="own"]'); if (again) again.textContent = "다시 연습하기";
  };
  var vClaim0 = vClaim;
  vClaim = function () {
    vClaim0();
    if (DONE || !DRAFT || GQ) return;
    if (!easy()) [["#s2", "적요와 지급계좌를 직접 적어 봅니다."], ["#s3", "영수증을 직접 찍거나 골라 올리고, 금액을 적어 봅니다."]].forEach(function (x) { if ($(x[0])) $(x[0] + " h2").insertAdjacentHTML("afterend", '<div class="turn">세 번째 연습부터는 ' + x[1] + "</div>"); });
    if (easy() && $("#s2") && !DRAFT.title) {
      $("#s2").insertAdjacentHTML("beforeend", '<div class="act"><button type="button" class="b line sm" id="prFill">연습용 글 채우기</button></div>');
      $("#prFill").onclick = function () { DRAFT.title = "12월 모임 간식"; DRAFT.account = "연습은행 000-0000-0000 홍길동"; vClaim(); };
    }
    if (easy() && $("#s3")) {
      $("#drop").insertAdjacentHTML("afterend", '<div class="row"><button type="button" class="b line sm" id="prRcp">연습용 영수증 넣기</button><span class="mut">사진이 없으면 눌러 보세요</span></div>');
      $("#prRcp").onclick = function () { var q = PR.claims.length + DRAFT.lines.length, dt = new Date(); dt.setDate(dt.getDate() - q); dt = dt.getFullYear() + "-" + pad(dt.getMonth() + 1) + "-" + pad(dt.getDate()); DRAFT.lines.push({ date: dt, store: "연습 마트", amt: 35000, img: sampleReceipt(dt), hash: "s" + Date.now() + q, cat: "기타", pay: "현금", raw: "귤 1상자, 과자 (홈페이지에서는 사진을 읽어 이렇게 채웁니다)" }); vClaim(); };
      var old = PR.claims.filter(function (c) { return c.status !== 9 && c.fin_claim_lines[0].img_hash; })[0];
      if (old) {   // 두 번 막기가 어떻게 되는지 눌러 볼 수 있게
        $("#prRcp").insertAdjacentHTML("afterend", '<button type="button" class="b line sm" id="prDup">이미 낸 영수증 넣어 보기</button>');
        $("#prDup").onclick = function () { var l = old.fin_claim_lines[0]; DRAFT.lines.push({ date: l.rdate, store: l.store, amt: l.amount, img: l.img_path, hash: l.img_hash, cat: "기타", pay: l.pay, raw: "" }); vClaim(); };
      }
    }
  };
  if (GQ) {
    var smp = function () { return { date: today(), store: "한마음 마트", amt: 35000, img: sampleReceipt(), hash: "s1", cat: "기타", pay: "현금", raw: "귤 1상자, 과자" }; };
    window.__sample = function () { DRAFT.lines.push(smp()); vClaim(); };
    window.__ownerApprove = function () { return rpc("fin_claim_act", { p_id: 1, p_act: "approve", who: "담임목사" }).then(function () { return reload("approve"); }); };
    if (GQ === "fin") { var L1 = smp(); rpc("fin_claim_submit", { p: { committee: "섬김위원회", dept: "봉사부", item: "식당운영비", title: "성탄절 점심 식사 재료", bank_account: "농협 000-0000-0000 홍길동", memo: "", lines: [{ date: L1.date, store: L1.store, amt: L1.amt, img_path: L1.img, note: L1.raw, pay: L1.pay, cat: L1.cat }] } }); }
  }
  var render0 = render;
  render = function () {
    render0();
    if (GQ) { var hd = document.querySelector("header"); if (hd) hd.remove(); $(".test").remove(); return; }
    $(".test").innerHTML = "<b>연습하는 곳입니다.</b> 아무리 눌러도 실제로 청구되지 않습니다. 새로고침하면 처음부터 다시 합니다." + (HELP && TAB !== "help" ? '<button type="button" class="lk" id="toHelp">사용법 보기</button>' : "") + (window.__practiceNote || "");
    if ($("#toHelp")) $("#toHelp").onclick = function () { TAB = "help"; render(); top0(); };
    if (/^(claim|own|mine|home)$/.test(TAB)) $(".test").insertAdjacentHTML("afterend", countBar() + (TAB === "home" ? listBox() : ""));
  };
  TAB = MODE === "전체" && !GQ ? "home" : "claim";

  }
  // 권한 확인(진짜 서버) -⁠> 연습 시작. 시작한 뒤 서버에 가는 것은 연습 횟수(fin_practice_done)뿐이다.
  function gate() {
    if (!tok()) { root.innerHTML = '<div class="clm-card">로그인한 뒤에 쓸 수 있습니다.</div>'; return; }
    rpc("my_perms").then(function (p) {
      if (!p || !p.practice) { root.innerHTML = '<div class="clm-card">권한을 받은 분만 쓰는 화면입니다.</div>'; return; }
      var full = p.practice === "전체", chair = /[?&]view=chair/.test(location.search);
      MODE = full && !chair ? "전체" : "위원장";
      if (full) window.__practiceNote = chair ? ' <a href="claims-practice.html">전체 순서로 보기</a>' : ' <a href="claims-practice.html?view=chair">위원장에게 보이는 모습으로 보기</a>';
      var tok1 = tok;   // 연습이 시작되면 tok·call 이 가짜로 바뀌므로, 횟수를 보내는 길만 따로 잡아 둔다
      realRpc = function (fn) { return fetch(SB() + "/rest/v1/rpc/" + fn, { method: "POST", headers: { apikey: AK(), Authorization: "Bearer " + tok1(), "Content-Type": "application/json" }, body: "{}" }).then(function (r) { if (!r.ok) throw new Error("횟수 " + r.status); return r.json(); }); };
      (chair ? Promise.resolve({ done: 0, goal: 5, open: false, local: true }) : full ? rpc("fin_practice_list").then(function (l) { PLIST = Array.isArray(l) ? l : null; return null; }) : rpc("fin_practice_me"))
        .catch(function () { return null; }).then(function (r) { PC = r && typeof r.done === "number" ? r : null; startPractice(); boot(); });
    }).catch(function (e) { root.innerHTML = '<div class="clm-card warn">불러오지 못했습니다: ' + esc(e.message) + "</div>"; });
  }
  if (tok()) gate();
  else { var t0 = setTimeout(gate, 2500); window.addEventListener("sb-ready", function () { clearTimeout(t0); setTimeout(gate, 50); }, { once: true }); }
})();
