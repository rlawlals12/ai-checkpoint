/**
 * 오프스크린 문서 — 무거운 작업 담당 (OCR, 나중에 문서 처리)
 * 담당: B (김지민) · 모듈 ② 추출
 *
 * 화면에 보이지 않는 확장 전용 페이지라 사이트 보안 정책(CSP)에 막히지 않는다.
 * 주의: 화면에 안 보여서 requestAnimationFrame이 멈춰 있다 (pdf.js로 그릴 때 intent:'print' 사용).
 */
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return;
  if (msg.type === 'OCR') {
    // TODO(B): Tesseract.js(kor+eng)로 msg.dataUrl을 읽어 {available:true, lines:[{words:[{text,bbox}]}]} 돌려주기
    //          언어 데이터는 public/lib/tesseract/lang/ 에서 (chrome.runtime.getURL 사용)
    sendResponse({ available: false, error: '뼈대: OCR 아직 없음' });
    return;
  }
  // TODO(W4): DOC_ANALYZE / DOC_CLEAN (PDF·Word·PPT·Excel·hwpx)
  sendResponse({ ok: false, error: '지원하지 않는 요청' });
});
