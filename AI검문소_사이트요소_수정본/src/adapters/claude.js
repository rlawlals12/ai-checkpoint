/**
 * Claude 사이트 요소 — 담당: C (이석희)
 *
 * 선택자는 쉼표로 여러 개 적을 수 있다. 하나만 맞아도 찾는다.
 * 보내기 버튼 이름(aria-label)은 화면 언어에 따라 영어/한국어가 다를 수 있어 둘 다 적었다.
 *
 * 마지막 확인: 아직 실제 사이트에서 확인 전 (v0.4 src/content.js의 SITES에서 옮긴 값)
 */
export default {
  name: 'Claude',
  hosts: ['claude.ai'],

  /** 대화 화면: 새 대화(/new), 대화(/chat/...), 프로젝트(/project/...) */
  chatPaths: /^\/(new|chat\/|project\/)/,

  editor: 'div.ProseMirror[contenteditable="true"]',
  sendButton: 'button[aria-label="Send message"], button[aria-label="메시지 보내기"]',

  /** 확인용 (__aiGateCheck) */
  answer: '.font-claude-response, [data-is-streaming]',
  fileInput: 'input[type="file"]',
};
