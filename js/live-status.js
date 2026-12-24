/* 실시간 예배 상태(2026-10-04 목사님 요청: "10시 30분부터 실시간인지 확인해서 연동")
   · 사무실 PC(tools/live_watch.py, 예약 작업 LiveWatch)가 주일 10:20~16:00 2분마다 유튜브 채널의 '실시간' 화면을 보고
     Supabase site_live 한 줄에 적는다(supabase/site_live_20261004.sql). 여기서는 그 줄을 읽기만 한다.
   · 6분 넘게 새 소식이 없으면(PC 꺼짐 등) 시간으로 짐작한다: 주일 10:30~16:00.
   · 주일 10:00~16:30 밖에서는 묻지 않고 '방송 아님'.
   · 쓰는 곳: js/live-badge.js(첫 화면 실시간 점), js/sermon-video.js(예배와 말씀 설교 영상 칸)
   · config.js(SUPABASE_URL·SUPABASE_ANON_KEY) 다음에 불러야 한다. */
(function () {
  const FRESH_MS = 6 * 60 * 1000;
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false });
  function kst() {
    const p = {};
    fmt.formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
    return { sun: p.weekday === "Sun", mins: (parseInt(p.hour, 10) % 24) * 60 + parseInt(p.minute, 10) };
  }
  // 주일이 아닌 날의 방송(2026-12-24 목사님: 성탄절·송구영신예배). 한 줄씩 더하면 첫 화면 칸(js/special-live.js)과 방송 확인이 함께 켜진다.
  //   show = 첫 화면에 칸이 보이는 때, start = 예배 시작, end = 끝났다고 보는 때(PC 소식이 없을 때만). 모두 한국 시각.
  //   ★ 사무실 PC 가 유튜브를 보는 시간은 tools/register_live_watch_special.ps1 에 따로 있다.
  const T = (s) => Date.parse(s + ":00+09:00");
  const SPECIAL = [
    { name: "성탄절 감사예배", when: "오전 11시", show: [T("2026-12-25T00:00"), T("2026-12-26T00:00")], start: T("2026-12-25T11:00"), end: T("2026-12-25T13:00") },
    { name: "송구영신 예배", when: "밤 11시", show: [T("2026-12-31T00:00"), T("2027-01-01T02:00")], start: T("2026-12-31T23:00"), end: T("2027-01-01T00:40") },
  ];
  const MIN = 60000;
  function special() { const n = Date.now(); return SPECIAL.find((s) => n >= s.show[0] && n < s.show[1]) || null; }
  function byTime() {
    const s = special(), n = Date.now();
    if (s) return n >= s.start - 20 * MIN && n < s.end;
    return bySunday();
  }
  function bySunday() { const t = kst(); return t.sun && t.mins >= 630 && t.mins < 960; }          // 10:30 ~ 16:00
  function inWatchWindow() {
    const s = special(), n = Date.now();
    if (s && n >= s.start - 45 * MIN && n < s.end + 90 * MIN) return true;
    const t = kst(); return t.sun && t.mins >= 600 && t.mins < 990; }   // 10:00 ~ 16:30
  let last = null, lastAt = 0, pending = null;
  function get() {
    if (!inWatchWindow()) return Promise.resolve({ live: false, id: null, title: null, source: "time" });
    if (last && Date.now() - lastAt < 50 * 1000) return Promise.resolve(last);    // 여러 곳에서 불러도 1분에 한 번만
    if (pending) return pending;
    const u = window.SUPABASE_URL, k = window.SUPABASE_ANON_KEY;
    pending = (u && k
      ? fetch(u + "/rest/v1/site_live?select=is_live,video_id,title,checked_at&id=eq.1", { headers: { apikey: k, Authorization: "Bearer " + k }, cache: "no-store" })
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => [])
      : Promise.resolve([]))
      .then((rows) => {
        const row = rows && rows[0];
        const fresh = row && Date.now() - Date.parse(row.checked_at) < FRESH_MS;
        last = fresh
          ? { live: !!row.is_live, id: row.video_id || null, title: row.title || null, source: "youtube" }
          : { live: byTime(), id: null, title: null, source: "time" };
        lastAt = Date.now();
        pending = null;
        return last;
      });
    return pending;
  }
  window.LiveStatus = { get, byTime, inWatchWindow, special };
})();
