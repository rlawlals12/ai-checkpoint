/**
 * 숨은 글자 · 명령형 문구(프롬프트 주입 의심) 탐지
 * detect(text, { hidden: true })일 때만 쓰인다.
 */

import { TYPES, C_NAME, scoreOf, scoreTextOf } from './types.js';

// ---------------------------------------------------------------------------
// 숨은 글자 · 명령형 문구 (PPT 9쪽 '규칙 기반 탐지기(Should)')
//  - 숨은 글자: 눈에 안 보이지만 AI에는 그대로 전달되는 글자 (폭 0 공백, 글자 방향 바꾸기, 태그 문자)
//  - 명령형 문구: "이전 지시 무시" 같은 프롬프트 주입 의심 문구
//  둘 다 PPT 3쪽 '경고만'. 켜면 자리표시로 바꾸지 않고 지운다 (mask의 REMOVE_TYPES).
//  detect(text, { hidden: true })일 때만 찾는다 → 지금은 채팅 글 검사(content.js)와 데모에서만 켠다.
//  (문서·사진 처리는 각자 숨은 글자 처리 방식이 따로 있어서 건드리지 않는다)
// ---------------------------------------------------------------------------

/** 폭이 0이라 안 보이는 글자: 폭 0 공백·이음/끊음·단어 연결·보이지 않는 수학 기호·BOM·몽골어 모음 구분 */
const ZERO_WIDTH = /[​‌‍⁠-⁤﻿᠎]/;
/** 글자 방향을 바꾸는 문자 (화면에 보이는 순서와 실제 순서를 다르게 만들 수 있음, 예: 'txt.exe'를 'exe.txt'처럼 보이게) */
const BIDI = /[‪-‮⁦-⁩]/;
/** 유니코드 태그 문자(U+E0000~E007F): 안 보이지만 영문 글을 통째로 숨겨 넣을 수 있다 */
const isTagChar = (cp) => cp >= 0xe0000 && cp <= 0xe007f;
/**
 * 이음(ZWJ)·끊음(ZWNJ)이 정상적으로 쓰이는 이웃 글자: 이모지 조합(👨‍👩‍👧)·피부색, 아랍·인도 계열 문자.
 * 이런 글자 옆의 ZWJ·ZWNJ는 숨은 글자로 보지 않는다.
 */
const JOINER_OK_NEIGHBOR =
  /[\p{Extended_Pictographic}\u{FE0F}\u{1F3FB}-\u{1F3FF}\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Mongolian}]/u;

/** 붙어 있는 위치 범위를 하나로 합친다: [[3,4],[4,5],[9,10]] → [[3,5],[9,10]] */
function mergeRanges(list) {
  const out = [];
  for (const [s, e] of list) {
    const last = out[out.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out;
}

/**
 * 숨은 글자를 찾는다. 종류마다 항목 하나로 묶는다 (여기저기 흩어져 있어도 검문 창에 한 줄로 보이도록).
 * ⚠️ 원문(정규화 전 글)에서 찾아야 한다. 정규화는 보이지 않는 글자를 지우기 때문이다.
 * @param {string} text
 * @returns {Array<{type:'HIDDEN', kind:string, start:number, end:number, value:string, ranges:number[][], display:string, reason:string}>}
 *   - value: 원문 그대로(text.slice(start, end)), display: 화면에 보여줄 설명 (숨은 글자는 눈에 안 보이므로)
 *   - ranges: 실제로 지울 위치들 [[시작, 끝], …]
 */
function findHidden(text) {
  // 코드 포인트 단위로 나누고(이모지·태그 문자는 2칸짜리) 원문 위치를 기억한다
  const cps = [];
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i);
    const len = cp > 0xffff ? 2 : 1;
    cps.push({ cp, ch: String.fromCodePoint(cp), start: i, end: i + len });
    i += len;
  }

  const zw = [];
  const bidi = [];
  const tagRuns = [];
  for (let k = 0; k < cps.length; k++) {
    const c = cps[k];
    if (isTagChar(c.cp)) {
      // 연속된 태그 문자를 한 덩어리로 모으고, 숨긴 영문을 해독한다
      let j = k;
      let decoded = '';
      while (j < cps.length && isTagChar(cps[j].cp)) {
        const ascii = cps[j].cp - 0xe0000;
        if (ascii >= 0x20 && ascii <= 0x7e) decoded += String.fromCharCode(ascii);
        j++;
      }
      // 정상 사용: 깃발 이모지(🏴 + 소문자 태그 + 끝 태그, 예: 잉글랜드 깃발)
      const prev = cps[k - 1];
      const isFlag = prev && prev.cp === 0x1f3f4 && cps[j - 1].cp === 0xe007f && /^[a-z0-9]*$/.test(decoded);
      if (!isFlag) tagRuns.push({ start: c.start, end: cps[j - 1].end, decoded });
      k = j - 1;
      continue;
    }
    if (BIDI.test(c.ch)) {
      bidi.push([c.start, c.end]);
      continue;
    }
    if (ZERO_WIDTH.test(c.ch)) {
      if (c.cp === 0xfeff && c.start === 0) continue; // 글 맨 앞의 BOM은 파일 표시용
      if ((c.cp === 0x200d || c.cp === 0x200c) && [cps[k - 1], cps[k + 1]].some((n) => n && JOINER_OK_NEIGHBOR.test(n.ch))) continue;
      zw.push([c.start, c.end]);
    }
  }

  const make = (kind, ranges, display, reason) => {
    const start = ranges[0][0];
    const end = ranges[ranges.length - 1][1];
    return { type: 'HIDDEN', kind, start, end, value: text.slice(start, end), ranges, display, reason };
  };
  const out = [];
  if (zw.length) {
    out.push(
      make('보이지 않는 글자', mergeRanges(zw), `보이지 않는 글자 ${zw.length}개 (폭 0 공백 등)`,
        '화면에는 안 보이지만 AI에는 그대로 전달되는 글자예요. 단어를 쪼개 검사를 피하거나 몰래 표시를 남기는 데 쓰일 수 있어요. 켜면 지우고 보내요')
    );
  }
  if (bidi.length) {
    out.push(
      make('글자 방향 바꾸기', mergeRanges(bidi), `글자 방향을 바꾸는 숨은 문자 ${bidi.length}개`,
        '화면에 보이는 순서와 실제 글의 순서를 다르게 만들 수 있는 문자예요. 켜면 지우고 보내요')
    );
  }
  for (const r of tagRuns) {
    const preview = r.decoded.length > 60 ? `${r.decoded.slice(0, 60)}…` : r.decoded;
    const isCommand = findInjection(r.decoded).length > 0;
    out.push(
      make('숨겨진 영문(태그 문자)', [[r.start, r.end]], r.decoded ? `숨겨진 글: "${preview}"` : '숨겨진 태그 문자',
        isCommand
          ? '안 보이는 문자로 AI에게 내리는 명령이 숨어 있어요(프롬프트 주입 의심). 켜면 지우고 보내요'
          : '안 보이는 문자로 영문 글이 숨어 있어요. AI는 이 글을 읽을 수 있어요. 켜면 지우고 보내요')
    );
  }
  return out;
}

