// 시장 지표 화면의 데이터(main.js market:extras) — 앱을 띄우지 않고 가짜 electron 으로 main.js 를 불러 본다.
// 외국인 현물 · 선물 수급(네이버 모바일 지수 수급, 날짜별), 코스피 · 코스피200 선물 일별 종가(네이버 지수 일봉),
// 미국 HY OAS(FRED CSV). 응답 모양은 2026-10-27 실측에서 쓰는 필드만 옮겼다.
import { createRequire } from 'node:module';
import { loadMain } from './_main.mjs';

let fails = 0;
const check = (t, c, x = '') => { if (!c) fails++; console.log(`${c ? 'OK  ' : 'FAIL'} ${t}${x ? '  ' + x : ''}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let NOW = 0;
class FixedDate extends Date {
  constructor(...a) { super(...(a.length ? a : [NOW])); }
  static now() { return NOW; }
}
const kst = (s) => Date.parse(`${s}+09:00`);

// 가짜 네트워크 — 주소별로 답한다. 답이 Error 면 던지고, { status } 면 그 상태로 실패한다.
const calls = [];
const headersOf = {}; // 경로 → 마지막 요청 헤더
let reply = {};
const fakeFetch = async (url, opt) => {
  url = String(url);
  calls.push(url);
  const route = url.includes('/chart/domestic/index/KOSPI/day') ? 'kospiDay' : url.includes('/chart/domestic/index/FUT/day') ? 'futDay'
    : url.includes('/chart/domestic/index/KPI200/day') ? 'k200Day' : url.includes('/chart/domestic/index/KPI200/minute') ? 'k200Min'
    : url.includes('/chart/domestic/index/KOSPI/minute') ? 'kospiMin'
    : url.includes('/api/index/KOSPI/trend') ? 'spot' : url.includes('/api/index/FUT/trend') ? 'fut'
      : url.includes('fred.stlouisfed.org') ? 'fred' : url.includes('dataviz.cnn.io/index/fearandgreed') ? 'cnn'
        : url.includes('finance.daum.net/api/investor/KOSPI/times') ? 'daumSpot' : url.includes('finance.daum.net/api/investor/future/times') ? 'daumFut'
          : url.includes('finance.daum.net/api/domestic/quotes') ? 'daumQuotes'
            : url.includes('finance.daum.net/api/investor/KOSPI/days') ? 'daumSpotDays' : url.includes('finance.daum.net/api/investor/future/days') ? 'daumFutDays'
              : url.includes('m.stock.naver.com/api/stock/') && url.includes('/trend?') ? 'naverStockTrend'
                : url.includes('data-dbg.krx.co.kr/svc/apis/drv/fut_bydd_trd') ? 'krx' : 'other';
  headersOf[route] = opt && opt.headers;
  const date = (/bizdate=(\d{8})/.exec(url) || /basDd=(\d{8})/.exec(url) || [])[1];
  const body = typeof reply[route] === 'function' ? reply[route](date) : reply[route];
  if (body instanceof Error) throw body;
  if (body && body.status) return { ok: false, status: body.status, json: async () => ({}), text: async () => '' };
  return { ok: true, status: 200, json: async () => body, text: async () => String(body ?? '') };
};

const netCalls = []; // Electron net.fetch(Chromium)로 나간 주소 — FRED · CNN 만
const handlers = loadMain({ globals: { fetch: fakeFetch, AbortSignal, Date: FixedDate },
  electron: { net: { fetch: (url, opt) => { netCalls.push(String(url)); return fakeFetch(url, opt); } } } });

const day = (d, close) => ({ localDate: d, closePrice: close, openPrice: close, highPrice: close, lowPrice: close });
const trend = (date, foreign) => ({ bizdate: date, personalValue: '+1', foreignValue: foreign, institutionalValue: '' });
const SPOT = { 20261023: '-9,811', 20261026: '-6,827', 20261027: '+4,080', 20261028: '+1,500' };
const FUT = { 20261023: '+4,514', 20261026: '-1,200', 20261027: '+6,185', 20261028: '-300' };
const FRED = 'observation_date,BAMLH0A0HYM2\n2026-10-21,3.27\n2026-10-22,\n2026-10-23,.\n2026-10-24,3.40\n';
// CNN 공포 · 탐욕 — 2026-11-03 브라우저에서 본 graphdata 의 쓰는 필드만. 기록의 끝은 1시간 간격이라 같은 날이 여러 점이다.
const CNN = {
  fear_and_greed: { score: 22.7285714285714, rating: 'extreme fear', timestamp: '2026-11-03T01:00:00+00:00', previous_close: 22.7285714285714,
    previous_1_week: 32.8857142857143, previous_1_month: 38.2, previous_1_year: 32.6 },
  fear_and_greed_historical: { data: [{ x: Date.parse('2026-10-30T00:00:00Z'), y: 30 }, { x: Date.parse('2026-10-31T00:00:00Z'), y: 25.5 },
    { x: Date.parse('2026-11-02T00:00:00Z'), y: 24 }, { x: Date.parse('2026-11-02T20:00:00Z'), y: 23 },
    { x: Date.parse('2026-11-03T01:00:00Z'), y: 22.7285714285714 }, { x: 'x', y: 1 }] },
};
const base = () => ({
  kospiDay: [day('20261023', 5550.3), day('20261026', 5469.47), day('20261027', 5641.17)],
  futDay: [day('20261023', 863.3), day('20261026', 850), day('20261027', 883.7)],
  k200Day: [day('20261023', 860.3), day('20261026', 848.6), day('20261027', 881.2)],
  // 오늘 1분봉 — 네이버 응답 순서가 섞여도 시각 순으로, 값이 없는 줄은 뺀다
  k200Min: [{ localDateTime: '20261027131600', currentPrice: 886.5 }, { localDateTime: '20261027131000', currentPrice: 885 },
    { localDateTime: '20261027131700', currentPrice: null }],
  kospiMin: [{ localDateTime: '20261027090100', currentPrice: 5600.5 }, { localDateTime: '20261027131600', currentPrice: 5641 }],
  spot: (d) => trend(d, SPOT[d]),
  fut: (d) => trend(d, FUT[d]),
  fred: FRED,
  cnn: CNN,
});
const extras = () => handlers['market:extras']({});
const trendDates = (kind) => calls.filter((u) => u.includes(`/api/index/${kind}/trend`)).map((u) => /bizdate=(\d{8})/.exec(u)[1]);

// --- 1. 수급은 거래일만 묻는다 ------------------------------------------------------------------
{
  NOW = kst('2026-10-27T15:00');
  reply = base();
  calls.length = 0;
  const r = await extras();
  check('수급은 거래일만 묻는다(10/24 · 10/25 없음)', same(trendDates('KOSPI'), ['20261023', '20261026', '20261027'])
    && same(trendDates('FUT'), ['20261023', '20261026', '20261027']), calls.join(' '));
  check('외국인 순매수 문자열을 숫자로 — 부호 · 쉼표', same(r.spotFlows?.map((f) => f.foreign), [-9811, -6827, 4080])
    && same(r.futFlows?.map((f) => f.foreign), [4514, -1200, 6185]), JSON.stringify(r.spotFlows));
  check('빈 값은 null', r.spotFlows?.[0].inst === null && r.spotFlows?.[0].personal === 1, JSON.stringify(r.spotFlows?.[0]));
  check('일별 종가 · HY OAS 모양', same(r.kospiDays?.map((d) => [d.date, d.close]), [['20261023', 5550.3], ['20261026', 5469.47], ['20261027', 5641.17]])
    && r.futDays?.length === 3 && r.ok === true && typeof r.at === 'string', JSON.stringify(r).slice(0, 200));
  check('코스피200 현물 일별 종가(베이시스용)', same(r.k200Days?.map((d) => [d.date, d.close]), [['20261023', 860.3], ['20261026', 848.6], ['20261027', 881.2]]),
    JSON.stringify(r.k200Days));
  check('코스피200 현물 오늘 1분 종가 — 시각(ms) 순, 빈 값은 뺀다(베이시스를 선물 시각에 맞출 때)',
    same(r.k200Min, [{ t: kst('2026-10-27T13:10'), close: 885 }, { t: kst('2026-10-27T13:16'), close: 886.5 }]), JSON.stringify(r.k200Min));
  check('분봉은 오늘 하루를 묻는다', calls.some((u) => u.includes('/index/KPI200/minute?startDateTime=202610270000&endDateTime=202610272359')),
    calls.filter((u) => u.includes('minute')).join(' '));
  // 수급 창의 코스피 선(2026-12-02) — 코스피 오늘 1분 종가
  check('코스피 오늘 1분 종가(수급 창의 코스피 선)', same(r.kospiMin, [{ t: kst('2026-10-27T09:01'), close: 5600.5 }, { t: kst('2026-10-27T13:16'), close: 5641 }])
    && calls.some((u) => u.includes('/index/KOSPI/minute?startDateTime=202610270000')), JSON.stringify(r.kospiMin));
  // CNN 공포 · 탐욕(2026-11-03) — 지금 값 · 비교 값과, 기록을 날마다 마지막 값으로 줄인 것(잘못된 점은 뺀다)
  check('CNN 공포 · 탐욕 모양', same(r.fearGreed, { score: 22.7285714285714, rating: 'extreme fear', at: '2026-11-03T01:00:00+00:00',
    prevClose: 22.7285714285714, week: 32.8857142857143, month: 38.2, year: 32.6, days: [30, 25.5, 23, 22.7285714285714] }), JSON.stringify(r.fearGreed));
  check('CNN 은 Electron net.fetch 로, User-Agent 를 바꾸지 않는다(FRED 처럼)',
    netCalls.some((u) => u.includes('dataviz.cnn.io')) && !JSON.stringify(headersOf.cnn || {}).includes('User-Agent'), JSON.stringify(headersOf.cnn));
}

// --- 1b. CNN 은 10분 기억, 실패하면 그 줄만 ------------------------------------------------------------
{
  const cnnCalls = () => calls.filter((u) => u.includes('dataviz.cnn.io')).length;
  NOW = kst('2026-10-27T15:09');
  calls.length = 0;
  await extras();
  check('10분 안에는 CNN 을 다시 묻지 않는다', cnnCalls() === 0, calls.join(' '));
  NOW = kst('2026-10-27T15:10');
  await extras();
  check('10분이 지나면 다시 묻는다', cnnCalls() === 1);
  reply = { ...base(), cnn: { fear_and_greed: { rating: 'fear' } } };
  NOW = kst('2026-10-27T15:21');
  let r = await extras();
  check('점수가 없으면 모양이 다른 응답 — fearGreed 만 null', r.ok === true && r.fearGreed === null && r.errors?.fearGreed === '모양이 다른 응답'
    && r.spotFlows?.length === 3, JSON.stringify(r.errors));
  reply = { ...base(), cnn: { status: 418 } };
  NOW = kst('2026-10-27T15:32');
  r = await extras();
  check('막히면 그 상태를 errors 에', r.fearGreed === null && r.errors?.fearGreed === 'HTTP 418', JSON.stringify(r.errors));
  reply = base();
}

// --- 2. final 은 한국 20:30 — 지난 날 · 확정된 오늘은 다시 묻지 않는다 -------------------------------------
// 예전 18:00 — 2026-09-14 KRX 애프터마켓(16:00~20:00)이 생긴 뒤 그날 투자자별 값이 20:00 까지 바뀌는지 확인하지 못해, 어느 쪽이든
// 틀리지 않게 20:30 으로 늦췄다(2026-11-02 사용자 결정).
{
  NOW = kst('2026-10-27T20:29');
  reply = base();
  calls.length = 0;
  let r = await extras();
  check('final 은 한국 20:30 — 20:29 의 오늘은 잠정', same(r.spotFlows.map((f) => f.final), [true, true, false]), JSON.stringify(r.spotFlows));
  check('지난 날은 다시 묻지 않는다(1번에서 확정) · 잠정인 오늘은 묻는다', same(trendDates('KOSPI'), ['20261027']), trendDates('KOSPI').join(' '));
  NOW = kst('2026-10-27T20:30');
  calls.length = 0;
  r = await extras();
  check('20:30 이면 오늘도 확정', r.spotFlows.at(-1).final === true && same(trendDates('KOSPI'), ['20261027']), JSON.stringify(r.spotFlows.at(-1)));
  calls.length = 0;
  NOW = kst('2026-10-27T20:31');
  await extras();
  check('확정된 오늘은 다시 묻지 않는다', trendDates('KOSPI').length === 0 && trendDates('FUT').length === 0, calls.join(' '));
}

// --- 3. FRED 빈 값 · 점은 건너뛴다, 6시간 기억 ------------------------------------------------------
{
  NOW = kst('2026-10-27T15:00') + 6 * 3600000 + 1; // 1번(15:00)에 받은 FRED 기억이 막 지났다 — 여기서 새로 받는다
  calls.length = 0;
  const r = await extras();
  check('기억이 지나 FRED 를 새로 받았다', calls.some((u) => u.includes('fred')));
  check('FRED 빈 값 · 점은 건너뛴다', same(r.hyOas, [{ date: '20261021', value: 3.27 }, { date: '20261024', value: 3.4 }]), JSON.stringify(r.hyOas));
  // 장단기 금리차(T10Y2Y, 2026-11-03)도 같은 FRED 길 — 가짜 네트워크는 FRED 주소에 같은 CSV 를 준다
  check('장단기 금리차는 FRED T10Y2Y', calls.some((u) => u.includes('fredgraph.csv?id=T10Y2Y'))
    && same(r.curve, [{ date: '20261021', value: 3.27 }, { date: '20261024', value: 3.4 }]), JSON.stringify(r.curve));
  // Electron 44 의 Node fetch 는 FRED 에서 답이 없고(20초), net.fetch 에 User-Agent 를 바꿔 달면 HTTP2 오류다(2026-11-02 실측)
  check('FRED · CNN 은 Electron net.fetch 로, 다른 출처는 Node fetch 로', netCalls.length > 0
    && netCalls.every((u) => u.includes('fred.stlouisfed.org') || u.includes('dataviz.cnn.io')), netCalls.join(' '));
  check('FRED 요청은 User-Agent 를 바꾸지 않는다', !JSON.stringify(headersOf.fred || {}).includes('User-Agent'), JSON.stringify(headersOf.fred));
  calls.length = 0;
  const fetchedAt = NOW;
  NOW = fetchedAt + 5 * 3600000;
  await extras();
  check('6시간 안에는 FRED 를 다시 묻지 않는다', !calls.some((u) => u.includes('fred')), calls.join(' '));
  NOW = fetchedAt + 6 * 3600000;
  await extras();
  check('6시간이 지나면 다시 묻는다', calls.some((u) => u.includes('fred')));
}

// --- 4. 출처 하나가 실패해도 나머지는 온다 ------------------------------------------------------------
{
  NOW = kst('2026-10-28T09:30');
  reply = { ...base(), fred: { status: 500 } };
  reply.kospiDay = [...reply.kospiDay, day('20261028', 5650)];
  NOW += 7 * 3600000; // FRED 기억(6시간)이 지나서 다시 묻게
  let r = await extras();
  check('FRED 가 500 이면 hyOas 만 null', r.ok === true && r.hyOas === null && r.spotFlows?.length === 4 && r.kospiDays?.length === 4,
    JSON.stringify(r).slice(0, 200));
  // 실패한 부분은 errors 에 이유(한글 문구) — 지표 화면이 빈 줄 메모에 적는다(2026-11-02)
  check('실패한 부분의 이유를 errors 에', r.errors?.hyOas === 'HTTP 500' && !('spotFlows' in r.errors) && !('kospiDays' in r.errors),
    JSON.stringify(r.errors));
  reply = { ...base(), fred: new Error('net::ERR_INTERNET_DISCONNECTED') }; // Electron net.fetch 는 Chromium 오류 코드로 실패한다
  NOW += 7 * 3600000;
  r = await extras();
  check('net.fetch 의 Chromium 오류는 한글로 — 코드는 괄호에', r.errors?.hyOas === '네트워크 오류 (ERR_INTERNET_DISCONNECTED)', JSON.stringify(r.errors));
  reply = { ...base(), kospiDay: new TypeError('fetch failed') };
  NOW += 7 * 3600000;
  r = await extras();
  check('코스피 일봉이 실패하면 수급도 null(거래일을 모른다) — 선물 일봉 · HY OAS 는 온다', r.ok === true && r.spotFlows === null
    && r.futFlows === null && r.kospiDays === null && r.futDays?.length === 3 && r.hyOas?.length === 2, JSON.stringify(r).slice(0, 200));
  check('수급의 이유는 코스피 일봉의 실패', r.errors?.spotFlows === '네트워크 연결 실패' && r.errors?.futFlows === '네트워크 연결 실패'
    && r.errors?.kospiDays === '네트워크 연결 실패' && !('hyOas' in r.errors), JSON.stringify(r.errors));
  reply = { kospiDay: new TypeError('fetch failed'), futDay: new TypeError('fetch failed'), spot: new TypeError('x'), fut: new TypeError('x'), fred: { status: 500 } };
  NOW += 7 * 3600000;
  r = await extras();
  check('모두 실패하면 ok: false', r.ok === false && typeof r.error === 'string', JSON.stringify(r));
}

// --- 5. 모양이 다른 수급 응답은 그날을 뺀다 --------------------------------------------------------------
{
  NOW = kst('2026-11-02T10:00');
  reply = base();
  reply.kospiDay = [day('20261029', 5700), day('20261030', 5710), day('20261102', 5720)];
  reply.spot = (d) => (d === '20261030' ? { detailCode: 'invalid', message: '...' } : trend(d, '+1,000'));
  reply.fut = (d) => (d === '20261029' ? trend('20261028', '+5') : trend(d, '-2')); // 다른 날의 값이 오면 그날도 뺀다
  const r = await extras();
  check('모양이 다른 수급 응답은 그날을 뺀다', same(r.spotFlows?.map((f) => f.date), ['20261029', '20261102']), JSON.stringify(r.spotFlows));
  check('묻지 않은 날의 값이 오면 그날을 뺀다', same(r.futFlows?.map((f) => f.date), ['20261030', '20261102']), JSON.stringify(r.futFlows));
}

// --- 7. 셋 다 0 인 수급은 아직 없는 값이다 ---------------------------------------------------------------
// 리뷰(2026-10-27): 확정된 날에 0 이 한 번 오면 그대로 기억해 앱을 다시 켤 때까지 연속 일수 · 판정이 틀렸다(네이버는 값이 없을 때도
// 오류 대신 0 을 준다 — 휴장일 · 미래 날짜 실측). 외국인 · 기관 · 개인이 셋 다 0 이면 그날을 빼고 기억하지 않는다 — 다음에 다시 묻는다.
{
  NOW = kst('2026-11-03T19:00');
  reply = base();
  reply.kospiDay = [day('20261103', 5800)];
  reply.futDay = [day('20261103', 900)];
  reply.spot = (d) => ({ bizdate: d, personalValue: '0', foreignValue: '0', institutionalValue: '0' });
  calls.length = 0;
  let r = await extras();
  check('셋 다 0 인 날은 뺀다', same(r.spotFlows, []), JSON.stringify(r.spotFlows));
  reply.spot = (d) => trend(d, '+2,000');
  calls.length = 0;
  r = await extras();
  check('0 이었던 날은 기억하지 않아 다시 묻는다', same(trendDates('KOSPI'), ['20261103']) && r.spotFlows?.[0]?.foreign === 2000,
    `${trendDates('KOSPI').join(' ')} ${JSON.stringify(r.spotFlows)}`);
  reply.spot = (d) => ({ bizdate: d, personalValue: '+120', foreignValue: '0', institutionalValue: '-120' });
  NOW = kst('2026-11-04T19:00');
  reply.kospiDay = [day('20261104', 5810)];
  r = await extras();
  check('외국인만 0 이면 진짜 0 이다(둔다)', r.spotFlows?.[0]?.foreign === 0, JSON.stringify(r.spotFlows));
}

// --- 8. 장중 수급(다음 금융) — 지표 화면의 '코스피 장중 수급' 묶음, 2026-10-30 사용자 요청 ---------------------------------
// 네이버 수급은 날짜마다 값 하나라 장중 흐름이 없다. 응답 모양은 2026-10-30 브라우저 실측에서 쓰는 필드만 옮겼다 — 현물은 원(최신이 앞),
// 선물도 금액(type=PRICE, 원 — 처음에는 계약수였는데 현물과 단위가 달라 견주기 어려웠다, 사용자 요청), 프로그램은 코스피(KGG01P)의 지금 값 하나.
const spotRow = (t, i, f, inst, corp, pension, etcForeign = 0) => ({ date: `2026-10-30 ${t}:00`, time: `${t}:00`,
  individualStraightPurchasePrice: i * 1e8, foreignStraightPurchasePrice: f * 1e8, institutionStraightPurchasePrice: inst * 1e8,
  details: { ETC_CORPORATION: corp * 1e8, PENSION_FUND: pension * 1e8, ETC_FOREIGN: etcForeign * 1e8, BANK: 0 } });
const futRow = (t, p, f, inst, corp, pension) => ({ date: `2026-10-30 ${t}:00`, privateSettlement: p * 1e8, foreignSettlement: f * 1e8,
  institutionalSettlement: inst * 1e8, etcCorporationSettlement: corp * 1e8, pensionFundInvestment: pension * 1e8 });
{
  NOW = kst('2026-10-30T14:30');
  reply = {
    ...base(),
    daumSpot: { code: 200, data: [spotRow('14:25', 7761, -13737, 3670, 2306, 4853),
      spotRow('14:01', 0, -12854, 2845, 2159, 3446), // 한 칸이 0 으로 빈 줄(실측) — 합이 0 이 아니다
      { date: null }, spotRow('13:55', 8000, -12500, 2500, 1990, 3000, 10)] },
    daumFut: { code: 200, data: [futRow('14:25', 434, 203, -541, -96, 130), futRow('08:45', 5, -5, 0, 0, 0)] },
    daumQuotes: [{ symbolCode: 'K2G01P', investorSummary: { programStraightPurchasePrice: null } },
      { symbolCode: 'KGG01P', investorSummary: { programStraightPurchasePrice: -419e8 } }],
  };
  calls.length = 0;
  let r = await extras();
  check('다음 금융 세 주소를 묻는다 — 현물은 그날 하루치(세부 포함), 선물도 하루치', [
    'finance.daum.net/api/investor/KOSPI/times?market=KOSPI&page=1&perPage=400&details=true&pagination=true',
    'finance.daum.net/api/investor/future/times?page=1&perPage=400&terms=times&pagination=true&type=PRICE',
    'finance.daum.net/api/domestic/quotes?summary=true&changeStatistics=true'].every((u) => calls.some((c) => c.endsWith(u))),
  calls.filter((c) => c.includes('daum')).join(' '));
  check('브라우저처럼 Referer 를 붙인다(없으면 막힌다)', ['daumSpot', 'daumFut', 'daumQuotes']
    .every((k) => headersOf[k] && headersOf[k].Referer === 'https://finance.daum.net/'), JSON.stringify(headersOf.daumSpot));
  check('현물: 억 원 · 시각 오름차순 · 빈 줄(합이 어긋난 줄)과 날짜 없는 줄은 뺀다', same(r.intraday?.spot, [
    { t: kst('2026-10-30T13:55'), individual: 8000, foreign: -12500, institution: 2500, pension: 3000, corp: 1990 },
    { t: kst('2026-10-30T14:25'), individual: 7761, foreign: -13737, institution: 3670, pension: 4853, corp: 2306 }]), JSON.stringify(r.intraday?.spot));
  check('선물: 억 원 · 시각 오름차순', same(r.intraday?.fut, [
    { t: kst('2026-10-30T08:45'), individual: 5, foreign: -5, institution: 0, pension: 0, corp: 0 },
    { t: kst('2026-10-30T14:25'), individual: 434, foreign: 203, institution: -541, pension: 130, corp: -96 }]), JSON.stringify(r.intraday?.fut));
  check('프로그램: 코스피의 지금 값(억 원)', r.intraday?.program === -419, JSON.stringify(r.intraday?.program));

  // 오늘 잠정(20:30 전)은 다음 금융 장중 수급(실시간)의 마지막 값 — 네이버 선물 수급은 20분 늦어 같은 화면의 장중 수급 줄과 갈렸다
  // (2026-12-08 14:54 사용자 화면: 네이버 오늘 잠정 +148억 = 다음 금융의 14:34 값, 다음 금융 14:54 는 -137억)
  reply.kospiDay = [...base().kospiDay, day('20261030', 5600)];
  reply.spot = (d) => (d === '20261030' ? trend(d, '-12,000') : trend(d, SPOT[d]));
  reply.fut = (d) => (d === '20261030' ? trend(d, '+148') : trend(d, FUT[d]));
  // 새로 띄운 main — 앞 구획(5)이 10/30 선물을 확정으로 기억해 두었다
  const fresh = loadMain({ globals: { fetch: fakeFetch, AbortSignal, Date: FixedDate }, electron: { net: { fetch: fakeFetch } } });
  r = await fresh['market:extras']({});
  const todayFut = r.futFlows?.at(-1);
  check('오늘 잠정 선물은 다음 금융 장중의 마지막 값(14:25 외국인 +203 · 개인 434 · 기관 -541) — 네이버의 20분 늦은 +148 대신',
    todayFut?.date === '20261030' && todayFut.final === false && todayFut.foreign === 203 && todayFut.personal === 434 && todayFut.inst === -541
    && todayFut.at === kst('2026-10-30T14:25'), JSON.stringify(todayFut));
  const todaySpot = r.spotFlows?.at(-1);
  check('현물 오늘 잠정도 같은 규칙', todaySpot?.foreign === -13737 && todaySpot.personal === 7761 && todaySpot.inst === 3670
    && todaySpot.at === kst('2026-10-30T14:25'), JSON.stringify(todaySpot));
  const past = r.futFlows?.find((f) => f.date === '20261027');
  check('확정된 지난 날은 네이버 그대로', past?.foreign === 6185 && past.final === true && !('at' in past), JSON.stringify(past));
  const keepSpot = reply.daumSpot;
  reply.daumSpot = { code: 200, data: [{ ...spotRow('15:30', 1, -1, 0, 0, 0), date: '2026-10-29 15:30:00' }] };
  r = await fresh['market:extras']({});
  check('다음 금융의 마지막 값이 다른 날이면(장 전 — 아직 어제) 네이버 그대로', r.spotFlows?.at(-1).foreign === -12000 && !('at' in r.spotFlows.at(-1)),
    JSON.stringify(r.spotFlows?.at(-1)));
  Object.assign(reply, { daumSpot: keepSpot, kospiDay: base().kospiDay, spot: base().spot, fut: base().fut });

  reply.daumQuotes = { status: 500 };
  reply.daumFut = new TypeError('fetch failed');
  r = await extras();
  check('하나가 실패하면 그것만 null', r.intraday?.program === null && r.intraday?.fut === null && r.intraday?.spot?.length === 2,
    JSON.stringify(r.intraday));
  reply.daumSpot = { status: 403 };
  r = await extras();
  check('셋 다 실패하면 장중 수급 부분이 null(나머지는 온다)', r.ok === true && r.intraday === null && r.kospiDays?.length === 3,
    JSON.stringify(r).slice(0, 160));
}

// --- 8b. 지난 장중 수급을 날마다 모아 둔다(2026-11-18 사용자 요청) ---------------------------------------------
// 다음 금융은 그날 것만 준다 — 마감 뒤(16:00) · 다음 날 받은 그날 것만 파일(intraday.json)에 두고, 오늘 장중 것은 두지 않는다. 최근 20일.
{
  const made = []; // 장중 수급 Store 를 만들 때 넘긴 옵션(설정 Store 는 뺀다)
  let intra = null;
  let writes = 0;
  let broken = false;
  class MemStore {
    constructor(o) { this.d = {}; if (o.name === 'intraday') { made.push(o); intra = this; } }
    get(k) { return structuredClone(this.d[k]); }
    set(k, v) { if (this === intra) { if (broken) throw new Error('디스크 가득'); writes++; } this.d[k] = structuredClone(v); }
  }
  const h = loadMain({ globals: { fetch: fakeFetch, AbortSignal, Date: FixedDate }, store: MemStore,
    electron: { net: { fetch: fakeFetch } } });
  const rowsOn = (d) => ({
    daumSpot: { code: 200, data: [{ date: `${d} 15:30:00`, individualStraightPurchasePrice: 1e8, foreignStraightPurchasePrice: -1e8,
      institutionStraightPurchasePrice: 0, details: { ETC_CORPORATION: 0, PENSION_FUND: 0, ETC_FOREIGN: 0 } }] },
    daumFut: { code: 200, data: [{ date: `${d} 15:45:00`, privateSettlement: 2e8, foreignSettlement: -2e8, institutionalSettlement: 0,
      etcCorporationSettlement: 0 }] },
    // 프로그램 — 지금 누적값 하나에 그 날짜가 붙어 온다
    daumQuotes: [{ symbolCode: 'KGG01P', date: d, investorSummary: { programStraightPurchasePrice: 5e8 } }],
    kospiMin: [{ localDateTime: `${d.replace(/-/g, '')}090100`, currentPrice: 5700 }],
  });
  const past = async () => Object.keys((await h['market:intradayPast']()).days);
  check('파일은 처음 쓸 때 만든다 — 설정 옆 intraday.json, 깨졌으면 비우고 시작', made.length === 0);
  reply = { ...base(), ...rowsOn('2026-10-30') };
  NOW = kst('2026-10-30T14:30');
  await h['market:extras']({});
  check('오늘 장중 것은 두지 않는다', same(await past(), []) && writes === 0, JSON.stringify(intra?.d));
  check('Store 옵션', made.length === 1 && made[0].name === 'intraday' && made[0].clearInvalidConfig === true, JSON.stringify(made));
  NOW = kst('2026-10-30T16:05');
  const r16 = await h['market:extras']({});
  check('프로그램 값에 그 날', r16.intraday?.program === 5 && r16.intraday?.programDay === '20261030', JSON.stringify(r16.intraday));
  check('16:00 뒤의 프로그램 값은 그날 값으로 둔다', (await h['market:intradayPast']()).program?.['20261030'] === 5, JSON.stringify(intra?.d.program));
  check('16:00 뒤의 오늘 것은 둔다 — 현물 · 선물 그대로', same(await past(), ['20261030'])
    && same(intra.d.days['20261030'].spot, [{ t: kst('2026-10-30T15:30'), individual: 1, foreign: -1, institution: 0, pension: 0, corp: 0 }])
    && intra.d.days['20261030'].fut.length === 1, JSON.stringify(intra?.d));
  // 지난 날에도 수급 창의 코스피 선(2026-12-02 사용자) — 그날 현물을 둘 때 그날 코스피 1분 종가도(네이버 분봉은 그날 것을 날짜로 묻는다)
  check('그날 코스피 1분 종가도 같이 둔다', same(intra.d.days['20261030'].kospi, [{ t: kst('2026-10-30T09:01'), close: 5700 }])
    && calls.some((u) => u.includes('/index/KOSPI/minute?startDateTime=202610300000')), JSON.stringify(intra?.d.days['20261030'].kospi));
  NOW = kst('2026-10-31T08:00');
  await h['market:extras']({});
  check('같은 것을 다시 받으면 파일을 다시 쓰지 않는다(장중 수급 · 프로그램 한 번씩)', writes === 2, `${writes}번`);
  // 08:45 ~ 09:01 — 선물은 새 날, 현물은 아직 어제 것. 줄마다 그 마지막 시각의 날에 둔다(오늘 선물은 장중이라 두지 않는다)
  reply = { ...base(), ...rowsOn('2026-10-31'), daumSpot: rowsOn('2026-10-30').daumSpot };
  NOW = kst('2026-10-31T08:50');
  await h['market:extras']({});
  check('어제 현물은 그대로, 오늘 장중 선물 · 프로그램은 두지 않는다', same(await past(), ['20261030']) && writes === 2
    && same(Object.keys(intra.d.program), ['20261030']), `${writes}번`);
  broken = true;
  NOW = kst('2026-10-31T16:10');
  reply = { ...base(), ...rowsOn('2026-10-31') };
  let r = await h['market:extras']({});
  check('저장에 실패해도 지표 화면의 장중 수급은 온다', r.intraday?.spot?.length === 1 && same(await past(), ['20261030']), JSON.stringify(r.intraday));
  broken = false;
  for (let i = 1; i <= 25; i++) {
    const d = new Date(Date.UTC(2026, 11, i)).toISOString().slice(0, 10);
    reply = { ...base(), ...rowsOn(d) };
    NOW = kst(`${d}T17:00`);
    await h['market:extras']({});
  }
  const kept = await past();
  check('최근 20일만 남는다', kept.length === 20 && kept[0] === '20261206' && kept.at(-1) === '20261225', `${kept.length} ${kept[0]}..${kept.at(-1)}`);
  check('프로그램은 날마다 숫자 하나라 모두 둔다', Object.keys(intra.d.program).length === 26, String(Object.keys(intra.d.program).length));
  reply = base();
}

// --- 8c. KRX 일별(2026-12-02 사용자) — 코스피200 선물 미결제약정 · VKOSPI. 인증키는 설정에서 넣는다(krx:set — Electron safeStorage 로
// 암호화해 설정 Store 의 krxKey, 백업 · state:get 에 없다). 키가 있을 때만, 받는 동안 지표 화면을 기다리게 하지 않는다. 지난 날은 바뀌지 않아
// 파일(krx.json 의 days)에 두고 다시 묻지 않는다 — 차트(1M ~ 3Y · 전체, 2026-12-03 사용자)를 위해 3년치까지, 처음 한 번 최근 날부터 거슬러 받는다.
// 최근 7일 안의 빈 응답은 '아직 안 올라옴'일 수 있어 두지 않고 다음에 다시 묻는다(그보다 앞의 빈 날은 휴장일로 둔다).
{
  const krxDisk = {};
  const conf = {}; // 설정 Store — 다시 켜도 남는다
  class MemStore {
    constructor(o) { this.d = o.name === 'krx' ? krxDisk : o.name ? {} : conf; }
    get(k) { return structuredClone(this.d[k]); }
    set(k, v) { if (typeof k === 'object') Object.assign(this.d, structuredClone(k)); else this.d[k] = structuredClone(v); }
    delete(k) { delete this.d[k]; }
  }
  let available = true;
  const fakeSafe = {
    isEncryptionAvailable: () => available,
    encryptString: (s) => Buffer.from(`enc:${s}`),
    decryptString: (b) => Buffer.from(b).toString().slice(4),
  };
  const krxRows = (d, oi, vk) => ({ OutBlock_1: [
    { BAS_DD: d, PROD_NM: '변동성지수 선물', MKT_NM: '정규', ISU_NM: '변동성지수 F 202612', SPOT_PRC: String(vk), ACC_OPNINT_QTY: '31' },
    { BAS_DD: d, PROD_NM: '코스피200 선물', MKT_NM: '정규', ISU_NM: '코스피200 F 202703 (주간)', ACC_OPNINT_QTY: '9,634' },
    { BAS_DD: d, PROD_NM: '코스피200 선물', MKT_NM: '정규', ISU_NM: '코스피200 F 202612 (주간)', ACC_OPNINT_QTY: String(oi), TDD_CLSPRC: '757.15', SPOT_PRC: '758.51' },
    { BAS_DD: d, PROD_NM: '코스피200 선물', MKT_NM: '정규', ISU_NM: '코스피200 SP 2612-2703 (주간)', ACC_OPNINT_QTY: '' },
    { BAS_DD: d, PROD_NM: '코스피200 선물', MKT_NM: '야간', ISU_NM: '코스피200 F 202612 (야간)', ACC_OPNINT_QTY: '999' },
  ] });
  const krxAsked = () => calls.filter((u) => u.includes('data-dbg.krx.co.kr'));
  const settleKrx = () => new Promise((r) => setTimeout(r, 300));
  const chartOf = (hh, symbol, range) => hh['yf:chart']({}, { symbol, range, interval: '1d' });
  NOW = kst('2026-12-02T10:00');
  reply = { ...base(), krx: (d) => (d === '20261202' ? { OutBlock_1: [] } : d === '20261201' ? krxRows(d, 180000, 60.1)
    : d === '20261103' ? { OutBlock_1: [] } : krxRows(d, 170000, 55)) };

  const load = () => loadMain({ globals: { fetch: fakeFetch, AbortSignal, Date: FixedDate }, store: MemStore, electron: { safeStorage: fakeSafe } });
  let h = load();
  calls.length = 0;
  const none = await h['market:extras']({});
  await settleKrx();
  check('KRX 키가 없으면 묻지 않고 krx 는 null(줄을 그리지 않는다)', none.krx === null && krxAsked().length === 0, JSON.stringify(none.krx));
  check('키가 없으면 상태도 키 없음', (await h['krx:status']()).configured === false);
  check('키가 없으면 차트도 실패(네트워크 없이)', (await chartOf(h, '^VKOSPI', '1mo')).ok === false && krxAsked().length === 0);
  // 줄바꿈 · 한글 같은 글자가 섞인 키는 저장하지 않는다 — 요청 머리글로 보낼 때 Node 가 그 값을 담은 오류를 내 상태 줄에 키가 보일 수 있었다
  for (const bad of ['   ', '', 'x'.repeat(201), 7, null, 'AB\nCD', 'AB CD', '키한글']) {
    check(`잘못된 키는 저장하지 않는다 ${JSON.stringify(bad)?.slice(0, 20)}`, (await h['krx:set']({}, bad)).ok === false && !('krxKey' in conf));
  }
  check('키 저장 — 다듬어서, 저장소에는 암호문만', (await h['krx:set']({}, ' KEY1 \n')).ok === true && !JSON.stringify(conf).includes('KEY1')
    && Buffer.from(conf.krxKey, 'base64').toString() === 'enc:KEY1', JSON.stringify(conf));
  check('상태 · state:get(백업이 읽는 목록)에 키가 없다', !JSON.stringify(await h['krx:status']()).includes('KEY1') && !('krxKey' in (await h['state:get']())));

  calls.length = 0;
  let r = await h['market:extras']({});
  check('처음에는 받는 동안 기다리지 않는다 — 빈 목록으로 먼저 온다', r.krx && Array.isArray(r.krx.days) && r.krx.days.length === 0, JSON.stringify(r.krx));
  await settleKrx();
  check('키는 다듬어 AUTH_KEY 머리글로', headersOf.krx?.AUTH_KEY === 'KEY1', JSON.stringify(headersOf.krx));
  const askedDays = krxAsked().map((u) => /basDd=(\d{8})/.exec(u)[1]);
  check('평일만, 최근 날부터 3년치까지 묻는다', askedDays.every((d) => { const w = new Date(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}T00:00:00Z`).getUTCDay(); return w > 0 && w < 6; })
    && askedDays[0] === '20261202' && askedDays.includes('20261104') && askedDays.every((d) => d >= '20231202') && askedDays.some((d) => d <= '20231206')
    && askedDays.length > 700 && askedDays.length < 800, `${askedDays.length} ${askedDays[0]}..${askedDays.at(-1)}`);
  r = await h['market:extras']({});
  const last = r.krx?.days?.at(-1);
  check('마지막은 앞 거래일 — 오늘(아직 안 올라옴)은 없다', last?.date === '20261201', JSON.stringify(last));
  check('근월물 · 전체(정규장, 스프레드 · 야간 빼고) 미결제약정과 VKOSPI', last?.oi === 180000 && last?.oiAll === 189634 && last?.vkospi === 60.1, JSON.stringify(last));
  check('최근 25거래일까지', r.krx.days.length <= 25 && r.krx.days.length >= 20, String(r.krx.days.length));
  check('지난 빈 날(7일 넘게 앞)은 휴장일로 두고, 최근 빈 날은 두지 않는다', krxDisk.days && krxDisk.days['20261103'] === null && !('20261202' in krxDisk.days),
    Object.keys(krxDisk.days || {}).length);
  const st = await h['krx:status']();
  check('상태에 받은 마지막 날', st.configured === true && st.last === '20261201' && st.error === null, JSON.stringify(st));
  // 차트(2026-12-03 사용자) — 공포 · 탐욕처럼 날마다 값 하나를 시 · 고 · 저 · 종가 같은 봉으로, 시각은 그날 00:00 UTC(국내 일봉처럼)
  let ch = await chartOf(h, '^VKOSPI', '1mo');
  check('VKOSPI 차트 — 받아 둔 날마다 값', ch.ok && ch.closes.at(-1) === 60.1 && ch.times.at(-1) === Date.UTC(2026, 11, 1) && ch.closes.length >= 20,
    JSON.stringify(ch).slice(0, 160));
  ch = await chartOf(h, '^K200OI', '5y');
  check('미결제약정 차트 — 전체 월물 합, 긴 기간은 받아 둔 3년치', ch.ok && ch.closes.at(-1) === 189634 && ch.closes.length > 700, String(ch.closes?.length));
  const before = krxAsked().length;
  await chartOf(h, '^VKOSPI', '3mo');
  check('차트는 네트워크를 쓰지 않는다(받아 둔 것)', krxAsked().length === before);

  calls.length = 0;
  NOW = kst('2026-12-02T10:20');
  await h['market:extras']({});
  await settleKrx();
  check('30분 안에는 다시 묻지 않는다', krxAsked().length === 0, krxAsked().join(' '));
  NOW = kst('2026-12-02T10:31');
  await h['market:extras']({});
  await settleKrx();
  check('30분이 지나면 아직 없는 날(오늘)만 묻는다', krxAsked().length === 1 && krxAsked()[0].endsWith('basDd=20261202'), krxAsked().join(' '));

  calls.length = 0;
  h = load(); // 다시 켜도 지난 날은 파일에서
  await h['market:extras']({});
  await settleKrx();
  check('다시 켜도 지난 날은 묻지 않는다', krxAsked().length === 1 && krxAsked()[0].endsWith('basDd=20261202'), krxAsked().join(' '));

  reply = { ...base(), krx: { status: 401 } };
  krxDisk.days = {};
  h = load();
  calls.length = 0;
  await h['market:extras']({});
  await settleKrx();
  check('키가 거절되면 그 차례도 바로 멈춘다(3년치를 다 묻지 않는다)', krxAsked().length <= 3, krxAsked().length);
  r = await h['market:extras']({});
  check('받지 못하면 빈 목록과 이유(나머지 지표는 온다)', r.krx?.days.length === 0 && /^HTTP 401 — 인증키/.test(r.krx?.error) && r.kospiDays?.length > 0, JSON.stringify(r.krx));
  check('상태에도 그 이유', /^HTTP 401/.test((await h['krx:status']()).error));
  // 키가 틀렸으면(401 · 403) 키를 바꿀 때까지 다시 묻지 않는다 — 30분마다 25건씩 하루 1,000건 넘게 실패 요청을 보내 KRX 가 막을 수 있었다
  calls.length = 0;
  NOW += 31 * 60000;
  await h['market:extras']({});
  await settleKrx();
  check('키가 거절되면 30분이 지나도 다시 묻지 않는다', krxAsked().length === 0, krxAsked().length);
  reply = { ...base(), krx: (d) => krxRows(d, 170000, 55) };
  await h['krx:set']({}, 'KEY3');
  await h['market:extras']({});
  await settleKrx();
  check('키를 바꾸면 다시 묻는다', krxAsked().length > 0 && headersOf.krx?.AUTH_KEY === 'KEY3', krxAsked().length);

  check('키 지우기 — 줄이 없어진다', (await h['krx:clear']()).ok === true && !('krxKey' in conf) && (await h['market:extras']({})).krx === null);
  available = false;
  const off = await h['krx:set']({}, 'KEY2');
  check('암호화를 못 쓰면 저장하지 않는다(평문 금지)', off.ok === false && /암호화/.test(off.error) && !('krxKey' in conf), JSON.stringify(off));
  reply = base();
}

