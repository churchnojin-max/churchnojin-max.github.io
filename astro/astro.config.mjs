// 노진교회 공개 화면 새 판 (2026-12-15). 결과는 dist/ — 저장소 맨 위의 js·css·images 는 그대로 함께 쓴다.
import { defineConfig } from 'astro/config';
export default defineConfig({
  site: 'https://nojin.kr',
  build: { format: 'file', assets: '_astro', inlineStylesheets: 'never' },
  compressHTML: true,
  vite: { server: { fs: { allow: ['..'] } } },
});
