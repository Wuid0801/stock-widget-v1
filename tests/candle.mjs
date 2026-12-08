// 현재가 옆 "오늘 캔들" 회귀 가드 — 앱을 띄우지 않고 indicators.js 의 캔들 계산을
// 검증한다(trend.mjs · cross.mjs 와 같은 방식).
//
// 두 가지를 고정한다.
//
// 1. 종가는 세션이 고른다. 시간외 가격으로 정규장 캔들의 꼬리를 늘리면 안 되므로
//    정규장 밖에서는 확정된 정규장 종가를 쓴다. 반대로 장중에는 고가·저가가 현재가
//    보다 한 틱 늦게 올 수 있어 몸통이 제 꼬리를 뚫고 나간다 — 조여서 막는다.
//
// 2. 몸통은 최소 1px 이고 주어진 높이 안에 들어온다. 도지(시가 = 종가)는 높이 0 이라
//    그냥 그리면 사라지고, 종가가 저가와 같으면 몸통이 아래로 삐져나간다.
import * as C from '../indicators.js';

let fails = 0;
const check = (t, c, x = '') => { if (!c) fails++; console.log(`${c ? 'OK  ' : 'FAIL'} ${t}${x ? '  ' + x : ''}`); };
const near = (v, want, eps = 0.01) => Math.abs(v - want) < eps;

check('candleOf 를 indicators.js 가 내보낸다', C.candleOf != null);
check('candleGeom 을 indicators.js 가 내보낸다', C.candleGeom != null);
if (!C.candleOf || !C.candleGeom) {
  console.log('\n필요한 함수가 없어 이후 검사를 건너뜁니다.');
  process.exit(1);
}

const H = 16;
// 장중 종목 하나. candle 은 피드에서 온 정규장 시·고·저다.
const live = (candle, price, extra = {}) => ({
  candle, price, priceSession: 'regular', regularClose: null, ...extra,
});

// --- 1. 값이 없으면 그리지 않는다 -----------------------------------------------
{
  check('quote 자체가 없으면 null', C.candleOf(null) === null);
  check('candle 이 없으면 null', C.candleOf({ price: 100 }) === null);
  check('시가가 없으면 null (야후가 시가를 안 준 경우)',
    C.candleOf(live({ high: 110, low: 90 }, 100)) === null);
  check('시가가 0 이면 null', C.candleOf(live({ open: 0, high: 110, low: 90 }, 100)) === null);
  check('현재가가 없으면 null',
    C.candleOf(live({ open: 100, high: 110, low: 90 }, null)) === null);
}

// --- 2. 장대양봉 ---------------------------------------------------------------
{
  const c = C.candleOf(live({ open: 100, high: 110, low: 99 }, 109));
  check('오르면 up', c.dir === 'up', `${c.open} → ${c.close}`);
  const g = C.candleGeom(c, H);
  check('몸통이 16px 중 12px 넘게 찬다', g.bodyH > 12, `${g.bodyH.toFixed(2)}px`);
  check('몸통 위가 고가 쪽(2px 안)에 붙는다', g.bodyTop < 2, `top ${g.bodyTop.toFixed(2)}`);
  check('꼬리를 그린다', g.flat === false);
}

// --- 3. 도지 — 시가 = 종가 -----------------------------------------------------
{
  const c = C.candleOf(live({ open: 100, high: 105, low: 95 }, 100));
  check('시가 = 종가면 flat', c.dir === 'flat');
  const g = C.candleGeom(c, H);
  check('몸통 높이가 1px 로 남는다 (사라지지 않는다)', g.bodyH === 1, `${g.bodyH}px`);
  check('몸통이 가운데에 온다', near(g.bodyTop, 8), `top ${g.bodyTop}`);
}

// --- 4. 윗꼬리 — 종가가 저가와 같다 --------------------------------------------
{
  const c = C.candleOf(live({ open: 100, high: 120, low: 100 }, 101));
  const g = C.candleGeom(c, H);
  check('몸통이 아래로 삐져나가지 않는다 (top + h <= 16)',
    g.bodyTop + g.bodyH <= H + 0.001, `top ${g.bodyTop.toFixed(2)} + ${g.bodyH.toFixed(2)}`);
  check('몸통이 맨 아래에 붙는다', near(g.bodyTop, 15), `top ${g.bodyTop.toFixed(2)}`);
}

