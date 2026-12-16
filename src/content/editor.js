/**
 * 입력창 찾기 · 읽기 · 쓰기, 그리고 검사 뒤 다시 보내기(triggerSend)
 * 사이트마다 다른 선택자는 src/adapters/ 에 있고, 여기서는 그 함수를 부른다.
 */
import * as SITE from '../adapters/index.js';

export function createEditor(ctx) {
  const { site, state } = ctx;

  // ---------------------------------------------------------------------------
  // 입력창 찾기 · 읽기 · 쓰기
  // ---------------------------------------------------------------------------
  const findEditor = () => SITE.findEditor(site);

  /** 이벤트가 일어난 곳이 입력창인지 (사이트 규칙 → 일반 규칙 순서) */
  const editorOf = (target) => SITE.editorOf(site, target);

  const isSendButton = (btn) => SITE.isSendButton(site, btn);

  function getEditorText(editor) {
    return editor.tagName === 'TEXTAREA' ? editor.value : editor.innerText;
  }

  async function setEditorText(editor, text) {
    editor.focus();
    if (editor.tagName === 'TEXTAREA') {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(editor, text);
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    // contenteditable(ProseMirror, Quill 등): 전체 선택 후 새 글로 바꾸기 → 편집기 상태도 함께 바뀐다
    const range = document.createRange();
    range.selectNodeContents(editor);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    // 편집기(ProseMirror)는 선택 바뀜을 한 박자 늦게 알아챈다 → 잠깐 기다려야 '전체 선택'이 반영된다
    await new Promise((r) => setTimeout(r, 30));
    // 1) 붙여넣기로 넣기: 여러 줄 글을 편집기가 한 번에 문단으로 바꿔 넣는다.
    //    insertText로 줄바꿈까지 넣으면 줄마다 따로 입력되어, ChatGPT에서 첫 줄만 보내지는 문제가 있었다.
    //    (글만 든 붙여넣기라 아래 파일 붙여넣기 가로채기에는 걸리지 않는다)
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    const paste = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    state.bypass = true; // 우리가 넣는 글은 붙여넣기 검사(file-guard)에서 건너뛴다
    try {
      editor.dispatchEvent(paste);
    } finally {
      state.bypass = false;
    }
    if (paste.defaultPrevented) return; // 편집기가 붙여넣기를 처리함
    // 2) 붙여넣기를 처리하지 않는 편집기는 예전 방식으로
    document.execCommand('insertText', false, text);
  }

  function triggerSend(editor, viaButton) {
    state.bypass = true;
    setTimeout(() => {
      const btn = viaButton && viaButton.isConnected ? viaButton : SITE.findSendButton(site);
      if (btn) btn.click();
      else editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      setTimeout(() => (state.bypass = false), 300);
    }, 60);
  }

  return { findEditor, editorOf, isSendButton, getEditorText, setEditorText, triggerSend };
}
