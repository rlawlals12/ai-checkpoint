/**
 * 위치가 있는 글자(사진 OCR 단어, PDF 글자 조각)에서 찾기
 * 조각을 이어 붙여 detect()로 검사하고, 찾은 항목마다 가릴 상자(boxes) 좌표를 계산한다.
 */

import { detect } from './detect.js';
import { SURNAMES } from './rules-personal.js';

// ---------------------------------------------------------------------------
// 위치가 있는 글자(사진 OCR 단어, PDF 글자 조각)에서 찾기
// ---------------------------------------------------------------------------

/**
 * 위치 정보가 있는 글자 조각들을 이어 붙여 검사하고, 찾은 항목마다 가릴 상자를 계산한다.
 * 조각의 일부만 개인정보이면 글자 수 비율로 가로 위치를 나눈다.
 *
 * [OCR 띄어 읽기 보완] OCR은 한글을 "서 울 특별시 관 악 로"처럼 한 글자씩 떼어 읽을 때가 많고,
 * 글자 사이 간격이 실제 띄어쓰기 간격과 거의 같아서 간격만으로는 다시 붙일 수 없다.
 * 그래서 (1) 원래 글로 한 번 검사하고, (2) 한 글자짜리 한글 조각을 이웃과 붙인 글로 한 번 더 검사한 뒤,
 * 두 번째 검사가 더 넓게 찾은 것(예: "101동 1203호" → 주소 전체)으로 바꾸거나 빠진 것을 보탠다.
 * 첫 번째 검사 결과는 그대로 두므로, 원래 잘 찾던 항목이 사라지지 않는다.
 *
 * @param {Array<{text:string, box:{x0,y0,x1,y1}, sep?:string}>} tokens  sep: 이 조각 뒤에 붙일 구분자(' ', '', '\n')
 * @returns {Array} detect() 결과 + boxes: [{x0,y0,x1,y1}]  (start·end는 검사에 쓴 이어 붙인 글 기준)
 */
function detectInTokens(tokens, options = {}) {
  const first = findInTokens(tokens, options);
  const joined = joinSingleHangul(tokens);
  let kept = first;
  if (joined) {
    kept = [...first];
    for (const f of findInTokens(joined, options)) {
      // 이미 찾은 항목 안에 들어가면 보탤 것이 없다
      if (kept.some((k) => isSubsetOf(f.tokenIds, k.tokenIds))) continue;
      // 같은 종류를 더 넓게 찾았으면 좁은 쪽을 뺀다 (예: "101동 1203호" → 주소 전체)
      kept = kept.filter((k) => !(k.type === f.type && isSubsetOf(k.tokenIds, f.tokenIds)));
      kept.push(f);
    }
    kept.sort((a, b) => a.tokenIds[0] - b.tokenIds[0]);
  }
  return kept.map(({ tokenIds, ...f }, i) => ({ ...f, id: `f${i}` }));
}

/** 한 글자짜리 한글 조각 */
const SINGLE_HANGUL = /^[가-힣]$/;

/**
 * 한 글자짜리 한글 조각을 같은 줄의 이웃(한글·숫자로 끝나거나 시작하는 조각)과 띄어쓰기 없이 붙인다.
 * 예: 서|울|특별시 → "서울특별시", 관|악|로|1 → "관악로1", 101|동 → "101동"
 * @returns {Array|null} sep만 바꾼 새 조각 목록. 바꿀 것이 없으면 null
 */
function joinSingleHangul(tokens) {
  let changed = false;
  const out = tokens.map((t, i) => {
    const next = tokens[i + 1];
    const sep = t.sep === undefined ? ' ' : t.sep;
    if (!next || sep !== ' ') return t; // 줄바꿈('\n')이나 이미 붙은('') 곳은 그대로
    const single = SINGLE_HANGUL.test(t.text) || SINGLE_HANGUL.test(next.text);
    if (single && /[가-힣0-9]$/.test(t.text) && /^[가-힣0-9]/.test(next.text)) {
      changed = true;
      return { ...t, sep: '' };
    }
    return t;
  });
  return changed ? out : null;
}

/** a의 조각 번호가 모두 b 안에 있는지 */
const isSubsetOf = (a, b) => a.every((x) => b.includes(x));

