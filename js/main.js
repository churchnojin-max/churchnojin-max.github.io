// ============================================================
//  ○○교회 홈페이지 스크립트
// ============================================================

// ===== 1. 말씀(설교) 카드 덱: 최대 4주 · 3D 회전 전환 =====
const WEEKS = BULLETINS.slice(0, 4); // 최근 4주만 표기
const sermonDeck = document.getElementById("sermonDeck");
const sermonSide = document.getElementById("sermonSide");
const sermonDots = document.getElementById("sermonDots");
const sermonNewer = document.getElementById("sermonNewer");
const sermonOlder = document.getElementById("sermonOlder");
let active = 0; // 0 = 이번 주(최신)

const SERMON_YOUTUBE_URL = "https://www.youtube.com/@노진교회";

// 설교 이름표를 주보의 주일 날짜와 오늘 날짜로 자동으로 정한다(2026-09-29).
//   그 주일 당일        → "오늘의 설교"
//   지난 주일(1~7일 전) → "지난 주일 설교 · 9월 27일"
//   다가올 주일(미리 올린 주보) → "이번 주일 설교 · 10월 4일"
//   그보다 오래됨       → "최근 설교 · 9월 13일"
// short 는 '○○ 주일 낮 예배' 앞에 붙이는 말(오늘/지난/이번).
function sermonWhen(bdate) {
  const m = String(bdate || "").slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return { label: "이번 주 설교", short: "" };
  const sun = new Date(+m[1], +m[2] - 1, +m[3]);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((sun - today) / 86400000);
  const md = `${+m[2]}월 ${+m[3]}일`;
  if (diff === 0) return { label: "오늘의 설교", short: "오늘" };
  if (diff > 0) return { label: `이번 주일 설교 · ${md}`, short: "이번" };
  if (diff >= -7) return { label: `지난 주일 설교 · ${md}`, short: "지난" };
  return { label: `최근 설교 · ${md}`, short: "" };
}

function cardInner(b, i) {
  return `
    <div class="sermon-meta">
      <span class="sermon-date">${b.dateLabel} · 주일 낮 예배</span>
      <h3 class="sermon-title">${b.title}</h3>
      <p class="sermon-ref">${b.scripture}</p>
      <p class="sermon-preacher">
        설교 · ${b.preacher}
        <a href="${SERMON_YOUTUBE_URL}" target="_blank" rel="noopener" class="sermon-yt-link">▶ 유튜브로 듣기</a>
      </p>
    </div>
    <blockquote class="sermon-quote">${b.quote}</blockquote>
    <div class="sermon-actions">
      <button type="button" class="sermon-listen-btn" data-i="${i}">🔊 음성으로 듣기</button>
      ${b.summary ? `<span class="sermon-more">설교 요약 보기 →</span>` : ""}
    </div>`;
}

function renderSide(b) {
  if (!b) { sermonSide.innerHTML = ""; return; }
  sermonSide.innerHTML = `
    <div class="side-card">
      <span class="side-tag">수요기도회</span>
      <p>${b.wed.replace(/^수요기도회 · /, "")}</p>
    </div>
    <div class="side-card">
      <span class="side-tag">새벽기도회</span>
      <p>${b.dawn.replace(/^새벽기도회 · /, "")}</p>
    </div>`;
}

function layoutDeck() {
  [...sermonDeck.children].forEach((card) => {
    const i = Number(card.dataset.i);
    const d = i - active; // d>0: 지나간(과거) 주, d<0: 이후 주
    const ad = Math.abs(d);
    card.style.zIndex = String(50 - ad);
    if (d === 0) {
      card.style.transform = "translate(0,0) scale(1) rotateY(0deg)";
      card.style.opacity = "1";
      card.classList.add("is-active");
    } else {
      const dir = d > 0 ? 1 : -1;
      card.style.transform =
        `translateX(${dir * (30 + (ad - 1) * 10)}px) translateY(${ad * 16}px) ` +
        `scale(${1 - ad * 0.05}) rotateY(${dir * -14}deg)`;
      card.style.opacity = String(Math.max(0.06, 0.32 - (ad - 1) * 0.11));
      card.classList.remove("is-active");
    }
  });
  [...sermonDots.children].forEach((dot, i) => dot.classList.toggle("active", i === active));
  sermonNewer.classList.toggle("disabled", active <= 0);
  sermonOlder.classList.toggle("disabled", active >= WEEKS.length - 1);
  renderSide(WEEKS[active]);
}

function buildDeck() {
  if (!WEEKS.length) {
    sermonDeck.innerHTML = `<p class="qt-loading">아직 등록된 설교가 없습니다.</p>`;
    sermonDots.innerHTML = "";
    sermonSide.innerHTML = "";
    return;
  }
  sermonDeck.innerHTML = WEEKS.map(
    (b, i) => `<article class="sermon-feature deck-card" data-i="${i}">${cardInner(b, i)}</article>`
  ).join("");
  sermonDots.innerHTML = WEEKS.map(
    (_, i) => `<button class="sdot" data-i="${i}" aria-label="${i + 1}주 전 말씀"></button>`
  ).join("");
  layoutDeck();
}

function goSermon(delta) {
  const n = Math.min(WEEKS.length - 1, Math.max(0, active + delta));
  if (n === active) return;
  active = n;
  layoutDeck();
}

if (sermonDeck) {
  buildDeck();
  sermonNewer.addEventListener("click", () => goSermon(-1)); // 이번 주 방향
  sermonOlder.addEventListener("click", () => goSermon(1)); // 지난 주 방향
  sermonDots.addEventListener("click", (e) => {
    const dot = e.target.closest(".sdot");
    if (dot) { active = Number(dot.dataset.i); layoutDeck(); }
  });

  // 모바일: 좌우 스와이프(손으로 밀기)로 카드 넘기기
  let touchStartX = 0, touchStartY = 0, swiped = false;
  sermonDeck.addEventListener("touchstart", (e) => {
    const t = e.changedTouches[0];
    touchStartX = t.clientX; touchStartY = t.clientY; swiped = false;
  }, { passive: true });
  sermonDeck.addEventListener("touchend", (e) => {
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartX;
    const dy = t.clientY - touchStartY;
    // 가로 이동이 충분하고 세로(스크롤)보다 클 때만 카드 전환
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
      swiped = true;
      goSermon(dx < 0 ? 1 : -1); // 왼쪽으로 밀면 지난 주, 오른쪽으로 밀면 이번 주
    }
  }, { passive: true });

  // 카드 클릭(탭): 활성 카드 → 설교 요약 열기 / 뒤 카드 → 앞으로 가져오기
  sermonDeck.addEventListener("click", (e) => {
    if (swiped) { swiped = false; return; } // 스와이프 동작은 탭으로 처리하지 않음
    const listenBtn = e.target.closest(".sermon-listen-btn");
    if (listenBtn) {
      const b = WEEKS[Number(listenBtn.dataset.i)];
      const text = (b && (b.summary || b.quote)) || "";
      if (text && window.WPCTts) window.WPCTts.toggle(text, listenBtn, "🔊 음성으로 듣기");
      return;
    }
    if (e.target.closest(".sermon-yt-link")) return; // 새 탭으로 이동(기본 링크 동작)만 하고 카드 전환은 막음
    const card = e.target.closest(".deck-card");
    if (!card) return;
    const i = Number(card.dataset.i);
    if (card.classList.contains("is-active")) {
      openSermonSummary(i);
    } else {
      active = i;
      layoutDeck();
    }
  });
}

// ===== 1-2. 섬기는 사람들 + 이 달의 봉사위원 (홈페이지 설정/DB 우선, 없으면 하드코딩) =====
(function () {
  const escH = (t) => String(t == null ? "" : t).replace(/[&<>]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[m]));
  const now = new Date();
  const curYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  // 월 항목을 {label, roles:[{role,names}]} 표준형으로 변환
  function monLabel(ym) { const mm = (ym || "").split("-")[1]; return mm ? Number(mm) + "월" : ""; }
  function normMonth(m) {
    if (!m) return null;
    if (Array.isArray(m.roles)) return { label: m.label || monLabel(m.month), roles: m.roles.filter((r) => r && r.names) };
    // 교회행정(DB) 형태: offering(헌금위원)/guide(안내위원)/parking(주차·사찰)
    const roles = [];
    if (m.offering) roles.push({ role: "헌금위원", names: m.offering });
    if (m.guide) roles.push({ role: "안내위원", names: m.guide });
    if (m.parking) roles.push({ role: "주차 · 사찰", names: m.parking });
    return { label: m.label || monLabel(m.month), roles };
  }
  function pickCurrent(list) {
    if (!list || !list.length) return null;
    const sorted = [...list].sort((a, b) => (a.month < b.month ? 1 : -1));
    return sorted.find((x) => x.month === curYM) || sorted.find((x) => x.month <= curYM) || sorted[0];
  }
  // "M/D" 문자열을 그 달의 실제 날짜(Date)로 변환. 5주차가 있는 달도 데이터 그대로 반영됨(달력 계산이 아니라 실제 날짜 비교라서 자동 처리됨)
  function parseWeekDate(monthKey, dateStr) {
    const year = Number(String(monthKey || "").split("-")[0]);
    const parts = String(dateStr || "").split("/");
    if (!year || parts.length !== 2) return null;
    const d = new Date(year, Number(parts[0]) - 1, Number(parts[1]));
    return isNaN(d.getTime()) ? null : d;
  }
  // weeks(주차별) 형식 데이터에서 "오늘 기준 다음(또는 오늘) 주일" 을 찾는다.
  // → 이번 달 마지막 주일이 지나면 자동으로 다음 달 1주차로 넘어간다.
  function pickCurrentWeek(list) {
    const flat = [];
    (list || []).forEach((m) => {
      if (!Array.isArray(m.weeks)) return;
      m.weeks.forEach((w, i) => {
        const d = parseWeekDate(m.month, w.date);
        if (d) flat.push({ month: m, weekIndex: i, date: d });
      });
    });
    if (!flat.length) return null;
    flat.sort((a, b) => a.date - b.date);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return flat.find((x) => x.date >= today) || flat[flat.length - 1];
  }
  // 다가오는 주일들을 달을 넘겨가며 모은다.
  // 기준: 오늘 이후의 첫 주일부터 '그 다음 달 말'까지.
  // 예) 8월 마지막 주 토요일이면 → 8월 5주차 + 9월 전체
  function pickUpcomingWeeks(list) {
    const flat = [];
    (list || []).forEach((m) => {
      if (!Array.isArray(m.weeks)) return;
      m.weeks.forEach((w) => {
        const d = parseWeekDate(m.month, w.date);
        if (d) flat.push({ month: m.month, week: w, date: d });
      });
    });
    if (!flat.length) return [];
    flat.sort((a, b) => a.date - b.date);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const upcoming = flat.filter((x) => x.date >= today);
    if (!upcoming.length) return flat.slice(-1);            // 자료가 다 지났으면 마지막 한 주만
    const first = upcoming[0].date;
    const limit = new Date(first.getFullYear(), first.getMonth() + 2, 0);   // 다음 달 마지막 날
    return upcoming.filter((x) => x.date <= limit);
  }

  // 새(weeks) 형식과 구(roles) 형식을 모두 지원하는 통합 선택 함수
  function pickForDisplay(list) {
    if (!list || !list.length) return null;
    const hasWeeks = list.some((m) => Array.isArray(m.weeks) && m.weeks.length);
    if (hasWeeks) {
      const upcoming = pickUpcomingWeeks(list);
      if (upcoming.length) return { monthItem: upcoming, highlightIndex: 0 };
      return { monthItem: pickCurrent(list), highlightIndex: null };
    }
    return { monthItem: pickCurrent(list), highlightIndex: null };
  }
  // "1주차 최명철 · 2주차 김영희" 형태를 주차별로 분리(주차 표기가 없으면 그대로 한 줄)
  function parseWeekNames(str) {
    return String(str || "").split("·").map((s) => s.trim()).filter(Boolean).map((p) => {
      const m = /^(\d+)\s*주\s*차\s*(.+)$/.exec(p);
      return m ? { week: Number(m[1]), name: m[2] } : { week: null, name: p };
    });
  }
  // 이번 달에서 오늘이 몇 번째 주일(일요일) 구간인지 계산
  function currentSundayWeek() {
    const d = new Date();
    const sundayDate = d.getDate() - d.getDay();
    return sundayDate < 1 ? 1 : Math.ceil(sundayDate / 7);
  }
  function renderCommittee(monthItem, highlightIndex) {
    const box = document.getElementById("committee");
    if (!box) return;

    // 새 형식: 다가오는 주일들(달을 넘겨가며)을 차례로 보여준다
    if (Array.isArray(monthItem) && monthItem.length) {
      const items = monthItem;
      const mLabel = (ym) => (ym ? Number(String(ym).slice(5)) + "월" : "");
      const months = [];
      items.forEach((x) => { if (months.indexOf(x.month) < 0) months.push(x.month); });
      const range = months.length > 1
        ? mLabel(months[0]) + " " + items[0].week.week + " ~ " + mLabel(months[months.length - 1])
        : mLabel(months[0]);
      box.innerHTML = `
        <div class="committee-head">
          <span class="w-en light">SERVICE TEAM</span>
          <h4>${range} 봉사위원</h4>
        </div>
        <div class="committee-weeks">
          ${items.map((x, i) => `
            <div class="committee-week${i === 0 ? " is-now" : ""}">
              <div class="week-label">${mLabel(x.month)} ${x.week.week}(${x.week.date})</div>
              <div class="week-roles">
                ${(x.week.roles || []).map((r) => `
                  <div class="week-role">
                    <div class="role-title">${escH(r.role)}</div>
                    <div class="role-name">${escH(r.name || "")}</div>
                  </div>
                `).join("")}
              </div>
            </div>
          `).join("")}
        </div>`;
      return;
    }

    // 구 형식: roles 배열 (이전 7월 데이터 등)
    const c = normMonth(monthItem);
    if (!c || !c.roles.length) { box.innerHTML = ""; return; }
    const curWeek = currentSundayWeek();
    box.innerHTML = `
      <div class="committee-head">
        <span class="w-en light">SERVICE TEAM</span>
        <h4>${escH(c.label)} 봉사위원</h4>
      </div>
      <div class="committee-rows">
        ${c.roles.map((r) => {
          const items = parseWeekNames(r.names);
          const hasWeeks = items.some((it) => it.week != null);
          const body = hasWeeks
            ? items.map((it) => `<div class="c-week-row${it.week === curWeek ? " is-now" : ""}">${it.week ? `<span class="c-week">${it.week}주차</span>` : ""}<span class="c-week-name">${escH(it.name)}</span></div>`).join("")
            : `<p class="c-names">${escH(r.names)}</p>`;
          return `<div class="committee-item"><span class="c-role">${escH(r.role)}</span>${body}</div>`;
        }).join("")}
      </div>`;
  }

  // 봉사위원 명단에는 성도님 이름이 있어 가입하고 로그인한 분께만 보여 준다(2026-10-05 목사님).
  // DB(church_settings 'committees')도 로그인한 분만 읽을 수 있다(supabase/member_only_20261005.sql).
  function renderCommitteeLocked(pending) {
    const box = document.getElementById("committee");
    if (!box) return;
    if (pending && window.PendingLockHtml) {
      box.innerHTML = `<div class="committee-head"><span class="w-en light">SERVICE TEAM</span><h4>이 달의 봉사위원</h4></div>` + window.PendingLockHtml("봉사위원 명단은");
      return;
    }
    box.innerHTML = `
      <div class="committee-head">
        <span class="w-en light">SERVICE TEAM</span>
        <h4>이 달의 봉사위원</h4>
      </div>
      <div class="member-only">
        <p>봉사위원 명단에는 성도님들의 이름이 있어<br />가입하고 로그인하신 분께만 보여 드립니다.</p>
        <div class="member-only-btns"><button type="button" class="btn btn-solid" data-mo="join">가입하기</button><button type="button" class="btn btn-line" data-mo="login">로그인</button></div>
      </div>`;
  }

  window.addEventListener("church-pending", () => { if (document.getElementById("committee")) renderCommitteeLocked(true); });
  // 봉사위원: DB(교회행정 통합) 우선, 없으면 하드코딩 COMMITTEES 폴백
  const hardcoded = (typeof COMMITTEES !== "undefined" && COMMITTEES.length) ? COMMITTEES : null;
  if (document.getElementById("committee")) {
    if (window.ChurchSignedIn && !window.ChurchSignedIn()) {
      renderCommitteeLocked();
    } else if (window.ChurchPending && window.ChurchPending()) {   // 승인 대기 = 비회원과 같음(2026-10-10)
      renderCommitteeLocked(true);
    } else if (window.SiteSettings) {
      window.SiteSettings.committees()
        .then((data) => {
          const months = data && data.months;
          // 2027년부터 주일 오후는 '소요리문답 교육'(2026-12-28 목사님). 자료의 이름은 주보 프로그램이 읽어 가므로 그대로 두고 보이는 이름만 바꾼다
          (months || []).forEach((m) => { if (String(m.month) >= "2027-01") (m.weeks || []).forEach((w) => (w.roles || []).forEach((r) => { if (r.role === "오후예배 대표기도") r.role = "소요리문답 교육 대표기도"; })); });
          if (months && months.length) { const p = pickForDisplay(months); renderCommittee(p.monthItem, p.highlightIndex); }
          else if (hardcoded) { const p = pickForDisplay(hardcoded); renderCommittee(p.monthItem, p.highlightIndex); }
        })
        .catch(() => { if (hardcoded) { const p = pickForDisplay(hardcoded); renderCommittee(p.monthItem, p.highlightIndex); } });
    } else if (hardcoded) {
      const p = pickForDisplay(hardcoded);
      renderCommittee(p.monthItem, p.highlightIndex);
    }
  }

  // 섬기는 사람들 세 칸(원로목사 · 담임목사 · 시무장로) 바꾸기
  document.addEventListener("click", (e) => {
    const t = e.target.closest(".sv-tab");
    if (!t) return;
    const box = t.closest(".servants");
    box.querySelectorAll(".sv-tab").forEach((b) => { const on = b === t; b.classList.toggle("is-on", on); b.setAttribute("aria-selected", on ? "true" : "false"); });
    box.querySelectorAll(".sv-panel").forEach((p) => { p.hidden = p.id !== t.getAttribute("data-sv"); });
  });

  // 섬기는 사람들: 설정값이 있으면 이름/행/기관부서 덮어쓰기(없으면 HTML 하드코딩 유지)
  //   설정의 카드(직분·이름)와 '시무장로' 행은 같은 직분 칸의 이름에 넣는다.
  if (window.SiteSettings && document.getElementById("servantRows")) {
    const rowsHtml = (arr) => arr
      .filter((r) => r && (r.label || r.names))
      .map((r) => `<div class="servant-row"><span class="row-label">${escH(r.label)}</span><span class="row-names">${escH(r.names)}</span></div>`)
      .join("");
    const setName = (role, name) => {
      const n = name && document.querySelector(`.sv-panel[data-role="${String(role).replace(/"/g, "")}"] .sv-n`);
      if (n) n.textContent = String(name).trim();
    };
    window.SiteSettings.homepage().then((hp) => {
      const s = hp && hp.servants;
      if (!s) return;
      if (Array.isArray(s.cards)) s.cards.forEach((c) => c && setName(c.role, c.name));
      if (Array.isArray(s.rows)) s.rows.forEach((r) => r && r.label === "시무장로" && setName("시무장로", r.names));
      if (Array.isArray(s.rows)) { const el = document.getElementById("servantRows"); if (el) el.innerHTML = rowsHtml(s.rows); }
      if (Array.isArray(s.org)) { const el = document.getElementById("servantOrg"); if (el) el.innerHTML = rowsHtml(s.org); }
    });
  }
})();

