// ============================================================
//  노진교회 — 영수증 읽기 (재정부 청구)  2026-11-30
//  성도가 올린 영수증 사진을 클로드(목사님 유료 API)로 읽어 날짜·상호·합계 금액을 돌려준다.
//  - 로그인한 정회원만(또는 서버 시험용 service_role 열쇠). 한 번에 사진 10장, 장당 5MB까지.
//  - 비밀키: ANTHROPIC_API_KEY (bulletin-ai 와 같은 것, 추가 설정 없음)
//  - 사진은 저장하지 않는다(읽기만). 보관은 홈페이지 비공개 보관함에서 따로.
//  - 긴 영수증(2026-12-01): images 의 한 칸이 {parts:[사진…], kind:"tiles"|"shots"} 이면 그 조각들을 영수증 한 장으로 읽는다.
//    tiles = 한 사진을 위→아래로 겹치게 자른 조각(연습판 tilesForAI), shots = 긴 영수증을 나눠 찍은 사진들. 조각은 8개까지.
// ============================================================

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";   // 클로드가 실패할 때만 쓰는 마지막 수단
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const MODEL = "claude-opus-5-5";
const MAX_IMAGES = 10;
const MAX_PARTS = 8;        // 영수증 한 장의 조각 수
const MAX_TOTAL_PARTS = 24; // 한 번 요청의 조각 모두
const MAX_B64 = 7_000_000; // base64 글자 수(원본 약 5MB)

const ALLOW_ORIGINS = [
  "https://nojin.kr", "https://www.nojin.kr",
  "https://churchnojin-max.github.io",
  "http://localhost:8099", "http://127.0.0.1:8099",
  "http://localhost:8791", "http://127.0.0.1:8791",
];
function corsHeaders(origin: string) {
  return {
    "Access-Control-Allow-Origin": ALLOW_ORIGINS.includes(origin) ? origin : ALLOW_ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

const SYSTEM = `당신은 한국 교회 재정부의 영수증 읽기 도우미입니다. 사진 한 장에 있는 영수증(카드 매출전표, 간이영수증, 마트 영수증, 온라인 주문 내역, 해외 결제 내역 등)을 읽어 JSON으로 돌려줍니다.

[금액 규칙 — 가장 중요]
- total 은 실제로 결제(지불)된 최종 금액입니다. '합계금액', '받을금액', '결제금액', '승인금액' 등에서 찾습니다.
- 주유소 등에서 먼저 큰 금액을 승인했다가 취소하고 다시 결제한 기록('원거래', '취소금액', '승인취소')이 있으면, 취소된 금액은 무시하고 최종 결제 금액만 씁니다.
- 공급가액·부가세·단가·수량·사업자번호·카드번호·승인번호·전화번호를 금액으로 착각하지 마세요.
- 할인이 있으면 할인 뒤 실제 낸 금액입니다.
- 외화 결제(예: 달러)와 원화 청구액이 함께 있으면 원화 금액을 total 로, 외화는 note 에 적습니다.
- 사진에 영수증이 여러 장이면 receipts 에 각각 넣습니다.

[그 밖]
- date 는 결제한 날짜 YYYY-MM-DD. 연도가 두 자리면 20을 붙입니다. 못 찾으면 "".
- store 는 상호(가게 이름)만 짧게. 예: "원더우먼주유소".
- payment 는 결제수단(예: "KB국민카드", "현금", "계좌이체"), 모르면 "".
- card_last4 는 카드번호 끝 4자리 숫자, 없으면 "".
- items 는 무엇을 샀는지 한 줄 요약(예: "경유 66.7L", "페인트 4L 외 2건").
- confidence 는 total 을 얼마나 확신하는지 high / medium / low. 글씨가 흐리거나 잘렸으면 low.
- 영수증이 아니거나 읽을 수 없으면 receipts 를 빈 배열로 두고 note 에 까닭을 씁니다.
- 사진에 없는 내용은 지어내지 않습니다.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["receipts", "note"],
  properties: {
    note: { type: "string" },
    receipts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["date", "store", "total", "payment", "card_last4", "items", "confidence", "note"],
        properties: {
          date: { type: "string" },
          store: { type: "string" },
          total: { type: "integer" },
          payment: { type: "string" },
          card_last4: { type: "string" },
          items: { type: "string" },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
          note: { type: "string" },
        },
      },
    },
  },
};

// 서버 관리 열쇠인지(옛 모양·새 모양 열쇠 모두): 관리자만 되는 사용자 목록 조회가 되는지로 판단
async function isService(token: string): Promise<boolean> {
  if (!token) return false;
  if (SERVICE_KEY && token === SERVICE_KEY) return true;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?per_page=1`, { headers: { apikey: token, Authorization: `Bearer ${token}` } });
  return r.ok;
}