// --- 6. 데드캣 점검 판정(market-check.js — 순수 함수) ---------------------------------------------------
// 기준(설계 ③): 외국인 현물 2거래일 연속 · SOX 직전 20거래일 최고 돌파 / 최저의 3% 이내 · 원/달러 5일 +1% · VIX 5일 +15% 또는
// 하루 +10% · HY OAS 5영업일 +0.25%p · 미국채 5일 ±10bp 안정 / +20bp 위험. 경계값은 부동소수 오차에도 같은 쪽으로 판정해야 한다.
{
  const { marketChecks, CHECK } = createRequire(import.meta.url)('../market-check.js');
  const verdictOf = (input, key) => marketChecks(input).find((c) => c.key === key);
  const v = (input, key) => verdictOf(input, key).verdict;
  const series = (base, now) => ({ now, closes: [base, base, base, base, base, base], dayPct: 0 }); // 마지막 봉 앞 다섯 번째 = base
  check('판정 키와 순서', same(marketChecks({}).map((c) => c.key), ['spot', 'futures', 'sox', 'usdkrw', 'vix', 'hyoas', 'us10y'])
    && marketChecks({}).every((c) => c.verdict === null && c.detail === '데이터 부족'));
  check('기준 숫자', CHECK.LOOKBACK === 5 && CHECK.USD_RISK === 0.01 && CHECK.VIX_RISK_5D === 0.15 && CHECK.VIX_RISK_DAY === 10
    && CHECK.OAS_RISK === 0.25 && CHECK.TNX_CALM_BP === 10 && CHECK.TNX_RISK_BP === 20 && CHECK.SOX_DAYS === 20 && CHECK.SOX_NEAR_LOW === 0.03);

  check('원/달러: 보합 good · +0.999% neutral · +1% risk', same(['1000', '1009.99', '1010'].map((n) => v({ usdkrw: series(1000, Number(n)) }, 'usdkrw')),
    ['good', 'neutral', 'risk']));
  check('원/달러 근거', /1,000\.00 → 지금 1,010\.00 \(\+1\.00%\)/.test(verdictOf({ usdkrw: series(1000, 1010) }, 'usdkrw').detail),
    verdictOf({ usdkrw: series(1000, 1010) }, 'usdkrw').detail);
  check('VIX: 하락 good · +14.95% neutral · +15% risk(23/20 은 부동소수로 0.1499…)', same([19.9, 22.99, 23].map((n) => v({ vix: series(20, n) }, 'vix')),
    ['good', 'neutral', 'risk']));
  check('VIX: 하루 +10% 면 5일 +2.5% 여도 risk', v({ vix: { ...series(20, 20.5), dayPct: 10 } }, 'vix') === 'risk');
  const oas = (now) => ({ hyOas: [3.1, 3.2, 3.2, 3.3, 3.3, now].map((value, i) => ({ date: `2026102${i}`, value })) });
  check('HY OAS: 3.10 → 3.10 neutral · 3.09 good · 3.35 risk(+0.25%p)', same([3.1, 3.09, 3.35].map((n) => v(oas(n), 'hyoas')),
    ['neutral', 'good', 'risk']));
  check('HY OAS: 다섯 개뿐이면 판정 불가', v({ hyOas: oas(3.2).hyOas.slice(1) }, 'hyoas') === null);
  check('미국채: +10bp good · +19bp neutral · +20bp risk(5.10-4.90 은 0.1999…)', same([5.0, 5.09, 5.1].map((n) => v({ us10y: series(4.9, n) }, 'us10y')),
    ['good', 'neutral', 'risk']));
  check('미국채: 크게 내려도(-25bp) 위험은 아니다(상승만 위험) — 안정도 아니다', v({ us10y: series(4.9, 4.65) }, 'us10y') === 'neutral');
  // 야후 금리 종가는 float32 값이다 — 4.235 가 4.235000133514404 로 와서 4.435 와의 차가 19.99998bp(보이는 값은 +20.0bp)
  const f32 = Math.fround(4.235);
  check('미국채: 야후 float32 잡음에도 보이는 +20.0bp 는 risk · +10.0bp 는 good', v({ us10y: series(f32, 4.435) }, 'us10y') === 'risk'
    && v({ us10y: series(f32, 4.335) }, 'us10y') === 'good', `${f32} ${verdictOf({ us10y: series(f32, 4.435) }, 'us10y').detail}`);
  const sox = (now, n = 21) => ({ sox: { now, closes: [...Array.from({ length: 20 }, (_, i) => 100 + i), 119.5].slice(-n), dayPct: 0 } });
  check('SOX: 직전 20거래일 최고 돌파 good · 최저의 3% 이내 risk · 그사이 neutral', same([120, 103, 110].map((n) => v(sox(n), 'sox')),
    ['good', 'risk', 'neutral']));
  check('SOX: 일봉 20개뿐이면 판정 불가', v(sox(120, 20), 'sox') === null);

  const f = (date, foreign, final = true) => ({ date, foreign, final });
  const kospi = [{ date: '20261022', close: 100 }, { date: '20261023', close: 101 }, { date: '20261026', close: 102 }, { date: '20261027', close: 101 }];
  check('현물: 잠정치는 판정에 쓰지 않는다 — 마지막 두 확정(+1 · +2)이면 good',
    v({ spotFlows: [f('20261022', -1), f('20261023', 1), f('20261026', 2), f('20261027', -5, false)], kospiDays: kospi }, 'spot') === 'good');
  check('현물: 코스피가 오른 날(10/23) 외국인 순매도면 risk', v({ spotFlows: [f('20261022', 1), f('20261023', -3)], kospiDays: kospi }, 'spot') === 'risk');
  check('현물: 코스피가 내린 날 순매도면 neutral', v({ spotFlows: [f('20261026', 1), f('20261027', -3)], kospiDays: kospi }, 'spot') === 'neutral');
  check('현물: 확정일이 하나뿐이면 판정 불가', v({ spotFlows: [f('20261023', 5), f('20261026', 5, false)], kospiDays: kospi }, 'spot') === null);
  const fut = [{ date: '20261022', close: 850 }, { date: '20261023', close: 860 }, { date: '20261026', close: 855 }];
  check('선물: 선물이 오른 날(10/23) 외국인 선물 순매수면 good', v({ futFlows: [f('20261023', 6185)], futDays: fut, kospiDays: kospi }, 'futures') === 'good');
  check('선물: 코스피가 오른 날(10/23) 외국인 선물 순매도면 risk', v({ futFlows: [f('20261023', -1200)], futDays: fut, kospiDays: kospi }, 'futures') === 'risk');
  check('선물: 선물이 내린 날(10/26) 순매수면 neutral', v({ futFlows: [f('20261026', 300)], futDays: fut, kospiDays: kospi }, 'futures') === 'neutral');
  check('선물: 그날 일봉이 없으면 판정 불가', v({ futFlows: [f('20261027', 300)], futDays: fut, kospiDays: kospi }, 'futures') === null);
  // 네이버 지수 수급의 단위는 억 원이다 — 10/23 외국인 선물 +4,514 가 다음 금융 금액(4,514억, 계약으로는 2,177)과 같고, 현물 -9,811 이
  // 다음 금액 -9,789억과 거의 같다(2026-11-02 확인). 예전에는 단위를 몰라 '네이버 표기 그대로' 숫자만 적었다.
  check('수급 근거는 억 원', verdictOf({ spotFlows: [f('20261022', 1000), f('20261023', 2100)], kospiDays: kospi }, 'spot').detail
    === '확정 10/22 +1,000억 · 10/23 +2,100억 · 10/23 코스피 상승'
    && verdictOf({ futFlows: [f('20261023', 4514)], futDays: fut, kospiDays: kospi }, 'futures').detail
      === '10/23 외국인 선물 +4,514억 · 선물 상승 · 코스피 상승',
  `${verdictOf({ spotFlows: [f('20261022', 1000), f('20261023', 2100)], kospiDays: kospi }, 'spot').detail} | ${verdictOf({ futFlows: [f('20261023', 4514)], futDays: fut, kospiDays: kospi }, 'futures').detail}`);
}

