/**
 * ChatGPT 사이트 요소 — 담당: C (이석희)
 *
 * 선택자(CSS로 화면 요소를 가리키는 주소)는 쉼표로 여러 개 적을 수 있다. 하나만 맞아도 찾는다.
 * 사이트가 화면을 바꾸면 안 맞을 수 있으니 docs/사이트_요소_확인.md 순서로 다시 확인한다.
 *
 * 마지막 확인: 아직 실제 사이트에서 확인 전 (완성본 v0.4에서 쓰던 값)
 */
export default {
  name: 'ChatGPT',

  /** 사이트 주소 (entrypoints/content.js의 matches에도 같은 주소가 있어야 함) */
  hosts: ['chatgpt.com', 'chat.openai.com'],

  /** 대화 화면 주소 규칙. 여기 맞지 않는 화면(로그인·설정 등)에서는 "보호 꺼짐" 경고를 띄우지 않는다 */
  chatPaths: /^\/(?!(auth|login|admin|settings|gpts\b))/,

  /** 입력창 (글 쓰는 칸) */
  editor: '#prompt-textarea, div.ProseMirror[contenteditable="true"]',

  /** 보내기 버튼 (글을 써야 나타나는 경우가 많음) */
  sendButton: 'button[data-testid="send-button"], #composer-submit-button',

  /** AI 답변 영역 (복원 표시에 사용) */
  answer: '[data-message-author-role="assistant"]',

  /** 파일 첨부 칸 (📎 버튼 뒤에 숨어 있음) */
  fileInput: 'input[type="file"]',
};
