/**
 * AI 검문소 - AI 사이트에서 작동하는 콘텐츠 스크립트 ("보낼 때" 검문)
 *
 * 지원 서비스: ChatGPT, Claude (2주차 계획의 Must)
 * 1) 글: 보내기(Enter / 보내기 버튼)를 가로채 개인정보·비밀키를 검사하고, 고른 항목만 가려서 보낸다.
 * 2) 파일: 붙여넣기·끌어다 놓기·첨부 버튼으로 올리는 사진·문서를 가로채 검사하고, 가린 파일로 바꿔 보낸다.
 * 3) 답변: AI 답변 속 자리표시([이름1] 등)를 내 화면에서만 원래 값으로 보여준다.
 * 4) 보호 꺼짐: 입력창을 찾지 못하면 페이지 위쪽에 경고 띠를 띄운다.
 *
 * 핵심 원칙: 사이트보다 "먼저" 글과 파일을 잡아야 한다.
 *  - manifest에서 run_at: document_start 로 페이지 코드보다 먼저 실행된다.
 *  - 모든 감시는 window의 캡처 단계에 건다. (이벤트가 가장 먼저 도착하는 곳)
 *  - 첨부 버튼은 'input'과 'change' 두 신호를 모두 막는다.
 *
 * ⚠️ 각 AI 사이트의 화면 구조(선택자)는 바뀔 수 있다. 동작하지 않으면 src/adapters/ 부터 확인한다.
 * ⚠️ 동작 기록은 개발자 도구(F12) Console에 [AI 검문소] 로 남는다.
 *
 * [구조] 이 파일은 입구만 맡는다. 실제 코드는 src/content/ 폴더에 기능별로 나뉘어 있다.
 *   state.js         공용 상태(ctx) · 설정 불러오기 · 통계 기록 · 이벤트 막기
 *   editor.js        입력창 찾기 · 읽기 · 쓰기 · 다시 보내기
 *   send-guard.js    1) 글 보내기 가로채기
 *   file-guard.js    2) 파일 가로채기 (붙여넣기 · 끌어다 놓기 · 첨부 버튼)
 *   restore-view.js  3) 답변 속 자리표시를 내 화면에서만 원래 값으로
 *   protection.js    4) 보호 꺼짐 경고
 */
import * as SITE from './adapters/index.js';
import { createContext, loadSettings } from './content/state.js';
import { createEditor } from './content/editor.js';
import { installSendGuard } from './content/send-guard.js';
import { installFileGuard } from './content/file-guard.js';
import { createRestoreView } from './content/restore-view.js';
import { createProtection } from './content/protection.js';

/** entrypoints/content.js의 main()에서 부른다 */
export function startContentScript() {
  const ctx = createContext();
  const { site, log } = ctx;
  loadSettings(ctx);

  const editorTools = createEditor(ctx);
  installSendGuard(ctx, editorTools); // 1) 글
  installFileGuard(ctx); // 2) 파일
  const { restoreIn, canHighlight, HIGHLIGHT } = createRestoreView(ctx); // 3) 답변 복원
  const { checkProtection } = createProtection(ctx, editorTools); // 4) 보호 꺼짐

  // document_start에서는 아직 body가 없으므로, 화면이 준비된 뒤에 시작한다
  function start() {
    const style = document.createElement('style');
    // CSS Highlight를 지원하면 복원한 값만 파란 밑줄, 아니면 그 문단에 점선 밑줄
    style.textContent = canHighlight
      ? `::highlight(${HIGHLIGHT}){color:#1D4ED8;text-decoration:underline;text-decoration-color:#1D4ED8;text-underline-offset:3px;}`
      : '[data-ai-gate-restored]{text-decoration:underline dotted rgba(29,78,216,.8);text-underline-offset:3px;}';
    document.documentElement.appendChild(style);

    let timer = null;
    new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        restoreIn(document.body);
        checkProtection();
      }, 300);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    setInterval(checkProtection, 1000); // 입력창이 사라지면 3초 안에 경고 (2주차 계획 FR-12)
  }

  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });

  // 개발용: Console(실행 위치를 'AI 검문소'로 바꾼 뒤)에서 __aiGateCheck() → 사이트 요소 확인 표
  window.__aiGateCheck = () => SITE.checkAdapter(site);

  log(`켜짐 · ${site.name}에서 글·파일 보내기를 감시합니다`);
}