// --- CNN 공포 · 탐욕 · HY OAS 차트(yf:chart ^FNG · ^HYOAS, 2026-11-03) — 날마다 값을 시 · 고 · 저 · 종가 같은 봉으로 ---------------
{
  const chart = (symbol, range, interval = '1d') => handlers['yf:chart']({}, { symbol, range, interval });
  NOW = kst('2026-11-03T12:00');
  reply = base();
  let r = await chart('^FNG', '1mo');
  check('공포 · 탐욕 일봉 — 날마다 마지막 값, 그날 00:00 UTC, 거래량 0', r.ok && same(r.closes, [30, 25.5, 23, 22.7285714285714])
    && same(r.times, [Date.UTC(2026, 9, 30), Date.UTC(2026, 9, 31), Date.UTC(2026, 10, 2), Date.UTC(2026, 10, 3)])
    && same(r.highs, r.closes) && same(r.lows, r.closes) && r.price === 22.7285714285714 && r.volumes.every((v) => v === 0),
    JSON.stringify(r).slice(0, 300));
  r = await chart('^FNG', '1d', '5m');
  check('분봉 기간은 없다', r.ok === false && r.error === '일별 값만 있습니다(1M 이상)', JSON.stringify(r));
  r = await chart('^HYOAS', 'max', '1mo');
  check('HY OAS 전체는 받은 날마다 값 전부(60개로 자르지 않는다)', r.ok && same(r.closes, [3.27, 3.4]), JSON.stringify(r).slice(0, 200));
  r = await chart('^T10Y2Y', 'max', '1mo');
  check('장단기 금리차 차트(^T10Y2Y)', r.ok && same(r.closes, [3.27, 3.4]), JSON.stringify(r).slice(0, 200));
  NOW = kst('2026-12-01T12:00');
  r = await chart('^HYOAS', '1mo');
  check('기간 안에 값이 없으면 데이터 없음', r.ok === false && r.error === '데이터 없음', JSON.stringify(r));
  reply = { ...base(), cnn: { status: 500 } };
  r = await chart('^FNG', '1y');
  check('받다 실패하면 그 이유', r.ok === false && r.error === 'HTTP 500', JSON.stringify(r));
  reply = base();
}

