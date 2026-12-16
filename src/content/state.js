/**
 * 공용 상태와 도구 — 콘텐츠 스크립트의 다른 파일들이 함께 쓰는 값
 * - site: 지금 사이트의 요소(src/adapters/), state: 켜짐·등록 단어·자리표시 대응표 등
 * - 설정 불러오기(loadSettings), 통계 기록(recordStats), 이벤트 막기(block)·감시 걸기(on)
 */
import * as SITE from '../adapters/index.js';

/** 공용 값 묶음(ctx)을 만든다. 다른 파일은 이 묶음에서 필요한 값만 꺼내 쓴다 */
export function createContext() {
  /** 지금 사이트의 요소(입력창·보내기 버튼 선택자). 사이트별 값과 찾기 함수는 src/adapters/ 에 있다 */
  const site = SITE.adapterFor(location.hostname) || { name: location.hostname, editor: '', sendButton: '' };
  const GENERIC = SITE.GENERIC;

  const log = (...args) => console.info('[AI 검문소]', ...args);

  const state = {
    enabled: true,
    customWords: [],
    bypass: false, // 검사를 마친 뒤 우리가 직접 다시 보낼 때 true
    map: {}, // 이 탭에서 쓴 {자리표시: 원래값}. 메모리에만 두고 저장하지 않는다.
    reviewing: false,
    pendingInputs: new WeakSet(), // 검사 중인 파일 입력칸
  };

  function recordStats(findings) {
    // 확장과 연결이 끊겼으면 개수를 적을 수 없다. 여기서 오류가 나면 전송까지 멈추므로 기록만 건너뛴다
    if (!findings.length || !isConnected()) return;
    chrome.storage.local.get({ stats: { total: 0, byType: {}, byDay: {} } }, ({ stats }) => {
      const day = new Date().toLocaleDateString('sv'); // YYYY-MM-DD (내 기기 시간 기준)
      stats.byDay = stats.byDay || {};
      for (const f of findings) {
        const key = f.label.split(' · ')[0];
        stats.total += 1;
        stats.byType[key] = (stats.byType[key] || 0) + 1;
        stats.byDay[day] = (stats.byDay[day] || 0) + 1;
      }
      // 날짜별 기록은 최근 30일만 남긴다
      for (const d of Object.keys(stats.byDay).sort().slice(0, -30)) delete stats.byDay[d];
      chrome.storage.local.set({ stats });
    });
  }

  /** 이벤트를 완전히 멈춘다: 기본 동작 취소 + 다른 감시자에게 전달 안 함 */
  function block(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  /** window 캡처 단계에 감시를 건다 (페이지 코드보다 먼저 받기 위해) */
  const on = (type, handler) => window.addEventListener(type, handler, { capture: true });

  return { site, GENERIC, log, state, recordStats, block, on };
}

/**
 * 확장과 연결되어 있는지. 확장을 다시 로드하거나 업데이트하면, 이미 열려 있던 탭에 남은 이 코드는
 * 연결이 끊겨 chrome.runtime을 쓸 수 없다 (탭을 새로고침해야 새 코드가 들어온다).
 */
export function isConnected() {
  return !!globalThis.chrome?.runtime?.id;
}

/** chrome.storage에서 켜짐·등록 단어를 읽고, 팝업에서 바꾸면 바로 반영한다 */
export function loadSettings(ctx) {
  const { state } = ctx;
  // ---------------------------------------------------------------------------
  // 설정 불러오기
  // ---------------------------------------------------------------------------
  chrome.storage.local.get({ enabled: true, customWords: [] }, (s) => {
    state.enabled = s.enabled;
    state.customWords = s.customWords;
  });
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.enabled) state.enabled = changes.enabled.newValue;
    if (changes.customWords) state.customWords = changes.customWords.newValue;
  });
}
