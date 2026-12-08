/**
 * AI 검문소 - UI 미리보기 동작
 *
 * 실제 확장의 화면 코드(src/ui.js의 AIGateUI, src/image-utils.js의 renderImage)를 그대로 부르고,
 * 검사 결과만 sample-data.js의 저장된 값을 넣는다.
 * 그래서 이 페이지에서 보이는 화면 = 실제 확장에서 보이는 화면이다.
 */
const $ = (id) => document.getElementById(id);
const D = window.AIGateDetector;
const UI = window.AIGateUI;
const IMG = window.AIGateImage;

let map = {}; // {자리표시: 원래값} — ①에서 가린 값을 ④ 답변 복원에 쓴다

const SAMPLE_TEXT = `안녕하세요, 전세 계약서 좀 봐주세요.
임차인 이름: 홍길동 / 주민등록번호 900101-1234567
연락처 010-1234-5678, 메일 gildong@example.com
주소는 서울특별시 관악구 관악로 1, 101동 1203호예요.
같이 사는 김민수 씨도 서명해야 하나요?
참고로 집주인 앱 API 키는 sk-proj-Ab12Cd34Ef56Gh78Ij90Kl12Mn34Op56 이에요.`;
$('text').value = SAMPLE_TEXT;

// ---------------------------------------------------------------- ① 글 검문
$('sendText').addEventListener('click', async () => {
  const text = $('text').value;
  const findings = D.detect(text);
  $('textResult').hidden = false;
  if (!findings.length) {
    $('textOut').textContent = `${text}\n\n(찾은 개인정보가 없어서 패널 없이 바로 보내요)`;
    return;
  }
  const { action, selectedIds } = await UI.showTextReview({ text, findings, existingMap: map });
  if (action === 'cancel') {
    $('textOut').textContent = '보내지 않았어요 (취소)';
    return;
  }
  const r = D.mask(text, findings, selectedIds, map);
  map = r.map;
  $('textOut').textContent = r.masked;
});

// ---------------------------------------------------------------- ② 사진·파일 검문
function dataUrlToFile(dataUrl, name) {
  const [head, b64] = dataUrl.split(',');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], name, { type: head.match(/data:([^;]+)/)[1] });
}
const imageFile = dataUrlToFile(window.PREVIEW_IMAGE, '샘플_임대차계약서.jpg');

function showFileResult(label, text, imgUrl) {
  $('fileResult').hidden = false;
  $('fileLabel').textContent = label;
  $('fileOut').textContent = text;
  $('imgOut').hidden = !imgUrl;
  if (imgUrl) $('imgOut').src = imgUrl;
}

$('openImage').addEventListener('click', async () => {
  const entry = { file: imageFile, kind: 'image', supported: true, findings: window.PREVIEW_DATA.imageFindings, notes: [], previewUrl: window.PREVIEW_IMAGE };
  const renderPreview = async (_i, sel) => URL.createObjectURL(await IMG.renderImage(imageFile, entry.findings, sel, { ...map }));
  const { action, selections } = await UI.showFileReview([entry], renderPreview, { elapsedMs: window.PREVIEW_DATA.ocrMs });
  if (action === 'cancel') return showFileResult('결과', '올리지 않았어요 (취소)');
  const out = await IMG.renderImage(imageFile, entry.findings, selections[0], map);
  const chosen = entry.findings.filter((f) => selections[0].has(f.id));
  showFileResult('AI에 올라갈 사진 (GPS·사진 정보 삭제됨)', `가린 항목 ${chosen.length}건: ${chosen.map((f) => f.label.split(' · ')[0]).join(', ')}`, URL.createObjectURL(out));
});

$('openFiles').addEventListener('click', async () => {
  const entries = [
    { file: { name: '샘플_이력서.docx' }, kind: 'docx', supported: true, findings: window.PREVIEW_DATA.docxFindings, notes: [] },
    {
      file: { name: '예전_보고서.hwp' },
      kind: 'hwp',
      supported: false,
      findings: [],
      notes: ['예전 한글 형식(.hwp)은 검사할 수 없어요. 한글에서 [다른 이름으로 저장] → hwpx 또는 PDF로 저장해 올려주세요.'],
    },
  ];
  const { action, selections, include } = await UI.showFileReview(entries, async () => null);
  if (action === 'cancel') return showFileResult('결과', '올리지 않았어요 (취소)');
  const chosen = entries[0].findings.filter((f) => selections[0].has(f.id));
  showFileResult(
    '실제 확장이라면',
    `샘플_이력서_검문소.docx — ${chosen.length}건을 가리고 원래 Word 형식 그대로 올려요.\n` +
      `(${chosen.map((f) => f.label.split(' · ')[0]).join(', ')})\n` +
      `예전_보고서.hwp — ${include.has(1) ? '검사 없이 그대로 올려요' : '올리지 않아요'}`
  );
});