async function allowed(token: string): Promise<boolean> {
  if (await isService(token)) return true; // 서버 시험용
  const u = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY } });
  if (!u.ok) return false;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/is_full_member`, {
    method: "POST", headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{}",
  });
  return r.ok && (await r.json().catch(() => false)) === true;
}

type Img = { data: string; media_type: string };
type Job = { parts: Img[]; kind: string };
function askText(job: Job): string {
  if (job.parts.length < 2) return "이 영수증을 읽어 주세요.";
  return job.kind === "shots"
    ? `이 사진 ${job.parts.length}장은 긴 영수증 한 장을 위에서 아래로 나눠 찍은 것입니다. 사진끼리 겹치는 줄은 한 번만 보고, 영수증 하나로 읽어 주세요(receipts 에 하나만).`
    : `이 사진 ${job.parts.length}장은 긴 영수증 한 장을 위에서 아래로 차례로 나눈 조각입니다. 조각끼리 조금씩 겹치니 겹친 줄은 한 번만 보고, 영수증 하나로 읽어 주세요.`;
}

async function readOne(job: Job) {
  const body = JSON.stringify({
    model: MODEL,
    max_tokens: 6000,
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    fallbacks: "default",
    system: SYSTEM,
    messages: [{ role: "user", content: [
      ...job.parts.map((img) => ({ type: "image", source: { type: "base64", media_type: img.media_type, data: img.data } })),
      { type: "text", text: askText(job) },
    ] }],
  });
  let last = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "anthropic-beta": "server-side-fallback-2026-07-01",
        "content-type": "application/json",
      },
      body,
    });
    if (r.ok) {
      const d = await r.json();
      if (d?.stop_reason === "refusal") return { receipts: [], note: "읽기를 거절했습니다(안전 검사). 손으로 넣어 주세요." };
      if (d?.stop_reason === "max_tokens") return { receipts: [], note: "읽다가 끊겼습니다. 다시 시도해 주세요." };
      const text = (d?.content ?? []).filter((b: any) => b?.type === "text").map((b: any) => b.text).join("");
      try { return { ...JSON.parse(text), usage: d?.usage ?? null, model: d?.model ?? MODEL }; }
      catch { return { receipts: [], note: "결과를 해석하지 못했습니다." }; }
    }
    last = `${r.status} ${(await r.text()).slice(0, 200)}`;
    if ([429, 500, 503, 529].includes(r.status)) { await new Promise((s) => setTimeout(s, 1200 * (attempt + 1))); continue; }
    break;
  }
  return { receipts: [], note: "지금 읽을 수 없습니다. 잠시 뒤 다시 시도하거나 손으로 넣어 주세요.", error: last };
}

// 제미나이는 마지막 수단(12/1 목사님: "항상 클로드 먼저, 제미나이는 최후 수단") — 클로드가 실패했을 때만
async function readGemini(job: Job) {
  if (!GEMINI_API_KEY) return null;
  const body = JSON.stringify({
    system_instruction: { parts: [{ text: SYSTEM + "\n\n출력은 JSON 하나만: " + JSON.stringify(SCHEMA) }] },
    contents: [{ role: "user", parts: [...job.parts.map((img) => ({ inline_data: { mime_type: img.media_type, data: img.data } })), { text: askText(job) }] }],
    generationConfig: { responseMimeType: "application/json", temperature: 0 },
  });
  for (const mdl of ["gemini-3.5-flash", "gemini-3.5-flash-lite"]) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${mdl}:generateContent`, {
        method: "POST", headers: { "x-goog-api-key": GEMINI_API_KEY, "content-type": "application/json" }, body,
      });
      if (!r.ok) continue;
      const d = await r.json();
      const text = (d?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p?.text || "").join("");
      const o = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
      if (!Array.isArray(o?.receipts)) continue;
      o.receipts = o.receipts.map((x: any) => ({ ...x, total: Math.round(Number(String(x?.total ?? 0).replace(/[^\d.-]/g, "")) || 0) }));
      return { ...o, model: mdl };
    } catch (_) { /* 다음 모델 */ }
  }
  return null;
}

