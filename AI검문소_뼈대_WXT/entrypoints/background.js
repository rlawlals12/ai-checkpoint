/**
 * 백그라운드(서비스 워커) — 메시지 중계 · 담당: C (이석희)
 *
 * 콘텐츠 스크립트(AI 사이트 안)는 무거운 일(OCR·문서)을 직접 하기 어려워서
 * 확장 전용 "오프스크린 문서"에 맡긴다:  content → background → offscreen → 결과
 */
export default defineBackground(() => {
  const OFFSCREEN_URL = 'offscreen.html'; // entrypoints/offscreen/ → 빌드하면 offscreen.html

  async function ensureOffscreen() {
    const ctx = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
    if (ctx.length) return;
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_URL,
      reasons: ['WORKERS', 'DOM_PARSER', 'BLOBS'],
      justification: '사진 속 글자(OCR)와 문서를 브라우저 안에서 검사하기 위해',
    });
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.target !== 'background') return;
    (async () => {
      try {
        await ensureOffscreen();
        sendResponse(await chrome.runtime.sendMessage({ ...msg, target: 'offscreen' }));
      } catch (e) {
        sendResponse({ available: false, ok: false, error: String(e) });
      }
    })();
    return true; // 비동기 응답
  });
});
