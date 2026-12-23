'use strict'; // 中の関数の名前を app.js とぶつけない
// パソコンなしで動かすための部分。server.py の代わりに、画面から価格の配信元へ直接つなぐ。
// 設定・線・アラートは、この端末のブラウザーの中だけに覚える。app.js より先に読み込む
{
  const D = (name, digits, code) => ({ name, digits, code, src: 'Deriv' }), B = (name, digits, code, host, note) => ({ name, digits, code, host, src: note });
  const SPOT = 'https://api.binance.com/api/v3/', FUT = 'https://fapi.binance.com/fapi/v1/';
  const SYM = {
    XAUUSD: D('ゴールド', 2, 'frxXAUUSD'), BTCUSD: B('ビットコイン', 2, 'BTCUSDT', SPOT, 'Binance 現物(USDT)'), USDJPY: D('ドル円', 3, 'frxUSDJPY'), EURUSD: D('ユーロドル', 5, 'frxEURUSD'),
    GBPJPY: D('ポンド円', 3, 'frxGBPJPY'), EURJPY: D('ユーロ円', 3, 'frxEURJPY'), AUDJPY: D('豪ドル円', 3, 'frxAUDJPY'), GBPUSD: D('ポンドドル', 5, 'frxGBPUSD'), AUDUSD: D('豪ドル米ドル', 5, 'frxAUDUSD'),
    XAGUSD: D('シルバー', 3, 'frxXAGUSD'), USOIL: B('原油（WTI）', 3, 'CLUSDT', FUT, 'Binance 無期限先物'),
    JP225: D('日経平均', 2, 'OTC_N225'), US30: D('NYダウ', 2, 'OTC_DJI'), NAS100: D('ナスダック100', 2, 'OTC_NDX'), US500: D('S&P500', 2, 'OTC_SPC'), ETHUSD: B('イーサリアム', 2, 'ETHUSDT', SPOT, 'Binance 現物(USDT)'),
  };
  const SEC = { '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '2h': 7200, '4h': 14400, '1d': 86400, '1w': 604800 };
  const now = () => Math.floor(Date.now() / 1000), wait = ms => new Promise(r => setTimeout(r, ms));

  // ---- Deriv への接続。スマホを閉じている間に切れるので、使うたびに生きているか確かめてつなぎ直す ----
  let ws = null, opening = null, id = 0, heard = 0, busy = 0;
  const asks = new Map(), ticks = {}, queue = [], names = Object.fromEntries(Object.entries(SYM).map(([k, s]) => [s.code, k]));
  function drop(s) {
    if (ws !== s) return;
    ws = opening = null; try { s.close(); } catch { /* もう閉じている */ }
    for (const t of Object.values(ticks)) t.on = false;
    for (const [, a] of asks) a.no(Error('価格の配信元との接続が切れました')); asks.clear();
  }
  function connect() {
    return opening ??= new Promise((ok, no) => {
      const s = ws = new WebSocket('wss://api.derivws.com/trading/v1/options/ws/public'), bad = () => { drop(s); no(Error('価格の配信元につながりません')); }, t = setTimeout(bad, 10000);
      s.onopen = () => { clearTimeout(t); heard = Date.now(); ok(s); };
      s.onerror = s.onclose = () => { clearTimeout(t); bad(); };
      s.onmessage = m => {
        heard = Date.now();
        const d = JSON.parse(m.data), a = asks.get(d.req_id);
        if (d.tick) { const k = names[d.tick.symbol]; if (k && ticks[k]) Object.assign(ticks[k], { p: +d.tick.quote, at: d.tick.epoch }); }
        if (!a) return;
        asks.delete(d.req_id); d.error ? a.no(Object.assign(Error(d.error.message), { code: d.error.code })) : a.ok(d);
      };
    });
  }
  // 混み合っていると断られたら、少し待って頼み直す
  async function ask(q) {
    for (let i = 1; ; i++) {
      try { return await once(q); } catch (e) { if (i > 3 || !/rate limit|request limit/i.test(e.message)) throw e; await wait(i * 2000); }
    }
  }
  // 同時に頼めるのは50個ほどまでなので、6個ずつにする
  async function once(q) {
    while (busy >= 6) await new Promise(r => queue.push(r));
    busy++;
    try {
      const s = await connect(), n = ++id;
      return await new Promise((ok, no) => {
        const t = setTimeout(() => { asks.delete(n); no(Error('価格の配信元の応答がありません')); drop(s); }, 12000);
        asks.set(n, { ok: v => { clearTimeout(t); ok(v); }, no: e => { clearTimeout(t); no(e); } });
        s.send(JSON.stringify({ ...q, req_id: n }));
      });
    } finally { busy--; queue.shift()?.(); }
  }
  setInterval(() => { if (ws?.readyState === 1 && !document.hidden) ask({ ping: 1 }).catch(() => {}); }, 25000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ws && Date.now() - heard > 8000) drop(ws); });

  async function derivPart(code, g, count, end) {
    const d = await ask({ ticks_history: code, style: 'candles', granularity: g, count, end: String(end ?? 'latest') });
    // 先頭の足は途中から始まっていることがあり、始まりの時刻がそろわない
    return (d.candles || []).filter(c => c.epoch % g === 0).map(c => [c.epoch, +c.open, +c.high, +c.low, +c.close, 0]);
  }
  // before より前の足を n 本。頼んだ本数には休みの時間も数えられるので、足りるまでさかのぼる
  async function derivBack(code, g, before, n) {
    let out = [], end = before ? before - 1 : now();
    for (let i = 0; i < 8 && out.length < n; i++) {
      const count = Math.min(g === 3600 ? 2000 : 5000, Math.max(50, Math.ceil((n - out.length) * 1.6)) * (i && !out.length ? 4 : 1)), b = await derivPart(code, g, count, end);
      out = b.filter(x => !out.length || x[0] < out[0][0]).concat(out);
      end = Math.min(end - count * g, (out[0]?.[0] ?? Infinity) - 1);
      if (end < now() - 15 * 365 * 86400) break;
    }
    return out;
  }
  async function binancePart(s, tf, n, before) {
    const r = await fetch(`${s.host}klines?symbol=${s.code}&interval=${tf}&limit=${Math.min(n, 1000)}${before ? `&endTime=${before * 1000 - 1}` : ''}`, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw Error('価格の配信元の応答がありません');
    return (await r.json()).map(b => [b[0] / 1000, +b[1], +b[2], +b[3], +b[4], +b[5]]);
  }

  // ---- 足。2時間足から上は1時間足から作り、MT5と同じニューヨークの引けで区切る ----
  const store = {}, made = (s, tf) => s.src === 'Deriv' && SEC[tf] > 3600;
  function start(t, step) {
    const W = 604800, d3 = 3 * 86400, n = toNY(t) + 7 * 3600;
    return fromNY((step === W ? Math.floor((n - d3) / W) * W + d3 : n - n % step) - 7 * 3600);
  }
  function merge(bars, step) {
    const out = [];
    for (const [t0, o, h, l, c, v] of bars) {
      const t = start(t0, step), b = out.at(-1);
      if (b && b[0] === t) { b[2] = Math.max(b[2], h); b[3] = Math.min(b[3], l); b[4] = c; b[5] += v; } else out.push([t, o, h, l, c, v]);
    }
    return out;
  }
  // 同じ銘柄・足の読み込みは順番に行う
  function use(sym, tf, fn) {
    const s = SYM[sym], g = made(s, tf) ? '1h' : tf, k = sym + g, q = store[k] ??= { bars: [], at: 0, end: false, run: Promise.resolve() };
    const p = q.run.then(() => fn(q, s, g)); q.run = p.catch(() => {}); return p;
  }
  const back = (s, g, before, n) => (s.src === 'Deriv' ? derivBack(s.code, SEC[g], before, n) : binancePart(s, g, n, before));
  // 最新の足を取り込む
  async function fresh(q, s, g) {
    if (Date.now() - q.at < 1500) return;
    const last = q.bars.at(-1)?.[0], miss = last ? Math.ceil((now() - last) / SEC[g]) + 2 : 0;
    if (last && miss > 900) { q.bars = []; q.end = false; }
    const b = !q.bars.length ? await back(s, g, null, 500) : s.src === 'Deriv' ? await derivPart(s.code, SEC[g], Math.max(3, miss)) : await binancePart(s, g, Math.max(3, miss));
    if (b.length) q.bars = q.bars.filter(x => x[0] < b[0][0]).concat(b);
    q.at = Date.now();
  }
  // 日足と週足。長い期間を1時間足で頼むと断られるので、昔の分は配信元の日足(世界時の0時区切り、1年分まで)を使う
  async function days(q, s, step) {
    if (!q.old || Date.now() - q.oldAt > 6 * 3600e3) { q.old = await derivPart(s.code, 86400, 1000); q.oldAt = Date.now(); }
    const near = merge(q.bars, 86400).slice(1), a = q.old.map(b => [start(b[0], 86400), ...b.slice(1)]).filter(b => !near.length || b[0] < near[0][0]).concat(near);
    return step === 86400 ? a : merge(a, step).slice(1);
  }
  function history(sym, tf, before, n) {
    return use(sym, tf, async (q, s, g) => {
      await fresh(q, s, g);
      if (made(s, tf) && SEC[tf] >= 86400) return (await days(q, s, SEC[tf])).filter(b => !before || b[0] < before).slice(-n);
      const step = SEC[tf], big = made(s, tf), view = () => { const a = (big ? merge(q.bars, step) : q.bars).filter(b => !before || b[0] < before); return big && !q.end ? a.slice(1) : a; }; // 先頭は途中からの足かもしれない
      for (let i = 0; i < 6 && !q.end; i++) {
        const need = n - view().length;
        if (need <= 0) break;
        const b = await back(s, g, q.bars[0]?.[0], Math.min(big ? 8000 : 1000, (need + 1) * (big ? step / 3600 : 1)));
        const add = b.filter(x => !q.bars.length || x[0] < q.bars[0][0]);
        if (!add.length) q.end = true; else q.bars = add.concat(q.bars);
      }
      return view().slice(-n).map(b => [...b]);
    });
  }
  function latest(sym, tf) {
    return use(sym, tf, async (q, s, g) => {
      await fresh(q, s, g);
      const b = made(s, tf) ? merge(q.bars.slice(-Math.ceil(4 * SEC[tf] / 3600)), SEC[tf]).slice(-3) : q.bars.slice(-3), p = ticks[sym];
      // 作っている途中の足には、届いたばかりの価格を反映する
      const e = b.at(-1); if (e && p?.on && p.at >= e[0] && p.at < e[0] + SEC[tf]) { e[4] = p.p; e[2] = Math.max(e[2], p.p); e[3] = Math.min(e[3], p.p); }
      return b.map(x => [...x]);
    });
  }
  const spot = {};
  async function price(sym) {
    const s = SYM[sym];
    if (s.src !== 'Deriv') {
      const c = spot[sym] ??= { at: 0 };
      if (Date.now() - c.at > 1500) {
        const r = await fetch(`${s.host}ticker/price?symbol=${s.code}`, { signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw Error('価格の配信元の応答がありません');
        c.v = +(await r.json()).price; c.at = Date.now();
      }
      return { price: c.v, open: true };
    }
    const t = ticks[sym] ??= { at: 0, on: false, next: 0 };
    if (!t.on && Date.now() > t.next) {
      t.next = Date.now() + 30000;
      const h = await ask({ ticks_history: s.code, style: 'ticks', count: 1, end: 'latest' }).catch(e => { t.next = 0; throw e; });
      if (h.history?.prices?.length) { t.p = +h.history.prices.at(-1); t.at = +h.history.times.at(-1); }
      // 休場中は続けて受け取れないので、しばらくしてからまた頼む
      try { await ask({ ticks: s.code, subscribe: 1 }); t.on = true; } catch (e) { if (e.code === 'AlreadySubscribed') t.on = true; else if (!e.code) t.next = 0; }
    }
    if (t.p == null) throw Error('価格を取得できません');
    return { price: t.p, open: now() - t.at < 180 };
  }

  // ---- 端末の中に覚える ----
  const KEY = 'mychart', st = { ui: null, drawings: {}, alerts: [], events: [], seq: 0 };
  try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* 壊れていたら最初から */ }
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { throw Error('この端末に保存できません（プライベートモードでは残りません）'); } }
  function check(prices) {
    let hit = false;
    for (const a of st.alerts) {
      if (!a.fired && a.ref == null && prices[a.symbol]) { a.ref = prices[a.symbol].price; keep(); push.touch(); } // 見張り役に渡す、登録したときの価格
      const p = prices[a.symbol]?.open ? prices[a.symbol].price : null;
      if (p == null || a.fired) continue;
      const last = a.last; a.last = p;
      if (last != null && last !== p && Math.min(last, p) <= a.price && a.price <= Math.max(last, p)) {
        const s = SYM[a.symbol]; a.fired = now(); hit = true;
        st.events = [...st.events, { id: ++st.seq, title: `${s.name} が ${a.price.toFixed(s.digits)} に到達`, body: `現在値 ${p.toFixed(s.digits)}${a.memo ? ' / ' + a.memo : ''}` }].slice(-50);
      }
    }
    if (hit) keep();
  }
  // ---- 閉じていても届く通知。見張り役(alerts/)にアラートの一覧を渡し、届いたものを受け取る ----
  const push = (() => {
    const WATCH = ['XAUUSD', 'XAGUSD', 'BTCUSD', 'ETHUSD'], URL_ = 'https://mychart-alerts.tauromin8.workers.dev', KEY2 = 'mychart-push', can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    let me = null, dirty = false, ver = 0, run = null, seen = 0, bad = [], err = '', retry = 0;
    try { me = JSON.parse(localStorage.getItem(KEY2)); } catch { /* 壊れていたら入れ直してもらう */ }
    const remember = () => (me ? localStorage.setItem(KEY2, JSON.stringify(me)) : localStorage.removeItem(KEY2));
    async function call(path, body, m = me) {
      let r;
      try { r = await fetch(URL_ + path, { method: 'POST', headers: { Authorization: 'Bearer ' + m.code, 'Content-Type': 'application/json' }, body: JSON.stringify({ device: m.device, ...body }), signal: AbortSignal.timeout(12000) }); } catch { throw Error('見張り役につながりません'); }
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(d.error || '見張り役で失敗しました');
      return d;
    }
    function took(r) {
      seen = r.seen; bad = r.bad; let hit = false;
      for (const f of r.fired) { const a = st.alerts.find(x => x.id === f.id); if (a && !a.fired) { a.fired = f.at; hit = true; } }
      if (hit) keep();
    }
    const list = () => st.alerts.filter(a => !a.fired && a.ref > 0 && WATCH.includes(a.symbol)).map(({ id, symbol, price, ref, memo }) => ({ id, symbol, price, ref, memo }));
    async function subscribe(m) {
      const reg = await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready;
      const { key } = await call('/key', {}, m), old = await reg.pushManager.getSubscription();
      const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
      if (old) { const k = new Uint8Array(old.options.applicationServerKey || []); if (k.length === raw.length && k.every((v, i) => v === raw[i])) return old.toJSON(); await old.unsubscribe(); }
      return (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw })).toJSON();
    }
    // 一覧を渡す。途中で変わったら、もう一度渡す
    function sync() {
      return run ??= (async () => {
        try {
          do { const v = ver, sub = await subscribe(me); if (!me) return; const r = await call('/sync', { sub, alerts: list() }); took(r); dirty = v !== ver; } while (dirty && me);
          err = '';
        } catch (e) { err = e.message; clearTimeout(retry); retry = setTimeout(look, 15000); } finally { run = null; show(); }
      })();
    }
    let t = 0;
    const touch = () => { if (!me) return; dirty = true; ver++; clearTimeout(t); t = setTimeout(sync, 300); show(); };
    const $ = i => document.getElementById(i), hm = s => new Date(s * 1000).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
    function show() {
      if (!$('puState')) return;
      $('puForm').hidden = !!me; $('puOn').hidden = !me;
      const late = me && seen && now() - seen > 600, blocked = me && Notification.permission !== 'granted';
      $('puState').classList.toggle('bad', !!(err || late || blocked || bad.length));
      $('puState').textContent = !me ? (err || 'オンにすると、この画面を閉じていてもスマホに通知が届きます。届くのはゴールド・シルバー・ビットコイン・イーサリアムだけです。') : blocked ? 'スマホの設定で、マイチャートの通知が止められています。許可してください。'
        : err ? `${err}。まだ見張りに反映されていません。` : dirty || run ? '見張り役に伝えています…' : !seen ? '見張りが始まるのを待っています。' : late ? `見張りが ${hm(seen)} から止まっています。価格は自分で確かめてください。`
        : bad.length ? `${bad.map(k => SYM[k].name).join('・')}の価格を取れず、見張れていません。` : `閉じていても届きます（${list().length}件を見張り中${seen ? '・最後の確認 ' + hm(seen) : ''}）。`;
      const out = [...new Set(st.alerts.filter(a => !a.fired && !WATCH.includes(a.symbol)).map(a => SYM[a.symbol].name))];
      $('puOut').textContent = me && out.length ? `${out.join('・')}のアラートは、画面を閉じていると届きません。` : '';
    }
    async function on() {
      const b = $('puGo'), code = $('puCode').value.trim(); err = '';
      if (!code) return $('puCode').focus();
      b.disabled = true;
      try {
        if (await Notification.requestPermission() !== 'granted') throw Error('通知が許可されていません。スマホの設定で許可してください'); // 押した直後に聞かないと断られる
        const m = { device: crypto.randomUUID(), code };
        await subscribe(m); me = m; remember(); $('puCode').value = ''; dirty = true; await sync();
      } catch (e) { err = e.message; } finally { b.disabled = false; show(); }
    }
    async function off() {
      try { await call('/off'); } catch (e) { err = e.message + '。もう一度オフにしてください'; return show(); }
      me = null; dirty = false; err = ''; remember();
      try { await (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription())?.unsubscribe(); } catch { /* 見張り役からは消えている */ }
      show();
    }
    async function look() {
      if (!me || document.hidden || run) return;
      if (dirty) return sync();
      try { const r = await call('/state'); if (!r.on) { dirty = true; return sync(); } took(r); err = ''; } catch (e) { err = e.message; } show();
    }
    function mount(after) {
      const box = document.createElement('div'); after.after(box);
      if (!can) { box.innerHTML = '<p class="hint" id="puNo"></p>'; $('puNo').textContent = /iPhone|iPad/.test(navigator.userAgent) ? 'iPhoneで閉じていても通知を受け取るには、ホーム画面に追加したアイコンから開いてください。' : 'このブラウザーでは、閉じている間の通知を受け取れません。'; return; }
      box.innerHTML = `<div class="row" id="puForm"><input id="puCode" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="合言葉" placeholder="合言葉"><button id="puGo">閉じていても届ける</button></div>
<div class="row" id="puOn"><button id="puTest">通知を試す</button><button id="puOff">オフにする</button></div><p class="hint" id="puState" role="status"></p><p class="hint bad" id="puOut"></p>`;
      $('puGo').onclick = on; $('puOff').onclick = off;
      $('puTest').onclick = async () => { try { await call('/test'); err = ''; } catch (e) { err = e.message; } show(); };
      show(); if (me) { dirty = true; sync(); }
      setInterval(look, 30000); document.addEventListener('visibilitychange', look);
    }
    return { touch, mount: URL_.startsWith('http') ? mount : null };
  })();
  const mt5 = { source: 'api', connected: false, busy: false, message: '', server: '', measured: true, names: {}, candidates: {}, chosen: {}, account: {}, rev: '' };
  const copy = v => JSON.parse(JSON.stringify(v));

  window.SOLO = async (path, d) => {
    const [name, qs] = path.split('?'), q = Object.fromEntries(new URLSearchParams(qs));
    if (name === 'state') {
      const mk = (symbol, tf) => ({ symbol, tf, inds: copy(TPL[0].inds) }); // 最初はTradingViewと同じ構成と色
      return copy({ ui: st.ui ?? { n: 1, cells: [mk('XAUUSD', '5m'), mk('XAUUSD', '1h'), mk('BTCUSD', '1h'), mk('USDJPY', '1h')], look: LOOKS.tv }, drawings: st.drawings, alerts: st.alerts, seq: st.seq, tfs: Object.keys(SEC), webhook: false, mt5,
        symbols: Object.fromEntries(Object.entries(SYM).map(([k, s]) => [k, { name: s.name, digits: s.digits, note: s.src, mt5only: false, trade: false }])) });
    }
    if (name === 'candles') return history(q.symbol, q.tf, +q.before || null, Math.min(+q.n || 500, 1000));
    if (name === 'live') {
      const keys = q.keys.split(',').filter(Boolean).map(k => k.split(':')), errors = [];
      const syms = [...new Set([...q.syms.split(',').filter(k => SYM[k]), ...keys.map(k => k[0]), ...st.alerts.filter(a => !a.fired).map(a => a.symbol)])];
      const safe = (s, p) => p.catch(e => { errors.push(`${SYM[s].name}: ${e.message}`); return null; });
      const all = async (ks, fn) => Object.fromEntries(await Promise.all(ks.map(async k => [String(k).replace(',', ':'), await fn(k)])));
      const [bars, prices] = await Promise.all([all(keys, ([s, t]) => safe(s, latest(s, t))), all(syms, s => safe(s, price(s)))]);
      check(prices);
      return copy({ bars, prices, alerts: st.alerts, errors, mt5, trade: null, sources: Object.fromEntries(syms.map(s => [s, SYM[s].src])), events: st.events.filter(e => e.id > +q.since) });
    }
    if (name === 'save') { for (const k of ['ui', 'drawings']) if (d[k]) st[k] = copy(d[k]); }
    else if (name === 'alert/add') st.alerts.push({ id: ++st.seq, symbol: d.symbol, price: +d.price, memo: String(d.memo || '').slice(0, 100), fired: 0, last: null });
    else if (name === 'alert/delete') st.alerts = st.alerts.filter(a => a.id !== d.id);
    else throw Error('パソコンなしの版では使えません');
    keep(); if (name.startsWith('alert/')) push.touch();
    return copy({ alerts: st.alerts, webhook: false, mt5 });
  };

  // パソコンが要る欄は出さない
  const g = i => document.getElementById(i), gone = e => { e.hidden = true; };
  const src = g('src').closest('.row'); gone(src); gone(src.previousElementSibling); gone(g('srcState'));
  const test = g('nTest'); gone(test); gone(g('hook').closest('.row')); gone(g('hookState'));
  test.nextElementSibling.textContent = push.mount ? '線と設定は、この端末の中だけに保存されます。' : 'アラートは、この画面を開いている間だけ音とお知らせが出ます。線・アラート・設定は、この端末の中だけに保存されます。';
  push.mount?.(g('alerts'));
}
