/**
 * 되돌리기: AI 답변 속 자리표시 → 내 화면에서만 원래 값
 * AI가 자리표시를 조금 바꿔 써도(\[전화1\], ［전화1］, [전화 1]) 알아보고,
 * 화면 글자 조각이 나뉘어 있어도(스트리밍) 복원 계획을 세운다(planRestore).
 * 다른 파일을 부르지 않는다.
 */

// ---------------------------------------------------------------------------
// 되돌리기 (AI 답변 속 자리표시 → 내 화면에서만 원래 값)
// ---------------------------------------------------------------------------

/**
 * AI가 자리표시를 조금 바꿔 써도 알아보는 정규식.
 * - 마크다운 이스케이프: \[전화1\]   (AI가 대괄호 앞에 역슬래시를 붙이는 경우)
 * - 전각 대괄호:        ［전화1］
 * - 안쪽 띄어쓰기:      [전화 1], [ 전화1 ]
 * 태그(1)와 번호(2)를 나눠 읽어 [태그번호] 모양으로 맞춘 뒤 map에서 찾는다.
 */
const LOOSE_PLACEHOLDER = /\\?[\[［][ \t]*([^\[\]［］\s\d\\]{1,10}?)[ \t]*(\d+)[ \t]*\\?[\]］]/g;

/**
 * 글 속에서 map에 있는 자리표시를 모두 찾는다. map에 없는 것(사용자가 직접 쓴 [전화1] 등)은 건너뛴다.
 * @returns {Array<{start:number, end:number, placeholder:string, value:string}>}  start·end는 글에서 실제로 차지한 범위 (역슬래시·띄어쓰기 포함)
 */
function findPlaceholders(text, map) {
  const out = [];
  if (!text || !map) return out;
  for (const m of String(text).matchAll(LOOSE_PLACEHOLDER)) {
    const placeholder = `[${m[1]}${m[2]}]`;
    if (!(placeholder in map)) continue;
    out.push({ start: m.index, end: m.index + m[0].length, placeholder, value: map[placeholder] });
  }
  return out;
}

/** 자리표시를 원래 값으로 되돌린다 (내 화면 표시용) */
function restore(text, map) {
  if (!text || !map) return text;
  let out = '';
  let last = 0;
  for (const p of findPlaceholders(text, map)) {
    out += text.slice(last, p.start) + p.value;
    last = p.end;
  }
  return out + text.slice(last);
}

/**
 * 화면의 글자 조각 여러 개(이웃한 글자 노드들)에 걸친 자리표시까지 되돌리는 계획을 세운다.
 * 스트리밍 답변이나 서식 때문에 "[전" + "화1]"처럼 노드가 나뉘어도 복원할 수 있게 하려는 것이다.
 * 화면(DOM)은 건드리지 않고 "각 조각을 무엇으로 바꿀지"만 계산한다 → Node 시험에서도 확인할 수 있다.
 *
 * 규칙: 자리표시가 시작한 조각에 원래 값 전체를 넣고, 뒤 조각에 걸쳐 있던 부분은 지운다.
 *
 * @param {string[]} segments  이웃한 글자 노드들의 글 (순서대로)
 * @param {Object} map  {자리표시: 원래값}
 * @returns {null | Array<{masked:string, restored:string, maskedSpans:number[][], restoredSpans:number[][]}>}
 *          바꿀 것이 없으면 null. 있으면 조각마다 [원래 글, 바꾼 글, 각 글에서 밑줄 칠 범위]
 */
function planRestore(segments, map) {
  const joined = segments.join('');
  const found = findPlaceholders(joined, map);
  if (!found.length) return null;

  const plan = [];
  let offset = 0; // 이 조각이 joined에서 시작하는 위치
  for (const seg of segments) {
    const segStart = offset;
    const segEnd = offset + seg.length;
    let restored = '';
    let cursor = segStart; // joined 기준, 아직 옮겨 적지 않은 첫 글자
    const maskedSpans = [];
    const restoredSpans = [];
    for (const p of found) {
      if (p.end <= segStart || p.start >= segEnd) continue; // 이 조각과 겹치지 않음
      // 가림 보기일 때 밑줄 칠 범위: 이 조각 안에 들어온 자리표시 부분
      maskedSpans.push([Math.max(p.start, segStart) - segStart, Math.min(p.end, segEnd) - segStart]);
      if (p.start >= segStart) {
        // 자리표시가 이 조각에서 시작 → 앞 글을 옮기고 원래 값 전체를 넣는다
        restored += joined.slice(cursor, p.start);
        restoredSpans.push([restored.length, restored.length + p.value.length]);
        restored += p.value;
      }
      // 이 조각 안에 있던 자리표시 부분은 건너뛴다 (앞 조각에서 이미 원래 값을 넣었음)
      cursor = Math.min(p.end, segEnd);
    }
    restored += joined.slice(cursor, segEnd);
    plan.push({ masked: seg, restored, maskedSpans, restoredSpans });
    offset = segEnd;
  }
  return plan;
}

export { LOOSE_PLACEHOLDER, findPlaceholders, restore, planRestore };
