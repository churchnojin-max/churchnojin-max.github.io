// 새 판 미리보기: dist(새 판)를 먼저 찾고, 없으면 저장소 맨 위(js·css·images·다른 화면)에서 준다.  node 미리보기서버.mjs → http://localhost:4330
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const A = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(A, '..'); const DIST = path.join(A, 'dist');
const T = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.json':'application/json', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.avif':'image/avif', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.ico':'image/x-icon', '.gif':'image/gif' };
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  for (const base of [DIST, ROOT]) { const f = path.join(base, p); if (f.startsWith(base) && fs.existsSync(f) && fs.statSync(f).isFile()) {
    res.writeHead(200, { 'Content-Type': T[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); return fs.createReadStream(f).pipe(res); } }
  res.writeHead(404); res.end('not found');
}).listen(4330, () => console.log('미리보기 http://localhost:4330'));
