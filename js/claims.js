/* claims.js — 재정부 청구·결재 실제판 (2026-12-01 목사님: "실제 홈페이지판 진행, 일단 나만 보이게")
 * 연습판 D:\클코저장소\재정부전산화\재정부_연습판.html 을 실제 자료(Supabase)로 옮긴 것.
 *   표·권한·함수: supabase/fin_claims_20261201.sql (fin_claims·fin_claim_lines·fin_claim_log·fin_counts, 보관함 receipts)
 *   누가 쓰나: fin_can_claim()(청구) · fin_is_staff()(재정부) — 지금은 둘 다 최고 운영자(목사님)만. 열 때는 SQL 의 두 함수만 바꾼다.
 *   지급 완료 → expenses(지출 장부)에 한 줄, 헌금 계수 마감 → offerings(헌금 장부)에 봉투마다 한 줄. 장부·결산은 재정관리(finance.html).
 *   영수증 읽기: 함수 receipt-read(클로드). 긴 영수증은 조각(tiles)으로, 「영수증 한 장」 체크면 나눠 찍은 사진을 한 장(shots)으로.
 *   영수증 사진: 비공개 보관함 receipts/<내 uid>/<연도>/<해시>.jpg — 넣기만 되고 지우기는 아무도 못 함(5년 보관).
 */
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
  var STATUS = { 1: "제출됨 · 재정부 확인 기다림", 2: "재정부 확인 · 담임목사 결재 기다림", 3: "결재 완료 · 지급 기다림", 4: "지급 완료", 9: "반려" };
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
  var SPENT = {};      // 계정 이름 → 올해 지출 장부 합계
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
  // 본인이 낸 청구는 본인이 확인·결재하지 못한다 — 담임목사 청구는 재정부장이 전결(2027-01-02, supabase/fin_claim_head_20270102.sql)
  function isMine(c) { return c.claimant === ME.uid; }
  function isOwnerClaim(c) { return OWNERS.indexOf(c.claimant) >= 0; }
  function stText(c) { return isOwnerClaim(c) && c.status === 1 ? "제출됨 · 재정부장 전결 기다림" : isOwnerClaim(c) && c.status === 3 ? "재정부장 전결 완료 · 지급 기다림" : STATUS[c.status]; }
  function myTurn(c) { return (P.finStaff && ((c.status === 1 && !isMine(c)) || c.status === 3)) || (P.isOwner && c.status === 2 && !isMine(c)); }
  function render() {
    var wait = CLAIMS.filter(myTurn).length;
    var list = P.canClaims ? [["claim", "🧾 영수증 청구"], ["mine", "📋 내 청구"]] : [];
    if (P.finStaff) list.push(["approve", "✍️ 결재함" + (wait ? '<span class="badge">' + wait + "</span>" : "")]);
    if (P.finCount) list.push(["offer", "💰 헌금 계수"]);
    if (P.isOwner) list.push(["budget", "📊 예산 현황"]);
    if (!list.some(function (t) { return t[0] === TAB; })) TAB = list[0][0];
    root.innerHTML = (P.isOwner ? '<div class="test">🔒 지금은 <b>목사님과 재정부장만</b> 보이는 기간입니다. 여기서 내는 청구·지급·계수는 <b>실제 장부에 들어갑니다</b>.</div>' : '') +
      '<div class="clm-tabs">' + list.map(function (t) { return '<button data-t="' + t[0] + '" class="' + (t[0] === TAB ? "on" : "") + '">' + t[1] + "</button>"; }).join("") +
      (P.canFinance || P.isOwner ? '<a href="finance.html" class="mut" style="margin-left:auto;align-self:center;font-size:.9rem">📒 장부·결산은 재정관리에서 →</a>' : "") + '</div><div id="clmMain"></div>';
    root.querySelector(".clm-tabs").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; TAB = b.dataset.t; render(); };
    ({ claim: vClaim, mine: vMine, approve: vApprove, offer: vOffer, budget: vBudget })[TAB]();
  }
  function main() { return root.querySelector("#clmMain"); }
  function reload(tab) { return Promise.all([loadClaims(), loadBudget()]).then(loadSpent).then(function () { if (tab) TAB = tab; render(); }); }

  // ───────── 1. 영수증 청구 ─────────
  function newDraft() {
    var d = { code: BUD[0] ? BUD[0].code : "", title: "", account: "", memo: "", lines: [] };
    var last = CLAIMS.filter(function (c) { return c.claimant === ME.uid && c.bank_account; })[0];
    if (last) d.account = last.bank_account;
    return d;
  }
  function vClaim() {
    if (!DRAFT) DRAFT = newDraft();
    var d = DRAFT, tot = sumL(d.lines), b = budOf(d.code);
    var used = b ? (SPENT[b.item] || 0) : 0, pend = b ? pendingFor(b.code) : 0, left = b ? b.amt - used - pend : 0;
    var opts = BUD.map(function (x) { return '<option value="' + esc(x.code) + '"' + (x.code === d.code ? " selected" : "") + ">" + esc(x.dept === x.item ? x.item : x.dept + " · " + x.item) + "</option>"; }).join("") +
      '<option value=""' + (!d.code ? " selected" : "") + ">예산 항목 정하기 전 (기타 지출)</option>";
    main().innerHTML =
      '<div class="clm-card"><h2>1. 어디에 쓴 돈인가요?</h2>' +
      '<div class="row"><label>예산 항목 <select id="c_budget">' + opts + "</select></label></div>" +
      (!BUD.length ? '<div class="mut">아직 지출 예산 항목이 없습니다. 재정관리 › 예산·계정에서 지출 항·목을 넣으면 여기에 나옵니다.</div>' : "") +
      (b ? '<div class="row mut">이 항목 남은 예산: <b class="' + (left - tot < 0 ? "warn" : "") + '">' + won(left) + "</b> (예산 " + won(b.amt) + " · 지출 " + won(used) + " · 결재 중 " + won(pend) + ")</div>" : "") +
      '<div class="row"><label>무엇에 썼나요 <input id="c_title" size="34" placeholder="예: 12월 주일학교 간식" value="' + esc(d.title) + '"></label></div>' +
      '<div class="row"><label>받을 계좌 <input id="c_acct" size="34" placeholder="은행 계좌번호 예금주" value="' + esc(d.account) + '"></label><span class="mut">지난번 계좌가 저절로 채워집니다</span></div></div>' +
      '<div class="clm-card"><h2>2. 영수증 사진 올리기</h2>' +
      '<div class="drop" id="drop">📷 여기를 눌러 영수증 사진을 고르세요 (여러 장 한꺼번에 가능)<br><span class="mut">휴대폰에서는 바로 사진을 찍을 수 있습니다 · 날짜·상호·금액을 클로드가 읽습니다</span></div>' +
      '<input type="file" id="file" accept="image/*" multiple hidden>' +
      '<label class="mut" style="display:block;margin-top:8px"><input type="checkbox" id="oneRcp"> 이번에 고르는 사진들은 <b>영수증 한 장</b>입니다 (식당 영수증처럼 길어서 2~3번 나눠 찍은 경우)</label>' +
      '<div id="ocrmsg" class="mut" style="margin-top:8px"></div><div id="lines">' +
      (d.lines.map(function (l, i) {
        return '<div class="ln">' + (l.img ? '<img class="thumb" src="' + l.img + '" data-zoom="' + i + '">' : '<span class="thumb" style="display:inline-flex;align-items:center;justify-content:center" title="사진 없음">—</span>') +
          '<label class="f">날짜<input type="date" data-k="date" data-i="' + i + '" value="' + esc(l.date) + '"></label>' +
          '<label class="f" style="flex:1;min-width:160px">상호·내용<input data-k="store" data-i="' + i + '" value="' + esc(l.store) + '"></label>' +
          '<label class="f">금액<input class="amt" data-k="amt" data-i="' + i + '" value="' + (l.amt || "") + '" inputmode="numeric"></label>' +
          '<label class="f">항목<select data-k="cat" data-i="' + i + '">' + CATS.map(function (c) { return "<option" + ((l.cat || "기타") === c ? " selected" : "") + ">" + c + "</option>"; }).join("") + "</select></label>" +
          '<label class="f">결제<input data-k="pay" data-i="' + i + '" list="payList" size="9" value="' + esc(l.pay || "") + '"></label>' +
          '<label class="f">비고<input data-k="memo" data-i="' + i + '" size="12" placeholder="예: 점심식사" value="' + esc(l.memo || "") + '"></label>' +
          '<button class="b red sm" data-del="' + i + '" style="align-self:center">빼기</button>' +
          '<div style="flex-basis:100%">' + (l.unsure ? '<span class="warn">금액 확인해 주세요 </span>' : "") + (l.dup ? '<span class="warn">⚠ ' + esc(l.dup) + " </span>" : "") + (l.raw ? '<span class="mut">읽은 내용: ' + esc(l.raw) + "</span>" : "") + "</div></div>";
      }).join("") || '<p class="mut">아직 올린 영수증이 없습니다. 영수증 없는 지출은 아래 [줄 더하기].</p>') + "</div>" +
      '<div class="row"><button class="b line" id="addline">＋ 줄 더하기 (영수증 없는 지출)</button></div>' +
      '<datalist id="payList">' + PAYS.map(function (p) { return '<option value="' + p + '">'; }).join("") + "</datalist></div>" +
      '<div class="clm-card"><h2>3. 청구하기</h2>' +
      '<div class="row"><label style="flex:1">재정부에 남길 메모 (선택 — 청구서 표 아래 상자에 들어갑니다)<textarea id="c_memo" rows="2" style="width:100%">' + esc(d.memo || "") + "</textarea></label></div>" +
      '<div class="row">청구 금액 합계 <span class="tot" id="tot">' + won(tot) + '</span> <span class="mut">(' + d.lines.length + "건)</span></div>" +
      (b && left - tot < 0 ? '<div class="warn">⚠ 이 항목 예산을 ' + won(tot - left) + " 넘습니다. 그래도 청구할 수 있고, 재정부·담임목사님께 표시됩니다.</div>" : "") +
      '<div class="row"><button class="b gold" id="submit">청구서 제출 (재정부로)</button><span class="mut" id="whyNot"></span></div></div>';
    $("#c_budget").onchange = function (e) { d.code = e.target.value; vClaim(); };
    $("#c_title").oninput = function (e) { d.title = e.target.value; toggleSubmit(); };
    $("#c_acct").oninput = function (e) { d.account = e.target.value; toggleSubmit(); };
    $("#c_memo").oninput = function (e) { d.memo = e.target.value; };
    $("#drop").onclick = function () { $("#file").click(); };
    $("#file").onchange = function (e) { var one = $("#oneRcp").checked; readReceipts(Array.prototype.slice.call(e.target.files), one); e.target.value = ""; $("#oneRcp").checked = false; };
    $("#addline").onclick = function () { d.lines.push({ date: today(), store: "", amt: 0, img: null, cat: "기타", pay: "" }); vClaim(); };
    var L = $("#lines");
    L.oninput = function (e) { var t = e.target; if (!t.dataset.k) return; var l = d.lines[+t.dataset.i]; l[t.dataset.k] = t.dataset.k === "amt" ? +String(t.value).replace(/[^\d]/g, "") : t.value; if (t.dataset.k === "amt") l.unsure = false; $("#tot").textContent = won(sumL(d.lines)); toggleSubmit(); };
    L.onchange = function (e) { if (e.target.dataset.k) vClaim(); };
    L.onclick = function (e) { var t = e.target; if (t.dataset.del !== undefined) { d.lines.splice(+t.dataset.del, 1); vClaim(); } if (t.dataset.zoom !== undefined) zoom(d.lines[+t.dataset.zoom].img); };
    $("#submit").onclick = submitClaim;
    toggleSubmit();
  }
  function sumL(lines) { return lines.reduce(function (a, l) { return a + (+l.amt || +l.amount || 0); }, 0); }
  function toggleSubmit() {
    var d = DRAFT, why = (!d.title.trim() ? "무엇에 썼는지 적어 주세요. " : "") + (!d.account.trim() ? "받을 계좌를 적어 주세요. " : "") + (!d.lines.length ? "영수증을 올려 주세요. " : "") + (d.lines.some(function (l) { return !(+l.amt > 0); }) ? "금액이 비어 있는 줄이 있습니다." : "");
    $("#submit").disabled = !!why; $("#whyNot").textContent = why;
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
      var sizeNote = opt.map(function (o, i) { return o ? files[i].name + ": " + kb(o.origBytes) + " → " + kb(o.bytes) + (o.parts.length > 1 ? " (긴 영수증 " + o.parts.length + "조각)" : "") : files[i].name + ": 열 수 없는 사진"; }).join(" · ");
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
        return rpc("fin_claim_submit", { p: { budget_code: d.code || null, title: d.title.trim(), bank_account: d.account.trim(), memo: (d.memo || "").trim(),
          lines: d.lines.map(function (l) { return { date: l.date, store: l.store, amt: +l.amt || 0, img_path: l.img ? paths[l.fileHash || l.hash] : null, img_hash: l.img ? l.hash : null, note: l.raw || "", cat: l.cat || "기타", pay: l.pay || "", memo: l.memo || "" }; }) } });
      })
      .then(function (r) { DRAFT = null; alert((r.claim_no || "") + " 청구서를 냈습니다 (" + won(r.total) + ")."); return reload("mine"); })
      .catch(function (e) { alert("청구서를 내지 못했습니다: " + e.message); btn.disabled = false; btn.textContent = "청구서 제출 (재정부로)"; });
  }

  // ───────── 2. 내 청구 / 청구서 카드 ─────────
  function claimCard(c, actions) {
    var steps = isOwnerClaim(c) ? ["제출", "재정부장 전결", "전결 완료", "지급 완료"] : ["제출", "재정부 확인", "최종 결재", "지급 완료"], reached = c.status === 9 ? 0 : c.status;
    var b = budOf(c.budget_code);
    return '<div class="clm-card" id="c' + c.id + '">' +
      '<div class="row" style="justify-content:space-between;align-items:flex-start"><div><b>' + esc(c.claim_no) + "</b> · " + esc(c.claimant_name) + " · " + esc(c.dept === c.item ? c.item : c.dept + " › " + c.item) +
      '<br><span style="font-size:1.1rem">' + esc(c.title) + "</span></div>" +
      '<div style="text-align:right"><span class="tot">' + won(c.total) + '</span><br><span class="st s' + c.status + '">' + stText(c) + "</span></div></div>" +
      '<div class="steps">' + steps.map(function (s, i) { return '<span class="' + (i < reached ? "done" : "") + '">' + (i < reached ? "✓ " : "") + s + "</span>"; }).join("") + "</div>" +
      '<table style="margin-top:8px"><tr><th>사진</th><th>날짜</th><th>상호·내용</th><th class="num">금액</th></tr>' +
      c.lines.map(function (l) { return "<tr><td>" + (l.img_path ? '<img class="thumb" data-path="' + esc(l.img_path) + '" alt="영수증">' : "-") + "</td><td>" + esc(l.rdate || "") + "</td><td>" + esc(l.store) + (l.note ? '<div class="mut" style="font-size:.8rem">' + esc(l.note) + "</div>" : "") + '</td><td class="num">' + won(l.amount) + "</td></tr>"; }).join("") + "</table>" +
      '<div class="mut" style="margin-top:6px">받을 계좌: ' + esc(c.bank_account) + (b ? " · 이 항목 남은 예산: " + won(b.amt - (SPENT[b.item] || 0) - pendingFor(b.code)) : "") + "</div>" +
      (c.memo ? '<div style="margin-top:6px;padding:8px 12px;background:#FFF2CC;border-radius:8px;white-space:pre-line"><b>재정부에 남긴 메모</b><br>' + esc(c.memo) + "</div>" : "") +
      '<div class="mut">' + c.log.map(function (g) { return fmtT(g.at) + " " + esc(g.who_name) + " — " + esc(g.act) + (g.sig ? ' <img class="sig" src="' + g.sig + '" alt="서명">' : "") + (g.memo ? " (“" + esc(g.memo) + "”)" : ""); }).join("<br>") + "</div>" +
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
    var own = OWNERS.indexOf(c.claimant) >= 0;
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
      '<div style="font-size:9pt;color:#444;margin-bottom:4px">' + esc(c.title) + (c.budget_code && c.item ? " · 예산 항목 " + esc(c.dept === c.item ? c.item : (c.dept || "") + " › " + c.item) : "") + "</div>" +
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
    main().innerHTML = '<div class="kpi"><div>내가 청구한 금액<b>' + won(tot) + "</b></div><div>지급 받은 금액<b>" + won(paid) + "</b></div><div>아직 받지 못한 금액<b>" + won(tot - paid) + "</b></div></div>" +
      (mine.map(function (c) { return claimCard(c); }).join("") || '<div class="clm-card mut">아직 낸 청구서가 없습니다.</div>');
    fillThumbs();
  }

  // ───────── 3. 결재함 ─────────
  function vApprove() {
    var todo = CLAIMS.filter(myTurn), others = CLAIMS.filter(function (c) { return !myTurn(c); });
    var act = function (c) {
      if (c.status === 1 && isMine(c)) return '<div class="mut">본인이 낸 청구라 여기서 서명하지 않습니다. 재정부장이 전결합니다.</div>';
      if (P.finStaff && c.status === 1) return '<div class="row"><button class="b" data-act="confirm" data-id="' + c.id + '">✍️ ' + (isOwnerClaim(c) ? "전결 서명 (재정부장)" : "재정부 확인 서명") + '</button><button class="b red" data-act="reject" data-id="' + c.id + '">반려</button></div>';
      if (P.isOwner && c.status === 2) return '<div class="row"><button class="b gold" data-act="approve" data-id="' + c.id + '">✍️ 최종 결재 (담임목사)</button><button class="b red" data-act="reject" data-id="' + c.id + '">반려</button></div>';
      if (P.finStaff && c.status === 3) return '<div class="row"><label>이체한 날 <input type="date" id="pd_' + c.id + '" value="' + today() + '"></label><button class="b" data-act="pay" data-id="' + c.id + '">💸 지급 완료로 표시 (지출 장부에 저절로 기록)</button><button class="b red" data-act="reject" data-id="' + c.id + '">반려</button></div>';
      return "";
    };
    var waitSum = todo.reduce(function (a, c) { return a + (+c.total || 0); }, 0);
    main().innerHTML = '<div class="clm-card"><h2>내 차례 ' + todo.length + "건 · " + won(waitSum) + '</h2><div class="mut">재정부가 확인 서명 → 담임목사 최종 결재 → 재정부가 은행에서 이체한 뒤 「지급 완료」를 누르면 지출 장부(재정관리)에 저절로 들어갑니다. 담임목사 청구는 재정부장이 전결하고 바로 지급 차례로 갑니다.</div></div>' +
      (todo.map(function (c) { return claimCard(c, act(c)); }).join("") || '<div class="clm-card mut">기다리는 청구서가 없습니다.</div>') +
      (others.length ? '<h2 style="margin:20px 0 10px;font-size:1.1rem">다른 청구서</h2>' + others.map(function (c) { return claimCard(c); }).join("") : "");
    fillThumbs();
    main().onclick = function (e) {
      var t = e.target.closest("button[data-act]"); if (!t) return;
      var id = +t.dataset.id, a = t.dataset.act;
      var go = function (params) { t.disabled = true; return rpc("fin_claim_act", Object.assign({ p_id: id, p_act: a }, params)).then(function () { return reload("approve"); }).catch(function (er) { alert(er.message); t.disabled = false; }); };
      if (a === "confirm" || a === "approve") signPad(ME.name, function (sig) { go({ p_sig: sig }); });
      else if (a === "reject") { var why = prompt("반려 까닭을 적어 주세요 (청구한 분께 보입니다)"); if (why && why.trim()) go({ p_memo: why.trim() }); }
      else if (a === "pay") { var pd = (root.querySelector("#pd_" + id) || {}).value || today(); if (confirm(pd + " 에 이체한 것으로 지급 완료 처리하고 지출 장부에 넣을까요?")) go({ p_paid: pd }); }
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
      '<div class="mut">두 분이 함께 셉니다. ① 봉투에 적힌 이름·종류·금액을 넣고 ② 실제 돈을 권종별로 세어 넣으면 두 합이 맞는지 저절로 대조합니다. 맞으면 두 분이 서명하고 마감 → 헌금 장부(재정관리)에 들어갑니다.</div></div>' +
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
        : '<p class="mut">아직 지출 예산 항목이 없습니다. <a href="finance.html">재정관리</a> › 예산·계정에서 지출 항(부서)·목(항목)과 금액을 넣으면 여기에 집행률이 나옵니다.</p>') +
      (other ? '<div class="mut" style="margin-top:8px">예산 항목 정하기 전(기타 지출) 청구: ' + won(other) + "</div>" : "") + "</div>";
  }

  function zoom(src) { if (!src) return; var m = document.createElement("div"); m.className = "clm-modal"; m.innerHTML = '<div class="box"><img src="' + src + '" style="max-width:88vw;max-height:80vh;display:block"><div style="margin-top:8px;text-align:right"><button class="b" style="background:#1A3A2F;color:#fff;border:0;border-radius:8px;padding:8px 16px">닫기</button></div></div>'; m.onclick = function () { m.remove(); }; document.body.appendChild(m); }

  // 로그인 열쇠가 준비되면 시작(auth.js 가 늦게 올 수 있음)
  if (tok()) boot();
  else { var t0 = setTimeout(boot, 2500); window.addEventListener("sb-ready", function () { clearTimeout(t0); setTimeout(boot, 50); }, { once: true }); }
})();
