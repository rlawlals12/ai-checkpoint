/**
 * entrypoints/offscreen/main.js  — 담당: B (김지민)
 *
 * ■ 이 파일이 하는 일 (한 줄 요약)
 *   "사진을 받아서 안에 있는 글자와 그 글자의 위치를 읽어 돌려주는" 파일입니다.
 *
 * ■ 왜 '오프스크린 문서'라는 곳에서 하나요?
 *   - OCR은 무겁고 오래 걸려서, 사용자가 보는 웹페이지(ChatGPT 등) 안에서 돌리면 화면이 멈춥니다.
 *   - 웹페이지 안에서는 사이트의 보안 규칙(CSP)이 외부 파일 실행을 막기도 합니다.
 *   - 그래서 화면에 보이지 않는 '확장 프로그램 전용 페이지(offscreen)'를 하나 만들어 거기서 처리합니다.
 *
 * ■ 전체 흐름
 *   content script(웹페이지) → background.js → 이 파일(offscreen) → 결과를 거꾸로 전달
 *   요청: { target:'offscreen', type:'OCR', dataUrl }   ← dataUrl은 사진을 글자로 바꾼 값("data:image/png;base64,...")
 *   응답: { available:true, lines:[ { text, words:[{ text, bbox:{x0,y0,x1,y1}, confidence }] } ] }
 *         실패하면 { available:false, error:'이유' }  → 받는 쪽은 사진 전송을 막아야 합니다(안전 우선).
 *
 * ■ 기존(뼈대) 파일과 달라진 점
 *   기존에는 "OCR 하는 척"만 하는 빈 코드(TODO)였습니다. 이제 tesseract.js로 진짜 글자를 읽습니다.
 *
 * ■ 개인정보 안전
 *   인터넷(CDN)에서 아무 파일도 받지 않습니다. 실행 파일과 한국어/영어 데이터는 모두
 *   확장 프로그램 안(public/lib/tesseract/)에 들어 있습니다. 사진이 밖으로 나가지 않습니다.
 *   (그 파일들을 채우는 방법: npm run ocr:assets → scripts/copy-ocr-assets.mjs)
 */
import { createWorker } from 'tesseract.js';
import { flattenBlocks } from '../../src/ocr-result.js';

// 읽을 언어: 한국어(kor) + 영어(eng). 사진에 섞여 있어도 읽습니다.
const LANGS = ['kor', 'eng'];
// OCR 엔진 종류. 1 = 최신 방식(LSTM)만 사용. 정확도가 더 좋습니다.
const OEM_LSTM_ONLY = 1;
// 60초 안에 안 끝나면 포기합니다. (무한 대기하면 사용자의 전송이 영원히 막히기 때문)
const OCR_TIMEOUT_MS = 60_000;

// worker = OCR을 실제로 수행하는 '일꾼'. 만드는 데 몇 초 걸려서 한 번 만들고 계속 재사용합니다.
let workerPromise = null;
// 사진이 여러 장 와도 한 장씩 차례로 처리하도록 줄을 세웁니다. (동시에 돌리면 느려지거나 꼬임)
let queue = Promise.resolve();

/** 일꾼을 (없으면) 만들어서 돌려줍니다. */
function getWorker() {
  if (!workerPromise) {
    workerPromise = createWorker(LANGS, OEM_LSTM_ONLY, {
      // 아래 4개는 "필요한 파일을 인터넷이 아니라 확장 프로그램 안에서 찾아라"는 설정입니다.
      // chrome.runtime.getURL('경로') = 확장 프로그램 안 파일의 주소를 만들어 줍니다.
      workerPath: chrome.runtime.getURL('lib/tesseract/worker.min.js'), // 일꾼 프로그램
      corePath: chrome.runtime.getURL('lib/tesseract'), // OCR 엔진(core) 폴더. 기기에 맞는 파일을 알아서 고름
      langPath: chrome.runtime.getURL('lib/tesseract/lang'), // 한국어/영어 학습 데이터 폴더
      // 기본값은 일꾼을 임시 주소(blob)로 만들어 실행하는데, 확장 프로그램 보안 규칙이 이를 막습니다.
      workerBlobURL: false,
      // 언어 데이터를 브라우저에 따로 저장(캐시)하지 않습니다. 이미 확장 안에 있으니 필요 없습니다.
      cacheMethod: 'none',
    }).catch((e) => {
      // 만들다 실패하면 실패한 결과가 계속 남아 있지 않도록 비웁니다 → 다음 요청 때 다시 시도.
      workerPromise = null;
      throw e;
    });
  }
  return workerPromise;
}