// --- 5. 고가 = 저가 — 하루 내내 한 가격 ----------------------------------------
{
  const c = C.candleOf(live({ open: 100, high: 100, low: 100 }, 100));
  const g = C.candleGeom(c, H);
  check('폭이 0 이면 flat 로 알린다 (0 나누기 없음)', g.flat === true);
  check('flat 도 1px 몸통을 가진다', g.bodyH === 1);
  check('flat 몸통이 가운데에 온다', near(g.bodyTop, 7.5), `top ${g.bodyTop}`);
}

// --- 6. 장중 클램프 — 고가가 현재가보다 늦게 온다 -------------------------------
{
  const c = C.candleOf(live({ open: 274000, high: 281500, low: 273000 }, 283000));
  check('현재가가 피드 고가를 넘으면 고가를 현재가까지 올린다',
    c.high === 283000, `고 ${c.high}`);
  const g = C.candleGeom(c, H);
  check('그래서 몸통이 꼬리 안에 있다', g.bodyTop >= 0 && g.bodyTop + g.bodyH <= H + 0.001);

  const d = C.candleOf(live({ open: 274000, high: 281500, low: 273000 }, 271000));
  check('현재가가 피드 저가보다 낮으면 저가를 내린다', d.low === 271000, `저 ${d.low}`);
  check('내려간 만큼 음봉이다', d.dir === 'down');
}

// --- 7. 시간외 — 정규장 캔들을 늘리지 않는다 ------------------------------------
{
  const c = C.candleOf({
    candle: { open: 270000, high: 281500, low: 269000 },
    price: 290000, priceSession: 'after', regularClose: 274000,
  });
  check('종가로 확정된 정규장 종가를 쓴다', c.close === 274000, `종 ${c.close}`);
  check('시간외 가격이 고가를 늘리지 않는다', c.high === 281500, `고 ${c.high}`);

  // 확정 종가를 아직 못 받았으면(콜드 스타트) 현재가로 버틴다.
  const d = C.candleOf({
    candle: { open: 270000, high: 281500, low: 269000 },
    price: 290000, priceSession: 'after', regularClose: null,
  });
  check('확정 종가가 없으면 현재가로 대체한다', d.close === 290000, `종 ${d.close}`);
  check('그때는 고가도 현재가까지 따라 올라간다', d.high === 290000, `고 ${d.high}`);
}

// --- 8. 장 마감 후 정규장 가격 --------------------------------------------------
// session 은 closed 인데 priceSession 이 regular 인 상태가 정상으로 존재한다
// (session-ui.mjs 의 ['closed','regular'] 조합). 그때 현재가가 그날 종가다.
{
  const c = C.candleOf({
    candle: { open: 270000, high: 281500, low: 269000 },
    price: 280000, priceSession: 'regular', regularClose: null,
  });
  check('마감 후에도 정규장 가격이면 그것이 종가다', c.close === 280000);
}

// --- 9. 차트 캔들 기하 ----------------------------------------------------------
// 화면의 미니 캔들(candleGeom)은 값 범위를 고정 높이에 맞추지만, 차트 캔들은
// Chart.js 가 준 y픽셀을 그대로 쓴다. 그래서 계산이 다르다.
{
  check('간격의 70% 를 몸통 폭으로 쓴다 (3M: 4.3px 간격 → 3px)',
    C.candleWidth(4.3) === 3, `${C.candleWidth(4.3)}px`);
  check('1M 은 간격이 넓다 (12.7px → 9px)',
    C.candleWidth(12.7) === 9, `${C.candleWidth(12.7)}px`);

  check('아무리 좁아도 1px 은 남는다', C.candleWidth(0.5) === 1, `${C.candleWidth(0.5)}px`);
  check('간격이 0 이어도 1px (0 나누기 방어)', C.candleWidth(0) === 1);
  check('간격이 NaN 이어도 1px', C.candleWidth(NaN) === 1);
  check('아무리 넓어도 12px 을 넘지 않는다 (봉 몇 개짜리 구간)',
    C.candleWidth(100) === 12, `${C.candleWidth(100)}px`);
}

// --- 10. 몸통의 위치와 높이 -----------------------------------------------------
// y픽셀은 값이 클수록 작다(위가 0). 시가·종가 어느 쪽이 위든 top 은 더 작은 값이다.
{
  const up = C.candleBody(120, 80); // 시가 아래, 종가 위 → 양봉
  check('양봉은 종가 y 가 top', up.top === 80 && up.h === 40, JSON.stringify(up));

  const down = C.candleBody(80, 120); // 음봉
  check('음봉은 시가 y 가 top', down.top === 80 && down.h === 40, JSON.stringify(down));

  const doji = C.candleBody(100, 100);
  check('도지는 높이 1px 로 남는다 (사라지지 않는다)',
    doji.top === 100 && doji.h === 1, JSON.stringify(doji));

  const tiny = C.candleBody(100, 100.4);
  check('0.4px 차이도 1px 로 올린다', tiny.h === 1, `${tiny.h}px`);
}

