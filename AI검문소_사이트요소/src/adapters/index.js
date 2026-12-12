/**
 * 사이트 요소(어댑터) — 사이트마다 다른 부분을 여기에만 모아 둔다.
 * 담당: C (이석희)
 *
 * 다른 파일은 선택자를 직접 쓰지 말고 아래 함수를 쓴다. 그래야 사이트 화면이 바뀌어도
 * chatgpt.js / claude.js 한 줄만 고치면 된다.
 *
 * 사이트 추가: 같은 모양의 파일(예: gemini.js)을 만들고 → ADAPTERS에 넣고
 *            → entrypoints/content.js의 matches에 주소 추가
 */
import chatgpt from './chatgpt.js';
import claude from './claude.js';

export const ADAPTERS = [chatgpt, claude];

/** 선택자가 안 맞을 때 대신 쓰는 일반 규칙 (완벽하지 않으니 위 파일의 선택자를 정확히 적는 게 우선) */
export const GENERIC = {
  editor: 'textarea, div[contenteditable="true"], div[contenteditable="plaintext-only"]',
  sendWords: /(send|submit|보내기|전송|질문하기)/i,
};

/** 검문소 화면 안쪽은 사이트 요소로 보지 않는다 */
const OURS = '.ai-gate-host';

/**
 * 지금 주소에 맞는 사이트 (없으면 null → 검문소가 동작하지 않음)
 * @param {string} hostname  예: location.hostname
 */
export const adapterFor = (hostname) => ADAPTERS.find((a) => a.hosts.includes(hostname)) || null;

/**
 * 대화 화면인지 (입력창이 있어야 하는 화면인지)
 * @param {Object} adapter
 * @param {string} pathname  예: location.pathname
 */
export const isChatPage = (adapter, pathname) => !adapter.chatPaths || adapter.chatPaths.test(pathname);

/** 화면에서 입력창 찾기 (보이는 것 우선, 없으면 null) */
export function findEditor(adapter, root = document) {
  const list = [...root.querySelectorAll(adapter.editor || GENERIC.editor)].filter((e) => !e.closest(OURS));
  return list.find((e) => e.offsetParent !== null) || list[0] || null;
}

/** 이벤트가 일어난 요소가 입력창 안이면 그 입력창 (아니면 null) */
export function editorOf(adapter, target) {
  if (!(target instanceof Element) || target.closest(OURS)) return null;
  return (adapter.editor && target.closest(adapter.editor)) || target.closest(GENERIC.editor);
}

/** 화면에서 보내기 버튼 찾기 */
export function findSendButton(adapter, root = document) {
  return adapter.sendButton ? root.querySelector(adapter.sendButton) : null;
}

/** 이 버튼이 보내기 버튼인지 (선택자가 안 맞으면 버튼 이름에 '보내기·send'가 있는지로 판단) */
export function isSendButton(adapter, btn) {
  if (!(btn instanceof Element) || btn.closest(OURS)) return false;
  if (adapter.sendButton && btn.matches(adapter.sendButton)) return true;
  const label = `${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('data-testid') || ''} ${btn.textContent || ''}`;
  return GENERIC.sendWords.test(label);
}

/**
 * 개발자 도구 Console에서 사이트 요소가 맞는지 한 번에 확인 (개발용)
 * pipeline.js가 켜질 때 window.__aiGateCheck 로 등록해 둔다.
 * @returns {{site:string, editor:boolean, sendButton:boolean, answer:number, fileInput:number}}
 */
export function checkAdapter(adapter = adapterFor(location.hostname)) {
  if (!adapter) return { site: '지원하지 않는 사이트' };
  const result = {
    site: adapter.name,
    chatPage: isChatPage(adapter, location.pathname),
    editor: !!findEditor(adapter),
    sendButton: !!findSendButton(adapter), // 글을 써야 나타나는 사이트가 많음
    answer: document.querySelectorAll(adapter.answer).length, // 답변이 있어야 1 이상
    fileInput: document.querySelectorAll(adapter.fileInput).length,
  };
  console.table(result);
  return result;
}
