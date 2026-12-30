/* 위원회별 사역(ministry.html) — 섬기는 분 이름 채우기 (2026-12-30)
   이름은 화면 파일에 없다. 서버(church_settings 'ministry_names')에서 로그인한 성도에게만 내려온다
   (supabase/ministry_names_20261230.sql). 로그인하지 않으면 이름 자리는 숨고 안내 한 줄만 보인다. */
(function () {
  var hint = document.querySelector(".mt-hint");
  function token() {
    try {
      var ref = new URL(window.SUPABASE_URL).hostname.split(".")[0];
      var s = JSON.parse(sessionStorage.getItem("sb-" + ref + "-auth-token") || "null");
      s = s && s.currentSession ? s.currentSession : s;
      return (s && s.access_token) || "";
    } catch (e) { return ""; }
  }
  function paint(d) {
    document.querySelectorAll(".mt-name").forEach(function (el) {
      var v = el.dataset.n.split(".").reduce(function (o, k) { return o ? o[k] : null; }, d) || "";
      el.textContent = v; el.hidden = !v;
      var c = el.closest(".mt-chief"); if (c) c.hidden = !v;
    });
    // 부서마다 섬기는 분: 직책 | 이름 (자료 모양: dept.<위원회>[부서차례] = [{r:직책, n:[이름..], m:덧붙임}])
    document.querySelectorAll(".mt-who[data-d]").forEach(function (el) {
      var p = el.dataset.d.split("."), list = (d && d.dept && d.dept[p[0]] && d.dept[p[0]][p[1]]) || [];
      el.textContent = "";
      list.forEach(function (w) {
        var row = el.appendChild(document.createElement("div"));
        row.appendChild(document.createElement("dt")).textContent = w.r;
        var dd = row.appendChild(document.createElement("dd"));
        w.n.forEach(function (n) { dd.appendChild(document.createElement("span")).textContent = n; });
        if (w.m) dd.appendChild(document.createElement("small")).textContent = w.m;
      });
      el.hidden = !list.length;
    });
    // 사진: photo.<자리> = data:image… (로그인한 성도에게만 내려옴). 없으면 '사진 준비 중'
    document.querySelectorAll(".mt-photo[data-p]").forEach(function (el) {
      var src = d && d.photo && d.photo[el.dataset.p];
      el.textContent = "";
      if (typeof src === "string" && /^data:image\/(webp|jpeg|png);base64,/.test(src)) {
        var im = el.appendChild(document.createElement("img")); im.src = src; im.alt = el.dataset.alt || "";
      } else el.textContent = "사진 준비 중";
      el.hidden = !d;
    });
    document.querySelectorAll(".mt-two").forEach(function (el) { el.classList.toggle("has-chief", !!d); });
    if (hint) hint.hidden = !!d;
    var top = document.querySelector(".mt-top"); if (top) top.classList.toggle("has-names", !!(d && d.top));
  }
  var turn = 0;
  function load() {
    var t = token(), my = ++turn;
    if (!t) { paint(null); return; }
    fetch(window.SUPABASE_URL + "/rest/v1/church_settings?key=eq.ministry_names&select=data", { headers: { apikey: window.SUPABASE_ANON_KEY, Authorization: "Bearer " + t } })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) { if (my === turn) paint((rows && rows[0] && rows[0].data) || null); }, function () { if (my === turn) paint(null); });
  }
  load();
  window.addEventListener("church:auth", load);
})();
