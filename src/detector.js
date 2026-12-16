/**
 * AI 검문소 - 개인정보 탐지기
 *
 * 글(문자열)에서 개인정보를 찾아 위치와 종류를 돌려주고,
 * 자리표시([이름1], [계좌1] 등)로 바꾸거나 다시 되돌리는 기능을 제공한다.
 *
 * - 형식이 정해진 정보(주민번호, 카드, 전화, 이메일, 계좌 등)는 규칙(정규식 + 검증)으로 찾는다.
 * - 비밀키(API 키, 토큰, 개인 키, 비밀번호 값)는 반드시 가림으로 처리한다.
 * - 이름은 지금은 "규칙 기반 추정"이다. 항상 경고만 하고, 다른 개인정보와 함께 있으면 이유 문구만 바뀐다. 실제 프로젝트에서는 한국어 개체명 인식(NER) 모델로 교체한다.
 *   (detectNamesWithModel 자리 참고)
 *
 * 브라우저(확장 프로그램)와 Node(테스트) 양쪽에서 쓸 수 있게 만들었다.
 *
 * [구조] 이 파일은 입구만 맡는다. 실제 코드는 src/detector/ 폴더에 기능별로 나뉘어 있다.
 *   types.js          유형 표 · 위험도 계산 (S × C → 단계)
 *   normalize.js      1단계 정규화
 *   rules-secret.js   2단계 후보 추출 — 비밀키·비밀번호 규칙
 *   rules-personal.js 2단계 후보 추출 — 개인정보 규칙
 *   validate.js       3단계 검증 (체크섬 · Luhn · 생년월일)
 *   context.js        4단계 문맥 가중
 *   detect.js         탐지 본체 detect() · 5단계 겹침 정리
 *   hidden.js         숨은 글자 · 명령형 문구
 *   mask.js           가리기 (자리표시로 바꾸기)
 *   tokens.js         사진 · PDF 글자 조각에서 찾기 (가릴 상자 좌표)
 *   restore.js        답변 속 자리표시 되돌리기
 * 다른 파일은 지금처럼 './detector.js'의 AIGateDetector만 쓰면 된다 (공개 함수 이름·동작은 그대로).
 */

import { LEVEL, TYPES, NAME_WITH_OTHERS, levelFromScore, scoreOf } from './detector/types.js';
import { isValidBirth, isLeapYear, rrnChecksumOk, luhnOk } from './detector/validate.js';
import { normalize } from './detector/normalize.js';
import { findHidden, findInjection } from './detector/hidden.js';
import { detect, defaultSelected } from './detector/detect.js';
import { valueKey, mask, placeholderFor } from './detector/mask.js';
import { detectInTokens, tokensFromOcrLines, looksLikeKoreanName } from './detector/tokens.js';
import { findPlaceholders, restore, planRestore } from './detector/restore.js';

const api = { LEVEL, TYPES, NAME_WITH_OTHERS, levelFromScore, scoreOf, detect, findHidden, findInjection, normalize, mask, restore, findPlaceholders, planRestore, defaultSelected, placeholderFor, detectInTokens, tokensFromOcrLines, looksLikeKoreanName, _internal: { valueKey, luhnOk, rrnChecksumOk, isValidBirth, isLeapYear } };

export const AIGateDetector = api;
export default api;
