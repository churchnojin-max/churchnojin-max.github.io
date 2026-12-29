/* 연말·새해 사역 일정 팝업 (2026-12-19 목사님 승인) — 첫 화면에서만. 끝나는 날 없음 — 특별새벽기도회 때 목사님이 다른 팝업으로 바꾸심(12/19).
   배경: 성탄·새해 현수막 최종 시안 I8. 일정은 12/20 주보 광고. '오늘 하루 보지 않기'는 이 기기에만. */
(function () {
  if (Date.now() >= Date.UTC(2026, 11, 31, 15)) return;
  // 성탄 인사(12/24~25): 컴퓨터는 나란히, 휴대폰은 그것을 닫은 뒤에
  function xmas() { return !!window.NJ_XMAS_OPEN && !window.matchMedia('(min-width:1025px)').matches; }
  var KEY = "nojin_yearend_hide";
  var today = new Date().toLocaleDateString("ko-KR");
  try { if (localStorage.getItem(KEY) === today) return; } catch (_) {}

  var css = "" +
    ".ye-ov{position:fixed;inset:0;z-index:10040;background:rgba(10,20,14,.55);display:flex;align-items:center;justify-content:center;padding:14px;overflow:auto}" +
    ".ye-card{position:relative;width:380px;max-width:100%;max-height:96vh;overflow:auto;border-radius:18px;box-shadow:0 20px 60px rgba(0,0,0,.5);background:#0f2a17 url(images/popup/yearend-2026.webp) center top/100% auto no-repeat;color:#f6f1e1;font-family:'Noto Sans KR','Pretendard',sans-serif;text-align:left}" +
    ".ye-top{height:300px}" +
    ".ye-x{position:absolute;top:10px;right:12px;z-index:2;width:36px;height:36px;border-radius:50%;border:0;background:rgba(0,0,0,.3);color:#f6f1e1;font-size:22px;line-height:1;cursor:pointer}" +
    ".ye-body{position:relative;margin:0 16px;padding:26px 18px 16px;border-radius:14px;background:linear-gradient(#fffaf0,#f7efdc);border:2px solid #c9a24f;box-shadow:0 0 0 4px rgba(255,250,235,.25),0 8px 24px rgba(0,0,0,.35);color:#2b2b22}" +
    ".ye-body:before{content:'';position:absolute;inset:5px;border:1px dashed rgba(178,34,34,.35);border-radius:10px;pointer-events:none}" +
    ".ye-holly{position:absolute;top:-22px;left:50%;transform:translateX(-50%);font-size:30px;filter:drop-shadow(0 2px 2px rgba(0,0,0,.3))}" +
    ".ye-snow{position:absolute;top:-20px;color:#fff;opacity:.85;pointer-events:none;animation:yeFall linear infinite}" +
    "@keyframes yeFall{from{transform:translateY(-20px)}to{transform:translateY(1000px)}}" +
    ".ye-body h2{margin:0 0 4px;font-family:'Gowun Batang',serif;font-size:1.32rem;color:#9e1b1b;text-align:center}" +
    ".ye-sub{text-align:center;font-size:.8rem;color:#6b6450;margin-bottom:14px}" +
    ".ye-row{display:flex;gap:10px;padding:9px 0;border-top:1px solid rgba(160,120,50,.25)}" +
    ".ye-row:first-of-type{border-top:0}" +
    ".ye-d{flex:0 0 116px;white-space:nowrap;font-family:'Gowun Batang',serif;font-weight:700;color:#1f5a32;font-size:.88rem;line-height:1.6}" +
    ".ye-d small{display:block;white-space:normal;font-family:'Noto Sans KR',sans-serif;font-weight:400;color:#6b6450;font-size:.72rem;white-space:nowrap}" +
    ".ye-t{font-size:.93rem;line-height:1.45}.ye-t small{display:block;color:#6b6450;font-size:.78rem}" +
    ".ye-note{margin-top:14px;border-radius:10px;background:#fff;border:1px solid #e3c98c;overflow:hidden}" +
    ".ye-note-h{display:flex;align-items:center;gap:6px;padding:8px 12px;background:#9e1b1b;color:#fff8e6;font-weight:700;font-size:.86rem}" +
    ".ye-note-b{padding:9px 12px;font-size:.84rem;line-height:1.6;color:#3a3a30}" +
    ".ye-note-b p{margin:0;display:flex;gap:8px}.ye-note-b p+p{margin-top:4px}" +
    ".ye-note-b span{flex:0 0 70px;white-space:nowrap;color:#1f5a32;font-weight:700}" +
    ".ye-foot{display:flex;justify-content:space-between;align-items:center;padding:14px 18px 16px;font-size:.84rem}" +
    ".ye-foot label{color:#e8e0c6;cursor:pointer;display:flex;align-items:center;gap:6px}" +
    "@media (min-width:1025px){.ye-ov{inset:auto;right:24px;bottom:24px;top:auto;left:auto;padding:0;background:none;display:block;overflow:visible}.ye-card{width:340px;max-height:calc(100vh - 110px)}.ye-top{height:270px}}" +
    ".ye-foot button{border:0;border-radius:20px;padding:9px 20px;background:#d6ba78;color:#1a2f1e;font-weight:700;cursor:pointer}";

  function row(d, t, s) {
    return '<div class="ye-row"><div class="ye-d">' + d + '</div><div class="ye-t">' + t + (s ? '<small>' + s + '</small>' : '') + '</div></div>';
  }
  var snow = [[8,10,14,2],[22,14,18,9],[40,9,12,5],[63,12,16,1],[78,10,13,7],[90,15,20,12],[52,8,11,3]].map(function (a) {
    return '<span class="ye-snow" style="left:' + a[0] + '%;font-size:' + a[1] + 'px;animation-duration:' + a[2] + 's;animation-delay:-' + a[3] + 's">❄</span>';
  }).join("");

  function show() {
    if (document.querySelector(".ye-ov")) return;
    var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    var ov = document.createElement("div");
    ov.className = "ye-ov";
    ov.innerHTML = '<div class="ye-card" role="dialog" aria-label="연말·새해 사역 일정">' + snow +
      '<button class="ye-x" aria-label="닫기">×</button><div class="ye-top"></div>' +
      '<div class="ye-body"><div class="ye-holly">🎄</div><h2>✦ 연말·새해 사역 일정 ✦</h2><div class="ye-sub">대한예수교장로회 노진교회</div>' +
      row("12/31(목)", "송구영신 예배", "오후 11시 · 기도카드 지참") +
      row("1/3(주일)", "제직회") +
      row("1/4(월)~8(금)", "여전도회 특별새벽기도회", "오전 5시 30분") +
      row("1/10(주일)", "예산공동의회", "오전예배 후") +
      row("1/11(월)~15(금)", "새해 말씀사경회", "저녁 8시") +
      '<div class="ye-note"><div class="ye-note-h">🎁 연말정산용 기부금영수증</div><div class="ye-note-b">' +
      '<p><span>올해</span>재정부로 신청</p>' +
      '<p><span>2027년~</span>홈페이지에서 직접 신청</p></div></div>' +
      '</div><div class="ye-foot"><label><input type="checkbox" class="ye-today"> 오늘 하루 보지 않기</label><button type="button" class="ye-close">닫기</button></div></div>';
    function close() {
      try { if (ov.querySelector(".ye-today").checked) localStorage.setItem(KEY, today); } catch (_) {}
      ov.remove();
    }
    ov.addEventListener("click", function (e) {
      if (e.target === ov || e.target.classList.contains("ye-x") || e.target.classList.contains("ye-close")) close();
    });
    document.body.appendChild(ov);
  }
  // 처음 온 분 환영 창이나 다른 창이 떠 있으면 닫힌 뒤에 띄운다
  function wait(n) {
    var busy = [].some.call(document.querySelectorAll('[role="dialog"]:not(.ye-card):not(.xm-card), .welcome-ov, .site-welcome'), function (e) { return e.offsetParent !== null; });
    if (xmas() || (busy && n < 60)) return setTimeout(function () { wait(n + 1); }, 1000);
    show();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(function () { wait(0); }, 1200); });
  else setTimeout(function () { wait(0); }, 1200);
})();
/* 연말·새해 사역 일정 팝업 (2026-12-19 목사님 승인) — 첫 화면에서만. 끝나는 날 없음 — 특별새벽기도회 때 목사님이 다른 팝업으로 바꾸심(12/19).
   배경: 성탄·새해 현수막 최종 시안 I8. 일정은 12/20 주보 광고. '오늘 하루 보지 않기'는 이 기기에만. */