async function readAny(img: Job) {
  if (ANTHROPIC_API_KEY) {
    const c: any = await readOne(img);
    if (!c.error && !(c.receipts?.length === 0 && /끊겼|거절|해석/.test(c.note ?? ""))) return { ...c, engine: "claude" };
    const g = await readGemini(img);
    return g ? { ...g, engine: "gemini", claude_error: c.error ?? c.note } : { ...c, engine: "claude" };
  }
  const g = await readGemini(img);
  return g ? { ...g, engine: "gemini", claude_error: "클로드 열쇠 없음" } : { receipts: [], note: "AI 열쇠가 없습니다. 손으로 넣어 주세요.", engine: "" };
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req.headers.get("Origin") ?? "");
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST만 허용됩니다." }, 405);
  try {
    const auth = req.headers.get("Authorization") ?? "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    const body = await req.json().catch(() => ({}));
    // 열쇠 점검(사무실 PC 매일 예약 작업, service_role 만): 무료 토큰 세기로 열쇠가 살아 있는지 + 열쇠 지문(되돌릴 수 없는 해시 앞 12자)
    if (body?.ping) {
      if (!(await isService(token))) return json({ error: "권한 없음" }, 401);
      if (!ANTHROPIC_API_KEY) return json({ ok: false, key_id: "", reason: "열쇠 없음" });
      const dig = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ANTHROPIC_API_KEY)));
      const key_id = Array.from(dig).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 12);
      const r = await fetch("https://api.anthropic.com/v1/messages/count_tokens", {
        method: "POST",
        headers: { "x-api-key": ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: MODEL, messages: [{ role: "user", content: "점검" }] }),
      });
      return json({ ok: r.ok, key_id, status: r.status, reason: r.ok ? "" : (await r.text()).slice(0, 200) });
    }
    if (!ANTHROPIC_API_KEY && !GEMINI_API_KEY) return json({ error: "AI 열쇠가 설정되지 않았습니다." }, 500);
    if (!token || !(await allowed(token))) return json({ error: "로그인한 교인만 영수증 읽기를 쓸 수 있습니다." }, 401);

    const images = Array.isArray(body.images) ? body.images : [];
    if (!images.length) return json({ error: "사진이 없습니다." }, 400);
    if (images.length > MAX_IMAGES) return json({ error: `한 번에 ${MAX_IMAGES}장까지 올릴 수 있습니다.` }, 400);
    const okType = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    const okImg = (im: any) => typeof im?.data === "string" && okType.includes(im?.media_type) && im.data.length <= MAX_B64;
    const clean = (im: any): Img => ({ data: im.data.replace(/^data:[^,]+,/, ""), media_type: im.media_type });
    // 한 칸 = 사진 한 장(예전 모양) 또는 {parts:[…], kind} (긴 영수증 조각·나눠 찍은 사진)
    const jobs: Job[] = [];
    for (const im of images) {
      const parts = Array.isArray(im?.parts) ? im.parts : [im];
      if (!parts.length || parts.length > MAX_PARTS || !parts.every(okImg)) {
        return json({ error: `사진 형식(jpg·png)·크기(5MB)·조각 수(${MAX_PARTS}개)를 확인해 주세요.` }, 400);
      }
      jobs.push({ parts: parts.map(clean), kind: im?.kind === "shots" ? "shots" : "tiles" });
    }
    if (jobs.reduce((s, j) => s + j.parts.length, 0) > MAX_TOTAL_PARTS) return json({ error: `한 번에 조각 ${MAX_TOTAL_PARTS}개까지 보낼 수 있습니다.` }, 400);
    // 여러 장은 동시에 읽는다(한 장이 실패해도 나머지는 돌려줌)
    const results = await Promise.all(jobs.map((j) => readAny(j)));
    return json({ results });
  } catch (e) {
    console.error(e);
    return json({ error: "일시적인 오류가 발생했습니다." }, 500);
  }
});
