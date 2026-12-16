/**
 * 사이트 요소(어댑터) — 사이트마다 다른 부분을 여기에만 모아 둔다.
 * 담당: C (이석희)
 *
 * src/content.js는 선택자를 직접 쓰지 않고 아래 함수를 쓴다.
 * 사이트 화면이 바뀌면 chatgpt.js / claude.js 한 줄만 고치면 된다.
 *
 * 사이트 추가 (2주차 계획: Gemini는 Should, Perplexity·Copilot·뤼튼·클로바X는 Could)
 *   1) 같은 모양의 파일(예: gemini.js)을 만들고  2) 아래 ADAPTERS에 넣고
 *   3) entrypoints/content.js의 matches에 주소 추가
 */
import chatgpt from './chatgpt.js';
import claude from './claude.js';

export const ADAPTERS = [chatgpt, claude];

/** 사이트 선택자가 비어 있거나 못 찾을 때 대신 쓰는 일반 규칙 */
export const GENERIC = {
  editor: 'textarea, div[contenteditable="true"], div[contenteditable="plaintext-only"]',
  sendWords: /(send|submit|보내기|전송|질문하기|입력)/i,
};

/** 검문소 화면 (사이트 요소로 보지 않음) */
const OURS = '.ai-gate-host';

/** 화면에 실제로 보이는지 */
const visible = (el) => !!el && el.getClientRects().length > 0;

/**
 * 지금 주소에 맞는 사이트 (없으면 null)
 * @param {string} hostname  예: location.hostname
 */
export const adapterFor = (hostname) => ADAPTERS.find((a) => a.hosts.includes(hostname)) || null;

/**
 * 대화 화면인지 (입력창이 있어야 하는 화면인지 → 아니면 "보호 꺼짐" 경고를 띄우지 않음)
 * @param {Object} adapter
 * @param {string} pathname  예: location.pathname
 */
export const isChatPage = (adapter, pathname) => !adapter.chatPaths || adapter.chatPaths.test(pathname);

/** 화면에서 보이는 입력창 찾기 (없으면 null) */
export function findEditor(adapter) {
  const sel = adapter.editor;
  return (sel && [...document.querySelectorAll(sel)].find(visible)) || null;
}

/** 이벤트가 일어난 곳이 입력창인지 (사이트 선택자 → 일반 규칙 순서). 입력창이면 그 요소, 아니면 null */
export function editorOf(adapter, target) {
  if (!(target instanceof Element)) return null;
  if (adapter.editor) {
    const e = target.closest(adapter.editor);
    if (e) return e;
  }
  const g = target.closest(GENERIC.editor);
  return g && !g.closest(OURS) ? g : null;
}

/** 화면에서 보내기 버튼 찾기 (없으면 null) */
export function findSendButton(adapter) {
  return adapter.sendButton ? document.querySelector(adapter.sendButton) : null;
}

/** 이 첨부 칸이 이 파일을 받는지 (accept가 비어 있으면 모두 받음) */
function acceptsFile(input, file) {
  const rules = (input.accept || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();
  return !rules.length || rules.some((r) => r === '*/*' || (r.startsWith('.') ? name.endsWith(r) : r.endsWith('/*') ? type.startsWith(r.slice(0, -1)) : type === r));
}

/** 화면의 첨부 칸 중 이 파일들을 모두 받을 수 있는 것 (없으면 null) */
export function findFileInput(adapter, files) {
  const inputs = adapter.fileInput ? [...document.querySelectorAll(adapter.fileInput)] : [];
  return inputs.find((i) => !i.disabled && (files.length < 2 || i.multiple) && files.every((f) => acceptsFile(i, f))) || null;
}

/** 버튼에서 가장 가까운 입력창 (보낸 메시지를 수정하는 칸 등). 없으면 null */
export function editorNear(adapter, btn) {
  const sel = [adapter.editor, GENERIC.editor].filter(Boolean).join(', ');
  let box = btn?.parentElement;
  for (let i = 0; i < 4 && box; i++, box = box.parentElement) {
    const found = [...box.querySelectorAll(sel)].find((e) => visible(e) && !e.closest(OURS));
    if (found) return found;
  }
  return null;
}

/** 이 버튼이 보내기 버튼인지 */
export function isSendButton(adapter, btn) {
  if (!btn) return false;
  if (adapter.sendButton && btn.matches(adapter.sendButton)) return true;
  // 일반 규칙: 입력창 가까이에 있고 이름이 "보내기/전송/Send"인 버튼
  const label = `${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('title') || ''} ${btn.getAttribute('data-testid') || ''} ${btn.textContent || ''}`;
  if (!GENERIC.sendWords.test(label) && btn.type !== 'submit') return false;
  if (GENERIC.sendWords.test(label) && editorNear(adapter, btn)) return true;
  const editor = findEditor(adapter) || document.activeElement;
  if (!editor || !editor.isConnected) return false;
  let box = editor;
  for (let i = 0; i < 6 && box; i++, box = box.parentElement) if (box.contains(btn)) return true;
  return false;
}

/**
 * 개발자 도구 Console에서 사이트 요소가 맞는지 한 번에 확인 (개발용)
 * src/content.js가 켜질 때 window.__aiGateCheck 로 등록한다.
 */
export function checkAdapter(adapter) {
  if (!adapter || !adapter.hosts) return { site: '지원하지 않는 사이트' };
  const result = {
    site: adapter.name,
    chatPage: isChatPage(adapter, location.pathname),
    editor: !!findEditor(adapter),
    sendButton: !!findSendButton(adapter), // 글을 써야 나타나는 사이트가 많음
    answer: adapter.answer ? document.querySelectorAll(adapter.answer).length : 0, // 답변이 있어야 1 이상
    fileInput: adapter.fileInput ? document.querySelectorAll(adapter.fileInput).length : 0,
  };
  console.table(result);
  return result;
}
