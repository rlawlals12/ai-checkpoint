// 파일 검사 결과 화면을 띄울지 판단 (Vitest) — 실행: npm test
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { AIGateFiles as FILES } from '../src/files.js';

const entry = (extra) => ({ file: { name: 'a.jpg' }, kind: 'image', supported: true, findings: [], notes: [], warnings: [], ...extra });

test('찾은 것도 경고도 없으면 결과 화면 없이 보냄', () => {
  assert.equal(FILES.needsReview([entry()]), false);
});
test('찾은 항목이 없어도 경고(흐린 사진 등)가 있으면 결과 화면을 띄움', () => {
  assert.equal(FILES.needsReview([entry({ warnings: ['사진이 흐리거나 기울어서 글자를 제대로 읽지 못한 부분이 많아요'] })]), true);
  // 문서: 40쪽 초과 · 스캔 페이지 OCR 실패 안내는 warnings로 온다
  assert.equal(FILES.needsReview([entry({ kind: 'pdf', warnings: ['페이지가 많아 앞 40쪽만 검사했어요.'] })]), true);
});
test('안내(notes)만 있으면 결과 화면 없이 보냄', () => {
  assert.equal(FILES.needsReview([entry({ kind: 'pdf', notes: ['가릴 내용이 있는 페이지는 그림으로 다시 만들어요.'] })]), false);
});
test('찾은 항목이 있거나 검사할 수 없는 형식이면 결과 화면을 띄움', () => {
  assert.equal(FILES.needsReview([entry({ findings: [{ id: 'f0' }] })]), true);
  assert.equal(FILES.needsReview([entry({ supported: false })]), true);
});
