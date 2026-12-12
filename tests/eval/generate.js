/**
 * 평가용 합성(가짜) 문장 만들기 — H2 "한국형 개인정보 탐지" 시험용 (PPT 16쪽)
 *
 * ⚠️ 모든 값은 무작위로 만든 가짜다. 실제 개인정보는 절대 넣지 않는다.
 *    (주민번호·카드번호는 형식과 검증 숫자만 맞춘 가짜 번호라 실제 사람·카드와 무관하다)
 *
 * 같은 seed를 주면 항상 같은 문장이 나온다 → 누가 돌려도 같은 결과 (PPT 17쪽 "평가 명령 한 번으로 결과 생성")
 *
 * 문장 하나 = { text, labels: [{ type, start, end, value }], group }
 *  - labels: 이 문장에서 찾아야 하는 정답 (위치는 text 기준)
 *  - group:  어떤 묶음에서 나왔는지 (기본·변형·섞임·오답유도)
 */

// ---------------------------------------------------------------------------
// 무작위 도구 (seed 고정)
// ---------------------------------------------------------------------------

/** seed 하나로 늘 같은 순서의 난수를 내는 작은 생성기 (mulberry32) */
export function makeRandom(seed = 20261211) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min, max) => min + Math.floor(next() * (max - min + 1)); // min 이상 max 이하
  const pick = (arr) => arr[Math.floor(next() * arr.length)];
  const digits = (n) => Array.from({ length: n }, () => int(0, 9)).join('');
  const chance = (p) => next() < p;
  return { next, int, pick, digits, chance };
}

const pad2 = (n) => String(n).padStart(2, '0');
/** 숫자를 전각(０１２)으로 바꾼다 — 정규화 시험용 */
const toFullWidth = (s) => s.replace(/[0-9A-Za-z@.\-]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0));

// ---------------------------------------------------------------------------
// 가짜 값 만들기 (유형별)
// ---------------------------------------------------------------------------

/** 주민번호 체크섬 숫자 계산 */
function rrnCheckDigit(d12) {
  const w = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(d12[i]) * w[i];
  return String((11 - (sum % 11)) % 10);
}

/** 카드번호 마지막 숫자를 Luhn 공식에 맞게 정한다 */
function luhnComplete(body) {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    let n = Number(body[body.length - 1 - i]);
    if (i % 2 === 0) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return body + ((10 - (sum % 10)) % 10);
}

function makeValues(R) {
  return {
    /** 주민번호: 80%는 체크섬이 맞고, 20%는 2020년 10월 이후 발급처럼 체크섬이 안 맞는다 (그래도 정답) */
    RRN() {
      const year = R.int(1950, 2015);
      const month = R.int(1, 12);
      const day = R.int(1, 28); // 모든 달에 있는 날만
      const g = year < 2000 ? R.pick(['1', '2']) : R.pick(['3', '4']);
      const d12 = `${pad2(year % 100)}${pad2(month)}${pad2(day)}${g}${R.digits(5)}`;
      let last = rrnCheckDigit(d12);
      if (R.chance(0.2)) last = String((Number(last) + 1) % 10);
      const body = d12 + last;
      return `${body.slice(0, 6)}${R.pick(['-', '-', '', ' - '])}${body.slice(6)}`;
    },
    CARD() {
      const num = luhnComplete(R.pick(['4', '5', '9']) + R.digits(14));
      const sep = R.pick([' ', '-', '']);
      return num.match(/.{4}/g).join(sep);
    },
    PHONE() {
      return R.pick([
        () => `010-${R.digits(4)}-${R.digits(4)}`,
        () => `010${R.digits(8)}`,
        () => `010 ${R.digits(4)} ${R.digits(4)}`,
        () => `02-${R.int(200, 999)}-${R.digits(4)}`,
        () => `031-${R.int(200, 999)}-${R.digits(4)}`,
      ])();
    },
    EMAIL() {
      const id = R.pick(['minsu', 'jiwoo', 'hana.kim', 'test_user', 'seoyeon92', 'dev.lee']) + R.int(1, 999);
      return `${id}@${R.pick(['example.com', 'example.co.kr', 'mail.example.org', 'test.ac.kr'])}`;
    },
    ACCOUNT() {
      return R.pick([() => `${R.digits(6)}-${R.digits(2)}-${R.digits(6)}`, () => `${R.int(100, 999)}-${R.digits(3)}-${R.digits(6)}`, () => `1002-${R.digits(3)}-${R.digits(6)}`])();
    },
    DRIVER() {
      return `${R.int(11, 28)}-${pad2(R.int(0, 25))}-${R.digits(6)}-${R.digits(2)}`;
    },
    PASSPORT() {
      return R.chance(0.5) ? `M${R.digits(8)}` : `M${R.digits(3)}${R.pick(['A', 'B', 'C'])}${R.digits(4)}`;
    },
    ADDRESS() {
      const sido = R.pick(['서울특별시', '서울', '경기도', '부산광역시', '인천광역시', '대전광역시']);
      const gu = R.pick(['강남구', '관악구', '마포구', '성남시 분당구', '수원시 영통구', '해운대구', '연수구', '유성구']);
      const road = R.pick(['테헤란로', '관악로', '월드컵북로', '판교역로', '광교중앙로', '센텀중앙로', '대학로']);
      const detail = R.pick(['', '', `, ${R.int(101, 115)}동 ${R.int(101, 1503)}호`, ` ${R.int(2, 15)}층`]);
      return `${sido} ${gu} ${road} ${R.int(1, 300)}${detail}`;
    },
    NAME() {
      return R.pick(['김', '이', '박', '최', '정', '강', '조', '윤']) + R.pick(['민수', '지은', '서연', '도윤', '하준', '수아', '예준', '지호']);
    },
    SECRET() {
      const al = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
      const rnd = (n) => Array.from({ length: n }, () => al[R.int(0, al.length - 1)]).join('');
      return R.pick([() => `sk-proj-${rnd(32)}`, () => `ghp_${rnd(36)}`, () => `AKIA${rnd(16).toUpperCase().replace(/[^A-Z0-9]/g, 'X')}`])();
    },
    HEALTH() {
      return R.pick(['우울증', '공황장애', '당뇨', '고혈압', '진단서', '처방전']);
    },
  };
}

