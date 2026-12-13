/**
 * AI 검문소 데모 페이지
 * 콘텐츠 스크립트와 같은 탐지기·경고 화면을 써서, ChatGPT 없이 흐름을 시연한다.
 */
import { AIGateDetector as D } from '../../src/detector.js';
import { AIGateUI as UI } from '../../src/ui.js';
import { AIGateFiles as FILES } from '../../src/files.js';
const $ = (id) => document.getElementById(id);
globalThis.AIGateUI_SHADOW_MODE = 'open'; // 데모 페이지는 우리 페이지라 열어둔다

// 모두 가짜 정보
const SAMPLE = `안녕하세요, 전세 계약서 내용 좀 봐주세요.
임차인 이름: 홍길동 / 주민등록번호 900101-1234567
연락처 010-1234-5678, 메일 gildong@example.com
보증금은 국민은행 123456-01-123456 계좌로 입금했어요.
주소는 경기도 성남시 분당구 판교역로 235, 101동 1203호예요.
같이 사는 김민수 씨도 서명해야 하나요?
참고로 집주인 앱 API 키는 sk-proj-Ab12Cd34Ef56Gh78Ij90Kl12Mn34Op56 이에요.`;

let map = {};

$('fill').addEventListener('click', () => ($('prompt').value = SAMPLE));

$('send').addEventListener('click', async () => {
  const text = $('prompt').value;
  const customWords = (await chrome.storage.local.get({ customWords: [] })).customWords;
  const findings = D.detect(text, { customWords, hidden: true }); // hidden: 숨은 글자·명령형 문구도 찾기

  let sent = text;
  if (findings.length) {
    const { action, selectedIds } = await UI.showTextReview({ text, findings, existingMap: map });
    if (action === 'cancel') return;
    if (action === 'mask') {
      const r = D.mask(text, findings, selectedIds, map);
      sent = r.masked;
      map = r.map;
      await recordStats(findings.filter((f) => selectedIds.includes(f.id)));
    }
  }
  $('sent').textContent = sent;

  // 가상 AI 답변: AI는 자리표시만 알고 있다고 가정
  const fakeAnswer = `확인했어요. ${pickPlaceholder(sent, '이름') || '임차인'}님 명의 계약서 기준으로 보면, 동거인은 서명 의무가 없어요. 보증금 입금 계좌(${pickPlaceholder(sent, '계좌') || '계좌'})는 계약서에 적힌 임대인 명의인지 꼭 확인하세요.`;
  renderRestored($('answer'), fakeAnswer);
});

/** 팝업의 "이번에 지킨 개인정보" 통계에 반영 */
async function recordStats(findings) {
  const { stats } = await chrome.storage.local.get({ stats: { total: 0, byType: {}, byDay: {} } });
  const day = new Date().toLocaleDateString('sv');
  stats.byDay = stats.byDay || {};
  for (const f of findings) {
    const key = f.label.split(' · ')[0];
    stats.total += 1;
    stats.byType[key] = (stats.byType[key] || 0) + 1;
    stats.byDay[day] = (stats.byDay[day] || 0) + 1;
  }
  await chrome.storage.local.set({ stats });
}

function pickPlaceholder(text, tag) {
  const m = text.match(new RegExp(`\\[${tag}\\d+\\]`));
  return m ? m[0] : null;
}

/** 자리표시를 원래 값으로 바꾸고, 바뀐 부분을 강조해서 보여준다 */
function renderRestored(target, answer) {
  target.replaceChildren();
  for (const part of answer.split(/(\[[^\[\]\s]{1,10}?\d+\])/)) {
    if (part in map) {
      const mark = document.createElement('mark');
      mark.textContent = map[part];
      mark.title = `AI에는 ${part}(으)로 전달됨`;
      target.appendChild(mark);
    } else {
      target.appendChild(document.createTextNode(part));
    }
  }
}


function fileItem(f) {
  const li = document.createElement('li');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  a.textContent = `${f.name} (${Math.max(1, Math.round(f.size / 1024))}KB)`;
  li.appendChild(a);
  return li;
}

$('files').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  if (!files.length) return;
  const customWords = (await chrome.storage.local.get({ customWords: [] })).customWords;
  $('origList').replaceChildren(...files.map(fileItem));
  $('outList').replaceChildren();
  $('after').removeAttribute('src');

  const result = await FILES.review(files, { customWords, map });
  e.target.value = '';
  if (!result) {
    $('outList').textContent = '보내지 않았어요 (취소)';
    return;
  }
  map = result.map;
  await recordStats(result.masked);
  $('outList').replaceChildren(...result.files.map(fileItem));
  const img = result.files.find((f) => f.type.startsWith('image/'));
  if (img) $('after').src = URL.createObjectURL(img);
});
