/**
 * AI 검문소 - OCR 결과 정리와 "제대로 읽었는지" 점검
 *
 * 1) toLines: Tesseract 결과(blocks → paragraphs → lines → words)를 줄 → 단어 목록으로 편다.
 *    위치가 이상한 단어(너비 0, 숫자가 아닌 좌표)는 버리고, 단어마다 확신도(confidence)를 남긴다.
 *    (김지민 님의 flattenBlocks 방식을 가져와 확신도를 더했다)
 *
 * 2) assessOcr: OCR이 글자를 제대로 못 읽었을 수 있는 경우를 찾는다.
 *    - 사진 전체가 흐려서 확신도가 낮은 경우 → 경고 문구
 *    - "이름:", "연락처:" 같은 항목 이름은 읽었는데, 그 옆에서 개인정보를 하나도 못 찾은 줄
 *      (예: 흐린 사진에서 "이름: 홍길동"을 "이름: BUS"로 잘못 읽음)
 *      → 그 자리를 '읽기 불확실' 항목으로 만들어 기본으로 가린다 (사용자가 1클릭으로 풀 수 있음)
 *
 * 왜 단어 하나하나의 확신도로 판단하지 않나?
 *   실제로 재 보니 잘못 읽은 "BUS"도 확신도 78로 높게 나오고, 멀쩡히 읽은 계좌번호가 3으로 나오기도 했다.
 *   단어 확신도는 들쭉날쭉해서, 사진 전체 평균과 "항목 이름은 있는데 값을 못 찾음"을 함께 본다.
 *
 * 화면(DOM)·크롬 API를 쓰지 않는 순수 함수라 Vitest로 시험할 수 있다. (tests/ocr-result.test.js)
 */

/** 사진 전체 평균 확신도가 이보다 낮으면 경고 (실측: 깨끗한 사진 88, 약간 흐림 82, 많이 흐림 52) */
export const LOW_AVG_CONFIDENCE = 70;
/** 확신도 60 미만 단어가 이 비율을 넘으면 경고 (실측: 5%, 12%, 53%) */
export const LOW_WORD_RATIO = 0.25;
const LOW_WORD = 60;

/** 단어 하나를 검사해 쓸 수 있으면 깨끗하게 만들고, 아니면 null */
function cleanWord(w) {
  if (!w || typeof w.text !== 'string') return null;
  const text = w.text.trim();
  const b = w.bbox;
  if (!text || !b) return null;
  const { x0, y0, x1, y1 } = b;
  if (![x0, y0, x1, y1].every(Number.isFinite) || x1 <= x0 || y1 <= y0) return null; // 가릴 수 없는 상자
  return { text, bbox: { x0, y0, x1, y1 }, confidence: Number.isFinite(w.confidence) ? w.confidence : null };
}

/**
 * Tesseract 결과(data)를 줄 목록으로 편다.
 * @returns {Array<{text:string, bbox?:object, words:Array<{text,bbox,confidence}>}>}
 */
export function toLines(data) {
  const lines = [];
  const add = (line) => {
    const words = (line?.words ?? []).map(cleanWord).filter(Boolean);
    if (words.length) lines.push({ text: words.map((w) => w.text).join(' '), bbox: line.bbox, words });
  };
  const blocks = Array.isArray(data?.blocks) ? data.blocks : [];
  if (blocks.length) {
    for (const block of blocks) {
      for (const para of block?.paragraphs ?? []) for (const line of para?.lines ?? []) add(line);
      for (const line of block?.lines ?? []) add(line); // 버전에 따라 문단 없이 줄이 오는 경우
    }
  } else if (Array.isArray(data?.lines)) data.lines.forEach(add);
  return lines;
}

/** 개인정보가 따라오는 항목 이름 (띄어 읽어도 찾도록 띄어쓰기를 지운 글에서 찾는다) */
const LABEL = /(이름|성명|성함|임차인|임대인|신청인|보호자|연락처|전화번호|전화|휴대폰|핸드폰|휴대전화|주민등록번호|주민번호|생년월일|계좌번호|계좌|주소|이메일|메일|카드번호|여권번호|면허번호)[:：]?/g;
/** 글자가 하나도 없는 조각(문장부호·기호만)은 값으로 보지 않는다 */
const HAS_CONTENT = /[가-힣A-Za-z0-9]/;

const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * OCR이 제대로 읽었는지 점검한다.
 * @param {Array} lines  toLines() 결과 (원래 사진 좌표)
 * @param {Array} findings  이 사진에서 찾은 항목 (boxes가 있는 것만 본다)
 * @returns {{
 *   words:number, avgConfidence:number|null, lowRatio:number, lowQuality:boolean,
 *   unsure:Array<{label:string, value:string, boxes:Array, line:string}>
 * }}
 */
export function assessOcr(lines, findings = []) {
  const all = (lines || []).flatMap((l) => l.words || []);
  const scored = all.filter((w) => Number.isFinite(w.confidence));
  const avgConfidence = scored.length ? scored.reduce((s, w) => s + w.confidence, 0) / scored.length : null;
  const lowRatio = scored.length ? scored.filter((w) => w.confidence < LOW_WORD).length / scored.length : 0;
  // 글자가 거의 없는 사진(풍경 등)은 판단하지 않는다
  const lowQuality = scored.length >= 5 && (avgConfidence < LOW_AVG_CONFIDENCE || lowRatio > LOW_WORD_RATIO);

  const found = findings.flatMap((f) => f.boxes || []);
  const unsure = [];
  for (const line of lines || []) {
    // 띄어쓰기 없이 이어 붙인 글 + 글자마다 몇 번째 단어인지
    let compact = '';
    const owner = [];
    line.words.forEach((w, i) => {
      for (const ch of w.text) {
        compact += ch;
        owner.push(i);
      }
    });
    const labels = [...compact.matchAll(LABEL)].map((m) => ({ label: m[1], firstWord: owner[m.index], nextWord: owner[m.index + m[0].length - 1] + 1 }));
    labels.forEach((lb, k) => {
      const end = k + 1 < labels.length ? labels[k + 1].firstWord : line.words.length; // 다음 항목 이름 전까지가 값
      const valueWords = line.words.slice(lb.nextWord, end).filter((w) => HAS_CONTENT.test(w.text));
      if (!valueWords.length) return; // 값이 비어 있는 칸(양식 빈칸)은 건너뛴다
      if (valueWords.some((w) => found.some((b) => overlaps(w.bbox, b)))) return; // 이미 찾아서 가림
      const box = valueWords.reduce(
        (b, w) => ({ x0: Math.min(b.x0, w.bbox.x0), y0: Math.min(b.y0, w.bbox.y0), x1: Math.max(b.x1, w.bbox.x1), y1: Math.max(b.y1, w.bbox.y1) }),
        { ...valueWords[0].bbox }
      );
      unsure.push({ label: lb.label, value: valueWords.map((w) => w.text).join(' '), boxes: [box], line: line.text });
    });
  }
  return { words: scored.length, avgConfidence, lowRatio, lowQuality, unsure };
}
