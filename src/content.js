/**
 * AI 검문소 - AI 사이트에서 작동하는 콘텐츠 스크립트 ("보낼 때" 검문)
 *
 * 지원 서비스: ChatGPT, Claude (2주차 계획의 Must)
 * 1) 글: 보내기(Enter / 보내기 버튼)를 가로채 개인정보·비밀키를 검사하고, 고른 항목만 가려서 보낸다.
 * 2) 파일: 붙여넣기·끌어다 놓기·첨부 버튼으로 올리는 사진·문서를 가로채 검사하고, 가린 파일로 바꿔 보낸다.
 * 3) 답변: AI 답변 속 자리표시([이름1] 등)를 내 화면에서만 원래 값으로 보여준다.
 * 4) 보호 꺼짐: 입력창을 찾지 못하면 페이지 위쪽에 경고 띠를 띄운다.
 *
 * 핵심 원칙: 사이트보다 "먼저" 글과 파일을 잡아야 한다.
 *  - manifest에서 run_at: document_start 로 페이지 코드보다 먼저 실행된다.
 *  - 모든 감시는 window의 캡처 단계에 건다. (이벤트가 가장 먼저 도착하는 곳)
 *  - 첨부 버튼은 'input'과 'change' 두 신호를 모두 막는다.
 *
 * ⚠️ 각 AI 사이트의 화면 구조(선택자)는 바뀔 수 있다. 동작하지 않으면 SITES부터 확인한다.
 * ⚠️ 동작 기록은 개발자 도구(F12) Console에 [AI 검문소] 로 남는다.
 */
import { AIGateDetector as D } from './detector.js';
import { AIGateUI as UI } from './ui.js';
import { AIGateFiles as FILES } from './files.js';

