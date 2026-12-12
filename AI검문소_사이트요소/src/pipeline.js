/**
 * 연결 — 모듈들을 순서대로 이어 붙이는 곳 (검문 파이프라인)
 * 담당: C (이석희)
 *
 * 2주차 PPT 7쪽
 *   ① 수집(B) → ② 추출(B) → ③ 탐지(A) → ④ 판정(A) → ⑤ 확인 UI(C) → ⑥ 정화(A 글 / B 사진) → ⑦ 복원(A)
 *   ⑧ 감시(W3)는 따로 항상 동작
 */
import { log } from './types.js';
import { adapterFor, checkAdapter } from './adapters/index.js';
import { startCollector, setText, resend } from './collector.js';
import { detect } from './detector.js';
import { judge } from './policy.js';
import { showTextReview } from './ui.js';
import { mask } from './masker.js';
// import { analyze, maskImage } from './image.js';
import { startRestorer } from './restorer.js';
import { startWatcher } from './watcher.js';

export function startPipeline() {
  const adapter = adapterFor(location.hostname);
  if (!adapter) return; // ChatGPT·Claude가 아니면 아무것도 안 함

  const state = { map: {}, enabled: true }; // 자리표시 대응표는 탭 메모리에만

  chrome.storage.local.get({ enabled: true }, (s) => (state.enabled = s.enabled));
  chrome.storage.onChanged.addListener((c) => c.enabled && (state.enabled = c.enabled.newValue));

  /** 글 검문 */
  async function checkText({ text, editor }) {
    const findings = judge(detect(text)); // ③ → ④
    if (!findings.length) return resend(adapter, editor);
    const { action, selectedIds } = await showTextReview({ text, findings }); // ⑤
    if (action === 'cancel') return;
    const { masked, map } = mask(text, findings, selectedIds, state.map); // ⑥
    state.map = map;
    setText(editor, masked);
    resend(adapter, editor);
  }

  /** 파일 검문 */
  async function checkFiles({ files }) {
    // TODO(C): 사진은 analyze → (실패 시) showOcrFailure → showFileReview → maskImage
    // TODO(C, W4): 문서(PDF·Word·PPT·Excel·hwpx)는 오프스크린 문서 엔진으로
  }

  startCollector(adapter, (payload) => {
    if (!state.enabled) return;
    if (payload.kind === 'text') checkText(payload);
    else checkFiles(payload);
  });

  // ⑦ 복원, ⑧ 감시 (화면이 준비된 뒤)
  const ready = () => {
    startRestorer(() => state.map, adapter.answer);
    startWatcher(adapter);
  };
  if (document.body) ready();
  else document.addEventListener('DOMContentLoaded', ready, { once: true });

  // 개발용: Console(실행 위치를 'AI 검문소'로 바꾼 뒤)에서 __aiGateCheck() → 사이트 요소 확인 표
  window.__aiGateCheck = () => checkAdapter(adapter);

  log(`뼈대 켜짐 · ${adapter.name}`);
}