/** 조각들을 이어 붙여 한 번 검사하고, 항목마다 상자와 걸친 조각 번호(tokenIds)를 붙인다 */
function findInTokens(tokens, options) {
  let text = '';
  const spans = [];
  tokens.forEach((t, i) => {
    spans.push({ start: text.length, end: text.length + t.text.length, t, i });
    text += t.text + (t.sep === undefined ? ' ' : t.sep);
  });
  return detect(text, options).map((f) => {
    const parts = [];
    const tokenIds = [];
    for (const sp of spans) {
      const s = Math.max(f.start, sp.start);
      const e = Math.min(f.end, sp.end);
      if (s >= e) continue;
      tokenIds.push(sp.i);
      // 한글은 넓고 영문·숫자는 좁으므로 글자 폭을 어림해 가로 위치를 나눈다
      const str = sp.t.text;
      const measure = sp.t.widthOf || textWidth; // 실제 글꼴로 잴 수 있으면 그 값을 쓴다
      const total = measure(str) || 1;
      const { x0, y0, x1, y1 } = sp.t.box;
      const w = x1 - x0;
      const from = measure(str.slice(0, s - sp.start)) / total;
      const to = measure(str.slice(0, e - sp.start)) / total;
      // 조각의 일부만 가릴 때는 글자 폭이 어림값이라 경계가 어긋날 수 있다 (실제로 ":900101-…"의 '9'가 삐져나옴).
      // 잘린 쪽을 글자 반 칸(높이의 절반)만큼 넉넉하게 덮되, 이 조각 밖으로는 넘어가지 않는다.
      const slack = (y1 - y0) * 0.5;
      const px0 = from > 0 ? Math.max(x0, x0 + w * from - slack) : x0 + w * from;
      const px1 = to < 1 ? Math.min(x1, x0 + w * to + slack) : x0 + w * to;
      parts.push({ x0: px0, x1: px1, y0, y1 });
    }
    // 같은 줄(세로로 겹치는) 조각끼리 하나의 상자로 합친다
    const boxes = [];
    for (const p of parts) {
      const same = boxes.find((b) => p.y0 < b.y1 && b.y0 < p.y1);
      if (same) {
        same.x0 = Math.min(same.x0, p.x0);
        same.x1 = Math.max(same.x1, p.x1);
        same.y0 = Math.min(same.y0, p.y0);
        same.y1 = Math.max(same.y1, p.y1);
      } else boxes.push({ ...p });
    }
    return { ...f, boxes, tokenIds };
  });
}

/** 표의 '이름' 칸 값이 한국 이름처럼 보이는지 (흔한 성씨 + 1~3글자, 합계·비고 같은 말 제외) */
const NOT_NAMES = new Set(['합계', '소계', '총계', '평균', '비고', '없음', '미정', '기타', '담당', '공석', '미상', '본인', '대표', '전체', '이름', '성명']);
function looksLikeKoreanName(str) {
  const t = (str || '').trim();
  return /^[가-힣]{2,4}$/.test(t) && SURNAMES.includes(t[0]) && !NOT_NAMES.has(t);
}

/** 글자 폭 어림값: 한글·한자 1, 영문 대문자·숫자 0.6, 그 밖 0.5, 띄어쓰기 0.3 */
function textWidth(str) {
  let w = 0;
  for (const ch of str) w += /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(ch) ? 1 : /\s/.test(ch) ? 0.3 : /[A-Z0-9@%#&]/.test(ch) ? 0.6 : 0.5;
  return w;
}

/**
 * OCR 결과(줄 → 단어)를 detectInTokens용 조각으로 바꾼다.
 * OCR은 한글을 "판 교 역 로"처럼 글자마다 끊어 읽기도 해서, 단어 사이 실제 간격으로 띄어쓰기를 다시 정한다.
 */
function tokensFromOcrLines(lines) {
  const tokens = [];
  for (const line of lines || []) {
    const ws = line.words;
    ws.forEach((w, i) => {
      let sep = '\n';
      const next = ws[i + 1];
      if (next) {
        const h = Math.max(1, w.bbox.y1 - w.bbox.y0, next.bbox.y1 - next.bbox.y0);
        sep = next.bbox.x0 - w.bbox.x1 < h * 0.28 ? '' : ' ';
      }
      tokens.push({ text: w.text, box: w.bbox, sep });
    });
  }
  return tokens;
}

export { detectInTokens, joinSingleHangul, findInTokens, looksLikeKoreanName, textWidth, tokensFromOcrLines };
