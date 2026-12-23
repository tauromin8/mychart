// インジケーターの計算。どれも入力と同じ長さの配列を返し、値がない所は null
(function (root) {
  function sma(v, n) {
    const out = Array(v.length).fill(null);
    let sum = 0, cnt = 0;
    v.forEach((x, i) => {
      if (x == null) return;
      sum += x; cnt++;
      if (cnt > n) sum -= v[i - n];
      if (cnt >= n) out[i] = sum / n;
    });
    return out;
  }
  function ema(v, n) {
    const out = Array(v.length).fill(null), k = 2 / (n + 1);
    let sum = 0, cnt = 0, e = null;
    v.forEach((x, i) => {
      if (x == null) return;
      cnt++;
      if (cnt < n) { sum += x; return; }
      e = cnt === n ? (sum + x) / n : x * k + e * (1 - k);
      out[i] = e;
    });
    return out;
  }
  // 中心線は SMA か EMA。幅はどちらでも、TradingViewと同じく単純平均からの標準偏差
  function bb(v, n, m, ma = 'sma') {
    const avg = sma(v, n), mid = ma === 'ema' ? ema(v, n) : avg, up = [], low = [];
    avg.forEach((a, i) => {
      if (a == null) { up.push(null); low.push(null); return; }
      let s = 0;
      for (let j = i - n + 1; j <= i; j++) s += (v[j] - a) ** 2;
      const d = m * Math.sqrt(s / n);
      up.push(mid[i] + d); low.push(mid[i] - d);
    });
    return { mid, up, low };
  }
  function rsi(v, n) {
    const out = Array(v.length).fill(null);
    let g = 0, l = 0;
    for (let i = 1; i < v.length; i++) {
      const d = v[i] - v[i - 1], u = Math.max(d, 0), w = Math.max(-d, 0);
      if (i <= n) { g += u / n; l += w / n; }
      else { g = (g * (n - 1) + u) / n; l = (l * (n - 1) + w) / n; }
      if (i >= n) out[i] = g + l === 0 ? 50 : (100 * g) / (g + l);
    }
    return out;
  }
  function macd(v, f, s, sig) {
    const a = ema(v, f), b = ema(v, s);
    const line = v.map((_, i) => (a[i] == null || b[i] == null ? null : a[i] - b[i]));
    const signal = ema(line, sig);
    return { line, signal, hist: line.map((x, i) => (signal[i] == null ? null : x - signal[i])) };
  }
  // ウィリアムズ%R。bars は [時刻, 始, 高, 安, 終]
  function wpr(bars, n) {
    return bars.map((b, i) => {
      if (i < n - 1) return null;
      let h = -Infinity, l = Infinity;
      for (let j = i - n + 1; j <= i; j++) { h = Math.max(h, bars[j][2]); l = Math.min(l, bars[j][3]); }
      return h === l ? null : (100 * (b[4] - h)) / (h - l);
    });
  }
  // 前日の高値・安値・終値から出すピボット(PP)。最後の足と同じ日の分だけ返す。days は日足
  function pivot(bars, days) {
    const t = bars.length ? bars[bars.length - 1][0] : 0;
    let k = days.length - 1;
    while (k >= 0 && days[k][0] > t) k--;
    if (k < 1 || t >= days[k][0] + 90000) return bars.map(() => null);
    const d = days[k - 1], pp = (d[2] + d[3] + d[4]) / 3;
    return bars.map(b => (b[0] >= days[k][0] ? pp : null));
  }
  // EWO-S の印。考え方は dgtrd 氏の公開スクリプト「Elliott Wave Oscillator Signals by DGT」による。
  // EMA5 と EMA34 の開き(%)が、その EMA(delay) と交差した足に印。開きが strong(%) を超えていれば強い印。
  // 戻り値は足ごとに 0=なし 1=買い 2=強い買い -1=売り -2=強い売り。直近 last 本だけ返す
  function ewos(v, delay, strong, last) {
    const f = ema(v, 5), s = ema(v, 34), w = v.map((_, i) => (f[i] == null || s[i] == null ? null : (f[i] / s[i] - 1) * 100));
    const k = w.findIndex(x => x != null);
    if (k < 0) return v.map(() => 0);
    const g = Array(k).fill(null).concat(ema(w.slice(k), delay));
    return w.map((x, i) => {
      if (i < v.length - last || i < 1 || g[i - 1] == null) return 0;
      if (x > g[i] && w[i - 1] <= g[i - 1]) return x < -strong ? 2 : 1;
      if (x < g[i] && w[i - 1] >= g[i - 1]) return x > strong ? -2 : -1;
      return 0;
    });
  }

  // ---- 追加の計算。TradingViewの標準インジケーターと同じ式 ----
  const from = v => { const k = v.findIndex(x => x != null); return k < 0 ? v.length : k; };
  function wma(v, n) {
    const s = from(v);
    return v.map((_, i) => {
      if (i < s + n - 1) return null;
      let t = 0;
      for (let j = 0; j < n; j++) t += v[i - j] * (n - j);
      return t / (n * (n + 1) / 2);
    });
  }
  function rma(v, n) {
    const out = Array(v.length).fill(null), s = from(v);
    let e = 0;
    for (let i = s; i < v.length; i++) {
      if (i < s + n) { e += v[i] / n; if (i === s + n - 1) out[i] = e; } else out[i] = e = (e * (n - 1) + v[i]) / n;
    }
    return out;
  }
  function hma(v, n) {
    const a = wma(v, Math.max(1, Math.floor(n / 2))), b = wma(v, n);
    return wma(v.map((_, i) => (a[i] == null || b[i] == null ? null : 2 * a[i] - b[i])), Math.max(1, Math.floor(Math.sqrt(n))));
  }
  const MA = { sma, ema, wma, rma, hma }, ma = (t, v, n) => (MA[t] || sma)(v, n);
  const map2 = (a, b, f) => a.map((x, i) => (x == null || b[i] == null ? null : f(x, b[i], i)));
  const hi = (v, n) => v.map((_, i) => (i < n - 1 ? null : Math.max(...v.slice(i - n + 1, i + 1))));
  const lo = (v, n) => v.map((_, i) => (i < n - 1 ? null : Math.min(...v.slice(i - n + 1, i + 1))));
  const tr = b => b.map((x, i) => (i ? Math.max(x[2] - x[3], Math.abs(x[2] - b[i - 1][4]), Math.abs(x[3] - b[i - 1][4])) : x[2] - x[3]));
  const atr = (b, n) => rma(tr(b), n);
  function cci(v, n) {
    const m = sma(v, n);
    return v.map((x, i) => {
      if (m[i] == null) return null;
      let d = 0;
      for (let j = i - n + 1; j <= i; j++) d += Math.abs(v[j] - m[i]) / n;
      return d ? (x - m[i]) / (0.015 * d) : null;
    });
  }
  function dmi(b, n, sm) {
    const up = b.map((x, i) => (i ? x[2] - b[i - 1][2] : null)), dn = b.map((x, i) => (i ? b[i - 1][3] - x[3] : null));
    const t = rma(tr(b).map((x, i) => (i ? x : null)), n);
    const di = (p, q) => map2(rma(map2(p, q, (x, y) => (x > y && x > 0 ? x : 0)), n), t, (x, y) => (y ? 100 * x / y : 0));
    const plus = di(up, dn), minus = di(dn, up);
    return { plus, minus, adx: rma(map2(plus, minus, (x, y) => 100 * Math.abs(x - y) / (x + y || 1)), sm) };
  }
  function supertrend(b, n, f) {
    const a = atr(b, n), v = [], dir = [];
    let U = 0, L = 0, d = 1, on = false;
    b.forEach((x, i) => {
      if (a[i] == null) { v.push(null); dir.push(0); return; }
      const m = (x[2] + x[3]) / 2, pc = i ? b[i - 1][4] : x[4];
      let u = m + f * a[i], l = m - f * a[i];
      if (on) { if (!(l > L || pc < L)) l = L; if (!(u < U || pc > U)) u = U; d = d === 1 ? (x[4] > u ? -1 : 1) : (x[4] < l ? 1 : -1); }
      on = true; U = u; L = l; v.push(d === -1 ? l : u); dir.push(-d);
    });
    return { v, dir };
  }
  function psar(b, start, inc, max) {
    const v = [], dir = [];
    let r, up, ext, af;
    b.forEach((x, i) => {
      if (!i) { v.push(null); dir.push(0); return; }
      const p = b[i - 1];
      let first = false;
      if (i === 1) { up = x[4] > p[4]; ext = up ? x[2] : x[3]; r = up ? p[3] : p[2]; first = true; af = start; }
      r += af * (ext - r);
      if (up ? r > x[3] : r < x[2]) { first = true; r = up ? Math.max(x[2], ext) : Math.min(x[3], ext); up = !up; ext = up ? x[2] : x[3]; af = start; }
      if (!first && (up ? x[2] > ext : x[3] < ext)) { ext = up ? x[2] : x[3]; af = Math.min(af + inc, max); }
      if (up) r = Math.min(r, p[3], i > 1 ? b[i - 2][3] : Infinity); else r = Math.max(r, p[2], i > 1 ? b[i - 2][2] : -Infinity);
      v.push(r); dir.push(up ? 1 : -1);
    });
    return { v, dir };
  }
  // 日足の始まりごとに積算し直す。days は日足
  function vwap(b, days) {
    let k = -1, pv = 0, vol = 0;
    return b.map(x => {
      let j = k;
      while (j + 1 < days.length && days[j + 1][0] <= x[0]) j++;
      if (j !== k) { k = j; pv = vol = 0; }
      if (k < 0) return null;
      pv += (x[2] + x[3] + x[4]) / 3 * x[5]; vol += x[5];
      return vol ? pv / vol : null;
    });
  }
  // 最後の足と同じ日の足だけに、前日の日足から作った値を並べる
  function byDay(bars, days, f) {
    const t = bars.length ? bars[bars.length - 1][0] : 0;
    let k = days.length - 1;
    while (k >= 0 && days[k][0] > t) k--;
    const ok = k >= 1 && t < days[k][0] + 90000, r = ok ? f(days[k - 1]) : f([0, 0, 0, 0, 0]);
    return Object.fromEntries(Object.entries(r).map(([n, x]) => [n, bars.map(b => (ok && b[0] >= days[k][0] ? x : null))]));
  }
  // a が b を上に抜けた足は 1、下に抜けた足は -1
  const cross = (a, b) => a.map((x, i) => (i && x != null && b[i] != null && a[i - 1] != null && b[i - 1] != null ? (x > b[i] && a[i - 1] <= b[i - 1] ? 1 : x < b[i] && a[i - 1] >= b[i - 1] ? -1 : 0) : 0));

  // ---- 指標の一覧。設定画面はここから自動で作られる ----
  const SRC = { close: '終値', open: '始値', high: '高値', low: '安値', hl2: '(高+安)/2', hlc3: '(高+安+終)/3', ohlc4: '(始+高+安+終)/4' };
  const pick = { close: b => b[4], open: b => b[1], high: b => b[2], low: b => b[3], hl2: b => (b[2] + b[3]) / 2, hlc3: b => (b[2] + b[3] + b[4]) / 3, ohlc4: b => (b[1] + b[2] + b[3] + b[4]) / 4 };
  const MAS = { sma: 'SMA', ema: 'EMA', wma: 'WMA', rma: 'RMA（SMMA）', hma: 'HMA' };
  const int = (k, n, d, min = 1, max = 1000) => ({ k, n, d, t: 'num', min, max, step: 1 });
  const num = (k, n, d, min, max, step) => ({ k, n, d, t: 'num', min, max, step });
  const sel = (k, n, d, opts) => ({ k, n, d, t: 'sel', opts });
  const src = (d = 'close') => sel('src', '計算に使う価格', d, SRC);
  const line = (k, n, c, w = 1, o) => ({ k, n, t: 'line', d: { on: true, c, w, s: '0', o: 100, ...o } });
  const mark = (k, n, sign, c, o) => ({ k, n, t: 'mark', sign, d: { on: true, c, shape: sign > 0 ? 'arrowUp' : 'arrowDown', z: 1, txt: '', ...o } });
  const lvl = (k, n, v, o) => ({ k, n, d: { on: true, v, c: '#787b86', ...o } });
  const marks = [mark('up', '買いの印', 1, '#4caf50'), mark('dn', '売りの印', -1, '#ff5252')];
  // EWO-S は TradingView と同じラベル型。c2 は強い印の色
  const tags = [mark('up', '買いの印', 1, '#4caf50', { shape: 'label', c2: '#006400' }), mark('dn', '売りの印', -1, '#ff5252', { shape: 'label', c2: '#910000' })];
  const DEFS = {
    ma: { name: '移動平均線', g: 'トレンド', words: 'MA SMA EMA WMA HMA いどうへいきん', at: 'price', short: i => `${i.ma.toUpperCase()} ${i.len}`,
      inputs: [sel('ma', '種類', 'ema', MAS), int('len', '期間', 20), src()], plots: [line('v', '線', '#e0b24a')], calc: (x, i) => ({ v: ma(i.ma, x.src(i.src), i.len) }) },
    bb: { name: 'ボリンジャーバンド', g: 'トレンド', words: 'BB bollinger', at: 'price', short: i => `BB ${i.len} ${i.mult}`,
      inputs: [int('len', '期間', 20), num('mult', '標準偏差の倍率', 2, 0.1, 50, 0.1), sel('ma', '中心線の種類', 'sma', MAS), src()],
      plots: [line('mid', '中心線', '#2962ff'), line('up', '上の線', '#f23645'), line('low', '下の線', '#089981')], fills: [{ k: 'bg', n: '背景', a: 'up', b: 'low', d: { on: true, c: '#2962ff', c2: '#2962ff', o: 6 } }],
      calc: (x, i) => { const v = x.src(i.src), b = bb(v, i.len, i.mult), m = ma(i.ma, v, i.len), mv = a => map2(a, b.mid, (p, q, j) => (m[j] == null ? null : p - q + m[j])); return { mid: m, up: mv(b.up), low: mv(b.low) }; } },
    ichi: { name: '一目均衡表', g: 'トレンド', words: 'ichimoku いちもく 雲', at: 'price', short: i => `一目 ${i.a} ${i.b} ${i.c}`,
      inputs: [int('a', '転換線の期間', 9), int('b', '基準線の期間', 26), int('c', '先行スパンBの期間', 52), int('d', 'ずらす本数', 26, 1, 200)],
      plots: [line('conv', '転換線', '#2962ff'), line('base', '基準線', '#b71c1c'), { ...line('lag', '遅行スパン', '#43a047'), shift: i => 1 - i.d }, { ...line('sa', '先行スパンA', '#a5d6a7'), shift: i => i.d - 1 }, { ...line('sb', '先行スパンB', '#ef9a9a'), shift: i => i.d - 1 }],
      fills: [{ k: 'kumo', n: '雲', a: 'sa', b: 'sb', two: true, d: { on: true, c: '#43a047', c2: '#f44336', o: 15 } }],
      calc: (x, i) => { const m = n => map2(hi(x.h, n), lo(x.l, n), (p, q) => (p + q) / 2), conv = m(i.a), base = m(i.b); return { conv, base, lag: x.c, sa: map2(conv, base, (p, q) => (p + q) / 2), sb: m(i.c) }; } },
    st: { name: 'スーパートレンド', g: 'トレンド', words: 'supertrend', at: 'price', short: i => `Supertrend ${i.len} ${i.f}`, inputs: [int('len', 'ATRの期間', 10), num('f', '倍率', 3, 0.1, 100, 0.1)],
      plots: [{ ...line('v', '線', '', 2), cs: [['上昇中', '#089981'], ['下降中', '#f23645']], ci: (r, j) => (r.dir[j] > 0 ? 0 : 1), brk: true }], calc: (x, i) => supertrend(x.bars, i.len, i.f) },
    sar: { name: 'パラボリックSAR', g: 'トレンド', words: 'parabolic psar', at: 'price', short: i => `SAR ${i.s} ${i.i} ${i.m}`, inputs: [num('s', '開始値', 0.02, 0.001, 1, 0.01), num('i', '増加', 0.02, 0.001, 1, 0.01), num('m', '最大', 0.2, 0.01, 1, 0.01)],
      plots: [line('v', '点', '#2962ff', 1, { s: 'dot' })], calc: (x, i) => psar(x.bars, i.s, i.i, i.m) },
    kc: { name: 'ケルトナーチャネル', g: 'トレンド', words: 'keltner KC', at: 'price', short: i => `KC ${i.len} ${i.mult} ${i.n}`, inputs: [int('len', '期間', 20), num('mult', '倍率', 2, 0.1, 50, 0.1), int('n', 'ATRの期間', 10), sel('ma', '中心線の種類', 'ema', MAS), src()],
      plots: [line('mid', '中心線', '#2962ff'), line('up', '上の線', '#2962ff'), line('low', '下の線', '#2962ff')], fills: [{ k: 'bg', n: '背景', a: 'up', b: 'low', d: { on: true, c: '#2962ff', c2: '#2962ff', o: 6 } }],
      calc: (x, i) => { const mid = ma(i.ma, x.src(i.src), i.len), a = atr(x.bars, i.n); return { mid, up: map2(mid, a, (p, q) => p + i.mult * q), low: map2(mid, a, (p, q) => p - i.mult * q) }; } },
    dc: { name: 'ドンチャンチャネル', g: 'トレンド', words: 'donchian DC 高値 安値 ブレイク', at: 'price', short: i => `DC ${i.len}`, inputs: [int('len', '期間', 20)],
      plots: [line('mid', '中心線', '#ff6d00'), line('up', '上の線', '#2962ff'), line('low', '下の線', '#2962ff')], fills: [{ k: 'bg', n: '背景', a: 'up', b: 'low', d: { on: true, c: '#2962ff', c2: '#2962ff', o: 6 } }],
      calc: (x, i) => { const up = hi(x.h, i.len), low = lo(x.l, i.len); return { up, low, mid: map2(up, low, (p, q) => (p + q) / 2) }; } },
    pivot: { name: 'ピボット', g: '水準', words: 'pivot PP R1 S1', at: 'price', days: true, short: () => 'ピボット', note: '前日の高値・安値・終値から計算し、当日分だけ表示します。日足と週足では出ません。', inputs: [],
      plots: [['pp', 'PP', '#fb8c00', true], ['r1', 'R1', '#f23645'], ['r2', 'R2', '#f23645'], ['r3', 'R3', '#f23645'], ['s1', 'S1', '#089981'], ['s2', 'S2', '#089981'], ['s3', 'S3', '#089981']].map(([k, n, c, on]) => ({ ...line(k, n, c, 1, { on: !!on }), title: n, flat: true })),
      calc: x => byDay(x.bars, x.days, ([, , h, l, c]) => { const pp = (h + l + c) / 3; return { pp, r1: 2 * pp - l, s1: 2 * pp - h, r2: pp + h - l, s2: pp - h + l, r3: h + 2 * (pp - l), s3: l - 2 * (h - pp) }; }) },
    pday: { name: '前日の高値・安値', g: '水準', words: 'previous day high low PDH PDL', at: 'price', days: true, short: () => '前日高安', note: '当日分だけ表示します。日足と週足では出ません。', inputs: [],
      plots: [{ ...line('h', '前日高値', '#f23645'), title: '前日高値', flat: true }, { ...line('l', '前日安値', '#089981'), title: '前日安値', flat: true }, { ...line('c', '前日終値', '#787b86', 1, { on: false }), title: '前日終値', flat: true }],
      calc: x => byDay(x.bars, x.days, ([, , h, l, c]) => ({ h, l, c })) },
    vwap: { name: 'VWAP', g: '出来高', words: '出来高加重平均', at: 'price', days: true, short: () => 'VWAP', note: '1日ごとに計算し直します。MT5の出来高は値動きの回数なので、TradingViewとは値が少し違います。', inputs: [], plots: [line('v', '線', '#2962ff')], calc: x => ({ v: vwap(x.bars, x.days) }) },
    vol: { name: '出来高', g: '出来高', words: 'volume', at: 'price', own: true, prec: 0, lab: false, short: () => '出来高', inputs: [int('len', '平均線の期間', 20)],
      plots: [{ k: 'v', n: '棒', t: 'hist', d: { on: true, o: 50 }, cs: [['上昇', '#26a69a'], ['下降', '#ef5350']], ci: (r, j, b) => (b[j][4] >= b[j][1] ? 0 : 1) }, line('m', '平均線', '#2962ff', 1, { on: false })], calc: (x, i) => { const v = x.bars.map(b => b[5]); return { v, m: sma(v, i.len) }; } },
    macd: { name: 'MACD', g: 'オシレーター', words: 'macd', at: 'new', short: i => `MACD ${i.f} ${i.s} ${i.g}`, inputs: [int('f', '短期', 12), int('s', '長期', 26), int('g', 'シグナル', 9), src()],
      plots: [{ k: 'hist', n: '棒', t: 'hist', d: { on: true, o: 100 }, cs: [['プラスで伸びる', '#26a69a'], ['プラスで縮む', '#b2dfdb'], ['マイナスで縮む', '#ffcdd2'], ['マイナスで伸びる', '#ff5252']], ci: (r, j) => { const x = r.hist[j], p = r.hist[j - 1]; return x >= 0 ? (p == null || x > p ? 0 : 1) : p != null && x > p ? 2 : 3; } }, line('line', 'MACD線', '#2962ff'), line('signal', 'シグナル線', '#ff6d00')],
      levels: [lvl('z', 'ゼロの線', 0)], calc: (x, i) => macd(x.src(i.src), i.f, i.s, i.g) },
    rsi: { name: 'RSI', g: 'オシレーター', words: 'rsi', at: 'new', prec: 2, short: i => `RSI ${i.len}`, inputs: [int('len', '期間', 14), src(), sel('mt', '平均線の種類', 'sma', MAS), int('ml', '平均線の期間', 14)],
      plots: [line('v', 'RSI', '#7e57c2'), line('m', '平均線', '#fdd835', 1, { on: false })], levels: [lvl('h', '上の線', 70), lvl('m', '中央の線', 50, { on: false }), lvl('l', '下の線', 30)], calc: (x, i) => { const v = rsi(x.src(i.src), i.len); return { v, m: ma(i.mt, v, i.ml) }; } },
    stoch: { name: 'ストキャスティクス', g: 'オシレーター', words: 'stochastic ストキャス', at: 'new', prec: 2, short: i => `Stoch ${i.k} ${i.s} ${i.d}`, inputs: [int('k', '%Kの期間', 14), int('s', '%Kの平滑化', 1), int('d', '%Dの期間', 3)],
      plots: [line('k', '%K', '#2962ff'), line('d', '%D', '#ff6d00')], levels: [lvl('h', '上の線', 80), lvl('l', '下の線', 20)], calc: (x, i) => { const h = hi(x.h, i.k), l = lo(x.l, i.k), k = sma(x.c.map((c, j) => (h[j] == null ? null : h[j] === l[j] ? 50 : 100 * (c - l[j]) / (h[j] - l[j]))), i.s); return { k, d: sma(k, i.d) }; } },
    wpr: { name: 'ウィリアムズ%R', g: 'オシレーター', words: 'williams WPR', at: 'new', prec: 2, short: i => `WPR ${i.len}`, inputs: [int('len', '期間', 14)], plots: [line('v', '線', '#7e57c2')], levels: [lvl('h', '上の線', -20), lvl('m', '中央の線', -50, { on: false }), lvl('l', '下の線', -80)], calc: (x, i) => ({ v: wpr(x.bars, i.len) }) },
    cci: { name: 'CCI', g: 'オシレーター', words: 'cci', at: 'new', prec: 2, short: i => `CCI ${i.len}`, inputs: [int('len', '期間', 20), src('hlc3')], plots: [line('v', '線', '#2962ff')], levels: [lvl('h', '上の線', 100), lvl('l', '下の線', -100)], calc: (x, i) => ({ v: cci(x.src(i.src), i.len) }) },
    dmi: { name: 'DMI / ADX', g: 'オシレーター', words: 'adx dmi', at: 'new', prec: 2, short: i => `DMI ${i.len} ${i.s}`, inputs: [int('len', 'DIの期間', 14), int('s', 'ADXの平滑化', 14)], plots: [line('adx', 'ADX', '#f50057'), line('plus', '+DI', '#2962ff'), line('minus', '-DI', '#ff6d00')], levels: [lvl('a', '目安の線', 25, { on: false })], calc: (x, i) => dmi(x.bars, i.len, i.s) },
    atr: { name: 'ATR', g: 'オシレーター', words: 'atr 値幅', at: 'new', short: i => `ATR ${i.len}`, inputs: [int('len', '期間', 14)], plots: [line('v', '線', '#b71c1c')], calc: (x, i) => ({ v: atr(x.bars, i.len) }) },
    ewos: { name: 'EWO-S（反転の印）', g: '印', words: 'elliott wave サイン DGT', at: 'mark', short: i => `EWO-S ${i.d} ${i.s}`, note: 'dgtrd氏の公開スクリプトの考え方を元にしています。できている途中の足の印は、消えることがあります。', inputs: [int('d', '遅らせる本数', 5, 2, 100), num('s', '強い印にする開き(%)', 13, 0.01, 100, 0.01), int('n', '表示する本数', 233, 1, 5000)], plots: tags, calc: (x, i) => ({ m: ewos(x.c, i.d, i.s, i.n) }) },
    mac: { name: '移動平均線クロスの印', g: '印', words: 'golden dead cross ゴールデンクロス デッドクロス サイン', at: 'mark', short: i => `${i.t1.toUpperCase()}${i.n1}×${i.t2.toUpperCase()}${i.n2}`, note: '短期が長期を上に抜けたら買い、下に抜けたら売りの印です。短期の期間を1にすると、価格と移動平均線のクロスになります。', inputs: [sel('t1', '短期の種類', 'ema', MAS), int('n1', '短期の期間', 9), sel('t2', '長期の種類', 'ema', MAS), int('n2', '長期の期間', 21), src()], plots: marks, calc: (x, i) => ({ m: cross(ma(i.t1, x.src(i.src), i.n1), ma(i.t2, x.src(i.src), i.n2)) }) },
    rsis: { name: 'RSIの印', g: '印', words: '買われすぎ 売られすぎ サイン', at: 'mark', short: i => `RSI印 ${i.len} ${i.l}/${i.h}`, note: 'RSIが下の値を上に抜けたら買い、上の値を下に抜けたら売りの印です。', inputs: [int('len', '期間', 14), num('l', '下の値', 30, 1, 99, 1), num('h', '上の値', 70, 1, 99, 1), src()], plots: marks,
      calc: (x, i) => { const v = rsi(x.src(i.src), i.len), a = cross(v, v.map(() => i.l)), b = cross(v, v.map(() => i.h)); return { m: a.map((q, j) => (q > 0 ? 1 : b[j] < 0 ? -1 : 0)) }; } },
    macs: { name: 'MACDクロスの印', g: '印', words: 'macd サイン', at: 'mark', short: i => `MACD印 ${i.f} ${i.s} ${i.g}`, note: 'MACD線がシグナル線を上に抜けたら買い、下に抜けたら売りの印です。', inputs: [int('f', '短期', 12), int('s', '長期', 26), int('g', 'シグナル', 9), src()], plots: marks, calc: (x, i) => { const r = macd(x.src(i.src), i.f, i.s, i.g); return { m: cross(r.line, r.signal) }; } },
  };
  const ctx = (bars, days = []) => { const m = {}, s = k => (m[k] ??= bars.map(pick[k] || pick.close)); return { bars, days, src: s, get c() { return s('close'); }, get h() { return s('high'); }, get l() { return s('low'); } }; };

  // 保存してある設定(変えた所だけ)に初期値を合わせて、全項目そろった形にする
  function full(c) {
    const d = DEFS[c.t], inp = {}, pl = {}, lv = {}, fl = {};
    for (const x of d.inputs) {
      const v = c.in?.[x.k];
      inp[x.k] = x.t === 'sel' ? (v in x.opts ? v : x.d) : Number.isFinite(v) && v >= x.min && v <= x.max ? v : x.d;
    }
    for (const x of d.plots) { pl[x.k] = { ...x.d, ...c.pl?.[x.k] }; if (x.cs) pl[x.k].cs = x.cs.map((q, j) => c.pl?.[x.k]?.cs?.[j] || q[1]); }
    for (const x of d.levels || []) lv[x.k] = { ...x.d, ...c.lv?.[x.k] };
    for (const x of d.fills || []) fl[x.k] = { ...x.d, ...c.fl?.[x.k] };
    return { in: inp, pl, lv, fl, at: d.at === 'mark' ? 'mark' : c.at || d.at, lab: c.lab ?? d.lab ?? d.at === 'new' };
  }
  // 以前の保存形式を今の形に直す
  function norm(c) {
    if (c.t) return DEFS[c.t] ? c : null;
    const p = c.p || [], w = c.w || 1, lab = c.label, one = { v: { c: c.color, w } };
    switch (c.type) {
      case 'sma': case 'ema': return { t: 'ma', in: { ma: c.type, len: p[0] }, pl: one, ...(lab && { lab }) };
      case 'bb': { const b = c.band || c.color; return { t: 'bb', in: { len: p[0], mult: p[1], ma: c.ma || 'sma' }, pl: { mid: { c: c.color, w, s: c.band ? '0' : '2' }, up: { c: b, w }, low: { c: b, w } }, fl: { bg: { on: false } }, ...(lab && { lab }) }; }
      case 'rsi': case 'wpr': return { t: c.type, in: { len: p[0] }, pl: one };
      case 'macd': return { t: 'macd', in: { f: p[0], s: p[1], g: p[2] }, pl: { line: { c: c.color, w }, signal: { c: c.signal || '#ef8354', w } } };
      case 'pivot': return { t: 'pivot', pl: { pp: { c: c.color, w } }, lab: true };
      case 'ewos': return { t: 'ewos', in: { d: p[0], s: p[1], n: p[2] }, pl: { up: { c: c.color }, dn: { c: c.down || '#ff5252' } } };
    }
    return null;
  }
  const api = { ewos, wpr, pivot, sma, ema, bb, rsi, macd, wma, rma, hma, atr, cci, dmi, supertrend, psar, vwap, cross, byDay, DEFS, ctx, full, norm };
  if (typeof module !== 'undefined') module.exports = api; else root.Ind = api;
})(this);
