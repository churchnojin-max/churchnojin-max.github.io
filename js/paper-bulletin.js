/* 종이 주보 그대로 보기 (2026-12-29 목사님 승인)
   - 그림은 비공개 보관함 private_files 에 있고, 정회원만 짧은 시간 열리는 주소를 받는다(서버가 막는다).
   - PaperBulletin.open(paper, 제목)  paper = 주보 data.paper = { dir:"bulletins/…", files:[ paper.json 의 files 그대로 ] }
   - PaperBulletin.open(paper, 제목, more)  more 가 있으면 아래에 「말씀 자료 보기」 단추가 늘 보이고, 누르면 more() (2027-01-02)
   - PaperBulletin.hide()/show()/isOpen()  다른 창을 보는 동안 잠깐 가렸다가 보던 자리 그대로 되살린다
   - PaperBulletin.openFile(경로)     비공개 자리의 PDF 원본을 새 창으로
   - 주소를 받는 곳은 sign() 하나뿐이다. */
window.PaperBulletin = (function () {
  var BUCKET = "private_files", LIFE = 600, memo = {};
  var v, s, P = [], cur = 0, phone, D, title, lock, run = 0;

  function token() {
    try {
      var ref = new URL(window.SUPABASE_URL).hostname.split(".")[0], o = JSON.parse(sessionStorage.getItem("sb-" + ref + "-auth-token") || "null"), x = o && (o.currentSession || o);
      return (x && x.access_token) || "";
    } catch (e) { return ""; }
  }
  // 비공개 경로들 → 10분짜리 주소들 (받은 주소는 8분 동안 다시 묻지 않는다)
  function sign(paths) {
    var now = Date.now(), base = (window.SUPABASE_URL || "").replace(/\/$/, "") + "/storage/v1", t = token();
    var ask = paths.filter(function (p) { return !(memo[p] && memo[p].end > now); });
    if (paths.some(function (p) { return !/^bulletins\/[\w.\-\/]+$/.test(p) || p.indexOf("..") >= 0; })) return Promise.reject(new Error("path"));
    if (!t) return Promise.reject(new Error("login"));
    return (ask.length ? fetch(base + "/object/sign/" + BUCKET, {
      method: "POST", headers: { apikey: window.SUPABASE_ANON_KEY, Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: LIFE, paths: ask })
    }).then(function (r) { if (!r.ok) throw new Error(r.status === 401 ? "login" : "sign"); return r.json(); }).then(function (a) {
      a.forEach(function (x) { var u = x.signedURL || x.signedUrl; if (u && !x.error) memo[x.path] = { url: base + u, end: Date.now() + 480000 }; });
    }) : Promise.resolve()).then(function () { return paths.map(function (p) { if (!memo[p]) throw new Error("sign"); return memo[p].url; }); });
  }
  function why(e) { return e && e.message === "login" ? "로그인이 풀렸습니다. 다시 로그인하신 뒤에 열어 주세요." : "종이 주보를 불러오지 못했습니다. 잠시 뒤에 다시 열어 주세요."; }
  function openFile(path) {
    var w = window.open("", "_blank"); if (w) w.opener = null;
    sign([path]).then(function (u) { if (w) w.location.replace(u[0]); else location.href = u[0]; }).catch(function (e) { if (w) w.close(); alert(why(e)); });
  }

  function el(h) { var d = document.createElement("div"); d.innerHTML = h; return d.firstChild; }
  function img(p) { return p.querySelector("img"); }
  function fit(p) { var r = p._r; return phone ? p.clientWidth : Math.min(p.clientWidth - 4, (p.clientHeight - 12) * r); }
  function size(p, z, cx, cy) {            // z배로, 화면의 (cx,cy) 자리를 붙들고 키운다
    var i = img(p); if (!i) return;
    var o = i.getBoundingClientRect(), b = p.getBoundingClientRect();
    if (cx == null) { cx = b.left + b.width / 2; cy = b.top + (p.scrollTop ? b.height / 2 : 0); }
    var fx = (cx - o.left) / (o.width || 1), fy = (cy - o.top) / (o.height || 1); z = Math.max(1, Math.min(4, z)); p._z = z; p.classList.toggle("z", z > 1.02);
    i.style.width = fit(p) * z + "px"; i.style.height = fit(p) * z / p._r + "px"; var n = i.getBoundingClientRect(); p.scrollLeft += n.left + fx * n.width - cx; p.scrollTop += n.top + fy * n.height - cy;
  }
  function paint() {
    v.querySelectorAll(".pb-tabs button").forEach(function (b, k) { b.setAttribute("aria-pressed", k === cur); });
    v.querySelector(".n").textContent = (cur + 1) + " / " + P.length; v.querySelector(".pv").disabled = !cur; v.querySelector(".nx").disabled = cur === P.length - 1;
    var big = v.querySelector(".pb-big"); big.textContent = !cur ? "예배 순서 보기" : (P[cur]._z || 1) > 1.02 ? "원래대로" : "글씨 크게";
    v.querySelector(".al").hidden = !cur; v.querySelector(".ar").hidden = cur >= P.length - 1;     // 첫 면엔 왼쪽, 끝 면엔 오른쪽 화살표가 없다
    v.querySelector(".pb-t").textContent = D.names[cur] || "";
    v.querySelector(".nx").hidden = !cur; v.querySelector(".pv").hidden = !cur;     // 표지에서는 「예배 순서 보기」 하나만
  }
  function go(k) { if (k < 0 || k >= P.length || k === cur) return; size(P[cur], 1); cur = k; s.scrollTo({ left: k * s.clientWidth, behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }); paint(); }
  function big() { if (!cur) return go(1); var p = P[cur], on = (p._z || 1) > 1.02; size(p, on ? 1 : 1.6); if (!on) p.scrollLeft = 0; paint(); }
  function touch(p) {
    var d0 = 0, z0 = 1, last = 0, lx = 0, sx = 0, sy = 0, m = null;
    function dist(t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); }
    p.addEventListener("touchstart", function (e) { if (e.touches.length === 2) { d0 = dist(e.touches); z0 = p._z || 1; e.preventDefault(); } else { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: false });
    p.addEventListener("touchmove", function (e) { if (e.touches.length === 2 && d0) { e.preventDefault(); var t = e.touches; size(p, z0 * dist(t) / d0, (t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2); } }, { passive: false });
    p.addEventListener("touchend", function (e) {
      if (d0) { if (e.touches.length < 2) { d0 = 0; last = 0; paint(); } return; }
      var c = e.changedTouches[0], n = Date.now();
      if (Math.abs(c.clientX - sx) > 12 || Math.abs(c.clientY - sy) > 12) { last = 0; return; }     // 민 것은 두드린 것이 아니다
      if (n - last < 320 && Math.abs(c.clientX - lx) < 30) { size(p, (p._z || 1) > 1.02 ? 1 : 2, c.clientX, c.clientY); paint(); last = 0; } else { last = n; lx = c.clientX; }
    });
    p.addEventListener("pointerdown", function (e) { if (e.pointerType === "mouse" && !e.button) { m = [e.clientX, e.clientY, p.scrollLeft, p.scrollTop]; p.setPointerCapture(e.pointerId); e.preventDefault(); } });
    p.addEventListener("pointermove", function (e) { if (m) { p.scrollLeft = m[2] - e.clientX + m[0]; p.scrollTop = m[3] - e.clientY + m[1]; } });
    ["pointerup", "pointercancel"].forEach(function (n) { p.addEventListener(n, function () { m = null; }); });
  }
  function key(e) {
    if (!v || off()) return; var am = document.getElementById("authModal"); if (am && !am.hidden) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); e.stopPropagation(); go(cur + (e.key === "ArrowRight" ? 1 : -1)); }
    else if (e.key === "Tab") { var f = [].filter.call(v.querySelectorAll("button"), function (b) { return b.offsetWidth && !b.disabled && !b.hidden; }), k = f.indexOf(document.activeElement); e.preventDefault(); f[(k + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
  }
  function re() { var w = matchMedia("(max-width:900px)").matches; if (w !== phone) fill(); else { P.forEach(function (p) { size(p, p._z || 1); }); s.scrollLeft = cur * s.clientWidth; } }
  function fill() {                         // 화면 너비에 맞는 그림(면 또는 칸)으로 채운다
    var me = ++run; phone = matchMedia("(max-width:900px)").matches; cur = 0;
    var F = D.files.filter(function (f) { return f.kind === (phone ? "cell" : "side"); });
    D.names = F.map(function (f) { return f.title; });
    s.innerHTML = ""; P = F.map(function (f) { var p = el('<div class="pb-p"><p class="pb-m">종이 주보를 불러오는 중입니다…</p></div>'); p._r = f.w / f.h; s.appendChild(p); touch(p); return p; }); s.scrollLeft = 0;
    var tb = v.querySelector(".pb-tabs"); tb.innerHTML = ""; F.forEach(function (f, k) { var b = document.createElement("button"); b.type = "button"; b.textContent = f.title; b.onclick = function () { go(k); }; tb.appendChild(b); });
    paint();
    sign(F.map(function (f) { return D.dir.replace(/\/$/, "") + "/" + f.name; })).then(function (u) {
      if (!v || me !== run) return;
      P.forEach(function (p, k) { var i = new Image(); i.draggable = false; i.alt = "종이 주보 " + (k + 1) + ": " + F[k].title; i.onerror = function () { p.innerHTML = '<p class="pb-m">' + why() + "</p>"; }; i.src = u[k]; p.innerHTML = ""; p.appendChild(i); size(p, 1); });
    }).catch(function (e) { if (v && me === run) P.forEach(function (p) { p.innerHTML = '<p class="pb-m">' + why(e) + "</p>"; }); });
  }
  function closeDom() {
    if (!v) return; run++; v.remove(); v = null; P = []; removeEventListener("keydown", key, true); removeEventListener("resize", re);
    if (lock) document.documentElement.classList.remove("pop-open");
  }
  function close() { if (v && !(window.ModalNav && window.ModalNav.close())) closeDom(); }      // 휴대폰 '뒤로 가기'도 종이 주보만 닫는다
  function off() { return !!v && v.classList.contains("pb-off"); }
  function hide() { if (v) { v.classList.add("pb-off"); document.documentElement.classList.remove("pop-open"); } }
  function show() { if (off()) { v.classList.remove("pb-off"); document.documentElement.classList.add("pop-open"); var m = v.querySelector(".pb-more button"); if (m) m.focus({ preventScroll: true }); } }
  function open(paper, t, more) {
    if (v || !paper || !paper.dir || !Array.isArray(paper.files)) return; D = { dir: paper.dir, files: paper.files, names: [] }; title = t || "종이 주보";
    v = el('<div class="pb-v" role="dialog" aria-modal="true" aria-label="종이 주보"><div class="pb-h"><h3></h3><div class="pb-tabs"></div>' +
      '<span><div class="pb-z"><button type="button" class="zo">－ 작게</button><button type="button" class="zi">＋ 크게</button></div><button type="button" class="pb-x" aria-label="닫기">×</button></span></div><div class="pb-stage"><button type="button" class="pb-a al" aria-label="앞 면으로">‹</button><div class="pb-t" aria-live="polite"></div><div class="pb-s"></div><button type="button" class="pb-a ar" aria-label="다음 면으로">›</button></div>' +
      (more ? '<div class="pb-more"><button type="button">말씀 자료 보기</button></div>' : "") +
      '<div class="pb-f"><button type="button" class="pv">‹ 앞</button><div class="n"></div><button type="button" class="pb-big"></button><button type="button" class="nx">다음 ›</button></div></div>');
    v.querySelector("h3").textContent = title; s = v.querySelector(".pb-s"); document.body.appendChild(v);
    lock = !document.documentElement.classList.contains("pop-open"); document.documentElement.classList.add("pop-open");
    v.querySelector(".pb-x").onclick = close; v.querySelector(".pb-big").onclick = big;
    v.querySelector(".zi").onclick = function () { size(P[cur], (P[cur]._z || 1) * 1.3); }; v.querySelector(".zo").onclick = function () { size(P[cur], (P[cur]._z || 1) / 1.3); };
    if (more) v.querySelector(".pb-more button").onclick = function () { more(); };
    v.querySelector(".al").onclick = function () { go(cur - 1); }; v.querySelector(".ar").onclick = function () { go(cur + 1); };
    v.querySelector(".pv").onclick = function () { go(cur - 1); }; v.querySelector(".nx").onclick = function () { go(cur + 1); };
    var w; s.addEventListener("scroll", function () { if (!phone) return; clearTimeout(w); w = setTimeout(function () { if (!v) return; var k = Math.round(s.scrollLeft / s.clientWidth); if (k !== cur && P[k]) { size(P[cur], 1); cur = k; paint(); } }, 90); });
    addEventListener("keydown", key, true); addEventListener("resize", re); fill(); v.querySelector(".pb-x").focus();
    if (window.ModalNav) window.ModalNav.open(closeDom);
  }
  return { open: open, openFile: openFile, hide: hide, show: show, isOpen: function () { return !!v; } };
})();
