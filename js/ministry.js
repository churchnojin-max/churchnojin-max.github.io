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
