/**
 * 탐지기 단위 시험 (Vitest) — 담당: A (신민혁)
 * 실행: npm test
 * 규칙을 하나 추가할 때마다 "찾아야 하는 것"과 "찾으면 안 되는 것"을 같이 넣는다.
 */
import { describe, it, expect } from 'vitest';
import { detect } from '../src/detector.js';
import { judge } from '../src/policy.js';
import { mask, unmask } from '../src/masker.js';

const types = (t) => detect(t).map((f) => `${f.type}:${f.value}`);

describe('전화번호 (임시 규칙)', () => {
  it('찾는다', () => expect(types('연락처 010-1234-5678')).toEqual(['PHONE:010-1234-5678']));
  it('날짜는 전화번호가 아니다', () => expect(types('2026-12-08 회의')).toEqual([]));
});

describe('자리표시', () => {
  it('[전화1]로 바꾸고 되돌린다', () => {
    const text = '번호 010-1234-5678';
    const f = judge(detect(text));
    const { masked, map } = mask(text, f, f.map((x) => x.id));
    expect(masked).toBe('번호 [전화1]');
    expect(unmask('[전화1]로 연락드릴게요', map)).toBe('010-1234-5678로 연락드릴게요');
  });
});

// TODO(A): 주민등록번호, 카드(Luhn), 계좌(문맥), 이메일, 주소, 비밀키 …
describe.todo('주민등록번호');
describe.todo('카드번호');