/** entrypoints/content.js의 main()에서 부른다 */
export function startContentScript() {

  /**
   * 사이트별 입력창·보내기 버튼 위치. 비어 있거나 못 찾으면 아래 GENERIC 규칙으로 찾는다.
   * (사이트 화면이 바뀌면 여기를 고친다)
   */
  const SITES = [
    // chatPaths: 입력창이 있어야 하는 화면 (설정·목록 화면에서는 "보호 꺼짐" 경고를 띄우지 않는다)
    { name: 'ChatGPT', hosts: ['chatgpt.com', 'chat.openai.com'], chatPaths: /^\/(?!(auth|login|admin|settings|gpts\b))/, editor: '#prompt-textarea, div.ProseMirror[contenteditable="true"]', send: 'button[data-testid="send-button"], #composer-submit-button' },
    { name: 'Claude', hosts: ['claude.ai'], chatPaths: /^\/(new|chat\/|project\/)/, editor: 'div.ProseMirror[contenteditable="true"]', send: 'button[aria-label="Send message"], button[aria-label="메시지 보내기"]' },
    // 2주차 계획: Gemini는 Should, 그 밖의 서비스(Perplexity·Copilot·뤼튼·클로바X)는 Could.
    // 추가할 때는 여기에 한 줄 넣고 manifest.json의 matches에도 주소를 넣는다.
  ];
  const site = SITES.find((s) => s.hosts.includes(location.hostname)) || { name: location.hostname, editor: '', send: '' };

  const GENERIC = {
    editor: 'textarea, div[contenteditable="true"], div[contenteditable="plaintext-only"]',
    sendWords: /(send|submit|보내기|전송|질문하기|입력)/i,
  };

  const log = (...args) => console.info('[AI 검문소]', ...args);

  const state = {
    enabled: true,
    customWords: [],
    bypass: false, // 검사를 마친 뒤 우리가 직접 다시 보낼 때 true
    map: {}, // 이 탭에서 쓴 {자리표시: 원래값}. 메모리에만 두고 저장하지 않는다.
    reviewing: false,
    pendingInputs: new WeakSet(), // 검사 중인 파일 입력칸
  };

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

  function recordStats(findings) {
    if (!findings.length) return;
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

  // ---------------------------------------------------------------------------
  // 입력창 찾기 · 읽기 · 쓰기
  // ---------------------------------------------------------------------------
  const visible = (el) => !!el && el.getClientRects().length > 0;

  function findEditor() {
    const pick = (sel) => sel && [...document.querySelectorAll(sel)].find(visible);
    return pick(site.editor) || null;
  }

  /** 이벤트가 일어난 곳이 입력창인지 (사이트 규칙 → 일반 규칙 순서) */
  function editorOf(target) {
    if (!(target instanceof Element)) return null;
    if (site.editor) {
      const e = target.closest(site.editor);
      if (e) return e;
    }
    const g = target.closest(GENERIC.editor);
    return g && !g.closest('.ai-gate-host') ? g : null;
  }

  function isSendButton(btn) {
    if (!btn) return false;
    if (site.send && btn.matches(site.send)) return true;
    // 일반 규칙: 입력창 가까이에 있고 이름이 "보내기/전송/Send"인 버튼
    const label = `${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('title') || ''} ${btn.getAttribute('data-testid') || ''} ${btn.textContent || ''}`;
    if (!GENERIC.sendWords.test(label) && btn.type !== 'submit') return false;
    const editor = findEditor() || document.activeElement;
    if (!editor || !editor.isConnected) return false;
    let box = editor;
    for (let i = 0; i < 6 && box; i++, box = box.parentElement) if (box.contains(btn)) return true;
    return false;
  }

  function getEditorText(editor) {
    return editor.tagName === 'TEXTAREA' ? editor.value : editor.innerText;
  }

  async function setEditorText(editor, text) {
    editor.focus();
    if (editor.tagName === 'TEXTAREA') {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(editor, text);
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    // contenteditable(ProseMirror, Quill 등): 전체 선택 후 새 글로 바꾸기 → 편집기 상태도 함께 바뀐다
    const range = document.createRange();
    range.selectNodeContents(editor);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    // 편집기(ProseMirror)는 선택 바뀜을 한 박자 늦게 알아챈다 → 잠깐 기다려야 '전체 선택'이 반영된다
    await new Promise((r) => setTimeout(r, 30));
    // 1) 붙여넣기로 넣기: 여러 줄 글을 편집기가 한 번에 문단으로 바꿔 넣는다.
    //    insertText로 줄바꿈까지 넣으면 줄마다 따로 입력되어, ChatGPT에서 첫 줄만 보내지는 문제가 있었다.
    //    (글만 든 붙여넣기라 아래 파일 붙여넣기 가로채기에는 걸리지 않는다)
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    const paste = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    editor.dispatchEvent(paste);
    if (paste.defaultPrevented) return; // 편집기가 붙여넣기를 처리함
    // 2) 붙여넣기를 처리하지 않는 편집기는 예전 방식으로
    document.execCommand('insertText', false, text);
  }

  function triggerSend(editor, viaButton) {
    state.bypass = true;
    setTimeout(() => {
      const btn = viaButton && viaButton.isConnected ? viaButton : site.send ? document.querySelector(site.send) : null;
      if (btn) btn.click();
      else editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      setTimeout(() => (state.bypass = false), 300);
    }, 60);
  }

  // ---------------------------------------------------------------------------
  // 1) 글 보내기 가로채기
  // ---------------------------------------------------------------------------
  async function reviewBeforeSend(event, editor, button) {
    if (!state.enabled || state.bypass) return;
    if (state.reviewing) return block(event);
    if (!editor) return;
    const text = getEditorText(editor);
    // hidden: 숨은 글자·명령형 문구도 찾는다 (채팅 글에서만 켬, 경고만 단계)
    const findings = D.detect(text, { customWords: state.customWords, hidden: true });
    if (findings.length === 0) return; // 찾은 것 없음 → 그대로 통과

    block(event);
    log(`글에서 ${findings.length}건 발견 → 보내기 멈춤`);
    state.reviewing = true;
    try {
      const { action, selectedIds } = await UI.showTextReview({ text, findings, existingMap: state.map });
      log('사용자 선택:', action);
      if (action === 'cancel') return;
      if (action === 'mask') {
        const { masked, map } = D.mask(text, findings, selectedIds, state.map);
        state.map = map;
        await setEditorText(editor, masked);
        const chosen = new Set(selectedIds);
        recordStats(findings.filter((f) => chosen.has(f.id)));
      }
      triggerSend(editor, button);
    } finally {
      state.reviewing = false;
    }
  }

  on('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.altKey) return;
    if (e.isComposing || e.keyCode === 229) return; // 한글 조합 중인 Enter는 무시
    const editor = editorOf(e.target);
    if (!editor) return;
    reviewBeforeSend(e, editor, null);
  });

  on('click', (e) => {
    if (!(e.target instanceof Element)) return;
    const btn = e.target.closest('button, [role="button"]');
    if (!isSendButton(btn)) return;
    reviewBeforeSend(e, findEditor() || editorOf(document.activeElement), btn);
  });

  // 폼 제출로 보내는 사이트 대비
  on('submit', (e) => {
    const editor = e.target instanceof Element ? e.target.querySelector(site.editor || GENERIC.editor) : null;
    if (editor) reviewBeforeSend(e, editor, null);
  });

  // ---------------------------------------------------------------------------
  // 2) 파일 가로채기 (붙여넣기 / 끌어다 놓기 / 첨부 버튼) — 사진·문서·텍스트 파일
  // ---------------------------------------------------------------------------
  const filesOf = (fileList) => [...(fileList || [])];

  /** 검사 → 결과 화면 → 보낼 파일. 취소면 null */
  async function reviewFiles(files) {
    const r = await FILES.review(files, { customWords: state.customWords, map: state.map });
    if (!r) return null;
    state.map = r.map;
    recordStats(r.masked);
    return r.files;
  }

  function toDataTransfer(files) {
    const dt = new DataTransfer();
    files.forEach((f) => dt.items.add(f));
    return dt;
  }

  /** 우리가 다시 보내는 이벤트는 검사하지 않고 그대로 통과시킨다 */
  function redispatch(target, makeEvent) {
    state.bypass = true;
    try {
      target.dispatchEvent(makeEvent());
    } finally {
      state.bypass = false;
    }
  }

  // 붙여넣기
  on('paste', async (e) => {
    if (!state.enabled || state.bypass) return;
    const files = filesOf(e.clipboardData?.files);
    if (!files.length) return;
    block(e);
    log(`붙여넣은 파일 ${files.length}개 가로챔`);
    const target = e.target;
    const toSend = await reviewFiles(files);
    if (!toSend || !toSend.length) return;
    redispatch(target, () => new ClipboardEvent('paste', { clipboardData: toDataTransfer(toSend), bubbles: true, cancelable: true }));
  });

  /**
   * 사이트의 "여기에 놓으세요" 화면 닫기.
   * drop을 막으면 사이트는 끌기가 끝난 걸 몰라서 그 화면이 우리 창 위에 계속 남는다.
   * 파일이 없는 끌기 종료 신호(dragleave · 빈 drop · dragend)를 보내 사이트가 스스로 닫게 한다.
   * 빈 drop에는 파일이 없어서 아무것도 올라가지 않는다.
   */
  function endSiteDrag(target) {
    const opts = () => ({ bubbles: true, cancelable: true, dataTransfer: new DataTransfer() });
    for (const type of ['dragleave', 'drop', 'dragend']) {
      redispatch(type === 'dragend' ? document : target, () => new DragEvent(type, opts()));
    }
  }

  // 끌어다 놓기: drop을 막아야 원본이 올라가지 않는다
  on('drop', async (e) => {
    if (!state.enabled || state.bypass) return;
    const files = filesOf(e.dataTransfer?.files);
    if (!files.length) return;
    block(e);
    log(`끌어다 놓은 파일 ${files.length}개 가로챔`);
    const target = e.target;
    endSiteDrag(target);
    const toSend = await reviewFiles(files);
    if (!toSend || !toSend.length) return;
    redispatch(target, () => new DragEvent('drop', { dataTransfer: toDataTransfer(toSend), bubbles: true, cancelable: true }));
  });

  // 첨부 버튼: 페이지가 'input' 또는 'change' 어느 쪽으로 파일을 읽어도 막는다
  async function onFilePicked(e) {
    const input = e.target;
    if (!state.enabled || state.bypass) return;
    if (!(input instanceof HTMLInputElement) || input.type !== 'file') return;
    const files = filesOf(input.files);
    if (!files.length) return;

    block(e);
    if (state.pendingInputs.has(input)) return; // 같은 선택에서 온 두 번째 신호
    state.pendingInputs.add(input);
    log(`첨부 버튼 파일 ${files.length}개 가로챔 (${e.type})`);

    try {
      // 'input' 다음에 바로 오는 'change'도 막을 수 있도록 한 박자 기다린다
      await new Promise((r) => setTimeout(r, 0));
      const toSend = await reviewFiles(files);
      if (!toSend || !toSend.length) {
        input.value = '';
        return;
      }
      input.files = toDataTransfer(toSend).files;
      redispatch(input, () => new Event('input', { bubbles: true }));
      redispatch(input, () => new Event('change', { bubbles: true }));
    } finally {
      state.pendingInputs.delete(input);
    }
  }
  on('input', onFilePicked);
  on('change', onFilePicked);

  // ---------------------------------------------------------------------------
  // 3) AI 답변 속 자리표시를 내 화면에서만 원래 값으로 보여주기 (Figma ④)
  // ---------------------------------------------------------------------------
  // 사이트 화면은 React 등이 그리므로, 노드를 새로 끼워 넣으면 화면이 깨질 수 있다.
  // 그래서 글자(nodeValue)만 바꾸고, 바뀐 부분은 CSS Highlight로 파란 밑줄만 칠한다 (DOM은 그대로).
  // 입력창 안은 절대 바꾸지 않는다 (원래 값이 다시 보내지면 안 되므로).
  //
  // [PR 7] 자리표시 찾기·바꾸기 계산은 탐지기(D.findPlaceholders · D.planRestore)로 옮겼다.
  //  - AI가 \[전화1\], ［전화1］, [전화 1]처럼 조금 바꿔 써도 복원한다
  //  - 스트리밍·서식 때문에 "[전" + "화1]"처럼 글자 노드가 나뉘어도 복원한다 (같은 문단 안의 이웃 노드를 묶어서 계산)
  //  - 답변이 쓰이는 동안에는 MutationObserver가 300ms 동안 변화가 없을 때만 실행되므로,
  //    덜 써진 "[전"은 건드리지 않고 다 써진 뒤에 복원된다 (PPT 9쪽 W3 버퍼링)
  const SKIP = '[contenteditable="true"], [contenteditable="plaintext-only"], textarea, input, .ai-gate-host';
  // 자리표시가 시작될 수 있는 글자(대괄호)가 든 노드만 먼저 고른다 (페이지 전체를 매번 계산하지 않도록)
  const MAY_START = /[\[［]/;
  // 이웃 노드를 묶는 단위(문단). 자리표시가 문단을 넘어 나뉘는 일은 없다고 본다
  const BLOCK = 'p, li, td, th, pre, blockquote, h1, h2, h3, h4, h5, h6, div';
  const restore = {
    mode: 'original', // 'original' = 원문 보기, 'masked' = 가림 보기
    nodes: new Map(), // 글자 노드 → {masked, restored, maskedSpans, restoredSpans}
  };
  const HIGHLIGHT = 'ai-gate-restored';
  const canHighlight = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight === 'function';

  /** 복원하면 안 되는 노드 (입력창 안, 우리 화면 안) */
  const skipNode = (n) => !n.parentElement || !!n.parentElement.closest(SKIP);

  /** 이미 처리했고 지금 모드에 맞는 글이 그대로 있는 노드인지 (다시 계산할 필요 없음) */
  function alreadyDone(node) {
    const known = restore.nodes.get(node);
    if (!known) return false;
    return node.nodeValue === (restore.mode === 'original' ? known.restored : known.masked);
  }

  /** 문단(block) 안의 글자 노드를 순서대로 모은다. 더 안쪽 문단에 속한 노드는 그 문단이 따로 처리한다 */
  function textNodesOf(block) {
    const nodes = [];
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const n = walker.currentNode;
      if (!skipNode(n) && n.parentElement.closest(BLOCK) === block) nodes.push(n);
    }
    return nodes;
  }

  function restoreIn(rootEl) {
    if (!Object.keys(state.map).length) return;
    // 1) '['가 든 노드에서 출발해 그 노드가 속한 문단을 모은다
    const blocks = new Set();
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (MAY_START.test(n.nodeValue) && !skipNode(n) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
    });
    while (walker.nextNode()) {
      const n = walker.currentNode;
      if (alreadyDone(n)) continue;
      blocks.add(n.parentElement.closest(BLOCK) || n.parentElement);
    }

    // 2) 문단마다 이웃 노드를 묶어 계산하고, 바뀌는 노드만 고친다
    for (const block of blocks) {
      const nodes = textNodesOf(block).filter((n) => !alreadyDone(n));
      if (!nodes.length) continue;
      const plan = D.planRestore(nodes.map((n) => n.nodeValue), state.map);
      if (!plan) continue;
      plan.forEach((info, i) => {
        if (info.masked === info.restored && !info.maskedSpans.length) return; // 이 노드는 바뀔 것 없음
        const node = nodes[i];
        restore.nodes.set(node, info);
        if (restore.mode === 'original') node.nodeValue = info.restored;
        const parent = node.parentElement;
        parent.dataset.aiGateRestored = '1';
        parent.title = 'AI에는 자리표시로 전달됐고, 내 화면에서만 원래 값으로 보여요 · AI 검문소';
      });
    }
    paintRestored();
  }

  /** 복원한 부분만 파란 밑줄 (CSS Custom Highlight). 사이트가 글을 바꿨으면 추적을 멈춘다 */
  function paintRestored() {
    const ranges = [];
    for (const [node, info] of restore.nodes) {
      const expected = restore.mode === 'original' ? info.restored : info.masked;
      if (!node.isConnected || node.nodeValue !== expected) {
        restore.nodes.delete(node);
        continue;
      }
      for (const [a, b] of restore.mode === 'original' ? info.restoredSpans : info.maskedSpans) {
        if (a === b) continue; // 길이 0인 범위(뒤 조각에서 지운 부분)는 칠할 것이 없다
        const r = new Range();
        r.setStart(node, a);
        r.setEnd(node, b);
        ranges.push(r);
      }
    }
    if (canHighlight) CSS.highlights.set(HIGHLIGHT, new Highlight(...ranges));
    // 안내 문구의 "N곳"은 복원한 값의 개수로 센다 (가림 보기에서 나뉜 조각마다 세지 않도록)
    let count = 0;
    for (const info of restore.nodes.values()) count += info.restoredSpans.length;
    updateRestoreChip(count);
  }

  /** 원문 보기 ⇄ 가림 보기 전환 */
  function switchRestoreMode() {
    const next = restore.mode === 'original' ? 'masked' : 'original';
    for (const [node, info] of restore.nodes) {
      if (!node.isConnected) continue;
      const current = restore.mode === 'original' ? info.restored : info.masked;
      if (node.nodeValue === current) node.nodeValue = next === 'original' ? info.restored : info.masked;
    }
    restore.mode = next;
    paintRestored();
  }

  /** 오른쪽 아래 작은 안내: "복원 N개 · [원문 보기 ⇄ 가림 보기]" */
  let chip = null;
  function updateRestoreChip(count) {
    if (!count) {
      if (chip) chip.host.style.display = 'none';
      return;
    }
    if (!chip) {
      const host = document.createElement('div');
      host.className = 'ai-gate-host';
      const shadow = host.attachShadow({ mode: 'closed' });
      shadow.innerHTML = `<style>
        .chip{position:fixed;right:16px;bottom:16px;z-index:2147483645;display:flex;gap:8px;align-items:center;
          background:#fff;border:1px solid #D6DEE6;border-radius:999px;padding:6px 8px 6px 14px;box-shadow:0 4px 16px rgba(15,23,42,.12);
          font:12px "Noto Sans KR","Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#374151}
        button{font:inherit;font-weight:700;color:#1D4ED8;background:#E8F0FE;border:0;border-radius:999px;padding:4px 10px;cursor:pointer}
      </style><div class="chip" role="status"><span class="t"></span><button type="button"></button></div>`;
      shadow.querySelector('button').addEventListener('click', switchRestoreMode);
      document.documentElement.appendChild(host);
      chip = { host, text: shadow.querySelector('.t'), btn: shadow.querySelector('button') };
    }
    chip.host.style.display = '';
    chip.text.textContent =
      restore.mode === 'original' ? `🛡️ 밑줄 친 ${count}곳은 내 화면에서만 원래 값으로 보여요` : `🛡️ AI에 전달된 그대로 보는 중 (${count}곳)`;
    chip.btn.textContent = restore.mode === 'original' ? '가림 보기' : '원문 보기';
  }

  // ---------------------------------------------------------------------------
  // 4) 보호 꺼짐 경고: 입력창을 못 찾으면 알려준다
  // ---------------------------------------------------------------------------
  const startedAt = Date.now();
  let missingSince = 0;
  function checkProtection() {
    if (!state.enabled) return UI.hideBanner('off');
    if (site.chatPaths && !site.chatPaths.test(location.pathname)) return UI.hideBanner('off'); // 대화 화면이 아님
    const found = !!findEditor() || !!document.querySelector(GENERIC.editor);
    const now = Date.now();
    if (found) {
      missingSince = 0;
      UI.hideBanner('off');
    } else if ((missingSince ||= now) && now - startedAt > 3000 && now - missingSince >= 2000) {
      // 화면이 잠깐 다시 그려지는 순간은 무시하고, 2초 넘게 입력창이 없으면 경고 (사라진 뒤 3초 안)
      UI.showBanner(
        'off',
        `보호 꺼짐 — ${site.name}에서 입력창을 찾지 못해 검사하지 못하고 있어요`,
        '사이트 화면 구조가 바뀌어 AI 검문소가 입력창을 찾지 못한 상태예요. 이대로 보내면 개인정보 검사 없이 전송될 수 있어요. 새로고침해 보고, 계속되면 보내기 전에 직접 개인정보를 확인하세요. (확장 팝업에서 문제를 알려주시면 고칠게요)'
      );
    }
  }

  // document_start에서는 아직 body가 없으므로, 화면이 준비된 뒤에 시작한다
  function start() {
    const style = document.createElement('style');
    // CSS Highlight를 지원하면 복원한 값만 파란 밑줄, 아니면 그 문단에 점선 밑줄
    style.textContent = canHighlight
      ? `::highlight(${HIGHLIGHT}){color:#1D4ED8;text-decoration:underline;text-decoration-color:#1D4ED8;text-underline-offset:3px;}`
      : '[data-ai-gate-restored]{text-decoration:underline dotted rgba(29,78,216,.8);text-underline-offset:3px;}';
    document.documentElement.appendChild(style);

    let timer = null;
    new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        restoreIn(document.body);
        checkProtection();
      }, 300);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    setInterval(checkProtection, 1000); // 입력창이 사라지면 3초 안에 경고 (2주차 계획 FR-12)
  }

  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });

  log(`켜짐 · ${site.name}에서 글·파일 보내기를 감시합니다`);
}
