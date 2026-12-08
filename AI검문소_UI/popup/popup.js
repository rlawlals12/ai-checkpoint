/**
 * AI 검문소 - 확장 팝업 (Figma ③)
 * 보호 상태, 오늘 가린 항목 수, 확장 점검·설정 진입만 담당한다.
 */
const $ = (id) => document.getElementById(id);

// content.js의 SITES와 같은 목록 (주소 → 서비스 이름)
const SITE_NAMES = {
  'chatgpt.com': 'ChatGPT',
  'chat.openai.com': 'ChatGPT',
  'claude.ai': 'Claude',
  'gemini.google.com': 'Gemini',
  'perplexity.ai': 'Perplexity',
  'www.perplexity.ai': 'Perplexity',
  'copilot.microsoft.com': 'Copilot',
  'wrtn.ai': '뤼튼',
  'www.wrtn.ai': '뤼튼',
  'clova-x.naver.com': '클로바X',
};

let enabled = true;
let siteName = null;

$('ver').textContent = `v${chrome.runtime.getManifest().version.replace(/\.0$/, '')}`;

function renderStatus() {
  const box = $('status');
  $('enabled').setAttribute('aria-checked', String(enabled));
  box.classList.toggle('off', !enabled);
  box.classList.toggle('idle', enabled && !siteName);
  if (!enabled) {
    $('statusTitle').textContent = '꺼져 있음';
    $('statusSub').textContent = '보내기 전 검사를 하지 않아요';
  } else if (siteName) {
    $('statusTitle').textContent = `보호 중 · ${siteName}`;
    $('statusSub').textContent = '이 사이트에서 검문소가 켜져 있어요';
  } else {
    $('statusTitle').textContent = '대기 중';
    $('statusSub').textContent = 'AI 사이트에 들어가면 자동으로 보호해요';
  }
}

// 지금 보고 있는 탭이 AI 사이트인지 (팝업을 연 순간에만 주소를 볼 수 있음: activeTab)
chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
  try {
    siteName = tab && tab.url ? SITE_NAMES[new URL(tab.url).hostname] || null : null;
  } catch (_) {
    siteName = null;
  }
  renderStatus();
});

chrome.storage.local.get({ enabled: true, customWords: [], stats: { total: 0, byType: {}, byDay: {} } }, (s) => {
  enabled = s.enabled;
  renderStatus();
  const today = new Date().toLocaleDateString('sv');
  $('today').textContent = (s.stats.byDay && s.stats.byDay[today]) || 0;
  $('customWords').value = s.customWords.join('\n');
  $('total').textContent = `· 모두 ${s.stats.total}건`;
  $('byType').replaceChildren(
    ...Object.entries(s.stats.byType)
      .sort((a, b) => b[1] - a[1])
      .map(([label, n]) => {
        const li = document.createElement('li');
        li.textContent = `${label} ${n}건`;
        return li;
      })
  );
});

$('enabled').addEventListener('click', () => {
  enabled = !enabled;
  chrome.storage.local.set({ enabled });
  renderStatus();
});

$('checkExt').addEventListener('click', () => {
  $('checkExtMsg').hidden = !$('checkExtMsg').hidden;
});

$('openSettings').addEventListener('click', () => {
  const box = $('settings');
  box.hidden = !box.hidden;
  $('openSettings').setAttribute('aria-expanded', String(!box.hidden));
  if (!box.hidden) $('customWords').focus();
});

$('save').addEventListener('click', () => {
  const words = $('customWords')
    .value.split('\n')
    .map((w) => w.trim())
    .filter(Boolean);
  chrome.storage.local.set({ customWords: words }, () => {
    $('saved').textContent = '저장했어요';
    setTimeout(() => ($('saved').textContent = ''), 1500);
  });
});

$('openDemo').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL('demo/demo.html') });
});
