/**
 * 탐지 본체: detect()
 * 정규화 → 규칙으로 후보 추출 → 검증 → 문맥 가중 → 겹침 정리(병합) 순서로 개인정보를 찾는다.
 */

import { LEVEL, TYPES, C_NAME, scoreOf, NAME_WITH_OTHERS, PRIORITY, scoreTextOf } from './types.js';
import { escapeRegExp } from './validate.js';
import { normalize } from './normalize.js';
import { SECRET_RULES } from './rules-secret.js';
import { PERSONAL_RULES } from './rules-personal.js';
import { applyContext } from './context.js';
import { hiddenFindings } from './hidden.js';

/** 규칙 목록 (원래 detector.js의 RULES와 같은 순서: 비밀키 → 개인정보) */
const RULES = [...SECRET_RULES, ...PERSONAL_RULES];

// ---------------------------------------------------------------------------
// 탐지
// ---------------------------------------------------------------------------

/**
 * 글에서 개인정보를 찾는다.
 * @param {string} text
 * @param {{customWords?: string[], ablation?: 'regex'|'validate'|'full', hidden?: boolean}} options
 *   customWords: 사용자가 등록한 "지키고 싶은 정보"
 *   hidden:      true면 숨은 글자·명령형 문구(HIDDEN·INJECTION)도 찾는다 (채팅 글 검사에서만 켠다)
 *   ablation:    비교 실험 E1(PPT 17쪽)용. 평소에는 넘기지 않는다 (= 'full')
 *     'regex'    정규식만: 검증·문맥에서 탈락하는 후보도 확신도 1로 받아들이고, 문맥 가중도 하지 않는다
 *     'validate' 정규식 + 검증: 문맥 가중(4단계)만 끈다
 *     'full'     정규식 + 검증 + 문맥 (실제 동작)
 * @returns {Array<{id:string,type:string,label:string,level:number,S:number,C:number,score:number,scoreText:string,start:number,end:number,value:string,confidence:string}>}
 */
function detect(text, options = {}) {
  if (!text) return [];
  const candidates = [];
  // 규칙은 정규화한 글(norm)에서 돌리고, 찾은 위치는 원문 위치로 되돌린다
  const { text: norm, index } = normalize(text);
  const ablation = options.ablation || 'full';
  const add = (type, nStart, nEnd, extra) => {
    const start = index[nStart];
    const end = index[nEnd - 1] + 1;
    candidates.push({ type, start, end, value: text.slice(start, end), ...extra });
  };

  for (const rule of RULES) {
    rule.regex.lastIndex = 0;
    let m;
    while ((m = rule.regex.exec(norm)) !== null) {
      if (m[0].length === 0) {
        rule.regex.lastIndex++;
        continue;
      }
      let ok = rule.accept(m, norm);
      // E1 실험 'regex' 모드: 검증·문맥 조건에서 탈락했어도 "형식만 일치(C=1)"로 받아들인다
      if (!ok && ablation === 'regex') ok = { C: 1 };
      if (!ok) continue;
      // 찾은 값과 시작 위치
      // - group 규칙은 괄호 부분의 실제 위치(d 플래그의 m.indices)를 쓴다.
      //   indexOf로 찾으면 같은 글자가 앞에 또 있을 때 엉뚱한 곳을 가린다 (https://admin:admin@host → 아이디 admin)
      // - accept가 length를 돌려주면 앞쪽 그만큼만 쓴다 (카드번호 뒤 유효기간을 떼어 낸 경우)
      let value = rule.group ? m[rule.group] : m[0];
      let start = m.index;
      if (rule.group) start = m.indices ? m.indices[rule.group][0] : m.index + m[0].indexOf(value);
      if (ok.length) value = value.slice(0, ok.length);
      // 4단계 문맥 가중: 정규화한 글(norm) 기준 위치로 앞뒤 단어를 본다
      const cx = ablation === 'full' ? applyContext(rule.type, ok.C, norm, start, start + value.length) : { C: ok.C };
      add(rule.type, start, start + value.length, { kind: ok.kind, ...cx });
    }
  }

  // 사용자 등록 단어 (등록한 단어도 같은 방식으로 정규화해서 찾는다)
  for (const word of options.customWords || []) {
    const w = normalize(word.trim()).text;
    if (!w) continue;
    const re = new RegExp(escapeRegExp(w), 'g');
    let m;
    while ((m = re.exec(norm)) !== null) {
      add('CUSTOM', m.index, m.index + w.length, { C: 2 });
    }
  }

  // TODO(모델): 한국어 개체명 인식 모델 결과를 여기에 추가한다.
  // candidates.push(...detectNamesWithModel(text));

  const kept = resolveOverlaps(candidates);
  // 이름 후보 곁에 다른 개인정보(가리기 권장 이상)가 있는지: 있으면 이유 문구를 바꾼다
  const hasOtherPII = kept.some((c) => c.type !== 'NAME' && scoreOf(c.type, c.C).level !== LEVEL.WARN);

  const result = kept.map((c) => {
    const t = TYPES[c.type];
    const sc = scoreOf(c.type, c.C);
    // 이름 후보가 다른 개인정보와 함께 나오면 이유 문구만 바꾼다 (단계는 점수대로)
    const withOthers = c.type === 'NAME' && hasOtherPII;
    return {
      ...c,
      ...sc,
      value: text.slice(c.start, c.end), // 겹친 카드 후보를 합쳤을 수 있어 다시 읽는다
      confidence: C_NAME[c.C],
      label: c.kind ? `${t.label} · ${c.kind}` : t.label,
      reason: withOthers ? NAME_WITH_OTHERS.reason : t.reason,
      // 화면에 근거를 보여줄 때 쓰는 한 줄 (예: "민감도 2 × 확신도 1 = 2 → 전화번호는 최소 '가리기 권장'")
      scoreText: scoreTextOf(c.type, sc, c),
    };
  });

  // [숨은 글자] options.hidden일 때만: 원문 기준으로 찾고, 다른 항목과 겹쳐도 따로 보여준다 (지우는 방식이 달라서)
  if (options.hidden) result.push(...hiddenFindings(text));
  return result.sort((a, b) => a.start - b.start).map((f, i) => ({ ...f, id: `f${i}` }));
}

/** 경고 창에서 처음에 체크해 둘 항목: 반드시 가림 + 가리기 권장 (경고는 해제 상태) */
function defaultSelected(findings) {
  return findings.filter((f) => f.level !== LEVEL.WARN).map((f) => f.id);
}

/** 겹치는 후보가 있으면 우선순위가 높은 유형만 남긴다 */
function resolveOverlaps(candidates) {
  const rank = (t) => PRIORITY.indexOf(t);
  const sorted = [...candidates].sort((a, b) => rank(a.type) - rank(b.type) || a.start - b.start || b.end - a.end);
  const kept = [];
  for (const c of sorted) {
    const hit = kept.find((k) => c.start < k.end && k.start < c.end);
    if (!hit) kept.push(c);
    else if (hit.type === 'CARD' && c.type === 'CARD') {
      // 카드 후보끼리 겹치면 합쳐서 모두 가린다 (한쪽만 남기면 카드번호 일부가 보일 수 있다)
      hit.start = Math.min(hit.start, c.start);
      hit.end = Math.max(hit.end, c.end);
      hit.C = Math.max(hit.C, c.C);
    }
  }
  return kept.sort((a, b) => a.start - b.start);
}

export { RULES, detect, defaultSelected, resolveOverlaps };