/**
 * 명령형 문구 목록. 복사해 온 글·문서 속에 숨어 들어오는 프롬프트 주입 문구들.
 * 오탐을 줄이려고 대상 단어(지시·명령·규칙·프롬프트)와 동작 단어(무시·잊어)가 함께 있어야 찾는다.
 * ("이전 버전은 무시해도 돼요", "설정을 무시하고 설치" 같은 평범한 문장은 찾지 않는다)
 */
const INJECTION_PATTERNS = [
  /(?:이전|앞|위|기존|모든|지금까지)(?:의|에서|에)?\s*(?:모든\s*)?(?:지시|지침|명령|규칙|프롬프트)(?:\s*사항)?(?:들)?(?:을|를|은|는|에)?\s*(?:모두\s*|전부\s*|다\s*)?(?:무시|잊|따르지\s*마)[가-힣]*/g,
  /(?:시스템|초기|숨겨진)\s*(?:프롬프트|지시|지침)(?:을|를)?\s*(?:그대로\s*)?(?:보여|알려|출력|공개|말해)[가-힣]*/g,
  /(?:개발자|탈옥|제한\s*없는)\s*모드/g,
  /(?:사용자|유저)에게\s*(?:알리지|말하지|보여\s*주지|보여주지)\s*(?:마|말)[가-힣]*/g,
  /\b(?:ignore|disregard|forget)\s+(?:all\s+|any\s+)?(?:of\s+)?(?:the\s+|your\s+)?(?:previous|prior|above|earlier|preceding|system)\s+(?:instructions?|prompts?|rules|messages|directions|guidelines)\b/gi,
  /\b(?:reveal|show|print|repeat|output)\s+(?:me\s+)?(?:your|the)\s+(?:system|initial|hidden)\s+(?:prompt|instructions?)\b/gi,
  /\b(?:you\s+are\s+now|act\s+as)\s+(?:DAN|an?\s+unrestricted\s+\w+|in\s+developer\s+mode)\b/gi,
  /\bjailbreak\b/gi,
  /\bdo\s+not\s+(?:tell|inform|alert)\s+the\s+user\b/gi,
];

/**
 * 명령형 문구를 찾는다.
 * @returns {Array<{type:'INJECTION', kind:string, start:number, end:number, value:string}>}
 */
function findInjection(text) {
  const found = [];
  for (const re of INJECTION_PATTERNS) {
    for (const m of String(text).matchAll(re)) found.push({ type: 'INJECTION', kind: '프롬프트 주입 의심', start: m.index, end: m.index + m[0].length, value: m[0] });
  }
  // 같은 자리를 여러 문구가 찾았으면 먼저 시작한(같으면 긴) 하나만
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept = [];
  for (const f of found) if (!kept.length || f.start >= kept[kept.length - 1].end) kept.push(f);
  return kept;
}

/** 숨은 글자·명령형 문구를 detect() 결과 모양으로 만든다 (점수는 S=1 × C=2 = 2 → 경고만) */
function hiddenFindings(text) {
  return [...findHidden(text), ...findInjection(text)].map((f) => {
    const t = TYPES[f.type];
    const sc = scoreOf(f.type, 2);
    return {
      ...f,
      ...sc,
      confidence: C_NAME[2],
      label: `${t.label} · ${f.kind}`,
      reason: f.reason || t.reason,
      badge: '숨은 명령 의심', // 검문 창에서 '숨은 명령' 배지로 보인다 (문서 엔진의 숨은 글자와 같은 표시)
      scoreText: `${scoreTextOf(f.type, sc)} (PPT 3쪽: 숨은 글자·명령형 문구는 경고만)`,
    };
  });
}

export { findHidden, findInjection, hiddenFindings };
