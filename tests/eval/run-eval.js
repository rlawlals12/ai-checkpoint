/**
 * 탐지기 평가 — H2(한국형 개인정보 탐지) · 속도 목표 · E1(규칙 단계별 기여) (PPT 16~17쪽)
 *
 * 실행:  npm run eval                      → 화면에 결과 표
 *        npm run eval -- --out docs/eval-result.md   → 결과를 마크다운 파일로도 저장
 *        npm run eval -- --seed 7 --save tests/eval/dataset.jsonl   → 다른 seed로, 데이터도 저장
 *
 * 채점 기준
 *  - 정답(label)과 탐지 결과가 같은 유형이고 위치가 겹치면 맞힘(TP)
 *  - 정답과 짝이 없는 탐지 = 잘못 찾음(FP), 탐지와 짝이 없는 정답 = 놓침(FN)
 *  - 정밀도 P = TP / (TP + FP), 재현율 R = TP / (TP + FN)
 *  - "정형" = 이름(추정)·건강 정보를 뺀 유형 (H2 목표 R ≥ 98%, P ≥ 95%의 대상)
 *
 * ⚠️ 합성 데이터는 규칙을 아는 사람이 만든 문장이라 실제보다 점수가 높게 나오기 쉽다.
 *    결과 보고서에는 이 한계를 함께 적는다 (PPT 17쪽 "목표 미달도 숨기지 않음").
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { performance } from 'node:perf_hooks';
import D from '../../src/detector.js';
import { generateDataset } from './generate.js';

// ---------------------------------------------------------------------------
// 명령줄 옵션
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const SEED = Number(opt('seed', 20261211));
const OUT = opt('out', null);
const SAVE = opt('save', null);

const TARGET = { recall: 0.98, precision: 0.95, textMs: 100 }; // PPT 16쪽 목표
const NOT_STRUCTURED = new Set(['NAME', 'HEALTH']); // '정형' 합계에서 빼는 유형

// ---------------------------------------------------------------------------
// 채점
// ---------------------------------------------------------------------------

/** 한 문장 채점: 같은 유형 + 위치가 겹치면 짝을 짓는다 (한 정답에는 탐지 하나만) */
function scoreSentence(labels, found, tally) {
  const used = new Set();
  for (const l of labels) {
    const t = (tally[l.type] ||= { tp: 0, fp: 0, fn: 0 });
    const hit = found.findIndex((f, i) => !used.has(i) && f.type === l.type && f.start < l.end && l.start < f.end);
    if (hit >= 0) {
      used.add(hit);
      t.tp++;
    } else t.fn++;
  }
  found.forEach((f, i) => {
    if (used.has(i)) return;
    (tally[f.type] ||= { tp: 0, fp: 0, fn: 0 }).fp++;
  });
}

const ratio = (a, b) => (b === 0 ? null : a / b);
const pct = (x) => (x === null ? '-' : `${(x * 100).toFixed(1)}%`);

/** 유형별 집계에 정밀도·재현율을 붙이고, 전체·정형 합계를 더한다 */
function summarize(tally) {
  const rows = Object.entries(tally)
    .map(([type, t]) => ({ type, ...t, precision: ratio(t.tp, t.tp + t.fp), recall: ratio(t.tp, t.tp + t.fn) }))
    .sort((a, b) => a.type.localeCompare(b.type));
  const sum = (filter) => {
    const s = { tp: 0, fp: 0, fn: 0 };
    for (const r of rows.filter(filter)) for (const k of ['tp', 'fp', 'fn']) s[k] += r[k];
    return { ...s, precision: ratio(s.tp, s.tp + s.fp), recall: ratio(s.tp, s.tp + s.fn) };
  };
  return { rows, all: sum(() => true), structured: sum((r) => !NOT_STRUCTURED.has(r.type)) };
}

/** 데이터 전체를 한 모드로 돌린다 (E1 비교에도 같은 함수를 쓴다) */
function evaluate(dataset, ablation) {
  const tally = {};
  const misses = []; // 오류 분석용: 놓친 것·잘못 찾은 것 예시
  for (const s of dataset) {
    const found = D.detect(s.text, { ablation });
    scoreSentence(s.labels, found, tally);
    if (ablation === 'full') {
      for (const l of s.labels) if (!found.some((f) => f.type === l.type && f.start < l.end && l.start < f.end)) misses.push({ kind: '놓침', type: l.type, text: s.text });
      for (const f of found) if (!s.labels.some((l) => f.type === l.type && f.start < l.end && l.start < f.end)) misses.push({ kind: '잘못 찾음', type: f.type, text: s.text, value: f.value });
    }
  }
  return { ...summarize(tally), misses };
}

// ---------------------------------------------------------------------------
// 속도
// ---------------------------------------------------------------------------

/** 문장 하나씩 검사 시간을 재서 중앙값·p95를 낸다. 긴 글(약 1만 자) 한 번 검사 시간도 잰다 */
function measureSpeed(dataset) {
  for (const s of dataset.slice(0, 50)) D.detect(s.text); // 처음 몇 번은 느리므로(JIT) 버린다
  const times = dataset.map((s) => {
    const t0 = performance.now();
    D.detect(s.text);
    return performance.now() - t0;
  });
  times.sort((a, b) => a - b);
  const q = (p) => times[Math.min(times.length - 1, Math.floor(times.length * p))];
  let long = '';
  for (const s of dataset) {
    if (long.length > 10000) break;
    long += s.text + '\n';
  }
  const longRuns = Array.from({ length: 10 }, () => {
    const t0 = performance.now();
    D.detect(long);
    return performance.now() - t0;
  }).sort((a, b) => a - b);
  return { p50: q(0.5), p95: q(0.95), max: times[times.length - 1], longChars: long.length, longP95: longRuns[Math.floor(longRuns.length * 0.95)] };
}

