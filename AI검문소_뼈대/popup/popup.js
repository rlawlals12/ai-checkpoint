/**
 * 확장 팝업 — 담당: C (이석희)
 * 상태 확인과 설정 진입만 담당 (복잡한 기능은 두지 않음)
 */
const $ = (id) => document.getElementById(id);

chrome.storage.local.get({ enabled: true }, (s) => {
  $('enabled').checked = s.enabled;
  $('statusTitle').textContent = s.enabled ? '보호 중' : '꺼져 있음';
});

$('enabled').addEventListener('change', (e) => {
  chrome.storage.local.set({ enabled: e.target.checked });
  $('statusTitle').textContent = e.target.checked ? '보호 중' : '꺼져 있음';
});

// TODO(C): chrome.tabs.query로 지금 사이트(ChatGPT/Claude) 표시, stats로 "오늘 가린 항목" 표시