// --- 11. 캔들로 그리는 구간 -----------------------------------------------------
// 기준은 기간 이름이나 봉 수가 아니라 화면의 봉 간격(px)이다(2026-12-08 사용자 — 넓은 창에서는 1D · 1W 도 캔들). 3px 이상이면
// 캔들(몸통 2px · 꼬리 1px 가 구분된다), 그보다 촘촘하면 라인. 창 폭에 따라 같은 기간도 달라진다 — 340px 창(그림 칸 약 280px)에서
// 3M(62봉, 4.5px)은 캔들 · 1Y(243봉, 1.2px)는 라인이고, 640px 창에서는 1D 전체(시간외 포함 약 140봉, 약 4px)도 캔들이다.
// 둘째 인자는 그 기간이 캔들을 그릴 수 있는지 — 전체(월봉 · 분기봉)는 아니다.
{
  check('CANDLE_MIN_STEP 은 3px', C.CANDLE_MIN_STEP === 3);
  check('340px 창의 3M(약 4.5px) 은 캔들', C.candleMode(280 / 62, true, 'candle') === true);
  check('340px 창의 1Y(약 1.2px) 는 라인', C.candleMode(280 / 243, true, 'candle') === false);
  check('640px 창의 1D 전체(약 140봉 · 약 4px) 는 캔들', C.candleMode(560 / 140, true, 'candle') === true);
  check('340px 창의 1D 전체(약 140봉 · 2px) 는 라인', C.candleMode(280 / 140, true, 'candle') === false);
  check('3px 까지는 캔들', C.candleMode(3, true, 'candle') === true);
  check('그보다 촘촘하면 라인', C.candleMode(2.99, true, 'candle') === false);
  check('캔들을 그리지 않는 기간(전체)은 라인', C.candleMode(20, false, 'candle') === false);
  check('간격을 모르면(0 · NaN) 라인', C.candleMode(0, true, 'candle') === false && C.candleMode(NaN, true, 'candle') === false);

  check('line 을 고르면 넓어도 라인', C.candleMode(20, true, 'line') === false);
  // 저장값에 모르는 문자열이 들어 있어도 기본값(캔들)으로 본다
  check('모르는 값은 캔들로 본다', C.candleMode(20, true, undefined) === true);
}

// --- 12. 일봉 차트의 캔들 기준(통합 / KRX) ---------------------------------------
// 통합은 증권사 앱의 통합 캔들 — 시 · 고 · 저는 통합(KRX + NXT), 종가는 지금 마지막 체결(애프터 포함). KRX 는 KRX 시 · 고 · 저에
// 정규장 종가 규칙. 2026-11-06 SK하이닉스 애프터(통합 1,172,000 · 1,217,000 · 1,070,000, KRX 1,089,000 · 1,217,000 · 1,089,000).
{
  const after = { candle: { open: 1172000, high: 1217000, low: 1070000 }, krxCandle: { open: 1089000, high: 1217000, low: 1089000 },
    price: 1176000, priceSession: 'after', regularClose: 1132000 };
  const i = C.candleOf(after, 'integrated');
  check('통합: 통합 시 · 고 · 저에 종가는 애프터까지 마지막 체결', i.open === 1172000 && i.low === 1070000 && i.close === 1176000, JSON.stringify(i));
  const k = C.candleOf(after, 'krx');
  check('KRX: KRX 시 · 고 · 저에 정규장 종가', k.open === 1089000 && k.low === 1089000 && k.close === 1132000, JSON.stringify(k));
  const d = C.candleOf(after);
  check('기준을 주지 않으면 지금까지처럼(헤더 캔들 — 통합 시 · 고 · 저, 정규장 종가)', d.open === 1172000 && d.close === 1132000);
  check('KRX 시 · 고 · 저가 없으면(야후 폴백) 받은 캔들', C.candleOf({ ...after, krxCandle: null }, 'krx').open === 1172000);
}

console.log(`\n${fails === 0 ? 'PASS' : 'FAIL'}: 실패 ${fails}건`);
process.exit(fails ? 1 : 0);
