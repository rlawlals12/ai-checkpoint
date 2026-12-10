import { defineConfig } from 'wxt';

/**
 * WXT 설정 — 담당: C (이석희)
 * manifest.json은 WXT가 entrypoints/ 폴더를 보고 자동으로 만든다.
 * 여기에는 자동으로 못 정하는 것(이름·권한)만 적는다.
 */
export default defineConfig({
  manifest: {
    name: 'AI 검문소',
    description: 'ChatGPT·Claude에 보내기 전에 개인정보를 검사하는 확장 프로그램',
    permissions: ['storage', 'offscreen', 'activeTab'],
    action: { default_title: 'AI 검문소' },
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'",
    },
  },
});
