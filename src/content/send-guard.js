/**
 * 1) 글 보내기 가로채기
 * Enter · 보내기 버튼 · 폼 제출을 사이트보다 먼저 받아 검사하고(reviewBeforeSend),
 * 찾은 것이 있으면 검문 화면을 띄운 뒤 고른 항목만 가려서 다시 보낸다.
 */
import { AIGateDetector as D } from '../detector.js';
import { AIGateUI as UI } from '../ui.js';

export function installSendGuard(ctx, editorTools) {
  const { site, GENERIC, log, state, recordStats, block, on } = ctx;
  const { findEditor, editorOf, isSendButton, getEditorText, setEditorText, triggerSend } = editorTools;

  // ---------------------------------------------------------------------------
  // 1) 글 보내기 가로채기
  // ---------------------------------------------------------------------------
  async function reviewBeforeSend(event, editor, button) {
    if (!state.enabled || state.bypass) return;
    if (state.reviewing) return block(event);
    if (!editor) return;
    const text = getEditorText(editor);
    // hidden: 숨은 글자·명령형 문구도 찾는다 (채팅 글에서만 켬, 경고만 단계)
    const findings = D.detect(text, { customWords: state.customWords, hidden: true });
    if (findings.length === 0) return; // 찾은 것 없음 → 그대로 통과

    block(event);
    log(`글에서 ${findings.length}건 발견 → 보내기 멈춤`);
    state.reviewing = true;
    try {
      const { action, selectedIds } = await UI.showTextReview({ text, findings, existingMap: state.map });
      log('사용자 선택:', action);
      if (action === 'cancel') return;
      if (action === 'mask') {
        const { masked, map } = D.mask(text, findings, selectedIds, state.map);
        state.map = map;
        await setEditorText(editor, masked);
        const chosen = new Set(selectedIds);
        recordStats(findings.filter((f) => chosen.has(f.id)));
      }
      triggerSend(editor, button);
    } finally {
      state.reviewing = false;
    }
  }

  on('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.altKey) return;
    if (e.isComposing || e.keyCode === 229) return; // 한글 조합 중인 Enter는 무시
    const editor = editorOf(e.target);
    if (!editor) return;
    reviewBeforeSend(e, editor, null);
  });

  on('click', (e) => {
    if (!(e.target instanceof Element)) return;
    const btn = e.target.closest('button, [role="button"]');
    if (!isSendButton(btn)) return;
    reviewBeforeSend(e, findEditor() || editorOf(document.activeElement), btn);
  });

  // 폼 제출로 보내는 사이트 대비
  on('submit', (e) => {
    const editor = e.target instanceof Element ? e.target.querySelector(site.editor || GENERIC.editor) : null;
    if (editor) reviewBeforeSend(e, editor, null);
  });
}
