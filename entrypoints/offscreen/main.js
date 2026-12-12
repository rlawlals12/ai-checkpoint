/**
 * 오프스크린 문서 (화면에 보이지 않는 확장 전용 페이지)
 *  - src/ocr.js        : 사진 글자 읽기 (Tesseract.js, public/lib/tesseract/)
 *  - src/doc-engine.js : PDF·Word·PPT·Excel·hwpx 검사와 가리기
 * 두 파일 모두 불러오는 순간 백그라운드의 메시지를 받기 시작한다.
 * Tesseract·JSZip·pdf-lib는 index.html에서 public/lib/ 파일을 그대로 불러온다.
 */
import '../../src/ocr.js';
import '../../src/doc-engine.js';
