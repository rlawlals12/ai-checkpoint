// 속도 시험 (PR 8) — PPT 16쪽 목표: 글 검사 0.1초 이내
// CI 컴퓨터는 느릴 수 있어서, 1만 자 글 한 번 검사가 100ms 안에 끝나는지만 본다. (자세한 수치는 npm run eval)
import { test } from 'vitest';
import assert from 'node:assert/strict';
import D from '../src/detector.js';
import { generateDataset } from './eval/generate.js';

test('1만 자 글을 0.1초 안에 검사', () => {
  let long = '';
  for (const s of generateDataset({ seed: 1 })) {
    if (long.length > 10000) break;
    long += s.text + '\n';
  }
  D.detect(long); // 처음 한 번은 준비 시간이 섞이므로 버린다
  const t0 = performance.now();
  D.detect(long);
  const ms = performance.now() - t0;
  assert.ok(ms < 100, `${ms.toFixed(1)}ms`);
});

test('평가 데이터는 seed가 같으면 항상 같다 (누가 돌려도 같은 결과)', () => {
  assert.deepEqual(generateDataset({ seed: 3, perType: 5, negatives: 5, mixed: 5 }), generateDataset({ seed: 3, perType: 5, negatives: 5, mixed: 5 }));
});

test('평가 데이터의 정답 위치가 문장과 맞음', () => {
  for (const s of generateDataset({ seed: 5 })) for (const l of s.labels) assert.equal(s.text.slice(l.start, l.end), l.value);
});
