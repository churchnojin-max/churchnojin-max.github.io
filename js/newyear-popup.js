/* 새해 인사 팝업 (2026-12-31 목사님: "1월 1일 00시 00분부터 1월 3일 주일 23시 59분까지 띄우고 그 시간 지나면 사라지게") — 첫 화면, 세로 그림.
   한국 시각 2027-01-01 00:00 전과 2027-01-04 00:00 부터는 뜨지 않고, 끝날 때 열려 있던 것도 닫힌다(보는 기기의 시간대와 상관없음).
   0시 전에 열어 둔 화면에는 갑자기 끼어들지 않는다 — 송구영신 실시간 예배를 보고 있을 수 있어서.
   성탄 인사(christmas-popup.js)와 같은 틀. 다른 두 팝업이 기다리는 표시(NJ_XMAS_OPEN)와 모양 이름(xm-)을 그대로 쓴다.
   컴퓨터는 왼쪽에 크게, 휴대폰은 이것을 닫으면 이어서. 한 번 접속할 때 한 번만 뜬다. ★ index.html 에서 두 팝업보다 먼저 있어야 한다.
   그림 만들기: D:\클코저장소\새해인사_2027\아홉째판_현대마을\만들기_현대마을.py */
(function () {
  var START = Date.UTC(2026, 11, 31, 15, 0, 0), END = Date.UTC(2027, 0, 3, 15, 0, 0), KEY = "nojin_newyear2027", today = new Date().toLocaleDateString("ko-KR");
  if (Date.now() < START || Date.now() >= END) return;
  try { if (localStorage.getItem(KEY) === today || sessionStorage.getItem(KEY)) return; } catch (_) {}
  window.NJ_XMAS_OPEN = true;
  var css = ".xm-ov{position:fixed;inset:0;z-index:10040;background:rgba(36,14,12,.6);display:flex;align-items:center;justify-content:center;padding:14px}" +
    ".xm-card{position:relative;width:min(400px,100%,calc((100vh - 90px)*.8));border-radius:16px;overflow:hidden;background:#3a1a1c;box-shadow:0 18px 50px rgba(0,0,0,.45);font-family:'Noto Sans KR',sans-serif}" +
    ".xm-card img{display:block;width:100%;height:auto;aspect-ratio:1080/1339}" +
    ".xm-x{position:absolute;top:8px;right:8px;width:38px;height:38px;border:0;border-radius:50%;background:rgba(36,14,12,.55);color:#fff;font-size:22px;line-height:1;cursor:pointer}" +
    ".xm-foot{display:flex;justify-content:space-between;align-items:center;padding:8px 14px;background:#3a1a1c;color:#fff3e2;font-size:14px}" +
    ".xm-foot label{display:flex;gap:7px;align-items:center;min-height:36px;cursor:pointer}" +
    ".xm-foot button{border:0;border-radius:18px;padding:8px 18px;background:#ffcf8a;color:#3a1a1c;font:inherit;font-weight:700;cursor:pointer}" +
    // 컴퓨터: 화면 왼쪽 절반쯤을 채운다(12/24 목사님: "너무 작아서 잘 안 보여, 반 정도는 가릴 정도로"). 다른 팝업은 오른쪽에 그대로
    "@media (min-width:1025px){.xm-ov{inset:auto auto 14px 14px;padding:0;background:none;display:block;z-index:10041}.xm-card{width:min(50vw,calc((100vh - 82px)*.8))}.xm-foot{font-size:16px}.xm-x{width:46px;height:46px;font-size:28px}}";
  function show() {
    if (Date.now() >= END) { window.NJ_XMAS_OPEN = false; return; }
    var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    var ov = document.createElement("div"); ov.className = "xm-ov";
    ov.innerHTML = '<div class="xm-card" role="dialog" aria-label="새해 인사"><img src="images/popup/newyear-greeting-2027.webp?v=3" width="1080" height="1339" alt="빛 가운데 거하는 복된 새해 되세요. 빛을 우리 마음에 비추셨느니라 (고린도후서 4:6). 노진교회 담임목사 손병민">' +
      '<button type="button" class="xm-x" aria-label="닫기">×</button><div class="xm-foot"><label><input type="checkbox"> 오늘 하루 보지 않기</label><button type="button" class="xm-close">닫기</button></div></div>';
    ov.addEventListener("click", function (e) {
      if (e.target !== ov && !e.target.matches(".xm-x,.xm-close")) return;
      try { if (ov.querySelector("input").checked) localStorage.setItem(KEY, today); } catch (_) {}
      ov.remove(); window.NJ_XMAS_OPEN = false;
    });
    document.body.appendChild(ov);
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
