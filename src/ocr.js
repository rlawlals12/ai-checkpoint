/**
 * AI 검문소 - 오프스크린 문서: OCR 담당
 *
 * lib/tesseract/ 안의 Tesseract.js(한국어+영어)로 사진 속 글자를 읽는다.
 * 실행 파일과 언어 데이터를 모두 확장 안에서 불러오므로 인터넷 연결이 생기지 않는다.
 * 문서 엔진(doc-engine.js)도 PDF 속 사진을 읽을 때 AIGateOCR을 import해서 쓴다.
 */
let workerPromise = null;

function getWorker() {
  if (typeof Tesseract === 'undefined') return null;
  if (!workerPromise) {
    workerPromise = Tesseract.createWorker('kor+eng', 1, {
      workerPath: chrome.runtime.getURL('lib/tesseract/worker.min.js'),
      corePath: chrome.runtime.getURL('lib/tesseract/core/'),
      langPath: chrome.runtime.getURL('lib/tesseract/lang/'),
      workerBlobURL: false,
    });
  }
  return workerPromise;
}

/**
 * Tesseract 결과를 줄 → 단어 구조로 평탄화한다.
 * 단어 단위 위치가 있어야 개인정보 부분만 정확히 가릴 수 있다.
 */
function toLines(data) {
  const lines = [];
  const pushLine = (l) => {
    const words = (l.words || [])
      .filter((w) => w.text && w.text.trim())
      .map((w) => ({ text: w.text.trim(), bbox: w.bbox }));
    if (words.length) lines.push({ text: l.text, bbox: l.bbox, words });
  };
  if (Array.isArray(data.lines) && data.lines.length) data.lines.forEach(pushLine);
  else {
    for (const block of data.blocks || []) {
      for (const para of block.paragraphs || []) (para.lines || []).forEach(pushLine);
    }
  }
  return lines;
}

/** image: dataURL 문자열 또는 canvas */
async function recognize(image) {
  const workerP = getWorker();
  if (!workerP) return { available: false };
  const worker = await workerP;
  const { data } = await worker.recognize(image, {}, { blocks: true });
  return { available: true, lines: toLines(data) };
}

export const AIGateOCR = { recognize };

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen' || msg.type !== 'OCR') return;
  recognize(msg.dataUrl)
    .then(sendResponse)
    .catch((e) => sendResponse({ available: false, error: String(e) }));
  return true;
});