// ===== 1-2a. 아래에서 올라오는 말씀 창(SlideSheet) — 이번 주 말씀·매일성경 본문 전체 보기 =====
//   상자를 누르면 앞으로 올라오듯 열리고, 창(글)을 한 번 누르거나·아래로 쓸어내리거나·바깥을 누르면
//   다시 내려가듯 사라진다. 휴대폰 '뒤로 가기'로도 닫힌다.
window.SlideSheet = (function () {
  let wrap = null, panel = null, bodyEl = null, titleEl = null, isOpen = false;
  function build() {
    if (wrap) return;
    document.body.insertAdjacentHTML("beforeend",
      '<div class="ss-sheet" id="slideSheet" hidden>' +
        '<div class="ss-sheet-back"></div>' +
        '<div class="ss-sheet-panel" role="dialog" aria-modal="true" aria-labelledby="slideSheetTitle">' +
          '<div class="ss-sheet-grip" aria-hidden="true"></div>' +
          '<div class="ss-sheet-head"><h3 class="ss-sheet-title" id="slideSheetTitle"></h3>' +
          '<button type="button" class="ss-sheet-close" aria-label="닫기">&times;</button></div>' +
          '<div class="ss-sheet-body" id="slideSheetBody"></div>' +
          '<p class="ss-sheet-hint">글을 누르거나 아래로 내리면 닫힙니다</p>' +
        '</div>' +
      '</div>');
    wrap = document.getElementById("slideSheet");
    panel = wrap.querySelector(".ss-sheet-panel");
    bodyEl = document.getElementById("slideSheetBody");
    titleEl = document.getElementById("slideSheetTitle");
    wrap.addEventListener("click", (e) => {
      if (e.target.closest("a, input, select, textarea")) return;     // 링크는 그대로
      const sel = window.getSelection && String(window.getSelection());
      if (sel && sel.trim()) return;                                    // 글을 고르는 중이면 닫지 않음
      close();
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && isOpen) close(); });
    // 아래로 쓸어내리면 닫기(글이 맨 위일 때만)
    let y0 = null, dy = 0;
    panel.addEventListener("touchstart", (e) => { y0 = bodyEl.scrollTop <= 0 ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
    panel.addEventListener("touchmove", (e) => {
      if (y0 == null) return;
      dy = e.touches[0].clientY - y0;
      if (dy > 0) panel.style.transform = `translateY(${dy}px)`;
    }, { passive: true });
    panel.addEventListener("touchend", () => {
      if (y0 == null) return;
      panel.style.transform = "";
      if (dy > 90) close();
      y0 = null;
    });
  }
  function hideDom() {
    if (!isOpen) return;
    isOpen = false;
    wrap.classList.remove("is-open");
    document.documentElement.classList.remove("pop-open");
    setTimeout(() => { if (!isOpen) wrap.hidden = true; }, 360);
  }
  function open(title, html) {
    build();
    titleEl.textContent = title || "";
    bodyEl.innerHTML = html;
    bodyEl.scrollTop = 0;
    wrap.hidden = false;
    void wrap.offsetWidth;            // 다음 그림에서 올라오도록
    wrap.classList.add("is-open");
    document.documentElement.classList.add("pop-open");
    isOpen = true;
    if (window.ModalNav) window.ModalNav.open(hideDom);
  }
  function close() {
    if (!isOpen) return;
    if (!(window.ModalNav && window.ModalNav.close())) hideDom();
  }
  return { open: open, close: close };
})();

// 성경 본문 글("1 이 후에… \n2 아브람이…")을 절 번호가 보이게 바꾼다.
function versesHtml(text, escH) {
  return String(text || "").split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^(\d+)\s+(.+)$/);
    return m ? `<p class="sv-line"><sup>${m[1]}</sup>${escH(m[2])}</p>` : `<p class="sv-line">${escH(l)}</p>`;
  }).join("");
}

// 설교 요약 또는 '말씀 자료'([함께 읽을 말씀] · ●구절 · 1. 질문) 글을 읽기 좋게 — 이번 주 말씀 창(word.html)과 주보 팝업이 같이 쓴다.
// ● 없이 '창세기 2:21 여호와 하나님이…'처럼 장절과 본문을 한 줄에 적어도, 말씀 칸 안이면 장절 줄과 본문 줄로 나눈다(js/worship-view.js splitRefLine).
function summaryBlocks(t, escH) {
  const lines = String(t || "").split(/\n/).map((l) => l.trim());
  const isMaterial = lines.some((l) => /^\[.+\]$/.test(l) || /^●/.test(l));
  if (!isMaterial) {
    return String(t || "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
      .map((p) => `<p>${escH(p).replace(/\n/g, "<br />")}</p>`).join("");
  }
  const WV = window.WorshipView || {};
  let verseSec = false;
  return lines.filter(Boolean).map((l) => {
    let m;
    if ((m = l.match(/^\[(.+)\]$/))) {
      verseSec = WV.isVerseHead ? WV.isVerseHead(m[1]) : /말씀|인용|구절/.test(m[1]);
      return `<h4 class="ss-sub">${escH(m[1])}</h4>`;
    }
    const sp = (/^●/.test(l) || verseSec) && WV.splitRefLine ? WV.splitRefLine(l) : null;
    if (sp) return `<p class="ss-xref">${escH(sp.label)}</p>` + (sp.text ? `<p>${escH(sp.text)}</p>` : "");
    if ((m = l.match(/^●\s*(.+)$/))) return `<p class="ss-xref">${escH(m[1])}</p>`;
    if (/^\d+\.\s/.test(l)) return `<p class="ss-q">${escH(l)}</p>`;
    return `<p>${escH(l)}</p>`;
  }).join("");
}

// 게시된 주보(bulletins_public)를 로그인한 분은 그 열쇠로 읽는다 — 말씀 자료(설교 요약)는 로그인한 분께만(2026-11-26 목사님,
// supabase/word_summary_members_20261126.sql). 열쇠가 낡았으면(401) 익명으로 다시.
function sbAuthToken() {
  try {
    const ref = new URL(window.SUPABASE_URL).hostname.split(".")[0];
    const s = JSON.parse(sessionStorage.getItem("sb-" + ref + "-auth-token") || "null");
    const ss = s && (s.currentSession || s);
    return (ss && ss.access_token) || "";
  } catch (e) { return ""; }
}
function sbBulletinFetch(u, tok) {
  if (tok === undefined) tok = sbAuthToken();
  return fetch(u, { headers: { apikey: window.SUPABASE_ANON_KEY, Authorization: "Bearer " + (tok || window.SUPABASE_ANON_KEY) } })
    .then((r) => (r.status === 401 && tok ? sbBulletinFetch(u, "") : r.ok ? r.json() : null));
}
const WORD_LOCKED_HTML = `<div class="member-only ws-locked"><p>🔒 말씀 자료(설교 요약)는 가입하고 로그인하신 분께 보여 드립니다.</p><div class="member-only-btns"><button type="button" class="btn btn-solid" data-mo="join">가입하기</button><button type="button" class="btn btn-line" data-mo="login">로그인</button></div></div>`;

// ===== 1-2b. 이번 주 말씀 — 게시된 주보(bulletins_public)의 본문 말씀·설교 요약(말씀 자료) =====
(function () {
  const box = document.getElementById("weekSermon");
  if (!box) return;
  const escH = (t) => String(t == null ? "" : t).replace(/[&<>]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[m]));
  const summaryHtml = (t) => summaryBlocks(t, escH);

  if (!(window.SUPABASE_URL && window.SUPABASE_ANON_KEY)) {
    box.innerHTML = `<p class="qt-loading">아직 등록된 설교가 없습니다.</p>`;
    return;
  }
  const u = window.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/bulletins_public?select=bdate,title,scripture,preacher,data&order=bdate.desc&limit=1";
  const loggedIn = !!sbAuthToken();
  sbBulletinFetch(u)
    .then((rows) => {
      const b = rows && rows[0];
      if (!b) { box.innerHTML = `<p class="qt-loading">아직 등록된 설교가 없습니다.</p>`; return; }
      const d = b.data || {};
      const dateLabel = String(b.bdate || "").replace(/-/g, ".");
      const sum = String(d.summary || "").trim();
      const sumLabel = /^\s*(\[.+\]|●)/m.test(sum) ? "말씀 자료" : "설교 요약";
      const when = sermonWhen(b.bdate).short;
      box.innerHTML = `
        <article class="week-sermon">
          <span class="ws-date">${escH(dateLabel)} · ${when ? when + " " : ""}주일 낮 예배</span>
          ${b.title ? `<h3 class="ws-title">${escH(b.title)}</h3>` : ""}
          ${b.scripture ? `<p class="ws-ref">${escH(b.scripture)}</p>` : ""}
          ${b.preacher ? `<p class="ws-preacher">설교 · ${escH(b.preacher)}</p>` : ""}
          ${d.headline ? `<blockquote class="ws-quote ws-quote-open" role="button" tabindex="0" aria-label="본문 말씀 전체 보기">
              <span>${escH(d.headline)}</span><em class="ws-quote-more">눌러서 본문 전체 보기 ↑</em></blockquote>` : ""}
          <div class="ws-actions">
            ${sum ? `<button type="button" class="btn btn-solid" id="wsOpenSum">${sumLabel} 읽기</button>` : ""}
            <a class="ws-more" href="word.html#archive">주보 모아 보기 →</a>
            <a class="ws-more ws-yt" href="${SERMON_YOUTUBE_URL}" target="_blank" rel="noopener">▶ 유튜브 설교 영상 보기</a>
          </div>
          ${!sum && !loggedIn ? WORD_LOCKED_HTML : ""}
        </article>`;
      const sheetHtml = `
        <div class="ws-pop">
          <span class="ws-date">${escH(dateLabel)} · 주일 낮 예배</span>
          ${b.title ? `<h3 class="ws-title">${escH(b.title)}</h3>` : ""}
          ${b.scripture ? `<p class="ws-ref">${escH(b.scripture)}${b.preacher ? " · " + escH(b.preacher) : ""}</p>` : ""}
          ${d.headline ? `<div class="sv-lines">${versesHtml(d.headline, escH)}</div>` : ""}
          ${sum ? `<h4 class="ss-part" id="wsSumHead">${sumLabel}</h4><div class="ws-body">${summaryHtml(sum)}</div>` : ""}
        </div>`;
      const openSheet = (toSum) => {
        window.SlideSheet.open("이번 주 말씀", sheetHtml);
        if (toSum) {
          const h = document.getElementById("wsSumHead"), sb = document.getElementById("slideSheetBody");
          if (h && sb) sb.scrollTop += h.getBoundingClientRect().top - sb.getBoundingClientRect().top - 12;
        }
      };
      const q = box.querySelector(".ws-quote-open");
      if (q) {
        q.addEventListener("click", () => openSheet(false));
        q.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openSheet(false); } });
      }
      const sb = document.getElementById("wsOpenSum");
      if (sb) sb.addEventListener("click", () => openSheet(true));
    })
    .catch(() => { box.innerHTML = `<p class="qt-loading">설교를 불러오지 못했습니다.</p>`; });
})();

// ===== 1-2c. 주일설교 팟캐스트 · 핵심 요약영상 — 게시된 주보(bulletins_public)에 적어 둔 유튜브 주소를 보여준다 =====
//   주보제작 화면의 '⑤ 설교 팟캐스트 · 요약영상'에 주소를 넣으면 여기에 자동으로 나타나고,
//   비어 있으면 해당 항목(section)은 통째로 숨겨진다.
(function () {
  const podBox = document.getElementById("sermonPodcast");
  const vidBox = document.getElementById("sermonSummaryVideo");
  if (!podBox && !vidBox) return;
  if (!(window.SUPABASE_URL && window.SUPABASE_ANON_KEY)) return;

  const escH = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]));
  const ytId = (url) => {
    const m = String(url || "").match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : "";
  };

  function fill(box, url, dateLabel, title, caption) {
    const sec = box && box.closest("section");
    const id = ytId(url);
    if (!id) return;                                  // 주소가 없거나 유튜브 주소가 아니면 그대로 숨김
    box.innerHTML = `
      <div class="sermon-media">
        <div class="song-embed"><iframe src="https://www.youtube.com/embed/${id}?rel=0" title="${escH(caption)}"
          loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
        <p class="sermon-media-meta">${escH(dateLabel)} · 주일 낮 예배${title ? " · " + escH(title) : ""}</p>
        <a class="sermon-media-link" href="${escH(url)}" target="_blank" rel="noopener">유튜브에서 보기 →</a>
      </div>`;
    if (sec) sec.hidden = false;
  }

  const u = window.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/bulletins_public?select=bdate,title,data&order=bdate.desc&limit=1";
  fetch(u, { headers: { apikey: window.SUPABASE_ANON_KEY } })
    .then((r) => (r.ok ? r.json() : null))
    .then((rows) => {
      const b = rows && rows[0];
      if (!b) return;
      const d = b.data || {};
      const dateLabel = String(b.bdate || "").replace(/-/g, ".");
      fill(podBox, d.podcast_yt, dateLabel, b.title, "주일설교 팟캐스트");
      fill(vidBox, d.summary_yt, dateLabel, b.title, "주일 설교 핵심 요약영상");
    })
    .catch(() => { });
})();

