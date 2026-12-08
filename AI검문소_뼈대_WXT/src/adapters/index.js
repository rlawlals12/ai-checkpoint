/**
 * 사이트 어댑터 — 사이트마다 다른 부분(입력창·보내기 버튼·답변 위치)을 여기에만 둔다.
 * 담당: B (김지민) · 모듈 ① 수집
 *
 * 사이트 화면이 바뀌면 여기만 고치면 된다. (개발자 도구 F12 → 요소 검사로 실제 구조 확인)
 * 지원 사이트를 늘릴 때는 아래 배열에 하나 추가하고, entrypoints/content.js의 matches에도 주소를 넣는다.
 */
export const ADAPTERS = [
  {
    name: 'ChatGPT',
    hosts: ['chatgpt.com', 'chat.openai.com'],
    // TODO(B): 실제 사이트에서 확인한 선택자로 바꾸기
    editor: '#prompt-textarea, div.ProseMirror[contenteditable="true"]',
    sendButton: 'button[data-testid="send-button"]',
    answer: '[data-message-author-role="assistant"]',
    fileInput: 'input[type="file"]',
  },
  {
    name: 'Claude',
    hosts: ['claude.ai'],
    // TODO(B): 실제 사이트에서 확인한 선택자로 바꾸기
    editor: 'div.ProseMirror[contenteditable="true"]',
    sendButton: 'button[aria-label="Send message"]',
    answer: '.font-claude-response',
    fileInput: 'input[type="file"]',
  },
];

/** 지금 주소에 맞는 어댑터 (없으면 null) */
export const adapterFor = (hostname) => ADAPTERS.find((a) => a.hosts.includes(hostname)) || null;
