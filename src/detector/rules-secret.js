/**
 * 비밀키·비밀번호 규칙 (탐지 5단계 중 2단계: 후보 추출)
 * - 서비스별 고유 접두어가 있는 키(sk-·ghp_·AKIA… → 확신도 3)
 * - 이름=값 모양의 비밀번호·토큰, 주소 속 비밀번호, Bearer 토큰
 * - 비밀값처럼 생겼지만 아닌 것(****, <your-key>, max_tokens: 1000) 걸러내기
 */

// ---- [비밀키 추가] 비밀값처럼 생겼지만 아닌 것 걸러내기 ----

/**
 * your·my로 시작하는 "이름 모양" 예시 값인지: your_api_key, YOUR-TOKEN-HERE, my_password, mySecretKey …
 * 영문자와 _·- 로만 되어 있고, 뒷부분에 key·token·secret·password 같은 자리 채우기 단어가 있어야 한다.
 * 숫자·기호가 섞인 진짜 비밀번호(mydog2024!, MyPass99!!)는 예시로 보지 않는다.
 */
function isExampleName(v) {
  const m = /^(?:your|my)[_-]?([A-Za-z_-]+)$/i.exec(v);
  return !!m && /key|token|secret|pass(?:word)?|pwd|api|cred|here|value/i.test(m[1]);
}

/** 진짜 값이 아니라 자리 채우기용 글자인지: ****, xxxx, <your-key>, ${DB_PASSWORD}, {{token}}, your_api_key, changeme … */
function isPlaceholderValue(v) {
  return (
    /^[*xX•·.]+$/.test(v) ||
    /^<.*>$|^\$\{.*\}$|^\{\{.*\}\}$|^%.*%$/.test(v) ||
    isExampleName(v) ||
    /^(?:changeme|password|secret|token|example|sample|dummy|test|null|none|undefined|true|false)$/i.test(v)
  );
}

/** "비밀번호: 8자 이상"처럼 설명인지. 한글로만 된 값, 폴더 경로(/home/…, C:\…)도 비밀번호로 보지 않는다 */
function isDescriptionValue(v) {
  return /자\s*이상|입력|변경|확인|필수/.test(v) || /^[가-힣]+$/.test(v) || /^\/|^[A-Za-z]:\\/.test(v);
}

/** 이름이 token 계열이고 값이 숫자뿐이면 개수·한도 설정이다: max_tokens: 1000, token_count = 512 */
function isSettingName(name, value) {
  return /tokens?(?:_?(?:count|limit|len|length|size|budget))?$|^(?:max|min|num)_?tokens?/i.test(name) && /^\d+$/.test(value);
}

/**
 * 규칙 목록. accept(m, text)는 후보가 맞으면 { C, kind? }를, 아니면 null을 돌려준다.
 * 확신도 C (PPT 8쪽)
 *   3 = 형식 + 검증 통과 (주민번호 체크섬, 카드 Luhn, 면허 지역 코드, 비밀키 고유 접두어 sk-·ghp_·AKIA…)
 *   2 = 형식 + 문맥 단서 (주변에 '계좌'·'여권'·'이름:' 같은 단어, 시·군·구부터 번지까지 갖춘 주소)
 *   1 = 형식만 일치 (전화·이메일 모양, '101동 1203호', '김민수 씨' 같은 이름 후보)
 */