// ---------------------------------------------------------------------------
// 보고서
// ---------------------------------------------------------------------------
const dataset = generateDataset({ seed: SEED });
if (SAVE) {
  mkdirSync(dirname(SAVE), { recursive: true });
  writeFileSync(SAVE, dataset.map((s) => JSON.stringify(s)).join('\n') + '\n');
}

const full = evaluate(dataset, 'full');
const modes = { regex: evaluate(dataset, 'regex'), validate: evaluate(dataset, 'validate'), full };
const speed = measureSpeed(dataset);
const groups = dataset.reduce((m, s) => ((m[s.group] = (m[s.group] || 0) + 1), m), {});
const ok = (x, target) => (x !== null && x >= target ? '✅' : '❌');

const lines = [];
const w = (s = '') => lines.push(s);
w('# 탐지기 평가 결과');
w();
w(`- 날짜: ${new Date().toISOString().slice(0, 10)} · seed ${SEED} · 문장 ${dataset.length}개 (${Object.entries(groups).map(([k, v]) => `${k} ${v}`).join(', ')})`);
w(`- 정답 개수: ${dataset.reduce((n, s) => n + s.labels.length, 0)}개 · 모두 합성(가짜) 데이터`);
w(`- 실행 환경: Node ${process.version}`);
w();
w('## H2 · 한국형 개인정보 탐지 (목표: 정형 R ≥ 98%, P ≥ 95%)');
w();
w('| 구분 | 맞힘 | 잘못 찾음 | 놓침 | 정밀도 P | 재현율 R |');
w('| --- | ---: | ---: | ---: | ---: | ---: |');
for (const r of full.rows) w(`| ${D.TYPES[r.type]?.label || r.type} | ${r.tp} | ${r.fp} | ${r.fn} | ${pct(r.precision)} | ${pct(r.recall)} |`);
w(`| **정형 합계** | ${full.structured.tp} | ${full.structured.fp} | ${full.structured.fn} | **${pct(full.structured.precision)}** ${ok(full.structured.precision, TARGET.precision)} | **${pct(full.structured.recall)}** ${ok(full.structured.recall, TARGET.recall)} |`);
w(`| 전체 합계 | ${full.all.tp} | ${full.all.fp} | ${full.all.fn} | ${pct(full.all.precision)} | ${pct(full.all.recall)} |`);
w();
w('## 속도 (목표: 글 검사 0.1초 이내, p95)');
w();
w(`- 문장 하나: 중앙값 ${speed.p50.toFixed(3)}ms · p95 ${speed.p95.toFixed(3)}ms · 최대 ${speed.max.toFixed(3)}ms`);
w(`- 긴 글 ${speed.longChars.toLocaleString()}자 한 번: p95 ${speed.longP95.toFixed(1)}ms ${speed.longP95 <= TARGET.textMs ? '✅' : '❌'}`);
w();
w('## E1 · 규칙 단계별 기여 (정형 합계)');
w();
w('| 방식 | 정밀도 P | 재현율 R |');
w('| --- | ---: | ---: |');
const MODE_NAME = { regex: '정규식만', validate: '+ 검증 (체크섬·Luhn·날짜·필수 단어)', full: '+ 문맥 가중 (실제 동작)' };
for (const [k, m] of Object.entries(modes)) w(`| ${MODE_NAME[k]} | ${pct(m.structured.precision)} | ${pct(m.structured.recall)} |`);
w();
w('> 문맥 가중은 확신도(단계)만 바꾸고 찾기·놓치기에는 영향이 없어서, 위 표에서 "+ 검증"과 "+ 문맥"의 P·R은 같게 나오는 것이 정상이다.');
w('> 문맥의 효과는 단계 분포(항상 가림/권장/경고)로 본다 → 아래 표.');
w();
w('## 단계 분포 (실제 동작)');
w();
const dist = {};
for (const s of dataset) for (const f of D.detect(s.text)) ((dist[f.type] ||= { 1: 0, 2: 0, 3: 0 })[f.level]++);
w('| 유형 | 항상 가림 | 가리기 권장 | 경고만 |');
w('| --- | ---: | ---: | ---: |');
for (const [t, d] of Object.entries(dist).sort()) w(`| ${D.TYPES[t]?.label || t} | ${d[1]} | ${d[2]} | ${d[3]} |`);
w();
w('## 오류 분석 (예시 최대 15개)');
w();
if (!full.misses.length) w('없음');
for (const m of full.misses.slice(0, 15)) w(`- ${m.kind} · ${D.TYPES[m.type]?.label || m.type}${m.value ? ` (\`${m.value}\`)` : ''}: ${m.text}`);
w();
w('## 한계');
w();
w('- 합성 문장은 규칙을 아는 사람이 만든 틀에서 나와 실제 글보다 쉽다. 실제 사용 글에서는 점수가 낮을 수 있다.');
w('- 이름(추정)·건강 정보는 단서 단어가 있는 문장만 만들었다. 단서 없는 이름은 규칙으로 찾지 않는다 (NER 도입 전).');

const report = lines.join('\n');
console.log(report);
if (OUT) {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, report + '\n');
  console.log(`\n→ ${OUT} 에 저장했어요`);
}
