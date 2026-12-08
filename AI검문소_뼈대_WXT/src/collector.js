/**
 * 모듈 ① 수집 — 보내기·첨부를 사이트보다 먼저 가로채기
 * 담당: B (김지민)
 *
 * 핵심: window의 "캡처 단계"에 감시를 건다 (이벤트가 가장 먼저 도착하는 곳).
 * entrypoints/content.js에서 runAt: 'document_start' 라서 사이트 코드보다 먼저 실행된다.
 */
import { detect } from './detector.js';

let bypass = false; // 검사를 마친 뒤 우리가 다시 보낼 때 true

/** 입력창 글 읽기 */
export const getText = (editor) => (editor.tagName === 'TEXTAREA' ? editor.value : editor.innerText);

/** 입력창 글 바꾸기 */
export function setText(editor, text) {
  // [임시 구현] TODO(B): ChatGPT·Claude 입력창(ProseMirror)에서 실제로 바뀌는지 확인 (PoC ①)
  editor.focus();
  if (editor.tagName === 'TEXTAREA') {
    editor.value = text;
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  const r = document.createRange();
  r.selectNodeContents(editor);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  document.execCommand('insertText', false, text);
}

/** 검사가 끝난 뒤 다시 보내기 */
export function resend(adapter, editor) {
  bypass = true;
  setTimeout(() => {
    const btn = document.querySelector(adapter.sendButton);
    if (btn) btn.click();
    else editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    setTimeout(() => (bypass = false), 300);
  }, 50);
}

/**
 * 가로채기 시작
 * @param {Object} adapter
 * @param {(payload: import('./types.js').Payload) => void} onSend
 */
export function startCollector(adapter, onSend) {
  // 1) Enter로 보내기
  window.addEventListener(
    'keydown',
    (e) => {
      if (bypass || e.key !== 'Enter' || e.shiftKey || e.isComposing) return; // 한글 조합 중 Enter는 무시
      const editor = e.target instanceof Element ? e.target.closest(adapter.editor) : null;
      if (!editor) return;
      const text = getText(editor);
      // 이벤트를 막을지 바로 정해야 해서, 찾은 게 있는지 먼저 확인
      if (!detect(text).length) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onSend({ kind: 'text', text, editor });
    },
    { capture: true }
  );

  // 2) 보내기 버튼 클릭
  // TODO(B): adapter.sendButton 클릭을 같은 방식으로 가로채기

  // 3) 파일: 붙여넣기 · 끌어다 놓기 · 첨부 버튼('input'과 'change' 둘 다)
  // TODO(B): paste / drop / input·change 이벤트 가로채기 → onSend({kind:'files', files})
  //          가린 파일로 바꿔 다시 보내기 (PoC ②)
}
