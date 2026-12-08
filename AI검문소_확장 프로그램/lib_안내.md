# lib 폴더 안내

이 저장소에는 우리 팀이 직접 작성한 코드(초안)만 올렸어요.
외부 라이브러리 폴더 `lib/`(파일 200개 이상)는 빼 두었기 때문에, 이대로는 크롬에 설치해도 사진 OCR·문서 검사가 동작하지 않아요.

| 빠진 폴더 | 들어 있던 것 | 쓰는 곳 |
| --- | --- | --- |
| lib/tesseract | Tesseract.js + 한국어·영어 글자 데이터 | 사진 OCR (offscreen/offscreen.js) |
| lib/pdfjs | pdf.js | PDF 읽기 (offscreen/doc-engine.js) |
| lib/pdf-lib | pdf-lib | PDF 다시 만들기 |
| lib/jszip | JSZip | Word·PPT·Excel·hwpx 처리 |

실제로 설치해서 써보려면 전체 프로젝트 `AI검문소_v0.4.zip`의 `lib/` 폴더를 이 폴더에 같이 넣으면 돼요.