// ---------------------------------------------------------------- ③ 팝업 상태 바꾸기
document.querySelectorAll('.seg button').forEach((b) =>
  b.addEventListener('click', () => {
    document.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === b));
    $('popup').src = `../popup/popup.html${b.dataset.q}`;
  })
);

// ---------------------------------------------------------------- ④ 보호 꺼짐 띠 · 답변 복원
$('showBanner').addEventListener('click', () => {
  UI.hideBanner('off'); // 닫았던 띠도 다시 볼 수 있게
  UI.showBanner(
    'off',
    '보호 꺼짐 — ChatGPT에서 입력창을 찾지 못해 검사하지 못하고 있어요',
    '사이트 화면 구조가 바뀌어 AI 검문소가 입력창을 찾지 못한 상태예요. 이대로 보내면 개인정보 검사 없이 전송될 수 있어요. 새로고침해 보고, 계속되면 보내기 전에 직접 개인정보를 확인하세요.'
  );
});

$('showOcrFail').addEventListener('click', async () => {
  const choice = await UI.showOcrFailure(['흐린_영수증.jpg']);
  const text = { retry: '다시 시도 → 실제 확장은 그 사진만 다시 읽어요', send: '그래도 보내기 → 글자 검사 없이 보내요 (GPS는 지워요)', cancel: '취소 → 올리지 않아요' }[choice];
  $('answer').textContent = `글자 읽기 실패 알림에서 고른 것: ${text}`;
});

// 실제 확장(src/content.js)의 복원 방식과 같다: 글자만 바꾸고, 복원한 부분은 CSS Highlight로 밑줄
let view = 'original';
let maskedText = '';
function paintAnswer() {
  const el = $('answer');
  const node = el.firstChild;
  let shown = maskedText;
  const spans = [];
  if (view === 'original') {
    shown = '';
    let last = 0;
    for (const m of maskedText.matchAll(/\[[^\[\]\s]{1,10}?\d+\]/g)) {
      if (!(m[0] in map)) continue;
      shown += maskedText.slice(last, m.index);
      spans.push([shown.length, shown.length + map[m[0]].length]);
      shown += map[m[0]];
      last = m.index + m[0].length;
    }
    shown += maskedText.slice(last);
  } else {
    for (const m of maskedText.matchAll(/\[[^\[\]\s]{1,10}?\d+\]/g)) if (m[0] in map) spans.push([m.index, m.index + m[0].length]);
  }
  node.nodeValue = shown;
  if (window.CSS && CSS.highlights && window.Highlight) {
    CSS.highlights.set(
      'ai-gate-restored',
      new Highlight(
        ...spans.map(([a, b]) => {
          const r = new Range();
          r.setStart(node, a);
          r.setEnd(node, b);
          return r;
        })
      )
    );
  }
  let chip = document.querySelector('.chip');
  if (!chip) {
    chip = document.createElement('div');
    chip.className = 'chip';
    chip.innerHTML = '<span></span><button type="button"></button>';
    chip.querySelector('button').addEventListener('click', () => {
      view = view === 'original' ? 'masked' : 'original';
      paintAnswer();
    });
    $('answer').after(chip);
  }
  chip.querySelector('span').textContent =
    view === 'original' ? `🛡️ 밑줄 친 ${spans.length}곳은 내 화면에서만 원래 값으로 보여요` : `🛡️ AI에 전달된 그대로 보는 중 (${spans.length}곳)`;
  chip.querySelector('button').textContent = view === 'original' ? '가림 보기' : '원문 보기';
}

$('getAnswer').addEventListener('click', () => {
  // ①에서 보낸 게 없으면 샘플 글을 모두 가린 것으로 친다
  if (!Object.keys(map).length) {
    const f = D.detect(SAMPLE_TEXT);
    map = D.mask(SAMPLE_TEXT, f, f.map((x) => x.id)).map; // 이름(경고)도 켠 것으로 친다
  }
  const name = Object.keys(map).find((k) => k.startsWith('[이름')) || '[이름1]';
  const phone = Object.keys(map).find((k) => k.startsWith('[전화')) || '[전화1]';
  maskedText = `안녕하세요 ${name}님, 계약서를 검토했어요. 동거인은 서명 의무가 없고, 연락처 ${phone}로 집주인에게 계좌 명의를 꼭 확인해 보세요.`;
  $('answer').textContent = maskedText;
  view = 'original';
  paintAnswer();
});
