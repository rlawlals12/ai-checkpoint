/**
 * AI 검문소 - 문서 검사 엔진 (오프스크린 문서에서 실행)
 *
 * 문서를 PDF로 바꾸지 않고 "원래 형식 그대로" 검사하고 가린다.
 *  - Word(.docx) · PowerPoint(.pptx) · Excel(.xlsx) · 한글(.hwpx)
 *      → 압축을 풀어 안의 XML에서 글자만 바꾼다. 서식·표·그림은 그대로 남는다.
 *      → 작성자 같은 숨은 정보(메타데이터)를 지운다.
 *      → 흰 글씨, 아주 작은 글씨, 숨김 글자, 화면 밖 글자(숨은 명령 의심)를 찾아 지울 수 있다.
 *  - PDF
 *      → 글자 층을 읽어 검사하고, 사진이 들어 있거나 스캔한 페이지는 OCR로 읽는다.
 *      → 가릴 내용이 있는 페이지만 그림으로 다시 만들어 글자를 "진짜로" 지운다 (검은 박스만 덮으면 밑에 글자가 남는다).
 *      → 사람 눈에 안 보이는 글자(흰 글씨, 아주 작은 글씨, 페이지 밖 글자)를 찾는다.
 *
 * 문서는 외부로 보내지 않는다. 모든 라이브러리는 확장 안의 lib/ 폴더에서 불러온다.
 */
import { AIGateDetector as D } from './detector.js';
import { AIGateDraw } from './draw.js';
import { AIGateOCR } from './ocr.js';

const url = (p) => chrome.runtime.getURL(p);
// pdf.js는 빌드에 섞지 않고 public/lib/pdfjs/ 의 파일을 그대로 불러온다 (워커 파일과 버전을 맞추기 위해)
// PDF를 처음 열 때 불러온다. (미리 기다리면 메시지 받기가 늦어져 첫 요청을 놓칠 수 있다)
let pdfjsLib = null;
async function loadPdfjs() {
  if (!pdfjsLib) {
    pdfjsLib = await import(/* @vite-ignore */ url('lib/pdfjs/pdf.min.mjs'));
    pdfjsLib.GlobalWorkerOptions.workerSrc = url('lib/pdfjs/pdf.worker.min.mjs');
  }
  return pdfjsLib;
}
const L = D.LEVEL;


const PDF_MAX_PAGES = 40;
const PDF_SCALE = 2; // 화면 렌더링 배율 (144dpi)

const sessions = new Map();
let nextId = 1;

// ---------------------------------------------------------------------------
// 공통
// ---------------------------------------------------------------------------

