/**
 * 탐지기 단위 시험 — 담당: A (신민혁)
 * 실행: node tests/detector.test.js
 * 규칙을 하나 추가할 때마다 "찾아야 하는 것"과 "찾으면 안 되는 것"을 같이 넣는다.
 */
globalThis.AIGate = {};
require('../src/types.js');
const D = require('../src/detector.js');
const assert = require('assert');

let pass = 0;
let fail = 0;
function test(name, fn) {
  try {
    fn();
    pass++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    fail++;
    console.log(`  ✗ ${name}\n    ${e.message}`);
  }
}
const types = (t) => D.detect(t).map((f) => `${f.type}:${f.value}`);

test('전화번호 찾기 (임시 규칙)', () => assert.deepEqual(types('연락처 010-1234-5678'), ['PHONE:010-1234-5678']));
test('날짜는 전화번호가 아님', () => assert.deepEqual(types('2026-12-08 회의'), []));

// TODO(A): 주민등록번호
// test('주민번호 찾기', () => assert.deepEqual(types('900101-1234567'), ['RRN:900101-1234567']));
// TODO(A): 카드번호 (Luhn), 계좌(문맥), 이메일, 주소, 비밀키 …

console.log(`\n${pass}개 통과${fail ? `, ${fail}개 실패` : ''}`);
process.exitCode = fail ? 1 : 0;
