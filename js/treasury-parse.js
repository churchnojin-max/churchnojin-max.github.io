/* treasury-parse.js — 온라인 재정부: 엑셀·워드·한글 표를 거래 줄로 바꾸기 (2026-12-22)
 *   화면과 떨어진 순수 계산만 둔다(시험: 재정부전산화\온라인재정부\시험\읽기시험.mjs).
 *   TRP.sheets(file) → [{name, grid}]  ·  TRP.parse(sheets, accts, opt) → {sheets:[{name, summary, rows, stated…}]}
 */
(function (G) {
  "use strict";
  var pad = function (n) { return String(n).padStart(2, "0"); };
  var norm = function (s) { return String(s == null ? "" : s).replace(/[\s·,.\-_/()\[\]【】〔〕:]/g, ""); };
  var txt = function (v) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim(); };

  function money(v) {
    if (typeof v === "number") return isFinite(v) ? Math.round(v) : null;
    var s = txt(v).replace(/[\s,₩￦\\원]/g, "");
    if (!s) return null;
    var neg = /^[△▲\-−(]/.test(s); s = s.replace(/^[△▲\-−(]+/, "").replace(/\)$/, "");
    if (!/^\d+(\.\d+)?$/.test(s)) return null;
    return (neg ? -1 : 1) * Math.round(+s);
  }
  function mk(y, m, d) { y = +y; m = +m; d = +d; if (y < 100) y += 2000; var t = new Date(Date.UTC(y, m - 1, d)); return y >= 2000 && y < 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? y + "-" + pad(m) + "-" + pad(d) : null; }
  // 날짜 한 칸. 해가 없으면 year 로
  function day(v, year) {
    var s = txt(v), m; if (!s || s.length > 24) return null;
    if ((m = s.match(/^(\d{4}|\d{2})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*[.일]?(\s*\(?[월화수목금토일주]일?\)?)?(\s+\d{1,2}:\d{2}.*)?$/))) return mk(m[1], m[2], m[3]);
    if ((m = s.match(/^(20\d{2})(\d{2})(\d{2})$/))) return mk(m[1], m[2], m[3]);
    if (year && (m = s.match(/^(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*[.일]?(\s*\(?[월화수목금토일주]일?\)?)?$/))) return mk(year, m[1], m[2]);
    return null;
  }
  // 글 속의 기간·날짜
  function period(s) {
    var all = [], re = /(20\d{2})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/g, m;
    while ((m = re.exec(s))) { var d = mk(m[1], m[2], m[3]); if (d) all.push(d); }
    if (/[~∼～]/.test(s) && all.length >= 2) return { from: all[0], to: all[1] };
    if (all.length === 1) return { day: all[0] };
    if ((m = s.match(/(20\d{2})\s*년\s*(\d{1,2})\s*월/)) && +m[2] >= 1 && +m[2] <= 12) return { from: m[1] + "-" + pad(m[2]) + "-01", to: m[1] + "-" + pad(m[2]) + "-" + pad(new Date(Date.UTC(+m[1], +m[2], 0)).getUTCDate()) };
    if ((m = s.match(/(20\d{2})\s*년/))) return { from: m[1] + "-01-01", to: m[1] + "-12-31", yearOnly: true };
    return null;
  }

  // 항목 이름 찾기: 항목표의 목·다른 이름과 견준다
  function acctIndex(accts) {
    var ix = {}; function put(k, a) { k = norm(k); if (!k) return; (ix[k] = ix[k] || []); if (ix[k].indexOf(a) < 0) ix[k].push(a); }
    accts.forEach(function (a) { put(a.moku, a); (a.alias || []).forEach(function (x) { put(x, a); }); });
    return ix;
  }
  function findAcct(ix, name, typ) {
    var c = ix[norm(name)] || []; if (typ) c = c.filter(function (a) { return a.typ === typ; });
    return c.length === 1 ? c[0] : null;
  }

  var HEAD = [
    ["date", /^(날짜|일자|거래일자?|입금일자?|출금일자?|입력일자?|지급일자?|결제일자?|일시|지출일자?|수입일자?|헌금일자?|년월일|월일)$/],
    ["hang", /^(항|관|대분류|분류|부서)$/],
    ["typ", /^(구분|수입지출|수지구분|입출)$/],
    ["acct", /^(목|세목|항목|항목명|계정|계정과목|계정명|과목|헌금종류|헌금명|헌금구분|종류|예산항목)$/],
    ["party", /^(헌금자|헌금자명|이름|성명|교인명|봉헌자|거래처|지급처|지출처|상호|받는분|받는사람|수령인)$/],
    ["memo", /^(적요|내용|내역|비고|메모|세부내역|지출내용|지출내역|설명)$/],
    ["inc", /^(수입|수입금액|수입액|입금|입금액)$/],
    ["exp", /^(지출|지출금액|지출액|출금|출금액)$/],
    ["amt", /^(금액|헌금액|헌금금액|결산|결산액|합계|집행액|실적|당월|금월)(원)?$/],
    ["method", /^(수단|결제|결제수단|방법|지급방법)$/],
    ["skip", /^(예산|예산액|잔액|누계|대비|대비%|집행률|비율|번호|순번|no|연번|인원|차액|증감|전월누계|전년도?|교인번호)$/i]
  ];
  function kind(c) { var n = norm(c); if (!n || n.length > 12) return null; for (var i = 0; i < HEAD.length; i++) if (HEAD[i][1].test(n)) return HEAD[i][0]; return null; }

  // 머리글 줄인가 → [{date,hang,acct,party,memo,inc,exp,amt, cross:[{c,a}]}…] (한 줄에 표 두 개가 나란히 있으면 둘)
  function header(row, ix) {
    var segs = [], cur = {}, n = 0, cross = [];
    row.forEach(function (c, i) {
      if (typeof c === "number") return;
      var k = kind(c);
      if (!k) { var hit = ix[norm(c)]; if (hit && hit.length) cross.push({ c: i, name: txt(c) }); return; }
      n++;
      if (k === "skip") return;
      if (cur[k] !== undefined && k !== "amt" && (cur.amt !== undefined || cur.inc !== undefined || cur.exp !== undefined)) { segs.push(cur); cur = { date: undefined }; }
      if (cur[k] === undefined) cur[k] = i;
      else if (k === "amt" && /결산|금액/.test(norm(c)) && !/금액|결산/.test(norm(row[cur.amt]))) cur.amt = i;
    });
    segs.push(cur);
    if (cross.length >= 2 && (cur.party !== undefined || cur.date !== undefined) && cur.inc === undefined && cur.exp === undefined) { cur.cross = cross; return [cur]; }
    var good = segs.filter(function (s) { return (s.amt !== undefined || s.inc !== undefined || s.exp !== undefined) && (s.acct !== undefined || s.memo !== undefined || s.party !== undefined || s.date !== undefined || s.hang !== undefined); });
    return n >= 2 && good.length ? good : null;
  }
  var SUM = /(합계|소계|총계|총액|누계|이월|잔액|차액|당기수지|수지차|^계$|^총$)/;

  function parseSheet(sh, ix, opt) {
    var grid = sh.grid, H = null, out = { name: sh.name, rows: [], stated: {}, from: null, to: null, day: null };
    var typ = /지출/.test(sh.name) && !/수입|헌금/.test(sh.name) ? "지출" : /수입|헌금/.test(sh.name) && !/지출/.test(sh.name) ? "수입" : null;
    var year = null, last = {}, dated = 0;
    var guess = (sh.name.match(/20\d{2}/) || [])[0]; year = guess || (grid.slice(0, 8).concat(grid.slice(-3)).map(function (r) { return r.join(" "); }).join(" ").match(/20\d{2}(?=\s*[-./년])/) || [])[0] || (opt && opt.fileDate ? opt.fileDate.slice(0, 4) : null) || (opt && opt.year) || null;
    function seen(p) {
      if (!p) return;
      if (p.day) { out.day = p.day; year = p.day.slice(0, 4); }
      if (p.from && (!out.from || !p.yearOnly)) { out.from = p.from; out.to = p.to; year = p.from.slice(0, 4); }
    }
    grid.forEach(function (row, ri) {
      var cells = row.map(txt), filled = cells.filter(Boolean); if (!filled.length) return;
      var h = header(row, ix);
      if (h) { H = h; last = {}; if (h.length === 1 && h[0].party !== undefined && /헌금|봉헌|교인/.test(cells[h[0].party])) typ = "수입"; return; }
      var joined = filled.join(" ");
      // 제목·구역 줄: 금액 칸이 없는 짧은 줄
      var nums = row.filter(function (c, i) { return money(c) !== null && !day(c, year); }).length;
      if (!nums && filled.length <= 3) {
        seen(period(joined));
        var g = norm(joined), dl = filled.length === 1 && day(joined.replace(/\(?주일\)?.*$/, ""), year); if (dl) out.day = dl;
        if (/수입/.test(g) && !/지출/.test(g)) typ = "수입"; else if (/지출/.test(g) && !/수입/.test(g)) typ = "지출"; else if (/헌금(명세|명단|자)/.test(g)) typ = "수입";
        if (!H || filled.length <= 2) { if (H && H[0].acct === undefined && filled.length === 1 && ix[g]) last.acct0 = joined; return; }
      }
      // 맨 아래 요약: 수입총액 ○ 지출총액 ○
      var sm = joined.match(/(수입|지출)\s*(부|예산)?\s*(총액|총계|합계)/);
      if (sm && nums) { var big = row.map(money).filter(function (x, i) { return x !== null && !day(row[i], year); }); if (big.length && !/예산/.test(sm[2] || "")) { var hk = H && H.length === 1 && H[0].amt !== undefined ? money(row[H[0].amt]) : null; out.stated[sm[1]] = hk !== null ? hk : big[0]; } return; }
      if (!H) return;
      H.forEach(function (h, hi) {
        var L = last[hi] = last[hi] || {}, get = function (k) { return h[k] === undefined ? "" : cells[h[k]] || ""; };
        var dRaw = get("date"), d = dRaw ? day(row[h.date], year) : null;
        var label = [get("hang"), get("acct"), get("party"), h.date !== undefined && !d ? dRaw : "", h.acct === undefined ? get("memo") : ""].join(" ");
        var first = filled[0];
        // 날짜가 있는 줄은 거래다(항목·적요에 '이월' 같은 말이 있어도 빼지 않는다). 항목 없이 '전월이월'만 있는 줄만 뺀다
        if (d ? (!get("acct") && !get("hang") && SUM.test(norm(get("memo") + get("party")))) || /^(합계|소계|총계|누계|계)$/.test(norm(get("acct"))) : !(get("hang") && /^이월금?$/.test(norm(get("acct"))) && !SUM.test(norm(get("hang")))) && (SUM.test(norm(first)) || SUM.test(norm(label)))) {
          var a0 = h.amt !== undefined ? money(row[h.amt]) : null;
          if (/^(합계|총계|총합계|총액|계)$/.test(norm(first)) && a0 !== null && !h.cross) out.total = a0;
          return;
        }
        if (d) { L.d = d; dated++; } else if (dRaw && !/^[〃"″']+$/.test(dRaw)) { /* 읽지 못한 날짜 */ L.d = null; }
        if (get("hang")) { if (get("hang") !== L.hang) L.acct = ""; L.hang = get("hang"); }
        var T = typ, tv = norm(get("typ")); if (/^(수입|입금)$/.test(tv)) T = "수입"; else if (/^(지출|출금)$/.test(tv)) T = "지출";
        var base = { d: L.d || null, hang: L.hang || "", party: get("party"), memo: get("memo"), method: get("method"), line: ri + 1 };
        if (h.cross) {
          h.cross.forEach(function (x) { var a = money(row[x.c]); if (a) add(base, x.name, a, "수입"); });
          return;
        }
        var ac = get("acct"); if (ac && !/^[〃"″']+$/.test(ac)) L.acct = ac;
        var name = L.acct || (h.acct === undefined ? (last.acct0 || (tv && !/^(수입|지출|입금|출금)$/.test(tv) ? get("typ") : "") || "") : "");
        var i = h.inc !== undefined ? money(row[h.inc]) : null, e = h.exp !== undefined ? money(row[h.exp]) : null, a = h.amt !== undefined ? money(row[h.amt]) : null;
        if (i) add(base, name, i, "수입"); if (e) add(base, name, e, "지출");
        if (!i && !e && a) add(base, name, a, T);
      });
    });
    function add(b, name, amt, T) {
      var a = findAcct(ix, name, T) || (!T ? findAcct(ix, name) : null) || (!name && b.hang ? findAcct(ix, b.hang, T) : null);
      if (!a && !T && ix[norm(name)] && ix[norm(name)].length > 1) T = null;
      out.rows.push({ typ: (a && a.typ) || T || "", d: b.d || out.day || "", hang: a ? a.hang : b.hang, acct: a ? a.moku : "", rawAcct: name || b.hang || "", party: b.party, memo: b.memo, method: b.method, amount: amt, line: b.line, noDate: !b.d });
    }
    // 수입·지출 양쪽에 다 있는 항목(차량헌금 등): 같은 표의 다른 줄이 모두 한쪽이면 그쪽으로
    var kinds = {}; out.rows.forEach(function (r) { if (r.typ) kinds[r.typ] = 1; }); kinds = Object.keys(kinds);
    if (kinds.length === 1) out.rows.forEach(function (r) { if (r.typ) return; r.typ = kinds[0]; var a = findAcct(ix, r.rawAcct, r.typ); if (a) { r.acct = a.moku; r.hang = a.hang; } });
    out.dated = dated;
    out.summary = out.rows.length > 0 && !dated && !out.day && !out.rows.some(function (r) { return r.party; });
    if (!dated && !out.day && !out.summary && opt && opt.fileDate) out.rows.forEach(function (r) { r.d = opt.fileDate; });
    if (out.total !== undefined) { var ts = {}; out.rows.forEach(function (r) { ts[r.typ] = 1; }); var ks = Object.keys(ts); if (ks.length === 1 && ks[0] && out.stated[ks[0]] === undefined) out.stated[ks[0]] = out.total; }
    if (out.summary) out.rows.forEach(function (r) { r.d = r.d || out.to || ""; });
    out.sums = { "수입": 0, "지출": 0 }; out.rows.forEach(function (r) { if (r.typ) out.sums[r.typ] += r.amount; });
    return out;
  }
  function parse(sheets, accts, opt) {
    var ix = acctIndex(accts), res = sheets.map(function (s) { return parseSheet(s, ix, opt); }).filter(function (s) { return s.rows.length; });
    var detail = res.some(function (s) { return !s.summary; });
    res.forEach(function (s) { s.use = !detail || !s.summary; });   // 명세가 있으면 집계표는 두 번 세지 않게 뺀다
    return res;
  }

  // ── 파일 → 표 ──
  function fromWorkbook(wb, X) {
    return wb.SheetNames.map(function (nm) {
      var ws = wb.Sheets[nm], grid = []; if (!ws || !ws["!ref"]) return { name: nm, grid: grid };
      var R = X.utils.decode_range(ws["!ref"]);
      for (var r = R.s.r; r <= Math.min(R.e.r, 20000); r++) {
        var row = [];
        for (var c = R.s.c; c <= Math.min(R.e.c, 60); c++) {
          var cell = ws[X.utils.encode_cell({ r: r, c: c })], v = cell ? cell.v : "";
          if (cell && cell.t === "n" && cell.z && X.SSF.is_date(cell.z)) { var p = X.SSF.parse_date_code(cell.v); v = p ? p.y + "-" + pad(p.m) + "-" + pad(p.d) : v; }
          if (cell && cell.t === "e") v = "";
          row.push(v == null ? "" : v);
        }
        grid.push(row);
      }
      return { name: nm, grid: grid };
    });
  }
  // 워드(w:tbl)·한글 hwpx(hp:tbl): 글과 표를 차례대로 한 장으로
  function fromXml(xmls, isHwp, DP) {
    var grid = [];
    var kids = function (n, name) { return Array.prototype.filter.call(n.childNodes, function (x) { return x.localName === name; }); };
    var text = function (n) { return Array.prototype.map.call(n.getElementsByTagName("*"), function (x) { return x.localName === "t" ? x.textContent : x.localName === "tab" || x.localName === "br" ? " " : ""; }).join(""); };
    function table(t) {
      grid.push([]);
      kids(t, "tr").forEach(function (tr) {
        var row = [];
        kids(tr, "tc").forEach(function (tc) {
          var span = 1, at = null;
          if (isHwp) { kids(tc, "cellSpan").forEach(function (s) { span = +s.getAttribute("colSpan") || 1; }); kids(tc, "cellAddr").forEach(function (s) { at = +s.getAttribute("colAddr"); }); }
          else kids(tc, "tcPr").forEach(function (p) { kids(p, "gridSpan").forEach(function (s) { span = +(s.getAttribute("w:val") || s.getAttribute("val")) || 1; }); });
          if (at !== null) while (row.length < at) row.push("");
          row.push(txt(text(tc))); for (var i = 1; i < span; i++) row.push("");
        });
        grid.push(row);
      });
      grid.push([]);
    }
    function walk(n) {
      Array.prototype.forEach.call(n.childNodes, function (x) {
        if (x.nodeType !== 1) return;
        if (x.localName === "tbl") return table(x);
        if (x.localName === "p") {
          var ts = Array.prototype.filter.call(x.getElementsByTagName("*"), function (y) { return y.localName === "tbl"; });
          if (ts.length) return walk(x);
          var s = txt(text(x)); if (s) grid.push(s.split("\t")); return;
        }
        walk(x);
      });
    }
    xmls.forEach(function (x) { walk(new DP().parseFromString(x, "application/xml").documentElement); });
    return [{ name: "문서", grid: grid }];
  }
  // 재정 프로그램(사무장365)의 '워드로 내보내기'는 글자마다 자리(posx·posy)를 적은 RTF다 → 자리를 보고 표로 되돌린다
  function fromRtf(u, name) {
    var s = new TextDecoder("latin1").decode(u), kr = new TextDecoder("euc-kr"), grid = [], page = [], i = 0;
    var re = /\\pard[^{}]*?\\posx(-?\d+)\\posy(-?\d+)(?:\\absw(\d+))?|\\(page|sect)(?![a-z])/g, m, marks = [];
    while ((m = re.exec(s))) marks.push({ at: re.lastIndex, st: m.index, x: +m[1], y: +m[2], w: +(m[3] || 600), brk: !!m[4] });
    if (marks.filter(function (k) { return !k.brk; }).length < 5) return null;
    function plain(t) {
      t = t.replace(/\{\\(?:shp|\*|pict)[\s\S]*$/, "").replace(/(?:\\'[0-9a-fA-F]{2})+/g, function (h) { return kr.decode(new Uint8Array(h.split("\\'").slice(1).map(function (x) { return parseInt(x, 16); }))); });
      return t.replace(/\\u(-?\d+) ?\??/g, function (_, n) { return String.fromCharCode((+n + 65536) % 65536); }).replace(/\\_/g, "-").replace(/\\~/g, " ").replace(/\\([\\{}])/g, "\u0001$1").replace(/\\[a-z]+-?\d* ?/g, "").replace(/[{}\r\n]/g, "").replace(/\u0001/g, "");
    }
    var cols = null;
    function flush() {
      page.sort(function (a, b) { return a.y - b.y || a.x - b.x; }); var rows = [];
      page.forEach(function (c) { var l = rows[rows.length - 1]; if (l && Math.abs(l.y - c.y) <= 90) l.c.push(c); else rows.push({ y: c.y, c: [c] }); });
      rows.forEach(function (r) {
        r.c.sort(function (a, b) { return a.x - b.x; }); var k = r.c.filter(function (c) { return kind(c.t); }).length;
        if (k >= 3) { cols = r.c; grid.push(r.c.map(function (c) { return c.t; })); return; }
        if (!cols || !r.c.some(function (c) { return money(c.t) !== null; })) { grid.push(r.c.map(function (c) { return c.t; })); return; }
        var out = cols.map(function () { return ""; });
        r.c.forEach(function (c) { var bi = 0, bv = -1e9; cols.forEach(function (h, j) { var v = Math.min(c.x + c.w, h.x + h.w) - Math.max(c.x, h.x); if (v > bv) { bv = v; bi = j; } }); out[bi] = (out[bi] ? out[bi] + " " : "") + c.t; });
        grid.push(out);
      });
      page = [];
    }
    marks.forEach(function (k, n) { if (k.brk) return flush(); var t = txt(plain(s.slice(k.at, (marks[n + 1] || { st: s.length }).st))); if (t) page.push({ x: k.x, y: k.y, w: k.w, t: t }); }); flush();
    return [{ name: name, grid: grid }];
  }
  function sheets(file, lib) {
    lib = lib || {}; var ext = (file.name.split(".").pop() || "").toLowerCase(), DP = lib.DOMParser || G.DOMParser;
    if (/^(xlsx|xls|xlsm|csv|xlsb)$/.test(ext)) return file.arrayBuffer().then(function (buf) {
      var X = lib.XLSX || G.XLSX, u = new Uint8Array(buf), nm = file.name.replace(/\.[^.]+$/, "");
      if (ext === "xls" && !(u[0] === 0xD0 && u[1] === 0xCF) && !(u[0] === 0x50 && u[1] === 0x4B) && u[0] !== 0x3C && u[0] !== 0x09) {   // 이름만 xls 인 글 파일(사무장365 '엑셀로 내보내기')
        var tx; try { tx = new TextDecoder("utf-8", { fatal: true }).decode(u); } catch (e) { tx = new TextDecoder("euc-kr").decode(u); }
        return [{ name: nm, grid: tx.split(/\r?\n/).map(function (l) { return l.split("\t").map(function (c) { return c.replace(/^"|"$/g, "").replace(/""/g, '"'); }); }) }];
      }
      if (ext === "csv") { var s; try { s = new TextDecoder("utf-8", { fatal: true }).decode(u); } catch (e) { s = new TextDecoder("euc-kr").decode(u); } return fromWorkbook(X.read(s.replace(/^\ufeff/, ""), { type: "string", raw: true }), X); }
      return fromWorkbook(X.read(u, { type: "array", cellNF: true, codepage: 949 }), X);
    });
    if (ext === "doc" || ext === "rtf") return file.arrayBuffer().then(function (buf) {
      var u = new Uint8Array(buf), r = u[0] === 0x7B && u[1] === 0x5C ? fromRtf(u, file.name.replace(/\.[^.]+$/, "")) : null; if (!r) throw new Error("olddoc"); return r;
    });
    if (ext === "docx" || ext === "hwpx") return file.arrayBuffer().then(function (buf) { return (lib.JSZip || G.JSZip).loadAsync(buf); }).then(function (z) {
      var names = Object.keys(z.files).filter(function (n) { return ext === "docx" ? n === "word/document.xml" : /^Contents\/section\d+\.xml$/.test(n); }).sort();
      return Promise.all(names.map(function (n) { return z.file(n).async("string"); })).then(function (x) { return fromXml(x, ext === "hwpx", DP); });
    });
    return Promise.reject(new Error("unsupported"));
  }
  function fromText(s) { return [{ name: "붙여넣은 글", grid: s.replace(/\r/g, "").split("\n").map(function (l) { return l.split(/\t| {3,}/); }) }]; }
  function asText(shs) { return shs.map(function (s) { return "[" + s.name + "]\n" + s.grid.map(function (r) { return r.join("\t").trim(); }).filter(Boolean).join("\n"); }).join("\n\n"); }
  function dateInName(n) { var m = n.match(/(20\d{2})[-._년 ]?\s*(\d{1,2})[-._월 ]?\s*(\d{1,2})/); return m ? mk(m[1], m[2], m[3]) : null; }

  G.TRP = { sheets: sheets, parse: parse, fromText: fromText, asText: asText, money: money, day: day, period: period, acctIndex: acctIndex, findAcct: findAcct, dateInName: dateInName, norm: norm };
})(typeof window !== "undefined" ? window : globalThis);