/** 멈춰 버린 일꾼을 종료하고 버립니다. (시간 초과 때 사용) 다음 요청 때 새로 만듭니다. */
async function resetWorker() {
  const p = workerPromise;
  workerPromise = null;
  if (!p) return;
  try {
    (await p).terminate();
  } catch {
    /* 이미 죽어 있으면 할 일이 없으므로 무시 */
  }
}

/** 사진 한 장을 읽어서 '줄 목록'으로 돌려줍니다. */
async function recognize(dataUrl) {
  const worker = await getWorker();
  // 세 번째 인자 { blocks:true } 가 중요합니다.
  // tesseract.js v6 이상은 기본으로 '글 내용(text)'만 주고, 글자의 위치(좌표)는 이걸 켜야 줍니다.
  // 위치가 있어야 "어디를 검은 박스로 가릴지" 알 수 있습니다.
  const { data } = await worker.recognize(dataUrl, {}, { blocks: true });
  if (!Array.isArray(data?.blocks)) {
    // 위치 정보가 없으면 가릴 수 없으므로 조용히 넘어가지 않고 '실패'로 처리합니다.
    throw new Error('OCR 결과에 글자 위치(blocks)가 없어요');
  }
  // tesseract가 주는 겹겹의 구조(blocks→paragraphs→lines→words)를 줄 목록으로 평평하게 폅니다.
  return flattenBlocks(data.blocks);
}

/** recognize 를 하되, 60초가 지나면 실패로 끝냅니다. */
function recognizeWithTimeout(dataUrl) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      resetWorker(); // 멈춘 일꾼 정리
      reject(new Error(`OCR이 ${OCR_TIMEOUT_MS / 1000}초 안에 끝나지 않았어요`));
    }, OCR_TIMEOUT_MS);
  });
  // 둘 중 먼저 끝나는 쪽이 결과가 됩니다. 끝나면 타이머는 꺼 줍니다.
  return Promise.race([recognize(dataUrl), timeout]).finally(() => clearTimeout(timer));
}

// background.js 가 보내는 메시지를 받는 곳
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  // 다른 곳을 향한 메시지(target 이 offscreen 이 아닌 것)는 무시합니다.
  if (msg?.target !== 'offscreen') return;

  if (msg.type === 'OCR') {
    // 사진 형식이 아닌 값이 오면 바로 실패 응답 (이상한 입력 방어)
    if (typeof msg.dataUrl !== 'string' || !msg.dataUrl.startsWith('data:image/')) {
      sendResponse({ available: false, error: '사진(dataUrl)이 아니에요' });
      return;
    }
    // 앞 사진 처리가 끝난 뒤 이 사진을 처리하고, 결과를 응답합니다.
    queue = queue
      .then(() => recognizeWithTimeout(msg.dataUrl))
      .then(
        (lines) => sendResponse({ available: true, lines }),
        (e) => sendResponse({ available: false, error: String(e?.message ?? e) }),
      );
    // true = "응답을 나중에(비동기로) 보낼 테니 연결을 닫지 마라"는 크롬 규칙입니다. 빼면 응답이 사라집니다.
    return true;
  }

  // TODO(W4): DOC_ANALYZE / DOC_CLEAN (PDF·Word·PPT·Excel·hwpx 처리) — 4주차에 추가
  sendResponse({ ok: false, error: '지원하지 않는 요청' });
});