// ===== 1-3. 이달의 찬양 (홈 배너 미리보기 + 말씀으로 페이지 전체 재생) =====
(function () {
  const escH = (t) => String(t == null ? "" : t).replace(/[&<>]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[m]));
  const heroBanner = document.getElementById("heroSongBanner");
  const wordBox = document.getElementById("monthlySong");
  if (!heroBanner && !wordBox) return;
  if (!window.SiteSettings) return;

  function ytId(url) {
    const m = String(url || "").match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : "";
  }
  function ytEmbedHTML(url, loop) {
    const id = ytId(url);
    if (!id) return "";
    const q = "rel=0&modestbranding=1" + (loop !== false ? `&loop=1&playlist=${id}` : "");
    return `<div class="song-embed"><iframe src="https://www.youtube.com/embed/${id}?${q}" title="이달의 찬양"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`;
  }
  // 지금 달. 저장 자료에 current(예: "2026-10")가 있고 그게 더 뒤면 그 달 곡을 앞당겨 보여 준다(월말에 미리 바꿀 때)
  let SONG_CURRENT = "";
  function curYM() { const d = new Date(); const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; return SONG_CURRENT > ym ? SONG_CURRENT : ym; }
  function pickSong(data) {
    SONG_CURRENT = (data && data.current) || "";
    if (!data || !data.months) return null;
    const ym = curYM();
    if (data.months[ym]) return data.months[ym];
    const keys = Object.keys(data.months).filter((k) => k <= ym).sort().reverse();   // 미리 넣어 둔 다음 달 곡은 그 달부터
    return keys.length ? data.months[keys[0]] : null;
  }

  window.SiteSettings.monthlySong().then((data) => {
    const song = pickSong(data);

    if (heroBanner) {
      const titleEl = heroBanner.querySelector(".hsb-title");
      if (titleEl) titleEl.textContent = (song && song.title) || "이번 달 찬양 들으러 가기";
      heroBanner.hidden = false;
    }

    if (wordBox) {
      if (!song || (!song.youtube && !(song.sheets && song.sheets.length))) {
        wordBox.innerHTML = `<p class="qt-loading">아직 등록된 이달의 찬양이 없습니다.</p>`;
        return;
      }
      // 지나온 찬양: 저장된 달(목회행정 › 이달의 찬양에서 달마다 저장) 가운데 곡이 있는 달, 최근 달부터
      const months = Object.keys((data && data.months) || {}).sort().reverse()
        .filter((k) => { const s = data.months[k]; return k <= curYM() && s && (s.youtube || (s.sheets && s.sheets.length)); });   // 아직 오지 않은 달은 숨김
      const nowKey = months.find((k) => data.months[k] === song) || months[0];
      const ymLabel = (k) => { const m = k.match(/^(\d{4})-(\d{2})$/); return m ? `${m[1]}년 ${+m[2]}월` : k; };
      const songHTML = (s, k) => {
        const embed = ytEmbedHTML(s.youtube, s.loop);
        const sheetsHtml = (s.sheets || []).map((x) => {
          const isPdf = /\.pdf($|\?)/i.test(x.url || "");
          return isPdf
            ? `<iframe src="${escH(x.url)}" title="${escH(x.name || "악보")}" class="song-sheet-pdf"></iframe>`
            : `<img src="${escH(x.url)}" alt="${escH(x.name || "악보")}" class="song-sheet-img" loading="lazy" />`;
        }).join("");
        return `
          ${k !== nowKey ? `<p class="song-past">${escH(ymLabel(k))}의 찬양 · <button type="button" class="song-back" data-song="${nowKey}">이달의 찬양으로 ↩</button></p>` : ""}
          ${s.title ? `<h3 class="song-title">${escH(s.title)}</h3>` : ""}
          ${embed || `<p class="qt-loading">아직 유튜브 영상이 등록되지 않았습니다.</p>`}
          ${sheetsHtml ? `<div class="song-sheets">${sheetsHtml}</div>` : ""}`;
      };
      const listHTML = months.length > 1 ? `
        <aside class="song-history" aria-label="지나온 찬양">
          <h4>지나온 찬양</h4>
          <ul>${months.map((k) => `<li><button type="button" data-song="${k}"${k === nowKey ? ' class="is-on"' : ""}>
            <span class="sh-month">${escH(ymLabel(k))}${k === nowKey ? ` <em>${k === curYM() ? "이달" : "최근"}</em>` : ""}</span>
            <span class="sh-title">${escH(data.months[k].title || "제목 없음")}</span></button></li>`).join("")}</ul>
        </aside>` : "";
      wordBox.innerHTML = `<div class="song-wrap${listHTML ? " has-history" : ""}"><div class="song-box" id="songMain"></div>${listHTML}</div>`;
      const main = wordBox.querySelector("#songMain");
      const show = (k, scroll) => {
        if (!data.months[k]) k = nowKey;
        main.innerHTML = songHTML(data.months[k], k);
        wordBox.querySelectorAll(".song-history [data-song]").forEach((b) => b.classList.toggle("is-on", b.dataset.song === k));
        if (scroll && window.innerWidth < 900) main.scrollIntoView({ behavior: "smooth", block: "start" });
      };
      // 주소에 ?song=2026-08 이 있으면 그 달 곡으로 바로
      const want = new URLSearchParams(location.search).get("song");
      show(want && data.months[want] ? want : nowKey);
      wordBox.addEventListener("click", (e) => {
        const b = e.target.closest("[data-song]");
        if (b) show(b.dataset.song, true);
      });
    }
  }).catch(() => {
    if (wordBox) wordBox.innerHTML = `<p class="qt-loading">이달의 찬양을 불러오지 못했습니다.</p>`;
  });
})();

// ===== 공용 TTS(글 읽어주기) — 브라우저 내장 Web Speech(무료). 한국어 목소리 자동 선택 =====
// 긴 글은 문장 단위로 나눠 순차 재생(크롬의 긴 발화 끊김 버그 회피). window.WPCTts.toggle/stop 로 사용.
var WPCTts = (function () {
  var synth = window.speechSynthesis || null;
  var btnEl = null, btnLabel = "🔊 들어주기", active = false, gen = 0;
  var audio = null, queue = [], idx = 0, cache = {};
  // ── 낭독 따라 읽기: 본문 문단(줄) 하이라이트 ──
  //   AI 음성엔 단어별 타임스탬프가 없어, 오디오 진행도(현재시간/전체길이)를 문단 글자수 비율에
  //   맞춰 '지금 읽는 줄'을 추정해 표시한다. 문단마다 속도가 달라 약간의 오차는 있다.
  var hiEls = [], hiCum = [], hiIdx = -1, hiStart = 0;
  function setHiStyle(el, on) {
    if (!el) return;
    el.style.transition = "background-color .25s ease, box-shadow .25s ease";
    el.style.background = on ? "rgba(249,222,116,.5)" : "";
    el.style.borderRadius = on ? "6px" : "";
    el.style.boxShadow = on ? "0 0 0 5px rgba(249,222,116,.5)" : "";
  }
  function clearHi() { if (hiIdx >= 0) setHiStyle(hiEls[hiIdx], false); hiIdx = -1; }
  // 낭독 '시간'을 근사하는 가중치: 글자수(절 번호 제외) + 문장끝·줄바꿈마다 쉼 시간 보정.
  //   성경 본문은 짧은 절이 많아 쉼이 잦으므로, 글자수만 세면 하이라이트가 그만큼 앞서 나간다.
  var HI_PAUSE_W = 3;      // 쉼 1회(문장끝/줄바꿈) ≈ 가상 글자수
  var HI_INTRO_BONUS = 24; // 제목·구절 소개(구절을 길게 풀어 읽는 시간) 보정
  function lineWeight(s) {
    s = String(s || "");
    var chars = s.replace(/^\s*\d+\s+/gm, "").replace(/\s+/g, "").length;   // 절 번호(줄 앞 숫자) 제외
    var pauses = (s.match(/[.!?。…\n]/g) || []).length;                      // 문장끝·줄바꿈 = 쉼
    return Math.max(1, chars) + pauses * HI_PAUSE_W;
  }
  function buildHi(trackEl, preText) {
    clearHi(); hiEls = []; hiCum = []; hiStart = 0;
    if (!trackEl) return;
    var els = trackEl.querySelectorAll(".qt-d-head, .qt-d-sec p, .qtc-head, .qtc-verse, .qtc-body p, [data-tts-line]");
    var lens = [], total = 0;
    Array.prototype.forEach.call(els, function (el) {
      var L = lineWeight(el.textContent);
      lens.push(L); total += L; hiEls.push(el);
    });
    // 본문(줄)보다 먼저 음성이 읽는 '제목·성경 구절' 분량(+길게 풀어 읽는 시간) → 그만큼 시작을 늦춘다
    var preLen = preText ? (lineWeight(preText) + HI_INTRO_BONUS) : 0;
    total += preLen;
    hiStart = total ? preLen / total : 0;
    var acc = preLen; for (var i = 0; i < lens.length; i++) { acc += lens[i]; hiCum.push(acc / total); }
  }
  function setHi(i) {
    if (i === hiIdx || i < 0 || i >= hiEls.length) return;
    if (hiIdx >= 0) setHiStyle(hiEls[hiIdx], false);
    hiIdx = i; setHiStyle(hiEls[i], true);
    try { hiEls[i].scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {}
  }
  function hiFrac(frac) {
    if (!hiEls.length || !isFinite(frac)) return;
    if (frac < hiStart) { if (hiIdx !== -1) clearHi(); return; }   // 제목·구절 소개 구간엔 아직 표시 안 함
    var i = 0; while (i < hiCum.length - 1 && frac > hiCum[i]) i++;
    setHi(i);
  }
  // ── 기본 음성(브라우저, AI 실패 시 대체) ──
  // 한국어 음성 중 '가장 자연스러운' 것을 고른다.
  // 품질 차이가 크다: 신경망(엣지의 SunHi·InJoon Online Natural) > Google 한국의 > 윈도우 기본(Heami).
  // 예전 코드는 heami 를 좋은 음성과 같은 점수로 둬서 로봇 목소리가 뽑히곤 했다.
  function koVoice() {
    if (!synth) return null;
    var vs = synth.getVoices() || [];
    function score(v) {
      var n = v.name || "";
      if (/natural|neural|online|premium/i.test(n)) return 3;
      if (/google/i.test(n)) return 2;
      return 1;
    }
    return vs.filter(function (v) { return /^ko/i.test(v.lang || ""); })
      .sort(function (a, b) { return score(b) - score(a); })[0] || null;
  }
  function chunk(text) {
    var s = String(text).replace(/\s+/g, " ").trim();
    var sents = s.match(/[^.!?。…\n]+[.!?。…]?/g) || [s];
    var out = [], buf = "";
    sents.forEach(function (x) { x = x.trim(); if (!x) return; if ((buf + " " + x).length > 180) { if (buf) out.push(buf); buf = x; } else buf = buf ? buf + " " + x : x; });
    if (buf) out.push(buf);
    return out.length ? out : [s];
  }
  function browserNext(myGen) {
    if (!active || myGen !== gen) return;
    if (idx >= queue.length) { reset(); return; }
    if (queue.length) hiFrac(idx / queue.length);   // 기본 음성: 문장 순번으로 대략 따라 읽기 표시
    var u = new SpeechSynthesisUtterance(queue[idx]);
    u.lang = "ko-KR"; var v = koVoice(); if (v) u.voice = v; u.rate = 0.98; u.pitch = 1.0;
    u.onend = function () { idx++; browserNext(myGen); };
    u.onerror = function () { idx++; browserNext(myGen); };
    synth.speak(u);
  }
  function browserStart(text, myGen) {
    if (!synth) { reset(); return; }
    hideBar();                                  // 기본 음성은 탐색 불가 → 재생바 숨김
    queue = chunk(text); idx = 0;
    if (btnEl && myGen === gen) btnEl.textContent = "⏸ 멈춤 (기본 음성)";
    browserNext(myGen);
  }
  // 낭독 텍스트의 짧은 지문(내용이 바뀌면 값도 바뀜) — 저장 파일명에 넣어 옛 음성 재사용을 막는다
  function textSig(s) { var h = 2166136261 >>> 0; s = String(s || ""); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); }
  function ttsBase() { var sb = (window.SUPABASE_URL || "").replace(/\/$/, ""); return sb + "/storage/v1/object/public/tts-cache/"; }
  // (Gemini TTS 생성 호출은 제거됨 — 하루 생성량 한도로 자주 막혀 기기 음성으로 대체.
  //  미리 만들어 둔 음원이 tts-cache 에 있으면 위 ①에서 그대로 재생한다.)
  // ── 재생바(진행 표시 + 탐색) ── 저장된 음원(오디오)만 해당. 기기 음성은 탐색 불가라 숨김.
  var barWrap = null, seekEl = null, timeEl = null, userSeeking = false;
  function fmtT(s) { s = Math.max(0, Math.floor(s || 0)); var m = Math.floor(s / 60), ss = s % 60; return m + ":" + (ss < 10 ? "0" : "") + ss; }
  function ensureBar() {
    if (barWrap) return barWrap;
    barWrap = document.createElement("div");
    barWrap.style.cssText = "display:flex;align-items:center;gap:9px;margin:10px 0 2px;max-width:520px";
    seekEl = document.createElement("input");
    seekEl.type = "range"; seekEl.min = "0"; seekEl.max = "1000"; seekEl.value = "0"; seekEl.step = "1";
    seekEl.setAttribute("aria-label", "낭독 위치 이동");
    seekEl.style.cssText = "flex:1;height:6px;cursor:pointer;accent-color:#2f5d3a";
    timeEl = document.createElement("span");
    timeEl.style.cssText = "font-size:.8rem;color:#7b8794;font-variant-numeric:tabular-nums;white-space:nowrap;min-width:84px;text-align:right";
    timeEl.textContent = "0:00 / 0:00";
    barWrap.appendChild(seekEl); barWrap.appendChild(timeEl);
    function applySeek() { if (audio && audio.duration) { audio.currentTime = (Number(seekEl.value) / 1000) * audio.duration; updateBar(); } }
    seekEl.addEventListener("input", function () { userSeeking = true; applySeek(); });
    seekEl.addEventListener("change", function () { applySeek(); userSeeking = false; });
    seekEl.addEventListener("pointerup", function () { userSeeking = false; });
    return barWrap;
  }
  function updateBar() {
    if (!audio || !timeEl) return;
    var d = audio.duration || 0, c = audio.currentTime || 0;
    timeEl.textContent = fmtT(c) + " / " + (isFinite(d) && d ? fmtT(d) : "0:00");
    if (seekEl && !userSeeking && d) seekEl.value = String(Math.round(c / d * 1000));
  }
  function showBar() {   // 현재 버튼 바로 아래에 배치
    ensureBar();
    if (btnEl && btnEl.parentNode) btnEl.parentNode.insertBefore(barWrap, btnEl.nextSibling);
    barWrap.style.display = "flex";
    if (seekEl) seekEl.value = "0";
    updateBar();
  }
  function hideBar() { if (barWrap && barWrap.parentNode) barWrap.parentNode.removeChild(barWrap); userSeeking = false; }
  // 스트리밍본·생성본 공통 재생: 하이라이트·재생바까지 함께 연결
  function bindAndPlay(a, myGen) {
    audio = a;
    audio.playbackRate = 1.08;                          // 10% 느리게
    try { audio.preservesPitch = true; } catch (e) {}   // 음정 유지
    audio.onended = function () { if (myGen === gen) reset(); };
    audio.onerror = function () { if (myGen === gen) reset(); };
    audio.onloadedmetadata = function () { updateBar(); };
    audio.ontimeupdate = function () { if (myGen === gen && audio && audio.duration) { hiFrac(audio.currentTime / audio.duration); updateBar(); } };
    showBar();
    if (btnEl) btnEl.textContent = "⏸ 낭독 멈춤";
    audio.play().catch(function () { });
  }
  function playAudio(url, myGen) {   // blob URL 재생(생성본)
    if (!active || myGen !== gen) return;
    stopAudio();
    bindAndPlay(new Audio(url), myGen);
  }
  function stopAudio() { if (audio) { try { audio.pause(); } catch (e) {} try { audio.onerror = audio.oncanplay = audio.onended = audio.ontimeupdate = audio.onloadedmetadata = null; } catch (e) {} audio = null; } }
  function reset() { active = false; clearHi(); hideBar(); if (btnEl) btnEl.textContent = btnLabel; }
  function start(text, btn, label, opts) {
    stop();
    btnEl = btn || null; btnLabel = label || "🔊 들어주기"; active = true;
    var myGen = ++gen;
    if (btnEl) btnEl.textContent = "⏳ 음성 준비 중…";
    var date = (opts && opts.date) || null;
    var sig = date ? textSig(text) : null;   // 내용 지문(내용 바뀌면 파일명도 바뀜 → 옛 음성 안 씀)
    // ① 저장본 후보: 지문이 있으면 '내용 일치 파일'만(qt-<날짜>-<지문>.wav) — 내용이 바뀌면 새로 생성.
    //    지문이 없을 때만 미리 만든 로컬 음성(mp3/wav) 후보를 쓴다.
    var cands = sig ? [ttsBase() + "qt-" + date + "-" + sig + ".wav"]
                    : ((opts && opts.preUrls && opts.preUrls.length) ? opts.preUrls.slice() : []);
    buildHi(opts && opts.trackEl, opts && opts.preText);   // 따라 읽기 줄 목록 + 앞부분(제목·구절) 분량
    // ① 저장된 음원 후보를 실제로 로드 시도 → 존재하면 바로 재생(스트리밍)
    //    HEAD 확인은 일부 모바일에서 불안정하므로, 오디오 요소 로드 성공(=존재) 여부로 판단한다.
    (function tryStream(i) {
      if (!active || myGen !== gen) return;
      if (i >= cands.length) { doGenerate(); return; }   // 후보 모두 없음 → 생성
      var a = new Audio();
      a.preload = "auto";
      a.playbackRate = 1.08;                              // 10% 느리게
      try { a.preservesPitch = true; } catch (e) {}
      var moved = false;
      function nextOne() { if (moved) return; moved = true; try { a.pause(); } catch (e) {} tryStream(i + 1); }
      a.onerror = nextOne;                                // 파일 없음/로드 실패 → 다음 후보
      a.oncanplay = function () {                         // 로드 성공(=저장본 존재) → 이 음원을 재생
        if (moved) return; moved = true;
        if (!active || myGen !== gen) { try { a.pause(); } catch (e) {} return; }
        bindAndPlay(a, myGen);                            // 하이라이트·재생바 공통 연결
      };
      a.src = cands[i];
      try { a.load(); } catch (e) { nextOne(); }
    })(0);
    // ② 저장본이 없으면 기기에 있는 음성으로 바로 읽는다.
    //    예전에는 여기서 Gemini로 음성을 만들었지만 하루 생성량 한도가 있어
    //    "다 썼다"며 막히는 일이 잦았고, 만드는 데 1~2분씩 기다려야 했다.
    //    기기 음성은 한도가 없고 즉시 시작한다(미리 만들어 둔 음원이 있으면 ①에서 그걸 쓴다).
    function doGenerate() {
      if (!active || myGen !== gen) return;
      browserStart(text, myGen);
    }
  }
  function stop() { gen++; active = false; stopAudio(); if (synth) { try { synth.cancel(); } catch (e) {} } clearHi(); hideBar(); if (btnEl) btnEl.textContent = btnLabel; }
  function toggle(text, btn, label, opts) { if (active) stop(); else start(text, btn, label, opts); }
  // 날짜(YYYY-MM-DD)로 미리 만든 로컬 음성 후보 URL(mp3→wav)
  function preUrlsForDate(dashDate) {
    var sb = (window.SUPABASE_URL || "").replace(/\/$/, "");
    if (!sb || !dashDate) return [];
    var base = sb + "/storage/v1/object/public/tts-cache/qt-" + dashDate;
    return [base + ".mp3", base + ".wav"];
  }
  window.addEventListener("pagehide", stop);
  return { toggle: toggle, stop: stop, supported: true, preUrlsForDate: preUrlsForDate };   // 로컬음성→AI→기본음성 순으로 항상 동작
})();
window.WPCTts = WPCTts;

