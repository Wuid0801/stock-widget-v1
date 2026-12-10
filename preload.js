// preload.js — 렌더러에 노출할 안전한 IPC 표면만 정의.
// 렌더러는 node/fetch에 접근할 수 없고, 아래 함수들만 쓸 수 있다.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  fetchChart: (params) => ipcRenderer.invoke('yf:chart', params),
  search: (query) => ipcRenderer.invoke('yf:search', query),
  sector: (symbol) => ipcRenderer.invoke('yf:sector', symbol),
  detail: (symbol) => ipcRenderer.invoke('naver:detail', symbol),
  openDart: (no) => ipcRenderer.invoke('dart:open', no),
  openNews: (id) => ipcRenderer.invoke('news:open', id),
  openHome: (code) => ipcRenderer.invoke('corp:open', code),
  daumQuotes: (symbols) => ipcRenderer.invoke('daum:quotes', symbols),
  marketDays: () => ipcRenderer.invoke('daum:marketDays'),
  talks: (code, page) => ipcRenderer.invoke('daum:talks', code, page),
  naverTalks: (code, offset) => ipcRenderer.invoke('naver:talks', code, offset),
  stocktwitsTalks: (symbol, max) => ipcRenderer.invoke('stocktwits:talks', symbol, max),
  rank: (req) => ipcRenderer.invoke('naver:rank', req),
  marketExtras: () => ipcRenderer.invoke('market:extras'),
  flowHistory: () => ipcRenderer.invoke('market:flowHistory'),
  stockFlowHistory: (symbol, months) => ipcRenderer.invoke('stock:flowHistory', symbol, months),
  intradayPast: () => ipcRenderer.invoke('market:intradayPast'),
  events: (symbol) => ipcRenderer.invoke('naver:events', symbol),
  backupExport: () => ipcRenderer.invoke('backup:export'),
  backupImport: () => ipcRenderer.invoke('backup:import'),
  krxSet: (key) => ipcRenderer.invoke('krx:set', key),
  krxClear: () => ipcRenderer.invoke('krx:clear'),
  krxStatus: () => ipcRenderer.invoke('krx:status'),
  realtimeQuotes: (symbols) => ipcRenderer.invoke('quote:realtime', symbols),
  indices: () => ipcRenderer.invoke('quote:indices'),
  venueDays: (symbol, from) => ipcRenderer.invoke('naver:venueDays', symbol, from),
  getState: () => ipcRenderer.invoke('state:get'),
  setState: (patch) => ipcRenderer.invoke('state:set', patch),
  dockWindow: (on, height) => ipcRenderer.send('win:dock', on, height),
  notify: (payload) => ipcRenderer.send('notify', payload),
  minimizeWindow: () => ipcRenderer.send('win:minimize'),
  closeWindow: () => ipcRenderer.send('win:close'),
});
