/**
 * scripts/copy-ocr-assets.mjs — 담당: B
 * OCR 실행 파일·언어 데이터를 node_modules 에서 public/lib/tesseract/ 로 복사하는 도우미 스크립트.
 *
 * ■ 왜 필요한가요?
 *   tesseract.js 는 기본적으로 실행 파일과 언어 데이터를 인터넷(CDN)에서 내려받습니다.
 *   그러면 사용자 사진이 오가는 확장 프로그램이 외부 서버에 의존하게 되고, 보안 정책에도 막힙니다.
 *   그래서 필요한 파일을 확장 프로그램 안(public/lib/tesseract/)에 미리 넣어 두고 거기서 읽습니다.
 *   (public/ 안의 파일은 빌드할 때 확장 프로그램에 그대로 들어갑니다.)
 *
 * ■ 언제 실행하나요?
 *   처음 한 번, 그리고 tesseract.js 버전을 올렸을 때.
 *   public/lib 는 git 에 같이 올라가므로, 팀원은 git pull + npm install 만 하면 됩니다.
 *   npm install tesseract.js
 *   npm install -D @tesseract.js-data/kor @tesseract.js-data/eng
 *   npm run ocr:assets
 *
 * 만드는 것
 *   public/lib/tesseract/worker.min.js
 *   public/lib/tesseract/tesseract-core*.js (, .wasm)      ← 기기에 맞는 것을 tesseract.js가 고른다
 *   public/lib/tesseract/lang/kor.traineddata.gz, eng.traineddata.gz
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const nm = (...p) => path.join(root, 'node_modules', ...p);
const outDir = path.join(root, 'public', 'lib', 'tesseract');
const langDir = path.join(outDir, 'lang');
const LANGS = ['kor', 'eng'];

const fail = (msg) => {
  console.error(`\n[ocr:assets] 실패: ${msg}\n`);
  process.exit(1);
};
const size = (f) => `${(fs.statSync(f).size / 1024 / 1024).toFixed(1)} MB`;

/** 폴더 안(하위 폴더 포함)의 모든 파일 경로 */
function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  console.log(`  ✓ ${path.relative(root, to)}  (${size(to)})`);
}

// 1) 일꾼(worker) 파일: OCR 을 별도 스레드에서 돌리는 프로그램
const worker = nm('tesseract.js', 'dist', 'worker.min.js');
if (!fs.existsSync(worker)) {
  const dist = walk(nm('tesseract.js', 'dist')).map((f) => path.basename(f));
  fail(`node_modules/tesseract.js/dist/worker.min.js 가 없어요. npm install tesseract.js 를 했는지 확인하세요.\n  dist 안: ${dist.join(', ') || '(없음)'}`);
}
console.log('일꾼:');
copy(worker, path.join(outDir, 'worker.min.js'));

// 2) core 파일: OCR 엔진 본체(.wasm 은 빠른 실행용 파일). 컴퓨터마다 맞는 버전이 달라 여러 개를 다 복사 (이름이 tesseract-core 로 시작하는 .js / .wasm 전부)
const coreFiles = walk(nm('tesseract.js-core')).filter((f) => {
  const b = path.basename(f);
  return b.startsWith('tesseract-core') && (b.endsWith('.js') || b.endsWith('.wasm'));
});
if (!coreFiles.length) fail('node_modules/tesseract.js-core 에서 tesseract-core* 파일을 못 찾았어요.');
console.log('core:');
for (const f of coreFiles) copy(f, path.join(outDir, path.basename(f)));

// 3) 언어 데이터: 글자 모양을 배운 학습 파일. 한국어/영어 (가벼운 best_int 판을 우선 쓴다)
console.log('언어:');
for (const lang of LANGS) {
  const files = walk(nm('@tesseract.js-data', lang)).filter((f) => f.endsWith(`${lang}.traineddata.gz`));
  if (!files.length) {
    fail(`@tesseract.js-data/${lang} 가 없어요. npm install -D @tesseract.js-data/${lang} 를 먼저 하세요.`);
  }
  const best = files.find((f) => f.includes('best_int')) ?? files[0];
  copy(best, path.join(langDir, `${lang}.traineddata.gz`));
}

console.log('\n[ocr:assets] 완료. 이제 npm run dev 로 확인하세요.\n');