(function () {
  if (!(Date.now() >= Date.UTC(2026, 11, 31, 15))) return;
  // 성탄 인사(12/24~25): 컴퓨터는 나란히, 휴대폰은 그것을 닫은 뒤에
  function xmas() { return !!window.NJ_XMAS_OPEN && !window.matchMedia('(min-width:1025px)').matches; }
  var KEY = "nojin_yearend_hide";
  var today = new Date().toLocaleDateString("ko-KR");
  try { if (localStorage.getItem(KEY) === today) return; } catch (_) {}

  var css = "" +
    ".ye-ov{position:fixed;inset:0;z-index:10040;background:rgba(10,20,14,.55);display:flex;align-items:center;justify-content:center;padding:14px;overflow:auto}" +
    ".ye-card{position:relative;width:380px;max-width:100%;max-height:96vh;overflow:auto;border-radius:18px;box-shadow:0 20px 60px rgba(0,0,0,.5);background:#1A3A2F url(images/popup/newyear-2027-a.webp) center top/100% auto no-repeat;color:#f6f1e1;font-family:'Noto Sans KR','Pretendard',sans-serif;text-align:left}" +
    ".ye-top{height:222px;padding-top:40px;text-align:center;color:#1A3A2F;font-family:'Gowun Batang',serif;font-weight:700;text-shadow:0 0 14px rgba(255,255,255,.85),0 0 4px rgba(255,255,255,.85);box-sizing:border-box}.ye-top b{display:block;font-size:3.3rem;line-height:1;letter-spacing:.06em}.ye-top span{display:block;margin-top:12px;font-size:1.12rem;line-height:1.5}" +
    ".ye-x{position:absolute;top:10px;right:12px;z-index:2;width:36px;height:36px;border-radius:50%;border:0;background:rgba(26,58,47,.75);color:#fff;font-size:22px;line-height:1;cursor:pointer}" +
    ".ye-body{position:relative;margin:0 16px;padding:26px 18px 16px;border-radius:14px;background:linear-gradient(#fffaf0,#f7efdc);border:2px solid #c9a24f;box-shadow:0 0 0 4px rgba(255,250,235,.25),0 8px 24px rgba(0,0,0,.35);color:#2b2b22}" +
    ".ye-body:before{content:'';position:absolute;inset:5px;border:1px dashed rgba(191,160,108,.6);border-radius:10px;pointer-events:none}" +
    ".ye-holly{position:absolute;top:-22px;left:50%;transform:translateX(-50%);font-size:30px;filter:drop-shadow(0 2px 2px rgba(0,0,0,.3))}" +
    ".ye-snow{position:absolute;top:-20px;color:#fff;opacity:.85;pointer-events:none;animation:yeFall linear infinite}" +
    "@keyframes yeFall{from{transform:translateY(-20px)}to{transform:translateY(1000px)}}" +
    ".ye-body h2{margin:0 0 4px;font-family:'Gowun Batang',serif;font-size:1.32rem;color:#1A3A2F;text-align:center}" +
    ".ye-sub{text-align:center;font-size:.8rem;color:#6b6450;margin-bottom:14px}" +
    ".ye-row{display:flex;gap:10px;padding:9px 0;border-top:1px solid rgba(160,120,50,.25)}" +
    ".ye-row:first-of-type{border-top:0}" +
    ".ye-d{flex:0 0 116px;white-space:nowrap;font-family:'Gowun Batang',serif;font-weight:700;color:#1f5a32;font-size:.88rem;line-height:1.6}" +
    ".ye-d small{display:block;white-space:normal;font-family:'Noto Sans KR',sans-serif;font-weight:400;color:#6b6450;font-size:.72rem;white-space:nowrap}" +
    ".ye-t{font-size:.93rem;line-height:1.45}.ye-t small{display:block;color:#6b6450;font-size:.78rem}" +
    ".ye-note{margin-top:14px;border-radius:10px;background:#fff;border:1px solid #e3c98c;overflow:hidden}" +
    ".ye-note-h{display:flex;align-items:center;gap:6px;padding:8px 12px;background:#1A3A2F;color:#F6F4EB;font-weight:700;font-size:.86rem}" +
    ".ye-note-b{padding:9px 12px;font-size:.84rem;line-height:1.6;color:#3a3a30}" +
    ".ye-note-b p{margin:0;display:flex;gap:8px}.ye-note-b p+p{margin-top:4px}" +
    ".ye-note-b span{flex:0 0 70px;white-space:nowrap;color:#1f5a32;font-weight:700}" +
    ".ye-foot{display:flex;justify-content:space-between;align-items:center;padding:14px 18px 16px;font-size:.84rem}" +
    ".ye-foot label{color:#e8e0c6;cursor:pointer;display:flex;align-items:center;gap:6px}" +
    "@media (min-width:1025px){.ye-ov{inset:auto;right:24px;bottom:24px;top:auto;left:auto;padding:0;background:none;display:block;overflow:visible}.ye-card{width:340px;max-height:calc(100vh - 110px)}.ye-top{height:202px;padding-top:32px}}" +
    ".ye-foot button{border:0;border-radius:20px;padding:9px 20px;background:#d6ba78;color:#1a2f1e;font-weight:700;cursor:pointer}";

  function row(d, t, s) {
    return '<div class="ye-row"><div class="ye-d">' + d + '</div><div class="ye-t">' + t + (s ? '<small>' + s + '</small>' : '') + '</div></div>';
  }
  var snow = "";

  function show() {
    if (document.querySelector(".ye-ov")) return;
    var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    var ov = document.createElement("div");
    ov.className = "ye-ov";
    ov.innerHTML = '<div class="ye-card" role="dialog" aria-label="새해 사역 일정">' + snow +
      '<button class="ye-x" aria-label="닫기">×</button><div class="ye-top"><b>2027</b><span>하나님의 은혜로<br>새해를 시작합니다</span></div>' +
      '<div class="ye-body"><h2>새해 사역 일정</h2><div class="ye-sub">대한예수교장로회 노진교회</div>' +
      row("1/3(주일)", "제직회") +
      row("1/4(월)~8(금)", "여전도회 특별새벽기도회", "오전 5시 30분") +
      row("1/10(주일)", "예산공동의회", "오전예배 후") +
      row("1/11(월)~15(금)", "새해 말씀사경회", "저녁 8시") +
      '<div class="ye-note"><div class="ye-note-h">연말정산용 기부금영수증</div><div class="ye-note-b">' +
      '<p>재정부로 문의 바랍니다</p></div></div>' +
      '</div><div class="ye-foot"><label><input type="checkbox" class="ye-today"> 오늘 하루 보지 않기</label><button type="button" class="ye-close">닫기</button></div></div>';
    function close() {
      try { if (ov.querySelector(".ye-today").checked) localStorage.setItem(KEY, today); } catch (_) {}
      ov.remove();
    }
    ov.addEventListener("click", function (e) {
      if (e.target === ov || e.target.classList.contains("ye-x") || e.target.classList.contains("ye-close")) close();
    });
    document.body.appendChild(ov);
  }
  // 처음 온 분 환영 창이나 다른 창이 떠 있으면 닫힌 뒤에 띄운다
  function wait(n) {
    var busy = [].some.call(document.querySelectorAll('[role="dialog"]:not(.ye-card):not(.xm-card), .welcome-ov, .site-welcome'), function (e) { return e.offsetParent !== null; });
    if (xmas() || (busy && n < 60)) return setTimeout(function () { wait(n + 1); }, 1000);
    show();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(function () { wait(0); }, 1200); });
  else setTimeout(function () { wait(0); }, 1200);
})();
