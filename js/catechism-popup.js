/* 소요리문답 교육 팝업 (2026-12-23 목사님) — 첫 화면, 가로 3 : 세로 4. 그림은 images/popup/catechism-2027.svg
   (만드는 도구: D:\클코저장소\소요리문답_팝업\팝업만들기.py). 컴퓨터는 연말 일정 팝업 옆에, 휴대폰은 그 팝업을 닫은 뒤에 뜬다. */
(function () {
  // 성탄 인사(12/24~25): 컴퓨터는 나란히, 휴대폰은 그것을 닫은 뒤에
  function xmas() { return !!window.NJ_XMAS_OPEN && !window.matchMedia('(min-width:1025px)').matches; }
  var KEY = "nojin_catechism_hide", today = new Date().toLocaleDateString("ko-KR"), wide = window.matchMedia("(min-width:1025px)");
  function hid(k) { try { return localStorage.getItem(k) === today; } catch (_) { return false; } }
  if (hid(KEY)) return;
  var css = ".ct-ov{position:fixed;inset:0;z-index:10039;background:rgba(10,20,14,.55);display:flex;align-items:center;justify-content:center;padding:14px}" +
    ".ct-card{position:relative;width:min(380px,100%,calc((100vh - 90px)*.75));border-radius:16px;overflow:hidden;background:#FFFDF9;box-shadow:0 18px 50px rgba(0,0,0,.35);font-family:'Noto Sans KR',sans-serif}" +
    ".ct-pic{position:relative;aspect-ratio:3/4}.ct-pic img{display:block;width:100%;height:100%}" +
    ".ct-go{position:absolute;left:30%;top:87%;width:40%;height:6.4%;border-radius:40px}.ct-go:focus-visible{outline:3px solid #C9682F;outline-offset:2px}" +
    ".ct-x{position:absolute;top:8px;right:8px;z-index:2;width:38px;height:38px;border:0;border-radius:50%;background:#FBF1E6;color:#5A4638;font-size:22px;line-height:1;cursor:pointer}" +
    ".ct-foot{display:flex;justify-content:space-between;align-items:center;padding:8px 14px;background:#5A4638;color:#FFFDF9;font-size:14px}" +
    ".ct-foot label{display:flex;gap:7px;align-items:center;min-height:36px;cursor:pointer}" +
    ".ct-foot button{border:0;border-radius:18px;padding:8px 18px;background:#FFFDF9;color:#5A4638;font:inherit;font-weight:700;cursor:pointer}" +
    "@media (max-width:1024px){.ct-ov.ct-side{z-index:10041;background:rgba(10,20,14,.25);align-items:flex-end;padding-bottom:36px}}" +
    "@media (min-width:1025px){.ct-ov{inset:auto 24px 24px auto;padding:0;background:none;display:block}.ct-ov.ct-side{right:388px}.ct-card{width:min(350px,calc((100vh - 160px)*.75))}}";
  function show() {
    var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    var ov = document.createElement("div");
    ov.className = "ct-ov" + (document.querySelector(".ye-ov") ? " ct-side" : "");
    ov.innerHTML = '<div class="ct-card" role="dialog" aria-label="소요리문답 교육 안내"><button type="button" class="ct-x" aria-label="닫기">×</button>' +
      '<div class="ct-pic"><img src="images/popup/catechism-2027.svg?v=2" alt="소요리문답 교육. 과정 총 2년. 기간 2027년 1월 3일부터 2028년 12월 말까지. 시간 주일 오후 2시. 장소 노진교회당. 우리 교인은 신청 없이 오시면 됩니다. 다른 교회 교인은 먼저 신청, 교재값은 따로입니다. 인원이 차면 마감됩니다.">' +
      '<a class="ct-go" href="catechism.html" aria-label="신청하기"></a></div>' +
      '<div class="ct-foot"><label><input type="checkbox"> 오늘 하루 보지 않기</label><button type="button" class="ct-close">닫기</button></div></div>';
    ov.addEventListener("click", function (e) {
      if (e.target !== ov && !e.target.matches(".ct-x,.ct-close")) return;
      try { if (ov.querySelector("input").checked) localStorage.setItem(KEY, today); } catch (_) {}
      ov.remove();
    });
    document.body.appendChild(ov);
  }
  var seen = hid("nojin_yearend_hide") || !document.querySelector('script[src*="yearend-popup"]');
  (function wait() {
    var ye = document.querySelector(".ye-ov"); if (ye) seen = true;
    var busy = [].some.call(document.querySelectorAll('[role="dialog"]:not(.ye-card):not(.xm-card), .welcome-ov, .site-welcome'), function (e) { return e.offsetParent !== null; });
    if (!seen || busy || xmas()) return setTimeout(wait, 500);
    show();
  })();
})();
