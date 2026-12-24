/* 성탄 인사 팝업 (2026-12-24 목사님: "25일이 지나 26일이 되면 자동으로 내리게") — 첫 화면, 세로 4:5 그림.
   한국 시각 2026-12-26 00:00 부터는 저절로 뜨지 않고, 그때 열려 있던 것도 닫힌다(보는 기기의 시간대와 상관없음).
   기존 연말 일정·소요리문답 팝업은 그대로 둔다(12/24 목사님). 컴퓨터는 셋이 나란히, 휴대폰은 성탄 인사를 닫으면 이어서. 한 번 접속할 때 한 번만 뜬다.
   ★ index.html 에서 두 팝업보다 먼저 있어야 한다. */
(function () {
  var END = Date.UTC(2026, 11, 25, 15, 0, 0), KEY = "nojin_xmas2026", today = new Date().toLocaleDateString("ko-KR");
  if (Date.now() >= END) return;
  try { if (localStorage.getItem(KEY) === today || sessionStorage.getItem(KEY)) return; } catch (_) {}
  window.NJ_XMAS_OPEN = true;
  var css = ".xm-ov{position:fixed;inset:0;z-index:10040;background:rgba(6,16,30,.6);display:flex;align-items:center;justify-content:center;padding:14px}" +
    ".xm-card{position:relative;width:min(400px,100%,calc((100vh - 90px)*.8));border-radius:16px;overflow:hidden;background:#0d2a45;box-shadow:0 18px 50px rgba(0,0,0,.45);font-family:'Noto Sans KR',sans-serif}" +
    ".xm-card img{display:block;width:100%;height:auto;aspect-ratio:4/5}" +
    ".xm-x{position:absolute;top:8px;right:8px;width:38px;height:38px;border:0;border-radius:50%;background:rgba(6,16,30,.55);color:#fff;font-size:22px;line-height:1;cursor:pointer}" +
    ".xm-foot{display:flex;justify-content:space-between;align-items:center;padding:8px 14px;background:#0d2a45;color:#fdf3dc;font-size:14px}" +
    ".xm-foot label{display:flex;gap:7px;align-items:center;min-height:36px;cursor:pointer}" +
    ".xm-foot button{border:0;border-radius:18px;padding:8px 18px;background:#f3d9a0;color:#0d2a45;font:inherit;font-weight:700;cursor:pointer}" +
    "@media (min-width:1025px){.xm-ov{inset:auto 24px 24px auto;padding:0;background:none;display:block}.xm-card{width:min(360px,calc((100vh - 170px)*.8))}}" +
    "@media (min-width:1200px){.xm-ov.xm-l1{right:388px}.xm-ov.xm-l2{right:762px}}";
  function show() {
    if (Date.now() >= END) { window.NJ_XMAS_OPEN = false; return; }
    var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    var ov = document.createElement("div"); ov.className = "xm-ov";
    ov.innerHTML = '<div class="xm-card" role="dialog" aria-label="성탄 인사"><img src="images/popup/christmas-2026.webp?v=1" width="1080" height="1350" alt="MERRY CHRISTMAS. 구주가 나셨습니다. 오늘 다윗의 동네에 너희를 위하여 구주가 나셨으니 곧 그리스도 주시니라 (누가복음 2:11). 하나님이 약속하신 그분이 우리에게 오셨습니다. 이 큰 기쁨이 가정마다 가득하기를 축복합니다. 노진교회 담임목사 손병민 드림">' +
      '<button type="button" class="xm-x" aria-label="닫기">×</button><div class="xm-foot"><label><input type="checkbox"> 오늘 하루 보지 않기</label><button type="button" class="xm-close">닫기</button></div></div>';
    ov.addEventListener("click", function (e) {
      if (e.target !== ov && !e.target.matches(".xm-x,.xm-close")) return;
      try { if (ov.querySelector("input").checked) localStorage.setItem(KEY, today); } catch (_) {}
      ov.remove(); window.NJ_XMAS_OPEN = false;
    });
    document.body.appendChild(ov);
    // 컴퓨터: 다른 팝업이 떠 있는 만큼 왼쪽으로 비켜선다(소요리문답은 늘 연말 일정 왼쪽)
    function place() { var y = document.querySelector(".ye-ov"), c = document.querySelector(".ct-ov"); ov.className = "xm-ov" + (c && c.classList.contains("ct-side") ? " xm-l2" : c || y ? " xm-l1" : ""); }
    place(); var pt = setInterval(function () { if (!ov.isConnected) return clearInterval(pt); place(); }, 250);
    try { sessionStorage.setItem(KEY, "1"); } catch (_) {}
    var t = setInterval(function () { if (Date.now() >= END) { ov.remove(); window.NJ_XMAS_OPEN = false; clearInterval(t); } }, 20000);
  }
  // 처음 온 분 환영 창이 떠 있으면 닫힌 뒤에
  (function wait(n) {
    var busy = [].some.call(document.querySelectorAll('[role="dialog"]:not(.ye-card):not(.ct-card), .welcome-ov, .site-welcome'), function (e) { return e.offsetParent !== null; });
    if (n < 3 || busy) return setTimeout(function () { wait(n + 1); }, 500);
    show();
  })(0);
})();
