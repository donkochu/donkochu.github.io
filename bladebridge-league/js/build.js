// 시험 빌드 기본값(12-14, GPT 11차): 주소 옵션 없이 새 경기장·새 경기 UI·32px 손 작화 영웅이 켜진다.
// 예전 화면 확인용 끄기: ?ui=v1 (예전 경기 UI) · ?arena=v3 (예전 벽돌 다리) · ?units=old (예전 24x32 그림)
(function (G) {
  const q = typeof location !== 'undefined' ? location.search : '';
  G.BUILD = { name: 'v0.33 출시 후보(넥서스 전장·능력치 2종)', date: '2026-12-15' };
  G.UI_V2 = !/[?&]ui=v1\b/.test(q);
  G.ARENA_V4 = !/[?&]arena=(v3|old)\b/.test(q);
  G.UNITS_DEFAULT = 'v64'; // 12-14 개발자 확정 영웅 전신 64x64(img/units64). 예전 세트 ?units=c2 등, 예전 24x32 ?units=old
  G.POR_OLD = /[?&]por=old\b/.test(q); // 초상: 개발자 확정 img/portraits64·128, 예전 webp 초상은 ?por=old
  G.UNIT_SHARP = !/[?&]sharp=0\b/.test(q); // 720p 등 정수가 아닌 배율에서 영웅 그림 D안(sharp bilinear). ?sharp=0 = 예전 최근접
  G.COACH_TEST = /[?&]coach=1\b/.test(q); // P1(12-14 개발자 지시): 우리 구단 '코치에게 맡기기'(자동 밴픽·자동 경기) 제거. 시험 도구만 ?coach=1 로 버튼을 다시 보임
  G.OPS_V2 = !/[?&]ops=v1\b/.test(q); // 운영 화면 v2(먹색 석재 틀·석판 메뉴), 끄기 ?ops=v1
  G.TITLE_V2 = !/[?&]title=v1\b/.test(q); // 타이틀 v2(협곡 다리 장면·도트 로고), 끄기 ?title=v1
  G.MINION_OLD = /[?&]minions=old\b/.test(q); // 미니언 13x14 도트(GPT 25차), 예전 4x6 코드 그림은 ?minions=old
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : (globalThis.G = globalThis.G || {}));