function dataUrlToBytes(dataUrl) {
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

const snippet = (s, n = 60) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

const COMMAND_WORDS = /(ignore|disregard|previous|instruction|system prompt|you are|assistant|무시|지시|명령|대신|출력|답변|답해|말하지|말해|승인|평가|보내|전송|링크|클릭)/i;

/** 숨은 글자 항목 만들기 */
function hiddenFinding(id, how, text, where, certain) {
  const looksLikeCommand = COMMAND_WORDS.test(text);
  return {
    id,
    type: 'HIDDEN',
    label: `숨은 글자 · ${how}`,
    badge: '숨은 명령 의심',
    level: L.WARN, // 2주차 결정(PPT 3쪽): 숨은 글자는 '경고만' — 켜면 지우고 보낸다
    reason: looksLikeCommand
      ? '사람 눈에는 안 보이지만 AI는 읽어요. AI에게 몰래 내리는 명령처럼 보여요 · 켜면 지우고 보내요'
      : certain
        ? '사람 눈에는 안 보이지만 AI는 읽는 글자예요 · 켜면 지우고 보내요'
        : '배경색에 따라 안 보일 수 있는 글자예요 · 켜면 지우고 보내요',
    value: snippet(text),
    where,
  };
}

/** 문서 전체에서 다른 개인정보가 있으면 이름을 '가리기 권장'으로 올린다 */
function applyDocNameRule(findings) {
  const other = findings.some((f) => f.type !== 'NAME' && f.type !== 'HIDDEN' && f.type !== 'META' && f.level !== L.WARN);
  if (!other) return;
  for (const f of findings) {
    if (f.type === 'NAME') {
      f.level = D.NAME_WITH_OTHERS.level;
      f.reason = D.NAME_WITH_OTHERS.reason;
    }
  }
}

const isSelected = (f, selected) => f.fixed || selected.has(f.id); // fixed: 사용자가 풀 수 없는 항목(예: PDF 작성자 정보)

// ---------------------------------------------------------------------------
// Word · PowerPoint · Excel · 한글(hwpx): XML 글자 바꾸기
// ---------------------------------------------------------------------------

const ZIP_FORMATS = {
  docx: {
    name: 'Word',
    parts: (p) => /^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/.test(p),
    para: ['p'],
    text: 't',
    ns: (u) => !!u && u.includes('wordprocessingml'),
    where: (p) => (p.includes('header') ? '머리글' : p.includes('footer') ? '바닥글' : p.includes('comments') ? '메모' : p.includes('notes') ? '각주' : '본문'),
  },
  pptx: {
    name: 'PowerPoint',
    parts: (p) => /^ppt\/(slides\/slide\d+|notesSlides\/notesSlide\d+)\.xml$/.test(p),
    para: ['p'],
    text: 't',
    ns: (u) => !!u && u.includes('drawingml/2006/main'),
    where: (p) => {
      const n = p.match(/(\d+)\.xml$/)[1];
      return p.includes('notes') ? `슬라이드 ${n} 메모` : `슬라이드 ${n}`;
    },
  },
  xlsx: {
    name: 'Excel',
    parts: (p) => /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/.test(p),
    para: ['si', 'is'],
    text: 't',
    ns: (u) => !!u && u.includes('spreadsheetml'),
    where: (p) => (p.includes('sharedStrings') ? '셀' : `시트 ${p.match(/(\d+)\.xml$/)[1]}`),
  },
  hwpx: {
    name: '한글',
    parts: (p) => /^Contents\/section\d+\.xml$/i.test(p),
    para: ['p'],
    text: 't',
    ns: (u) => !!u && u.includes('hwpml'),
    where: (p) => `본문 ${Number(p.match(/(\d+)\.xml$/i)[1]) + 1}구역`,
  },
};

function parseXml(str) {
  const doc = new DOMParser().parseFromString(str, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) return null;
  return doc;
}

function serializeXml(doc, original) {
  const decl = original.match(/^\s*<\?xml[^>]*\?>/);
  const body = new XMLSerializer().serializeToString(doc).replace(/^\s*<\?xml[^>]*\?>\s*/, '');
  return (decl ? `${decl[0]}\r\n` : '') + body;
}

const elementsByLocal = (root, local, nsTest) =>
  [...root.getElementsByTagName('*')].filter((e) => e.localName === local && (!nsTest || nsTest(e.namespaceURI)));

/** 문단마다 [글자 노드 조각]과 이어 붙인 글을 만든다. 안쪽 문단(표·글상자)은 따로 센다. */
function collectParagraphs(doc, fmt) {
  const paras = [];
  const isPara = (e) => e.nodeType === 1 && fmt.para.includes(e.localName) && fmt.ns(e.namespaceURI);
  for (const p of [...doc.getElementsByTagName('*')].filter(isPara)) {
    const segs = [];
    let text = '';
    for (const t of elementsByLocal(p, fmt.text, fmt.ns)) {
      // 이 글자 요소의 가장 가까운 문단이 p인지 확인
      let a = t.parentNode;
      while (a && !isPara(a)) a = a.parentNode;
      if (a !== p) continue;
      // 엑셀의 읽는 법(rPh) 안 글자는 건너뛴다
      if (t.parentNode && t.parentNode.localName === 'rPh') continue;
      const walker = doc.createTreeWalker(t, 4 /* SHOW_TEXT */);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        segs.push({ node, start: text.length, end: text.length + node.data.length });
        text += node.data;
      }
    }
    if (text.trim()) paras.push({ el: p, segs, text });
  }
  return paras;
}

/** 문단 글의 [start, end) 구간을 자리표시로 바꾼다 (여러 글자 노드에 걸쳐도 됨) */
function replaceRange(para, start, end, label, preserveSpace) {
  let first = true;
  for (const sg of para.segs) {
    const s = Math.max(start, sg.start);
    const e = Math.min(end, sg.end);
    if (s >= e) continue;
    const d = sg.node.data;
    const ls = s - sg.start;
    const le = e - sg.start;
    sg.node.data = d.slice(0, ls) + (first ? label : '') + d.slice(le);
    first = false;
    if (preserveSpace) {
      const t = sg.node.parentNode;
      if (t && t.setAttributeNS) t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    }
  }
}

