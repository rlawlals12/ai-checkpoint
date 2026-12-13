/**
 * AI 검문소 - 오프스크린 문서: OCR 담당
 *
 * lib/tesseract/ 안의 Tesseract.js(한국어+영어)로 사진 속 글자를 읽는다.
 * 실행 파일과 언어 데이터를 모두 확장 안에서 불러오므로 인터넷 연결이 생기지 않는다.
 * 문서 엔진(doc-engine.js)도 PDF 속 사진을 읽을 때 AIGateOCR을 import해서 쓴다.
 */
import { toLines } from './ocr-result.js';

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
 * Tesseract 결과를 줄 → 단어 구조로 평탄화하는 일은 ocr-result.js의 toLines가 맡는다.
 * (위치가 이상한 단어는 버리고, 단어마다 확신도를 남긴다)
 */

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