// --- 외국인 현물 · 선물 수급의 긴 이력(market:flowHistory, 2026-11-16) — 다음 금융의 투자자별 일별 값. 수급 확대 차트의 1M 이상 ------
{
  const hist = () => handlers['market:flowHistory']({});
  const dayCalls = () => calls.filter((u) => u.includes('/days?'));
  // 2026-11-16 브라우저에서 본 응답의 쓰는 필드만 — 최신 날이 먼저, 값은 원
  const spotDays = { data: [
    { date: '2026-11-16 00:00:00', individualStraightPurchasePrice: 1354958774859, foreignStraightPurchasePrice: -1522392807788, institutionStraightPurchasePrice: -319364695941 },
    { date: '2026-11-13 00:00:00', foreignStraightPurchasePrice: 250000000000 },
    { date: '모르는 날', foreignStraightPurchasePrice: 1 }, { date: '2026-11-12 00:00:00', foreignStraightPurchasePrice: null }] };
  const futDays = { data: [{ date: '2026-11-16 00:00:00', foreignSettlement: -126798750000, privateSettlement: 226755287500, institutionalSettlement: -100000000000 },
    { date: '2026-11-13 00:00:00', foreignSettlement: 50000000000 }] };
  NOW = kst('2026-11-16T14:00');
  reply = { ...base(), daumSpotDays: spotDays, daumFutDays: { status: 500 } };
  calls.length = 0;
  let r = await hist();
  check('현물 — 억 원 · 날짜 오름차순, 모양이 틀린 줄은 뺀다. 장중의 오늘은 잠정. 개인 · 기관(2026-11-18, 없으면 null)', r.ok && same(r.spotFlows, [
    { date: '20261113', foreign: 2500, personal: null, inst: null, final: true },
    { date: '20261116', foreign: -1522392807788 / 1e8, personal: 1354958774859 / 1e8, inst: -319364695941 / 1e8, final: false }]), JSON.stringify(r.spotFlows));
  check('한쪽만 실패하면 그 부분만 비고 이유를 준다', r.ok && r.futFlows === null && r.errors.futFlows === 'HTTP 500', JSON.stringify(r.errors));
  check('부분마다 요청 한 번(perPage=3000) — 브라우저처럼 Referer 를 붙인다', dayCalls().length === 2 && dayCalls().every((u) => u.includes('perPage=3000'))
    && headersOf.daumSpotDays.Referer === 'https://finance.daum.net/', dayCalls().join(' '));
  reply = { ...base(), daumSpotDays: spotDays, daumFutDays: futDays };
  calls.length = 0;
  r = await hist();
  check('한쪽이 실패했던 답은 기억하지 않는다 — 다시 묻는다. 선물 개인 · 기관', dayCalls().length === 2 && same(r.futFlows, [
    { date: '20261113', foreign: 500, personal: null, inst: null, final: true },
    { date: '20261116', foreign: -126798750000 / 1e8, personal: 226755287500 / 1e8, inst: -1000, final: false }]) && same(r.errors, {}), JSON.stringify(r));
  calls.length = 0;
  NOW += 9 * 60000;
  await hist();
  check('둘 다 받았으면 10분 기억한다', calls.length === 0, calls.join(' '));
  NOW += 2 * 60000;
  reply = { ...base(), daumSpotDays: { status: 503 }, daumFutDays: new Error('연결 실패') };
  r = await hist();
  check('10분이 지나면 다시 묻고, 둘 다 실패하면 실패', r.ok === false && r.error === 'HTTP 503', JSON.stringify(r));
  reply = { ...base(), daumSpotDays: { data: '표가 아님' }, daumFutDays: futDays };
  r = await hist();
  check('모양이 다른 응답은 그 부분의 실패', r.ok && r.spotFlows === null && r.errors.spotFlows === '모양이 다른 응답' && r.futFlows.length === 2, JSON.stringify(r.errors));
  NOW = kst('2026-11-16T20:30');
  reply = { ...base(), daumSpotDays: spotDays, daumFutDays: futDays };
  r = await hist();
  check('20:30 뒤의 오늘은 확정(네이버 수급과 같은 기준)', r.ok && r.spotFlows.at(-1).final === true && r.futFlows.at(-1).final === true);
  reply = base();
}