// ===== 1-3. 매일 말씀 묵상(QT) — Supabase qt_published 뷰(오늘 날짜 자동) =====
(function () {
  const todayBox = document.getElementById("qtToday");
  const modal = document.getElementById("qtModal");
  if (!todayBox || !modal) return;
  const dateListEl = document.getElementById("qtDateList");
  const detailEl = document.getElementById("qtDetail");
  const yearBarEl = document.getElementById("qtYearBar");
  const yearLabelEl = document.getElementById("qtYearLabel");
  const yearNewerBtn = document.getElementById("qtYearNewer"); // ‹ 최근 연도
  const yearOlderBtn = document.getElementById("qtYearOlder"); // › 지난 연도

  let entries = []; // [{date, content, title, ref}] (최신 → 과거)

  // Supabase 'qt_published' 뷰에서 매일 QT 가져오기 → 카카오톡 발송 양식과 동일한 텍스트로 합성
  function fmtKakaoDateFromIso(iso) {
    if (!iso) return "";
    const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return iso;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const dow = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"][d.getDay()];
    return `${m[1]}.${m[2]}.${m[3]} ${dow}`;
  }
  // 서식(HTML) 원고 → 평문(QT 표시용). 평문이면 그대로.
  function qtHtmlToText(html) {
    if (html == null) return "";
    const s = String(html);
    if (!/<[a-z!][\s\S]*>/i.test(s)) return s;
    // DOMParser 로 만든 문서는 화면과 떨어져 있어 그림을 받거나 스크립트(onerror 등)를 돌리지 않는다.
    // (div.innerHTML 로 풀면 화면에 붙이지 않아도 <img onerror> 가 실행된다)
    const doc = new DOMParser().parseFromString(
      s.replace(/<\/(p|div|h[1-6]|li|blockquote|tr)>/gi, "$&\n").replace(/<br\s*\/?>/gi, "\n"), "text/html");
    return ((doc.body && doc.body.textContent) || "").replace(/\n{3,}/g, "\n\n").replace(/[ \t]+\n/g, "\n").trim();
  }
  function rowToQtContent(r) {
    const dateStr = fmtKakaoDateFromIso(r.sermon_date);
    const out = [];
    out.push("📖 샬롬! 오늘의 QT입니다.");
    out.push("");
    out.push(`📅 날짜: ${dateStr}`);
    out.push("");
    if (r.title) out.push(r.title);
    if (r.scripture) out.push(r.scripture);
    out.push("");
    out.push("📖 성경 본문 (우리말 성경)");
    out.push((r.qt_bible_text || "").trim());
    out.push("");
    out.push("📝 묵상");
    out.push("");
    out.push(qtHtmlToText(r.content).trim());
    const prayer = qtHtmlToText(r.prayer).trim();
    if (prayer) { out.push(""); out.push("🙏 기도"); out.push(""); out.push(prayer); }
    return out.join("\n");
  }
  function loadQtFromSupabase() {
    if (!(window.SUPABASE_URL && window.SUPABASE_ANON_KEY)) return Promise.resolve(null);
    const u = window.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/qt_published?select=sermon_date,title,scripture,qt_bible_text,content,prayer&order=sermon_date.desc&limit=180";
    return fetch(u, { headers: { apikey: window.SUPABASE_ANON_KEY, Authorization: "Bearer " + window.SUPABASE_ANON_KEY } })
      .then((r) => r.ok ? r.json() : null)
      .then((rows) => {
        if (!rows || !rows.length) return null;
        const ymd = (iso) => { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[1]}.${m[2]}.${m[3]}` : ""; };
        return rows
          .filter((r) => r.sermon_date && (r.qt_bible_text || r.content))
          .map((r) => ({ date: ymd(r.sermon_date), content: rowToQtContent(r) }));
      })
      .catch(() => null);
  }

  // ── 갓피아(GODpia) 성경 듣기 딥링크: reading.asp?vol=<책코드>&chap=<장> ──
  const GODPIA_BASE = "https://www.godpia.com/read/reading.asp";
  const GODPIA_VOL = {
    "창세기":"gen","출애굽기":"exo","레위기":"lev","민수기":"num","신명기":"deu",
    "여호수아":"jos","사사기":"jdg","룻기":"rut","사무엘상":"1sa","사무엘하":"2sa",
    "열왕기상":"1ki","열왕기하":"2ki","역대상":"1ch","역대하":"2ch","에스라":"ezr",
    "느헤미야":"neh","에스더":"est","욥기":"job","시편":"psa","잠언":"pro",
    "전도서":"ecc","아가":"sng","이사야":"isa","예레미야":"jer","예레미야애가":"lam",
    "에스겔":"ezk","다니엘":"dan","호세아":"hos","요엘":"jol","아모스":"amo",
    "오바댜":"oba","요나":"jnh","미가":"mic","나훔":"nam","하박국":"hab",
    "스바냐":"zep","학개":"hag","스가랴":"zec","말라기":"mal","마태복음":"mat",
    "마가복음":"mrk","누가복음":"luk","요한복음":"jhn","사도행전":"act","로마서":"rom",
    "고린도전서":"1co","고린도후서":"2co","갈라디아서":"gal","에베소서":"eph","빌립보서":"php",
    "골로새서":"col","데살로니가전서":"1th","데살로니가후서":"2th","디모데전서":"1ti","디모데후서":"2ti",
    "디도서":"tit","빌레몬서":"phm","히브리서":"heb","야고보서":"jas","베드로전서":"1pe",
    "베드로후서":"2pe","요한일서":"1jn","요한이서":"2jn","요한삼서":"3jn","유다서":"jud","요한계시록":"rev",
    // 흔한 약어
    "창":"gen","출":"exo","레":"lev","민":"num","신":"deu","수":"jos","삿":"jdg","룻":"rut",
    "삼상":"1sa","삼하":"2sa","왕상":"1ki","왕하":"2ki","대상":"1ch","대하":"2ch","스":"ezr",
    "느":"neh","에":"est","욥":"job","시":"psa","잠":"pro","전":"ecc","아":"sng","사":"isa",
    "렘":"jer","애":"lam","겔":"ezk","단":"dan","호":"hos","욜":"jol","암":"amo","옵":"oba",
    "욘":"jnh","미":"mic","나":"nam","합":"hab","습":"zep","학":"hag","슥":"zec","말":"mal",
    "마":"mat","막":"mrk","눅":"luk","요":"jhn","행":"act","롬":"rom","고전":"1co","고후":"2co",
    "갈":"gal","엡":"eph","빌":"php","골":"col","살전":"1th","살후":"2th","딤전":"1ti","딤후":"2ti",
    "딛":"tit","몬":"phm","히":"heb","약":"jas","벧전":"1pe","벧후":"2pe","요일":"1jn","요이":"2jn",
    "요삼":"3jn","유":"jud","계":"rev",
  };
  // "나훔 2:1~7", "시편 119:105", "고린도전서 13:4" → 책+장으로 변환
  function godpiaUrl(ref) {
    if (!ref) return GODPIA_BASE;
    const m = String(ref).replace(/\s+/g, " ").trim().match(/([가-힣]+)\s*(\d+)\s*[:：]/);
    if (!m) return GODPIA_BASE;
    const code = GODPIA_VOL[m[1]];
    return code ? `${GODPIA_BASE}?vol=${code}&chap=${m[2]}` : GODPIA_BASE;
  }

  function digest(content) {
    const lines = content.split("\n").map((s) => s.trim()).filter(Boolean);
    const meaningful = lines.filter((l) => !/^📖|^📅|^샬롬|오늘의 QT/.test(l));
    const ref = meaningful.find((l) => /\d+\s*[:：]\s*\d+/.test(l) && l.length < 30) || "";
    const title = meaningful.find((l) => l !== ref) || meaningful[0] || "오늘의 말씀 묵상";
    return { title, ref };
  }

  function todayStr() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
  }
  // 날짜 문자열 → 비교용 숫자(YYYYMMDD). 미래 QT 숨김에 사용
  function dateNum(s) {
    const m = String(s).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
    return m ? Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]) : 0;
  }
  function todayNum() {
    const d = new Date();
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  }

  // 매일성경(성서유니온) 오늘의 본문 — GitHub 자동 작업이 매일 data/daily-bible.json 에 받아 둔다
  //   (tools/update_daily_bible.py, .github/workflows/daily-bible.yml). 해설은 매일성경 누리집 링크로.
  let dailyBible = null;
  const dailyBibleReady = fetch("data/daily-bible.json?d=" + todayStr().replace(/\./g, ""))
    .then((r) => (r.ok ? r.json() : null)).then((j) => { dailyBible = j; }).catch(() => {});
  function todayDb() {
    const days = dailyBible && dailyBible.days;
    return days ? days[todayStr().replace(/\./g, "-")] || null : null;
  }
  function openDailyBible(db) {
    const verses = (db.verses || []).map((v) => `<p class="sv-line"><sup>${escQt(v[1])}</sup>${escQt(v[2])}</p>`).join("");
    window.SlideSheet.open("오늘의 매일성경", `
      <div class="ws-pop db-pop">
        <span class="ws-date">${todayStr()} · 매일성경</span>
        ${db.title ? `<h3 class="ws-title">${escQt(db.title)}</h3>` : ""}
        <p class="ws-ref">${escQt(db.ref)}${db.hymn ? ` · 찬송가 ${escQt(db.hymn)}장` : ""}</p>
        <div class="sv-lines">${verses}</div>
        <p class="db-copy">본문: 성경전서 개역개정판(저작권 재단법인 대한성서공회) · 본문 선정: 매일성경(성서유니온선교회)</p>
        <p class="db-links"><a class="ws-more" href="https://sum.su.or.kr:8888/bible/today" target="_blank" rel="noopener">📖 매일성경 해설 보기 →</a></p>
      </div>`);
  }

  function renderToday() {
    const db = todayDb();
    if (!entries.length && !db) {
      todayBox.innerHTML = `<p class="qt-loading">아직 등록된 QT 말씀이 없습니다.</p>`;
      return;
    }
    const ts = todayStr();
    const todayEntry = entries.find((e) => e.date === ts);
    const entry = todayEntry || entries[0];
    const isToday = !!todayEntry;
    let html = "";
    if (db) {
      const first = (db.verses || []).slice(0, 2).map((v) => `<sup>${escQt(v[1])}</sup>${escQt(v[2])}`).join(" ");
      html += `
      <button class="qt-card-today db-card" id="dbOpen">
        <span class="qt-badge">오늘의 매일성경 · ${ts}</span>
        ${db.title ? `<h3 class="qt-card-title">${escQt(db.title)}</h3>` : ""}
        <p class="qt-card-ref">${escQt(db.ref)}</p>
        ${db.hymn ? `<span class="db-hymn">찬송가 ${escQt(db.hymn)}장</span>` : ""}
        <p class="db-preview">${first}</p>
        <span class="qt-card-more">눌러서 본문 전체 읽기 ↑</span>
      </button>`;
    }
    if (entry) {
      html += db
        ? `<button class="qt-church-link" id="qtOpen">✍️ ${isToday ? "오늘의 교회 QT 묵상" : "최근 교회 QT 묵상"} · ${entry.date} — ${escQt(entry.title || "")} →</button>`
        : `
      <button class="qt-card-today" id="qtOpen">
        <span class="qt-badge">${isToday ? "오늘의 QT" : "최근 QT"} · ${escQt(entry.date)}</span>
        <h3 class="qt-card-title">${escQt(entry.title || "")}</h3>
        ${entry.ref ? `<p class="qt-card-ref">${escQt(entry.ref)}</p>` : ""}
        <span class="qt-card-more">묵상 전문 읽기 →</span>
      </button>`;
    }
    todayBox.innerHTML = html;
    const dbBtn = document.getElementById("dbOpen");
    if (dbBtn) dbBtn.addEventListener("click", () => openDailyBible(db));
    const qtBtn = document.getElementById("qtOpen");
    if (qtBtn) qtBtn.addEventListener("click", () => openModal(entry.date));
  }

  const escQt = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  // QT 본문(시트 텍스트)을 제목·본문·섹션으로 구조화
  function parseQt(raw) {
    const lines = (raw || "").split("\n").map((s) => s.replace(/\s+$/g, ""));
    let date = "", title = "", ref = "";
    const sections = []; let cur = null;
    for (const ln of lines) {
      const t = ln.trim();
      if (!t) { if (cur) cur.body.push(""); continue; }
      if (/^📖/.test(t) && /(샬롬|오늘의\s*QT)/.test(t)) continue;           // 인사말 제거
      const dm = t.match(/^📅\s*날짜\s*[:：]?\s*(.+)$/);
      if (dm) { date = dm[1].trim(); continue; }                             // 날짜(한 번만)
      const hm = t.match(/^(?:📖|📝|🙏|💡|✏️|🕊️|✨|🌱|📌|✝️?)\s*(.+)$/);  // 섹션 헤더
      if (hm) { cur = { head: hm[1].trim(), body: [] }; sections.push(cur); continue; }
      if (!cur) {
        if (!title) { title = t; continue; }
        if (!ref && /\d/.test(t) && /[:：~∼\-장절,\s]/.test(t) && t.length <= 32) { ref = t; continue; }
        title += " " + t; continue;
      }
      cur.body.push(t);
    }
    return { date, title, ref, sections };
  }

  function qtParas(lines) {
    const out = []; let buf = [];
    for (const l of lines) { if (l === "") { if (buf.length) { out.push(buf.join("\n")); buf = []; } } else buf.push(l); }
    if (buf.length) out.push(buf.join("\n"));
    return out;
  }

  // 자료에 존재하는 연도 목록(최신 → 과거). entries는 최신순 정렬 상태.
  function qtYears() {
    const seen = [];
    for (const e of entries) { const y = e.date.slice(0, 4); if (!seen.includes(y)) seen.push(y); }
    return seen;
  }
  // 해당 연도에서 가장 최근 묵상 날짜(entries가 최신순이라 첫 매치)
  function latestDateOfYear(y) {
    const e = entries.find((x) => x.date.slice(0, 4) === y);
    return e ? e.date : null;
  }
  // 연도 넘김 바 상태 갱신 — 현재 보고 있는 날짜의 연도를 표시하고 양끝에서 화살표 비활성화
  function updateYearBar(activeDate) {
    if (!yearBarEl) return;
    if (!entries.length) { yearBarEl.hidden = true; return; }
    yearBarEl.hidden = false;
    const years = qtYears();
    const y = String(activeDate).slice(0, 4);
    if (yearLabelEl) yearLabelEl.textContent = y + "년";
    const idx = years.indexOf(y);
    if (yearNewerBtn) yearNewerBtn.disabled = idx <= 0;                       // 더 최근 연도 없음
    if (yearOlderBtn) yearOlderBtn.disabled = idx < 0 || idx >= years.length - 1; // 더 지난 연도 없음
  }
  // dir: -1 = 최근 연도로, +1 = 지난 연도로
  function jumpYear(dir) {
    const years = qtYears();
    const act = dateListEl.querySelector(".qt-dl-item.active");
    const cy = act ? act.dataset.date.slice(0, 4) : (years[0] || "");
    const target = years[years.indexOf(cy) + dir];
    if (!target) return;
    const d = latestDateOfYear(target);
    if (d) showDetail(d);
  }

  function buildDateList(activeDate) {
    dateListEl.innerHTML = entries
      .map((e) => `<button class="qt-dl-item${e.date === activeDate ? " active" : ""}" data-date="${e.date}">${e.date}</button>`)
      .join("");
  }

  function dotToDash(d) { const m = String(d).match(/(\d{4})\D(\d{1,2})\D(\d{1,2})/); return m ? `${m[1]}-${("0" + m[2]).slice(-2)}-${("0" + m[3]).slice(-2)}` : d; }

  function showDetail(date) {
    const e = entries.find((x) => x.date === date);
    if (!e) return;
    if (window.WPCTts) window.WPCTts.stop();   // 날짜 바꾸면 이전 낭독 정지
    const p = parseQt(e.content);
    const secHtml = p.sections.map((s) => `
      <h4 class="qt-d-head">${escQt(s.head)}</h4>
      <div class="qt-d-sec">${qtParas(s.body).map((par) => `<p>${escQt(par)}</p>`).join("")}</div>`).join("");
    detailEl.innerHTML = `
      <div class="qt-d-top">
        <span class="qt-d-date">${escQt(p.date || e.date)}</span>
        ${p.title ? `<h3 class="qt-d-title">${escQt(p.title)}</h3>` : ""}
        ${p.ref ? `<p class="qt-d-ref">${escQt(p.ref)}</p>` : ""}
        <a class="qt-d-daily-link" href="https://sum.su.or.kr:8888/bible/today" target="_blank" rel="noopener">📖 매일성경에서 오늘의 묵상 보기 →</a>
      </div>
      <div class="qt-d-controls">
        <button type="button" class="qt-d-listen" id="qtTtsBtn" style="border:0;font:inherit;cursor:pointer">🔊 오늘의 말씀 듣기</button>
      </div>
      ${secHtml || `<div class="qt-d-sec"><p>${escQt(e.content)}</p></div>`}`;
    (function wireTts() {
      const btn = detailEl.querySelector("#qtTtsBtn");
      if (!btn) return;
      if (!(window.WPCTts && window.WPCTts.supported)) { btn.style.display = "none"; return; }
      const parts = [];
      if (p.title) parts.push(p.title);
      if (p.ref) parts.push(p.ref);
      (p.sections || []).forEach((s) => { const h = String(s.head || "").replace(/[^가-힣A-Za-z0-9\s]/g, " ").trim(); if (h) parts.push(h); if (s.body) parts.push(s.body); });
      let readText = parts.join(". ");
      if (!readText.trim()) readText = e.content;
      const dd = dotToDash(date);
      const preText = [p.title || "", p.ref || ""].filter(Boolean).join(" ");
      btn.onclick = () => window.WPCTts.toggle(readText, btn, "🔊 오늘의 말씀 듣기", { date: dd, trackEl: detailEl, preText: preText });
    })();
    const items = [...dateListEl.querySelectorAll(".qt-dl-item")];
    items.forEach((b) => b.classList.toggle("active", b.dataset.date === date));
    const act = dateListEl.querySelector(".qt-dl-item.active");
    if (act && act.scrollIntoView) act.scrollIntoView({ inline: "center", block: "nearest" });
    detailEl.scrollTop = 0;
    updateYearBar(date);
  }

  function openModal(date) {
    buildDateList(date);
    showDetail(date);
    modal.hidden = false;
    document.body.style.overflow = "hidden";
  }
  function closeModal() {
    if (window.WPCTts) window.WPCTts.stop();
    modal.hidden = true;
    document.body.style.overflow = "";
  }

  dateListEl.addEventListener("click", (e) => {
    const b = e.target.closest(".qt-dl-item");
    if (b) showDetail(b.dataset.date);
  });
  if (yearNewerBtn) yearNewerBtn.addEventListener("click", () => jumpYear(-1));
  if (yearOlderBtn) yearOlderBtn.addEventListener("click", () => jumpYear(1));
  modal.addEventListener("click", (e) => { if (e.target.hasAttribute("data-close")) closeModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) closeModal(); });

  function afterEntries() {
    entries = entries
      .filter((e) => e.date && e.content)
      .filter((e) => dateNum(e.date) <= todayNum())
      .map((e) => ({ ...e, ...digest(e.content) }));
    entries.sort((a, b) => (a.date < b.date ? 1 : -1));
    renderToday();
    const wantOpen =
      location.hash === "#qt-open" ||
      new URLSearchParams(location.search).get("qt") === "open";
    if (wantOpen && entries.length) {
      const ts = todayStr();
      openModal(entries.find((e) => e.date === ts) ? ts : entries[0].date);
    }
  }

  // QT는 Supabase qt_published 뷰에서만 가져온다(구글시트 레거시 제거 — 2026-06-30)
  Promise.all([loadQtFromSupabase().catch(() => null), dailyBibleReady]).then(([sb]) => {
    entries = sb || [];
    afterEntries();
  }).catch(() => {
    todayBox.innerHTML = `<p class="qt-loading">오늘의 말씀을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>`;
  });
})();

// ===== 2. 주보 보관함: 월 필터 + 검색 =====
const bulletinList = document.getElementById("bulletinList");
const bulletinMonth = document.getElementById("bulletinMonth");
const bulletinSearch = document.getElementById("bulletinSearch");
const bulletinEmpty = document.getElementById("bulletinEmpty");

// 월 목록: 실제 게시된 주보(SB_BULLETINS, bdate) + 예전 방식 주보(BULLETINS)에서 만든다. 고르던 달은 유지.
function buildMonthOptions() {
  const months = [];
  const add = (value, label) => { if (value && !months.find((m) => m.value === value)) months.push({ value, label }); };
  (typeof SB_BULLETINS !== "undefined" ? SB_BULLETINS : []).forEach((b) => {
    const m = String(b.bdate || "").match(/^(\d{4})-(\d{2})/);
    if (m) add(`${m[1]}-${m[2]}`, `${m[1]}년 ${+m[2]}월`);
  });
  BULLETINS.forEach((b) => add(b.month, b.monthLabel));
  months.sort((a, b) => b.value.localeCompare(a.value));
  BULLETIN_MONTHS = months;
  // 처음에는 가장 최근 주보가 있는 달만 보여 준다(10월 주보가 올라오면 자동으로 10월).
  const cur = bulletinMonthPicked ? (bulletinMonth.value || "all") : (months[0] ? months[0].value : "all");
  bulletinMonth.innerHTML =
    `<option value="all">전체 보기</option>` +
    months.map((m) => `<option value="${m.value}">${m.label}</option>`).join("");
  bulletinMonth.value = months.find((m) => m.value === cur) ? cur : "all";
}
let BULLETIN_MONTHS = [];
let bulletinMonthPicked = false;
// 목록 아래 '지난 주보' — 다른 달은 접어 두고 글자 단추로만 보여 준다
function renderBulletinMonthLinks(month, searching) {
  let el = document.getElementById("bulletinMonths");
  if (!el) {
    el = document.createElement("div");
    el.id = "bulletinMonths"; el.className = "bulletin-months";
    bulletinEmpty.parentNode.insertBefore(el, bulletinEmpty.nextSibling);
    el.addEventListener("click", (e) => {
      const t = e.target.closest("[data-month]");
      if (!t) return;
      bulletinMonthPicked = true;
      bulletinMonth.value = t.getAttribute("data-month");
      bulletinSearch.value = "";
      renderBulletins();
      const sec = document.getElementById("archive");
      if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }
  const others = BULLETIN_MONTHS.filter((m) => m.value !== month);
  if (searching || !others.length) { el.innerHTML = ""; return; }
  el.innerHTML = `<span class="bm-label">${month === "all" ? "달별로 보기" : "지난 주보"}</span>` +
    others.map((m) => `<button type="button" class="bm-link" data-month="${m.value}">${m.label}</button>`).join("") +
    (month !== "all" ? `<button type="button" class="bm-link bm-all" data-month="all">전체 보기</button>` : "");
}

// ----- 주보 검색: 날짜('8월 9일'·'8/9'·'2026.8.9'·'8월'·'9일'), 주차('8월 둘째 주'), 제목, 본문('창 15'·'창세기 12장')을 모두 알아듣는다 -----
const BIBLE_ABBR = [["창세기","창"],["출애굽기","출"],["레위기","레"],["민수기","민"],["신명기","신"],["여호수아","수"],["사사기","삿"],["룻기","룻"],
  ["사무엘상","삼상"],["사무엘하","삼하"],["열왕기상","왕상"],["열왕기하","왕하"],["역대상","대상"],["역대하","대하"],["에스라","스"],["느헤미야","느"],
  ["에스더","에"],["욥기","욥"],["시편","시"],["잠언","잠"],["전도서","전"],["아가","아"],["이사야","사"],["예레미야애가","애"],["예레미야","렘"],
  ["에스겔","겔"],["다니엘","단"],["호세아","호"],["요엘","욜"],["아모스","암"],["오바댜","옵"],["요나","욘"],["미가","미"],["나훔","나"],["하박국","합"],
  ["스바냐","습"],["학개","학"],["스가랴","슥"],["말라기","말"],["마태복음","마"],["마가복음","막"],["누가복음","눅"],["요한복음","요"],["사도행전","행"],
  ["로마서","롬"],["고린도전서","고전"],["고린도후서","고후"],["갈라디아서","갈"],["에베소서","엡"],["빌립보서","빌"],["골로새서","골"],
  ["데살로니가전서","살전"],["데살로니가후서","살후"],["디모데전서","딤전"],["디모데후서","딤후"],["디도서","딛"],["빌레몬서","몬"],["히브리서","히"],
  ["야고보서","약"],["베드로전서","벧전"],["베드로후서","벧후"],["요한일서","요일"],["요한이서","요이"],["요한삼서","요삼"],["유다서","유"],["요한계시록","계"]];
const BIBLE_RE = new RegExp("(" + BIBLE_ABBR.map((b) => b[0]).sort((a, b) => b.length - a.length).join("|") + ")(?=\\s*\\d)", "g");
const BIBLE_MAP = Object.fromEntries(BIBLE_ABBR);
// 글자 비교용으로 고르게 만든다: 띄어쓰기 없애기, 성경 이름은 줄임말로, '15장 1~6절' → '15:1-6'
function normText(s) {
  return String(s || "").toLowerCase()
    .replace(BIBLE_RE, (m) => BIBLE_MAP[m])
    .replace(/(\d)\s*장\s*/g, "$1:").replace(/(\d)\s*절/g, "$1")
    .replace(/[~～–—]/g, "-").replace(/\s+/g, "");
}
// 검색어에서 날짜 조건을 떼어 낸다 → { y, m, d, rest }
function parseBulletinQuery(q) {
  let s = " " + q + " ", y = null, m = null, d = null;
  const take = (re, fn) => { const r = s.match(re); if (r) { fn(r); s = s.replace(r[0], " "); return true; } return false; };
  take(/(\d{4})\s*[년.\-\/]\s*(\d{1,2})\s*[월.\-\/]\s*(\d{1,2})\s*일?/, (r) => { y = +r[1]; m = +r[2]; d = +r[3]; }) ||
  take(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/, (r) => { m = +r[1]; d = +r[2]; }) ||
  take(/(^|[^\d:])(\d{1,2})\s*[\/.]\s*(\d{1,2})(?![\d:])/, (r) => { m = +r[2]; d = +r[3]; });
  if (y === null) take(/(\d{4})\s*년?(?!\s*[.\-\/]?\s*\d)/, (r) => { y = +r[1]; });
  if (m === null) take(/(\d{1,2})\s*월(?!\s*\d)/, (r) => { m = +r[1]; });
  if (d === null) take(/(^|\s)(\d{1,2})\s*일(?![가-힣])/, (r) => { d = +r[2]; });
  return { y, m, d, rest: s.trim() };
}

function bulletinMatches(b, month, q) {
  const bd = String(b.bdate || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (month !== "all" && (!bd || `${bd[1]}-${bd[2]}` !== month)) return false;
  if (!q) return true;
  const p = parseBulletinQuery(q);
  if (bd) {
    if (p.y !== null && +bd[1] !== p.y) return false;
    if (p.m !== null && +bd[2] !== p.m) return false;
    if (p.d !== null && +bd[3] !== p.d) return false;
  } else if (p.y !== null || p.m !== null || p.d !== null) return false;
  if (!p.rest) return true;
  const d = b.data || {};
  // 성경 본문으로 찾기('창 15', '창세기 12장', '창세기 13장 7절'): 같은 책·장이고, 절을 적었으면 본문 범위 안에 들 때
  const nq = normText(p.rest);
  const qr = nq.match(BIBLE_REF_Q);
  if (qr) {
    const v = qr[3] ? +qr[3] : null;
    return bibleRefs(normText(b.scripture)).some((r) => r.book === qr[1] && r.ch === +qr[2] && (v === null || r.v1 === null || (v >= r.v1 && v <= r.v2)));
  }
  const raw = `${b.title || ""} ${b.scripture || ""} ${d.week || ""} ${b.preacher || ""} ${d.headline || ""}`;
  const hay = normText(raw) + "|" + raw.toLowerCase().replace(/\s+/g, "");   // 줄임말로 바꾼 것 + 원래 글자(‘창세기’만 쳐도 찾게)
  if (hay.includes(nq)) return true;
  // 여러 낱말이면(숫자 없는 낱말끼리) 모두 들어 있을 때
  const words = p.rest.split(/\s+/).filter(Boolean);
  return words.length > 1 && !/\d/.test(p.rest) && words.every((w) => hay.includes(normText(w)));
}
const BIBLE_ABBR_ALT = BIBLE_ABBR.map((b) => b[1]).sort((a, b) => b.length - a.length).join("|");
const BIBLE_REF_Q = new RegExp("^(" + BIBLE_ABBR_ALT + ")(\\d+):?(?:(\\d+)(?:-\\d+)?)?$");
function bibleRefs(s) {
  const out = [], re = new RegExp("(" + BIBLE_ABBR_ALT + ")(\\d+)(?::(\\d+)(?:-(\\d+))?)?", "g");
  let m;
  while ((m = re.exec(s))) out.push({ book: m[1], ch: +m[2], v1: m[3] ? +m[3] : null, v2: m[4] ? +m[4] : (m[3] ? +m[3] : null) });
  return out;
}

function bulletinCardHTML(b, idx) {
  return `
    <button class="bulletin-card" data-idx="${idx}">
      <span class="b-week">${b.week}</span>
      <span class="b-date">${b.dateLabel}</span>
      <h4>${b.title}</h4>
      <p class="b-ref">${b.scripture}</p>
      <span class="b-more">주보 보기 →</span>
    </button>`;
}

// Supabase에 게시된 주보(bulletins_public) — 헌금 금액은 뷰에서 이미 제외됨
let SB_BULLETINS = [];
function escB(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
function sbBulletinCardHTML(b, i) {
  const d = b.data || {};
  const dl = String(b.bdate || "").slice(0, 10).replace(/-/g, ". ");
  const paper = paperOf(b);
  if (paper) paperCss();
  return `${paper ? '<div class="pb-wrap">' : ""}
    <button class="bulletin-card" data-sb="${i}">
      <span class="b-week">${escB(d.week || "주보")}</span>
      <span class="b-date">${escB(dl)}</span>
      <h4>${escB(b.title || "(제목 없음)")}</h4>
      <p class="b-ref">${escB(b.scripture || "")}</p>
      <span class="b-more">주보 보기 →</span>
    </button>${paper ? `<button type="button" class="pb-card" data-paper-sb="${i}">종이 주보 그대로 보기</button></div>` : ""}`;
}

function renderBulletins() {
  const q = bulletinSearch.value.trim().toLowerCase();
  const month = q ? "all" : (bulletinMonth.value || "all");   // 검색할 때는 모든 달에서 찾는다
  const sbItems = SB_BULLETINS.map((b, i) => ({ b, i })).filter(({ b }) => bulletinMatches(b, month, q));
  const items = BULLETINS.map((b, i) => ({ b, i })).filter(({ b }) => {
    const monthOk = month === "all" || b.month === month;
    const text = `${b.title} ${b.scripture} ${b.dateLabel} ${b.week} ${b.preacher}`.toLowerCase();
    const searchOk = !q || text.includes(q);
    return monthOk && searchOk;
  });
  bulletinList.innerHTML =
    sbItems.map(({ b, i }) => sbBulletinCardHTML(b, i)).join("") +
    items.map(({ b, i }) => bulletinCardHTML(b, i)).join("");
  // 로그인하지 않은 분께는 목록 위에 안내 한 줄만
  const ask = sbItems.some(({ b }) => b.data && b.data.has_paper === true) && window.ChurchSignedIn && !window.ChurchSignedIn();
  let row = document.getElementById("paperAsk");
  if (ask && !row) { paperCss(); row = document.createElement("div"); row.id = "paperAsk"; row.innerHTML = PAPER_LOGIN; bulletinList.before(row); }
  if (row) row.hidden = !ask;
  bulletinEmpty.hidden = (items.length + sbItems.length) > 0;
  renderBulletinMonthLinks(month, !!q);
}

function loadSBBulletins() {
  if (!bulletinList || !(window.SUPABASE_URL && window.SUPABASE_ANON_KEY)) return;
  const u = window.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/bulletins_public?select=*&order=bdate.desc&limit=400";
  sbBulletinFetch(u)
    .then((rows) => { SB_BULLETINS = rows || []; if (SB_BULLETINS.length) { buildMonthOptions(); renderBulletins(); } })
    .catch(() => {});
}

if (bulletinList) {
  buildMonthOptions();
  renderBulletins();
  loadSBBulletins();
  bulletinMonth.addEventListener("change", () => { bulletinMonthPicked = true; renderBulletins(); });
  bulletinSearch.addEventListener("input", renderBulletins);
}

// ===== 3. 주보 상세 모달 =====
const modal = document.getElementById("bulletinModal");
const modalBody = document.getElementById("modalBody");

function openBulletin(idx) {
  const b = BULLETINS[idx];
  if (!b) return;
  modalBody.innerHTML = `
    <span class="m-eyebrow">${b.week} · 주일 낮 예배</span>
    <h3 id="modalTitle" class="m-title">${b.title}</h3>
    <p class="m-sub">${b.dateLabel} · ${b.scripture} · ${b.preacher}</p>
    <blockquote class="m-quote">${b.quote}</blockquote>

    <h4 class="m-head">예배 순서</h4>
    <ol class="m-order">${b.order.map((o) => `<li>${o}</li>`).join("")}</ol>

    <h4 class="m-head">이 주의 말씀 강해</h4>
    <ul class="m-extra">
      <li>${b.wed}</li>
      <li>${b.dawn}</li>
      <li>${b.qt}</li>
    </ul>

    <h4 class="m-head">한 주의 소식</h4>
    <ol class="m-news">
      ${(b.news || []).map((n) => `<li><strong>${n.title}</strong><span>${n.detail}</span></li>`).join("")}
    </ol>

    <h4 class="m-head">향기로운 예물</h4>
    <div class="m-offering">
      ${(b.offering || []).map((o) => `<div class="m-off-row"><span class="m-off-cat">${o.cat}</span><span class="m-off-names">${o.names.split(" · ").map((n) => `<span>${n}</span>`).join("")}</span></div>`).join("")}
    </div>

    ${b.book ? `
    <h4 class="m-head">Faith &amp; Books</h4>
    <div class="m-book">
      <p class="m-book-title">「${b.book.title}」 · ${b.book.author} <span>(${b.book.publisher})</span></p>
      <p class="m-book-text">${b.book.text}</p>
    </div>` : ""}

    <p class="m-note">* 감사한 마음으로 드린 예물의 명단만 안내하며, 헌금 금액 내역은 게시하지 않습니다.</p>`;
  modal.hidden = false;
  document.body.style.overflow = "hidden";
}

// 설교 카드 클릭 시: 요약 설교 보기
function openSermonSummary(idx) {
  const b = BULLETINS[idx];
  if (!b || !b.summary || !modal || !modalBody) return;
  const s = b.summary;
  modalBody.innerHTML = `
    <span class="m-eyebrow">${b.dateLabel} · 주일 낮 예배 · 설교 요약</span>
    <h3 id="modalTitle" class="m-title">${s.heading}</h3>
    <p class="m-sub">${b.scripture} · ${b.preacher}</p>

    <h4 class="m-head">${s.sectionTitle}</h4>
    <div class="sm-points">
      ${s.points.map((p) => `<div class="sm-point"><strong>${p.lead}</strong><p>${p.text}</p></div>`).join("")}
    </div>

    <div class="sm-apply">
      <span class="sm-apply-tag">🌱 적용 및 결단</span>
      <p>${s.apply}</p>
      ${s.applyRef ? `<span class="sm-apply-ref">${s.applyRef}</span>` : ""}
    </div>`;
  modal.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeModal() {
  modal.hidden = true;
  document.body.style.overflow = "";
}

// ===== 종이 주보 그대로 보기 (2026-12-29 목사님) — 그림은 비공개 보관함에 있고 정회원만 열린다(js/paper-bulletin.js) =====
// 정회원: data.paper 가 있으면 단추 / 로그인하지 않은 분: data.has_paper 면 로그인 안내 / 외부 성도·승인 대기: 아무것도 보이지 않음
const PAPER_V = "20270102first";
function paperMember() { return !!(window.ChurchSignedIn && window.ChurchSignedIn()) && !(window.ChurchPending && window.ChurchPending()) && !(window.ChurchOutside && window.ChurchOutside()); }
function paperOf(b) { const p = b && b.data && b.data.paper; return paperMember() && p && p.dir && Array.isArray(p.files) && p.files.length ? p : null; }
let paperCssOk = null;
function paperCss() {
  if (!paperCssOk) paperCssOk = new Promise((ok) => {
    const l = document.createElement("link"); l.id = "paperCss"; l.rel = "stylesheet"; l.href = `css/paper-bulletin.css?v=${PAPER_V}`;
    l.onload = l.onerror = ok; document.head.appendChild(l);
  });
  return paperCssOk;
}
let paperJs = null;
function withPaper(fn, fail) {
  if (!paperJs) paperJs = new Promise((ok, no) => {
    const s = document.createElement("script"); s.src = `js/paper-bulletin.js?v=${PAPER_V}`; s.onload = ok;
    s.onerror = () => { paperJs = null; s.remove(); no(); }; document.body.appendChild(s);
  });
  Promise.all([paperJs, paperCss()]).then(() => fn(window.PaperBulletin)).catch(() => fail ? fail() : alert("종이 주보를 불러오지 못했습니다. 잠시 뒤에 다시 눌러 주세요."));
}
// more = 종이 주보 아래 「말씀 자료 보기」를 눌렀을 때 할 일(없으면 단추도 없다), fail = 종이 주보를 못 열 때 할 일
function openPaper(b, more, fail) {
  const p = paperOf(b), m = String(b.bdate || "").match(/^\d{4}-(\d{2})-(\d{2})/);
  if (p) withPaper((v) => v.open(p, "종이 주보" + (m ? ` · ${+m[1]}월 ${+m[2]}일` : ""), more), fail);
}
const PAPER_LOGIN = `<div class="pb-row"><p><b>종이 주보 그대로 보기</b>노진교회 성도님은 로그인하시면 인쇄된 주보도 보실 수 있습니다</p><button type="button" class="pb-go line" data-mo="login">로그인하고 보기</button></div>`;
function paperRow(b) {
  if (paperOf(b)) { paperCss(); return `<div class="pb-row"><p><b>인쇄된 주보 모양으로도 보실 수 있습니다</b>교회에서 받으신 종이 주보와 내용이 같습니다</p><button type="button" class="pb-go" data-paper>종이 주보 그대로 보기</button></div>`; }
  if (b && b.data && b.data.has_paper === true && window.ChurchSignedIn && !window.ChurchSignedIn()) { paperCss(); return PAPER_LOGIN; }
  return "";
}
// PDF 원본 단추: 비공개 자리(pdf_path)가 있으면 짧은 주소로, 없으면 예전 주소로
function pdfBtn(d, label) {
  if (d.pdf_path) return paperMember() ? `<button type="button" class="btn btn-line" data-pdf-path="${escB(d.pdf_path)}">${label}</button>` : "";
  return d.pdf_url ? `<a class="btn btn-line" href="${escB(d.pdf_url)}" target="_blank" rel="noopener">${label}</a>` : "";
}
document.addEventListener("click", (e) => {
  const t = e.target.closest && e.target.closest("[data-pdf-path]");
  if (t) withPaperFile(t.getAttribute("data-pdf-path"));
});
function withPaperFile(path) { withPaper((v) => v.openFile(path)); }

// Supabase 게시 주보 — 공용 렌더러(js/bulletin-render.js)로 완성된 주보 화면을 새 탭에 연다(헌금 금액 없음).
// PDF를 함께 올린 주보도 내용이 있으면 완성된 화면을 먼저 보여 준다(2026-09-29 목사님 요청).
// 예배 순서·본문 등 내용 없이 PDF만 올린 주보일 때만 PDF를 연다.
function bulletinHasContent(b) {
  const d = (b && b.data) || {};
  return (d.order || []).some((o) => o && (o.name || o.detail)) || !!(d.headline || d.summary || d.notices);
}
function openPublicBulletinView(b) {
  if (!b) return;
  const pdfPath = b.data && b.data.pdf_path, pdfUrl = b.data && b.data.pdf_url;
  if (window.BulletinRender && (bulletinHasContent(b) || !(pdfPath || pdfUrl))) { window.BulletinRender.open(b, { amounts: false }); return; }
  if (pdfPath) { withPaperFile(pdfPath); return; }
  if (pdfUrl) { window.open(pdfUrl, "_blank", "noopener"); return; }
  alert("주보 보기를 불러오지 못했습니다. 페이지를 새로고침해 주세요.");
}

if (modal) {
  if (bulletinList) bulletinList.addEventListener("click", (e) => {
    const pa = e.target.closest("[data-paper-sb]");
    if (pa) { openPaper(SB_BULLETINS[Number(pa.dataset.paperSb)]); return; }
    const card = e.target.closest(".bulletin-card");
    if (!card) return;
    if (card.dataset.sb != null) { openPublicBulletinView(SB_BULLETINS[Number(card.dataset.sb)]); return; }
    openBulletin(Number(card.dataset.idx));
  });
  modal.addEventListener("click", (e) => {
    if (e.target.hasAttribute("data-close")) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modal.hidden) closeModal();
  });
}

// ===== 3-2. 앱 설치 안내 배너 (PWA) =====
(function () {
  const bar = document.getElementById("installBar");
  if (!bar) return;
  const goBtn = document.getElementById("installGo");
  const closeBtn = document.getElementById("installClose");
  const msg = document.getElementById("installMsg");

  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
  const dismissed = localStorage.getItem("installDismissed") === "1";
  if (isStandalone || dismissed) return; // 이미 설치했거나 닫았으면 표시 안 함

  let deferredPrompt = null;

  // 기기 판별: iOS(아이폰·아이패드)는 프로그램 설치 미지원 → 안내만 가능
  const ua = window.navigator.userAgent;
  const isIOS =
    /iphone|ipad|ipod/i.test(ua) ||
    // 아이패드OS 사파리는 UA가 'Macintosh'로 보고됨 → 터치 지원으로 보정
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isIOSNonSafari = isIOS && /crios|fxios|edgios|naver|kakaotalk|daum/i.test(ua);

  // 안드로이드/크롬·엣지(데스크톱): 설치 프롬프트 가로채기
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    msg.textContent = "홈 화면에 추가하여 앱처럼 사용하세요.";
    goBtn.textContent = "설치";
    goBtn.hidden = false;
    bar.hidden = false;
  });

  goBtn.addEventListener("click", async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      bar.hidden = true;
    } else if (isIOS) {
      showIosGuide(); // iOS는 설치 API가 없으므로 수동 추가 방법을 안내
    }
  });

  closeBtn.addEventListener("click", () => {
    bar.hidden = true;
    localStorage.setItem("installDismissed", "1");
  });

  // iOS: beforeinstallprompt 미지원 → '방법' 버튼으로 안내 모달 제공
  if (isIOS && !isStandalone) {
    msg.textContent = isIOSNonSafari
      ? "Safari에서 ‘홈 화면에 추가’로 설치할 수 있어요."
      : "공유 → ‘홈 화면에 추가’로 설치하세요.";
    goBtn.textContent = "방법 보기";
    goBtn.hidden = false;
    bar.hidden = false;
  }

  function showIosGuide() {
    let m = document.getElementById("iosGuideModal");
    if (!m) {
      const shareSvg =
        '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#1A3A2F" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4"/><path d="M8.5 7.5 12 4l3.5 3.5"/><rect x="5" y="11" width="14" height="9" rx="2"/></svg>';
      const safariSteps =
        '<li><span class="ios-step-no">1</span><div>화면 아래(아이패드는 위)의 <b>공유 버튼</b> <span class="ios-share">' + shareSvg + '</span> 을 누릅니다.</div></li>' +
        '<li><span class="ios-step-no">2</span><div>메뉴를 내려 <b>‘홈 화면에 추가’</b> 를 누릅니다.</div></li>' +
        '<li><span class="ios-step-no">3</span><div>오른쪽 위 <b>‘추가’</b> 를 누르면 홈 화면에 ○○교회 앱이 생깁니다.</div></li>';
      const note = isIOSNonSafari
        ? '<p class="ios-note">※ 지금 브라우저(크롬 등)에서는 설치가 제한될 수 있어요. <b>Safari</b>로 <b>nojin.kr</b>을 연 뒤 위 방법으로 진행해 주세요.</p>'
        : '<p class="ios-note">※ 아이폰·아이패드는 이렇게 ‘홈 화면에 추가’ 방식으로만 앱을 설치할 수 있어요(애플 정책).</p>';
      m = document.createElement("div");
      m.id = "iosGuideModal";
      m.className = "modal";
      m.hidden = true;
      m.innerHTML =
        '<div class="modal-backdrop" data-iclose></div>' +
        '<div class="modal-box modal-box-ios" role="dialog" aria-modal="true" aria-label="앱 설치 방법">' +
          '<button class="modal-close" data-iclose aria-label="닫기">&times;</button>' +
          '<div class="ios-guide">' +
            '<img src="images/icon-192.png?v=20260926icon2" class="ios-guide-icon" alt="" />' +
            '<h3>홈 화면에 앱 추가하기</h3>' +
            '<p class="ios-guide-sub">아이폰·아이패드는 아래 방법으로 설치합니다.</p>' +
            '<ol class="ios-steps">' + safariSteps + '</ol>' +
            note +
          '</div>' +
        '</div>';
      document.body.appendChild(m);
      m.addEventListener("click", (e) => { if (e.target.hasAttribute("data-iclose")) m.hidden = true; });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !m.hidden) m.hidden = true; });
    }
    m.hidden = false;
  }
})();

// (헤더 스크롤·모바일 메뉴 로직은 js/layout.js로 이관됨)

// ===== 4. 홈 '이번 주 말씀' 하이라이트 =====
const homeSermon = document.getElementById("homeSermon");
if (homeSermon && typeof BULLETINS !== "undefined" && BULLETINS.length) {
  const b = BULLETINS[0];
  homeSermon.innerHTML = `
    <span class="hs-date">${b.dateLabel} · 주일 낮 예배</span>
    <h3 class="hs-title">${b.title}</h3>
    <p class="hs-ref">${b.scripture} · ${b.preacher}</p>
    <blockquote class="hs-quote">${b.quote}</blockquote>
    <a class="btn btn-line" href="word.html">설교 더 보기 →</a>`;
}

// ===== 4b. 홈 '이번 주 주보' 미리보기 — 게시된 주보(bulletins_public) 중 최신 1건 =====
const homeBulletin = document.getElementById("homeBulletin");
// 한 화면씩 넘어가는 페이지용 '주보 요약 카드' — 전체 주보(#homeBulletin)는 팝업(#pop-bulletin) 안에 있다
const homeBulletinBrief = document.getElementById("homeBulletinBrief");
const setBrief = (html) => { if (homeBulletinBrief) homeBulletinBrief.innerHTML = html; };
if (homeBulletin) {
  // 정회원이 「이번 주 주보」를 누르면(첫 화면 단추·주보 전체 보기·메뉴·#pop-bulletin) 종이 주보가 먼저 뜬다(2027-01-02 목사님).
  // 종이 주보가 없는 주보, 로그인하지 않은 분·외부 성도·승인 대기는 예전처럼 큰 글씨 주보 창이 열린다.
  let paperFirst = null, paperWait = false;     // 주보를 받기 전에 눌렀으면 기다렸다가 연다
  const textBulletin = (onclose) => window.SitePopup && window.SitePopup.open("pop-bulletin", null, { raw: true, onclose });
  const endWait = () => { if (paperWait) { paperWait = false; if (!(paperFirst && paperFirst())) textBulletin(); } };
  if (window.SitePopup && window.SitePopup.before) window.SitePopup.before["pop-bulletin"] = () => {
    if (paperFirst) return paperFirst();
    if (!paperMember()) return false;
    paperWait = true; setTimeout(endWait, 5000);
    return true;
  };
  if (!(window.SUPABASE_URL && window.SUPABASE_ANON_KEY)) {
    homeBulletin.innerHTML = `<p class="qt-loading">아직 게시된 주보가 없습니다.</p>`;
    setBrief(`<p class="qt-loading">아직 게시된 주보가 없습니다.</p>`);
  } else {
    const u = window.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/bulletins_public?select=*&order=bdate.desc&limit=2";
    // 로그인한 분은 그 열쇠로 — 그래야 향기로운 예물 명단(로그인한 분만, member_only_20261005.sql)이 보인다(2026-10-09).
    // 예전엔 늘 익명 열쇠로 불러 로그인해도 명단이 안 보였다. 열쇠가 낡았으면(401) 익명으로 다시.
    const homeTok = (() => {
      try {
        const ref = new URL(window.SUPABASE_URL).hostname.split(".")[0];
        const s = JSON.parse(sessionStorage.getItem("sb-" + ref + "-auth-token") || "null");
        const ss = s && (s.currentSession || s);
        return (ss && ss.access_token) || "";
      } catch (e) { return ""; }
    })();
    const getHomeB = (tok) => fetch(u, { headers: { apikey: window.SUPABASE_ANON_KEY, Authorization: "Bearer " + (tok || window.SUPABASE_ANON_KEY) } })
      .then((r) => (r.status === 401 && tok ? getHomeB("") : r.ok ? r.json() : []));
    getHomeB(homeTok)
      .then((rows) => {
        const b = rows && rows[0];
        const prevB = rows && rows[1];
        const sermonBanner = document.getElementById("heroSermonBanner");
        if (sermonBanner && b && b.title && !sermonBanner.dataset.wed) {   // 수요일 저녁 8시~목요일 낮엔 js/wed-notes.js 가 '수요기도회 말씀'으로 바꿔 둔다
          const t = sermonBanner.querySelector(".hsb-title"), r = sermonBanner.querySelector(".hsb-ref");
          const lb = sermonBanner.querySelector(".hsb-label");
          if (lb) lb.textContent = sermonWhen(b.bdate).label;   // 오늘의 설교 / 지난 주일 설교 / 이번 주일 설교
          if (t) t.textContent = b.title;
          if (r) r.textContent = [b.scripture, b.preacher].filter(Boolean).join(" · ");
        }
        if (!b) {
          homeBulletin.innerHTML = `<p class="qt-loading">아직 게시된 주보가 없습니다.</p>`;
          setBrief(`<p class="qt-loading">아직 게시된 주보가 없습니다.</p>`);
          paperFirst = () => false; endWait();
          return;
        }
        const d = b.data || {};
        const dl = String(b.bdate || "").slice(0, 10).replace(/-/g, ". ");
        window.BULLETIN_XREFS = d.summary || "";   // 성경봉독 줄의 '인용구절 보기'(js/worship-view.js)에 쓴다

        // 주보에 딸린 바로가기(2026-11-07 목사님: 오후예배 악보를 주보에 연결) — data.links = [{label, url}]
        const linksOf = (d) => (Array.isArray(d.links) ? d.links : []).filter((l) => l && l.label && /^(https:\/\/|[a-z0-9_-]+\.html)/i.test(String(l.url || "")));
        // 한 주의 소식은 모두, 본문 말씀 대신 예배 순서를 보여 준다(2026-10-01 목사님 요청)
        const briefNews = (d.notices || "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 10);
        const briefOrder = (d.order || []).filter((o) => o && (o.name || o.detail));
        setBrief(`
          <div class="hbb-card">
            <div class="hbb-main">
              <div class="hbb-top"><span class="hbb-week">${escB(d.week || "주보")} · 주일 낮 예배</span><span class="hbb-date">${escB(dl)}</span></div>
              ${b.title ? `<p class="hbb-title">${escB(b.title)}</p>` : ""}
              ${b.scripture ? `<p class="hbb-ref">${escB(b.scripture)}${b.preacher ? " · " + escB(b.preacher) : ""}</p>` : ""}
              ${briefOrder.length
                ? `<p class="hbb-order-title">예배 순서</p><ol class="hbb-order" style="--rows:${Math.ceil(briefOrder.length / 2)}">${briefOrder.map((o) => `<li><b>${escB(/^([가-힣]\s+)+[가-힣]$/.test(String(o.name || "").trim()) ? String(o.name).replace(/\s+/g, "") : String(o.name || ""))}</b><span>${escB(o.detail || "")}</span></li>`).join("")}</ol>`
                : (d.headline ? `<p class="hbb-verse"><span>${escB(d.headline)}</span></p>` : "")}
            </div>
            ${briefNews.length ? `<div class="hbb-news"><p class="hbb-news-title">한 주의 소식</p><ul>${briefNews.map((l) => `<li>${escB(l)}</li>`).join("")}</ul></div>` : ""}
            ${linksOf(d).length ? `<div class="hbb-links">${linksOf(d).map((l) => `<a class="btn btn-solid hbb-link" href="${escB(l.url)}">${escB(l.label)}</a>`).join("")}</div>` : ""}
            <div class="hbb-actions">
              <button type="button" class="btn btn-solid" data-pop="pop-bulletin">주보 전체 보기</button>
              ${pdfBtn(d, "PDF 원본 보기")}
            </div>
          </div>`);

        // 팝업 속 전체 주보 — 이번 주(b) 또는 지난 주(prevB)를 그린다
        const renderFull = (b) => {
        const d = b.data || {};
        const dl = String(b.bdate || "").slice(0, 10).replace(/-/g, ". ");
        window.BULLETIN_XREFS = d.summary || "";
        const scriptureHtml = d.headline
          ? `<div class="hb-sec"><p class="hb-col-title">오늘의 본문 말씀 <span style="font-weight:400;color:var(--ink-soft)">(개역개정)</span></p><p class="hb-scripture">${escB(d.headline)}</p></div>`
          : "";
        const summaryHtml = d.summary
          ? `<div class="hb-sec"><p class="hb-col-title">설교 요약</p><div class="hb-summary is-blocks">${summaryBlocks(d.summary, escB)}</div></div>`
          : "";
        const orderList = (d.order || []).filter((o) => o && (o.name || o.detail));
        const orderHtml = orderList.length
          ? `<div class="hb-sec"><p class="hb-col-title">예배 순서</p><ol class="hb-order">${orderList.map((o) => `<li><b>${escB(o.name || "")}</b>${o.detail ? " — " + escB(o.detail) : ""}</li>`).join("")}</ol></div>`
          : "";
        const offerKeys = Object.keys(d.offering || {}).filter((k) => d.offering[k]);
        // 로그인하지 않은 분께는 서버가 예물 명단을 빼고 보낸다(supabase/member_only_20261005.sql) → 자리만 안내
        const offerHtml = offerKeys.length
          ? `<div class="hb-sec"><p class="hb-col-title">향기로운 예물</p><ul class="hb-extra hb-offer">${offerKeys.map((k) => `<li><b>${escB(k)}</b><span>${escB(d.offering[k])}</span></li>`).join("")}</ul></div>`
          : (window.ChurchSignedIn && !window.ChurchSignedIn()
            ? `<div class="hb-sec"><p class="hb-col-title">향기로운 예물</p><p class="member-only-line">예물 명단은 가입하고 로그인하신 분께만 보여 드립니다. <button type="button" data-mo="login">로그인</button></p></div>`
            : window.ChurchOutside && window.ChurchOutside()
              ? `<div class="hb-sec"><p class="hb-col-title">향기로운 예물</p><p class="member-only-line">예물 명단은 노진교회 성도님께만 보여 드립니다.</p></div>`
            : (window.ChurchPending && window.ChurchPending()
              ? `<div class="hb-sec"><p class="hb-col-title">향기로운 예물</p><p class="member-only-line">예물 명단은 정회원 승인 뒤에 보실 수 있습니다. 기본 인적 사항을 적지 않으면 승인이 거절될 수 있습니다. <button type="button" data-mo="info">기본 정보 적기</button></p></div>`
              : ""));
        const linkHtml = linksOf(d).length
          ? `<div class="hb-sec"><p class="hb-col-title">함께 보기</p><div class="hb-links">${linksOf(d).map((l) => `<a class="btn btn-solid" href="${escB(l.url)}">${escB(l.label)} →</a>`).join("")}</div></div>`
          : "";
        const noticeLines = (d.notices || "").split("\n").map((l) => l.trim()).filter(Boolean);
        const noticeHtml = noticeLines.length
          ? `<div class="hb-sec"><p class="hb-col-title">한 주의 소식</p><ul class="hb-news">${noticeLines.map((l) => `<li>${escB(l)}</li>`).join("")}</ul></div>`
          : "";

        homeBulletin.innerHTML = `
          ${paperRow(b)}
          <div class="hb-card">
            <div class="hb-hd">
              <span class="hb-hd-week">${escB(d.week || "주보")} · 주일 낮 예배</span>
              <span class="hb-hd-date">${escB(dl)}</span>
            </div>
            <div class="hb-sec">
              ${b.title ? `<p class="hb-sermon-title">${escB(b.title)}</p>` : ""}
              ${b.scripture ? `<p class="hb-sermon-ref">${escB(b.scripture)}${b.preacher ? " · " + escB(b.preacher) : ""}</p>` : ""}
            </div>
            ${scriptureHtml}
            ${summaryHtml}
            ${orderHtml}
            ${linkHtml}
            ${offerHtml}
            ${noticeHtml}
            <div class="hb-ft">
              <button class="btn btn-line" id="homeBulletinBtn">🖨 완성된 주보 보기 →</button>
              ${pdfBtn(d, "📄 PDF 원본 →")}
            </div>
          </div>`;
        const hbBtn = document.getElementById("homeBulletinBtn");
        if (hbBtn) hbBtn.onclick = () => openPublicBulletinView(b);
        const paBtn = homeBulletin.querySelector("[data-paper]");
        if (paBtn) paBtn.onclick = () => {
          if (window.PaperBulletin && window.PaperBulletin.isOpen()) window.SitePopup.close();   // 종이 주보에서 건너온 창이면 그리로 돌아간다
          else openPaper(b, () => window.SitePopup.close());
        };
        };
        const popSrc = document.getElementById("pop-bulletin");
        let showing = null;
        const showBulletin = (which) => {
          const bb = which === "prev" && prevB ? prevB : b;
          if (showing !== bb) { renderFull(bb); showing = bb; }
          if (popSrc) popSrc.setAttribute("data-pop-title", bb === b ? "이번 주 주보" : "지난 주보 · " + mdOf(bb.bdate));
        };
        const mdOf = (s) => { const m = String(s || "").match(/^\d{4}-(\d{2})-(\d{2})/); return m ? `${+m[1]}월 ${+m[2]}일` : ""; };
        showBulletin("cur");
        paperFirst = (which) => {
          const prev = which === "prev" && !!prevB, bb = prev ? prevB : b;      // 지난 주보 단추도 같은 방식(2027-01-02 목사님)
          showBulletin(prev ? "prev" : "cur");
          if (!paperOf(bb)) return false;
          // 「말씀 자료 보기」: 종이 주보를 잠깐 가리고 큰 글씨 주보 창을 연다. 닫으면 보던 종이 주보로 돌아온다
          openPaper(bb, () => { window.PaperBulletin.hide(); textBulletin(() => window.PaperBulletin.show()); }, () => textBulletin());
          return true;
        };
        if (paperOf(b)) withPaper(() => {}, () => {});     // 눌렀을 때 바로 뜨게 미리 받아 둔다
        endWait();
        // 다른 곳의 '주보 전체 보기'(data-pop)는 언제나 이번 주 주보
        document.addEventListener("click", (e) => {
          if (e.target.closest && e.target.closest('[data-pop="pop-bulletin"]')) showBulletin("cur");
        }, true);
        // 첫 화면 단추: 왼쪽 지난 주보, 오른쪽 이번 주 주보
        const bar = document.getElementById("heroBulletinBar");
        if (bar) {
          const cur = bar.querySelector(".hbul-cur"), prv = bar.querySelector(".hbul-prev");
          const when = sermonWhen(b.bdate).short;
          const curLabel = when === "지난" || !when ? "주보 보기" : "이번 주 주보 보기";
          cur.querySelector("b").textContent = curLabel;
          cur.querySelector("small").textContent = mdOf(b.bdate) + " 주일";
          if (prevB && prv) { prv.querySelector("small").textContent = mdOf(prevB.bdate); prv.hidden = false; }
          // 주일 예배 시간(js/church.js sundayWorship, 한국 시각)에는 가운데가 '오늘 예배 현장 입장하기'(worship.html), 오른쪽 '온라인 예배드리기'가 켜진다.
          // 그 밖의 시간에는 가운데는 지금처럼 이번 주 주보 창, 오른쪽은 흐리게 '주일 10:45 열림'(눌러도 안내 화면). 정회원 확인은 worship.html 이 한다.
          const sw = (window.CHURCH && window.CHURCH.sundayWorship) || { open: "10:45", close: "12:30" };
          const hm = (s) => { const m = String(s || "").match(/^(\d{1,2}):(\d{2})$/); return m ? +m[1] * 60 + +m[2] : 0; };
          const liveA = bar.querySelector(".hbul-live");
          const swOpen = () => { const k = new Date(Date.now() + 9 * 3600e3), m = k.getUTCHours() * 60 + k.getUTCMinutes(); return k.getUTCDay() === 0 && m >= hm(sw.open) && m < hm(sw.close); };
          const paintSunday = () => {
            const on = swOpen();
            bar.classList.toggle("is-sunday", on);
            const cb = cur.querySelector("b");
            if (on) cb.innerHTML = '오늘 예배 <i class="hbul-br"></i>현장 입장하기'; else cb.textContent = curLabel;   // 휴대폰에서는 낱말 사이에서만 줄바꿈
            const ic = cur.querySelector(".hbul-ic"); if (ic) ic.textContent = on ? "⛪" : "📖";
            if (on) cur.setAttribute("data-go", "worship.html"); else cur.removeAttribute("data-go");
            // 관리자(목사님)는 언제든 미리보기 — 주일에 성도님들께 어떻게 보일지 미리 확인(worship.html 이 관리자에게 미리보기로 열어 준다)
            const pv = !on && isAdm;
            if (liveA) { liveA.classList.toggle("is-off", !on && !pv); liveA.querySelector("small").textContent = on ? "예배 실황과 주보" : pv ? "관리자 미리보기" : "주일 " + sw.open + " 열림"; }
          };
          let isAdm = false;
          paintSunday();
          if (homeTok) {
            fetch(window.SUPABASE_URL + "/rest/v1/rpc/my_perms", { method: "POST", headers: { apikey: window.SUPABASE_ANON_KEY, Authorization: "Bearer " + homeTok, "Content-Type": "application/json" }, body: "{}" })
              .then((r) => (r.ok ? r.json() : null))
              .then((p) => { if (p && p.isAdmin) { isAdm = true; paintSunday(); } })
              .catch(() => {});
          }
          setInterval(paintSunday, 30000);
          bar.addEventListener("click", (e) => {
            const go = e.target.closest("[data-go]");
            if (go) { e.preventDefault(); location.href = go.getAttribute("data-go"); return; }
            const t = e.target.closest("[data-bul]");
            if (!t || !window.SitePopup) return;
            if (t.getAttribute("data-bul") === "prev") { if (!paperFirst("prev")) textBulletin(); return; }
            showBulletin("cur");
            window.SitePopup.open("pop-bulletin");
          });
          bar.hidden = false;
        }
      })
      .catch(() => {
        homeBulletin.innerHTML = `<p class="qt-loading">주보를 불러오지 못했습니다.</p>`;
        setBrief(`<p class="qt-loading">주보를 불러오지 못했습니다.</p>`);
        if (!paperFirst) paperFirst = () => false;
        endWait();
      });
  }
}

// ===== 5. 새가족 등록 폼 (welcome) =====
const newcomerForm = document.getElementById("newcomerForm");
if (newcomerForm) {
  newcomerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(newcomerForm);
    const name = (fd.get("name") || "").trim();
    const phone = (fd.get("phone") || "").trim();
    if (!name || !phone) { alert("이름과 연락처를 입력해 주세요."); return; }
    const to = window.FORMSUBMIT_EMAIL;
    if (!to) { alert("접수 이메일이 아직 설정되지 않았습니다. 관리자에게 문의해 주세요."); return; }
    const btn = newcomerForm.querySelector('button[type="submit"]');
    if (btn) { btn.disabled = true; btn.textContent = "보내는 중…"; }
    try {
      const res = await fetch("https://formsubmit.co/ajax/" + encodeURIComponent(to), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          _subject: "[○○교회] 새가족 등록 신청",
          _template: "table",
          _captcha: "false",
          이름: name,
          연락처: phone,
          방문예정일: (fd.get("visit") || "").trim() || "-",
          함께오는가족: (fd.get("family") || "").trim() || "-",
          남기실말씀: (fd.get("message") || "").trim() || "-",
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (j && (j.success === "true" || j.success === true)) {
        newcomerForm.innerHTML = '<div style="text-align:center;padding:24px 0;"><p style="font-size:1.1rem;font-weight:600;color:var(--accent);">등록 신청이 접수되었습니다 🙏</p><p style="color:var(--ink-soft);margin-top:8px;">새가족 담당자가 따뜻하게 연락드리겠습니다.</p></div>';
      } else {
        throw new Error((j && j.message) || "전송에 실패했습니다");
      }
    } catch (err) {
      if (btn) { btn.disabled = false; btn.textContent = "등록 신청"; }
      alert("전송 오류: " + err.message + "\n잠시 후 다시 시도해 주세요.");
    }
  });
}

// ===== 5-2. 삶의 질문 Q&A 아코디언 =====
document.querySelectorAll(".qna-q").forEach((btn) => {
  btn.addEventListener("click", () => {
    const item = btn.closest(".qna-item");
    const open = item.classList.toggle("open");
    const mark = btn.querySelector(".qna-mark");
    if (mark) mark.textContent = open ? "−" : "+";
  });
});

// ===== 5-3. 소요리문답 · 하이델베르크 요리문답 — 카드 클릭 시 문답 탐색 =====
(function () {
  const card = document.getElementById("hcCard");
  const modal = document.getElementById("hcModal");
  if (!card || !modal || !window.HEIDELBERG) return;
  const body = document.getElementById("hcBody");
  const search = document.getElementById("hcSearch");

  // 자주 묻는 신앙의 궁금증 → 해당 문답 번호
  const CURATED = [
    { n: 3, label: "내 죄와 비참함은 무엇을 통해 알 수 있나요?" },
    { n: 8, label: "사람은 정말 선을 조금도 행할 수 없나요?" },
    { n: 11, label: "하나님은 자비로우신데 왜 죄를 그냥 넘기지 않으시나요?" },
    { n: 16, label: "중보자는 왜 참 하나님이면서 참 사람이어야 했나요?" },
    { n: 21, label: "‘참된 믿음’이란 정확히 무엇인가요?" },
    { n: 38, label: "사도신경의 ‘본디오 빌라도에게 고난을 받으사’는 왜 들어 있나요?" },
    { n: 44, label: "예수님이 ‘음부에 내려가셨다’는 건 무슨 뜻인가요?" },
    { n: 60, label: "나는 어떻게 하나님 앞에서 의롭다 함을 받나요?" },
    { n: 72, label: "세례의 물 자체가 죄를 씻어 주는 건가요?" },
    { n: 78, label: "성찬의 떡과 포도주가 실제로 살과 피로 변하나요?" },
    { n: 86, label: "구원은 은혜로 받았는데 왜 선을 행해야 하나요?" },
    { n: 99, label: "십계명에서 하나님의 이름을 ‘망령되이 일컫지 말라’는 것의 의미는?" },
    { n: 103, label: "제4계명, 주일은 꼭 지켜야 하나요?" },
    { n: 105, label: "‘살인하지 말라’가 마음의 미움까지 포함하나요?" },
    { n: 116, label: "하나님은 다 아시는데 왜 기도해야 하나요?" },
    { n: 125, label: "‘일용할 양식을 주옵시고’는 무엇을 구하는 기도인가요?" },
    { n: 129, label: "기도 끝의 ‘아멘’은 무슨 뜻인가요?" },
  ];

  // 웨스트민스터 소요리문답(2026-12-29 추가): 같은 창을 함께 쓴다. 카드에 따라 자료·제목·묶음만 바뀐다
  const WSC_CURATED = [
    { n: 1, label: "사람은 무엇을 위해 사나요?" },
    { n: 4, label: "하나님은 어떤 분이신가요?" },
    { n: 6, label: "삼위일체란 무엇인가요?" },
    { n: 14, label: "죄란 무엇인가요?" },
    { n: 21, label: "우리의 구속자는 누구신가요?" },
    { n: 33, label: "의롭다 하심은 무엇인가요?" },
    { n: 37, label: "신자는 죽을 때 어떤 유익을 받나요?" },
    { n: 42, label: "십계명의 핵심은 무엇인가요?" },
    { n: 60, label: "안식일은 어떻게 거룩하게 지키나요?" },
    { n: 82, label: "하나님의 계명을 완전히 지킬 수 있는 사람이 있나요?" },
    { n: 86, label: "예수님을 믿는다는 것은 무엇인가요?" },
    { n: 87, label: "회개란 무엇인가요?" },
    { n: 90, label: "성경 말씀은 어떻게 읽고 들어야 하나요?" },
    { n: 94, label: "세례는 무엇인가요?" },
    { n: 97, label: "성찬에는 어떤 마음으로 참여해야 하나요?" },
    { n: 98, label: "기도란 무엇인가요?" },
    { n: 107, label: "주기도문의 마지막 구절은 무슨 뜻인가요?" },
  ];
  const SETS = {
    hc: { data: window.HEIDELBERG, curated: CURATED, parts: ["비참", "구원", "감사"], title: "하이델베르크 요리문답", en: "HEIDELBERG CATECHISM" },
    wsc: { data: window.SHORTER_CATECHISM || [], curated: WSC_CURATED, parts: ["믿음의 내용", "하나님의 계명", "믿음·말씀·성례", "기도"], title: "웨스트민스터 소요리문답", en: "SHORTER CATECHISM" },
  };
  let set = SETS.hc, HC = set.data;

  let part = "전체", query = "";
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const get = (n) => HC.find((x) => x.n === n);

  function listView() {
    const q = query.trim().toLowerCase();
    let items = HC;
    if (part !== "전체") items = items.filter((x) => x.part === part);
    if (q) items = items.filter((x) => `문 ${x.n} ${x.q} ${x.a} ${x.ldTitle || ""}`.toLowerCase().includes(q));

    const curated = !q ? `
      <div class="hc-curated">
        <p class="hc-section-t">이런 것이 궁금하셨나요?</p>
        <div class="hc-chips">
          ${set.curated.map((c) => `<button class="hc-chip" data-n="${c.n}">${esc(c.label)}</button>`).join("")}
        </div>
      </div>` : "";

    const tabs = `
      <div class="hc-filters">
        ${["전체"].concat(set.parts).map((p) => `<button class="hc-tab${p === part ? " active" : ""}" data-part="${p}">${p}</button>`).join("")}
        <span class="hc-count">${items.length}문항</span>
      </div>`;

    const list = items.length
      ? `<div class="hc-list">${items.map((x) => `
          <button class="hc-item" data-n="${x.n}">
            <span class="hc-num">문 ${x.n}</span>
            <span class="hc-q">${esc(x.q)}</span>
            <span class="hc-ld">${esc(x.part)}${x.ldTitle ? " · " + esc(x.ldTitle) : ""}</span>
          </button>`).join("")}</div>`
      : `<p class="hc-empty">검색 결과가 없습니다.</p>`;

    body.innerHTML = curated + tabs + list;
    body.scrollTop = 0;
  }

  function detailView(n) {
    const it = get(n);
    if (!it) return;
    const ans = esc(it.a).split("\n").map((p) => `<p>${p}</p>`).join("");
    const prev = get(n - 1), next = get(n + 1);
    body.innerHTML = `
      <button class="hc-back" data-back>← 목록으로</button>
      <div class="hc-detail">
        <span class="hc-d-meta">제${it.n}문${it.ld ? ` · 제${it.ld}주일 ${esc(it.ldTitle)}` : ""} · ${esc(it.part)}</span>
        <h4 class="hc-d-q">${esc(it.q)}</h4>
        <div class="hc-d-a">${ans}</div>
        <div class="hc-d-nav">
          ${prev ? `<button class="hc-navbtn" data-n="${prev.n}">← 제${prev.n}문</button>` : `<span></span>`}
          ${next ? `<button class="hc-navbtn" data-n="${next.n}">제${next.n}문 →</button>` : `<span></span>`}
        </div>
      </div>`;
    body.scrollTop = 0;
  }

  function openModal(key) {
    set = SETS[key] || SETS.hc; HC = set.data;
    const put = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    put("hcEyebrow", set.en); put("hcTitle", set.title); put("hcRange", `제1문~제${HC.length}문`);
    modal.querySelector(".modal-box").setAttribute("aria-label", set.title);
    listView(); modal.hidden = false;
    document.body.style.overflow = "hidden";
  }
  function closeModal() { modal.hidden = true; document.body.style.overflow = ""; if (search) search.value = ""; query = ""; part = "전체"; }

  [[card, "hc"], [document.getElementById("wscCard"), "wsc"]].forEach(([c, key]) => {
    if (!c) return;
    c.addEventListener("click", () => openModal(key));
    c.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openModal(key); } });
  });

  body.addEventListener("click", (e) => {
    if (e.target.closest("[data-back]")) { listView(); return; }
    const tab = e.target.closest(".hc-tab");
    if (tab) { part = tab.dataset.part; listView(); return; }
    const el = e.target.closest("[data-n]");
    if (el) { detailView(Number(el.dataset.n)); return; }
  });

  if (search) search.addEventListener("input", () => { query = search.value; listView(); });
  modal.addEventListener("click", (e) => { if (e.target.hasAttribute("data-close")) closeModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) closeModal(); });

  // 다른 페이지(히어로 등)에서 ?hc=open 으로 진입하면 모달 자동 열기
  if (new URLSearchParams(location.search).get("hc") === "open") openModal("hc");
  if (new URLSearchParams(location.search).get("wsc") === "open") openModal("wsc");
})();

// ===== 5-4. 목사님의 글(칼럼) — 카드 렌더 + 전문 모달 =====
(function () {
  const grid = document.getElementById("columnGrid");
  const modal = document.getElementById("columnModal");
  if (!grid || !modal || !window.COLUMNS) return;
  const body = document.getElementById("columnBody");
  const COLS = window.COLUMNS;
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  grid.innerHTML = COLS.map((c, i) => {
    const open = !c.coming && Array.isArray(c.body) && c.body.length;
    return `
      <article class="story-card column-card${open ? " is-open" : " is-coming"}"${open ? ` data-col="${i}" role="button" tabindex="0"` : ""}>
        <div class="sc-body">
          <span class="sc-tag">${esc(c.tag || "칼럼")}</span>
          <h3>${esc(c.title)}</h3>
          <p>${esc(c.teaser || "")}${c.coming ? " <span class=\"placeholder-note\">준비 중</span>" : ""}</p>
          ${open ? `<span class="column-go">전문 읽기 →</span>` : ""}
        </div>
      </article>`;
  }).join("");

  function openCol(i) {
    const c = COLS[i];
    if (!c || !c.body) return;
    body.innerHTML = `
      <span class="m-eyebrow">PASTOR'S COLUMN${c.scripture ? " · " + esc(c.scripture) : ""}</span>
      <h3 class="column-title">${esc(c.title)}</h3>
      ${c.author ? `<p class="column-author">${esc(c.author)}</p>` : ""}
      <div class="column-text">${c.body.map((p) => `<p>${esc(p)}</p>`).join("")}</div>`;
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    body.scrollTop = 0;
  }
  function closeCol() { modal.hidden = true; document.body.style.overflow = ""; }

  grid.addEventListener("click", (e) => {
    const card = e.target.closest("[data-col]");
    if (card) openCol(Number(card.dataset.col));
  });
  grid.addEventListener("keydown", (e) => {
    const card = e.target.closest("[data-col]");
    if (card && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openCol(Number(card.dataset.col)); }
  });
  modal.addEventListener("click", (e) => { if (e.target.hasAttribute("data-close")) closeCol(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) closeCol(); });
})();

// ===== 5-5. 히어로 제목 회전 + 점 인디케이터 + 손가락 스와이프 =====
(function () {
  const rot = document.getElementById("heroRotator");
  if (!rot) return;
  const slides = [...rot.querySelectorAll(".hero-slide")];
  if (slides.length < 2) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dotsBox = document.getElementById("heroDots");
  let i = 0, timer = null;

  // 점(바) 생성
  let dots = [];
  if (dotsBox) {
    dotsBox.innerHTML = slides
      .map((_, n) => `<button type="button" class="hero-dot${n === 0 ? " active" : ""}" aria-label="${n + 1}번째 슬라이드"></button>`)
      .join("");
    dots = [...dotsBox.querySelectorAll(".hero-dot")];
  }

  function go(n) {
    slides[i].classList.remove("is-active");
    if (dots[i]) dots[i].classList.remove("active");
    i = (n + slides.length) % slides.length;
    slides[i].classList.add("is-active");
    if (dots[i]) dots[i].classList.add("active");
  }
  function start() { stop(); if (!reduce) timer = setInterval(() => go(i + 1), 5200); }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }

  dots.forEach((d, n) => d.addEventListener("click", () => { go(n); start(); }));

  // 손가락 스와이프(좌/우)
  let x0 = null;
  const surface = rot.closest(".hero") || rot;
  surface.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  surface.addEventListener("touchend", (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 40) { go(dx < 0 ? i + 1 : i - 1); start(); }
    x0 = null;
  }, { passive: true });

  start();
})();

// ===== 5-6. 함께 드리는 기도(prayer.html) — 이번 주 기도 제목 =====
(function () {
  const box = document.getElementById("prayerThisWeek");
  if (!box || typeof BULLETINS === "undefined" || !BULLETINS.length) return;
  const b = BULLETINS[0];
  const news = (b.news || []).map((n) => `<div class="pr-item"><h4>${n.title}</h4><p>${n.detail}</p></div>`).join("");
  box.innerHTML = `
    <div class="pr-meet">
      <div class="side-card"><span class="side-tag">수요기도회</span><p>${(b.wed || "").replace(/^수요기도회 · /, "")}</p></div>
      <div class="side-card"><span class="side-tag">새벽기도회</span><p>${(b.dawn || "").replace(/^새벽기도회 · /, "")}</p></div>
    </div>
    ${news ? `<div class="pr-news">${news}</div>` : ""}
    <p class="pr-source">${b.dateLabel} 주보 기준</p>`;
})();

// ===== 5-7. 지도 모달 (선교지 등 주소 카드 클릭 시) =====
(function () {
  const modal = document.getElementById("mapModal");
  if (!modal) return;
  const frame = document.getElementById("mapFrame");
  const titleEl = document.getElementById("mapTitle");
  const addrEl = document.getElementById("mapAddr");
  const kakao = document.getElementById("mapKakao");
  function openMap(name, addr) {
    titleEl.textContent = name || "지도";
    addrEl.textContent = addr;
    frame.src = "https://www.google.com/maps?q=" + encodeURIComponent(addr) + "&hl=ko&z=15&output=embed";
    kakao.href = "https://map.kakao.com/?q=" + encodeURIComponent(addr);
    modal.hidden = false;
    document.body.style.overflow = "hidden";
  }
  function closeMap() { modal.hidden = true; document.body.style.overflow = ""; frame.src = "about:blank"; }
  document.querySelectorAll("[data-map]").forEach((el) => {
    el.addEventListener("click", () => openMap(el.dataset.name, el.dataset.map));
  });
  modal.addEventListener("click", (e) => { if (e.target.hasAttribute("data-close")) closeMap(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) closeMap(); });
})();

// ===== 6. 스크롤 등장 애니메이션 =====
const revealTargets = document.querySelectorAll(
  ".about-intro, .servants, .worship-card, .sermon-nav, .sermon-side, .qt-today, .bulletin-controls, .bulletin-card, .news-item, .mission-card, .location-grid, .entry-card, .home-sermon, .info-card, .roadmap-step, .community-card, .group-card, .story-card, .qna-item, .timeline-item, .region-card, .cta-flow"
);
revealTargets.forEach((el) => el.classList.add("reveal"));

const io = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry, i) => {
      if (entry.isIntersecting) {
        entry.target.style.transitionDelay = `${(i % 4) * 0.08}s`;
        entry.target.classList.add("visible");
        io.unobserve(entry.target);
      }
    });
  },
  { threshold: 0.12 }
);
revealTargets.forEach((el) => io.observe(el));

// ===== 7. 손병민 목사 저서 — 책 미리보기 모달 =====
(function () {
  const modal = document.getElementById("bookModal");
  if (!modal) return;
  const box = modal.querySelector(".book-read");
  const openers = [
    document.getElementById("bookPreviewOpen"),
    document.getElementById("bookPreviewOpen2"),
  ].filter(Boolean);

  function open() {
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    if (box) box.scrollTop = 0;
  }
  function close() {
    modal.hidden = true;
    document.body.style.overflow = "";
  }

  openers.forEach((el) => {
    el.addEventListener("click", open);
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
    });
  });
  modal.addEventListener("click", (e) => { if (e.target.hasAttribute("data-bclose")) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) close(); });
})();