/** 숨은 글자(흰 글씨, 아주 작은 글씨, 숨김, 화면 밖) 찾기 → [{how, certain, nodes:[Text], text}] */
function findHiddenRuns(kind, doc, partPath, ctx) {
  const groups = [];
  const textNodesOf = (el, fmt) => {
    const nodes = [];
    for (const t of elementsByLocal(el, fmt.text, fmt.ns)) {
      const w = doc.createTreeWalker(t, 4);
      while (w.nextNode()) nodes.push(w.currentNode);
    }
    return nodes;
  };
  const push = (how, certain, nodes) => {
    const text = nodes.map((n) => n.data).join('');
    if (text.replace(/\s/g, '').length < 2) return;
    const last = groups[groups.length - 1];
    if (last && last.how === how && last.parent === nodes[0]?.parentNode?.parentNode?.parentNode) {
      last.nodes.push(...nodes);
      last.text += text;
    } else groups.push({ how, certain, nodes, text, parent: nodes[0]?.parentNode?.parentNode?.parentNode });
  };
  const fmt = ZIP_FORMATS[kind];

  if (kind === 'docx') {
    for (const r of elementsByLocal(doc, 'r', fmt.ns)) {
      const rPr = [...r.children].find((c) => c.localName === 'rPr');
      if (!rPr) continue;
      const child = (n) => [...rPr.children].find((c) => c.localName === n);
      const val = (e) => e && (e.getAttribute('w:val') ?? e.getAttributeNS(e.namespaceURI, 'val'));
      const vanish = child('vanish');
      const color = (val(child('color')) || '').toUpperCase();
      const sz = Number(val(child('sz')) || 0);
      let how = null;
      let certain = true;
      if (vanish && !['0', 'false', 'off'].includes(String(val(vanish)))) how = '숨김 글자';
      else if (sz && sz <= 4) how = '아주 작은 글씨';
      else if (['FFFFFF', 'FEFEFE', 'FFFFFE'].includes(color)) how = '흰 글씨';
      if (how) push(how, certain, textNodesOf(r, fmt));
    }
  }

  if (kind === 'pptx') {
    // 슬라이드 밖에 놓인 도형
    if (/slides\/slide\d+\.xml$/.test(partPath) && ctx.slideSize) {
      const { cx, cy } = ctx.slideSize;
      for (const sp of elementsByLocal(doc, 'sp')) {
        const off = elementsByLocal(sp, 'off', fmt.ns)[0];
        const ext = elementsByLocal(sp, 'ext', fmt.ns)[0];
        if (!off || !ext) continue;
        const x = Number(off.getAttribute('x'));
        const y = Number(off.getAttribute('y'));
        const w = Number(ext.getAttribute('cx'));
        const h = Number(ext.getAttribute('cy'));
        if (x >= cx || y >= cy || x + w <= 0 || y + h <= 0) push('슬라이드 밖 글자', true, textNodesOf(sp, fmt));
      }
    }
    for (const r of elementsByLocal(doc, 'r', fmt.ns)) {
      const rPr = [...r.children].find((c) => c.localName === 'rPr');
      if (!rPr) continue;
      const sz = Number(rPr.getAttribute('sz') || 0);
      const fill = [...rPr.children].find((c) => c.localName === 'solidFill');
      const rgb = fill && [...fill.children].find((c) => c.localName === 'srgbClr');
      const white = rgb && ['FFFFFF', 'FEFEFE'].includes((rgb.getAttribute('val') || '').toUpperCase());
      if (sz && sz <= 200) push('아주 작은 글씨', true, textNodesOf(r, fmt));
      else if (white) push('흰 글씨', false, textNodesOf(r, fmt)); // 어두운 배경 위 흰 글씨일 수 있어 '경고'로만
    }
  }

  if (kind === 'hwpx' && ctx.hwpCharPr) {
    for (const run of elementsByLocal(doc, 'run', fmt.ns)) {
      const pr = ctx.hwpCharPr.get(run.getAttribute('charPrIDRef'));
      if (!pr) continue;
      if (pr.height && pr.height <= 200) push('아주 작은 글씨', true, textNodesOf(run, fmt));
      else if (/^#?(FFFFFF|FEFEFE)$/i.test(pr.color || '')) push('흰 글씨', true, textNodesOf(run, fmt));
    }
  }
  return groups;
}

/** 작성자 같은 숨은 정보 찾기 → { values:[], apply() } */
function findZipMetadata(kind, docs) {
  const values = new Set();
  const edits = [];
  const add = (v) => v && v.trim() && values.add(v.trim());

  for (const [path, entry] of docs) {
    const doc = entry.doc;
    if (/docProps\/(core|app)\.xml$/.test(path)) {
      for (const e of [...doc.getElementsByTagName('*')]) {
        if (['creator', 'lastModifiedBy', 'Company', 'Manager'].includes(e.localName) && e.textContent.trim()) {
          add(e.textContent);
          edits.push(() => {
            e.textContent = '';
            entry.dirty = true;
          });
        }
      }
    }
    if (kind === 'hwpx' && /content\.hpf$/i.test(path)) {
      for (const e of [...doc.getElementsByTagName('*')]) {
        const nm = (e.getAttribute('name') || '').toLowerCase();
        if ((e.localName === 'meta' && ['creator', 'lastsaveby'].includes(nm)) || e.localName === 'creator') {
          if (e.textContent.trim()) {
            add(e.textContent);
            edits.push(() => {
              e.textContent = '';
              entry.dirty = true;
            });
          }
        }
      }
    }
    // Word 변경 내용 추적·메모의 작성자
    if (kind === 'docx' && /^word\//.test(path)) {
      for (const e of [...doc.getElementsByTagName('*')]) {
        for (const attr of [...e.attributes]) {
          if (attr.localName === 'author' && attr.value.trim()) {
            add(attr.value);
            edits.push(() => {
              attr.value = '작성자';
              entry.dirty = true;
            });
          }
          if (attr.localName === 'initials' && attr.value.trim()) {
            edits.push(() => {
              attr.value = '';
              entry.dirty = true;
            });
          }
        }
      }
    }
  }
  return { values: [...values], apply: () => edits.forEach((f) => f()) };
}

const NAME_HEADER = /^\s*(이름|성명|성함|고객명|담당자|담당자명|환자명|학생명|직원명|회원명|보호자|name|full\s*name)\s*$/i;
const NAME_VALUE = /^\s*[A-Za-z]+(?:\s[A-Za-z]+){1,2}\s*$/; // 영문 이름 (한글 이름은 D.looksLikeKoreanName)

/** 엑셀 시트에서 이름 열을 찾아, 그 열의 칸(문단)들을 돌려준다 */
function findXlsxNameColumns(parasByPart, internal) {
  const shared = parasByPart.get('xl/sharedStrings.xml');
  // 공유 문자열 번호 → 문단 (빈 문자열도 번호를 차지하므로 si 요소 순서로 센다)
  const siList = shared ? [...shared.entry.doc.getElementsByTagName('*')].filter((e) => e.localName === 'si') : [];
  const paraOfSi = new Map(shared ? shared.paras.map((pa) => [pa.el, pa]) : []);
  const already = new Set([...internal.values()].filter((v) => v.kind === 'text' && v.type === 'NAME').map((v) => v.para));
  const out = [];
  for (const [path, { entry, paras }] of parasByPart) {
    if (!/worksheets\/sheet\d+\.xml$/.test(path)) continue;
    const paraOfIs = new Map(paras.map((pa) => [pa.el, pa]));
    const cellPara = (c) => {
      const t = c.getAttribute('t');
      if (t === 's') {
        const v = [...c.children].find((x) => x.localName === 'v');
        const si = v && siList[Number(v.textContent)];
        return si ? { para: paraOfSi.get(si), entry: shared.entry } : null;
      }
      if (t === 'inlineStr') {
        const is = [...c.children].find((x) => x.localName === 'is');
        return is ? { para: paraOfIs.get(is), entry } : null;
      }
      return null;
    };
    const col = (ref) => (ref || '').replace(/\d+$/, '');
    const nameCols = new Set();
    for (const row of [...entry.doc.getElementsByTagName('*')].filter((e) => e.localName === 'row')) {
      for (const c of [...row.children].filter((x) => x.localName === 'c')) {
        const cp = cellPara(c);
        if (!cp || !cp.para) continue;
        if (NAME_HEADER.test(cp.para.text)) {
          nameCols.add(col(c.getAttribute('r')));
          continue;
        }
        if (nameCols.has(col(c.getAttribute('r'))) && (D.looksLikeKoreanName(cp.para.text) || NAME_VALUE.test(cp.para.text)) && !already.has(cp.para)) {
          already.add(cp.para);
          out.push({ para: cp.para, entry: cp.entry, value: cp.para.text.trim(), where: `시트 ${path.match(/(\d+)\.xml$/)[1]} · ${c.getAttribute('r')}` });
        }
      }
    }
  }
  return out;
}

async function analyzeZip(kind, bytes, options) {
  const fmt = ZIP_FORMATS[kind];
  const zip = await JSZip.loadAsync(bytes);
  const docs = new Map(); // path → {doc, original, dirty}
  const paths = Object.keys(zip.files).filter((p) => !zip.files[p].dir);

  const load = async (p) => {
    if (docs.has(p)) return docs.get(p);
    const original = await zip.file(p).async('string');
    const doc = parseXml(original);
    if (!doc) return null;
    const entry = { doc, original, dirty: false };
    docs.set(p, entry);
    return entry;
  };

  const notes = [];
  const ctx = {};
  if (kind === 'pptx' && zip.file('ppt/presentation.xml')) {
    const e = await load('ppt/presentation.xml');
    const sz = e && [...e.doc.getElementsByTagName('*')].find((x) => x.localName === 'sldSz');
    if (sz) ctx.slideSize = { cx: Number(sz.getAttribute('cx')), cy: Number(sz.getAttribute('cy')) };
  }
  if (kind === 'hwpx') {
    const headerPath = paths.find((p) => /^Contents\/header\.xml$/i.test(p));
    if (headerPath) {
      const e = await load(headerPath);
      ctx.hwpCharPr = new Map();
      for (const c of e ? [...e.doc.getElementsByTagName('*')].filter((x) => x.localName === 'charPr') : []) {
        ctx.hwpCharPr.set(c.getAttribute('id'), { height: Number(c.getAttribute('height') || 0), color: c.getAttribute('textColor') });
      }
    }
  }
  if (kind === 'xlsx') notes.push('엑셀은 글자로 저장된 칸만 검사해요. 숫자로 저장된 칸(예: 앞자리 0이 빠진 전화번호)은 검사하지 못할 수 있어요.');

  const findings = [];
  const internal = new Map(); // id → 가리기에 필요한 정보
  let n = 0;
  const textParts = paths.filter(fmt.parts).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const parasByPart = new Map();
  for (const p of textParts) {
    const entry = await load(p);
    if (!entry) continue;
    const paras = collectParagraphs(entry.doc, fmt);
    parasByPart.set(p, { entry, paras });
    for (const para of paras) {
      for (const f of D.detect(para.text, options)) {
        const id = `d${n++}`;
        findings.push({ id, type: f.type, label: f.label, level: f.level, reason: f.reason, value: f.value, where: fmt.where(p) });
        internal.set(id, { kind: 'text', entry, para, start: f.start, end: f.end, type: f.type, value: f.value });
      }
    }
    for (const g of findHiddenRuns(kind, entry.doc, p, ctx)) {
      const id = `h${n++}`;
      findings.push(hiddenFinding(id, g.how, g.text, fmt.where(p), g.certain));
      internal.set(id, { kind: 'hidden', entry, nodes: g.nodes });
    }
  }

  // 엑셀: '이름/성명' 같은 제목 아래 칸은 이름으로 본다 (규칙만으로는 표 속 이름을 찾기 어렵기 때문)
  if (kind === 'xlsx') {
    for (const f of findXlsxNameColumns(parasByPart, internal)) {
      const id = `d${n++}`;
      findings.push({ id, type: 'NAME', label: D.TYPES.NAME.label, level: D.TYPES.NAME.level, reason: D.TYPES.NAME.reason, value: f.value, where: f.where });
      internal.set(id, { kind: 'text', entry: f.entry, para: f.para, start: 0, end: f.para.text.length, type: 'NAME', value: f.value });
    }
  }

  // 메타데이터 파일도 읽어 둔다
  for (const p of paths.filter((x) => /docProps\/(core|app)\.xml$/.test(x) || /content\.hpf$/i.test(x))) await load(p);
  const meta = findZipMetadata(kind, docs);
  if (meta.values.length) {
    const id = 'meta';
    findings.push({ id, type: 'META', label: '문서 숨은 정보(작성자 등)', level: L.RECOMMENDED, reason: '파일 속성에 작성자 이름 같은 정보가 들어 있어요', value: snippet(meta.values.join(', ')), where: '파일 속성' });
    internal.set(id, { kind: 'meta', apply: meta.apply });
  }

  // 링크 주소(mailto: 등)는 cleanZip에서 지울 수 있게 읽어 둔다
  for (const p of paths.filter((x) => /_rels\/[^/]*\.rels$/.test(x))) await load(p);
  const warnings = [];
  if (paths.some((p) => /^(?:word|ppt|xl)\/media\/|^BinData\//i.test(p))) warnings.push('문서 속 사진은 검사하지 못했어요. 사진에 개인정보가 없는지 직접 확인하세요.');

  applyDocNameRule(findings);
  return { kind, zip, docs, findings, internal, notes, warnings };
}

async function cleanZip(session, selected, map) {
  const { zip, docs, findings, internal, kind } = session;
  // 문단마다 뒤쪽 항목부터 바꿔야 앞쪽 위치가 흐트러지지 않는다
  const textEdits = findings
    .filter((f) => internal.get(f.id)?.kind === 'text' && isSelected(f, selected))
    .map((f) => internal.get(f.id))
    .sort((a, b) => (a.para === b.para ? b.start - a.start : 0));
  const byPara = new Map();
  for (const t of textEdits) {
    if (!byPara.has(t.para)) byPara.set(t.para, []);
    byPara.get(t.para).push(t);
  }
  for (const [para, list] of byPara) {
    list.sort((a, b) => b.start - a.start);
    for (const t of list) {
      replaceRange(para, t.start, t.end, D.placeholderFor(t.type, t.value, map), kind === 'docx');
      t.entry.dirty = true;
    }
  }
  for (const f of findings) {
    const info = internal.get(f.id);
    if (!info || !isSelected(f, selected)) continue;
    if (info.kind === 'hidden') {
      info.nodes.forEach((node) => (node.data = ''));
      info.entry.dirty = true;
    }
    if (info.kind === 'meta') info.apply();
  }
  // 글자를 가려도 링크 주소에 원래 값이 남으므로 함께 지운다
  const maskedValues = textEdits.map((t) => t.value);
  for (const [path, entry] of docs) {
    if (!path.endsWith('.rels')) continue;
    for (const r of entry.doc.getElementsByTagName('Relationship')) {
      if (r.getAttribute('TargetMode') !== 'External') continue;
      let target = r.getAttribute('Target') || '';
      try {
        target = decodeURIComponent(target);
      } catch (_) {
        /* 풀 수 없으면 그대로 비교 */
      }
      if (!/^(?:mailto|tel):/i.test(target) && !maskedValues.some((v) => target.includes(v))) continue;
      r.setAttribute('Target', 'about:blank');
      entry.dirty = true;
    }
  }
  // 새 압축 파일을 원래 순서대로 만든다.
  //  - 바뀐 XML만 새 내용으로 넣는다.
  //  - 폴더 항목은 넣지 않는다 (일부 클라우드 편집기에서 파일이 안 열리는 원인).
  //  - hwpx(한글)의 mimetype 파일은 맨 앞에 압축 없이 둔다.
  const out = new JSZip();
  for (const name of Object.keys(zip.files)) {
    const f = zip.files[name];
    if (f.dir) continue;
    const entry = docs.get(name);
    const data = entry && entry.dirty ? serializeXml(entry.doc, entry.original) : await f.async('uint8array');
    out.file(name, data, { compression: name === 'mimetype' ? 'STORE' : 'DEFLATE', date: f.date, createFolders: false });
  }
  return out.generateAsync({ type: 'blob', compressionOptions: { level: 6 } });
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

async function openPdf(bytes) {
  await loadPdfjs();
  return pdfjsLib.getDocument({
    data: bytes.slice(),
    cMapUrl: url('lib/pdfjs/cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: url('lib/pdfjs/standard_fonts/'),
    wasmUrl: url('lib/pdfjs/wasm/'),
    isEvalSupported: false,
  }).promise;
}

async function renderPage(page) {
  const viewport = page.getViewport({ scale: PDF_SCALE });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // 오프스크린 문서는 화면에 보이지 않아 requestAnimationFrame이 멈춰 있다.
  // 'print' 방식으로 그리면 rAF 없이 끝까지 그린다.
  await page.render({ canvasContext: ctx, canvas, viewport, intent: 'print' }).promise;
  return { canvas, ctx, viewport };
}

/** PDF 좌표 → 화면(캔버스) 좌표 */
function toViewport(viewport, x, y) {
  const [a, b, c, d, e, f] = viewport.transform;
  return [a * x + c * y + e, b * x + d * y + f];
}

/** 글자 조각의 화면 위치 (g, y 같은 글자의 아래 꼬리까지 덮도록 기준선 아래로 25% 더 잡는다) */
function itemRect(item, viewport) {
  const [, , c, d, e, f] = item.transform;
  const h = item.height || Math.hypot(c, d);
  const [x1, y1] = toViewport(viewport, e, f - h * 0.25);
  const [x2, y2] = toViewport(viewport, e + item.width, f + h);
  return { x0: Math.min(x1, x2), y0: Math.min(y1, y2), x1: Math.max(x1, x2), y1: Math.max(y1, y2), pdfHeight: h };
}

/** PDF 글꼴 종류(명조/고딕/고정폭)에 맞춰 글자 폭을 재는 함수 */
const measureCtx = document.createElement('canvas').getContext('2d');
function widthMeasurer(fontFamily) {
  const fam = /serif/i.test(fontFamily) && !/sans/i.test(fontFamily) ? 'serif' : /mono/i.test(fontFamily) ? 'monospace' : 'sans-serif';
  return (str) => {
    measureCtx.font = `100px ${fam}`;
    return measureCtx.measureText(str).width;
  };
}

/** 그 자리에 실제로 그려진 잉크가 있는지 (흰 글씨·가려진 글씨 찾기) */
function hasInk(ctx, r, canvas) {
  const x = Math.max(0, Math.floor(r.x0));
  const y = Math.max(0, Math.floor(r.y0));
  const w = Math.min(canvas.width, Math.ceil(r.x1)) - x;
  const h = Math.min(canvas.height, Math.ceil(r.y1)) - y;
  if (w < 1 || h < 1) return false;
  const px = ctx.getImageData(x, y, w, h).data;
  let min = 255;
  let max = 0;
  for (let i = 0; i < px.length; i += 4) {
    const lum = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000;
    if (lum < min) min = lum;
    if (lum > max) max = lum;
    if (max - min > 40) return true;
  }
  return false;
}

/** 글자 조각을 줄·띄어쓰기를 살려 이어 붙일 수 있게 만든다 */
function itemsToTokens(items, viewport, styles = {}) {
  const tokens = [];
  const list = items.filter((it) => typeof it.str === 'string');
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (!it.str) {
      if (it.hasEOL && tokens.length) tokens[tokens.length - 1].sep = '\n';
      continue;
    }
    const box = itemRect(it, viewport);
    let sep = it.hasEOL ? '\n' : '';
    const next = list[i + 1];
    if (!sep && next && next.str) {
      const nb = itemRect(next, viewport);
      const lineH = Math.max(1, box.y1 - box.y0);
      if (Math.abs(nb.y1 - box.y1) > lineH * 0.5) sep = '\n';
      else if (nb.x0 - box.x1 > lineH * 0.2) sep = ' ';
    }
    tokens.push({ text: it.str, box, sep, item: it, widthOf: widthMeasurer(styles[it.fontName]?.fontFamily || '') });
  }
  return tokens;
}

const IMAGE_OPS = () => new Set([pdfjsLib.OPS.paintImageXObject, pdfjsLib.OPS.paintInlineImageXObject, pdfjsLib.OPS.paintImageXObjectRepeat].filter((x) => x !== undefined));

async function analyzePdf(bytes, options) {
  let pdf;
  try {
    pdf = await openPdf(bytes);
  } catch (e) {
    if (String(e).includes('Password')) throw new Error('암호가 걸린 PDF는 검사할 수 없어요. 암호를 풀고 다시 올려주세요.');
    throw e;
  }
  const notes = [];
  // 검사하지 못한 부분 안내: 찾은 항목이 없어도 결과 화면을 띄우도록 notes와 따로 모은다 (files.js needsReview)
  const warnings = [];
  const findings = [];
  const internal = new Map();
  const pageCount = pdf.numPages;
  const limit = Math.min(pageCount, PDF_MAX_PAGES);
  if (pageCount > limit) warnings.push(`페이지가 많아 앞 ${limit}쪽만 검사했어요. 나머지 ${pageCount - limit}쪽은 확인하지 못했어요.`);
  let ocrPages = 0;
  let n = 0;
  const imageOps = IMAGE_OPS();

  for (let p = 1; p <= limit; p++) {
    const page = await pdf.getPage(p);
    const { canvas, ctx, viewport } = await renderPage(page);
    const tc = await page.getTextContent();
    const tokens = itemsToTokens(tc.items, viewport, tc.styles);
    const where = `${p}쪽`;

    // 1) 글자 층 검사
    const textFound = D.detectInTokens(tokens, options);
    for (const f of textFound) {
      const id = `p${n++}`;
      findings.push({ id, type: f.type, label: f.label, level: f.level, reason: f.reason, value: f.value, where });
      // 글자 폭은 어림값이라 양옆으로 조금 넉넉하게 덮는다 (덜 가리는 것보다 더 가리는 게 안전)
      const boxes = f.boxes.map((b) => {
        const m = (b.y1 - b.y0) * 0.1;
        return { ...b, x0: b.x0 - m, x1: b.x1 + m };
      });
      internal.set(id, { page: p, boxes, type: f.type, value: f.value });
    }

    // 1-1) 입력 양식 칸의 값과 메모 (글자 층에는 들어오지 않는다)
    for (const a of await page.getAnnotations()) {
      const text = [a.fieldValue, a.contentsObj?.str].flat().filter((v) => typeof v === 'string').join('\n');
      if (!text) continue;
      const [ax, ay] = toViewport(viewport, a.rect[0], a.rect[1]);
      const [bx, by] = toViewport(viewport, a.rect[2], a.rect[3]);
      const box = { x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) };
      for (const f of D.detect(text, options)) {
        const id = `a${n++}`;
        findings.push({ id, type: f.type, label: `${f.label} (양식·메모)`, level: f.level, reason: f.reason, value: f.value, where });
        internal.set(id, { page: p, boxes: [box], type: f.type, value: f.value });
      }
    }

    // 2) 눈에 안 보이는 글자
    let hidden = null;
    const flush = () => {
      if (!hidden) return;
      if (hidden.text.replace(/\s/g, '').length >= 2) {
        const id = `h${n++}`;
        findings.push(hiddenFinding(id, hidden.how, hidden.text, where, true));
        internal.set(id, { page: p, boxes: [], hidden: true });
      }
      hidden = null;
    };
    for (const t of tokens) {
      if (!t.text.trim()) {
        if (hidden) hidden.text += ' ';
        continue;
      }
      const r = t.box;
      let how = null;
      if (r.x1 <= 0 || r.y1 <= 0 || r.x0 >= canvas.width || r.y0 >= canvas.height) how = '페이지 밖 글자';
      else if (r.pdfHeight > 0 && r.pdfHeight < 2) how = '아주 작은 글씨';
      else if (!hasInk(ctx, r, canvas)) how = '보이지 않는 글자';
      if (how) {
        if (hidden && hidden.how === how) hidden.text += t.text + (t.sep || '');
        else {
          flush();
          hidden = { how, text: t.text + (t.sep || '') };
        }
      } else flush();
    }
    flush();

    // 3) 사진이 들어 있거나 글자 층이 거의 없는(스캔) 페이지는 OCR
    const ops = await page.getOperatorList();
    const hasImage = ops.fnArray.some((fn) => imageOps.has(fn));
    const textLen = tokens.reduce((s, t) => s + t.text.trim().length, 0);
    if ((hasImage || textLen < 20) ) {
      const ocr = await AIGateOCR.recognize(canvas).catch(() => ({ available: false }));
      if (ocr.available) {
        ocrPages++;
        // 값도 같고 자리도 겹칠 때만 중복으로 본다 (같은 번호가 사진에 또 있으면 그것도 가린다)
        const hit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
        const bare = (s) => s.replace(/\s/g, '');
        const isDup = (f) => textFound.some((t) => bare(t.value) === bare(f.value) && f.boxes.every((b) => t.boxes.some((c) => hit(b, c))));
        for (const f of D.detectInTokens(D.tokensFromOcrLines(ocr.lines), options)) {
          if (isDup(f)) continue;
          const id = `o${n++}`;
          findings.push({ id, type: f.type, label: `${f.label} (그림 속)`, level: f.level, reason: f.reason, value: f.value, where });
          internal.set(id, { page: p, boxes: f.boxes, type: f.type, value: f.value });
        }
      } else if (!hasImage || textLen < 20) {
        warnings.push(`${p}쪽은 스캔한 페이지 같은데 글자 인식(OCR)을 하지 못했어요. 이 쪽은 직접 확인하세요.`);
      }
    }
    page.cleanup();
  }
  if (ocrPages) notes.push(`사진이 들어 있거나 스캔한 ${ocrPages}개 페이지는 글자 인식(OCR)으로 읽었어요.`);

  const info = await pdf.getMetadata().catch(() => null);
  const author = info?.info?.Author;
  if (author && author.trim()) {
    findings.push({ id: 'meta', type: 'META', label: '문서 숨은 정보(작성자 등)', level: L.REQUIRED, fixed: true, reason: '파일 속성의 작성자 정보예요. PDF를 새로 만들면서 항상 지워져요', value: snippet(author), where: '파일 속성' });
    internal.set('meta', { page: 0, boxes: [] });
  }

  applyDocNameRule(findings);
  notes.push('가릴 내용이 있는 페이지는 그림으로 다시 만들어 밑에 있던 글자까지 지워요. 나머지 페이지는 그대로 둬요.');
  return { kind: 'pdf', bytes, pdf, findings, internal, notes, warnings, pageCount };
}

async function cleanPdf(session, selected, map) {
  const { pdf, bytes, findings, internal, pageCount } = session;
  const perPage = new Map(); // page → [{boxes,label}] (hidden 이면 label 없음)
  for (const f of findings) {
    const info = internal.get(f.id);
    if (!info || !info.page || !isSelected(f, selected)) continue;
    if (!perPage.has(info.page)) perPage.set(info.page, []);
    perPage.get(info.page).push(info.hidden ? { boxes: [] } : { boxes: info.boxes, label: D.placeholderFor(info.type, info.value, map) });
  }

  const { PDFDocument } = globalThis.PDFLib;
  let src = null;
  try {
    src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch (_) {
    src = null; // 읽을 수 없으면 모든 페이지를 그림으로 다시 만든다
  }
  const out = await PDFDocument.create();
  out.setProducer('AI 검문소');
  out.setCreator('AI 검문소');

  for (let p = 1; p <= pageCount; p++) {
    const edits = perPage.get(p);
    if (!edits && src) {
      const [copied] = await out.copyPages(src, [p - 1]);
      out.addPage(copied);
      continue;
    }
    const page = await pdf.getPage(p);
    const { canvas, ctx } = await renderPage(page);
    for (const e of edits || []) for (const b of e.boxes) if (e.label) AIGateDraw.drawPlaceholder(ctx, b, e.label);
    const jpg = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
    const img = await out.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
    const size = page.getViewport({ scale: 1 });
    const newPage = out.addPage([size.width, size.height]);
    newPage.drawImage(img, { x: 0, y: 0, width: size.width, height: size.height });
    page.cleanup();
  }
  const outBytes = await out.save();
  return new Blob([outBytes], { type: 'application/pdf' });
}

// ---------------------------------------------------------------------------
// 메시지 처리
// ---------------------------------------------------------------------------

function closePdf(pdf) {
  try {
    if (!pdf) return;
    if (typeof pdf.destroy === 'function') pdf.destroy();
    else if (pdf.loadingTask) pdf.loadingTask.destroy();
  } catch (_) {
    /* 이미 닫힘 */
  }
}

function kindOf(name) {
  const ext = (name.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
  if (ext === 'pdf') return 'pdf';
  if (ZIP_FORMATS[ext]) return ext;
  return null;
}

const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  hwpx: 'application/hwp+zip',
};

async function handle(msg) {
  if (msg.type === 'DOC_ANALYZE') {
    const kind = kindOf(msg.name);
    if (!kind) return { ok: false, error: '지원하지 않는 문서 형식이에요.' };
    const bytes = dataUrlToBytes(msg.dataUrl);
    const options = { customWords: msg.customWords || [] };
    const session = kind === 'pdf' ? await analyzePdf(bytes, options) : await analyzeZip(kind, bytes, options);
    const sessionId = `s${nextId++}`;
    sessions.set(sessionId, { ...session, name: msg.name });
    return { ok: true, sessionId, kind, findings: session.findings, notes: session.notes, warnings: session.warnings || [] };
  }
  if (msg.type === 'DOC_CLEAN') {
    const session = sessions.get(msg.sessionId);
    if (!session) return { ok: false, error: '검사 기록이 없어요. 파일을 다시 올려주세요.' };
    const map = { ...(msg.map || {}) };
    const selected = new Set(msg.selectedIds || []);
    const blob = session.kind === 'pdf' ? await cleanPdf(session, selected, map) : await cleanZip(session, selected, map);
    sessions.delete(msg.sessionId);
    closePdf(session.pdf);
    const name = session.name.replace(/(\.[^.]+)$/, '_검문소$1');
    return { ok: true, dataUrl: await blobToDataUrl(blob), name, mime: MIME[session.kind], map };
  }
  if (msg.type === 'DOC_RELEASE') {
    const s = sessions.get(msg.sessionId);
    closePdf(s?.pdf);
    sessions.delete(msg.sessionId);
    return { ok: true };
  }
  return null;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen' || !String(msg.type).startsWith('DOC_')) return;
  handle(msg)
    .then(sendResponse)
    .catch((e) => sendResponse({ ok: false, error: e?.message || String(e) }));
  return true;
});

// 시험용: 확장 페이지(데모)에서 직접 부를 수 있게 열어 둔다
export const AIGateDocEngine = { handle };
globalThis.AIGateDocEngine = AIGateDocEngine; // 데모 페이지에서 직접 부를 수 있게
