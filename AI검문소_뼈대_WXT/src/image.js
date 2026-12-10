/**
 * 모듈 ② 추출 + ⑥ 정화(사진 부분) — 사진 검사와 가리기
 * 담당: B (김지민)
 *
 * 2주차 PPT 10쪽: 로드 → 회전 보정 → 전처리(흑백·대비) → OCR(글자+좌표) → 매핑 → 탐지 → 가림(검은 박스) → 재인코딩(GPS 제거)
 * OCR은 오프스크린 문서에서 Tesseract.js로 돌린다 (entrypoints/offscreen/main.js).
 */
import { judge } from './policy.js';

/**
 * 사진에 위치 정보(GPS)·촬영 정보(EXIF)가 있는지 확인
 * @param {File} file
 * @returns {Promise<{hasExif:boolean, hasGps:boolean}>}
 */
export async function readExif(file) {
  // TODO(B): JPEG의 APP1(Exif) 구간을 읽어 GPS 태그(0x8825)가 있는지 확인
  return { hasExif: false, hasGps: false };
}

/**
 * OCR 전 다듬기: 회전 보정, 크기 보정, 흑백·대비
 * @param {File} file
 * @returns {Promise<{dataUrl:string, scale:number}>}
 */
export async function prepare(file) {
  // TODO(B): createImageBitmap(방향 정보 반영) → canvas → 흑백·대비 → dataURL
  return { dataUrl: '', scale: 1 };
}

/**
 * 사진 속 글자 읽기 (백그라운드를 거쳐 오프스크린 문서에 맡김)
 * @param {string} dataUrl
 * @returns {Promise<{available:boolean, lines?:Array}>}  실패하면 available:false
 */
export async function ocr(dataUrl) {
  try {
    return await chrome.runtime.sendMessage({ target: 'background', type: 'OCR', dataUrl });
  } catch (e) {
    return { available: false, error: String(e) };
  }
}

/**
 * 사진 한 장 검사
 * @param {File} file
 * @returns {Promise<{findings:Array, ocrFailed:boolean, previewUrl:string}>}
 */
export async function analyze(file) {
  // TODO(B): readExif → prepare → ocr → detectInTokens(detector.js) → judge
  const exif = await readExif(file);
  const findings = exif.hasGps ? [{ id: 'gps', type: 'GPS', value: file.name, boxes: [] }] : [];
  return { findings: judge(findings), ocrFailed: true, previewUrl: '' };
}

/**
 * 고른 항목 위치를 검은 박스 + 흰 글씨 [이름1]로 덮고, 다시 저장해 GPS를 지운 새 파일을 만든다.
 * @param {File} file
 * @param {Array} findings
 * @param {string[]} selectedIds
 * @param {Object} map  자리표시 대응표 (masker.placeholderFor 사용)
 * @returns {Promise<File>}
 */
export async function maskImage(file, findings, selectedIds, map) {
  // TODO(B): canvas에 그리기 → 상자 칠하기 → toBlob으로 새 파일 (메타데이터 자동 제거)
  return file;
}