// ---------------------------------------------------------------------------
// 문장 틀 ({} 자리에 값을 넣는다)
// ---------------------------------------------------------------------------

/** 유형별 문장 틀. 앞쪽은 단서 단어가 있는 문장, 뒤쪽은 단서 없이 값만 있는 문장 */
const TEMPLATES = {
  RRN: ['제 주민등록번호는 {}입니다', '주민번호 {} 확인 부탁드려요', '생년월일 확인용 {} 이에요', '{} 이 번호로 조회해 주세요'],
  CARD: ['카드번호 {} 로 결제해 주세요', '신용카드 {} 유효기간 확인', '결제 수단: {}', '{} 이걸로 해 주세요'],
  PHONE: ['연락처는 {} 입니다', '휴대폰 {}로 문자 주세요', '전화 {} 부탁해요', '{} 여기로 주세요'],
  EMAIL: ['이메일 {} 로 보내 주세요', '메일 주소: {}', '연락은 {} 로', '{} 확인해 주세요'],
  ACCOUNT: ['국민은행 {} 으로 입금해 주세요', '계좌번호 {} (신한)', '카카오뱅크 {} 로 송금 부탁', '농협 {} 이체 완료'],
  DRIVER: ['운전면허번호 {} 입니다', '면허 {} 갱신 언제예요?', '{} 운전 경력 증명'],
  PASSPORT: ['여권번호 {} 로 예약했어요', '여권 {} 만료일 확인', 'passport no. {}'],
  ADDRESS: ['주소는 {} 입니다', '배송지: {}', '저희 집은 {} 이에요', '{} 로 와 주세요'],
  NAME: ['이름: {}', '성명 {} 지원자', '{} 씨에게 전달해 주세요', '{}님 안녕하세요'],
  SECRET: ['키 {} 가 안 먹혀요', 'export OPENAI_API_KEY={}', '토큰은 {} 입니다', '{} 이거 써도 되나요'],
  HEALTH: ['{} 때문에 상담받고 있어요', '병원에서 {} 받았어요', '{} 관련해서 질문 있어요'],
};

