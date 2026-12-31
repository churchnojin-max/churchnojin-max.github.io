/* 첫 화면 '실시간 예배' 칸 — 주일이 아닌 날(성탄절·송구영신예배)에만 (2026-12-24 목사님: "그날만 뜨고 지나면 사라지도록")
   날짜·시각은 js/live-status.js 의 SPECIAL 한 곳에. 방송 여부는 LiveStatus(사무실 PC 가 2분마다 유튜브 확인)가 알려 준다.
   누르면 그 자리에서 큰 창으로 예배 영상이 열린다.
   12/25 목사님: "링크 활성화해, 눈에 잘 안 띄니 깜빡깜빡" → 단추는 아침부터 눌리고(방송 전이면 기다리는 화면 → 시작하면 저절로 영상), 마치기 전까지 칸이 깜빡인다.
   12/31 목사님: 「송구영신예배 참석하기」 → 단추 이름을 「참석하기」로, 12/29 새 첫 화면(.ny-hero)에도 자리를 잡아 줌. 사역 일정 팝업의 단추도 window.SpecialLive.open 을 부른다. */
(function () {
  "use strict";
  var LS = window.LiveStatus, host = document.querySelector(".hero-headline") || document.querySelector(".ny-hero .hero-stage");
  if (!LS || !LS.special || !host) return;
  var CH = "UCYlesUmTrHecsHYmQNFYY1A", MIN = 60000, card = null, st = { live: false }, wasLive = false, key = "", refresh = null;
  var css = ".sl-card{display:flex;align-items:center;gap:14px;width:min(520px,100%);margin:0 auto 14px;padding:12px 12px 12px 20px;border-radius:16px;background:#FFFDF8;color:#1A3A2F;box-shadow:0 10px 30px rgba(0,0,0,.35);text-align:left;box-sizing:border-box;font-family:'Noto Sans KR',sans-serif}" +
    ".sl-tx{flex:1;min-width:0;line-height:1.4;word-break:keep-all}.sl-tx b{display:block;font-size:1.12rem;font-weight:800}.sl-tx span{font-size:.92rem;color:#4a5a52}" +
    ".sl-go{flex:none;min-height:48px;padding:0 20px;border:0;border-radius:24px;background:#1A3A2F;color:#FFFDF8;font:inherit;font-weight:700;cursor:pointer}" +
    ".sl-card.on .sl-go{background:#B3261E}.sl-card.on .sl-tx span{color:#B3261E;font-weight:700}" +
    ".sl-dot{display:inline-block;width:9px;height:9px;margin-right:6px;border-radius:50%;background:#e02b20;animation:slB 1.5s infinite}@keyframes slB{50%{opacity:.25}}@media (prefers-reduced-motion:reduce){.sl-dot{animation:none}}" +
    "@media (max-width:760px){.sl-card{padding:10px 10px 10px 16px;gap:10px;margin-bottom:10px}.sl-tx b{font-size:1rem}.sl-tx span{font-size:.84rem}.sl-go{padding:0 15px;font-size:.92rem}.sl-card~.nj-hero-info{display:none}}@media (min-width:761px) and (max-height:760px){.sl-card{margin-top:16px;margin-bottom:8px}}" +
    // 새 첫 화면: 컴퓨터는 아래 줄 바로 위 왼쪽(알림창에 가리지 않는 자리), 휴대폰은 설교 칸 바로 위
    ".sl-card{cursor:pointer}.sl-card .sl-go{white-space:nowrap}.ny-hero .sl-card{position:relative;z-index:2}.ny-hero .sl-card .sl-tx b{font-size:1.3rem}.ny-hero .sl-card .sl-go{font-size:1.08rem}" +
    "@media (min-width:1025px){.ny-hero .sl-card{position:absolute;left:32px;bottom:140px;margin:0;width:min(500px,calc(100vw - 830px))}}" +
    "@media (max-width:1024px){.ny-hero .sl-card{margin:auto auto 16px;width:min(520px,calc(100% - 32px))}body#top.nj .ny-hero .sl-card~.hero-sermon-banner{margin-top:0!important}}" +
    "@media (min-width:901px) and (max-width:1024px){.ny-hero .sl-card{position:absolute;left:50%;bottom:160px;margin:0;transform:translateX(-50%);width:min(340px,34vw);z-index:3}.ny-hero .sl-more{display:none}}" +
    // 휴대폰·태블릿: 칸이 있는 동안만 큰 글씨를 조금 위로(칸이 글씨를 덮지 않게)
    "@media (max-width:760px){.sl-more{display:none}.ny-hero .sl-card{width:calc(100% - 16px)}}" +
    "@media (max-width:900px){html:not(.sl-on) .ny-hero:has(.sl-card) .lt{--v:min(calc(88vw/var(--last)),calc((100vh - 490px)/(2.6*var(--hh))));top:calc(50vh - 152px)}}@media (min-width:600px) and (max-width:900px){html:not(.sl-on) .ny-hero:has(.sl-card) .lt{--v:min(calc(80vw/var(--last)),calc((100vh - 620px)/(2.6*var(--hh))))}}" +
    // 방송 중에만 팝업보다 위에 뜨는 띠(12/31 목사님) — 늦게 들어온 분이 팝업을 닫지 않고도 바로 들어가게. 팝업은 그대로 두고 띠 아래로만 내린다.
    ".sl-bar{position:fixed;left:0;right:0;top:0;z-index:10050;display:flex;align-items:center;justify-content:center;gap:14px;width:100%;height:54px;padding:0 12px;border:0;background:#B3261E;color:#fff;font:700 1.12rem 'Noto Sans KR',sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.35);cursor:pointer;box-sizing:border-box;white-space:nowrap}.sl-bar .sl-dot{background:#fff;margin:0 8px 0 0}.sl-bar b{padding:7px 18px;border-radius:20px;background:#fff;color:#B3261E;font-weight:800}" +
    "html.sl-on #header{margin-top:54px!important}@media (max-width:1024px){html.sl-on :is(.ye-ov,.ct-ov,.xm-ov){padding-top:66px}html.sl-on .ct-ov.ct-side{padding-top:66px}html.sl-on .ye-card{max-height:calc(100vh - 80px)}}" +
    "@media (max-width:900px){html.sl-on .ny-hero .sl-card{display:none}html.sl-on body#top.nj .ny-hero .sl-card~.hero-sermon-banner{margin-top:auto!important}html.sl-on .ny-hero .lt{margin-top:26px}}" +
    "@media (min-width:901px){html.sl-on .ny-hero .lt{margin-top:46px}}" +
    "@media (min-width:1025px){html.sl-on .xm-card{width:min(50vw,calc((100vh - 140px)*.8))}}" +
    // 1.4초에 한 번 부드럽게(빛에 예민한 분도 괜찮은 빠르기)
    ".sl-card.bl{animation:slC 1.4s ease-in-out infinite}.sl-card.bl .sl-go{background:#C62828;animation:slG 1.4s ease-in-out infinite}@keyframes slC{0%,100%{background:#FFFDF8;box-shadow:0 0 0 3px #F2B632,0 10px 30px rgba(0,0,0,.35)}50%{background:#FFE9A8;box-shadow:0 0 0 7px #FFD35A,0 0 34px 10px rgba(255,205,80,.75)}}@keyframes slG{0%,100%{background:#C62828}50%{background:#8E1414}}" +
    ".sl-wt{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:12px;box-sizing:border-box;background:#1A3A2F;color:#FFFDF8;text-align:center;word-break:keep-all;line-height:1.5}.sl-wt b{font-size:clamp(1.2rem,3.4vw,2.2rem)}.sl-wt span{font-size:clamp(.92rem,1.8vw,1.25rem)}" +
    ".sl-ov{position:fixed;inset:0;z-index:10060;background:rgba(5,10,8,.9);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:14px;font-family:'Noto Sans KR',sans-serif}" +
    ".sl-fr{width:min(1100px,100%,calc((100vh - 130px)*16/9));aspect-ratio:16/9;background:#000}.sl-fr iframe{display:block;width:100%;height:100%;border:0}" +
    ".sl-ft{display:flex;gap:10px}.sl-ft a,.sl-ft button{display:flex;align-items:center;min-height:46px;padding:0 20px;border-radius:23px;border:1px solid rgba(255,255,255,.6);background:none;color:#fff;font:inherit;text-decoration:none;cursor:pointer}.sl-ft button{background:#fff;color:#1A3A2F;font-weight:700}";
  function open() {
    var s = LS.special(); if (!s) return;
    var yt = "https://www.youtube.com/channel/" + CH + "/live";
    var ov = document.createElement("div"), back = document.activeElement; ov.className = "sl-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", s.name + " 실시간");
    ov.innerHTML = '<div class="sl-fr"></div><div class="sl-ft"><a href="' + yt + '" target="_blank" rel="noopener">유튜브에서 열기</a><button type="button">닫기</button></div>';
    var fr = ov.querySelector(".sl-fr"), now = "";
    refresh = function () {
      var m = st.live ? "live" + (st.id || "") : "wait";
      if (m === now || (now.indexOf("live") === 0 && !(st.live && st.id && now === "live"))) return;   // 보던 영상은 건드리지 않는다
      now = m;
      if (!st.live) { fr.innerHTML = '<div class="sl-wt"><b>' + s.name + " " + s.when + "</b><span>아직 방송 전입니다.<br>이 창을 열어 두시면 방송이 시작될 때 저절로 나옵니다.</span></div>"; return; }
      var src = st.id ? "https://www.youtube.com/embed/" + encodeURIComponent(st.id) + "?autoplay=1&rel=0&playsinline=1" : "https://www.youtube.com/embed/live_stream?channel=" + CH + "&autoplay=1&playsinline=1";
      if (st.id) ov.querySelector("a").href = "https://www.youtube.com/watch?v=" + encodeURIComponent(st.id);
      fr.innerHTML = '<iframe src="' + src + '" title="' + s.name + ' 실시간 영상" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>';
    };
    refresh();
    function close() { refresh = null; ov.remove(); document.removeEventListener("keydown", esc); if (back && back.focus) back.focus(); }
    function esc(e) { if (e.key === "Escape") close(); }
    ov.querySelector("button").onclick = close; document.addEventListener("keydown", esc);
    document.body.appendChild(ov); ov.querySelector("button").focus();
  }
  var bar = null;
  function paintBar() {
    var s = LS.special(), on = !!(s && st.live);
    document.documentElement.classList.toggle("sl-on", on);
    if (!on) { if (bar) { bar.remove(); bar = null; } return; }
    if (bar) return;
    bar = document.createElement("button"); bar.type = "button"; bar.className = "sl-bar"; bar.setAttribute("aria-label", "지금 " + s.name + " 중, 참석하기");
    bar.innerHTML = '<span><i class="sl-dot"></i>지금 ' + s.name + ' 중</span><b>참석하기</b>';
    bar.onclick = open; document.body.appendChild(bar);
  }
  function paint() {
    var s = LS.special(), n = Date.now();
    if (!s) { if (card) { card.remove(); card = null; key = ""; } return; }
    var mode = st.live ? "live" : (wasLive && n > s.start + 30 * MIN) || n >= s.end ? "end" : n >= s.start - 30 * MIN ? "soon" : "wait";
    if (key === s.name + mode) return;
    key = s.name + mode;
    if (!card) {
      if (!document.getElementById("slCss")) { var c = document.createElement("style"); c.id = "slCss"; c.textContent = css; document.head.appendChild(c); }
      card = document.createElement("section"); card.className = "sl-card"; card.setAttribute("aria-label", "실시간 예배"); host.insertBefore(card, host.firstChild);
      card.addEventListener("click", function (e) { if (!e.target.closest("a") && key.slice(-3) !== "end") open(); });
    }
    card.className = "sl-card" + (mode === "live" ? " on" : "") + (mode === "end" ? "" : " bl");
    var tx = { live: '<i class="sl-dot"></i>지금 실시간 방송 중', soon: "곧 " + s.when + "에 시작합니다", wait: "오늘 " + s.when + '<i class="sl-more" style="font-style:normal">, 여기서 함께 드립니다</i>', end: "예배를 마쳤습니다" }[mode];
    card.innerHTML = '<div class="sl-tx"><b>' + s.name + "</b><span>" + tx + "</span></div>" +
      (mode === "live" ? '<button type="button" class="sl-go">참석하기</button>' : mode !== "end" ? '<button type="button" class="sl-go">참석하기</button>' : '<a class="sl-go" style="display:flex;align-items:center;text-decoration:none" href="https://www.youtube.com/channel/' + CH + '/streams" target="_blank" rel="noopener">다시 보기</a>');
  }
  function tick() { paint(); if (!LS.special()) { st = { live: false }; paintBar(); } if (LS.special()) LS.get().then(function (x) { st = x; if (x.live) wasLive = true; paint(); paintBar(); if (refresh) refresh(); }); }
  window.SpecialLive = { open: open };
  tick(); setInterval(tick, 30000);
})();
