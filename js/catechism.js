/* 소요리문답 교육 신청 (2026-12-23 목사님). 신청은 누구나, 명단은 담임목사만(서버 supabase/catechism_apply_20261223.sql·20261226.sql 이 막는다). */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); }, form = $("ctForm"), msg = $("ctMsg");
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function rpc(fn, body) {
    return fetch(window.SUPABASE_URL + "/rest/v1/rpc/" + fn, { method: "POST", headers: { apikey: window.SUPABASE_ANON_KEY, Authorization: "Bearer " + window.SUPABASE_ANON_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(/[가-힣]/.test(j.message || "") ? j.message : "신청을 보내지 못했습니다. 잠시 뒤에 다시 해 주세요."); return j; }); });
  }
  function done(t, s) { form.innerHTML = '<div class="ct-done"><h2>' + t + "</h2><p>" + s + "</p></div>"; }
  rpc("catechism_open").then(function (o) { if (o === false) done("신청이 마감되었습니다", "인원이 차서 더 받지 못합니다. 관심 가져 주셔서 고맙습니다."); }).catch(function () {});
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var b = form.querySelector("button"), f = form.elements; msg.textContent = "";
    if (f.homepage.value) return;                                  // 사람 눈에 안 보이는 칸 — 로봇만 채운다
    b.disabled = true; b.textContent = "보내는 중…";
    rpc("catechism_submit", { p_name: f.name.value, p_phone: f.phone.value, p_church: f.church.value, p_office: f.office.value, p_addr: f.addr.value, p_pastor: f.pastor.value, p_agree: f.agree.checked })
      .then(function () { done("신청되었습니다", "교회 전화(070-4355-1598)로 확인 전화를 드리겠습니다. 첫 시간은 2027년 1월 3일 주일 오후 2시입니다."); form.scrollIntoView({ block: "center" }); })
      .catch(function (x) { msg.textContent = /[가-힣]/.test(x.message) ? x.message : "인터넷 연결을 확인하고 다시 해 주세요."; b.disabled = false; b.textContent = "신청하기"; });
  });

  /* ── 담임목사만: 신청 명단 ── */
  var sb = null, box = $("ctOwner");
  function load() {
    sb.auth.getSession().then(function (s) {
      if (!s.data.session) return;
      return sb.rpc("catechism_list").then(function (r) {
        if (r.error || !r.data) return;                            // 목사님이 아니면 아무것도 보이지 않는다
        var d = r.data;
        box.hidden = false;
        box.innerHTML = "<h2>신청 명단 " + d.rows.length + "명</h2><p>목사님께만 보입니다. 지금 신청을 " + (d.open ? "받고 있습니다." : "마감했습니다.") + "</p>" +
          '<button type="button" data-open="' + !d.open + '">' + (d.open ? "신청 마감하기" : "신청 다시 받기") + "</button><ul>" + d.rows.map(function (p) {
            return "<li><b>" + esc(p.name) + " " + esc(p.office) + "</b>" + (p.again ? "<em>다시 신청</em>" : "") + (p.checked ? '<em class="ok">확인함</em>' : "") + "<span>" + esc(p.church) + '</span><a href="tel:' + esc(p.phone) + '">' + esc(p.phone) + "</a><small>" + new Date(p.at).toLocaleString("ko-KR", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }) +
              '</small><p>교회 주소: ' + (esc(p.addr) || "적지 않음") + " · 담임목사: " + (esc(p.pastor) || "적지 않음") + '</p><button type="button" data-chk="' + p.id + '" data-on="' + !p.checked + '">' + (p.checked ? "확인 취소" : "확인함으로 표시") + '</button><button type="button" data-del="' + p.id + '" data-n="' + esc(p.name) + '">지우기</button></li>';
          }).join("") + "</ul>";
      });
    });
  }
  box.addEventListener("click", function (e) {
    var t = e.target.closest("button"); if (!t) return;
    if (t.dataset.chk) { t.disabled = true; sb.rpc("catechism_check", { p_id: +t.dataset.chk, p_on: t.dataset.on === "true" }).then(function (r) { if (r.error) alert(r.error.message); load(); }); return; }
    var del = t.dataset.del, open = t.dataset.open === "true";
    if (del ? !confirm(t.dataset.n + " 님의 신청을 지울까요? 되돌릴 수 없습니다.") : !confirm(open ? "신청을 다시 받을까요?" : "신청을 마감할까요?")) return;
    t.disabled = true;
    (del ? sb.rpc("catechism_delete", { p_id: +del }) : sb.rpc("catechism_set_open", { p_open: open })).then(function (r) { if (r.error) alert(r.error.message); load(); });
  });
  window.addEventListener("sb-ready", function (e) { sb = e.detail.sb; load(); sb.auth.onAuthStateChange(function (ev) { if (ev === "SIGNED_IN") setTimeout(load, 0); if (ev === "SIGNED_OUT") { box.hidden = true; box.innerHTML = ""; } }); });
})();
