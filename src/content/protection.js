/**
 * 4) 보호 꺼짐 경고: 대화 화면인데 입력창을 2초 넘게 못 찾으면 위쪽에 붉은 띠를 띄운다
 */
import { AIGateUI as UI } from '../ui.js';
import * as SITE from '../adapters/index.js';
import { isConnected } from './state.js';

/** 확장이 다시 로드되어 이 탭과 연결이 끊겼을 때의 안내 */
export function showDisconnected() {
  UI.showBanner(
    'disconnected',
    '확장이 업데이트됐어요 — 이 페이지를 새로고침(F5)해 주세요',
    '새로고침하기 전에는 사진과 문서를 검사할 수 없어 첨부하지 않아요. 쓰던 글이 있으면 복사해 둔 뒤 새로고침하세요.'
  );
}

export function createProtection(ctx, editorTools) {
  const { site, GENERIC, state } = ctx;
  const { findEditor } = editorTools;

  // ---------------------------------------------------------------------------
  // 4) 보호 꺼짐 경고: 입력창을 못 찾으면 알려준다
  // ---------------------------------------------------------------------------
  const startedAt = Date.now();
  let missingSince = 0;
  function checkProtection() {
    if (!state.enabled) return UI.hideBanner('off');
    if (!isConnected()) return showDisconnected();
    if (!SITE.isChatPage(site, location.pathname)) return UI.hideBanner('off'); // 대화 화면이 아님
    const found = !!findEditor() || !!document.querySelector(GENERIC.editor);
    const now = Date.now();
    if (found) {
      missingSince = 0;
      UI.hideBanner('off');
    } else if ((missingSince ||= now) && now - startedAt > 3000 && now - missingSince >= 2000) {
      // 화면이 잠깐 다시 그려지는 순간은 무시하고, 2초 넘게 입력창이 없으면 경고 (사라진 뒤 3초 안)
      UI.showBanner(
        'off',
        `보호 꺼짐 — ${site.name}에서 입력창을 찾지 못해 검사하지 못하고 있어요`,
        '사이트 화면 구조가 바뀌어 AI 검문소가 입력창을 찾지 못한 상태예요. 이대로 보내면 개인정보 검사 없이 전송될 수 있어요. 새로고침해 보고, 계속되면 보내기 전에 직접 개인정보를 확인하세요. (확장 팝업에서 문제를 알려주시면 고칠게요)'
      );
    }
  }

  return { checkProtection };
}