export const SECRET_RULES = [
  // ---- 비밀키·비밀번호 (반드시 가림) ----
  // 개인 키 블록 전체 (SSH·RSA·EC·PGP. PGP는 '… PRIVATE KEY BLOCK-----'으로 끝난다)
  { type: 'SECRET', regex: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?-----END (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/g, accept: () => ({ C: 3, kind: '개인 키(Private Key)' }) },
  { type: 'SECRET', regex: /(?<![A-Za-z0-9_-])sk-(?:ant-|proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g, accept: (m) => ({ C: 3, kind: m[0].startsWith('sk-ant-') ? 'Anthropic API 키' : 'OpenAI API 키' }) },
  { type: 'SECRET', regex: /(?<![A-Za-z0-9_])(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,}/g, accept: () => ({ C: 3, kind: 'GitHub 토큰' }) },
  { type: 'SECRET', regex: /(?<![A-Z0-9])(?:AKIA|ASIA)[0-9A-Z]{16}(?![A-Z0-9])/g, accept: () => ({ C: 3, kind: 'AWS 액세스 키' }) },
  { type: 'SECRET', regex: /(?<![A-Za-z0-9_-])AIza[0-9A-Za-z_-]{35}(?![A-Za-z0-9_-])/g, accept: () => ({ C: 3, kind: 'Google API 키' }) },
  { type: 'SECRET', regex: /(?<![A-Za-z0-9])xox[abprs]-[A-Za-z0-9-]{10,}/g, accept: () => ({ C: 3, kind: 'Slack 토큰' }) },
  { type: 'SECRET', regex: /(?<![A-Za-z0-9_])(?:sk|rk)_live_[A-Za-z0-9]{16,}/g, accept: () => ({ C: 3, kind: 'Stripe 키' }) },
  { type: 'SECRET', regex: /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, accept: () => ({ C: 2, kind: '로그인 토큰(JWT)' }) },
  // ---- [비밀키 추가] 서비스별 고유 접두어가 있는 키 → 형식 + 접두어 확인이라 확신도 3 ----
  { type: 'SECRET', regex: /(?<![A-Za-z0-9_-])glpat-[A-Za-z0-9_-]{20,}/g, accept: () => ({ C: 3, kind: 'GitLab 토큰' }) },
  { type: 'SECRET', regex: /(?<![A-Za-z0-9_])hf_[A-Za-z0-9]{30,}/g, accept: () => ({ C: 3, kind: 'Hugging Face 토큰' }) },
  { type: 'SECRET', regex: /(?<![A-Za-z0-9_])npm_[A-Za-z0-9]{36}(?![A-Za-z0-9])/g, accept: () => ({ C: 3, kind: 'npm 토큰' }) },
  { type: 'SECRET', regex: /(?<![A-Za-z0-9_-])GOCSPX-[A-Za-z0-9_-]{28}(?![A-Za-z0-9_-])/g, accept: () => ({ C: 3, kind: 'Google OAuth 비밀값' }) },
  { type: 'SECRET', regex: /https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/]{20,}/g, accept: () => ({ C: 3, kind: 'Slack 웹훅 주소' }) },
  { type: 'SECRET', regex: /(?<![A-Za-z0-9_-])SG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g, accept: () => ({ C: 3, kind: 'SendGrid 키' }) },
  { type: 'SECRET', regex: /(?<![A-Za-z0-9_])(?:secret_[A-Za-z0-9]{43}|ntn_[A-Za-z0-9]{46})(?![A-Za-z0-9])/g, accept: () => ({ C: 3, kind: 'Notion 토큰' }) },
  // 텔레그램 봇 토큰: 숫자 8~10자리 + ':AA' + 33글자
  { type: 'SECRET', regex: /(?<!\d)\d{8,10}:AA[A-Za-z0-9_-]{33}(?![A-Za-z0-9_-])/g, accept: () => ({ C: 3, kind: '텔레그램 봇 토큰' }) },
  // 디스코드 봇 토큰: 점(.)으로 나뉜 세 부분, 첫 부분은 M·N·O로 시작 (형식만 보므로 확신도 2)
  { type: 'SECRET', regex: /(?<![A-Za-z0-9_-])[MNO][A-Za-z0-9_-]{23,25}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,38}(?![A-Za-z0-9_-])/g, accept: () => ({ C: 2, kind: '디스코드 봇 토큰' }) },
  // Azure 연결 문자열의 AccountKey=… 값만
  { type: 'SECRET', regex: /AccountKey=([A-Za-z0-9+/]{80,}={0,2})/gd, group: 1, accept: () => ({ C: 3, kind: 'Azure 저장소 키' }) },
  // Authorization: Bearer <토큰> 의 토큰 부분만
  {
    type: 'SECRET',
    regex: /\bBearer\s+([A-Za-z0-9._~+/-]{20,}=*)/gd,
    group: 1,
    accept: (m) => (isPlaceholderValue(m[1]) ? null : { C: 2, kind: '인증 토큰(Bearer)' }),
  },
  {
    // 주소 안의 비밀번호: https://user:비밀번호@host → 비밀번호 부분만
    type: 'SECRET',
    regex: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:@\/]+:([^\s@\/]+)@/gid,
    group: 1,
    accept: () => ({ C: 3, kind: '주소(URL) 속 비밀번호' }),
  },
  {
    // PASSWORD=..., DB_PASSWORD: ..., AWS_SECRET_ACCESS_KEY=..., GITHUB_TOKEN=..., 비밀번호: ... → 값 부분만
    // [비밀키 추가] 이름 앞뒤에 다른 글자가 붙은 환경변수 이름(DB_·_ACCESS_KEY)과 token·private_key까지 받는다
    // 괄호 1 = 이름, 괄호 2 = 값
    // 값에는 쉼표가 들어갈 수 있다(password=abc,def!9). 값 끝의 쉼표(목록 구분)는 넣지 않는다
    type: 'SECRET',
    regex: /(?<![A-Za-z0-9])([A-Za-z0-9_-]*(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)[A-Za-z0-9_-]*|비밀번호|패스워드|비번)["']?\s*[:=]\s*["']?([^\s"'<>;]{3,}[^\s"'<>,;])/gid,
    group: 2,
    accept(m) {
      // 자리 채우기 값(****, <your-key>, ${VAR}, changeme), 설명("8자 이상"), 한글 단어, 폴더 경로,
      // 토큰 개수 설정(max_tokens: 1000)은 비밀값이 아니다
      if (isPlaceholderValue(m[2]) || isDescriptionValue(m[2]) || isSettingName(m[1], m[2])) return null;
      return { C: 2, kind: '비밀번호·키 값' };
    },
  },
];

export { isPlaceholderValue, isDescriptionValue, isSettingName };
