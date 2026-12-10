/**
 * src/ocr-result.js — 담당: B
 *
 * ■ 이 파일이 하는 일
 *   tesseract.js가 돌려주는 복잡한 결과를, 뒤 단계(탐지·가리기)가 쓰기 쉬운 '줄 목록'으로 정리합니다.
 *
 * ■ 왜 필요한가요?
 *   tesseract.js(v6 이상)의 결과는 이렇게 겹겹이 들어 있습니다.
 *     blocks(덩어리) → paragraphs(문단) → lines(줄) → words(단어)
 *   탐지(A)와 가리기(B)는 "줄과 단어, 그리고 단어의 위치"만 있으면 됩니다.
 *   그래서 겹을 한 겹으로 펴고, 위치 숫자가 이상한 단어는 걸러냅니다.
 *
 * ■ 돌려주는 모양 (src/image.js 의 ocr() 와 맺은 약속)
 *   [
 *     { text: '줄 전체 글',
 *       words: [ { text:'단어', bbox:{x0,y0,x1,y1}, confidence:92 } ] }
 *   ]
 *   bbox = 단어를 감싸는 네모. (x0,y0)=왼쪽 위, (x1,y1)=오른쪽 아래, 단위는 사진의 픽셀.
 *   confidence = 읽은 글자에 대한 확신(0~100). 모르면 null.
 *
 * ■ 순수 함수로만 만든 이유
 *   브라우저나 tesseract 없이도 Vitest로 시험할 수 있게 하려는 것입니다. (tests/ocr-result.test.js)
 */

/** 단어 하나를 검사해서, 쓸 수 있으면 깨끗하게 만들어 돌려주고 아니면 null 을 돌려줍니다. */
function cleanWord(w) {
  if (!w || typeof w.text !== 'string') return null;
  const text = w.text.trim(); // 앞뒤 공백 제거
  const b = w.bbox;
  if (!text || !b) return null; // 빈 글자나 위치 없는 단어는 버림
  const { x0, y0, x1, y1 } = b;
  // 좌표가 숫자가 아니거나, 너비/높이가 0 이하인 네모는 가릴 수 없으므로 버립니다.
  if (![x0, y0, x1, y1].every(Number.isFinite) || x1 <= x0 || y1 <= y0) return null;
  return { text, bbox: { x0, y0, x1, y1 }, confidence: Number.isFinite(w.confidence) ? w.confidence : null };
}

/**
 * @param {Array|null|undefined} blocks tesseract.js 결과의 data.blocks
 * @returns 줄 목록 (위 설명 참고). 입력이 이상하면 빈 배열 [] 을 돌려줍니다(에러로 죽지 않음).
 */
export function flattenBlocks(blocks) {
  const lines = [];
  // 줄 하나를 정리해서 lines 에 넣는 도우미. 쓸 수 있는 단어가 하나도 없으면 그 줄은 버립니다.
  const addLine = (line) => {
    const words = (line?.words ?? []).map(cleanWord).filter(Boolean);
    if (words.length) lines.push({ text: words.map((w) => w.text).join(' '), words });
  };

  for (const block of Array.isArray(blocks) ? blocks : []) {
    for (const para of block?.paragraphs ?? []) {
      for (const line of para?.lines ?? []) addLine(line);
    }
    // 방어 코드: tesseract 버전에 따라 문단 없이 block 아래에 바로 lines 가 올 수도 있어서 같이 처리합니다.
    for (const line of block?.lines ?? []) addLine(line);
  }
  return lines;
}