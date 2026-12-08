/**
 * UI 미리보기용 가짜 chrome API
 *
 * 확장 안에서 열면 진짜 chrome API가 있으므로 아무것도 하지 않는다.
 * ui-preview/에서 popup.html을 그냥 파일로 열 때만, 저장소·탭 정보를 흉내 낸다.
 * 주소 뒤에 ?site=chatgpt.com 처럼 붙이면 그 사이트를 보고 있는 것처럼 보여준다.
 */
(function () {
  if (globalThis.chrome && chrome.storage && chrome.runtime && chrome.runtime.id) return; // 진짜 확장 환경

  const params = new URLSearchParams(location.search);
  const site = params.get('site');
  const today = new Date().toLocaleDateString('sv');
  const store = {
    enabled: params.get('enabled') !== 'false',
    customWords: ['한빛전자'],
    stats: { total: 15, byType: { 전화번호: 7, '이름(추정)': 5, 주민등록번호: 3 }, byDay: { [today]: 12 } },
  };

  globalThis.chrome = {
    runtime: {
      getManifest: () => ({ version: '0.3.0' }),
      getURL: (p) => `../${p}`,
    },
    storage: {
      local: {
        get(defaults, cb) {
          const out = { ...defaults };
          for (const k of Object.keys(defaults)) if (k in store) out[k] = store[k];
          cb ? cb(out) : null;
          return Promise.resolve(out);
        },
        set(obj, cb) {
          Object.assign(store, obj);
          cb && cb();
          return Promise.resolve();
        },
      },
    },
    tabs: {
      query(_q, cb) {
        cb([{ url: site ? `https://${site}/` : 'https://www.naver.com/' }]);
      },
      create({ url }) {
        window.open(url, '_blank');
      },
    },
  };
})();
