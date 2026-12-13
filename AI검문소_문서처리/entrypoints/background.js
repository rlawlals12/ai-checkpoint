/**
 * AI 검문소 - 백그라운드(서비스 워커)
 *
 * 콘텐츠 스크립트는 AI 사이트 안에서 돌기 때문에 OCR·문서 처리 같은 무거운 작업을
 * 직접 돌리기 어렵다. 그래서 확장 프로그램의 "오프스크린 문서"에 맡긴다.
 *   콘텐츠 스크립트 → (요청) → 백그라운드 → 오프스크린 문서(OCR·문서 엔진) → 결과
 */
export default defineBackground(() => {
  const OFFSCREEN_URL = 'offscreen.html'; // entrypoints/offscreen/ → 빌드하면 offscreen.html
  let creating = null;

  async function ensureOffscreen() {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)],
    });
    if (contexts.length > 0) return;
    if (!creating) {
      creating = chrome.offscreen.createDocument({
        url: OFFSCREEN_URL,
        reasons: ['WORKERS', 'DOM_PARSER', 'BLOBS'],
        justification: '사진 속 글자(OCR)와 문서 속 개인정보를 브라우저 안에서 검사하기 위해',
      });
    }
    try {
      await creating;
    } finally {
      creating = null;
    }
  }

  const RELAYED = (type) => type === 'OCR' || String(type).startsWith('DOC_');

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.target !== 'background' || !RELAYED(msg.type)) return;
    (async () => {
      try {
        await ensureOffscreen();
        const res = await chrome.runtime.sendMessage({ ...msg, target: 'offscreen' });
        sendResponse(res);
      } catch (e) {
        sendResponse(msg.type === 'OCR' ? { available: false, error: String(e) } : { ok: false, error: String(e) });
      }
    })();
    return true; // 비동기 응답
  });

  chrome.runtime.onInstalled.addListener(() => {
    chrome.storage.local.get({ enabled: true, customWords: [], stats: { total: 0, byType: {}, byDay: {} } }, (s) => chrome.storage.local.set(s));
  });
});
