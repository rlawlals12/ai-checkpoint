import { defineConfig } from 'wxt';

/**
 * WXT 설정
 * manifest.json은 WXT가 entrypoints/ 폴더를 보고 자동으로 만든다.
 * 여기에는 자동으로 못 정하는 것(이름·설명·권한·보안 정책)만 적는다.
 */
export default defineConfig({
  manifest: {
    name: 'AI 검문소',
    description: 'ChatGPT·Claude에 글·사진·문서를 보내기 전에 개인정보와 비밀키, 숨은 명령을 찾아 가려주는 확장 프로그램 (대학 프로젝트)',
    permissions: ['storage', 'offscreen', 'activeTab'],
    action: { default_title: 'AI 검문소' },
    // Tesseract(OCR)와 pdf.js가 WebAssembly를 쓰기 때문에 필요
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'",
    },
    minimum_chrome_version: '116',
  },
  vite: () => ({
    build: { target: 'esnext' },
  }),
});
