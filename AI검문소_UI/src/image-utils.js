/**
 * AI 검문소 - 사진 검사 도구
 *
 * 1) 사진 속 숨은 정보(EXIF, 특히 GPS 촬영 위치)가 있는지 확인
 * 2) OCR로 사진 속 글자를 단어 단위로 읽고, 개인정보가 있는 단어의 위치를 찾음
 * 3) 사용자가 고른 항목만 [이름1] 같은 자리표시로 덮고, 다시 저장해 숨은 정보(EXIF·GPS)를 지운 새 사진을 만듦
 *
 * 모든 처리는 브라우저 안에서만 한다. 사진을 외부 서버로 보내지 않는다.
 */
(function (root) {
  'use strict';

  /**
   * JPEG의 EXIF와 GPS 정보 유무를 확인한다.
   * (PNG 등은 위치 정보가 거의 없어 검사하지 않는다)
   */
  async function readExifInfo(file) {
    const none = { hasExif: false, hasGps: false };
    if (!/jpe?g/i.test(file.type)) return none;
    const buf = await file.slice(0, 256 * 1024).arrayBuffer();
    const v = new DataView(buf);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return none;

    let off = 2;
    while (off + 4 <= v.byteLength) {
      const marker = v.getUint16(off);
      if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) break; // 이미지 데이터 시작
      const size = v.getUint16(off + 2);
      // APP1 + "Exif"
      if (marker === 0xffe1 && off + 10 <= v.byteLength && v.getUint32(off + 4) === 0x45786966) {
        const tiff = off + 10;
        if (tiff + 8 > v.byteLength) return { hasExif: true, hasGps: false };
        const little = v.getUint16(tiff) === 0x4949;
        const ifd0 = tiff + v.getUint32(tiff + 4, little);
        if (ifd0 + 2 > v.byteLength) return { hasExif: true, hasGps: false };
        const count = v.getUint16(ifd0, little);
        for (let i = 0; i < count; i++) {
          const entry = ifd0 + 2 + i * 12;
          if (entry + 2 > v.byteLength) break;
          if (v.getUint16(entry, little) === 0x8825) return { hasExif: true, hasGps: true }; // GPS 정보 태그
        }
        return { hasExif: true, hasGps: false };
      }
      off += 2 + size;
    }
    return none;
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  }

  /** OCR 요청. 확장 프로그램의 오프스크린 문서에서 Tesseract.js로 실행한다. */
  async function ocrScan(dataUrl) {
    try {
      const res = await chrome.runtime.sendMessage({ target: 'background', type: 'OCR', dataUrl });
      return res || { available: false };
    } catch (e) {
      return { available: false, error: String(e) };
    }
  }

  /**
   * 사진 한 장을 검사한다.
   * findings: 글 검사와 같은 형식 + boxes(가릴 위치). GPS·EXIF도 항목으로 넣는다.
   */
  async function analyzeImage(file, detectorOptions = {}) {
    const D = root.AIGateDetector;
    const exif = await readExifInfo(file);
    const dataUrl = await fileToDataUrl(file);
    const ocr = await ocrScan(dataUrl);

    const findings = [];
    if (exif.hasGps) {
      findings.push({ id: 'gps', type: 'GPS', label: '촬영 위치(GPS)', level: D.LEVEL.REQUIRED, value: file.name || '사진', reason: '사진을 찍은 장소(집·회사 등)가 그대로 드러나요', boxes: [] });
    } else if (exif.hasExif) {
      findings.push({ id: 'exif', type: 'EXIF', label: '사진 숨은 정보(EXIF)', level: D.LEVEL.REQUIRED, value: file.name || '사진', reason: '촬영 기기·시간 같은 정보가 들어 있어요. 다시 저장하면서 지워요', boxes: [] });
    }
    if (ocr.available) {
      const found = D.detectInTokens(D.tokensFromOcrLines(ocr.lines), detectorOptions);
      found.forEach((f, i) => findings.push({ ...f, id: `o${i}` }));
    }
    // TODO(모델): 얼굴 검출(MediaPipe 등) 결과도 boxes가 있는 항목으로 추가할 수 있다.

    return { file, previewUrl: dataUrl, exif, ocrAvailable: !!ocr.available, ocrError: ocr.error, findings };
  }

  /**
   * 고른 항목을 자리표시로 덮고, 다시 저장해 메타데이터(EXIF·GPS)를 지운 사진을 만든다.
   * 반드시 가림(1등급) 항목은 선택과 상관없이 덮는다.
   * @param {File} file
   * @param {Array} findings  analyzeImage().findings
   * @param {Iterable<string>} selectedIds
   * @param {Object} map  {자리표시: 원래값}. 새 자리표시가 생기면 여기에 추가된다.
   */
  async function renderImage(file, findings, selectedIds, map) {
    const D = root.AIGateDetector;
    const selected = new Set(selectedIds);
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);

    for (const f of findings) {
      if (!f.boxes || !f.boxes.length) continue;
      if (f.level !== D.LEVEL.REQUIRED && !selected.has(f.id)) continue;
      const label = D.placeholderFor(f.type, f.value, map);
      for (const b of f.boxes) root.AIGateDraw.drawPlaceholder(ctx, b, label);
    }

    // 다시 저장하면 EXIF(촬영 위치 포함)가 모두 빠진다
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.92));
    const name = file.name.replace(/(\.[^.]+)?$/, type === 'image/png' ? '_검문소.png' : '_검문소.jpg');
    return new File([blob], name, { type });
  }

  root.AIGateImage = { readExifInfo, fileToDataUrl, analyzeImage, renderImage };
})(globalThis);
