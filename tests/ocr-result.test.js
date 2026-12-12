// OCR 결과 정리와 "제대로 읽었는지" 점검 시험 (Vitest) — 실행: npm test
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { toLines, assessOcr } from '../src/ocr-result.js';
import D from '../src/detector.js';

const w = (text, x0, x1, confidence = 90, y0 = 0, y1 = 30) => ({ text, bbox: { x0, y0, x1, y1 }, confidence });
const data = (...lines) => ({ blocks: [{ paragraphs: [{ lines: lines.map((words) => ({ words })) }] }] });
/** 사진 한 장에 하는 일과 같은 순서: 줄 정리 → 탐지 → 점검 */
const run = (d) => {
  const lines = toLines(d);
  const found = D.detectInTokens(D.tokensFromOcrLines(lines));
  return { lines, found, q: assessOcr(lines, found) };
};

// ── 줄 정리
test('toLines: 블록 → 문단 → 줄 → 단어를 펴고 확신도를 남김', () => {
  const lines = toLines(data([w('이름:', 0, 40, 96), w('홍길동', 50, 100, 88)]));
  assert.equal(lines[0].text, '이름: 홍길동');
  assert.equal(lines[0].words[1].confidence, 88);
});
test('toLines: 빈 글자·너비 0·숫자가 아닌 좌표인 단어는 버림', () => {
  const lines = toLines(data([w('  ', 0, 5), w('ok', 0, 5), w('zero', 10, 10), w('nan', NaN, 5), { text: 'nobox' }, null]));
  assert.deepEqual(lines[0].words.map((x) => x.text), ['ok']);
});
test('toLines: 블록이 없으면 data.lines를 읽고, 이상한 입력이면 빈 배열', () => {
  assert.equal(toLines({ lines: [{ words: [w('X', 0, 5)] }] })[0].text, 'X');
  assert.deepEqual(toLines(null), []);
  assert.deepEqual(toLines({ blocks: 'x' }), []);
});

// ── 항목 이름은 읽었는데 값을 못 찾은 줄 (실제 흐린 사진에서 "이름: 홍길동" → "이름: BUS")
test('"이름:" 옆을 잘못 읽어 이름을 못 찾으면 그 자리를 읽기 불확실로 잡음', () => {
  const { found, q } = run(data([w('임차인', 0, 90, 39), w('이름:', 100, 170, 48), w('BUS', 180, 290, 78), w(':', 300, 310, 69)]));
  assert.equal(found.length, 0); // 탐지기는 아무것도 못 찾음
  assert.equal(q.unsure.length, 1);
  assert.equal(q.unsure[0].label, '이름'); // '임차인' 바로 뒤에 '이름:'이 와서, 값은 가까운 '이름'의 것으로 본다
  assert.deepEqual(q.unsure[0].boxes, [{ x0: 180, y0: 0, x1: 290, y1: 30 }]); // "BUS" 자리만 덮음 (기호 ':'는 제외)
});
test('항목 이름이 한 글자씩 떼어 읽혀도 알아봄 ("이 름 :")', () => {
  const { q } = run(data([w('이', 0, 30), w('름', 35, 65), w(':', 70, 80), w('?!', 90, 120), w('Xq', 130, 200)]));
  assert.equal(q.unsure.length, 1);
  assert.equal(q.unsure[0].value, 'Xq');
});
test('제대로 읽어서 찾은 줄은 읽기 불확실로 잡지 않음', () => {
  const { found, q } = run(data(
    [w('이름:', 0, 70), w('홍길동', 80, 170)],
    [w('연락처:', 0, 90, 90, 40, 70), w('010-1234-5678', 100, 330, 90, 40, 70)],
    [w('보증금', 0, 90, 90, 80, 110), w('계좌:', 100, 170, 90, 80, 110), w('국', 180, 210, 90, 80, 110), w('민', 215, 245, 90, 80, 110), w('은행', 250, 310, 90, 80, 110), w('123456-01-123456', 320, 600, 90, 80, 110)]
  ));
  assert.deepEqual(found.map((f) => f.type), ['NAME', 'PHONE', 'ACCOUNT']);
  assert.deepEqual(q.unsure, []);
});
test('값이 빈 양식 칸("이름:"만 있음)과 개인정보 항목이 아닌 줄은 건너뜀', () => {
  const { q } = run(data([w('이름:', 0, 70)], [w('계약', 0, 60, 90, 40, 70), w('기간:', 70, 140, 90, 40, 70), w('2년', 150, 200, 90, 40, 70)]));
  assert.deepEqual(q.unsure, []);
});
test('한 줄에 항목이 둘이면 각자 다음 항목 이름 전까지만 값으로 봄', () => {
  const { q } = run(data([w('이름:', 0, 70), w('BUS', 80, 150), w('연락처:', 160, 250), w('010-1234-5678', 260, 480)]));
  assert.equal(q.unsure.length, 1);
  assert.equal(q.unsure[0].value, 'BUS'); // 전화번호는 찾았으니 '연락처'는 괜찮음
});

// ── 사진 전체 품질 (실측: 깨끗한 사진 평균 88, 약간 흐림 82, 많이 흐림 52)
const many = (conf) => Array.from({ length: 10 }, (_, i) => w(`글자${i}`, i * 60, i * 60 + 50, conf));
test('평균 확신도가 낮으면(흐린 사진) 경고', () => {
  assert.equal(assessOcr(toLines(data(many(52)))).lowQuality, true);
  assert.equal(assessOcr(toLines(data(many(88)))).lowQuality, false);
  assert.equal(assessOcr(toLines(data(many(82)))).lowQuality, false);
});
test('확신도 낮은 단어가 많으면(25% 초과) 평균이 괜찮아도 경고', () => {
  const words = [...many(95).slice(0, 7), ...many(20).slice(7)].map((x, i) => ({ ...x, bbox: { ...x.bbox, x0: i * 60, x1: i * 60 + 50 } }));
  const q = assessOcr(toLines(data(words)));
  assert.ok(q.avgConfidence > 70 && q.lowRatio > 0.25 && q.lowQuality);
});
test('글자가 거의 없는 사진(풍경 등)은 판단하지 않음', () => {
  assert.equal(assessOcr(toLines(data([w('a', 0, 5, 10), w('b', 10, 15, 10)]))).lowQuality, false);
  assert.equal(assessOcr([]).lowQuality, false);
});