// --- 종목 수급의 긴 이력(stock:flowHistory, 2026-11-18) — 네이버 종목 매매동향을 60일씩 날짜를 넘겨 가며. 종목 수급 차트의 3M 이상 ---------
{
  const flow = (symbol, months) => handlers['stock:flowHistory']({}, symbol, months);
  // 평일 2023-01-02 ~ 2026-11-17, 최신이 앞(네이버 모양 — 값은 '+1,234' 같은 글자). bizdate 를 주면 그 전날부터 60일
  const days = [];
  for (let t = Date.UTC(2026, 10, 17); t >= Date.UTC(2023, 0, 2); t -= 86400000) {
    if (new Date(t).getUTCDay() % 6) days.push(new Date(t).toISOString().slice(0, 10).replace(/-/g, ''));
  }
  const page = (before, all = days) => all.filter((d) => !before || d < before).slice(0, 60)
    .map((d, i) => ({ bizdate: d, foreignerPureBuyQuant: `+${i},000`, organPureBuyQuant: '-1', individualPureBuyQuant: '2', foreignerHoldRatio: '46.0%' }));
  const trendCalls = () => calls.filter((u) => u.includes('/api/stock/'));
  reply = { ...base(), naverStockTrend: page };
  calls.length = 0;
  let r = await flow('247540.KQ', 3);
  const dates = r.trend.map((x) => x.date);
  check('3M — 60일씩 두 번, 둘째는 앞 페이지의 가장 옛날(bizdate)부터 — 겹치지 않고 석 달 앞까지, Referer', r.ok && trendCalls().length === 2
    && trendCalls()[0] === 'https://m.stock.naver.com/api/stock/247540/trend?pageSize=60' && trendCalls()[1].endsWith(`pageSize=60&bizdate=${days[59]}`)
    && new Set(dates).size === 120 && dates[0] === '20261117' && dates.at(-1) <= '20260817'
    && headersOf.naverStockTrend.Referer === 'https://m.stock.naver.com/', trendCalls().join(' '));
  check('줄 모양은 지표 보기(naver:detail)의 trend 와 같다 — 개인 포함', same(r.trend[1], { date: days[1], foreign: 1000, organ: -1, individual: 2, foreignRatio: 46 }),
    JSON.stringify(r.trend[1]));
  calls.length = 0;
  r = await flow('005930.KS', 36);
  check('3Y — 3년 앞에 닿으면 멈춘다(평일 달력이라 14번 — 실제 거래일은 공휴일이 빠져 13번 남짓)', r.ok && trendCalls().length === 14
    && r.trend.at(-1).date <= '20231117' && r.trend.at(-1).date > '20230701', `${trendCalls().length}번 ${r.trend.length}일 ${r.trend.at(-1).date}`);
  reply = { ...base(), naverStockTrend: () => page() }; // 날짜를 넘겨도 같은 것이 온다
  calls.length = 0;
  r = await flow('005930.KS', 36);
  check('날짜를 넘겨도 같은 것이 오면 멈춘다', r.ok && trendCalls().length === 2, `${trendCalls().length}번`);
  reply = { ...base(), naverStockTrend: (before) => (before ? { status: 503 } : page()) };
  r = await flow('005930.KS', 12);
  check('중간에 하나라도 실패하면 실패 — 앞이 빈 누적은 틀린 선이 된다', r.ok === false && r.error === 'HTTP 503', JSON.stringify(r));
  reply = { ...base(), naverStockTrend: (before) => page(before, days.slice(0, 70)) };
  calls.length = 0;
  r = await flow('005930.KS', 36);
  check('이력이 짧으면(새로 상장) 있는 만큼', r.ok && r.trend.length === 70 && trendCalls().length === 2, `${r.trend.length}일 ${trendCalls().length}번`);
  reply = { ...base(), naverStockTrend: { result: '표가 아님' } };
  r = await flow('005930.KS', 3);
  check('모양이 다른 응답은 실패', r.ok === false && r.error === '모양이 다른 응답', JSON.stringify(r));
  calls.length = 0;
  const bad = [await flow('AAPL', 3), await flow('^KS11', 3), await flow('../x.KS', 3), await flow(undefined, 3),
    await flow('005930.KS'), await flow('005930.KS', 37), await flow('005930.KS', 1.5), await flow('005930.KS', '3')];
  check('국내 종목 · 1~36개월이 아니면 묻지 않는다', calls.length === 0 && bad.every((b) => b.ok === false && b.error === '잘못된 요청'), JSON.stringify(bad));
  reply = base();
}

console.log(fails ? `\nFAIL: ${fails}건` : '\nPASS: 실패 0건');
process.exit(fails ? 1 : 0);
