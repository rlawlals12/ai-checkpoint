/**
 * 콘텐츠 스크립트 (AI 사이트 안에서 실행) — 담당: C (이석희)
 *
 * WXT가 이 설정을 보고 manifest.json의 content_scripts를 자동으로 만든다.
 * 실제 일은 src/pipeline.js에서 모듈들을 이어 붙여 한다.
 */
import { startPipeline } from '../src/pipeline.js';

export default defineContentScript({
  // 지원 사이트 (2주차 계획 Must: ChatGPT · Claude). 늘릴 때는 src/adapters/ 에도 사이트 파일 추가
  matches: ['https://chatgpt.com/*', 'https://chat.openai.com/*', 'https://claude.ai/*'],
  runAt: 'document_start', // 사이트 코드보다 먼저 실행해야 보내기를 가로챌 수 있다
  main() {
    startPipeline();
  },
});