/** 개인정보가 없어야 하는 문장 (오답 유도: 숫자·날짜·코드가 섞여 있다) */
function negativeSentences(R) {
  const lucky = () => {
    // Luhn이 맞지 않는 16자리 숫자 (카드번호처럼 보이지만 아님)
    for (;;) {
      const n = `1${R.digits(15)}`;
      if (luhnComplete(n.slice(0, 15)) !== n) return n.match(/.{4}/g).join(' ');
    }
  };
  return [
    () => `회의는 2026-${pad2(R.int(1, 12))}-${pad2(R.int(1, 28))} ${R.int(9, 18)}시에 해요`,
    () => `가격은 ${R.int(1, 99)},${R.digits(3)}원이에요`,
    () => `버전 ${R.int(1, 9)}.${R.int(0, 20)}.${R.int(0, 99)} 배포 완료`,
    () => `총 ${R.int(1, 9)},${R.digits(3)},${R.digits(3)}명이 참여했어요`,
    () => `991399-${R.digits(7)} 은 날짜가 아니라 코드예요`,
    () => `시리얼 ${lucky()} 등록`,
    () => `오늘 ${R.int(2, 30)}km 걸었어요`,
    () => `서울에서 만나요, ${R.int(1, 12)}월에 봐요`,
    () => `문제 ${R.int(1, 50)}번 답은 ${R.int(1, 5)}번`,
    () => `ISBN ${R.digits(3)}-${R.digits(2)}-${R.digits(4)}-${R.digits(3)}-${R.digits(1)}`,
    () => `방 번호는 ${R.int(100, 999)}호예요`,
    () => `좌표 ${R.int(30, 40)}.${R.digits(4)}, ${R.int(120, 130)}.${R.digits(4)}`,
  ];
}

/** 틀의 {} 자리에 값을 넣고 정답 위치를 기록한다 */
function fill(template, type, value) {
  const i = template.indexOf('{}');
  const text = template.slice(0, i) + value + template.slice(i + 2);
  return { text, labels: [{ type, start: i, end: i + value.length, value }] };
}

/**
 * 평가 데이터 전체를 만든다.
 * @param {{seed?:number, perType?:number, negatives?:number, mixed?:number}} opt
 *   perType: 유형마다 기본 문장 수, negatives: 개인정보 없는 문장 수, mixed: 여러 개가 섞인 문장 수
 * @returns {Array<{text:string, labels:Array, group:string}>}
 */
export function generateDataset({ seed = 20261211, perType = 80, negatives = 150, mixed = 120 } = {}) {
  const R = makeRandom(seed);
  const V = makeValues(R);
  const out = [];
  const types = Object.keys(TEMPLATES);

  // 1) 기본: 유형마다 perType개 (틀을 돌아가며 사용)
  for (const type of types) {
    for (let i = 0; i < perType; i++) {
      const t = TEMPLATES[type][i % TEMPLATES[type].length];
      out.push({ ...fill(t, type, V[type]()), group: '기본' });
    }
  }

  // 2) 변형: 전각 숫자·긴 대시 (정규화가 필요한 입력)
  for (const type of ['PHONE', 'RRN', 'CARD', 'ACCOUNT']) {
    for (let i = 0; i < Math.round(perType / 4); i++) {
      let v = V[type]();
      v = R.chance(0.5) ? toFullWidth(v) : v.replace(/-/g, R.pick(['–', '—', '−']));
      const t = TEMPLATES[type][i % 2]; // 단서가 있는 틀만 (계좌는 은행 단어가 필요)
      out.push({ ...fill(t, type, v), group: '변형' });
    }
  }

  // 3) 섞임: 한 문장에 2~3개
  for (let i = 0; i < mixed; i++) {
    const name = V.NAME();
    const phone = V.PHONE();
    const parts = [`이름: ${name}`, `연락처 ${phone}`];
    const labelsTypes = [['NAME', name], ['PHONE', phone]];
    if (R.chance(0.5)) {
      const email = V.EMAIL();
      parts.push(`메일 ${email}`);
      labelsTypes.push(['EMAIL', email]);
    } else {
      const addr = V.ADDRESS();
      parts.push(`주소 ${addr}`);
      labelsTypes.push(['ADDRESS', addr]);
    }
    const text = parts.join(', ') + ' 입니다';
    const labels = [];
    let from = 0;
    for (const [type, value] of labelsTypes) {
      const start = text.indexOf(value, from);
      labels.push({ type, start, end: start + value.length, value });
      from = start + value.length;
    }
    out.push({ text, labels, group: '섞임' });
  }

  // 3-1) 낯선 묶음 모양의 카드번호 (#18 리뷰에서 나온 예시, 은행 단어 없음)
  for (const [t, v] of [
    ['{}', '41111111 11111111'],
    ['카드 {}', '41111111 11111111'],
    ['{}', '4111 111111 111111'],
  ]) {
    out.push({ ...fill(t, 'CARD', v), group: '카드모양' });
  }

  // 4) 오답 유도: 개인정보가 없어야 한다
  const negs = negativeSentences(R);
  for (let i = 0; i < negatives; i++) out.push({ text: negs[i % negs.length](), labels: [], group: '오답유도' });

  return out;
}
