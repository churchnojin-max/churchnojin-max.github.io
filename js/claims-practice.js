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
  var STATUS = { 1: "상신 · 재정부 검토 대기", 2: "검토 완료 · 담임목사 결재 대기", 3: "결재 완료 · 지급 대기", 4: "지급 완료", 9: "반려" };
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
  function render() {
    var wait = CLAIMS.filter(myTurn).length;
    var list = [["claim", "🧾 지출 청구"], ["mine", "📋 청구 내역"]];
    if (P.isOwner) list.splice(1, 0, ["own", "👤 담임목사 청구"]);
    if (P.finStaff) list.push(["approve", "✍️ 결재함" + (wait ? '<span class="badge">' + wait + "</span>" : "")], ["offer", "💰 헌금 계수"]);
    list.push(["budget", "📊 예산 현황"]);
    if (!list.some(function (t) { return t[0] === TAB; })) TAB = "claim";
    root.innerHTML = '<div class="test">🔒 지금은 <b>목사님만</b> 보이는 시험 기간입니다. 여기서 내는 청구·지급·계수는 <b>실제 장부에 들어갑니다</b>(시험으로 넣은 것은 재정관리에서 지울 수 있습니다).</div>' +
      '<div class="clm-tabs">' + list.map(function (t) { return '<button data-t="' + t[0] + '" class="' + (t[0] === TAB ? "on" : "") + '">' + t[1] + "</button>"; }).join("") +
      '<a href="finance.html" class="mut" style="margin-left:auto;align-self:center;font-size:.9rem">📒 장부·결산은 재정관리에서 →</a></div><div id="clmMain"></div>';
    root.querySelector(".clm-tabs").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; TAB = b.dataset.t; render(); };
    OWNTAB = TAB === "own";
    ({ claim: vClaim, own: vClaim, mine: vMine, approve: vApprove, offer: vOffer, budget: vBudget })[TAB]();
  }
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
  var STEPS = ["예산과목", "사용처·계좌", "증빙서류", "확인·상신"];
  // 담임목사 본인 청구(2026-12-29 목사님: "내가 내 거 지출 청구를 못하니까"): 본인은 검토·결재하지 않고 재정부장이 전결한다.
  var OWN_ITEMS = [["재정부", "목회 지원", "목회활동비"], ["재정부", "목회 지원", "목회도서비"], ["재정부", "목회 지원", "목회수양비"], ["재정부", "목회 지원", "후생비"], ["재정부", "목회 지원", "자녀교육비"], ["재정부", "사역지원", "선물"], ["재정부", "사역지원", "접대비"]];
  var OWNTAB = false;
  function isOwn(c) { return !!c.own || OWNERS.indexOf(c.claimant) >= 0; }
  function stText(c) { return isOwn(c) ? { 1: "상신 · 재정부장 전결 대기", 3: "전결 완료 · 지급 대기", 4: "지급 완료", 9: "반려" }[c.status] || STATUS[c.status] : STATUS[c.status]; }
  function actName(a, own) { return a === "제출" ? "상신" : a === "재정부 확인" ? (own ? "재정부장 전결" : "재정부 검토") : a === "최종 결재" ? "담임목사 결재" : a; }
  function apprLine(c) {   // 결재란: 상신 | 재정부 검토 | 담임목사 결재 | 지급
    var own = isOwn(c), log = function (re) { return (c.log || []).filter(function (g) { return re.test(g.act); }).pop(); };
    var cell = function (g) { return g ? (g.sig ? '<img class="sig" src="' + g.sig + '" alt="서명">' : "<b>" + esc(g.who_name) + "</b>") + "<small>" + esc(fmtT(g.at).slice(5, 16)) + "</small>" : ""; };
    var heads = ["상신", own ? "재정부장" : "재정부 검토", "담임목사", "지급"], rv = log(/^재정부 확인/);
    var cells = [cell(log(/^제출/)), (own ? '<em>전결</em>' : "") + cell(rv), own ? "" : cell(log(/^최종 결재/)), cell(log(/^지급 완료/))];
    return '<table class="appr"><tr>' + heads.map(function (h) { return "<th>" + h + "</th>"; }).join("") + "</tr><tr>" + cells.map(function (x, i) { return "<td" + (own && i === 2 ? ' class="slash"' : "") + ">" + x + "</td>"; }).join("") + "</tr></table>" +
      (own ? '<div class="mut">담임목사 본인 청구라서 재정부장이 전결합니다.</div>' : "");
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
    if (n === 2) return !d.title.trim() ? "사용처를 적어 주세요." : !d.account.trim() ? "지급계좌를 적어 주세요." : "";
    if (n === 3) return !d.lines.length ? "증빙서류(영수증)를 올려 주세요." : d.lines.some(function (l) { return !(+l.amt > 0); }) ? "금액이 비어 있는 줄이 있습니다." : "";
    return missing(1) || missing(2) || missing(3);
  }
  function pick(kind, list, cur) {
    return '<div class="pick">' + list.map(function (x) { return '<button type="button" data-pick="' + kind + '" data-v="' + esc(x.name) + '" class="' + (x.name === cur ? "on" : "") + '">' + (x.name === cur ? "✓ " : "") + esc(x.name) + (x.sub ? "<small>" + esc(x.sub) + "</small>" : "") + "</button>"; }).join("") + "</div>";
  }
  function vClaim() {
    if (DONE) return vDone();
    if (!DRAFT || !!DRAFT.own !== OWNTAB) DRAFT = newDraft();
    var d = DRAFT, n = d.step, h = "";
    var C = orgOf(ORG, d.comm), D = C && orgOf(C.depts, d.dept);
    if (n === 1 && d.own) {
      h = "<h2>1단계. 예산과목 선택</h2>" + '<div class="ask">담임목사 청구 과목을 눌러 주세요</div>' + pick("own", OWN_ITEMS.map(function (o) { return { name: o[2] }; }), d.item) +
        (d.item ? '<div class="chosen">예산과목: <b>' + esc(whereText(d)) + "</b></div>" : "");
    } else if (n === 1) {
      h = '<h2>1단계. 예산과목 선택</h2><div class="mut">어디에 쓴 돈인지 고릅니다.</div>' +
        '<div class="ask">① 위원회를 눌러 주세요</div>' + pick("comm", ORG.map(function (c) { return { name: c.name, sub: "" }; }), d.comm) +
        (C ? '<div class="ask">② ' + esc(C.name) + "의 부서를 눌러 주세요</div>" + pick("dept", C.depts, d.dept) : "") +
        (D && D.items.length > 1 ? '<div class="ask">③ ' + esc(D.name) + "의 예산과목을 눌러 주세요</div>" + pick("item", D.items.map(function (i) { return { name: i }; }), d.item) : "") +
        (d.item ? '<div class="chosen">예산과목: <b>' + esc(whereText(d)) + "</b></div>" : "");
    } else if (n === 2) {
      h = "<h2>2단계. 사용처와 지급계좌</h2>" + '<div class="chosen">' + esc(whereText(d)) + "</div>" +
        '<label class="big">사용처 <span class="mut">(적요: 무엇에 썼는지)</span><input id="c_title" placeholder="예: 12월 주일학교 간식" value="' + esc(d.title) + '"></label>' +
        '<label class="big">지급계좌 <span class="mut">(돈을 받을 계좌)</span><input id="c_acct" placeholder="예: 농협 000-0000-0000 홍길동" value="' + esc(d.account) + '"></label>' +
        '<div class="mut">은행 이름, 계좌번호, 예금주를 차례로 적습니다. 한 번 청구하면 다음부터는 저절로 채워집니다.</div>';
    } else if (n === 3) {
      h = "<h2>3단계. 증빙서류 첨부</h2>" + '<div class="mut">영수증 사진이 증빙서류입니다.</div>' +
        '<div class="drop" id="drop">📷 여기를 눌러 영수증 사진을 고르세요<br><span class="mut">휴대폰에서는 바로 찍을 수 있습니다. 여러 장을 한꺼번에 골라도 됩니다.</span></div>' +
        '<input type="file" id="file" accept="image/*" multiple hidden>' +
        '<label class="mut" style="display:block;margin-top:8px"><input type="checkbox" id="oneRcp"> 긴 영수증 <b>한 장</b>을 여러 번 나눠 찍었습니다</label>' +
        '<div id="ocrmsg" class="mut" style="margin-top:8px"></div><div id="lines">' + d.lines.map(lineRow).join("") + "</div>" +
        '<div class="row"><button class="b line sm" id="addline">＋ 증빙 없는 지출 적기</button><span class="mut">영수증이 없으면 지출결의서를 따로 냅니다</span></div>' +
        '<datalist id="payList">' + PAYS.map(function (p) { return '<option value="' + p + '">'; }).join("") + "</datalist>" +
        '<div class="row">합계 <span class="tot" id="tot">' + won(sumL(d.lines)) + "</span></div>";
    } else {
      h = "<h2>4단계. 지출 청구서 확인·상신</h2>" +
        '<table class="sum"><tr><th>예산과목</th><td>' + esc(whereText(d)) + "</td></tr><tr><th>사용처</th><td>" + esc(d.title) + "</td></tr><tr><th>지급계좌</th><td>" + esc(d.account) + "</td></tr><tr><th>증빙서류</th><td>" +
        d.lines.map(function (l) { return esc((l.date || "") + " " + (l.store || "")) + " · " + won(l.amt) + (l.img ? "" : ' <span class="warn">사진 없음</span>'); }).join("<br>") + '</td></tr><tr><th>청구금액</th><td><span class="tot">' + won(sumL(d.lines)) + "</span></td></tr></table>" +
        '<label class="big">비고 <span class="mut">(안 적어도 됩니다)</span><textarea id="c_memo" rows="2">' + esc(d.memo || "") + "</textarea></label>" +
        '<div class="mut">상신은 결재를 올린다는 뜻입니다. 누르시면 <b>' + (d.own ? "재정부장 전결" : "재정부 검토 -⁠> 담임목사 결재") + "</b> 순서로 갑니다.</div>";
    }
    main().innerHTML = (d.own ? '<div class="turn"><b>담임목사 본인 청구</b> · 본인은 결재하지 않고 재정부장이 전결합니다.</div>' : "") + '<div class="wiz">' + STEPS.map(function (s, i) { return '<span class="' + (i + 1 === n ? "now" : i + 1 < n ? "done" : "") + '"><i>' + (i + 1 < n ? "✓" : i + 1) + "</i>" + s + "</span>"; }).join("") + "</div>" +
      '<div class="clm-card">' + h + '<div class="nav">' + (n > 1 ? '<button class="b line" id="prev">이전</button>' : "<span></span>") + '<span class="mut" id="whyNot"></span>' +
      (n < 4 ? '<button class="b" id="next">다음</button>' : '<button class="b gold" id="submit">청구서 상신</button>') + "</div></div>";
    main().onclick = function (e) {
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
    if (n === 2) { $("#c_title").oninput = function (e) { d.title = e.target.value; toggleSubmit(); }; $("#c_acct").oninput = function (e) { d.account = e.target.value; toggleSubmit(); }; }
    if (n === 4) $("#c_memo").oninput = function (e) { d.memo = e.target.value; };
    if (n === 3) {
      $("#drop").onclick = function () { $("#file").click(); };
      $("#file").onchange = function (e) { var one = $("#oneRcp").checked; readReceipts(Array.prototype.slice.call(e.target.files), one); e.target.value = ""; $("#oneRcp").checked = false; };
      $("#addline").onclick = function () { d.lines.push({ date: today(), store: "", amt: 0, img: null, cat: "기타", pay: "" }); vClaim(); };
      var L = $("#lines");
      L.oninput = function (e) { var t = e.target; if (!t.dataset.k) return; var l = d.lines[+t.dataset.i]; l[t.dataset.k] = t.dataset.k === "amt" ? +String(t.value).replace(/[^\d]/g, "") : t.value; if (t.dataset.k === "amt") l.unsure = false; $("#tot").textContent = won(sumL(d.lines)); toggleSubmit(); };
      L.onclick = function (e) { var t = e.target; if (t.dataset.del !== undefined) { d.lines.splice(+t.dataset.del, 1); vClaim(); } else if (t.dataset.zoom !== undefined) zoom(d.lines[+t.dataset.zoom].img); };
    }
    toggleSubmit();
  }
  function lineRow(l, i) {
    return '<div class="ln">' + (l.img ? '<img class="thumb" src="' + l.img + '" data-zoom="' + i + '">' : '<span class="thumb" style="display:inline-flex;align-items:center;justify-content:center" title="사진 없음">—</span>') +
      '<label class="f">날짜<input type="date" data-k="date" data-i="' + i + '" value="' + esc(l.date) + '"></label>' +
      '<label class="f" style="flex:1;min-width:160px">상호·내용<input data-k="store" data-i="' + i + '" value="' + esc(l.store) + '"></label>' +
      '<label class="f">금액<input class="amt" data-k="amt" data-i="' + i + '" value="' + (l.amt || "") + '" inputmode="numeric"></label>' +
      '<label class="f">결제<input data-k="pay" data-i="' + i + '" list="payList" size="9" value="' + esc(l.pay || "") + '"></label>' +
      '<button class="b red sm" data-del="' + i + '" style="align-self:center">빼기</button>' +
      '<div style="flex-basis:100%">' + (l.unsure ? '<span class="warn">금액을 확인해 주세요 </span>' : "") + (l.dup ? '<span class="warn">⚠ ' + esc(l.dup) + " </span>" : "") + (l.raw ? '<span class="mut">읽은 내용: ' + esc(l.raw) + "</span>" : "") + "</div></div>";
  }
  function top0() { try { ((DONE && $(".prc")) || $(".clm-tabs") || root).scrollIntoView({ block: "start" }); } catch (e) {} }
  function sumL(lines) { return lines.reduce(function (a, l) { return a + (+l.amt || +l.amount || 0); }, 0); }
  function toggleSubmit() { var why = missing(DRAFT.step), b = $("#next") || $("#submit"); if (b) b.disabled = !!why; if ($("#whyNot")) $("#whyNot").textContent = why; }
  function vDone() {
    var F = [["상신", "청구서를 올리셨습니다"], ["재정부 검토", "재정부가 증빙서류와 금액을 대조하고 서명합니다"], ["담임목사 결재", "담임목사님이 최종 결재합니다"], ["지급", "재정부가 지급계좌로 보냅니다"], ["장부 기장", "지급이 끝나면 지출 장부에 저절로 적힙니다"]];
    if (DONE.own) F.splice(1, 2, ["재정부장 전결", "재정부장이 증빙서류를 대조하고 전결합니다. 담임목사 결재는 없습니다"]);
    main().innerHTML = '<div class="clm-card"><h2>✅ 청구서를 상신했습니다</h2><div class="chosen">' + esc(DONE.no) + " · " + esc(DONE.title) + " · 청구금액 <b>" + won(DONE.total) + '</b></div><ol class="flow">' +
      F.map(function (f, i) { return '<li class="' + (i === 0 ? "done" : i === 1 ? "now" : "") + '"><b>' + f[0] + (i === 1 ? " (지금 여기)" : "") + "</b><span>" + f[1] + "</span></li>"; }).join("") + "</ol>" +
      '<div class="mut">잘못된 곳이 있으면 재정부가 까닭을 적어 되돌려 보냅니다(반려). 「청구 내역」에서 언제든 어디까지 갔는지 볼 수 있습니다.</div>' +
      '<div class="nav"><button class="b line" data-go="' + (DONE.own ? "own" : "claim") + '">새로 청구하기</button><button class="b line" data-go="mine">청구 내역 보기</button>' + (P.finStaff ? '<button class="b" data-go="approve">결재함으로 가기</button>' : "") + "</div></div>";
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
      return p.then(function () { msg.innerHTML = "📐 " + (k + 1) + "/" + files.length + "번째 사진 크기 맞추는 중…"; return optimizeForAI(f).then(function (o) { opt.push(o); }, function () { opt.push(null); }); });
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
      msg.innerHTML = "🤖 클로드가 영수증 " + good.length + "장을 읽는 중…" + (nT > good.length ? " (긴 영수증은 나눠서 읽어 조금 더 걸립니다)" : "") + " (보통 10~20초)";
      var aiErr = "";
      return (good.length ? aiRead(good.map(function (g) { return g.parts; }), good.map(function (g) { return g.kind; })).catch(function (e) { aiErr = e.message; return null; }) : Promise.resolve(null)).then(function (ai) {
        var gi = 0, added = [];
        return groups.reduce(function (p, G) {
          return p.then(function () {
            var o = opt[G.idx[0]];
            if (!o) { DRAFT.lines.push({ date: today(), store: "", amt: 0, img: null, unsure: true, dup: "사진을 열 수 없습니다(아이폰 HEIC 라면 휴대폰에서 바로 올려 주세요)" }); return; }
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
          $("#ocrmsg").innerHTML = "✅ " + files.length + "장 읽기 끝 (" + (ai ? "클로드로 읽음" + (nGem ? " — " + nGem + "장은 제미나이로 읽음" : "") : "자동 읽기 실패" + (aiErr ? ": " + esc(aiErr) : "") + " — 칸에 직접 넣어 주세요") + "). <b>금액이 맞는지 꼭 한 번 보시고</b> 틀리면 칸을 눌러 고쳐 주세요.<br><span class=\"mut\">사진 크기: " + esc(sizeNote) + "</span>";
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
          lines: d.lines.map(function (l) { return { date: l.date, store: l.store, amt: +l.amt || 0, img_path: l.img ? paths[l.fileHash || l.hash] : null, img_hash: l.img ? l.hash : null, note: l.raw || "", cat: l.cat || "기타", pay: l.pay || "", memo: l.memo || "" }; }) } });
      })
      .then(function (r) { DONE = { own: !!d.own, no: r.claim_no || "", title: d.title.trim(), total: r.total }; DRAFT = null; return reload(d.own ? "own" : "claim").then(top0); })
      .catch(function (e) { alert("청구서를 내지 못했습니다: " + e.message); btn.disabled = false; btn.textContent = "청구서 상신"; });
  }

  // ───────── 2. 내 청구 / 청구서 카드 ─────────
  function claimCard(c, actions) {
    var steps = ["제출", "재정부 확인", "최종 결재", "지급 완료"], reached = c.status === 9 ? 0 : c.status;
    var b = budOf(c.budget_code);
    return '<div class="clm-card" id="c' + c.id + '">' +
      '<div class="row" style="justify-content:space-between;align-items:flex-start"><div><b>' + esc(c.claim_no) + "</b> · " + esc(c.claimant_name) + " · " + esc(c.dept === c.item ? c.item : c.dept + " -⁠> " + c.item) +
      '<br><span style="font-size:1.1rem">' + esc(c.title) + "</span></div>" +
      '<div style="text-align:right"><span class="tot">' + won(c.total) + '</span><br><span class="st s' + c.status + '">' + stText(c) + "</span></div></div>" +
      apprLine(c) +
      '<table style="margin-top:8px"><tr><th>사진</th><th>날짜</th><th>상호·내용</th><th class="num">금액</th></tr>' +
      c.lines.map(function (l) { return "<tr><td>" + (l.img_path ? '<img class="thumb" data-path="' + esc(l.img_path) + '" alt="영수증">' : "-") + "</td><td>" + esc(l.rdate || "") + "</td><td>" + esc(l.store) + (l.note ? '<div class="mut" style="font-size:.8rem">' + esc(l.note) + "</div>" : "") + '</td><td class="num">' + won(l.amount) + "</td></tr>"; }).join("") + "</table>" +
      '<div class="mut" style="margin-top:6px">지급계좌: ' + esc(c.bank_account) + (b ? " · 이 항목 남은 예산: " + won(b.amt - (SPENT[b.item] || 0) - pendingFor(b.code)) : "") + "</div>" +
      '<div class="mut">' + c.log.map(function (g) { return fmtT(g.at) + " " + esc(g.who_name) + " — " + esc(actName(g.act, isOwn(c))) + (g.sig ? ' <img class="sig" src="' + g.sig + '" alt="서명">' : "") + (g.memo ? " (“" + esc(g.memo) + "”)" : ""); }).join("<br>") + "</div>" +
      '<div class="row"><button class="b line sm" data-print="' + c.id + '">📄 지출 청구서 보기·인쇄</button></div>' +
      (actions || "") + "</div>";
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
      '<div class="bar"><button onclick="print()" style="font-size:14px;padding:8px 18px">🖨 인쇄 · PDF로 저장</button></div>' +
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
  function vMine() {
    var mine = CLAIMS.filter(function (c) { return c.claimant === ME.uid; });
    var tot = mine.filter(function (c) { return c.status !== 9; }).reduce(function (a, c) { return a + (+c.total || 0); }, 0);
    var paid = mine.filter(function (c) { return c.status === 4; }).reduce(function (a, c) { return a + (+c.total || 0); }, 0);
    main().innerHTML = '<div class="kpi"><div>청구금액<b>' + won(tot) + "</b></div><div>지급액<b>" + won(paid) + "</b></div><div>미지급액<b>" + won(tot - paid) + "</b></div></div>" +
      (mine.map(function (c) { return claimCard(c); }).join("") || '<div class="clm-card mut">아직 낸 청구서가 없습니다.</div>');
    fillThumbs();
  }

  // ───────── 3. 결재함 ─────────
  function vApprove() {
    var todo = CLAIMS.filter(myTurn), others = CLAIMS.filter(function (c) { return !myTurn(c); });
    var act = function (c) {
      if (P.finStaff && c.status === 1) return '<div class="turn">지금은 <b>' + (isOwn(c) ? "재정부장 전결" : "재정부 검토") + '</b> 차례입니다. 증빙서류와 금액을 대조합니다.</div><div class="row"><button class="b" data-act="confirm" data-id="' + c.id + '">✍️ ' + (isOwn(c) ? "재정부장 전결" : "재정부 검토 서명") + '</button><button class="b red" data-act="reject" data-id="' + c.id + '">반려</button></div>';
      if (P.isOwner && c.status === 2) return '<div class="turn">지금은 <b>담임목사 결재</b> 차례입니다.</div><div class="row"><button class="b gold" data-act="approve" data-id="' + c.id + '">✍️ 담임목사 결재</button><button class="b red" data-act="reject" data-id="' + c.id + '">반려</button></div>';
      if (P.finStaff && c.status === 3) return '<div class="turn">지금은 <b>지급</b> 차례입니다. 은행에서 먼저 이체한 뒤, 이체한 날을 넣고 누릅니다.</div><div class="row"><label>이체한 날 <input type="date" id="pd_' + c.id + '" value="' + today() + '"></label><button class="b" data-act="pay" data-id="' + c.id + '">💸 지급 완료로 표시 (지출 장부에 저절로 기록)</button><button class="b red" data-act="reject" data-id="' + c.id + '">반려</button></div>';
      return "";
    };
    var waitSum = todo.reduce(function (a, c) { return a + (+c.total || 0); }, 0);
    main().innerHTML = '<div class="clm-card"><h2>내 차례 ' + todo.length + "건 · " + won(waitSum) + '</h2><div class="mut">재정부 검토 -⁠> 담임목사 결재 -⁠> 지급 순서입니다. 담임목사 본인 청구는 재정부장이 전결합니다. 이체한 뒤 「지급 완료」를 누르면 지출 장부에 저절로 기장됩니다. 연습판에서는 혼자서 모든 차례를 해 볼 수 있습니다.</div></div>' +
      (todo.map(function (c) { return claimCard(c, act(c)); }).join("") || '<div class="clm-card mut">기다리는 청구서가 없습니다.</div>') +
      (others.length ? '<h2 style="margin:20px 0 10px;font-size:1.1rem">다른 청구서</h2>' + others.map(function (c) { return claimCard(c); }).join("") : "");
    fillThumbs();
    main().onclick = function (e) {
      var t = e.target.closest("button[data-act]"); if (!t) return;
      var id = +t.dataset.id, a = t.dataset.act;
      var go = function (params) { t.disabled = true; return rpc("fin_claim_act", Object.assign({ p_id: id, p_act: a }, params)).then(function () { return reload("approve"); }).catch(function (er) { alert(er.message); t.disabled = false; }); };
      if (a === "confirm" || a === "approve") signPad(ME.name, function (sig) { go({ p_sig: sig }); });
      else if (a === "reject") { var why = prompt("반려 까닭을 적어 주세요 (청구한 분께 보입니다)"); if (why && why.trim()) go({ p_memo: why.trim() }); }
      else if (a === "pay") { var pd = (root.querySelector("#pd_" + id) || {}).value || today(); if (confirm(pd + " 에 이체한 것으로 지급 완료 처리하고 지출 장부에 넣을까요? (연습이라 실제로는 안 들어갑니다)")) go({ p_paid: pd }); }
    };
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
        if (!inked) { g.font = "28px serif"; g.fillText(name || "서명", 20, 90); }
        // 저장 크기를 줄이려고 작은 그림으로 다시 그림
        var s = document.createElement("canvas"); s.width = 240; s.height = 100; var sg = s.getContext("2d"); sg.drawImage(cv, 0, 0, 240, 100);
        done(s.toDataURL("image/png")); m.remove();
      }
    };
  }

  // ───────── 4. 헌금 계수 ─────────
  var BILLS = [50000, 10000, 5000, 1000, 500, 100];
  function nextSunday() { var d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function kinds() { return INC.length ? INC : ["주일헌금", "십일조헌금", "감사헌금", "선교헌금", "절기헌금", "기타헌금"]; }
  function defKind() { var k = kinds(); return k.indexOf("십일조헌금") >= 0 ? "십일조헌금" : k[0]; }
  function vOffer() {
    if (!MEMBERS) {
      main().innerHTML = '<div class="clm-card mut">교적 이름 불러오는 중…</div>';
      rest("gyojeok?select=name,member_key&order=name&limit=20000").then(function (r) { MEMBERS = (r || []).filter(function (x) { return x.name; }); }, function () { MEMBERS = []; }).then(vOffer);
      return;
    }
    if (!OD) OD = { date: nextSunday(), service: SVC[0] || "", env: [{ name: "", kind: defKind(), amt: 0, via: "현금" }], cash: {}, loose: 0, c1: "", s1: "", c2: "", s2: "" };
    var K = kinds(), sunK = K.indexOf("주일헌금") >= 0 ? "주일헌금" : K[0];
    var envCash = OD.env.filter(function (e) { return e.via === "현금"; }).reduce(function (a, e) { return a + (+e.amt || 0); }, 0) + (+OD.loose || 0);
    var envOnline = OD.env.filter(function (e) { return e.via === "계좌"; }).reduce(function (a, e) { return a + (+e.amt || 0); }, 0);
    var counted = BILLS.reduce(function (a, b) { return a + b * (+OD.cash[b] || 0); }, 0), diff = counted - envCash;
    var byKind = K.map(function (k) { return [k, OD.env.filter(function (e) { return e.kind === k; }).reduce(function (a, e) { return a + (+e.amt || 0); }, 0)]; }).filter(function (x) { return x[1]; });
    if (+OD.loose) { var i0 = byKind.findIndex(function (x) { return x[0] === sunK; }); if (i0 >= 0) byKind[i0][1] += +OD.loose; else byKind.unshift([sunK, +OD.loose]); }
    var grand = envCash + envOnline;
    var unknown = OD.env.filter(function (e) { return e.name && e.amt && !keyOf(e.name); }).map(function (e) { return e.name; });
    var ready = !diff && grand > 0 && OD.c1.trim() && OD.s1 && OD.c2.trim() && OD.s2 && OD.c1.trim() !== OD.c2.trim();
    main().innerHTML =
      '<div class="clm-card"><h2>헌금 계수 — <input type="date" id="o_date" value="' + OD.date + '"> <select id="o_svc">' + SVC.map(function (s) { return "<option" + (s === OD.service ? " selected" : "") + ">" + esc(s) + "</option>"; }).join("") + "</select></h2>" +
      '<div class="mut">두 분이 함께 셉니다. ① 봉투에 적힌 이름·종류·금액을 넣고 ② 실제 돈을 권종별로 세어 넣으면 두 합이 맞는지 저절로 대조합니다. 맞으면 두 분이 서명하고 마감 -⁠> 헌금 장부(재정관리)에 들어갑니다.</div></div>' +
      '<datalist id="o_names">' + MEMBERS.map(function (m) { return '<option value="' + esc(m.name) + '">'; }).join("") + "</datalist>" +
      '<div class="grid2"><div class="clm-card"><h2>① 봉투 명세</h2><div style="overflow-x:auto"><table><tr><th>이름</th><th>종류</th><th>받은 곳</th><th class="num">금액</th><th></th></tr>' +
      OD.env.map(function (e, i) {
        return '<tr><td><input data-e="name" data-i="' + i + '" value="' + esc(e.name) + '" size="7" list="o_names" placeholder="이름/무명"></td>' +
          '<td><select data-e="kind" data-i="' + i + '">' + K.map(function (k) { return "<option" + (k === e.kind ? " selected" : "") + ">" + esc(k) + "</option>"; }).join("") + "</select></td>" +
          '<td><select data-e="via" data-i="' + i + '">' + ["현금", "계좌"].map(function (k) { return "<option" + (k === e.via ? " selected" : "") + ">" + k + "</option>"; }).join("") + "</select></td>" +
          '<td class="num"><input class="amt" style="width:110px" data-e="amt" data-i="' + i + '" value="' + (e.amt || "") + '" inputmode="numeric"></td>' +
          '<td><button class="b red sm" data-edel="' + i + '">✕</button></td></tr>';
      }).join("") + "</table></div>" +
      '<div class="row"><button class="b line" id="o_add">＋ 봉투 더하기</button></div>' +
      '<div class="row"><label>봉투 없는 현금(헌금함) <input class="amt" id="o_loose" value="' + (OD.loose || "") + '" inputmode="numeric"></label><span class="mut">→ ' + esc(sunK) + "</span></div>" +
      (unknown.length ? '<div class="mut">교적에 없는(또는 같은 이름이 둘 이상인) 이름: ' + esc(unknown.join(", ")) + " — 장부에는 이름만 들어가고, 재정관리에서 사람을 이어 줄 수 있습니다.</div>" : "") + "</div>" +
      '<div class="clm-card"><h2>② 실제 현금 세기</h2><table><tr><th>권종</th><th>장/개</th><th class="num">금액</th></tr>' +
      BILLS.map(function (b) { return "<tr><td>" + b.toLocaleString() + '원</td><td><input class="amt" style="width:80px" data-b="' + b + '" value="' + (OD.cash[b] || "") + '" inputmode="numeric"></td><td class="num">' + won(b * (+OD.cash[b] || 0)) + "</td></tr>"; }).join("") +
      '<tr><th>센 현금 합계</th><th></th><th class="num">' + won(counted) + "</th></tr></table></div></div>" +
      '<div class="clm-card"><h2>③ 대조와 마감</h2><table><tr><td>봉투·헌금함 현금 합계</td><td class="num">' + won(envCash) + '</td></tr><tr><td>실제 센 현금</td><td class="num">' + won(counted) + "</td></tr>" +
      '<tr><td><b>차이</b></td><td class="num ' + (diff ? "warn" : "okc") + '">' + (diff ? "현금이 " + won(Math.abs(diff)) + (diff > 0 ? " 많음" : " 모자람") : "✓ 꼭 맞습니다") + "</td></tr>" +
      '<tr><td>계좌로 들어온 헌금</td><td class="num">' + won(envOnline) + '</td></tr><tr><td><b>이번 헌금 총액</b></td><td class="num tot">' + won(grand) + "</td></tr></table>" +
      '<table style="margin-top:8px">' + byKind.map(function (x) { return "<tr><td>" + esc(x[0]) + '</td><td class="num">' + won(x[1]) + "</td></tr>"; }).join("") + "</table>" +
      '<div class="row">첫째 계수자 <input id="o_c1" size="8" value="' + esc(OD.c1) + '" placeholder="이름"> ' + (OD.s1 ? '<img class="sig" src="' + OD.s1 + '"> <button class="b line sm" data-sig="1">다시</button>' : '<button class="b sm" data-sig="1" ' + (diff ? "disabled" : "") + ">서명</button>") + "</div>" +
      '<div class="row">둘째 계수자 <input id="o_c2" size="8" value="' + esc(OD.c2) + '" placeholder="이름"> ' + (OD.s2 ? '<img class="sig" src="' + OD.s2 + '"> <button class="b line sm" data-sig="2">다시</button>' : '<button class="b sm" data-sig="2" ' + (diff ? "disabled" : "") + ">서명</button>") + "</div>" +
      (diff ? '<div class="warn">차이가 있으면 서명·마감이 잠깁니다. 다시 세어 보세요.</div>' : "") +
      (OD.c1.trim() && OD.c1.trim() === OD.c2.trim() ? '<div class="warn">계수자 두 분은 서로 다른 분이어야 합니다.</div>' : "") +
      '<div class="row"><button class="b gold" id="o_save" ' + (ready ? "" : "disabled") + ">계수 마감 — 헌금 장부에 넣고 주보 명단 만들기</button></div></div>" +
      '<div class="clm-card"><h2>지난 계수 기록</h2><div id="o_hist" class="mut">불러오는 중…</div></div>';
    var m = main();
    m.oninput = function (e) {
      var t = e.target;
      if (t.dataset.e) { var en = OD.env[+t.dataset.i]; en[t.dataset.e] = t.dataset.e === "amt" ? +t.value.replace(/[^\d]/g, "") : t.value; }
      if (t.dataset.b) OD.cash[t.dataset.b] = +t.value.replace(/[^\d]/g, "");
      if (t.id === "o_loose") OD.loose = +t.value.replace(/[^\d]/g, "");
      if (t.id === "o_date") OD.date = t.value;
      if (t.id === "o_c1") { OD.c1 = t.value; OD.s1 = OD.s1 && OD.c1 ? OD.s1 : ""; }
      if (t.id === "o_c2") { OD.c2 = t.value; OD.s2 = OD.s2 && OD.c2 ? OD.s2 : ""; }
    };
    m.onchange = function (e) { var t = e.target; if (t.id === "o_svc") OD.service = t.value; if (t.dataset.e || t.dataset.b || t.id === "o_loose" || t.id === "o_c1" || t.id === "o_c2") vOffer(); };
    m.onclick = function (e) {
      var t = e.target;
      if (t.id === "o_add") { OD.env.push({ name: "", kind: defKind(), amt: 0, via: "현금" }); vOffer(); }
      if (t.dataset.edel !== undefined) { OD.env.splice(+t.dataset.edel, 1); if (!OD.env.length) OD.env.push({ name: "", kind: defKind(), amt: 0, via: "현금" }); vOffer(); }
      if (t.dataset.sig) { var n = t.dataset.sig, nm = (OD["c" + n] || "").trim(); if (!nm) { alert("먼저 계수자 이름을 적어 주세요."); return; } signPad(nm, function (s) { OD["s" + n] = s; vOffer(); }); }
      if (t.id === "o_save") closeCount(byKind, grand, t);
    };
    rest("fin_counts?select=id,count_date,service,counter1,counter2,total,jubo,created_at&order=id.desc&limit=30").then(function (rows) {
      var h = root.querySelector("#o_hist"); if (!h) return;
      h.innerHTML = (rows && rows.length) ? '<div style="overflow-x:auto"><table><tr><th>날짜</th><th>예배</th><th>계수자</th><th class="num">총액</th><th>주보 명단</th></tr>' + rows.map(function (o) { return "<tr><td>" + o.count_date + "</td><td>" + esc(o.service || "") + "</td><td>" + esc(o.counter1) + " · " + esc(o.counter2) + '</td><td class="num">' + won(o.total) + '</td><td class="mut" style="font-size:.82rem;white-space:normal">' + esc(o.jubo || "").replace(/\n/g, "<br>") + "</td></tr>"; }).join("") + "</table></div>" : "아직 없습니다.";
    }).catch(function (e) { var h = root.querySelector("#o_hist"); if (h) h.textContent = "불러오지 못함: " + e.message; });
  }
  function keyOf(name) { var hit = (MEMBERS || []).filter(function (m) { return m.name === String(name || "").trim(); }); return hit.length === 1 ? hit[0].member_key : ""; }
  function closeCount(byKind, grand, btn) {
    var K = kinds(), sunK = K.indexOf("주일헌금") >= 0 ? "주일헌금" : K[0];
    var names = function (k) { return OD.env.filter(function (e) { return e.kind === k && e.amt; }).map(function (e) { return (e.name || "").trim() || "무명"; }); };
    var jubo = K.filter(function (k) { return k !== sunK; }).map(function (k) { var n = names(k); return n.length ? k + ": " + n.join(" ") : ""; }).filter(Boolean).join("\n");
    if (!confirm(OD.date + " 헌금 " + won(grand) + "을 마감하고 헌금 장부에 넣을까요?\n(봉투 " + OD.env.filter(function (e) { return e.amt; }).length + "장" + (+OD.loose ? " + 헌금함 현금" : "") + ")")) return;
    btn.disabled = true;
    rpc("fin_count_close", { p: { date: OD.date, service: OD.service, envelopes: OD.env.filter(function (e) { return +e.amt > 0; }).map(function (e) { return { name: (e.name || "").trim(), key: keyOf(e.name), kind: e.kind, via: e.via, amt: +e.amt }; }),
      cash: OD.cash, loose: +OD.loose || 0, counter1: OD.c1.trim(), sig1: OD.s1, counter2: OD.c2.trim(), sig2: OD.s2, jubo: jubo } })
      .then(function (r) { OD = null; alert("계수를 마감했습니다. 헌금 장부에 " + r.rows + "줄(" + won(r.total) + ")을 넣었습니다.\n\n주보 명단(이름만):\n" + (jubo || "(없음)")); vOffer(); })
      .catch(function (e) { alert("마감하지 못했습니다: " + e.message); btn.disabled = false; });
  }

  // ───────── 5. 예산 현황 ─────────
  function vBudget() {
    var depts = []; BUD.forEach(function (b) { if (depts.indexOf(b.dept) < 0) depts.push(b.dept); });
    var bar = function (p) { return '<span class="bar"><i class="' + (p > 100 ? "over" : p > 80 ? "hi" : "") + '" style="width:' + Math.min(100, p) + '%"></i></span>'; };
    var all = 0, usedAll = 0, pendAll = 0;
    var rows = depts.map(function (dp) {
      var sub = BUD.filter(function (b) { return b.dept === dp; }).map(function (b) { return { item: b.item, amt: b.amt, done: SPENT[b.item] || 0, pend: pendingFor(b.code) }; });
      var tb = 0, td = 0, tp = 0; sub.forEach(function (x) { tb += x.amt; td += x.done; tp += x.pend; });
      all += tb; usedAll += td; pendAll += tp;
      var pct = tb ? td / tb * 100 : 0;
      return '<tr style="background:#faf7ee"><td><b>' + esc(dp) + '</b></td><td class="num"><b>' + won(tb) + '</b></td><td class="num"><b>' + won(td) + '</b></td><td class="num">' + won(tp) + '</td><td class="num"><b class="' + (tb - td - tp < 0 ? "warn" : "") + '">' + won(tb - td - tp) + "</b></td><td>" + bar(pct) + " " + pct.toFixed(1) + "%</td></tr>" +
        (sub.length > 1 || sub[0].item !== dp ? sub.map(function (x) { var p = x.amt ? x.done / x.amt * 100 : 0; return '<tr><td style="padding-left:22px">' + esc(x.item) + '</td><td class="num">' + won(x.amt) + '</td><td class="num">' + won(x.done) + '</td><td class="num">' + won(x.pend) + '</td><td class="num ' + (x.amt - x.done - x.pend < 0 ? "warn" : "") + '">' + won(x.amt - x.done - x.pend) + "</td><td>" + bar(p) + " " + p.toFixed(1) + "%</td></tr>"; }).join("") : "");
    }).join("");
    var other = CLAIMS.filter(function (c) { return !c.budget_code && c.status >= 1 && c.status <= 4; }).reduce(function (a, c) { return a + (+c.total || 0); }, 0);
    var mo = new Date().getMonth() + 1;
    main().innerHTML = '<div class="kpi"><div>' + esc(FY.label) + " 지출 예산<b>" + won(all) + "</b></div><div>지출(장부)<b>" + won(usedAll) + "</b></div><div>결재 진행 중<b>" + won(pendAll) + "</b></div><div>남은 예산<b>" + won(all - usedAll - pendAll) + "</b></div></div>" +
      '<div class="clm-card"><h2>항목별 예산 집행 (' + esc(FY.from) + " ~ " + esc(FY.to) + ")</h2>" +
      (BUD.length ? '<div class="mut">지출 = 재정관리의 지출 장부(청구서 지급 완료 포함) · 진행 중 = 아직 지급 전인 청구서. 막대 색: 초록 보통 · 금색 80% 넘음 · 빨강 예산 넘음.</div>' +
        '<div style="overflow-x:auto"><table><tr><th>항 · 목</th><th class="num">예산</th><th class="num">지출</th><th class="num">진행 중</th><th class="num">남은 금액</th><th>집행률</th></tr>' + rows + "</table></div>"
        : '<p class="mut">아직 지출 예산 항목이 없습니다. <a href="finance.html">재정관리</a> -⁠> 예산·계정에서 지출 항(부서)·목(항목)과 금액을 넣으면 여기에 집행률이 나옵니다.</p>') +
      (other ? '<div class="mut" style="margin-top:8px">예산 항목 정하기 전(기타 지출) 청구: ' + won(other) + "</div>" : "") + "</div>";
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
    if (fn === "fin_claim_submit") {
      var p = a.p, id = ++PR.id, tot = p.lines.reduce(function (s, l) { return s + l.amt; }, 0), no = (GQ ? "C-2026-" : "연습-") + String(id).padStart(4, "0");
      PR.claims.unshift({ id: id, own: !!p.own, claim_no: no, claimant: "me", claimant_name: GQ ? "홍길동" : p.own ? "담임목사" : "연습", budget_code: null, dept: p.committee + (p.dept ? " -⁠> " + p.dept : ""), item: p.item, title: p.title, bank_account: p.bank_account, memo: p.memo, total: tot, status: 1, created_at: prNow(),
        fin_claim_lines: p.lines.map(function (l, i) { return { id: i + 1, rdate: l.date, store: l.store, amount: l.amt, img_path: l.img_path, note: l.note, cat: l.cat, pay: l.pay, memo: l.memo }; }),
        fin_claim_log: [{ id: 1, at: prNow(), who_name: GQ ? "홍길동" : p.own ? "담임목사" : "연습", act: "제출" }] });
      var res = { ok: true, id: id, claim_no: no, total: tot };
      if (PC && PC.local) PC.done++;
      else if (PC && realRpc) return realRpc("fin_practice_done").then(function (r) { if (r && typeof r.done === "number") PC = r; }, function () {}).then(function () { return res; });
      return Promise.resolve(res);
    }
    if (fn === "fin_claim_act") {
      var c = find(a.p_id), N = { confirm: [2, "재정부 확인"], approve: [3, "최종 결재"], pay: [4, "지급 완료"], reject: [9, "반려"] }[a.p_act];
      if (a.p_act === "confirm" && c.own) N = [3, "재정부 확인"];   // 담임목사 본인 청구 = 재정부장 전결
      c.status = N[0]; if (a.p_act === "pay") c.paid_at = a.p_paid;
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
  function sampleReceipt() {
    var c = document.createElement("canvas"), g = c.getContext("2d"); c.width = 360; c.height = 460;
    g.fillStyle = "#fff"; g.fillRect(0, 0, 360, 460); g.fillStyle = "#222"; g.textAlign = "center"; g.font = "bold 26px sans-serif"; g.fillText("연습용 영수증", 180, 50);
    g.font = "20px sans-serif"; g.fillText("(진짜 영수증이 아닙니다)", 180, 84); g.textAlign = "left";
    [GQ ? "한마음 마트" : "연습 마트", today(), "귤 1상자        20,000", "과자            15,000", "합계            35,000"].forEach(function (t, i) { g.fillText(t, 36, 150 + i * 52); });
    return c.toDataURL("image/jpeg", .85);
  }
  function countBar() {   // 「5번 중 2번」 + 다섯 번을 채우면 활성화 단추
    if (!PC) return "";
    var n = Math.min(PC.done, PC.goal), dots = ""; for (var i = 0; i < PC.goal; i++) dots += '<i class="' + (i < n ? "on" : "") + '">' + (i < n ? "✓" : i + 1) + "</i>";
    return '<div class="prc"><div class="dots">' + dots + "</div>" + (!n ? "<b>" + PC.goal + "번 연습해 보세요.</b> 한 번 마칠 때마다 하나씩 채워집니다." : n < PC.goal ? "<b>" + PC.goal + "번 중 " + n + "번 연습하셨습니다.</b> " + (PC.goal - n) + "번 더 하시면 됩니다."
      : "<b>연습 " + PC.goal + "번을 모두 마치셨습니다.</b><br><button class=\"b gold\" id=\"prOpen\" disabled>실제 청구 활성화하기</button><div class=\"mut\">예산이 통과되고 담임목사님이 열어 주시면 이 단추를 누를 수 있습니다.</div>") + "</div>";
  }
  function listBox() {
    if (!PLIST || !PLIST.length) return "";
    return '<details class="prl"><summary>📈 연습 현황 보기 (목사님만 보입니다)</summary><table><tr><th>이름</th><th>연습</th><th>마지막</th></tr>' + PLIST.map(function (x) { return "<tr><td>" + esc(x.name) + "</td><td>" + x.done + "번</td><td>" + (x.last_at ? esc(fmtT(x.last_at)) : "아직") + "</td></tr>"; }).join("") + "</table></details>";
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
    if (!easy() && (DRAFT.step === 2 || DRAFT.step === 3)) $(".clm-card h2").insertAdjacentHTML("afterend", '<div class="turn">세 번째 연습부터는 ' + (DRAFT.step === 2 ? "사용처와 계좌를 직접 적어 봅니다." : "영수증을 직접 찍거나 골라 올리고, 금액을 적어 봅니다.") + "</div>");
    if (easy() && DRAFT.step === 2 && !DRAFT.title) {
      $(".nav").insertAdjacentHTML("beforebegin", '<div class="row"><button class="b line sm" id="prFill">연습용 글 채우기</button></div>');
      $("#prFill").onclick = function () { DRAFT.title = "12월 모임 간식"; DRAFT.account = "연습은행 000-0000-0000 홍길동"; vClaim(); };
    }
    if (easy() && DRAFT.step === 3) {
      $("#drop").insertAdjacentHTML("afterend", '<div class="row"><button class="b line sm" id="prRcp">연습용 영수증 넣기</button><span class="mut">사진이 없으면 이것을 눌러 보세요. 직접 고른 사진은 금액을 손으로 적습니다.</span></div>');
      $("#prRcp").onclick = function () { DRAFT.lines.push({ date: today(), store: "연습 마트", amt: 35000, img: sampleReceipt(), hash: "s" + Date.now(), cat: "기타", pay: "현금", raw: "귤 1상자, 과자 (홈페이지에서는 클로드가 이렇게 읽어 채웁니다)" }); vClaim(); };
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
    if (GQ) { var hd = document.querySelector("header"); if (hd) hd.remove(); root.querySelector(".test").remove(); root.querySelectorAll("#clmMain .mut").forEach(function (x) { x.innerHTML = x.innerHTML.replace("연습판에서는 혼자서 모든 차례를 해 볼 수 있습니다.", ""); }); }
    else root.querySelector(".test").innerHTML = "🖍 <b>연습하는 곳</b>입니다. 아무리 눌러도 <b>실제로 청구되지 않습니다.</b> 새로고침하면 처음부터 다시 합니다." + (window.__practiceNote || "");
    if (!GQ) root.querySelector(".test").insertAdjacentHTML("afterend", countBar() + listBox());
    root.querySelectorAll('.clm-tabs [data-t="offer"],.clm-tabs [data-t="budget"],.clm-tabs a').forEach(function (x) { x.remove(); });
  };

  }
  // 권한 확인(진짜 서버) -⁠> 연습 시작. 시작한 뒤 서버에 가는 것은 연습 횟수(fin_practice_done)뿐이다.
  function gate() {
    if (!tok()) { root.innerHTML = '<div class="clm-card">로그인한 뒤에 쓸 수 있습니다.</div>'; return; }
    rpc("my_perms").then(function (p) {
      if (!p || !p.practice) { root.innerHTML = '<div class="clm-card">권한을 받은 분만 쓰는 화면입니다.</div>'; return; }
      var full = p.practice === "전체", chair = /[?&]view=chair/.test(location.search);
      MODE = full && !chair ? "전체" : "위원장";
      if (full) window.__practiceNote = chair ? ' <a href="claims-practice.html">전체 순서로 보기</a>' : ' <a href="claims-practice.html?view=chair">위원장에게 보이는 모습으로 보기</a>';
      var gd = document.getElementById("prGuide");
      if (gd) { gd.hidden = false; document.getElementById("prGuideClose").onclick = function () { gd.open = false; top0(); }; }
      var tok1 = tok;   // 연습이 시작되면 tok·call 이 가짜로 바뀌므로, 횟수를 보내는 길만 따로 잡아 둔다
      realRpc = function (fn) { return fetch(SB() + "/rest/v1/rpc/" + fn, { method: "POST", headers: { apikey: AK(), Authorization: "Bearer " + tok1(), "Content-Type": "application/json" }, body: "{}" }).then(function (r) { if (!r.ok) throw new Error("횟수 " + r.status); return r.json(); }); };
      (chair ? Promise.resolve({ done: 0, goal: 5, open: false, local: true }) : full ? rpc("fin_practice_list").then(function (l) { PLIST = Array.isArray(l) ? l : null; return null; }) : rpc("fin_practice_me"))
        .catch(function () { return null; }).then(function (r) { PC = r && typeof r.done === "number" ? r : null; startPractice(); boot(); });
    }).catch(function (e) { root.innerHTML = '<div class="clm-card warn">불러오지 못했습니다: ' + esc(e.message) + "</div>"; });
  }
  if (tok()) gate();
  else { var t0 = setTimeout(gate, 2500); window.addEventListener("sb-ready", function () { clearTimeout(t0); setTimeout(gate, 50); }, { once: true }); }
})();
