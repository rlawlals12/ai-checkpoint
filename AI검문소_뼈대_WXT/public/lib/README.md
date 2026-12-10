# public/lib

빌드할 때 **그대로 복사되는** 외부 라이브러리 파일을 두는 곳이에요. (사용자가 따로 받을 필요가 없도록 확장 안에 넣어요)

| 넣을 것 | 쓰는 곳 | 담당 |
| --- | --- | --- |
| `tesseract/` Tesseract.js + 한국어·영어 언어 데이터 (`kor`, `eng`) | 사진 OCR (entrypoints/offscreen) | B |
| `pdfjs/` · `pdf-lib/` · `jszip/` | 문서 처리 (W4) | B |

코드에서는 `chrome.runtime.getURL('lib/tesseract/…')`로 불러요. 인터넷(CDN)에서 받아오지 않아요.
