// 옛 css(style.css 304KB + refresh.css)에서 새 판 공개 화면이 실제로 쓰는 규칙만 남긴다 (2026-12-16)
// 새 판 html 과, 그 화면이 불러오는 옛 js(머리말·로그인·주보를 그리는 것)를 훑어 거기 나오는 이름만 남김.
// 옛 글꼴 이름도 여기서 새 두 글꼴 변수로 바꿔 font-map.css 덧칠이 필요 없게 한다.
// astro build 다음에 돌린다 → dist/css/legacy.nj.css
import { PurgeCSS } from 'purgecss';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const A = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(A, '..'); const DIST = path.join(A, 'dist');
const htmls = fs.readdirSync(DIST).filter((f) => f.endsWith('.html')).map((f) => path.join(DIST, f));
const js = new Set();
for (const h of htmls) for (const m of fs.readFileSync(h, 'utf8').matchAll(/src="(js\/[^"?]+)/g)) js.add(path.join(ROOT, m[1]));
// 화면이 눌렀을 때 뒤늦게 불러오는 js(주보 예배 순서의 악보·교독문 창 worship-view.js 등)도 훑는다 — 빠뜨리면 그 창 꾸밈이 사라짐 (2026-12-19)
for (const f of fs.readdirSync(path.join(ROOT, 'js'))) if (f.endsWith('.js')) js.add(path.join(ROOT, 'js', f));
const results = await new PurgeCSS().purge({
  content: [...htmls, ...js],
  css: [path.join(ROOT, 'css/style.css'), (fs.existsSync(path.join(DIST, 'css/refresh.nj.css')) ? path.join(DIST, 'css/refresh.nj.css') : path.join(A, 'public/css/refresh.nj.css'))].map((f) => ({ raw: fs.readFileSync(f, 'utf8') })),
  safelist: { standard: [/^is-/, /^has-/, /^big-text/, /^huge-text/, /^pop-open/, /^nav-open/, /^menu-open/, /^scrolled/, /^ts-/], greedy: [/pop-/, /^sg-/, /^modal/, /^auth/, /^hbul/, /^hsb/, /^hb-/, /^hp-/, /^live/, /snap/] },
  keyframes: true, fontFace: false, variables: false,
  defaultExtractor: (c) => c.match(/[A-Za-z0-9_\-:]+/g) || [],
});
let css = results.map((r) => r.css).join("\n");
const before = ['style.css', 'refresh.css'].reduce((s, f) => s + fs.statSync(path.join(ROOT, 'css', f)).size, 0);
// 옛 글꼴 → 새 두 글꼴
css = css.replace(/font-family\s*:\s*([^;}]+)/g, (all, fam) => {
  const first = fam.split(',')[0].trim().replace(/["']/g, '');
  if (/^(IBM Plex Sans KR|Noto Sans KR|Pretendard)$/i.test(first)) return 'font-family:var(--nj-sans)';
  if (/^(Gowun Batang|Cormorant Garamond|Noto Serif KR|Nanum Pen Script)$/i.test(first)) return 'font-family:var(--nj-serif)';
  return all;
});
// 새 판은 본문을 <main> 으로 감싸므로 'body > section' 을 'body > main > section' 으로
css = css.replace(/body\s*>\s*section/g, 'body > main > section');
// 옛 그림 주소는 css/ 아래 기준 그대로(../images/..) — 파일 자리도 dist/css 라 맞는다
fs.mkdirSync(path.join(DIST, 'css'), { recursive: true });
fs.writeFileSync(path.join(DIST, 'css/legacy.nj.css'), '/* 옛 style.css+refresh.css 에서 공개 화면이 쓰는 규칙만 남긴 것 — 옛css_줄이기.mjs 가 만듦 */\n' + css);
fs.rmSync(path.join(DIST, 'css/refresh.nj.css'), { force: true });
console.log(`옛 css ${Math.round(before / 1024)}KB → ${Math.round(css.length / 1024)}KB (js ${js.size}개 훑음)`);
