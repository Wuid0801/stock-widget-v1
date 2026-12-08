// 끌어서 확대 회귀 가드 — 앱을 띄우지 않고 indicators.js 의 구간 계산을 검증한다
// (candle.mjs 와 같은 방식).
//
// 두 가지를 고정한다.
//
// 1. 끈 방향과 상관없이 앞뒤가 맞고, 5봉 미만은 확대하지 않는다(클릭 · 손떨림 · 취소).
// 2. 날짜로 기억한 구간이 30초 갱신 · 다음 날 새 봉 · 마지막 봉 시각 변화에도
//    같은 봉을 가리킨다.
import * as Z from '../indicators.js';

let fails = 0;
const check = (t, c, x = '') => { if (!c) fails++; console.log(`${c ? 'OK  ' : 'FAIL'} ${t}${x ? '  ' + x : ''}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

check('dragToRange 를 indicators.js 가 내보낸다', typeof Z.dragToRange === 'function');
check('zoomRange 를 indicators.js 가 내보낸다', typeof Z.zoomRange === 'function');
if (typeof Z.dragToRange !== 'function' || typeof Z.zoomRange !== 'function') {
  console.log('\n필요한 함수가 없어 이후 검사를 건너뜁니다.');
  process.exit(1);
}

// --- 1. 끈 구간 -----------------------------------------------------------------
{
  // 세 번째 값은 마우스가 실제로 움직인 거리(px). 3M 은 봉 간격 약 4.3px 다.
  check('왼쪽에서 오른쪽', same(Z.dragToRange(10, 20, 43), { from: 10, to: 20 }));
  check('오른쪽에서 왼쪽으로 끌어도 같다', same(Z.dragToRange(20, 10, -43), { from: 10, to: 20 }));
  check('4봉은 확대하지 않는다', Z.dragToRange(10, 13, 17) === null);
  check('5봉은 확대한다', same(Z.dragToRange(10, 14, 21), { from: 10, to: 14 }));
  check('제자리 클릭은 확대하지 않는다', Z.dragToRange(7, 7, 0) === null);
  check('ZOOM_MIN_BARS 는 5', Z.ZOOM_MIN_BARS === 5);
  // 3Y 는 봉 간격이 약 0.38px 라 5봉이 2px 남짓이다 — 클릭할 때의 손떨림(1~3px)이 확대가
  // 되지 않게 움직인 거리도 본다. 6px 은 1Y(약 1.2px)의 5봉 폭이라 3M · 1Y 는 그대로다.
  check('3Y 에서 5px 만 움직였으면 13봉에 걸쳐도 확대하지 않는다', Z.dragToRange(100, 112, 5) === null);
  check('6px 움직이면 확대한다', same(Z.dragToRange(100, 115, 6), { from: 100, to: 115 }));
  check('왼쪽으로 5px 도 확대하지 않고, 6px 은 확대한다',
    Z.dragToRange(112, 100, -5) === null && same(Z.dragToRange(115, 100, -6), { from: 100, to: 115 }));
  // 1D · 1W 도 끌어서 확대 — 봉이 촘촘한 전체(시간외 포함)를 좁혀 캔들로 본다(2026-12-08 사용자)
  check('ZOOM_TF 는 1D · 1W · 3M · 1Y · 3Y (1M · 전체는 아니다)',
    Z.ZOOM_TF.size === 5 && ['1D', '1W', '3M', '1Y', '3Y'].every((t) => Z.ZOOM_TF.has(t)));
}

// --- 2. 날짜 → 봉 번호 -----------------------------------------------------------
// 야후 KRX 일봉은 00:00 UTC(09:00 KST)에 찍힌다. 장중 마지막 봉만 시각이 마지막
// 체결 시각이라 갱신마다 바뀐다(실측 01:26:11 / 01:26:12).
const DAY = 86400000;
const d0 = Date.parse('2026-06-01T00:00:00Z');
const days = (n) => Array.from({ length: n }, (_, i) => d0 + i * DAY);
{
  const times = days(30);
  check('날짜 구간을 봉 번호로 바꾼다',
    same(Z.zoomRange(times, times[5], times[14]), { from: 5, to: 14 }));

  const next = [...times, d0 + 30 * DAY]; // 다음 날 새 봉이 뒤에 붙었다
  check('새 봉이 붙어도 같은 구간',
    same(Z.zoomRange(next, times[5], times[14]), { from: 5, to: 14 }));

  const shifted = times.slice(1); // 1Y 창이 하루 밀려 맨 앞 봉이 빠졌다
  check('앞 봉이 빠지면 번호만 당겨진다',
    same(Z.zoomRange(shifted, times[5], times[14]), { from: 4, to: 13 }));

  const live = [...times.slice(0, 29), d0 + 29 * DAY + 5171000];  // 확대할 때 01:26:11
  const later = [...times.slice(0, 29), d0 + 29 * DAY + 5200000]; // 다음 갱신 01:26:40
  check('마지막 봉 시각이 바뀌어도 그 봉이 구간에 남는다',
    same(Z.zoomRange(later, live[20], live[29]), { from: 20, to: 29 }));

  check('데이터에 없는 구간이면 null',
    Z.zoomRange(times, d0 + 100 * DAY, d0 + 120 * DAY) === null);
  check('남는 봉이 5개 미만이면 null', Z.zoomRange(times, times[27], d0 + 40 * DAY) === null);
}

// --- 3. 분봉(1D · 1W) — 봉 칸 단위로 비교 -------------------------------------------
// 하루 안의 봉은 날짜가 모두 같아 날짜로 비교하면 하루 전체가 된다. 봉 칸(5분 · 30분)으로 비교한다.
// 끝에 끼운 현재가 점(국내 1D 를 야후로 그린 날)은 시각이 갱신마다 바뀐다.
{
  const M5 = 5 * 60000;
  const t0 = Date.parse('2026-12-08T00:00:00Z'); // 09:00 KST
  const times = Array.from({ length: 78 }, (_, i) => t0 + i * M5);
  check('ZOOM_UNIT 은 5분봉 · 30분봉 · 일봉 칸', Z.ZOOM_UNIT && Z.ZOOM_UNIT['5m'] === M5
    && Z.ZOOM_UNIT['30m'] === 6 * M5 && Z.ZOOM_UNIT['1d'] === DAY);
  check('5분봉 구간을 봉 번호로 바꾼다',
    same(Z.zoomRange(times, times[10], times[30], M5), { from: 10, to: 30 }));
  const live = [...times.slice(0, 77), t0 + 77 * M5 + 60000]; // 확대할 때 끝 점 15:26
  const later = [...times.slice(0, 77), t0 + 77 * M5 + 200000]; // 다음 갱신 15:28:20
  check('끝 점 시각이 같은 칸 안에서 바뀌어도 구간에 남는다',
    same(Z.zoomRange(later, live[60], live[77], M5), { from: 60, to: 77 }));
  const next = [...times, t0 + 78 * M5]; // 새 5분봉이 붙었다
  check('새 봉이 붙어도 같은 구간', same(Z.zoomRange(next, times[10], times[30], M5), { from: 10, to: 30 }));
  check('칸 단위를 안 주면 일봉 — 하루 안의 봉은 모두 한 날', same(Z.zoomRange(times, times[10], times[30]), { from: 0, to: 77 }));
}

console.log(`\n${fails === 0 ? 'PASS' : 'FAIL'}: 실패 ${fails}건`);
process.exit(fails ? 1 : 0);
