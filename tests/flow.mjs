import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const settle = async () => { for (let turn = 0; turn < 12; turn++) await Promise.resolve(); };
const market = { ok: true,
  spotFlows: [{ date: '20261111', foreign: -100, final: true }, { date: '20261112', foreign: 0, final: false }],
  futFlows: [{ date: '20261112', foreign: 500, final: false }],
  intraday: {
    spot: [{ t: Date.parse('2026-11-12T09:00:00+09:00'), foreign: 0, individual: 100, institution: -100 },
      { t: Date.parse('2026-11-12T09:05:00+09:00'), foreign: -30, individual: 130, institution: -100 }],
    fut: [{ t: Date.parse('2026-11-12T09:05:00+09:00'), foreign: 25 }],
  }, errors: {},
};
// 외국인 수급의 긴 이력(market:flowHistory, 다음 금융) — 마지막 날 2026-11-13 에서 1M · 3M · 1Y · 3Y 를 자른다
const history = { ok: true, errors: {},
  spotFlows: [['20250110', 5], ['20251114', -40], ['20260814', 30], ['20261014', 10], ['20261015', -20], ['20261112', 70], ['20261113', -100]]
    .map(([date, foreign]) => ({ date, foreign, final: true })),
  futFlows: [{ date: '20261113', foreign: 9, final: true }] };
// 종목 수급의 긴 이력(stock:flowHistory — 네이버 매매동향을 그 기간만큼 거슬러 받은 것) — 최신이 앞. 마지막 날 2026-11-17
const stockHistory = { ok: true, trend: [['20261117', 4], ['20260818', 3], ['20260817', 2], ['20251117', 1], ['20230101', 9]]
  .map(([date, foreign]) => ({ date, foreign, organ: -foreign, individual: 10 })) };
const stock = { ok: true, market: 'kr', trend: [
  { date: '20261112', foreign: 0, organ: null, individual: 50 },
  { date: '20261111', foreign: -20, organ: 30, individual: -10 },
] };

