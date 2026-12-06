# AI 검문소
AI를 쓸 때 나가는 개인정보와 들어오는 위험을 검사하는 Chrome 확장 프로그램

## 핵심 원칙
- 모든 검사는 브라우저 안에서만 처리 (외부로 보내는 정보 0건)
- 원문·이미지를 저장하지 않음
- 최소 권한, 검사 실패 시 반드시 알림

## 주요 기능
- Must: 가로채기, 탐지, OCR·가림·GPS 제거, 3단계 판정, 검문 화면, 치환·복원, 보호 꺼짐 알림
- Should: Gemini, 문서(PDF·엑셀·Word·PPT·hwpx), 비밀키, 숨은 글자, 위험 명령, 확장 점검

## 기술 스택
Chrome 확장(Manifest V3) · JavaScript · WXT · tesseract.js · Canvas API · Vitest · Playwright

## 시작하기
1. Node.js LTS 설치
2. `git clone <레포 주소>` 후 `npm install`
3. `npm run dev`

## 폴더 구조
core/(탐지·판정) · media/image/ · media/document/ · adapters/ · ui/ · docs/

## 팀
| 이름 | 담당 |
|---|---|
| 이석희 | |
| 신민혁 | |
| 김지민 | |

## 협업 규칙
- main에서 직접 작업하지 않고, 브랜치 → PR → 다른 팀원 승인 후 머지
- 실제 개인정보·키·토큰은 올리지 않고, 테스트는 합성(가짜) 데이터만 사용
