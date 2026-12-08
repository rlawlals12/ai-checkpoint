/**
 * 연결 — 모듈들을 순서대로 이어 붙이는 곳 (검문 파이프라인)
 * 담당: C (이석희)
 *
 * 2주차 PPT 7쪽
 *   ① 수집(B) → ② 추출(B) → ③ 탐지(A) → ④ 판정(A) → ⑤ 확인 UI(C) → ⑥ 정화(A 글 / B 사진) → ⑦ 복원(A)
 *   ⑧ 감시(W3)는 따로 항상 동작
 */
(function (root) {
  'use strict';
  const G = root.AIGate;

  const adapter = (G.adapters || []).find((a) => a.hosts.includes(location.hostname));
  if (!adapter) return; // ChatGPT·Claude가 아니면 아무것도 안 함

  const state = { map: {}, enabled: true }; // 자리표시 대응표는 탭 메모리에만

  chrome.storage.local.get({ enabled: true }, (s) => (state.enabled = s.enabled));
  chrome.storage.onChanged.addListener((c) => c.enabled && (state.enabled = c.enabled.newValue));

  /** 글 검문 */
  async function checkText({ text, editor }) {
    const findings = G.policy.judge(G.detector.detect(text)); // ③ → ④
    if (!findings.length) return G.collector.resend(adapter, editor);
    const { action, selectedIds } = await G.ui.showTextReview({ text, findings }); // ⑤
    if (action === 'cancel') return;
    const { masked, map } = G.masker.mask(text, findings, selectedIds, state.map); // ⑥
    state.map = map;
    G.collector.setText(editor, masked);
    G.collector.resend(adapter, editor);
  }

  /** 파일 검문 */
  async function checkFiles({ files }) {
    // TODO(C): 사진은 G.image.analyze → (실패 시) G.ui.showOcrFailure → G.ui.showFileReview → G.image.maskImage
    // TODO(C, W4): 문서(PDF·Word·PPT·Excel·hwpx)는 offscreen 문서 엔진으로
  }

  G.collector.start(adapter, async (payload) => {
    if (!state.enabled) return false;
    if (payload.kind === 'text') await checkText(payload);
    else await checkFiles(payload);
    return true;
  });

  // ⑦ 복원, ⑧ 감시 (화면이 준비된 뒤)
  const ready = () => {
    G.restorer.start(() => state.map, adapter.answer);
    G.watcher.start(adapter);
  };
  if (document.body) ready();
  else document.addEventListener('DOMContentLoaded', ready, { once: true });

  G.log(`뼈대 켜짐 · ${adapter.name}`);
})(globalThis);