function harness() {
  const elements = new Map();
  const drawings = [];
  const requests = [];
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, {
      open: false, hidden: true, textContent: '', innerHTML: '', value: '', disabled: false,
      get options() { return this.innerHTML.match(/<option/g) || []; }, // select 의 options — 그린 <option> 수만큼
      setAttribute(name, value) { this[name] = value; },
      showModal() { this.open = true; },
      close() { this.open = false; if (this.onclose) this.onclose(); },
      focus() {},
    });
    return elements.get(id);
  };
  class FakeChart {
    constructor(canvas, config) { this.config = config; drawings.push(this); }
    destroy() { this.destroyed = true; }
  }
  const api = {
    marketExtras: async () => { requests.push('market'); return market; },
    detail: async (symbol) => { requests.push(symbol); return stock; },
    flowHistory: async () => { requests.push('history'); return history; },
    stockFlowHistory: async (symbol, months) => { requests.push(`stockHistory:${symbol}:${months}`); return stockHistory; },
    intradayPast: async () => ({ days: {} }),
  };
  const context = vm.createContext({ document: { getElementById: get }, api, console,
    getComputedStyle: () => ({ getPropertyValue: () => '#aaaaaa' }), Chart: FakeChart,
    selectedItem: () => null,
  });
  for (const file of ['indicators.js', 'backtest.js', 'market-check.js', ...['state', 'format', 'rank', 'metrics'].map((name) => `renderer/${name}.js`)]) {
    vm.runInContext(fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), context);
  }
  const flowPath = new URL('../renderer/flow.js', import.meta.url);
  if (fs.existsSync(flowPath)) vm.runInContext(fs.readFileSync(flowPath, 'utf8'), context);
  const run = (script) => vm.runInContext(script, context);
  return { context, run, get, drawings, requests, api,
    data: (view, data) => { context.inputView = view; context.inputData = data; return run('flowData(inputView, inputData)'); },
  };
}
const plain = (value) => JSON.parse(JSON.stringify(value));
const tests = [
  ['일별 수급은 날짜 오름차순·억 원·0·잠정을 보존한다', () => {
    const app = harness();
    const input = { ...market, spotFlows: [...market.spotFlows].reverse() };
    const data = app.data({ kind: 'daily', key: 'SPOT' }, input);
    assert.equal(data.unit, '억 원');
    assert.deepEqual(plain(data.datasets[0].data), [-100, 0]);
    assert.deepEqual(plain(data.labels), ['11/11', '11/12 잠정']);
    assert.equal(input.spotFlows[0].date, '20261112');
    assert.deepEqual(plain(app.data({ kind: 'daily', key: 'FUTFLOW' }, market).datasets[0].data), [500]);
  }],
  ['종목 수급은 KRX 주식 수 세 주체를 표시하고 결측치를 0으로 바꾸지 않는다', () => {
    const app = harness();
    const data = app.data({ kind: 'stock', symbol: '005930.KS', name: '삼성전자' }, stock);
    assert.equal(data.unit, '주');
    assert.match(data.note, /KRX/);
    assert.deepEqual(plain(data.datasets.map((series) => [series.label, series.data])), [
      ['외국인', [-20, 0]], ['기관', [30, null]], ['개인', [-10, 50]],
    ]);
    const extended = { ...stock, trend: Array.from({ length: 25 }, (_, index) => ({ date: `202610${String(index + 1).padStart(2, '0')}`, foreign: index })) };
    assert.equal(app.data({ kind: 'stock' }, extended).labels.length, 20);
  }],
  ['장중 수급은 현물·선물·주체와 한국 기준 시각을 구분한다', () => {
    const app = harness();
    const data = app.data({ kind: 'intraday', key: 'INTRA_FOREIGN', venue: 'spot' }, market);
    assert.deepEqual(plain(data.labels), ['09:00', '09:05']);
    assert.deepEqual(plain(data.datasets[0].data), [0, -30]);
    assert.match(data.note, /2026-11-12/);
    assert.match(data.note, /잠정/);
    const future = app.data({ kind: 'intraday', key: 'INTRA_FOREIGN', venue: 'fut' }, market);
    assert.deepEqual(plain(future.datasets[0].data), [25]);
    assert.match(future.title, /선물/);
    assert.deepEqual(plain(app.data({ kind: 'intraday', key: 'INTRA_INST', venue: 'spot' }, market).datasets[0].data), [-100, -100]);
  }],
  ['빈 데이터·부분 실패·미지원 주체를 구분한다', () => {
    const app = harness();
    assert.equal(app.data({ kind: 'daily', key: 'SPOT' }, { ok: true, spotFlows: [] }).labels.length, 0);
    assert.match(app.data({ kind: 'daily', key: 'SPOT' }, { ok: true, errors: { spotFlows: 'HTTP 500' } }).error, /500/);
    assert.match(app.data({ kind: 'stock' }, { ok: false, error: '연결 실패' }).error, /연결 실패/);
    assert.equal(app.data({ kind: 'intraday', key: 'INTRA_PROGRAM' }, market).labels.length, 0);
  }],
  ['확대 창은 캐시를 재사용하고 선택 종목과 가격 차트를 변경하지 않는다', async () => {
    const app = harness();
    app.context.snapshot = market;
    app.run("state.selected = '005930.KS'; state.timeframe = '3M'; marketExtras = {at: Date.now(), d: snapshot}; openFlow({kind:'daily', key:'SPOT'})");
    assert.equal(app.get('flowDialog').open, true);
    assert.equal(app.requests.length, 0);
    assert.equal(app.drawings.length, 1);
    assert.equal(app.drawings[0].config.options.scales.y.beginAtZero, true);
    assert.equal(app.run('state.selected'), '005930.KS');
    assert.equal(app.run('state.timeframe'), '3M');
    app.run('closeFlow()');
    assert.equal(app.get('flowDialog').open, false);
    assert.equal(app.drawings[0].destroyed, true);
  }],
  ['조회 중 보기를 바꾸면 새 보기만 갱신하며 중복 요청을 보내지 않는다', async () => {
    const app = harness();
    let finish;
    app.api.marketExtras = () => { app.requests.push('market'); return new Promise((resolve) => { finish = resolve; }); };
    app.run("openFlow({kind:'daily', key:'SPOT'}); openFlow({kind:'daily', key:'FUTFLOW'})");
    assert.equal(app.requests.length, 1);
    assert.match(app.get('flowStatus').textContent, /불러오는 중/);
    finish(market);
    await settle();
    assert.match(app.get('flowTitle').textContent, /선물/);
    assert.deepEqual(plain(app.drawings.at(-1).config.data.datasets[0].data), [500]);
  }],
  ['닫은 뒤 응답은 차트를 만들지 않고 다시 열면 캐시로 표시한다', async () => {
    const app = harness();
    let finish;
    app.api.detail = () => new Promise((resolve) => { finish = resolve; });
    app.run("openFlow({kind:'stock', symbol:'005930.KS', name:'삼성전자'}); closeFlow()");
    finish(stock);
    await settle();
    assert.equal(app.drawings.length, 0);
    app.run("openFlow({kind:'stock', symbol:'005930.KS', name:'삼성전자'})");
    assert.equal(app.drawings.length, 1);
  }],
  ['조회 실패 후 재시도하며 현물에서 빈 선물로 전환하면 옛 차트를 지운다', async () => {
    const app = harness();
    app.api.marketExtras = async () => ({ ok: false, error: 'HTTP 503' });
    app.run("openFlow({kind:'daily', key:'SPOT'})");
    await settle();
    assert.match(app.get('flowStatus').textContent, /503/);
    app.api.marketExtras = async () => ({ ...market, intraday: { ...market.intraday, fut: null } });
    await app.run('refreshFlow()');
    assert.equal(app.drawings.length, 1);
    app.run("openFlow({kind:'intraday', key:'INTRA_FOREIGN', venue:'spot'})");
    app.get('flowVenue').value = 'fut';
    app.run("flowView.venue = document.getElementById('flowVenue').value; renderFlow()");
    assert.equal(app.get('flowPlot').hidden, true);
    assert.equal(app.drawings.at(-1).destroyed, true);
    assert.match(app.get('flowStatus').textContent, /데이터가 없습니다/);
  }],
  ['장중 수급 — 앱이 모아 둔 날이 있으면 날짜를 골라 그날 것을 그린다(2026-11-18)', async () => {
    const app = harness();
    const past = { spot: [{ t: Date.parse('2026-11-11T09:01:00+09:00'), foreign: 10 }, { t: Date.parse('2026-11-11T15:30:00+09:00'), foreign: -40 }], fut: [] };
    app.api.intradayPast = async () => ({ days: { 20261110: past, 20261111: past, bad: past } });
    app.context.snapshot = market;
    app.run("bindFlow(); marketExtras = {at: Date.now(), d: snapshot}; openFlow({kind:'intraday', key:'INTRA_FOREIGN'})");
    const pick = app.get('flowDay');
    assert.equal(pick.hidden, true, '받기 전에는 숨긴다');
    await settle();
    assert.equal(pick.hidden, false);
    assert.equal(pick.innerHTML, '<option value="">오늘</option><option value="20261111">11/11</option><option value="20261110">11/10</option>', '최근 날이 위, 모양이 다른 키는 뺀다');
    assert.deepEqual(plain(app.drawings.at(-1).config.data.datasets[0].data), [0, -30], '처음은 오늘(지표 화면의 값)');
    pick.onchange({ target: { value: '20261111' } });
    assert.deepEqual(plain(app.drawings.at(-1).config.data.datasets[0].data), [10, -40]);
    assert.deepEqual(plain(app.drawings.at(-1).config.data.labels), ['09:01', '15:30']);
    assert.equal(app.requests.length, 0, '지난 날은 다시 받지 않는다');
    app.get('flowVenue').onchange({ target: { value: 'fut' } });
    assert.match(app.get('flowStatus').textContent, /데이터가 없습니다/, '그날 선물이 없으면 빈 차트');
    pick.onchange({ target: { value: '' } });
    app.get('flowVenue').onchange({ target: { value: 'spot' } });
    assert.deepEqual(plain(app.drawings.at(-1).config.data.datasets[0].data), [0, -30], '오늘로 돌아온다');
    app.run("openFlow({kind:'daily', key:'SPOT'})");
    assert.equal(pick.hidden, true, '일별 수급에는 없다');
  }],
  ['프로그램 — 앱이 모아 둔 날별 값에 아직 모으지 않은 날의 지금 값(잠정)을 붙여 막대로(2026-11-18)', async () => {
    const app = harness();
    app.api.intradayPast = async () => ({ days: {}, program: { 20261110: -120.4, 20261111: 705 } });
    app.context.snapshot = { ...market, intraday: { ...market.intraday, program: 33.3, programDay: '20261112' } };
    app.run("bindFlow(); flowRange = '1M'; marketExtras = {at: Date.now(), d: snapshot}; openFlow({kind:'program', key:'INTRA_PROGRAM'})");
    await settle();
    const chart = app.drawings.at(-1).config;
    assert.equal(chart.type, 'bar');
    assert.deepEqual(plain(chart.data.labels), ['11/10', '11/11', '11/12 잠정'], '마지막으로 고른 기간(1M)으로 자르지 않는다');
    assert.deepEqual(plain(chart.data.datasets[0].data), [-120.4, 705, 33.3]);
    assert.equal(app.get('flowTitle').textContent, '프로그램 매매 일별 · 코스피');
    assert.equal(app.get('flowRange').hidden, true, '기간 버튼 없음 — 모아 둔 날 모두');
    assert.equal(app.get('flowVenue').hidden, true);
    assert.equal(app.requests.length, 0);
    app.context.snapshot2 = { ...market, intraday: { ...market.intraday, program: 1, programDay: '20261111' } };
    app.run('marketExtras = {at: Date.now(), d: snapshot2}; renderFlow()');
    assert.deepEqual(plain(app.drawings.at(-1).config.data.datasets[0].data), [-120.4, 705], '이미 모아 둔 날이면 지금 값을 붙이지 않는다');
  }],
  // 수급 창에 코스피 선(2026-12-02 사용자: 장중에 외국인 · 프로그램이 시장을 끌어올리는지) — 각 시각 앞(또는 같은 시각)의 마지막 지수 값,
  // 오른쪽 축. 지수 1분 값은 지표 화면이 받는 네이버 분봉(kospiMin), 지난 날은 앱이 마감 뒤 모아 둔 것(days[날].kospi)
  ['장중 수급에 코스피 선 — 각 시각 앞의 마지막 지수 값', () => {
    const app = harness();
    const [t0, t1] = market.intraday.spot.map((r) => r.t);
    const d = app.data({ kind: 'intraday', key: 'INTRA_FOREIGN', venue: 'spot' }, { ...market,
      kospiMin: [{ t: t0 - 60000, close: 5400 }, { t: t0 + 60000, close: 5402 }, { t: t1, close: 5410.5 }] });
    assert.deepEqual(plain(d.index), { label: '코스피', data: [5400, 5410.5] });
    assert.equal(app.data({ kind: 'intraday', key: 'INTRA_FOREIGN', venue: 'spot' }, market).index, null, '코스피가 없으면 선 없음');
    const early = app.data({ kind: 'intraday', key: 'INTRA_FOREIGN', venue: 'spot' }, { ...market, kospiMin: [{ t: t1, close: 5410.5 }] });
    assert.deepEqual(plain(early.index.data), [null, 5410.5], '그 앞 값이 없으면 비운다(선물 08:45~ 의 현물 장 전 칸)');
    assert.equal(app.data({ kind: 'daily', key: 'SPOT' }, { ...market, kospiMin: [{ t: t0, close: 1 }] }).index, null, '일별 막대에는 없다');
  }],
  ['수급 창의 코스피 선 — 오른쪽 축, 지난 날은 모아 둔 그날 것', async () => {
    const app = harness();
    const past = { spot: [{ t: Date.parse('2026-11-11T09:01:00+09:00'), foreign: 10 }, { t: Date.parse('2026-11-11T15:30:00+09:00'), foreign: -40 }], fut: [],
      kospi: [{ t: Date.parse('2026-11-11T09:01:00+09:00'), close: 5300 }, { t: Date.parse('2026-11-11T15:30:00+09:00'), close: 5333.3 }] };
    app.api.intradayPast = async () => ({ days: { 20261111: past, 20261110: { ...past, kospi: undefined } } });
    app.context.snapshot = { ...market, kospiMin: [{ t: market.intraday.spot[0].t, close: 5400 }] };
    app.run("bindFlow(); marketExtras = {at: Date.now(), d: snapshot}; openFlow({kind:'intraday', key:'INTRA_FOREIGN'})");
    await settle();
    const line = () => app.drawings.at(-1).config.data.datasets.find((s) => s.yAxisID === 'yIdx');
    assert.deepEqual(plain(line().data), [5400, 5400]);
    assert.equal(line().label, '코스피');
    assert.equal(app.drawings.at(-1).config.options.scales.yIdx.position, 'right');
    assert.match(app.drawings.at(-1).config.options.plugins.tooltip.callbacks.label({ dataset: line(), parsed: { y: 5400 } }), /^코스피: 5,400/);
    app.get('flowDay').onchange({ target: { value: '20261111' } });
    assert.deepEqual(plain(line().data), [5300, 5333.3], '지난 날은 그날 모아 둔 코스피');
    app.get('flowDay').onchange({ target: { value: '20261110' } });
    assert.equal(line(), undefined, '모으기 전의 날은 선 없이');
  }],
  ['장중 수급 — 모아 둔 날이 없으면 날짜 칸을 숨긴다', async () => {
    const app = harness();
    app.context.snapshot = market;
    app.run("marketExtras = {at: Date.now(), d: snapshot}; openFlow({kind:'intraday', key:'INTRA_FOREIGN'})");
    await settle();
    assert.equal(app.get('flowDay').hidden, true);
  }],
  ['일별 수급의 기간 — 마지막 날에서 그 개월 수만큼만, 1Y · 3Y 는 연/월 이름표', () => {
    const app = harness();
    const of = (range) => app.data({ kind: 'daily', key: 'SPOT', range }, history);
    assert.deepEqual(plain(of('1M').datasets[0].data), [10, -20, 70, -100], '10/13 까지는 뺀다(한 달치)');
    assert.deepEqual(plain(of('1M').labels), ['10/14', '10/15', '11/12', '11/13']);
    assert.match(of('1M').note, /다음 금융/);
    assert.equal(of('3M').labels.length, 5);
    assert.deepEqual(plain(of('1Y').labels), ['25/11', '26/08', '26/10', '26/10', '26/11', '26/11'], '가격 차트처럼 YY/MM');
    assert.deepEqual(plain(of('1Y').dates).slice(0, 2), ['2025-11-14', '2026-08-14'], '툴팁 제목은 날짜 전체');
    assert.equal(of('3Y').labels.length, 7);
    assert.equal(of('10d').labels.length, 7, '10일은 받은 그대로(자르지 않는다)');
    assert.match(of('10d').note, /네이버/);
    assert.equal(app.data({ kind: 'daily', key: 'SPOT' }, history).labels.length, 7, '기간이 없으면 10일처럼');
    assert.deepEqual(plain(app.data({ kind: 'daily', key: 'FUTFLOW', range: '1Y' }, history).datasets[0].data), [9]);
    // 3/31 의 한 달 앞은 2/28 — 날짜를 그대로 빼던 때는 2/31 이 3/3 으로 넘쳐 3/2 · 3/3 이 빠졌다
    const march = { ok: true, errors: {}, spotFlows: [['20260227', 1], ['20260302', 2], ['20260303', 3], ['20260331', 4]]
      .map(([date, foreign]) => ({ date, foreign, final: true })) };
    assert.deepEqual(plain(app.data({ kind: 'daily', key: 'SPOT', range: '1M' }, march).labels), ['03/02', '03/03', '03/31']);
  }],
  ['기간 버튼 — 1M 이상은 긴 이력을 고를 때만 받고, 10일은 지표 화면의 값을 그대로 쓴다', async () => {
    const app = harness();
    app.context.snapshot = market;
    app.run("bindFlow(); marketExtras = {at: Date.now(), d: snapshot}; openFlow({kind:'daily', key:'SPOT'})");
    assert.equal(app.requests.length, 0, '10일은 받아 둔 값');
    assert.equal(app.get('flowRange').hidden, false);
    assert.equal(app.get('flowRange').innerHTML, '<button type="button" data-range="10d" class="on">10일</button><button type="button" data-range="1M">1M</button>'
      + '<button type="button" data-range="3M">3M</button><button type="button" data-range="1Y">1Y</button><button type="button" data-range="3Y">3Y</button>');
    const pick = (range) => app.get('flowRange').onclick({ target: { closest: () => ({ dataset: { range } }) } });
    pick('1M');
    assert.deepEqual(app.requests, ['history']);
    assert.match(app.get('flowStatus').textContent, /불러오는 중/);
    await settle();
    assert.deepEqual(plain(app.drawings.at(-1).config.data.datasets[0].data), [10, -20, 70, -100]);
    assert.match(app.get('flowNote').textContent, /다음 금융/);
    assert.match(app.get('flowRange').innerHTML, /data-range="1M" class="on"/);
    pick('3Y');
    assert.deepEqual(app.requests, ['history'], '기간만 바꾸면 다시 받지 않는다');
    assert.equal(app.drawings.at(-1).config.data.labels.length, 7);
    assert.equal(app.drawings.at(-1).config.data.datasets[0].barPercentage, undefined, '막대가 적으면 틈을 둔다');
    pick('모르는 기간');
    assert.match(app.get('flowRange').innerHTML, /data-range="3Y" class="on"/, '모르는 기간은 무시');
    app.run("closeFlow(); openFlow({kind:'daily', key:'FUTFLOW'})");
    assert.match(app.get('flowRange').innerHTML, /data-range="3Y" class="on"/, '마지막으로 고른 기간으로 연다');
    assert.deepEqual(plain(app.drawings.at(-1).config.data.datasets[0].data), [9]);
    pick('10d');
    assert.deepEqual(plain(app.drawings.at(-1).config.data.datasets[0].data), [500], '10일은 다시 지표 화면의 값(네이버)');
    assert.match(app.get('flowNote').textContent, /네이버/);
    app.run("openFlow({kind:'intraday', key:'INTRA_FOREIGN'})");
    assert.equal(app.get('flowRange').hidden, true, '장중 수급에는 기간 버튼이 없다');
    assert.equal(app.get('flowRange').innerHTML, '');
  }],
  ['긴 이력을 다시 받다 실패하면 있던 것을 그리고 이유를 적는다, 막대가 많으면 틈 없이', async () => {
    const app = harness();
    const many = { ok: true, errors: {}, spotFlows: Array.from({ length: 40 }, (_, i) => ({ date: `202610${String(i % 28 + 1).padStart(2, '0')}`, foreign: i, final: true }))
      .filter((row, i, all) => all.findIndex((x) => x.date === row.date) === i), futFlows: [] };
    app.api.flowHistory = async () => many;
    app.run("openFlow({kind:'daily', key:'SPOT', range:'3Y'})");
    assert.equal(app.drawings.length, 0, '아직 못 받았다');
    await settle();
    assert.equal(app.drawings.length, 1);
    app.api.flowHistory = async () => ({ ok: false, error: 'HTTP 503' });
    await app.run('loadFlowHistory()');
    assert.match(app.get('flowStatus').textContent, /503.*이전 데이터를 표시합니다/);
    assert.equal(app.get('flowPlot').hidden, false);
    app.api.flowHistory = async () => ({ ...many, spotFlows: Array.from({ length: 31 }, (_, i) => ({ date: String(20260101 + i), foreign: i, final: true })) });
    await app.run('loadFlowHistory()');
    assert.equal(app.drawings.at(-1).config.data.datasets[0].barPercentage, 1, '30개가 넘으면 막대를 붙인다(흐려지지 않게)');
    assert.equal(app.get('flowStatus').hidden, true);
  }],
  ['종목 수급의 기간 — 20일은 받아 둔 그대로, 3M 이상은 고른 기간만큼 거슬러 받아 세 주체 누적 선(2026-11-18)', async () => {
    const app = harness();
    const pick = (range) => app.get('flowRange').onclick({ target: { closest: () => ({ dataset: { range } }) } });
    app.run("bindFlow(); openFlow({kind:'stock', symbol:'005930.KS', name:'삼성전자'})");
    await settle();
    assert.equal(app.get('flowRange').hidden, false);
    assert.equal(app.get('flowRange').innerHTML, '<button type="button" data-range="20d" class="on">20일</button><button type="button" data-range="3M">3M</button>'
      + '<button type="button" data-range="1Y">1Y</button><button type="button" data-range="3Y">3Y</button>');
    assert.deepEqual(plain(app.drawings.at(-1).config.data.datasets.map((series) => series.label)), ['외국인', '기관', '개인'], '20일은 그대로');
    assert.deepEqual(app.requests, ['005930.KS']);
    assert.equal(app.get('flowWho').hidden, true, '종목에는 주체 고르기가 없다');
    pick('3M');
    assert.deepEqual(app.requests, ['005930.KS', 'stockHistory:005930.KS:3'], '3M 을 고를 때 그 기간(3개월)만큼 처음 받는다');
    assert.match(app.get('flowStatus').textContent, /불러오는 중/);
    await settle();
    let chart = app.drawings.at(-1).config;
    assert.equal(chart.type, 'line');
    assert.deepEqual(plain(chart.data.labels), ['08/18', '11/17'], '마지막 날에서 석 달');
    assert.deepEqual(plain(chart.data.datasets.map((series) => [series.label, series.data])), [['외국인 누적', [3, 7]], ['기관 누적', [-3, -7]], ['개인 누적', [10, 20]]],
      '그 기간 첫날부터 더해 간 세 주체 누적');
    assert.match(app.get('flowNote').textContent, /누적 순매수 · 주\(KRX\) · 네이버/);
    pick('3Y');
    assert.equal(app.requests.at(-1), 'stockHistory:005930.KS:36', '3Y 는 그만큼 다시 거슬러 받는다(기간마다 따로 기억)');
    await settle();
    chart = app.drawings.at(-1).config;
    assert.deepEqual(plain(chart.data.labels), ['25/11', '26/08', '26/08', '26/11'], 'YY/MM');
    assert.deepEqual(plain(chart.data.datasets[0].data), [1, 3, 6, 10], '누적은 그 기간 첫날부터 다시');
    pick('3M');
    assert.equal(app.requests.length, 3, '받아 둔 기간은 다시 받지 않는다');
    pick('3Y');
    pick('1M');
    assert.match(app.get('flowRange').innerHTML, /data-range="3Y" class="on"/, '종목에 없는 기간은 무시');
    app.run("closeFlow(); openFlow({kind:'daily', key:'SPOT'})");
    assert.match(app.get('flowRange').innerHTML, /data-range="10d" class="on"/, '시장 수급의 기간은 따로 기억한다');
    app.run("closeFlow(); openFlow({kind:'stock', symbol:'000660.KS', name:'SK하이닉스'})");
    assert.match(app.get('flowRange').innerHTML, /data-range="3Y" class="on"/, '종목은 마지막으로 고른 기간으로 연다');
    assert.equal(app.requests.at(-1), 'stockHistory:000660.KS:36', '종목마다 따로 받는다');
    const gap = app.data({ kind: 'stock', range: '3Y' }, { ok: true, trend: [{ date: '20261116', foreign: 5, organ: null }, { date: '20261117', foreign: 1, organ: 2 }] });
    assert.deepEqual(plain(gap.datasets.map((series) => series.data)), [[5, 6], [null, 2], [null, null]], '빈 날은 0 으로 만들지 않고, 그 뒤는 이어서 더한다');
  }],
  ['일별 수급의 주체 — 외국인 · 개인 · 기관을 골라 같은 막대로, 열 때마다 외국인(2026-11-18)', async () => {
    const app = harness();
    app.context.snapshot = { ...market, spotFlows: [{ date: '20261111', foreign: -100, personal: 70, inst: 30, final: true },
      { date: '20261112', foreign: 0, personal: null, inst: -5, final: false }] };
    app.api.flowHistory = async () => ({ ...history, spotFlows: history.spotFlows.map((row) => ({ ...row, personal: -row.foreign, inst: row.foreign * 2 })) });
    app.run("bindFlow(); marketExtras = {at: Date.now(), d: snapshot}; openFlow({kind:'daily', key:'SPOT'})");
    const who = app.get('flowWho');
    assert.equal(who.hidden, false);
    assert.equal(who.value, 'foreign');
    assert.equal(app.get('flowTitle').textContent, '외국인 현물 일별 수급');
    who.onchange({ target: { value: 'personal' } });
    let chart = app.drawings.at(-1).config;
    assert.equal(app.get('flowTitle').textContent, '개인 현물 일별 수급');
    assert.equal(chart.type, 'bar');
    assert.deepEqual(plain(chart.data.datasets.map((series) => [series.label, series.data])), [['개인', [70]]], '값이 없는 날은 뺀다');
    who.onchange({ target: { value: 'inst' } });
    app.get('flowRange').onclick({ target: { closest: () => ({ dataset: { range: '1M' } }) } });
    await settle();
    assert.deepEqual(plain(app.drawings.at(-1).config.data.datasets[0].data), [20, -40, 140, -200], '1M 이상(다음 금융)도 같은 주체');
    assert.equal(app.get('flowTitle').textContent, '기관 현물 일별 수급');
    who.onchange({ target: { value: '__proto__' } });
    assert.equal(app.get('flowTitle').textContent, '외국인 현물 일별 수급', '모르는 주체는 외국인');
    who.onchange({ target: { value: 'personal' } });
    app.run("openFlow({kind:'daily', key:'FUTFLOW'})");
    assert.equal(who.value, 'foreign', '열 때마다 외국인 — 누른 줄이 외국인 줄');
    assert.equal(app.get('flowTitle').textContent, '외국인 선물 일별 수급');
    app.run("openFlow({kind:'intraday', key:'INTRA_FOREIGN'})");
    assert.equal(who.hidden, true, '장중에는 없다');
  }],
];

let fails = 0;
for (const [name, test] of tests) {
  try { await test(); console.log(`OK   ${name}`); }
  catch (error) { fails++; console.log(`FAIL ${name}: ${error.message}`); }
}
console.log(`\n${fails ? 'FAIL' : 'PASS'}: 실패 ${fails}건`);
process.exitCode = fails ? 1 : 0;
