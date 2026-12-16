/**
 * 3) AI 답변 속 자리표시를 내 화면에서만 원래 값으로 보여주기
 * 글자(nodeValue)만 바꾸고 파란 밑줄(CSS Highlight)을 칠한다. 오른쪽 아래 안내(원문 보기 ⇄ 가림 보기)도 여기.
 * 자리표시 찾기·계산은 탐지기(D.planRestore)가 한다.
 */
import { AIGateDetector as D } from '../detector.js';

export function createRestoreView(ctx) {
  const { state } = ctx;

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

  return { restoreIn, canHighlight, HIGHLIGHT };
}
