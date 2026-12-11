/**
 * 콘텐츠 스크립트 (AI 사이트 안에서 실행)
 * WXT가 이 설정을 보고 manifest.json의 content_scripts를 자동으로 만든다.
 * 실제 내용은 src/content.js (검문 흐름), src/ui.js (화면), src/files.js (파일 검사).
 */
import { startContentScript } from '../src/content.js';

export default defineContentScript({
  matches: ['https://chatgpt.com/*', 'https://chat.openai.com/*', 'https://claude.ai/*'],
  runAt: 'document_start', // 사이트 코드보다 먼저 실행해야 보내기를 가로챌 수 있다
  main() {
    startContentScript();
  },
});
