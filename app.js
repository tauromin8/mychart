const $ = id => document.getElementById(id);
const LC = LightweightCharts, JST = 9 * 3600;
const TFS = { '1m': '1分', '3m': '3分', '5m': '5分', '15m': '15分', '30m': '30分', '1h': '1時間', '2h': '2時間', '4h': '4時間', '1d': '日', '1w': '週' };
const TFSEC = { '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '2h': 7200, '4h': 14400, '1d': 86400, '1w': 604800 }, DAY = 86400;
const DEFS = Ind.DEFS, COLORS = ['#e0b24a', '#5aa9e6', '#c77dd8', '#7bc67e', '#ef8354'];
const emaLine = (len, c) => ({ t: 'ma', in: { ma: 'ema', len }, pl: { v: { c, w: 2 } }, lab: true });
// 最初から入っているテンプレート。1つ目は TradingView で表示していた構成
const TPL = [
  { name: 'TradingViewと同じ構成', inds: [emaLine(200, '#f13742'), emaLine(75, '#4bb152'), emaLine(21, '#f6db34'),
    { t: 'bb', in: { len: 20, mult: 2, ma: 'ema' }, pl: { mid: { c: '#ffffff', w: 2 }, up: { c: '#9c26af', w: 2 }, low: { c: '#9c26af', w: 2 } }, fl: { bg: { on: false } }, lab: true },
    emaLine(9, '#2563fc'), { t: 'pivot', pl: { pp: { c: '#fd9a01', w: 2 } }, lab: true },
    { t: 'macd', pl: { line: { c: '#2f28ff' }, signal: { c: '#ffb504' } } }, { t: 'wpr', pl: { v: { c: '#eb4279', w: 2 } } }, { t: 'ewos' }] },
  { name: 'シンプル（EMA20・SMA75・RSI）', inds: [{ t: 'ma', in: { len: 20 } }, { t: 'ma', in: { ma: 'sma', len: 75 }, pl: { v: { c: '#5aa9e6' } } }, { t: 'rsi' }] },
];
const UP = '#2fa58c', DOWN = '#e2574c';
// price: 現在値の線と札の色(なければ足の色)、sep: 欄の区切り線の色、edge: 軸の枠線を出すか、ui: 上と右の操作欄の色(black なら黒、なければ紺)、count: 足の残り時間(false で隠す)
const LOOKS = {
  dark: { bg: '#10141c', text: '#8a94a8', grid: '#1b212d', gridOn: true, up: UP, down: DOWN, wup: UP, wdown: DOWN, hollow: false, log: false, line: '#2962ff' },
  tv: { bg: '#000000', text: '#dbdbdb', grid: '#1f1f1f', gridOn: false, price: '#ffffff', sep: '#cfcfcf', edge: false, ui: 'black', up: '#089981', down: '#f23645', wup: '#089981', wdown: '#f23645', hollow: false, log: false },
  light: { bg: '#ffffff', text: '#131722', grid: '#e9ecf2', gridOn: true, up: '#089981', down: '#f23645', wup: '#089981', wdown: '#f23645', hollow: false, log: false },
};
const look = () => ({ ...LOOKS.dark, ...S.ui.look });
// チャートの種類。s は部品での名前
const KINDS = { candle: { name: 'ローソク足' }, ha: { name: '平均足', s: 'CandlestickSeries' }, bar: { name: 'バー', s: 'BarSeries' }, line: { name: 'ライン', s: 'LineSeries' }, area: { name: 'エリア', s: 'AreaSeries' } };
const alpha = (c, o) => c + Math.round(Math.max(0, Math.min(100, o)) * 2.55).toString(16).padStart(2, '0');
const SIDE = { buy: '買い', sell: '売り' }, KIND = { market: '成行', limit: '指値', stop: '逆指値' };
// 指で使う小さい画面か。線をつかめる範囲を広げ、画面の並びもスマホ用にする
const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600, NEAR = PHONE ? 2.4 : 1;
if (PHONE) document.documentElement.dataset.phone = '';
let S, cells = [], active = 0, seen = 0, alertsKey = '';

function el(tag, text, props) { const e = document.createElement(tag); if (text != null) e.textContent = text; return Object.assign(e, props); }
async function api(path, body, signal) {
  if (window.SOLO) return SOLO(path, body); // パソコンなし版(solo/solo.js)
  const r = await fetch('/api/' + path, signal ? { signal } : body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw Error(j.error);
  return j;
}
function status(t, bad) { $('status').textContent = t; $('status').className = bad ? 'bad' : ''; }
const fail = e => status(e.message, true);
let saveTimer = null, saving = 0, slot = 'ui';
// 線は銘柄ごとに、変わったものだけ送る。パソコンとスマホで同時に開いても、互いの線を消さないため
const synced = {}, pack = sym => JSON.stringify({ h: [], t: [], o: [], ...S.drawings[sym] }), NONE = JSON.stringify({ h: [], t: [], o: [] });
const dirty = sym => pack(sym) !== (synced[sym] ?? NONE);
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 300); }
async function flush() {
  saveTimer = null;
  const body = { [slot]: S.ui }, sent = {};
  if (!S.revs) body.drawings = S.drawings; // 開き直す前の古いサーバーは、全部をまとめて入れ替える
  else for (const k of Object.keys(S.drawings)) if (dirty(k)) { sent[k] = pack(k); (body.drawings ??= {})[k] = S.drawings[k]; }
  saving++;
  try { const r = await api('save', body); Object.assign(synced, sent); for (const k in sent) S.revs[k] = r.revs[k]; } catch (e) { fail(e); }
  saving--;
}
// 別の端末で変わった線を取り込む。描いている途中や設定を開いている間は待つ
const editing = () => saveTimer != null || saving > 0 || $('line').open || cells.some(c => c.drag || c.tool);
async function pull(revs) {
  if (!S.revs || !revs) return;
  for (const [k, rev] of Object.entries(revs)) {
    if (rev === S.revs[k] || editing()) continue;
    if (dirty(k)) { save(); continue; }
    const r = await api('drawings?symbol=' + encodeURIComponent(k));
    if (editing() || dirty(k)) continue;
    const d = draws(k);
    // 変わっていない線はそのまま残す(選んでいる線や「元に戻す」が効かなくならないように)
    for (const q of ['h', 't', 'o']) { const old = d[q].map(x => [JSON.stringify(x), x]); d[q].splice(0, d[q].length, ...(r.d[q] || []).map(x => { const j = JSON.stringify(x); return old.find(y => y[0] === j)?.[1] ?? x; })); }
    synced[k] = pack(k); S.revs[k] = r.rev; redraw();
  }
}
const fmt = (sym, p) => p.toFixed(S.symbols[sym].digits);
// 描いた線。h は水平線 {p: 価格}、t はトレンド線 {a: [時刻, 価格, 時刻, 価格]}。c は色、w は太さ、s は線の種類
// o はそのほかの図形 {t: 種類, a: [時刻, 価格, ...]}。t は r=四角 f=フィボナッチ v=縦線(時刻だけ) x=文字 p=平行線 w=矢印。k は固定、x は右に伸ばす
const LINE = {
  h: { c: '#5aa9e6', w: 1, s: '0' }, t: { c: '#5aa9e6', w: 2, s: '0' }, v: { c: '#5aa9e6', w: 1, s: '0', lb: true },
  r: { c: '#9c27b0', w: 1, s: '0', bg: true, bc: '#9c27b0', bo: 20 },
  // lv は [水準, 色, 表示するか]。終点が0、始点が1(TradingViewと同じ向き)。rv で逆、ln は始点と終点を結ぶ線、pr は価格の表示
  f: { c: '#787b86', w: 1, s: '0', bg: true, bo: 10, ln: true, pr: true, rv: false,
    lv: [[0, '#787b86', true], [0.236, '#f23645', true], [0.382, '#ff9800', true], [0.5, '#4caf50', true], [0.618, '#089981', true], [0.786, '#00bcd4', true], [1, '#787b86', true], [1.272, '#ff9800', false], [1.618, '#2962ff', false], [2.618, '#f23645', false]] },
  // d は2本目までの価格の差、md は真ん中の線
  p: { c: '#2962ff', w: 2, s: '0', bg: true, bc: '#2962ff', bo: 15, md: true },
  w: { c: '#2962ff', w: 2, s: '0' },
  x: { c: '#ffffff', z: 14, b: false, bg: false, bc: '#2962ff' },
};
const NAME = { h: '水平線', t: 'トレンド線', r: '四角', f: 'フィボナッチ', v: '縦線', x: '文字', p: '平行線', w: '矢印' };
// 「全部これにする」「次からこの設定で引く」で写す項目
const STYLE = { h: ['c', 'w', 's'], t: ['c', 'w', 's'], v: ['c', 'w', 's', 'lb'], r: ['c', 'w', 's', 'bg', 'bc', 'bo'], f: ['c', 'w', 's', 'bg', 'bo', 'ln', 'pr', 'rv', 'lv'], x: ['c', 'z', 'b', 'bg', 'bc'], p: ['c', 'w', 's', 'bg', 'bc', 'bo', 'md'], w: ['c', 'w', 's'] };
const styleOf = (k, l) => structuredClone(Object.fromEntries(STYLE[k].map(q => [q, l[q]])));
const newLine = (k, o) => ({ ...structuredClone({ ...LINE[k], ...S.ui.line?.[k] }), ...o });
const draws = sym => { const d = (S.drawings[sym] ??= { h: [], t: [] }); d.o ??= []; return d; };
const listOf = (sym, k) => draws(sym)[k === 'h' || k === 't' ? k : 'o'];

const ICON = {
  eye: '<path d="M1 8s2.5-4.5 7-4.5S15 8 15 8s-2.5 4.5-7 4.5S1 8 1 8z"/><circle cx="8" cy="8" r="2"/>',
  off: '<path d="M1 8s2.5-4.5 7-4.5S15 8 15 8s-2.5 4.5-7 4.5S1 8 1 8z"/><path d="M2.5 13.5l11-11"/>',
  gear: '<path d="M2 4.5h7M12.5 4.5H14M2 11.5h2M7.5 11.5H14"/><circle cx="10.7" cy="4.5" r="1.8"/><circle cx="5.8" cy="11.5" r="1.8"/>',
  candle: '<path d="M5 1.5v3M5 11v3.5M11 3v2.5M11 10v3"/><rect x="3.3" y="4.5" width="3.4" height="6.5"/><rect x="9.3" y="5.5" width="3.4" height="4.5"/>',
  ha: '<path d="M5 1.5v3M5 11v3.5M11 3v2.5M11 10v3"/><path fill="currentColor" d="M3.3 4.5h3.4V11H3.3zM9.3 5.5h3.4V10H9.3z"/>',
  bar: '<path d="M5 2v12M2.5 5H5M5 11h2.5M11 3v10M8.5 6H11M11 10h2.5"/>', line: '<path d="M1.5 12l4-5 3 2.5 6-7"/>',
  area: '<path d="M1.5 12l4-5 3 2.5 6-7"/><path fill="currentColor" stroke="none" opacity=".35" d="M1.5 12l4-5 3 2.5 6-7V14h-13z"/>',
  del: '<path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/>', up: '<path d="M8 12.5v-9M4 7l4-4 4 4"/>', down: '<path d="M8 3.5v9M4 9l4 4 4-4"/>',
};
// 絵のボタン。name は読み上げとマウスを重ねたときの説明
function icon(k, name, onclick) {
  const b = el('button', null, { className: 'ic', title: name, ariaLabel: name, type: 'button', onclick });
  b.innerHTML = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">${ICON[k]}</svg>`;
  return b;
}
// 2本の線の間を塗る(一目の雲やバンドの背景)
class Band {
  constructor(chart, series, c1, c2) { this.chart = chart; this.series = series; this.c = [c1, c2]; this.a = this.b = []; this.shift = 0; this.view = { zOrder: () => 'bottom', renderer: () => ({ draw: t => this.draw(t) }) }; }
  attached(p) { this.request = p.requestUpdate; }
  detached() { this.request = null; }
  paneViews() { return [this.view]; }
  set(a, b, shift) { this.a = a; this.b = b; this.shift = shift; this.request?.(); }
  draw(target) {
    const ts = this.chart.timeScale(), r = ts.getVisibleLogicalRange();
    if (!r) return;
    target.useBitmapCoordinateSpace(({ context: g, horizontalPixelRatio: hr, verticalPixelRatio: vr }) => {
      let run = [], side = null;
      const flush = () => {
        if (run.length > 1) {
          g.beginPath(); run.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
          for (let i = run.length - 1; i >= 0; i--) g.lineTo(run[i][0], run[i][2]);
          g.closePath(); g.fillStyle = this.c[side ? 0 : 1]; g.fill();
        }
      };
      const n = this.a.length + this.shift;
      for (let i = Math.max(0, this.shift, Math.floor(r.from) - 1); i <= Math.min(n - 1, Math.ceil(r.to) + 1); i++) {
        const a = this.a[i - this.shift], b = this.b[i - this.shift], x = ts.logicalToCoordinate(i);
        const p = a == null || b == null || x == null ? null : [x * hr, this.series.priceToCoordinate(a) * vr, this.series.priceToCoordinate(b) * vr];
        if (!p) { flush(); run = []; side = null; continue; }
        if (side !== null && a >= b !== side) { run.push(p); flush(); run = []; }
        side = a >= b; run.push(p);
      }
      flush();
    });
  }
}

// TradingViewのラベル型の印(角の丸い小さな札で、足の側だけ尖る)。部品に標準の形がないので自分で描く
const TAG = { w: 7, h: 8, tip: 3, gap: 7, font: 11 };
class Tags {
  constructor(cell) { this.cell = cell; this.m = []; this.view = { zOrder: () => 'top', renderer: () => ({ draw: t => this.draw(t) }) }; }
  attached({ requestUpdate }) { this.request = requestUpdate; }
  paneViews() { return [this.view]; }
  // m = [{ i 何本目の足か, up 買いなら true, p 足の安値か高値, c 色, z 大きさ, txt 文字 }]
  set(m) { const key = JSON.stringify(m); if (key === this.key) return; this.key = key; this.m = m; this.request?.(); }
  // 端の足の印が画面の外に切れないように、上下に余白を取る
  autoscaleInfo(from, to) {
    const need = up => Math.max(0, ...this.m.filter(m => m.up === up && m.i >= from && m.i <= to).map(m => TAG.gap + (TAG.h + TAG.tip) * m.z + (m.txt ? 8 : 0)));
    const above = need(false), below = need(true);
    return above || below ? { priceRange: null, margins: { above, below } } : null;
  }
  draw(target) {
    const ts = this.cell.chart.timeScale(), r = ts.getVisibleLogicalRange(), used = {};
    if (!r) return;
    target.useMediaCoordinateSpace(({ context: g }) => {
      g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const { i, up, p, c, z, txt } of this.m) {
        if (i < r.from - 2 || i > r.to + 2) continue;
        const x = ts.logicalToCoordinate(i), y = this.cell.candle.priceToCoordinate(p), d = up ? 1 : -1;
        if (x == null || y == null) continue;
        g.font = `${TAG.font + 2 * (z - 1)}px sans-serif`;
        const w = txt ? Math.max(TAG.w * z, g.measureText(txt).width + 8) : TAG.w * z, h = TAG.h * z + (txt ? 8 : 0), tip = TAG.tip * z;
        // 同じ足に印が重なるときは、外側へずらす
        const k = i + (up ? 'b' : 'a'), a = y + d * (TAG.gap + (used[k] || 0)), b = a + d * tip, e = b + d * h, q = Math.min(2.5 * z, w / 2, h / 2), t = Math.min(w / 2, 3.5 * z);
        used[k] = (used[k] || 0) + tip + h + 2;
        g.beginPath(); g.moveTo(x, a); g.lineTo(x + t, b);
        if (t < w / 2) g.lineTo(x + w / 2, b);
        g.arcTo(x + w / 2, e, x, e, q); g.arcTo(x - w / 2, e, x - w / 2, b, q); g.lineTo(x - w / 2, b); g.lineTo(x - t, b);
        g.closePath(); g.fillStyle = c; g.fill();
        if (txt) { g.fillStyle = '#ffffff'; g.fillText(txt, x, (b + e) / 2); }
      }
      g.restore();
    });
  }
}

// 足が確定する時刻。FXとゴールドの週足だけは、アメリカ東部時間の金曜17時に終わる
function closeAt(sym, tf, start) {
  if (tf !== '1w' || ['BTCUSD', 'ETHUSD'].includes(sym)) return start + TFSEC[tf];
  const d = Math.floor(toNY(start) / DAY);
  return fromNY((d + (5 - wday(d) + 7) % 7) * DAY + 17 * HR);
}
// 残り秒数の書き方。1時間未満は 分:秒、1日未満は 時:分:秒、それより長ければ 日と時間
function leftText(s) {
  const z = n => String(n).padStart(2, '0'), h = Math.floor(s / 3600), m = z(Math.floor(s / 60) % 60);
  return h >= 24 ? `${Math.floor(h / 24)}日${h % 24}時間` : h ? `${z(h)}:${m}:${z(s % 60)}` : `${m}:${z(s % 60)}`;
}
// 現在値の札のすぐ下に、足が確定するまでの残り時間を出す。
// 自前の札(primitive)は重なりを避けてくれないので、線の見えない系列の札として出す。
// 札の文字は価格軸の書式で決まるので、ローソク足の priceFormat が値 v のときだけ text を返す
class Count {
  constructor(cell) {
    this.cell = cell; this.text = '';
    this.s = cell.chart.addSeries(LC.LineSeries, { lineVisible: false, pointMarkersVisible: false, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, autoscaleInfoProvider: () => null });
  }
  // fresh: 足を読み直したとき。前の銘柄や時間足の時刻を残さない
  tick(fresh) {
    const { cfg: { symbol, tf }, bars } = this.cell, b = bars.at(-1), k = look();
    if (!b) return this.s.setData([]);
    const left = Math.ceil(closeAt(symbol, tf, b[0]) - Date.now() / 1000);
    // 確定した直後は、次の足が届くまで 00:00 のまま待つ。休場中と、価格が止まっているときは出さない
    const on = k.count !== false && !!watch[symbol]?.open && left >= -10 && left <= TFSEC[tf];
    // 札の幅を現在値とそろえる(数字と同じ幅の空白を足す)
    const txt = leftText(Math.max(0, left)), full = on && this.full(b[4]);
    this.text = txt.padEnd(fmt(symbol, b[4]).length, '\u2007');
    const color = k.price || (b[4] >= b[1] ? k.up : k.down);
    this.s.applyOptions({ lastValueVisible: on && !full, color });
    if (this.cell.face) this.cell.candle.applyOptions({ priceLineColor: color }); // 透明な足の色にならないように
    // ほんの少し安い値にすると、現在値の真下に並ぶ
    this.v = b[4] * (1 - 1e-9);
    const pt = { time: b[0] + JST, value: this.v };
    if (fresh) this.s.setData([pt]); else this.s.update(pt);
    const head = full ? `残り ${txt}　` : '';
    if (head !== this.head) { this.head = head; this.cell.drawLegend(); }
  }
  // 現在値より下の札が画面の下に入りきらないか。入りきらないまま足すと札全体が押し上げられ、現在値が隣の札に隠れる
  full(price) {
    const { candle, chart, inds, prices, bars } = this.cell, H = 17, y0 = candle.priceToCoordinate(price), ps = prices.map(p => p.options().price);
    if (y0 == null) return false;
    for (const x of inds) if (x.show && x.pane === 0 && x.f.lab) for (const { p, st, shift } of x.plots) if (st.on) ps.push(x.r?.[p.k]?.[bars.length - 1 - shift]);
    let y = y0 + H;
    for (const v of ps.filter(v => v != null).map(v => candle.priceToCoordinate(v)).filter(v => v > y0).sort((a, b) => a - b)) y = Math.max(v, y + H);
    return y + H / 2 > chart.panes()[0].getHeight();
  }
}

// トレンド線。両端は「何本目の足か」で持つので、まだ足のない未来側にも引ける
class Trend {
  constructor(cell, l) {
    this.cell = cell; this.l = l; this.i = cell.ends(l);
    this.view = { zOrder: () => 'normal', renderer: () => ({ draw: t => this.draw(t) }) };
  }
  attached({ requestUpdate }) { this.request = requestUpdate; }
  paneViews() { return [this.view]; }
  update() { this.i = this.cell.ends(this.l); this.request?.(); }
  // 画面上の両端の位置。右に伸ばす線は、終点の先の画面の端も返す
  points() {
    const ts = this.cell.chart.timeScale(), p = this.i.map((n, j) => [ts.logicalToCoordinate(n), this.cell.candle.priceToCoordinate(this.l.a[j * 2 + 1])]);
    if (this.i[0] < 0 || this.i[0] === this.i[1] || p.flat().some(v => v == null)) return null;
    const [[ax, ay], [bx, by]] = p, w = ts.width();
    return { p, to: this.l.x && bx < w ? [w, by + (by - ay) / (bx - ax) * (w - bx)] : p[1] };
  }
  draw(target) {
    const q = this.points();
    if (!q) return;
    target.useBitmapCoordinateSpace(({ context: g, horizontalPixelRatio: hr, verticalPixelRatio: vr }) => {
      const w = this.l.w * vr, d = [0, 1, 2, 6][this.l.s] * w;
      g.save(); g.lineWidth = w; g.strokeStyle = this.l.c; g.setLineDash(d ? [d, d] : []);
      g.beginPath(); g.moveTo(q.p[0][0] * hr, q.p[0][1] * vr); g.lineTo(q.to[0] * hr, q.to[1] * vr); g.stroke();
      if (this.cell.lit(this.l)) for (const [x, y] of q.p) knob(g, x * hr, y * vr, vr);
      g.restore();
    });
  }
}

// 選んでいるときに出す丸いつまみ
function knob(g, x, y, r) { g.setLineDash([]); g.beginPath(); g.arc(x, y, 4.5 * r, 0, 7); g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 1.5 * r; g.strokeStyle = '#2962ff'; g.stroke(); }
const FONT = '"Segoe UI","Yu Gothic UI",sans-serif';
// 点から線分までの距離
function toSeg(x, y, [ax, ay], [bx, by]) { const dx = bx - ax, dy = by - ay, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(ax + u * dx - x, ay + u * dy - y); }
// 四角・フィボナッチ・縦線・文字・平行線・矢印。i は各点が何本目の足か(読み込んだ範囲より前は負の数)
class Shape {
  constructor(cell, l) {
    this.cell = cell; this.l = l; this.update();
    this.view = { zOrder: () => 'normal', renderer: () => ({ draw: t => this.draw(t) }) };
    this.time = { coordinate: () => this.x(0) ?? -999, text: () => clock(l.a[0] + JST, cell.cfg.tf), textColor: () => '#ffffff', backColor: () => l.c, visible: () => { const x = this.x(0); return l.t === 'v' && l.lb !== false && x != null && x >= 0 && x <= cell.chart.timeScale().width(); } };
  }
  attached({ requestUpdate }) { this.request = requestUpdate; }
  paneViews() { return [this.view]; }
  timeAxisViews() { return this.l.t === 'v' ? [this.time] : []; }
  update() { this.i = this.l.a.filter((_, j) => j % 2 === 0).map(t => this.cell.pos(t)); this.request?.(); }
  x(j) { return this.cell.chart.timeScale().logicalToCoordinate(this.i[j]); }
  y(j) { return this.cell.candle.priceToCoordinate(this.l.a[j * 2 + 1]); }
  // フィボナッチの各水準 [{v 水準, c 色, p 価格, y 画面の高さ}]
  levels() {
    const { a, lv, rv } = this.l, [p0, p1] = rv ? [a[3], a[1]] : [a[1], a[3]];
    return lv.filter(q => q[2]).map(([v, c]) => { const p = p1 + (p0 - p1) * v; return { v, c, p, y: this.cell.candle.priceToCoordinate(p) }; }).filter(q => q.y != null).sort((m, n) => m.v - n.v);
  }
  // 平行線の [1本目, 2本目, 真ん中]。それぞれ [左の点, 右の点]。幅がまだないときは1本目だけ
  rails() {
    const { l } = this, W = this.cell.chart.timeScale().width(), Y = v => this.cell.candle.priceToCoordinate(v), order = this.x(0) <= this.x(1) ? [0, 1] : [1, 0];
    const out = (l.d ? [0, l.d, l.d / 2] : [0]).map(d => {
      const [a, b] = order.map(j => [this.x(j), Y(l.a[j * 2 + 1] + d)]);
      return [a, l.x && b[0] < W && b[0] > a[0] ? [W, b[1] + (b[1] - a[1]) / (b[0] - a[0]) * (W - b[0])] : b];
    });
    return out.flat(2).some(v => v == null || !Number.isFinite(v)) ? [] : out;
  }
  // つまみの位置 [{x, y, X 動かす時刻の番号, Y 動かす価格の番号, D 幅を変える側(0=1本目 1=2本目)}]
  knobs() {
    const { t } = this.l;
    if (t === 'v' || t === 'x') return [];
    const xs = [this.x(0), this.x(1)], ys = [this.y(0), this.y(1)];
    if ([...xs, ...ys].some(v => v == null)) return [];
    if (t === 'f' || t === 'w') return [0, 1].map(j => ({ x: xs[j], y: ys[j], X: j, Y: j }));
    if (t === 'p') {
      const zs = this.l.d ? [1, 3].map(j => this.cell.candle.priceToCoordinate(this.l.a[j] + this.l.d)) : [];
      return [ys, ...(zs.length && !zs.includes(null) ? [zs] : [])].flatMap((q, D, all) => [...[0, 1].map(j => ({ x: xs[j], y: q[j], X: j, Y: j })), ...(all.length > 1 ? [{ x: (xs[0] + xs[1]) / 2, y: (q[0] + q[1]) / 2, D }] : [])]);
    }
    const mx = (xs[0] + xs[1]) / 2, my = (ys[0] + ys[1]) / 2;
    return [...[0, 1].flatMap(X => [0, 1].map(Y => ({ x: xs[X], y: ys[Y], X, Y }))), ...[0, 1].map(X => ({ x: xs[X], y: my, X })), ...[0, 1].map(Y => ({ x: mx, y: ys[Y], Y }))];
  }
  // マウスが当たっているか。{X, Y} はつまみ、{} は全体、inside なら塗りの中も含める
  near(x, y, inside) {
    const { l } = this, x0 = this.x(0);
    if (x0 == null) return null;
    if (l.t === 'v') return Math.abs(x0 - x) <= 5 * NEAR ? {} : null;
    if (l.t === 'x') { const b = this.box; return b && x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3] ? {} : null; }
    const k = this.knobs().filter(q => Math.hypot(q.x - x, q.y - y) <= 8 * NEAR)[0];
    if (k) return { X: k.X, Y: k.Y, D: k.D };
    const x1 = this.x(1), y0 = this.y(0), y1 = this.y(1), W = this.cell.chart.timeScale().width();
    if (x1 == null || y0 == null || y1 == null) return null;
    if (l.t === 'w') return toSeg(x, y, [x0, y0], [x1, y1]) <= 5 * NEAR ? {} : null;
    if (l.t === 'p') {
      const q = this.rails();
      if (q.some(([a, b], j) => (j < 2 || l.md) && toSeg(x, y, a, b) <= 5 * NEAR)) return {};
      if (!inside || !l.bg || q.length < 2 || x < q[0][0][0] || x > q[0][1][0]) return null;
      const at = ([a, b]) => a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0] || 1);
      return (y - at(q[0])) * (y - at(q[1])) <= 0 ? {} : null;
    }
    const L = Math.min(x0, x1), R = l.x ? W : Math.max(x0, x1), inX = x >= L - 5 * NEAR && x <= R + 5 * NEAR;
    if (l.t === 'f') {
      if (inX && this.levels().some(q => Math.abs(q.y - y) <= 4 * NEAR)) return {};
      return l.ln && toSeg(x, y, [x0, y0], [x1, y1]) <= 4 * NEAR ? {} : null;
    }
    const T = Math.min(y0, y1), B = Math.max(y0, y1), inY = y >= T - 5 * NEAR && y <= B + 5 * NEAR;
    if (!inX || !inY) return null;
    if (Math.min(Math.abs(y - T), Math.abs(y - B), Math.abs(x - L), l.x ? 99 : Math.abs(x - R)) <= 5 * NEAR) return {};
    return inside && l.bg ? {} : null;
  }
  draw(target) {
    const { l } = this, x0 = this.x(0), on = this.cell.lit(l), W = this.cell.chart.timeScale().width();
    if (x0 == null) return;
    target.useBitmapCoordinateSpace(({ context: g, horizontalPixelRatio: hr, verticalPixelRatio: vr, bitmapSize: { height: H } }) => {
      const w = Math.max(1, Math.round((l.w || 1) * vr)), off = w % 2 / 2, d = [0, 1, 2, 6][l.s || 0] * w, X = v => Math.round(v * hr) + off, Y = v => Math.round(v * vr) + off;
      const seg = (a, b, c, e) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, e); g.stroke(); };
      g.save(); g.lineWidth = w; g.strokeStyle = l.c; g.setLineDash(d ? [d, d] : []);
      if (l.t === 'v') { seg(X(x0), 0, X(x0), H); if (on) knob(g, X(x0), H / 2, vr); }
      else if (l.t === 'x') this.drawText(g, x0, hr, vr, on);
      else {
        const x1 = this.x(1), y0 = this.y(0), y1 = this.y(1);
        if (x1 != null && y0 != null && y1 != null) {
          const L = X(Math.min(x0, x1)), R = l.x ? X(W + 9) : X(Math.max(x0, x1));
          if (l.t === 'r') {
            const T = Y(Math.min(y0, y1)), B = Y(Math.max(y0, y1));
            if (l.bg) { g.fillStyle = alpha(l.bc, l.bo); g.fillRect(L, T, R - L, B - T); }
            g.strokeRect(L, T, R - L, B - T);
          } else if (l.t === 'w') {
            // 先の三角の付け根で線を止める。短い矢印は三角も小さくする
            const ax = x0 * hr, ay = y0 * vr, bx = x1 * hr, by = y1 * vr, len = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / len, uy = (by - ay) / len, h = Math.min((7 + l.w * 3) * vr, len), cx = bx - ux * h, cy = by - uy * h, v = h * 0.5;
            if (len > h) seg(ax, ay, cx, cy);
            g.fillStyle = l.c; g.beginPath(); g.moveTo(bx, by); g.lineTo(cx - uy * v, cy + ux * v); g.lineTo(cx + uy * v, cy - ux * v); g.closePath(); g.fill();
          } else if (l.t === 'p') {
            const q = this.rails().map(r => r.map(([x, y]) => [x * hr, y * vr]));
            if (l.bg && q.length > 1) { g.fillStyle = alpha(l.bc, l.bo); g.beginPath(); [q[0][0], q[0][1], q[1][1], q[1][0]].forEach(c => g.lineTo(...c)); g.closePath(); g.fill(); }
            for (const r of q.slice(0, 2)) seg(...r[0], ...r[1]);
            if (l.md && q[2]) { g.lineWidth = Math.max(1, Math.round(vr)); g.setLineDash([4 * hr, 4 * hr]); seg(...q[2][0], ...q[2][1]); }
          } else {
            const q = this.levels(), size = 11 * vr;
            if (l.bg) q.forEach((m, j) => { if (j) { g.fillStyle = alpha(m.c, l.bo); g.fillRect(L, Y(q[j - 1].y), R - L, Y(m.y) - Y(q[j - 1].y)); } });
            g.font = `${size}px ${FONT}`; g.textBaseline = 'middle';
            for (const m of q) {
              g.strokeStyle = m.c; seg(L, Y(m.y), R, Y(m.y));
              const text = `${m.v}${l.pr ? ` (${fmt(this.cell.cfg.symbol, m.p)})` : ''}`, tw = g.measureText(text).width, fit = L - tw - 6 * hr >= 0;
              g.fillStyle = m.c; g.fillText(text, fit ? L - tw - 5 * hr : Math.max(L, 0) + 5 * hr, fit ? Y(m.y) : Y(m.y) - size * 0.7);
            }
            if (l.ln) { g.strokeStyle = l.c; g.setLineDash([4 * hr, 4 * hr]); g.lineWidth = Math.max(1, Math.round(vr)); seg(X(x0), Y(y0), X(x1), Y(y1)); }
          }
          if (on) for (const k of this.knobs()) knob(g, X(k.x), Y(k.y), vr);
        }
      }
      g.restore();
    });
  }
  // 文字。クリックした点が左上になる
  drawText(g, x0, hr, vr, on) {
    const { l } = this, y0 = this.y(0);
    this.box = null;
    if (y0 == null) return;
    g.font = `${l.b ? 'bold ' : ''}${l.z * vr}px ${FONT}`; g.textBaseline = 'middle';
    const rows = l.txt.split('\n'), lh = l.z * 1.35, pad = 4, tw = Math.max(...rows.map(r => g.measureText(r).width)) / hr, b = this.box = [x0, y0, tw + pad * 2, lh * rows.length + pad];
    if (l.bg) { g.fillStyle = l.bc; g.beginPath(); g.roundRect(b[0] * hr, b[1] * vr, b[2] * hr, b[3] * vr, 3 * vr); g.fill(); }
    g.fillStyle = l.c; rows.forEach((r, j) => g.fillText(r, (x0 + pad) * hr, (y0 + pad / 2 + lh * (j + 0.5)) * vr));
    if (on) { g.lineWidth = Math.max(1, Math.round(vr)); g.strokeStyle = '#2962ff'; g.setLineDash([3 * vr, 3 * vr]); g.strokeRect(b[0] * hr, b[1] * vr, b[2] * hr, b[3] * vr); }
  }
}
// 縦線を、下の欄(MACDなど)にも通す
class Through {
  constructor(shape) { this.view = { zOrder: () => 'normal', renderer: () => ({ draw: t => this.draw(t, shape) }) }; }
  paneViews() { return [this.view]; }
  draw(target, shape) {
    const { l } = shape, v = shape.x(0);
    if (v == null) return;
    target.useBitmapCoordinateSpace(({ context: g, horizontalPixelRatio: hr, verticalPixelRatio: vr, bitmapSize: { height: H } }) => {
      const w = Math.max(1, Math.round(l.w * vr)), d = [0, 1, 2, 6][l.s] * w, X = Math.round(v * hr) + w % 2 / 2;
      g.save(); g.lineWidth = w; g.strokeStyle = l.c; g.setLineDash(d ? [d, d] : []); g.beginPath(); g.moveTo(X, 0); g.lineTo(X, H); g.stroke(); g.restore();
    });
  }
}

// 銘柄ごとの取引のある時間帯(週168時間のうちどれか)。未来の足を数えるとき、土日などの閉まっている時間を飛ばすのに使う
const HOURS = {}, AHEAD = 500;

// ---- 市場の休み。時刻はすべてアメリカ東部時間(夏時間あり)で決まっている ----
const HR = 3600, dayNo = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5, wday = n => (n + 4) % 7; // 0=日曜
// その月の k 番目の曜日 w。k=-1 は最後
const nth = (y, m, w, k) => { if (k < 0) { const e = dayNo(y, m + 1, 0); return e - (wday(e) - w + 7) % 7; } const a = dayNo(y, m, 1); return a + (w - wday(a) + 7) % 7 + (k - 1) * 7; };
const DST = {};
const summer = t => { const y = new Date(t * 1000).getUTCFullYear(), [a, b] = DST[y] ??= [nth(y, 3, 0, 2) * DAY + 7 * HR, nth(y, 11, 0, 1) * DAY + 6 * HR]; return t >= a && t < b; };
const toNY = t => t - (summer(t) ? 4 : 5) * HR, fromNY = n => (summer(n + 4 * HR) ? n + 4 * HR : n + 5 * HR);
const easter = y => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), q = h + l - 7 * m + 114; return dayNo(y, Math.floor(q / 31), q % 31 + 1); };
// 休みの一覧 {日: [何秒から, 何秒まで]}。2024〜2026年のMT5とGMOコインの実際の足で確かめた時刻
const REST = {};
// どの休みの表を使うか。空は休みなしとして扱う
const FXS = ['USDJPY', 'EURUSD', 'GBPJPY', 'EURJPY', 'AUDJPY', 'GBPUSD', 'AUDUSD'];
const calOf = (sym, mt5) => (FXS.includes(sym) ? (mt5 ? 'fx' : 'gmo') : mt5 && sym === 'XAUUSD' ? 'gold' : mt5 && ['XAGUSD', 'USOIL'].includes(sym) ? 'oil' : mt5 && ['JP225', 'US30', 'NAS100', 'US500'].includes(sym) ? 'index' : '');
function rest(kind, y) {
  if (REST[kind + y]) return REST[kind + y];
  const fx = ['fx', 'gmo'].includes(kind), ix = kind === 'index', m = {}, put = (d, a, b) => { m[d] = m[d] ? [Math.min(m[d][0], a), Math.max(m[d][1], b)] : [a, b]; };
  // 1日休み: 前の日の夕方から、その日の夕方まで
  const off = d => { put(d - 1, (kind === 'gmo' ? 16 : 17) * HR, DAY); put(d, 0, (fx ? 17 : 18) * HR); };
  const xmas = dayNo(y, 12, 25), ny = [dayNo(y, 1, 1), dayNo(y + 1, 1, 1)];
  if (fx) { [xmas, ...ny].forEach(off); return (REST[kind + y] = m); }
  const early = (d, h, mi) => put(d, h * HR + mi * 60, 18 * HR);
  // 土日に重なった祝日は、土曜なら金曜、日曜なら月曜に移る
  const near = d => d + (wday(d) === 6 ? -1 : wday(d) === 0 ? 1 : 0);
  // 株価指数は、聖金曜日が月の最初の金曜(雇用統計の日)と重なる年だけ朝まで動く
  const gf = easter(y) - 2; ix && new Date(gf * 864e5).getUTCDate() <= 7 ? early(gf, 9, 15) : off(gf);
  off(near(xmas));
  for (const d of ny) if (wday(d) !== 6) off(near(d)); // 元日が土曜の年は、大みそかの金曜は休まない
  if (![0, 1, 6].includes(wday(xmas))) early(xmas - 1, 13, ix ? 15 : 45);
  const day = d => (ix ? early(d, 13, 0) : early(d, 14, 30)), noon = d => early(d, 13, kind === 'gold' ? 5 : 0), th = nth(y, 11, 4, 4);
  [nth(y, 1, 1, 3), nth(y, 2, 1, 3), nth(y, 5, 1, -1), nth(y, 9, 1, 1), th].forEach(day);
  noon(near(dayNo(y, 6, 19))); noon(near(dayNo(y, 7, 4)));
  ix ? early(th + 1, 13, 15) : early(th + 1, 14, 45);
  return (REST[kind + y] = m);
}
const resting = (kind, n) => { const d = Math.floor(n / DAY), x = kind && rest(kind, new Date(n * 1000).getUTCFullYear())[d], s = n - d * DAY; return !!x && s >= x[0] && s < x[1]; };

// マウスの位置の日時。チャートの時刻は日本時間にずらしてあるので、そのまま読む
const clock = (t, tf) => {
  const d = new Date(t * 1000), z = n => String(n).padStart(2, '0'), day = `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${'日月火水木金土'[d.getUTCDay()]})`;
  return ['1d', '1w'].includes(tf) ? `${d.getUTCFullYear()}/${day}` : `${day} ${z(d.getUTCHours())}:${z(d.getUTCMinutes())}`;
};

class Cell {
  constructor(cfg, idx) {
    this.cfg = cfg; this.idx = idx; this.bars = []; this.inds = []; this.prices = []; this.trends = []; this.shapes = []; this.hlines = []; this.tool = null; this.token = 0;
    this.root = el('section', null, { className: 'cell' });
    this.bar = el('div', null, { className: 'bar' });
    this.plot = el('div', null, { className: 'plot' });
    this.legend = el('div', null, { className: 'legend' }); this.head = el('div'); this.rows = el('div'); this.legend.append(this.head, this.rows); this.subs = [];
    this.plot.append(this.legend); this.root.append(this.bar, this.plot); $('grid').append(this.root);
    this.root.addEventListener('pointerdown', () => setActive(this.idx));
    this.chart = LC.createChart(this.plot, { autoSize: true, crosshair: { mode: LC.CrosshairMode.Normal }, timeScale: { timeVisible: true, rightOffset: 6, allowShiftVisibleRangeOnWhitespaceReplacement: true }, localization: { locale: 'ja-JP', timeFormatter: t => clock(t, this.cfg.tf) } });
    this.candle = this.chart.addSeries(LC.CandlestickSeries, {});
    this.left = new Count(this);
    // 値のない線。これから足ができる時刻だけを入れて、未来側にも日付と時刻を出す
    this.future = this.chart.addSeries(LC.LineSeries, { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    this.applyLook();
    // 線をダブルクリックすると、その指標の設定を開く
    this.chart.subscribeDblClick(p => {
      if (this.tool || !p.point) return;
      const u = this.under(p.point.x, p.point.y, p.paneIndex ?? 0, p.hoveredSeries);
      if (u?.l) openLine(this.cfg.symbol, u.k, u.l); else if (u) openSet(this, u.c);
    });
    this.plot.addEventListener('contextmenu', e => (PHONE ? e.preventDefault() : this.menu(e))); // スマホの長押しは、値を読む十字線に使う
    this.plot.addEventListener('pointerdown', e => this.grab(e), true);
    this.plot.addEventListener('pointermove', e => { if (!this.drag) { const h = this.hit(e); this.plot.style.cursor = !h ? '' : h.cur || (h.k === 'h' ? 'ns-resize' : h.end == null ? 'move' : 'grab'); this.heat(h?.l); } });
    this.plot.addEventListener('pointerleave', () => { if (!this.drag) this.heat(null); });
    // 欄の境目を動かしたら高さを覚える
    this.plot.addEventListener('pointerup', () => setTimeout(() => this.keepHeights(), 50));
    this.size = new ResizeObserver(() => this.placeSubs()); this.size.observe(this.plot);
    // 部品のクリックの合図は、すばやく2か所を押すと2回目が届かないので、自分で受け取る
    this.plot.addEventListener('pointerup', e => {
      const d = this.down; this.down = null;
      if (!this.tool || !d || e.button !== 0 || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > (PHONE ? 12 : 5)) return;
      const r = this.plot.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, ts = this.chart.timeScale();
      if (x > ts.width() || y > this.chart.panes()[0].getHeight()) return;
      this.click({ point: { x, y }, logical: ts.coordinateToLogical(x) });
    }, true);
    this.chart.subscribeCrosshairMove(p => { this.hover = p.time; this.over = p.hoveredSeries; this.drawLegend(); this.sketch(p); });
    this.chart.timeScale().subscribeVisibleLogicalRangeChange(r => { if (r && r.from < 30) this.older(); });
    this.load();
  }
  applyLook() {
    const k = look(), edge = k.gridOn ? k.grid : 'transparent', axis = k.edge === false ? 'transparent' : alpha(k.text, 25);
    this.chart.applyOptions({ layout: { background: { color: k.bg }, textColor: k.text, panes: { separatorColor: k.sep || alpha(k.text, 35), separatorHoverColor: alpha(k.text, 25) } }, grid: { vertLines: { color: edge }, horzLines: { color: edge } },
      rightPriceScale: { borderColor: axis, mode: k.log ? LC.PriceScaleMode.Logarithmic : LC.PriceScaleMode.Normal }, timeScale: { borderColor: axis } });
    // 価格の計算・線・印はいつもローソク足が受け持つ。ほかの種類では透明にして、上に face を描く
    const kind = KINDS[this.cfg.kind] ? this.cfg.kind : 'candle', none = 'rgba(0,0,0,0)';
    const body = { upColor: k.hollow ? 'transparent' : k.up, downColor: k.down, wickUpColor: k.wup, wickDownColor: k.wdown, borderVisible: k.hollow, borderUpColor: k.up, borderDownColor: k.down };
    if (kind !== (this.kind || 'candle')) {
      if (this.face) this.chart.removeSeries(this.face);
      this.face = kind === 'candle' ? null : this.chart.addSeries(LC[KINDS[kind].s], { priceLineVisible: false, lastValueVisible: false });
      this.face?.setSeriesOrder(1); // 指標の線より後ろ
      this.kind = kind;
    }
    this.candle.applyOptions({ ...(this.face ? { upColor: none, downColor: none, wickUpColor: none, wickDownColor: none, borderVisible: false } : body), priceLineColor: k.price || '', priceLineStyle: 1 });
    this.face?.applyOptions({ ha: body, bar: { upColor: k.up, downColor: k.down }, line: { color: k.line, lineWidth: 2 }, area: { lineColor: k.line, lineWidth: 2, topColor: alpha(k.line, 30), bottomColor: alpha(k.line, 0) } }[kind]);
    document.documentElement.dataset.ui = k.ui || '';
    this.plot.style.setProperty('--ltext', k.text); this.plot.style.setProperty('--lbg', k.bg);
  }
  setKind(kind) { if (kind === 'candle') delete this.cfg.kind; else this.cfg.kind = kind; this.applyLook(); this.drawFace(); this.left.tick(); this.toolbar(); save(); }
  kindMenu(x, y) { popMenu(x, y, [{ head: 'チャートの種類' }, ...Object.entries(KINDS).map(([k, { name }]) => [name, () => this.setKind(k), k === (this.kind || 'candle') ? '✓' : ''])]); }
  // 平均足。始値は1本前の平均足の実体の真ん中、終値は4つの値の平均
  haBar(b, p) { const c = (b[1] + b[2] + b[3] + b[4]) / 4, o = p ? (p[1] + p[4]) / 2 : (b[1] + b[4]) / 2; return [b[0], o, Math.max(b[2], o, c), Math.min(b[3], o, c), c]; }
  drawFace(lastOnly) {
    if (!this.face) return;
    const b = this.bars, n = b.length - 1, pt = x => (['line', 'area'].includes(this.kind) ? { time: x[0] + JST, value: x[4] } : this.toBar(x));
    if (this.kind !== 'ha') return lastOnly ? this.face.update(pt(b[n])) : this.face.setData(b.map(pt));
    if (lastOnly) { this.ha[n] = this.haBar(b[n], this.ha[n - 1]); return this.face.update(pt(this.ha[n])); }
    this.ha = []; for (const x of b) this.ha.push(this.haBar(x, this.ha.at(-1)));
    this.face.setData(this.ha.map(pt));
  }
  destroy() { this.size.disconnect(); this.token++; this.chart.remove(); this.root.remove(); }
  toolbar() {
    const b = this.bar; b.replaceChildren();
    const sel = el('select', null, { ariaLabel: '銘柄' });
    for (const [k, s] of Object.entries(S.symbols)) if (k === this.cfg.symbol || mySyms().includes(k)) sel.append(el('option', s.name, { value: k }));
    if (moreSyms()) sel.append(el('option', '銘柄を追加…', { value: '' }));
    sel.value = this.cfg.symbol; sel.onchange = () => { if (sel.value) return this.set({ symbol: sel.value }); sel.value = this.cfg.symbol; openSyms(); }; b.append(sel);
    if (PHONE) return this.phoneBar(b);
    for (const [k, n] of Object.entries(TFS)) b.append(el('button', n, { className: k === this.cfg.tf ? 'on' : '', onclick: () => this.set({ tf: k }) }));
    const kind = KINDS[this.cfg.kind] ? this.cfg.kind : 'candle', kb = icon(kind, `チャートの種類（今は${KINDS[kind].name}）`, () => { const r = kb.getBoundingClientRect(); this.kindMenu(r.left, r.bottom + 2); });
    b.append(kb, el('button', '指標', { onclick: () => openDialog(this) }));
    for (const [k, n] of [...['h', 't', 'p', 'v', 'w', 'r', 'f', 'x'].map(k => [k, NAME[k]]), ['a', 'アラート']])
      b.append(el('button', n, { className: this.tool === k ? 'on' : '', onclick: () => this.pickTool(this.tool === k ? null : k) }));
    this.ask(b);
  }
  // スマホは1行に収まるよう、時間足と描く道具を押して選ぶ形にする
  phoneBar(b) {
    const drop = (e, items) => { e.onclick = () => { const r = e.getBoundingClientRect(); popMenu(r.left, r.bottom + 2, items()); }; b.append(e); };
    const kind = KINDS[this.cfg.kind] ? this.cfg.kind : 'candle', on = k => (k ? '✓' : '');
    drop(el('button', `${TFS[this.cfg.tf] || this.cfg.tf} ▾`, { ariaLabel: '時間足を選ぶ' }), () => [{ head: '時間足' }, ...Object.entries(TFS).map(([k, n]) => [k === '1d' ? '日足' : k === '1w' ? '週足' : n, () => this.set({ tf: k }), on(k === this.cfg.tf)])]);
    const kb = icon(kind, `チャートの種類（今は${KINDS[kind].name}）`, () => { const r = kb.getBoundingClientRect(); this.kindMenu(r.left, r.bottom + 2); });
    b.append(kb, el('button', '指標', { onclick: () => openDialog(this) }));
    const sel = !this.tool && Cell.sel?.sym === this.cfg.symbol && Cell.sel;
    if (this.tool) b.append(el('button', 'やめる', { className: 'on', onclick: () => this.pickTool(null) }));
    else if (sel) b.append(icon('gear', '選んだ線の設定', () => openLine(sel.sym, sel.k, sel.l)), icon('del', '選んだ線を削除', () => { dropLine(sel.sym, sel.k, sel.l); this.toolbar(); }));
    else drop(el('button', '描く ▾'), () => [{ head: '描く' }, ...['h', 't', 'p', 'v', 'w', 'r', 'f', 'x'].map(k => [NAME[k], () => this.pickTool(k)]), null, ...(window.SOLO ? [['注文の計算', () => { setActive(this.idx); showSide(true); $('plan').scrollIntoView(); }]] : []), ['アラート', () => this.pickTool('a')], ['表示を元に戻す', () => this.home()]]);
    this.ask(b);
  }
  // 描いている間の案内
  ask(b) {
    const ask = { t: ['始点をクリック', '終点をクリック'], w: ['根元をクリック', '指す場所をクリック'], p: ['始点をクリック', '終点をクリック', '幅を決めてクリック'], f: ['始点をクリック', '終点をクリック'], r: ['角をクリック', '反対の角をクリック'], v: ['場所をクリック'], x: ['文字を置く場所をクリック'] }[this.tool] || ['価格をクリック'];
    if (this.tool) b.append(el('span', ask[(this.first?.length || 0) / 2].replace('クリック', PHONE ? 'タップ' : 'クリック'), { className: 'hint' }));
    this.plot.classList.toggle('draw', !!this.tool);
  }
  pickTool(k) { this.tool = k; this.first = null; this.unsketch(); this.toolbar(); }
  // 1つ目の点を打ったあと、マウスに付いてくる下書き
  sketch(p) {
    if (!this.first || !p.point || p.logical == null || (p.paneIndex ?? 0) !== 0) return;
    const v = this.candle.coordinateToPrice(p.point.y), i = Math.max(0, Math.round(p.logical));
    if (v == null || i > this.bars.length - 1 + AHEAD) return;
    if (!this.ghost) { const a = [...this.first, ...this.first]; this.ghost = this.tool === 't' ? new Trend(this, newLine('t', { a })) : new Shape(this, newLine(this.tool, { t: this.tool, a })); this.candle.attachPrimitive(this.ghost); }
    if (this.first.length > 2) this.ghost.l.d = this.gap(this.first, i, v);
    else this.ghost.l.a = [...this.first, this.timeAt(i), +fmt(this.cfg.symbol, v)];
    this.ghost.update();
  }
  // 平行線の幅。i 本目の足のところで、1本目の線から価格 v までの差
  gap(a, i, v) { const [m, n] = this.ends({ a }); return +fmt(this.cfg.symbol, v - (a[1] + (a[3] - a[1]) * (i - m) / (n - m || 1))); }
  unsketch() { if (this.ghost) this.candle.detachPrimitive(this.ghost); this.ghost = null; }
  // つまみを出すか(マウスが乗っているか、選んでいるとき)
  lit(l) { return this.hot === l || Cell.sel?.l === l; }
  heat(l) { l ||= null; if (this.hot === l) return; this.hot = l; [...this.trends, ...this.shapes].forEach(q => q.s.request?.()); }
  set(c) { if (c.symbol) this.src = undefined; Object.assign(this.cfg, c); save(); this.load(); renderSide(); }
  async load() {
    const t = ++this.token; this.bars = []; this.done = false; this.busy = true; this.first = null; this.unsketch(); this.toolbar(); this.render();
    this.head.textContent = '読み込み中';
    try {
      const n = ['1m', '3m', '5m', '15m'].includes(this.cfg.tf) ? 1000 : 400;
      const bars = await api(`candles?symbol=${this.cfg.symbol}&tf=${this.cfg.tf}&n=${n}`);
      if (t !== this.token) return;
      this.bars = bars;
      const d = S.symbols[this.cfg.symbol].digits;
      this.candle.applyOptions({ priceFormat: { type: 'custom', minMove: 10 ** -d, formatter: p => (p === this.left.v ? this.left.text : p.toFixed(d)) } });
      this.render();
      this.home();
    } catch (e) { if (t === this.token) { this.head.textContent = e.message; fail(e); } }
    if (t === this.token) this.busy = false;
  }
  // 開いたときの見え方(最新の140本くらい、価格の目盛りは自動)
  home() {
    const n = this.bars.length;
    this.chart.priceScale('right').applyOptions({ autoScale: true });
    this.chart.timeScale().setVisibleLogicalRange({ from: n - 140, to: n + Math.max(6, ...this.inds.flatMap(x => (x.show ? x.plots.map(y => (y.shift || 0) + 2) : []))) });
  }
  async older() {
    if (this.busy || this.done || !this.bars.length) return;
    this.busy = true; const t = this.token;
    try {
      const o = await api(`candles?symbol=${this.cfg.symbol}&tf=${this.cfg.tf}&n=500&before=${this.bars[0][0]}`);
      if (t !== this.token) return;
      if (o.length) { this.bars = o.concat(this.bars); this.render(); } else this.done = true;
    } catch (e) { fail(e); }
    if (t === this.token) this.busy = false;
  }
  live(tail, src) {
    if (this.busy) return;
    if (this.src === undefined && this.bars.length) { this.src = src; if (HOURS[this.dayKey()]) this.retime(); }
    // 価格元が変わったら混ぜずに全部読み直す。取得に失敗していた場合もつながり次第読み直す
    if (src !== this.src || (!this.bars.length && tail?.length)) { this.src = src; return this.load(); }
    if (!this.bars.length || !tail?.length) return;
    const last = this.bars.at(-1)[0];
    // スリープ復帰などで間が空いたら読み直す
    if (tail[0][0] > last) return this.load();
    this.loadHours();
    let added = false;
    for (const b of tail) {
      const i = this.bars.findLastIndex(x => x[0] === b[0]);
      if (i >= 0) this.bars[i] = b; else if (b[0] > last) { this.bars.push(b); added = true; }
    }
    if (added) this.render(); else { this.candle.update(this.toBar(this.bars.at(-1))); this.drawFace(true); this.left.tick(); this.calc(true); this.drawLegend(); }
  }
  toBar(b) { return { time: b[0] + JST, open: b[1], high: b[2], low: b[3], close: b[4] }; }
  render() {
    const ts = this.chart.timeScale(), was = ts.getVisibleLogicalRange(), same = this.count === this.bars.length, key = this.indKey;
    this.count = this.bars.length;
    this.candle.setData(this.bars.map(b => this.toBar(b))); this.drawFace(); this.left.tick(true); this.drawFuture();
    this.buildInds(); this.calc(false); this.drawObjects(); this.drawLegend();
    // 指標を変えただけなら、見ている位置を動かさない(先の時間まで描く指標で横にずれるため)
    if (same && was && this.count && key !== this.indKey) ts.setVisibleLogicalRange(was);
  }
  drawFuture() { this.future.setData(this.bars.length ? this.slots(AHEAD).slice(1, AHEAD + 1).map(t => ({ time: t + JST })) : []); }
  buildInds() {
    const key = JSON.stringify([this.cfg.inds, this.cfg.tf, this.cfg.fold, this.cfg.symbol]);
    if (key === this.indKey) return;
    this.indKey = key;
    const digits = S.symbols[this.cfg.symbol].digits;
    this.inds.flatMap(i => i.all).forEach(s => this.chart.removeSeries(s));
    let panes = 1;
    this.inds = this.cfg.inds.map((c, n) => {
      const def = DEFS[c.t], f = Ind.full(c), show = !c.off && (!c.tfs || c.tfs.includes(this.cfg.tf));
      const x = { c, def, f, show, plots: [], all: [], bands: [], pane: 0 };
      if (f.at === 'mark') { x.plots = def.plots.map(p => ({ p, st: f.pl[p.k] })); return x; }
      const newPane = f.at === 'new' || (f.at === 'prev' && panes === 1);
      x.pane = newPane ? panes++ : f.at === 'prev' ? panes - 1 : 0;
      // 単位の違うものを重ねるときは、目盛りを分ける
      const own = !newPane && (def.own || f.at === 'prev' || def.at === 'new'), prec = def.prec ?? digits;
      const base = { priceLineVisible: false, lastValueVisible: f.lab, visible: show, priceFormat: { type: 'price', precision: prec, minMove: 10 ** -prec }, ...(own && { priceScaleId: 'own' + n }) };
      for (const p of def.plots) {
        const st = f.pl[p.k], extra = p.flat ? { autoscaleInfoProvider: () => null } : {};
        let s;
        if (p.t === 'hist') s = this.chart.addSeries(LC.HistogramSeries, { ...base, visible: show && st.on, lastValueVisible: false }, x.pane);
        else s = this.chart.addSeries(LC.LineSeries, { ...base, ...extra, color: alpha(st.c || st.cs?.[0] || '#888888', st.o), lineWidth: +st.w, crosshairMarkerVisible: false, lastValueVisible: f.lab && st.on, title: p.title && st.on && f.lab ? p.title : '',
          lineStyle: +st.s || 0, lineType: st.s === 'step' ? LC.LineType.WithSteps : LC.LineType.Simple, lineVisible: st.on && st.s !== 'dot', pointMarkersVisible: st.on && st.s === 'dot', pointMarkersRadius: +st.w + 0.5 }, x.pane);
        x.plots.push({ p, st, s, shift: p.shift ? p.shift(f.in) : 0 }); x.all.push(s);
      }
      if (own) x.all[0].priceScale().applyOptions({ scaleMargins: def.own && x.pane === 0 ? { top: 0.8, bottom: 0 } : { top: 0.1, bottom: 0.1 } });
      for (const l of def.levels || []) if (f.lv[l.k].on) x.all[0].createPriceLine({ price: f.lv[l.k].v, color: f.lv[l.k].c, lineStyle: 2, lineWidth: 1, axisLabelVisible: false });
      for (const q of def.fills || []) {
        const st = f.fl[q.k];
        if (!show || !st.on) continue;
        const a = x.plots.find(y => y.p.k === q.a), band = new Band(this.chart, a.s, alpha(st.c, st.o), alpha(q.two ? st.c2 : st.c, st.o));
        a.s.attachPrimitive(band); x.bands.push({ q, band, shift: a.shift });
      }
      return x;
    });
    const ps = this.chart.panes(), hs = this.cfg.hs?.length === ps.length ? this.cfg.hs : null;
    ps.forEach((p, i) => p.setStretchFactor(hs ? hs[i] : i ? 1 : 4));
    this.buildLegend();
  }
  keepHeights() {
    const hs = this.chart.panes().map(p => +p.getStretchFactor().toFixed(3));
    if (hs.length < 2 || JSON.stringify(hs) === JSON.stringify(this.cfg.hs || hs.map((_, i) => (i ? 1 : 4)))) return;
    this.cfg.hs = hs; save(); this.placeSubs();
  }
  calc(lastOnly) {
    const b = this.bars, n = b.length, intra = !['1d', '1w'].includes(this.cfg.tf), marks = [], tags = [];
    if (this.inds.some(x => x.show && x.def.days)) this.loadDays();
    const ctx = Ind.ctx(b, intra && this.days?.key === this.dayKey() ? this.days.bars : []);
    const time = i => this.timeAt(i) + JST;
    for (const x of this.inds) {
      if (!x.show) continue;
      const r = x.r = x.def.calc(ctx, x.f.in);
      for (const { p, st, s, shift } of x.plots) {
        if (p.t === 'mark') {
          if (st.on) r.m.forEach((v, i) => {
            if (!(v * p.sign > 0)) return;
            const up = p.sign > 0, c = Math.abs(v) > 1 && st.c2 || st.c;
            if (st.shape === 'label') return tags.push({ i, up, p: up ? b[i][3] : b[i][2], c, z: (1 + (st.z - 1) / 2) * (Math.abs(v) > 1 ? 1.5 : 1), txt: st.txt });
            marks.push({ time: time(i), position: p.sign > 0 ? 'belowBar' : 'aboveBar', shape: st.shape === 'none' ? 'circle' : st.shape, color: c, size: st.shape === 'none' ? 0 : st.z * Math.abs(v), ...(st.txt && { text: st.txt }) }); });
          continue;
        }
        const a = r[p.k], cs = p.cs && st.cs.map(c => alpha(c, st.o));
        const pt = i => {
          const o = { time: time(i + shift) };
          if (a[i] != null) { o.value = a[i]; if (cs) { const j = p.ci(r, i, b); o.color = p.brk && i < n - 1 && p.ci(r, i + 1, b) !== j ? 'transparent' : cs[j]; } }
          return o;
        };
        // 点の色は次の点までの線に付くので、向きが変わる線は全部描き直す
        if (lastOnly && !p.brk) { if (n - 1 + shift >= 0) s.update(pt(n - 1)); }
        else { const d = []; for (let i = Math.max(0, -shift); i < n; i++) d.push(pt(i)); s.setData(d); }
      }
      for (const { q, band, shift } of x.bands) band.set(r[q.a], r[q.b], shift);
    }
    this.setMarks(marks); this.setTags(tags);
  }
  // 左上の指標名の一覧。名前の右のボタンで、表示の切り替え・設定・削除ができる
  buildLegend() {
    this.subs.forEach(d => d.remove()); this.subs = [];
    const fold = this.cfg.fold ?? (PHONE || S.ui.n === 4), boxes = [this.rows];
    this.rows.replaceChildren();
    for (const x of this.inds) {
      const box = (boxes[x.pane] ??= (() => { const d = el('div', null, { className: 'legend sub' }); d.pane = x.pane; this.plot.append(d); this.subs.push(d); return d; })());
      if (fold && x.pane === 0) continue;
      const name = x.def.short(x.f.in), row = el('div', null, { className: 'lrow' + (x.show ? '' : ' off'), ind: x.c });
      x.vals = x.plots.filter(y => y.p.t !== 'mark' && y.st.on).map(y => { const e = el('span', null, { className: 'num' }); e.style.color = y.st.c || ''; return { y, e }; });
      const title = el('button', name, { className: 'lname', title: x.def.name + 'の設定を開く', type: 'button', onclick: () => openSet(this, x.c) });
      row.append(title, ...x.vals.map(v => v.e), icon(x.c.off ? 'off' : 'eye', `${name} を${x.c.off ? '表示する' : '隠す'}`, () => { x.c.off ? delete x.c.off : (x.c.off = true); this.changed(); }),
        icon('gear', `${name} の設定`, () => openSet(this, x.c)), icon('del', `${name} を削除`, () => this.remove(x.c)));
      if (!x.show && !x.c.off) row.append(el('span', 'この時間足では非表示', { className: 'hint' }));
      box.append(row);
    }
    const n = this.inds.filter(x => x.pane === 0).length;
    if (n > 1) this.rows.append(el('button', fold ? `∨ ${n}` : '∧', { className: 'lfold', type: 'button', ariaLabel: fold ? '指標の一覧を開く' : '指標の一覧をたたむ', onclick: () => { this.cfg.fold = !fold; this.changed(); } }));
    requestAnimationFrame(() => this.placeSubs());
  }
  placeSubs() {
    if (!this.root.isConnected) return;
    const top = this.plot.getBoundingClientRect().top, ps = this.chart.panes();
    for (const d of this.subs) { const e = ps[d.pane]?.getHTMLElement(); if (e) d.style.top = e.getBoundingClientRect().top - top + 4 + 'px'; }
  }
  values(i) {
    for (const x of this.inds) for (const { y, e } of x.vals || []) {
      const v = x.show ? x.r?.[y.p.k]?.[i - y.shift] : null;
      e.textContent = v == null ? '' : v.toLocaleString('en-US', { useGrouping: false, minimumFractionDigits: x.def.prec ?? S.symbols[this.cfg.symbol].digits, maximumFractionDigits: x.def.prec ?? S.symbols[this.cfg.symbol].digits });
      if (y.p.cs && v != null) e.style.color = y.st.cs[y.p.ci(x.r, i - y.shift, this.bars)];
    }
    if (this.subs.length) this.placeSubs();
  }
  changed() { save(); this.render(); }
  remove(c) {
    const a = this.cfg.inds, i = a.indexOf(c);
    if (i < 0) return;
    const old = [...a]; a.splice(i, 1); this.changed();
    note(`${DEFS[c.t].name}を削除しました`, '元に戻す', () => { this.cfg.inds = old; this.changed(); });
  }
  // 印は値が変わったときだけ描き直す
  setMarks(m) {
    const key = JSON.stringify(m);
    if (key === this.markKey) return;
    this.markKey = key;
    this.marks ??= LC.createSeriesMarkers(this.candle, []);
    this.marks.setMarkers(m.sort((a, b) => a.time - b.time));
  }
  setTags(m) {
    if (!this.tags) { if (!m.length) return; this.candle.attachPrimitive(this.tags = new Tags(this)); }
    this.tags.set(m);
  }
  dayKey() { return this.cfg.symbol + '|' + this.src; }
  // ピボット用の日足。日付が変わったら読み直す(日足以上の画面では出さない)
  async loadDays() {
    // 価格の元が決まるまで待つ(先に取りにいくと、決まった後でもう一度取ることになる)
    if (!this.bars.length || this.src === undefined || ['1d', '1w'].includes(this.cfg.tf)) return;
    const key = this.dayKey(), d = this.days, now = Date.now();
    if (d?.key === key && this.bars.at(-1)[0] < d.bars.at(-1)[0] + DAY) return;
    if (this.daysTry?.key === key && now - this.daysTry.at < 30000) return;
    this.daysTry = { key, at: now };
    try {
      const bars = await api(`candles?symbol=${this.cfg.symbol}&tf=1d&n=400`);
      if (key !== this.dayKey() || !bars.length) return;
      this.days = { key, bars };
      if (this.bars.length) { this.calc(false); this.drawLegend(); }
    } catch (e) { fail(e); }
  }
  drawObjects() {
    this.prices.forEach(p => this.candle.removePriceLine(p)); [...this.trends, ...this.shapes].forEach(x => this.candle.detachPrimitive(x.s));
    for (const [pane, t] of this.through || []) try { pane.detachPrimitive(t); } catch { /* 欄ごと消えている */ }
    this.prices = []; this.trends = []; this.shapes = []; this.hlines = []; this.through = [];
    if (!this.bars.length) return;
    const sym = this.cfg.symbol, d = draws(sym);
    for (const l of d.h) { const s = this.candle.createPriceLine({ price: l.p, color: l.c, lineWidth: l.w, lineStyle: +l.s, axisLabelVisible: true }); this.prices.push(s); this.hlines.push({ s, l }); }
    for (const a of S.alerts) if (a.symbol === sym && !a.fired) this.prices.push(this.candle.createPriceLine({ price: a.price, color: '#e0b24a', lineWidth: 1, lineStyle: 2, axisLabelVisible: true }));
    const own = (price, color, title, dash) => price && this.prices.push(this.candle.createPriceLine({ price, color, lineWidth: 1, lineStyle: dash ? 2 : 0, axisLabelVisible: true, title }));
    for (const p of [...(S.trade?.positions || []), ...(S.trade?.orders || [])]) if (p.symbol === sym) {
      own(p.price, look().text, `${SIDE[p.side]} ${p.lot}${p.kind ? ' 待機' : ''}`, !!p.kind); own(p.sl, DOWN, '損切り', true); own(p.tp, UP, '利確', true);
    }
    const pl = window.SOLO && S.ui.plan?.[sym];
    if (pl) { own(pl.e, look().text, '注文', false); own(pl.sl, DOWN, '損切り', true); own(pl.tp, UP, '利確', true); }
    for (const l of d.t) { const t = new Trend(this, l); this.candle.attachPrimitive(t); this.trends.push({ s: t, l }); }
    for (const l of d.o) {
      const s = new Shape(this, l); this.candle.attachPrimitive(s); this.shapes.push({ s, l });
      if (l.t === 'v') for (const pane of this.chart.panes().slice(1)) { const t = new Through(s); pane.attachPrimitive(t); this.through.push([pane, t]); }
    }
  }
  async loadHours() {
    const key = this.dayKey();
    if (key in HOURS || !this.bars.length) return;
    HOURS[key] = null;
    try {
      const b = await api(`candles?symbol=${this.cfg.symbol}&tf=1h&n=400`);
      // 1週間分に足りないと、閉まっているのかデータがないだけなのか分からない
      if (b.length && b.at(-1)[0] - b[0][0] >= 8 * DAY) { HOURS[key] = new Set(b.map(x => Math.floor(toNY(x[0]) / HR) % 168)); cells.forEach(c => c.dayKey() === key && c.bars.length && c.retime()); }
    } catch { setTimeout(() => { delete HOURS[key]; }, 30000); }
  }
  // 閉まっている時間が分かったら、未来側の時刻を付け直す(見ている位置は動かさない)
  retime() {
    const ts = this.chart.timeScale(), was = ts.getVisibleLogicalRange();
    this.drawFuture(); this.calc(false); [...this.trends, ...this.shapes].forEach(t => t.s.update());
    if (was) ts.setVisibleLogicalRange(was);
  }
  // 最後の足から先の、これから足ができる時刻の一覧(0番目が最後の足)
  slots(k) {
    const last = this.bars.at(-1)[0], step = TFSEC[this.cfg.tf], hrs = HOURS[this.dayKey()], id = [last, step, this.dayKey(), !!hrs].join();
    if (this.fut?.id !== id) this.fut = { id, a: [last] };
    const src = this.src || '', mt5 = /^(MT5|Deriv)/.test(src), kind = calOf(this.cfg.symbol, mt5);
    const live = n => hrs.has(Math.floor(n / HR) % 168) && !resting(kind, n);
    const open = t => {
      if (!hrs || step > DAY) return true;
      const n = toNY(t);
      if (step <= HR) return live(n);
      let c = 0;
      for (let h = 0; h < step; h += HR) if (live(n + h)) c++;
      return c >= (step === DAY ? 3 : 1);
    };
    // MT5の4時間足から上は、夏時間に合わせて始まりの時刻が動く
    const next = mt5 && step > HR ? t => fromNY(toNY(t) + step) : t => t + step;
    const a = this.fut.a;
    while (a.length <= k) { let t = next(a.at(-1)); while (!open(t)) t = next(t); a.push(t); }
    return a;
  }
  timeAt(i) { const n = this.bars.length - 1; return i <= n ? this.bars[Math.max(0, i)][0] : this.slots(i - n)[i - n]; }
  indexAt(t) {
    const n = this.bars.length - 1;
    if (TFSEC[this.cfg.tf] >= DAY) t += 3600; // 日足と週足は、夏時間の切り替えで始まりの時刻が1時間動く
    if (t <= this.bars[n][0]) return this.bars.findLastIndex(b => b[0] <= t);
    let k = 0; const max = 3000;
    while (k < max && this.slots(k + 1)[k + 1] <= t) k++;
    // 遠すぎる分は、開いている時間の割合でおおよその本数にする
    if (k === max) k += Math.round((t - this.slots(k)[k]) / TFSEC[this.cfg.tf] * (HOURS[this.dayKey()]?.size ?? 168) / 168);
    return n + k;
  }
  // 図形用。読み込んだ範囲より前は、足の長さで割ったおおよその位置(負の数)にする
  pos(t) { const b = this.bars[0][0]; return t < b ? (t - b) / TFSEC[this.cfg.tf] : this.indexAt(t); }
  tAt(i) { return i < 0 ? Math.round(this.bars[0][0] + i * TFSEC[this.cfg.tf]) : this.timeAt(Math.round(i)); }
  // その場所にあるもの。線なら {k: 種類, l}、指標なら {c}。塗りの中は、ほかに何もないときだけ
  under(x, y, pane, series) {
    const main = pane === 0, t = main && this.nearTrend(x, y);
    if (t) return { k: 't', l: t.l };
    const o = this.nearShape(x, y, { main });
    if (o) return { k: o.l.t, l: o.l };
    const i = this.inds.find(q => q.all.includes(series));
    if (i) return { c: i.c };
    if (!main) return null;
    const far = l => Math.abs((this.candle.priceToCoordinate(l.p) ?? 1e9) - y), h = [...draws(this.cfg.symbol).h].sort((a, b) => far(a) - far(b))[0];
    if (h && far(h) <= 6 * NEAR) return { k: 'h', l: h };
    const z = this.nearShape(x, y, { main, inside: true });
    return z ? { k: z.l.t, l: z.l } : null;
  }
  // 右クリックのメニュー
  menu(e) {
    e.preventDefault();
    if (this.drag) return;
    if (this.tool) return this.pickTool(null); // 描いている途中なら、やめる
    if (!this.bars.length) return;
    const sym = this.cfg.symbol, d = draws(sym), ts = this.chart.timeScale(), r = this.plot.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, inX = x <= ts.width();
    const pane = this.chart.panes().findIndex(p => { const b = p.getHTMLElement()?.getBoundingClientRect(); return b && e.clientY >= b.top && e.clientY < b.bottom; });
    const row = e.target.closest?.('.lrow'), u = row ? { c: row.ind } : inX && pane >= 0 ? this.under(x, y, pane, this.over) || (pane > 0 && this.inds.filter(i => i.pane === pane).length === 1 ? { c: this.inds.find(i => i.pane === pane).c } : null) : null;
    const items = [], raw = pane === 0 && !row ? this.candle.coordinateToPrice(y) : null, logical = ts.coordinateToLogical(x), okX = inX && !row && pane >= 0 && logical >= 0 && Math.round(logical) <= this.bars.length - 1 + AHEAD;
    // 開いている間に目盛りが動いても、メニューに書いた価格と時刻に置く
    const time = okX ? this.timeAt(logical) : null, put = k => () => { this.tool = k; this.click({ point: { x, y }, logical, price: raw ?? 1, time }); if (this.tool === k) this.pickTool(null); };
    const near = Cell.sel; Cell.sel = u?.l ? { l: u.l, k: u.k, sym } : null;
    if (near || u?.l) cells.forEach(c => [...c.trends, ...c.shapes].forEach(q => q.s.request?.()));
    if (u?.l) {
      const { k, l } = u;
      items.push({ head: lineName(sym, k, l) }, ['設定…', () => openLine(sym, k, l)], ['複製', () => this.copyLine(k, l, y)],
        [l.k ? '固定を外す' : '動かないように固定', () => { if (l.k) delete l.k; else l.k = true; redraw(); save(); }], ['削除', () => dropLine(sym, k, l), 'Delete'], null);
    } else if (u) {
      const { c } = u;
      items.push({ head: DEFS[c.t].short(Ind.full(c).in) }, ['設定…', () => openSet(this, c)], [c.off ? '表示する' : '隠す', () => { if (c.off) delete c.off; else c.off = true; this.changed(); }], ['削除', () => this.remove(c)], null);
    }
    if (raw != null) {
      const v = fmt(sym, raw);
      items.push([`${v} に水平線を引く`, put('h')], [`${v} にアラートを置く`, put('a')]);
      if (okX) items.push(['ここに縦線を引く', put('v')], ['ここに文字を置く', put('x')]);
      items.push([`${v} をコピー`, () => copyText(v)], null);
    } else if (okX) items.push(['ここに縦線を引く', put('v')], null);
    items.push(['最新の足まで進む', () => ts.scrollToRealTime()], ['表示を元に戻す', () => this.home()], null, ['チャートの種類…', () => this.kindMenu(e.clientX, e.clientY)], ['指標を追加…', () => openDialog(this)], ['チャートの色…', () => $('lookBtn').click()]);
    const n = d.h.length + d.t.length + d.o.length;
    if (n) items.push(null, [`${S.symbols[sym].name}の線をすべて消す（${n}本）`, () => {
      const was = { ...d }; Object.assign(d, { h: [], t: [], o: [] }); Cell.sel = null; redraw(); save();
      note(`${S.symbols[sym].name}の線を${n}本消しました`, '元に戻す', () => { for (const q of ['h', 't', 'o']) d[q] = [...was[q], ...d[q]]; redraw(); save(); });
    }]);
    popMenu(e.clientX, e.clientY, items, u?.l && (() => dropLine(sym, u.k, u.l)));
  }
  // 少しずらした写しを作る(縦線は横へ、ほかは縦へ)
  copyLine(k, l, y) {
    const sym = this.cfg.symbol, c = structuredClone(l), up = y > this.chart.panes()[0].getHeight() / 2 ? -1 : 1; delete c.k;
    const by = this.candle.coordinateToPrice(y + 24 * up) - this.candle.coordinateToPrice(y), move = p => +fmt(sym, p + by);
    if (k === 'h') c.p = move(c.p);
    else if (k === 'v') { const i = Math.round(this.pos(c.a[0])), last = this.bars.length - 1 + AHEAD; c.a[0] = this.tAt(i + 5 <= last ? i + 5 : i - 5); }
    else c.a = c.a.map((v, j) => (j % 2 ? move(v) : v));
    listOf(sym, k).push(c); Cell.sel = { l: c, k, sym }; redraw(); save();
  }
  // main でない欄(MACDなど)では縦線だけを見る
  nearShape(x, y, { main, inside, free }) {
    for (const { s, l } of [...this.shapes].reverse()) {
      const q = (main || l.t === 'v') && !(free && l.k) && s.near(x, y, inside);
      if (q) return { l, s, i: s.i, ...q };
    }
    return null;
  }
  // マウスの下にある線を探す。end はトレンド線の端(0=始点 1=終点)、線の途中なら null
  hit(e) {
    if (this.tool || !this.bars.length || e.target.tagName !== 'CANVAS') return null;
    const r = this.plot.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, ts = this.chart.timeScale();
    if (x < 0 || x > ts.width() || y < 0) return null;
    const main = y <= this.chart.panes()[0].getHeight();
    const shape = () => {
      const o = this.nearShape(x, y, { main, free: true });
      if (!o) return null;
      const cur = o.l.t === 'v' ? 'ew-resize' : o.D != null ? 'ns-resize' : o.X == null && o.Y == null ? 'move' : 'fpw'.includes(o.l.t) ? 'grab' : o.Y == null ? 'ew-resize' : o.X == null ? 'ns-resize' : (o.s.x(o.X) < o.s.x(1 - o.X)) === (o.s.y(o.Y) < o.s.y(1 - o.Y)) ? 'nwse-resize' : 'nesw-resize';
      return { k: 'o', ...o, x, y, cur };
    };
    if (!main) return shape();
    const Y = p => this.candle.priceToCoordinate(p) ?? 1e9, t = this.nearTrend(x, y, true);
    if (t) return { k: 't', ...t, x, y };
    const o = shape();
    if (o) return o;
    const h = this.hlines.filter(q => !q.l.k).map(q => ({ k: 'h', l: q.l, x, y, d: Math.abs(Y(q.l.p) - y) })).sort((a, b) => a.d - b.d)[0];
    return h && h.d <= 5 * NEAR ? h : null;
  }
  nearTrend(x, y, free) {
    for (const { s, l } of [...this.trends].reverse()) {
      const q = !(free && l.k) && s.points();
      if (!q) continue;
      const far = c => Math.hypot(c[0] - x, c[1] - y), p = q.p, end = far(p[0]) < far(p[1]) ? 0 : 1;
      if (far(p[end]) <= 9 * NEAR) return { l, i: s.i, end };
      const [dx, dy] = [q.to[0] - p[0][0], q.to[1] - p[0][1]], u = Math.max(0, Math.min(1, ((x - p[0][0]) * dx + (y - p[0][1]) * dy) / (dx * dx + dy * dy || 1)));
      if (far([p[0][0] + u * dx, p[0][1] + u * dy]) <= 5 * NEAR) return { l, i: s.i, end: null };
    }
    return null;
  }
  // トレンド線の両端が、今の時間足で何本目の足にあたるか(読み込んだ範囲より前なら -1)
  ends(l) { return [this.indexAt(l.a[0]), this.indexAt(l.a[2])]; }
  grab(e) {
    this.down = e.button === 0 && e.target.tagName === 'CANVAS' ? [e.clientX, e.clientY] : null;
    const g = e.button === 0 && !this.drag && this.hit(e);
    const held = Cell.sel?.l;
    if (e.button === 0 && e.target.tagName === 'CANVAS') {
      // クリックした線を選ぶ。選んだ線は Delete キーで消せる
      Cell.sel = g ? { l: g.l, k: g.k === 'o' ? g.l.t : g.k, sym: this.cfg.symbol } : null;
      if (g) document.activeElement?.blur?.();
      cells.forEach(c => [...c.trends, ...c.shapes].forEach(q => q.s.request?.()));
      if (PHONE && !this.tool && held !== g?.l) cells.forEach(c => c.toolbar());
    }
    // スマホは、横に送るつもりで線を動かさないよう、一度タップして選んだ線だけを動かす
    if (!g || (PHONE && held !== g.l)) return;
    const sym = this.cfg.symbol, ts = this.chart.timeScale(), was = structuredClone(g.l), bars = this.bars, last = Math.max(this.bars.length - 1 + AHEAD, ...(g.i || [])), height = this.chart.panes()[0].getHeight();
    const price = y => +fmt(sym, this.candle.coordinateToPrice(y)), from = g.k === 'h' ? [this.candle.priceToCoordinate(was.p)] : [1, 3].filter(j => j < was.a.length).map(j => this.candle.priceToCoordinate(was.a[j])), at = ts.coordinateToLogical(g.x);
    // 動かしている間は、チャート自体が動かないようにする
    const free = on => this.chart.applyOptions({ handleScroll: on, handleScale: on });
    let moved = false;
    this.drag = g; free(false);
    const move = ev => {
      if (this.bars !== bars) return stop({ type: 'cancel' }); // 途中で足が読み直されたら、位置が合わなくなるのでやめる
      const r = this.plot.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
      if (!moved && Math.hypot(x - g.x, y - g.y) < 4) return;
      moved = true;
      const lim = v => Math.max(1, Math.min(height - 1, v));
      if (g.k === 'h') { g.l.p = price(lim(from[0] + y - g.y)); this.hlines.find(q => q.l === g.l)?.s.applyOptions({ price: g.l.p }); return; }
      const n = Math.round(ts.coordinateToLogical(x) - at);
      if (g.k === 'o') {
        if (g.D != null) { // 平行線の幅。1本目側を動かすときは2本目をその場に残す
          const by = +fmt(sym, price(lim(y)) - price(g.y)), d = +fmt(sym, was.d + (g.D ? by : -by));
          if (!d) return;
          g.l.d = d; if (!g.D) g.l.a = was.a.map((v, j) => (j % 2 ? +fmt(sym, v + by) : v));
          this.shapes.find(q => q.l === g.l)?.s.update(); return;
        }
        const whole = g.X == null && g.Y == null, a = [...was.a], lo = Math.min(...g.i), by = Math.max(lo >= 0 ? -lo : -1e9, Math.min(last - Math.max(...g.i), n)), dy = lim(y) - g.y;
        if (whole) {
          if (by) g.i.forEach((i, j) => { a[j * 2] = this.tAt(i + by); });
          if (g.l.t !== 'v') from.forEach((v, j) => { a[j * 2 + 1] = price(v + dy); });
        } else {
          if (g.X != null) {
            const i = Math.max(0, Math.min(last, Math.round(g.i[g.X]) + n));
            if (i === Math.round(g.i[1 - g.X]) && g.l.t !== 'w') return;
            if (n) a[g.X * 2] = this.tAt(i);
          }
          if (g.Y != null) { a[g.Y * 2 + 1] = price(from[g.Y] + dy); if (g.l.t === 'r' && a[1] === a[3]) return; }
          if (a[0] === a[2] && a[1] === a[3]) return;
        }
        g.l.a = a; this.shapes.find(q => q.l === g.l)?.s.update(); return;
      }
      if (g.end == null) {
        const by = Math.max(-g.i[0], Math.min(last - g.i[1], n)), dy = lim(y) - g.y;
        const t = j => (by ? this.timeAt(g.i[j] + by) : was.a[j * 2]);
        g.l.a = [t(0), price(from[0] + dy), t(1), price(from[1] + dy)];
      } else {
        const i = Math.max(0, Math.min(last, g.i[g.end] + n)), o = 1 - g.end;
        if (i === g.i[o]) return;
        const p = [i === g.i[g.end] ? was.a[g.end * 2] : this.timeAt(i), price(lim(from[g.end] + y - g.y))], q = [was.a[o * 2], was.a[o * 2 + 1]];
        g.l.a = i < g.i[o] ? [...p, ...q] : [...q, ...p];
      }
      this.trends.find(q => q.l === g.l)?.s.update();
    };
    const stop = ev => {
      for (const [n, f] of [['pointermove', move], ['pointerup', stop], ['pointercancel', stop], ['keydown', key]]) window.removeEventListener(n, f, true);
      this.drag = null; free(true);
      if (!moved) return;
      if (ev.type !== 'pointerup') { Object.assign(g.l, was); return redraw(); }
      redraw(); save();
      Cell.note?.remove(); // 続けて動かしたときは、最後の1つだけ残す
      Cell.note = note(`${NAME[g.k === 'o' ? g.l.t : g.k]}を動かしました`, '元に戻す', () => { Object.assign(g.l, was); redraw(); save(); });
    };
    const key = ev => { if (ev.key === 'Escape') stop(ev); };
    for (const [n, f] of [['pointermove', move], ['pointerup', stop], ['pointercancel', stop], ['keydown', key]]) window.addEventListener(n, f, true);
  }
  drawLegend() {
    if (!this.bars.length) return;
    const b = (this.hover && this.bars.find(x => x[0] + JST === this.hover)) || this.bars.at(-1), f = x => fmt(this.cfg.symbol, x);
    this.head.textContent = `${this.left.head || ''}${this.src?.split('|')[0] || S.symbols[this.cfg.symbol].note}　始 ${f(b[1])}　高 ${f(b[2])}　安 ${f(b[3])}　終 ${f(b[4])}`;
    this.values(this.hover ? this.bars.indexOf(b) : this.bars.length - 1);
  }
  click(p) {
    const sym = this.cfg.symbol, raw = p.price ?? this.candle.coordinateToPrice(p.point.y);
    if (raw == null) return;
    if (this.tool === 'pick') { const q = $(this.pick); q.value = fmt(sym, raw); this.tool = null; showSide(true); q.dispatchEvent(new Event('input')); q.scrollIntoView({ block: 'center' }); return this.toolbar(); }
    const v = +fmt(sym, raw);
    if (this.tool === 'a') addAlert(sym, v, '');
    else if (this.tool === 'h') draws(sym).h.push(newLine('h', { p: v }));
    else {
      if (p.logical == null || p.logical < 0) return;
      const t = p.time ?? this.timeAt(p.logical), k = this.tool, put = a => { const l = newLine(k, { t: k, a }); draws(sym).o.push(l); return l; };
      if (k === 'v') put([t]);
      else if (k === 'x') {
        const l = put([t, v]); l.txt = '';
        this.pickTool(null); return openLine(sym, 'x', l, true);
      } else {
        if (!this.first) { this.first = [t, v]; return this.toolbar(); }
        const f = this.first;
        if (f.length > 2) { // 平行線の3回目
          const d = this.gap(f, Math.round(p.logical), v);
          if (!d) return;
          put(f).d = d; this.pickTool(null); redraw(); return save();
        }
        // 矢印は真上や真下も指せる
        if (k === 'w' ? t === f[0] && v === f[1] : t === f[0] || ('rf'.includes(k) && v === f[1])) return;
        if (k === 'p') { this.first = [...f, t, v]; return this.toolbar(); }
        if (k === 't') draws(sym).t.push(newLine('t', { a: t > this.first[0] ? [...this.first, t, v] : [t, v, ...this.first] }));
        else put([...this.first, t, v]);
      }
    }
    this.pickTool(null); redraw(); save();
  }
}

async function copyText(v) {
  let ok = true;
  try { await navigator.clipboard.writeText(v); } catch { const t = el('textarea', null, { value: v }); document.body.append(t); t.select(); ok = document.execCommand('copy'); t.remove(); }
  note(ok ? `${v} をコピーしました` : 'コピーできませんでした');
}
// 右クリックのメニューを出す。items は [文字, 押したとき, 右に出すキー]、null は区切り、{head} は見出し
let shut = () => {};
function popMenu(x, y, items, del) {
  shut();
  const m = el('div', null, { className: 'menu', role: 'menu', tabIndex: -1 });
  for (const q of items) {
    if (!q) m.append(el('hr'));
    else if (q.head) m.append(el('div', q.head, { className: 'mhead' }));
    else { const b = el('button', q[0], { type: 'button', role: 'menuitem', onclick: () => { shut(); q[1](); } }); if (q[2]) b.append(el('kbd', q[2])); m.append(b); }
  }
  const out = e => { if (!m.contains(e.target)) shut(); }, gone = () => shut();
  shut = () => { shut = () => {}; m.remove(); removeEventListener('pointerdown', out, true); removeEventListener('wheel', out, true); removeEventListener('blur', gone); removeEventListener('resize', gone); };
  m.oncontextmenu = e => e.preventDefault();
  m.onkeydown = e => {
    e.stopPropagation();
    const bs = [...m.querySelectorAll('button')], i = bs.indexOf(document.activeElement);
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); shut(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); bs[(i + 1) % bs.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); bs[(i <= 0 ? bs.length : i) - 1].focus(); }
    else if (e.key === 'Delete' && del) { shut(); del(); }
  };
  document.body.append(m);
  // 画面の端で切れないようにずらす
  m.style.left = Math.max(4, Math.min(x, innerWidth - m.offsetWidth - 4)) + 'px'; m.style.top = Math.max(4, Math.min(y, innerHeight - m.offsetHeight - 4)) + 'px';
  addEventListener('pointerdown', out, true); addEventListener('wheel', out, true); addEventListener('blur', gone); addEventListener('resize', gone);
  m.focus({ preventScroll: true });
}
// 線を1本消す。「元に戻す」で同じ順番に戻る
function dropLine(sym, k, l) {
  const arr = listOf(sym, k), i = arr.indexOf(l), name = lineName(sym, k, l);
  if (i < 0) return;
  arr.splice(i, 1); if (Cell.sel?.l === l) Cell.sel = null; if (PHONE) cells.forEach(c => c.toolbar());
  redraw(); save();
  note(`${name} を削除しました`, '元に戻す', () => { arr.splice(i, 0, l); redraw(); save(); });
}
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName)) return;
  if (e.key === 'Escape') cells.forEach(c => c.tool && c.pickTool(null));
  if ((e.key === 'Delete' || e.key === 'Backspace') && Cell.sel && !cells.some(c => c.drag)) { e.preventDefault(); dropLine(Cell.sel.sym, Cell.sel.k, Cell.sel.l); }
});
const redraw = () => { cells.forEach(c => c.drawObjects()); renderSide(); };
function setActive(i) { if (i === active) return; active = i; mark(); renderSide(); }
function mark() { cells.forEach((c, i) => c.root.classList.toggle('active', i === active && cells.length > 1)); }
function layout(n) {
  S.ui.n = n; cells.forEach(c => c.destroy()); $('grid').className = 'n' + n; active = 0;
  cells = S.ui.cells.slice(0, n).map((c, i) => new Cell(c, i));
  document.querySelectorAll('#layouts button').forEach(b => b.classList.toggle('on', +b.dataset.n === n));
  mark(); renderSide();
}
async function addAlert(symbol, price, memo) {
  try { S.alerts = (await api('alert/add', { symbol, price, memo })).alerts; redraw(); } catch (e) { fail(e); }
}
function item(text, done, onDel) {
  const d = el('div', null, { className: 'item' + (done ? ' done' : '') });
  d.append(el('span', text), el('button', '削除', { onclick: onDel })); return d;
}
function renderSide() {
  showPlan();
  showSource(S.mt5);
  const sym = cells[active].cfg.symbol, d = draws(sym);
  $('aHint').textContent = `${S.symbols[sym].name}に追加します。1回鳴ると終了です。`;
  $('alerts').replaceChildren(...S.alerts.map(a => item(`${S.symbols[a.symbol].name} ${fmt(a.symbol, a.price)}${a.memo ? ' ' + a.memo : ''}${a.fired ? '（到達済み）' : ''}`, a.fired,
    async () => { try { S.alerts = (await api('alert/delete', { id: a.id })).alerts; redraw(); } catch (e) { fail(e); } })));
  const row = (k, l) => {
    const name = lineName(sym, k, l), r = el('div', null, { className: 'item' }), b = el('button', null, { className: 'lset', type: 'button', title: '色や太さを変える', onclick: () => openLine(sym, k, l) }), m = el('i');
    m.style.borderTop = `${l.w || 2}px ${['solid', 'dotted', 'dashed', 'dashed'][l.s] || 'solid'} ${l.c}`;
    b.append(m, el('span', name));
    r.append(b, icon('gear', `${name} の設定`, () => openLine(sym, k, l)), icon('del', `${name} を削除`, () => dropLine(sym, k, l)));
    return r;
  };
  const ls = [...d.h.map(l => row('h', l)), ...d.t.map(l => row('t', l)), ...d.o.map(l => row(l.t, l))];
  $('lines').replaceChildren(...(ls.length ? ls : [el('p', 'この銘柄の線はまだありません。', { className: 'hint' })]));
  $('hookState').textContent = S.webhook ? 'Discord通知は設定済みです。空欄で保存すると解除します。' : '';
}
function showSource(m) {
  const sym = cells[active].cfg.symbol, key = JSON.stringify([m, sym]);
  if (key === showSource.key) return;
  showSource.key = key; S.mt5 = m;
  const on = m.source === 'mt5', cand = m.candidates[sym] || [];
  $('src').value = m.source;
  $('srcNameRow').hidden = !(on && m.connected);
  $('srcName').replaceChildren(el('option', `${S.symbols[sym].name}: 自動${cand[0] ? `（${cand[0]}）` : ''}`, { value: '' }), ...cand.map(n => el('option', n, { value: n })), ...(S.symbols[sym].mt5only ? [] : [el('option', '公開APIを使う', { value: 'api' })]));
  $('srcName').value = m.chosen[sym] || '';
  const none = on && m.connected && !cand.length;
  $('srcState').className = 'hint' + (on && m.message ? ' bad' : '');
  $('srcState').textContent = !on ? '' : m.message || (none ? `${m.server}に${S.symbols[sym].name}が見つからないため、${S.symbols[sym].mt5only ? '表示できません' : '公開APIの価格を表示しています'}。` : `${m.server} に接続中${m.measured ? '' : '（時差を確認中。時刻がずれることがあります）'}`);
}
$('src').onchange = async () => { try { showSource((await api('source', { source: $('src').value })).mt5); } catch (e) { fail(e); } };
$('srcName').onchange = async () => { try { showSource((await api('mt5name', { symbol: cells[active].cfg.symbol, name: $('srcName').value })).mt5); } catch (e) { fail(e); } };
// ---- 注文(デモ口座専用) ----
let tradeKey = '', conf = null;
const yen = v => v == null ? '計算できません' : v.toLocaleString('ja-JP', { maximumFractionDigits: 2 }) + ' ' + (S.mt5.account.currency || '');
function showTrade(r) {
  // 古い版のサーバーが動いている間は注文欄を出さない
  const a = r.mt5.source === 'mt5' && r.mt5.connected && r.mt5.account;
  $('trade').hidden = $('acct').hidden = !a;
  if (!a) { S.trade = null; return; }
  const demo = a.mode === 'demo';
  $('acct').className = demo ? 'demo' : 'real';
  $('acct').textContent = demo ? 'デモ口座' : a.mode === 'real' ? '本番口座（注文不可）' : '口座を確認できません（注文不可）';
  const canTrade = S.symbols[cells[active].cfg.symbol].trade !== false;
  $('tForm').hidden = !demo || !canTrade;
  $('tInfo').textContent = !demo ? '今の口座はデモ口座ではないため、注文できません。MT5でデモ口座にログインすると使えます。'
    : !a.algo ? 'MT5の「アルゴリズム取引」ボタンをオンにすると注文できます。' : !canTrade ? `${S.symbols[cells[active].cfg.symbol].name}はチャートとアラート専用です。注文できるのは${Object.values(S.symbols).filter(s => s.trade).map(s => s.name).join('・')}です。`
    : `${S.symbols[cells[active].cfg.symbol].name}を注文します。1回の上限は${a.maxLot}ロットです。`;
  $('tBuy').disabled = $('tSell').disabled = !demo || !a.algo || !canTrade;
  const sym = cells[active].cfg.symbol;
  if (sym !== showTrade.sym) { showTrade.sym = sym; for (const id of ['tPrice', 'tSl', 'tTp']) $(id).value = ''; $('tErr').textContent = ''; }
  S.trade = r.trade;
  const t = r.trade || { positions: [], orders: [] };
  const line = (p, op, name) => {
    const d = item(`${S.symbols[p.symbol].name} ${SIDE[p.side]}${p.kind ? KIND[p.kind] : ''} ${p.lot} @ ${fmt(p.symbol, p.price)}`, 0, () => preview({ op, ticket: p.ticket }));
    d.lastChild.textContent = name;
    if (op === 'close') d.insertBefore(el('b', yen(p.profit), { className: 'num ' + (p.profit >= 0 ? 'up' : 'down') }), d.lastChild);
    return d;
  };
  if (demo && !r.trade) $('tList').replaceChildren(el('p', 'ポジションを取得できません。', { className: 'hint' }));
  else $('tList').replaceChildren(...t.positions.map(p => line(p, 'close', '決済')), ...t.orders.map(p => line(p, 'cancel', '取消')));
  const key = JSON.stringify([...t.positions, ...t.orders].map(p => [p.ticket, p.price, p.sl, p.tp, p.lot]));
  if (key !== tradeKey) { tradeKey = key; cells.forEach(c => c.drawObjects()); }
}
async function preview(req) {
  $('tErr').textContent = '';
  try {
    const r = await api('trade/preview', req), v = r.view, f = x => fmt(v.symbol, x);
    conf = r.token;
    const act = { send: '注文する', close: '決済する', cancel: '取り消す' }[r.op];
    const rows = [['口座', 'デモ口座'], ['銘柄', `${S.symbols[v.symbol].name}${v.name ? `（${v.name}）` : ''}`], ['売買', SIDE[v.side] + (v.kind ? ' ' + KIND[v.kind] : '')], ['ロット', v.lot], [r.op === 'send' ? (v.kind === 'market' ? '現在値の目安' : '注文価格') : '建値・注文価格', f(v.price)]];
    if (r.op === 'send') rows.push(['損切り', `${f(v.sl)}（${yen(v.loss)}）`], ['利確', v.tp ? `${f(v.tp)}（${yen(v.gain)}）` : 'なし']);
    if (r.op === 'close') rows.push(['今の損益', yen(v.profit)]);
    $('cTitle').textContent = { send: '注文の確認', close: '決済の確認', cancel: '取消の確認' }[r.op];
    $('cBody').replaceChildren(...rows.flatMap(([a, b]) => [el('dt', a), el('dd', b)]));
    $('cErr').textContent = ''; $('cYes').textContent = act; $('cYes').hidden = false; $('cYes').disabled = false; $('cNo').textContent = 'やめる';
    $('cYes').className = v.side; $('conf').showModal();
  } catch (e) { $('tErr').textContent = e.message; }
}
$('cYes').onclick = async () => {
  const token = conf; conf = null;
  if (!token) return;
  $('cYes').disabled = true;
  try {
    const r = await api('trade/execute', { token });
    $('conf').close();
    const t = el('div', `完了しました（番号 ${r.ticket}${r.partial ? '・一部だけ成立' : ''}）`, { onclick: () => t.remove() });
    $('toast').append(t); setTimeout(() => t.remove(), 6000);
  } catch (e) {
    // 返事が届かないまま通信が切れたときは、注文が通っていることがある。二重に出さないよう確かめてもらう
    const lost = e instanceof TypeError || e instanceof SyntaxError;
    $('cErr').textContent = lost ? '通信が切れたため、結果を確認できません。通っている可能性があるので、もう一度押す前に、注文の一覧かMT5で確認してください。' : e.message; $('cYes').hidden = true; $('cNo').textContent = '閉じる'; }
};
$('cNo').onclick = () => $('conf').close();
$('conf').onclose = () => { conf = null; };
$('tKind').onchange = () => { $('tPriceRow').hidden = $('tKind').value !== 'pending'; };
for (const side of ['buy', 'sell']) $(side === 'buy' ? 'tBuy' : 'tSell').onclick = () => preview({ op: 'send', order: { symbol: cells[active].cfg.symbol, side, kind: $('tKind').value, lot: +$('tLot').value, price: +$('tPrice').value, sl: +$('tSl').value, tp: +$('tTp').value } });
document.querySelectorAll('[data-pick]').forEach(b => { b.onclick = () => { const c = cells[active]; c.tool = 'pick'; c.pick = b.dataset.pick; showSide(false); c.toolbar(); }; });
// スマホの「メニュー」の開け閉め。パソコンでは何もしない
let showSide = () => {};
const watch = {};
// 一覧に出す銘柄。S.ui.syms は本人が選んだもの、なければ最初の組み合わせ
const mySyms = () => { const a = S.ui.syms ?? ['XAUUSD', 'BTCUSD', 'USDJPY', 'EURUSD', 'GBPJPY', 'XAGUSD', 'JP225']; return Object.keys(S.symbols).filter(k => a.includes(k)); };
const moreSyms = () => 'mt5only' in S.symbols.XAUUSD; // 開き直す前の古いサーバーには、足せる銘柄がない
const noSrc = k => S.symbols[k].mt5only && S.mt5?.source !== 'mt5';
const GROUPS = { '為替': FXS, '貴金属・原油': ['XAUUSD', 'XAGUSD', 'USOIL'], '株価指数': ['JP225', 'US30', 'NAS100', 'US500'], '仮想通貨': ['BTCUSD', 'ETHUSD'] };
function openSyms() {
  const set = (k, on) => { const a = mySyms().filter(x => x !== k); S.ui.syms = on ? [...a, k] : a; buildWatch(); cells.forEach(c => c.toolbar()); save(); };
  $('yBody').replaceChildren(...Object.entries(GROUPS).flatMap(([g, ks]) => [el('h2', g), ...ks.map(k => field(S.symbols[k].name, ...(S.symbols[k].mt5only ? [el('span', 'MT5のみ', { className: 'hint' })] : []), check(mySyms().includes(k), S.symbols[k].name, v => set(k, v))))]));
  $('syms').showModal();
}
function buildWatch() {
  $('watch').replaceChildren(); $('symBtn').hidden = !moreSyms();
  for (const [k, s] of Object.entries(S.symbols)) {
    const b = el('button', null, { className: 'watch', onclick: () => cells[active].set({ symbol: k }) }), n = el('span', '-', { className: 'num' });
    b.append(el('span', s.name), n); if (mySyms().includes(k)) $('watch').append(b);
    const w = watch[k] ??= {}; if (w.n) { n.className = w.n.className; n.textContent = w.n.textContent; } w.n = n;
  }
}
let audio;
document.addEventListener('pointerdown', () => { audio ??= new AudioContext(); audio.resume(); });
function beep() {
  if (!audio) return;
  [0, 0.25, 0.5].forEach(t => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = 880; g.gain.value = 0.15; o.connect(g).connect(audio.destination); o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.15); });
}
async function poll() {
  try {
    const keys = [...new Set(cells.map(c => `${c.cfg.symbol}:${c.cfg.tf}`))].join(',');
    const syms = [...new Set([...(window.SOLO ? ['USDJPY'] : []), ...mySyms(), ...cells.map(c => c.cfg.symbol)])].filter(k => { if (noSrc(k)) { watch[k].n.className = 'hint'; watch[k].n.textContent = 'MT5のみ'; watch[k].p = null; } return !noSrc(k); });
    const r = await api(`live?keys=${keys}&since=${seen}&syms=${syms.join(',')}`, null, AbortSignal.timeout(30000)); // 電波が切れても止まったままにしない
    for (const [k, p] of Object.entries(r.prices)) {
      const w = watch[k];
      if (!p) { w.n.className = 'hint'; w.n.textContent = '取得不可'; w.p = null; continue; }
      w.n.className = 'num ' + (w.p == null || p.price === w.p ? '' : p.price > w.p ? 'up' : 'down');
      w.n.textContent = fmt(k, p.price) + (p.open ? '' : ' 休場'); w.p = p.price; w.open = p.open;
    }
    cells.forEach(c => { if (`${c.cfg.symbol}:${c.cfg.tf}` in r.bars) c.live(r.bars[`${c.cfg.symbol}:${c.cfg.tf}`], r.sources[c.cfg.symbol] + '|' + (r.sources[c.cfg.symbol].startsWith('MT5') ? r.mt5.rev : '')); });
    showSource(r.mt5); showTrade(r);
    for (const e of r.events) { seen = Math.max(seen, e.id); const t = el('div', `${e.title}（${e.body}）`, { onclick: () => t.remove() }); $('toast').append(t); beep(); }
    const key = JSON.stringify(r.alerts.map(a => [a.id, a.fired]));
    if (key !== alertsKey) { alertsKey = key; S.alerts = r.alerts; redraw(); }
    showPlan(); showPhone(r.phoneUrl); await pull(r.revs);
    r.mt5.source === 'mt5' && r.mt5.message ? status(r.mt5.busy ? 'MT5 応答待ち' : 'MT5 未接続', true) : r.errors.length ? status('一部の価格を取得できません', true) : status('更新 ' + new Date().toLocaleTimeString('ja-JP'));
  } catch (e) { status('サーバーに接続できません', true); }
  setTimeout(poll, 2000);
}

// スマホで開くアドレス。アプリを動かしているパソコンにだけ出す
function showPhone(url) {
  if (url === undefined || S.remote) return;
  $('phone').hidden = false;
  $('phoneState').textContent = url ? 'スマホのTailscaleをオンにして、このアドレスを開いてください。' : 'まだ使えません。「スマホで見る設定」を開いて設定してください。';
  $('phoneUrl').textContent = url; $('phoneUrl').hidden = !url;
}
$('phoneUrl').onclick = () => copyText($('phoneUrl').textContent);
if (PHONE) {
  $('tools').append($('lookBtn'), $('layouts')); $('menuBtn').hidden = false;
  const side = document.querySelector('aside'), open = on => { side.classList.toggle('open', on); $('menuBtn').textContent = on ? '閉じる' : 'メニュー'; $('menuBtn').ariaExpanded = on; };
  showSide = open;
  $('menuBtn').onclick = () => open(!side.classList.contains('open'));
  // 銘柄や画面の数を選んだら、チャートに戻る
  $('watch').addEventListener('click', () => open(false)); $('layouts').addEventListener('click', () => open(false));
}

// ---- 注文の計算(パソコンなし版だけ)。注文は出さず、MT5に写す値を出す ----
// [1ロットの大きさ, ロットの最小と刻み, 損益の通貨]。2026-12-23に本人のMT5の銘柄の仕様から写した
const FXL = 1e5, LOTS = { XAUUSD: [100, 0.01, 'USD'], XAGUSD: [5000, 0.01, 'USD'], USOIL: [1000, 0.01, 'USD'], BTCUSD: [1, 0.01, 'USD'], ETHUSD: [1, 0.01, 'USD'], JP225: [1, 1, 'JPY'], US30: [1, 0.1, 'USD'], NAS100: [1, 0.1, 'USD'], US500: [1, 0.1, 'USD'],
  EURUSD: [FXL, 0.01, 'USD'], GBPUSD: [FXL, 0.01, 'USD'], AUDUSD: [FXL, 0.01, 'USD'], USDJPY: [FXL, 0.01, 'JPY'], GBPJPY: [FXL, 0.01, 'JPY'], EURJPY: [FXL, 0.01, 'JPY'], AUDJPY: [FXL, 0.01, 'JPY'] };
// 計算だけの部分。e 注文価格 / sl 損切り / tp 利確 / risk 許せる損(円) / usd ドル円
function planOf(sym, { e, sl, tp, risk, usd }) {
  const [size, step, cur] = LOTS[sym], rate = cur === 'JPY' ? 1 : usd;
  if (!(e > 0) || !(sl > 0) || e === sl) return null;
  const buy = sl < e, yen1 = d => Math.abs(d) * size * rate, r = { buy, step, size, bad: !!tp && (buy ? tp <= e : tp >= e), one: yen1(e - sl) };
  if (!r.bad && tp) { r.gain1 = yen1(tp - e); r.ratio = Math.abs(tp - e) / Math.abs(e - sl); }
  if (risk > 0 && r.one > 0) { const n = Math.floor(risk / r.one / step + 1e-9); r.lot = n * step; r.txt = r.lot.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0); }
  return r;
}
const gap = {}; // MT5の価格とのずれ。時間がたつと変わるので、30分で消す
let planSym;
function showPlan() {
  if (!window.SOLO || !cells[active]) return;
  const sym = cells[active].cfg.symbol, p = S.ui.plan?.[sym] || {}, now = watch[sym]?.p;
  $('plan').hidden = false;
  if (sym !== planSym) { planSym = sym; $('pE').value = p.e ?? ''; $('pSl').value = p.sl ?? ''; $('pTp').value = p.tp ?? ''; $('pMt5').value = ''; $('pRisk').value = S.ui.risk ?? ''; }
  if (gap[sym] && Date.now() - gap[sym].at > 18e5) delete gap[sym];
  const g = gap[sym]?.d || 0, usd = watch.USDJPY?.p, r = planOf(sym, { e: p.e || now, sl: p.sl, tp: p.tp, risk: S.ui.risk, usd }), jp = v => Math.round(v).toLocaleString('ja-JP') + '円', f = v => fmt(sym, v + g);
  $('pOff').textContent = gap[sym] ? `MT5に合わせて ${g >= 0 ? '+' : ''}${fmt(sym, g)} 直しています（30分で元に戻ります）。` : ['US30', 'NAS100', 'US500', 'JP225', 'USOIL', 'BTCUSD', 'ETHUSD'].includes(sym) ? `${S.symbols[sym].name}はMT5と価格がずれやすいので、写す前にずれを直してください。` : 'MT5と価格が違うときは、MT5の今の価格を入れてください。';
  $('pOut').hidden = !r; $('pErr').textContent = ''; $('pInfo').textContent = '';
  if (!r) { if (p.sl && !now && !p.e) $('pErr').textContent = '今の価格を待っています。'; return; }
  $('pSide').textContent = `${S.symbols[sym].name}を ${r.buy ? '買い' : '売り'}（${p.e ? '指値・逆指値' : '成行'}）`; $('pSide').className = r.buy ? 'up' : 'down';
  $('pERow').hidden = !p.e; if (p.e) $('pEv').textContent = f(p.e);
  $('pSlv').textContent = f(p.sl); $('pTpRow').hidden = !p.tp || r.bad; if (p.tp) $('pTpv').textContent = f(p.tp);
  const ok = r.lot > 0, unknown = Number.isNaN(r.one) || r.one == null;
  $('pLotRow').hidden = !ok; $('pLot').textContent = ok ? r.txt : '';
  $('pErr').textContent = r.bad ? `${r.buy ? '買い' : '売り'}の利確は、注文価格より${r.buy ? '上' : '下'}にしてください。` : unknown ? 'ドル円の価格を待っています。' : S.ui.risk > 0 && !ok ? `いちばん小さい${r.step}ロットでも、損切りで約${jp(r.one * r.step)}の損になり、許せる損を超えます。` : '';
  if (unknown) return;
  $('pInfo').textContent = (ok ? `損切りで約${jp(r.one * r.lot)}の損${r.gain1 ? `、利確で約${jp(r.gain1 * r.lot)}の利益（損1に対して${r.ratio.toFixed(1)}）` : ''}。` : S.ui.risk > 0 ? '' : '許せる損を入れると、ロットの目安が出ます。') + `1ロット＝${r.size.toLocaleString('ja-JP')}で計算した目安です。スプレッドや手数料は入っていません。証拠金が足りるかも含めて、MT5の画面で確かめてください。`;
}
if (window.SOLO) {
  const num = id => { const v = parseFloat($(id).value); return v > 0 ? v : undefined; };
  const put = () => { const sym = cells[active].cfg.symbol, p = { e: num('pE'), sl: num('pSl'), tp: num('pTp') }; (S.ui.plan ??= {})[sym] = p; if (!p.e && !p.sl && !p.tp) delete S.ui.plan[sym]; S.ui.risk = num('pRisk'); cells.forEach(c => c.drawObjects()); showPlan(); save(); };
  for (const id of ['pE', 'pSl', 'pTp', 'pRisk']) $(id).addEventListener('input', put);
  $('pClear').onclick = () => { for (const id of ['pE', 'pSl', 'pTp']) $(id).value = ''; put(); };
  $('pFix').onclick = () => {
    const sym = cells[active].cfg.symbol, v = num('pMt5'), now = watch[sym]?.p;
    if (!v) { delete gap[sym]; return showPlan(); }
    if (!now) return note('今の価格を待っています');
    if (Math.abs(v - now) > now * 0.02) return note('今の価格と離れすぎています。銘柄と数字を確かめてください');
    gap[sym] = { d: v - now, at: Date.now() }; $('pMt5').value = ''; showPlan();
  };
  document.querySelectorAll('[data-copy]').forEach(b => { b.onclick = () => copyText($(b.dataset.copy).textContent); });
}

// 数秒で消えるお知らせ。ボタンを1つ付けられる
function note(text, act, fn) {
  const t = el('div', text); t.append(' ');
  if (act) t.append(el('button', act, { onclick: e => { e.stopPropagation(); fn(); t.remove(); } }));
  t.onclick = () => t.remove(); $('toast').append(t); setTimeout(() => t.remove(), 8000);
  return t;
}
// ---- 指標の追加と一覧 ----
let dCell;
const useInds = (cell, inds) => { cell.cfg.inds = structuredClone(inds); delete cell.cfg.hs; cell.changed(); };
function openDialog(c) { dCell = c; $('dFind').value = ''; renderDialog(); $('dlg').showModal(); $('dFind').focus(); }
function renderDialog() {
  const inds = dCell.cfg.inds, q = $('dFind').value.trim().toLowerCase(), again = () => { dCell.changed(); renderDialog(); };
  const hit = Object.entries(DEFS).filter(([k, d]) => !q || `${d.name} ${d.words} ${k}`.toLowerCase().includes(q)), groups = {};
  for (const [k, d] of hit) (groups[d.g] ??= []).push(el('button', d.name, { className: 'pick', type: 'button', onclick: () => addInd(k) }));
  $('dPick').replaceChildren(...Object.entries(groups).flatMap(([g, bs]) => [el('h2', g), ...bs]), ...(hit.length ? [] : [el('p', '見つかりません。別の言葉で探してください。', { className: 'hint' })]));
  $('dList').replaceChildren(...inds.map((c, i) => {
    const name = DEFS[c.t].short(Ind.full(c).in), row = el('div', null, { className: 'item' + (c.off ? ' done' : '') });
    const move = d => { [inds[i], inds[i + d]] = [inds[i + d], inds[i]]; again(); };
    const u = icon('up', `${name} を上へ`, () => move(-1)), w = icon('down', `${name} を下へ`, () => move(1));
    u.disabled = !i; w.disabled = i === inds.length - 1;
    row.append(el('span', name), u, w, icon(c.off ? 'off' : 'eye', `${name} を${c.off ? '表示する' : '隠す'}`, () => { c.off ? delete c.off : (c.off = true); again(); }),
      icon('gear', `${name} の設定`, () => { $('dlg').close(); openSet(dCell, c); }), icon('del', `${name} を削除`, () => { dCell.remove(c); renderDialog(); }));
    return row;
  }), ...(inds.length ? [] : [el('p', 'まだ指標がありません。左から選ぶと追加されます。', { className: 'hint' })]));
  $('dTpl').replaceChildren(...[...TPL.map((t, i) => [t, 'b' + i]), ...S.ui.tpl.map((t, i) => [t, 'u' + i])].map(([t, v]) => el('option', t.name, { value: v })));
  $('dTplDel').disabled = !$('dTpl').value.startsWith('u');
  $('dAll').hidden = cells.length < 2;
}
function addInd(k) {
  const a = dCell.cfg.inds, c = { t: k, ...structuredClone(S.ui.defs[k] || {}) };
  // 移動平均線は、見分けられるよう1本ごとに色を変える
  if (k === 'ma' && !S.ui.defs[k]) c.pl = { v: { c: COLORS[a.length % COLORS.length] } };
  a.push(c); dCell.changed(); renderDialog();
}
$('dFind').oninput = renderDialog;
$('dClose').onclick = () => $('dlg').close();
const tplOf = v => (v[0] === 'u' ? S.ui.tpl : TPL)[+v.slice(1)];
$('dTpl').onchange = () => { $('dTplDel').disabled = !$('dTpl').value.startsWith('u'); };
$('dTplUse').onclick = () => {
  const old = dCell.cfg.inds, cell = dCell, t = tplOf($('dTpl').value);
  useInds(cell, t.inds); renderDialog(); note(`「${t.name}」に入れ替えました`, '元に戻す', () => { useInds(cell, old); renderDialog(); });
};
$('dTplSave').onclick = () => {
  const name = $('dTplName').value.trim();
  if (!name) return $('dTplName').focus();
  const t = { name, inds: structuredClone(dCell.cfg.inds) }, i = S.ui.tpl.findIndex(x => x.name === name);
  if (i < 0) S.ui.tpl.push(t); else S.ui.tpl[i] = t;
  save(); renderDialog(); $('dTpl').value = 'u' + (i < 0 ? S.ui.tpl.length - 1 : i); $('dTplDel').disabled = false; $('dTplName').value = ''; note(`「${name}」を保存しました`);
};
$('dTplDel').onclick = () => {
  const i = +$('dTpl').value.slice(1), [t] = S.ui.tpl.splice(i, 1);
  save(); renderDialog(); note(`テンプレート「${t.name}」を削除しました`, '元に戻す', () => { S.ui.tpl.splice(i, 0, t); save(); renderDialog(); });
};
$('dAll').onclick = () => { cells.forEach(c => { if (c !== dCell) useInds(c, dCell.cfg.inds); }); note('ほかの画面にも同じ指標を入れました'); };

// ---- 1つの指標の設定。変えるとすぐチャートに反映し、キャンセルで元に戻す ----
let set = null;
const field = (label, ...ctl) => { const r = el('div', null, { className: 'field' }); r.append(el('span', label), ...ctl); return r; };
const opts = (o, v, name, fn) => { const s = el('select', null, { ariaLabel: name, onchange: () => fn(s.value) }); s.append(...Object.entries(o).map(([k, n]) => el('option', n, { value: k }))); s.value = String(v); return s; };
const check = (v, name, fn) => el('input', null, { type: 'checkbox', checked: v, ariaLabel: name, onchange: e => fn(e.target.checked) });
const color = (v, name, fn) => el('input', null, { type: 'color', value: v, ariaLabel: name, title: name, oninput: e => fn(e.target.value) });
const number = (v, name, o, fn) => el('input', null, { type: 'number', value: v, ariaLabel: name, ...o, onchange: e => { const x = o.step === 1 ? Math.round(+e.target.value) : +e.target.value; if (e.target.value !== '' && x >= o.min && x <= o.max) fn(x); else e.target.value = v; } });
const range = (v, name, fn) => el('input', null, { type: 'range', min: 0, max: 100, step: 5, value: v, ariaLabel: name, title: name, oninput: e => fn(+e.target.value) });
const LS = { 0: '実線', 2: '破線', 1: '点線', 3: '長い破線', step: '階段', dot: '点だけ' }, SH = { label: 'ラベル（TradingView）', arrowUp: '上矢印', arrowDown: '下矢印', circle: '丸', square: '四角', none: '文字だけ' };
function openSet(cell, c) { set = { cell, c, was: structuredClone(c), tab: 'in' }; renderSet(); $('set').showModal(); }
function renderSet() {
  const { c, cell } = set, d = DEFS[c.t], f = Ind.full(c), live = () => { clearTimeout(set.timer); set.timer = setTimeout(() => cell.render(), 30); };
  const put = (g, k, q, v) => { ((c[g] ??= {})[k] ??= {})[q] = v; live(); };
  $('sTitle').textContent = d.name;
  for (const b of document.querySelectorAll('#set [role=tab]')) b.ariaSelected = b.dataset.tab === set.tab;
  let rows = [];
  if (set.tab === 'in') {
    rows = d.inputs.map(x => field(x.n, x.t === 'sel' ? opts(x.opts, f.in[x.k], x.n, v => { (c.in ??= {})[x.k] = v; live(); }) : number(f.in[x.k], x.n, { min: x.min, max: x.max, step: x.step }, v => { (c.in ??= {})[x.k] = v; f.in[x.k] = v; live(); renderSet(); })));
    if (d.at !== 'mark') rows.push(field('表示する場所', opts({ price: 'ローソク足の上', new: '下に別の欄', prev: '1つ上の指標と同じ欄' }, f.at, '表示する場所', v => { c.at = v; live(); })));
    if (d.note) rows.push(el('p', d.note, { className: 'hint' }));
  } else if (set.tab === 'st') {
    for (const p of d.plots) {
      const st = f.pl[p.k], w = (q, v) => put('pl', p.k, q, v), r = field(p.n, check(st.on, p.n + 'を表示', v => w('on', v)));
      if (p.cs) r.append(...p.cs.map(([n], j) => color(st.cs[j], `${p.n}：${n}`, v => { st.cs[j] = v; w('cs', [...st.cs]); }))); else r.append(color(st.c, p.n + 'の色', v => w('c', v)));
      if (st.c2) r.append(color(st.c2, p.n + 'の色（強い印）', v => w('c2', v)));
      if (p.t === 'mark') r.append(opts(SH, st.shape, p.n + 'の形', v => w('shape', v)), opts({ 1: '小', 2: '中', 3: '大' }, st.z, p.n + 'の大きさ', v => w('z', +v)), el('input', null, { value: st.txt, maxLength: 12, placeholder: '文字', ariaLabel: p.n + 'に付ける文字', oninput: e => w('txt', e.target.value) }));
      else { if (p.t === 'line') r.append(opts({ 1: '細い', 2: '普通', 3: '太い', 4: '極太' }, st.w, p.n + 'の太さ', v => w('w', +v)), opts(LS, st.s, p.n + 'の線の種類', v => w('s', v))); r.append(range(st.o, p.n + 'の濃さ', v => w('o', v))); }
      rows.push(r);
    }
    for (const l of d.levels || []) { const st = f.lv[l.k], w = (q, v) => put('lv', l.k, q, v); rows.push(field(l.n, check(st.on, l.n + 'を表示', v => w('on', v)), color(st.c, l.n + 'の色', v => w('c', v)), number(st.v, l.n + 'の値', { min: -1e6, max: 1e6, step: 'any' }, v => w('v', v)))); }
    for (const q of d.fills || []) { const st = f.fl[q.k], w = (k, v) => put('fl', q.k, k, v); rows.push(field(q.n, check(st.on, q.n + 'を表示', v => w('on', v)), color(st.c, q.n + (q.two ? 'の色（上昇）' : 'の色'), v => w('c', v)), ...(q.two ? [color(st.c2, q.n + 'の色（下降）', v => w('c2', v))] : []), range(st.o, q.n + 'の濃さ', v => w('o', v)))); }
    if (d.at !== 'mark') rows.push(field('価格軸に今の値を出す', check(f.lab, '価格軸に今の値を出す', v => { c.lab = v; live(); })));
  } else {
    rows = [el('p', '表示する時間足を選びます。', { className: 'hint' }), ...Object.entries(TFS).map(([k, n]) => field(n, check(!c.tfs || c.tfs.includes(k), n + 'で表示', v => {
      const a = Object.keys(TFS).filter(t => (t === k ? v : !c.tfs || c.tfs.includes(t)));
      if (a.length === Object.keys(TFS).length) delete c.tfs; else c.tfs = a;
      live();
    })))];
  }
  $('sBody').replaceChildren(...rows);
}
// 途中の変更を捨てて、開いたときの設定に戻す
function revertSet() { if (!set) return; const { cell, c, was } = set; clearTimeout(set.timer); for (const k of Object.keys(c)) delete c[k]; Object.assign(c, was); set = null; cell.render(); }
document.querySelectorAll('#set [role=tab]').forEach(b => { b.onclick = () => { set.tab = b.dataset.tab; renderSet(); }; });
$('sOk').onclick = () => { const { cell } = set; clearTimeout(set.timer); set = null; $('set').close(); cell.changed(); };
$('sNo').onclick = () => { revertSet(); $('set').close(); };
// Escで閉じたとき。閉じた合図は遅れて届くので、もう次の設定が開いていたら何もしない
$('set').onclose = () => { if (!$('set').open) revertSet(); };
$('sReset').onclick = () => { const { c } = set; for (const k of Object.keys(c)) if (!['t', 'off'].includes(k)) delete c[k]; renderSet(); set.cell.render(); };
$('sDef').onclick = () => { const { t, off, tfs, ...rest } = structuredClone(set.c); S.ui.defs[set.c.t] = rest; save(); note(`次から${DEFS[t].name}はこの設定で追加されます`); };

// ---- 描いた線の設定 ----
let lset = null;
const lineName = (sym, k, l) => NAME[k] + ' ' + (k === 'h' ? fmt(sym, l.p) : k === 'v' ? clock(l.a[0] + JST, '5m') : k === 'x' ? `「${l.txt.replace(/\s+/g, ' ').slice(0, 14)}${l.txt.length > 14 ? '…' : ''}」` : `${fmt(sym, l.a[1])} → ${fmt(sym, l.a[3])}`);
// fresh: 置いたばかりの文字。キャンセルしたら消す
function openLine(sym, k, l, fresh) { lset = { sym, k, l, fresh, was: structuredClone(l) }; renderLine(); $('line').showModal(); if (k === 'x') $('nBody').querySelector('textarea').focus(); }
function renderLine() {
  const { sym, k, l } = lset, w = (q, v) => { l[q] = v; redraw(); }, step = 10 ** -S.symbols[sym].digits;
  $('nTitle').textContent = NAME[k];
  $('nAll').textContent = `${S.symbols[sym].name}の${NAME[k]}を全部これにする`;
  const price = (n, v, fn) => field(n, number(v, n, { min: step, max: 1e7, step: 'any' }, x => { fn(+fmt(sym, x)); redraw(); }));
  const tick = (n, q, def) => field(n, check(l[q] ?? def, n, v => w(q, v)));
  const flag = (n, q) => field(n, check(!!l[q], n, v => { if (v) l[q] = true; else delete l[q]; redraw(); }));
  const ink = field('色', color(l.c, '色', v => w('c', v)));
  const pen = [field('太さ', opts({ 1: '細い', 2: '普通', 3: '太い', 4: '極太' }, l.w, '太さ', v => w('w', +v))), field('線の種類', opts({ 0: '実線', 2: '破線', 1: '点線', 3: '長い破線' }, l.s, '線の種類', v => w('s', v)))];
  const at = (n, j) => price(n, l.a[j], x => { l.a[j] = x; }), ends = () => [at('始点の価格', 1), at('終点の価格', 3)];
  const rows = {
    h: () => [ink, ...pen, price('価格', l.p, x => { l.p = x; })],
    t: () => [ink, ...pen, ...ends()],
    v: () => [ink, ...pen, tick('下に日時を出す', 'lb', true)],
    r: () => [ink, ...pen, field('中を塗る', check(l.bg, '中を塗る', v => w('bg', v)), color(l.bc, '塗りの色', v => w('bc', v)), range(l.bo, '塗りの濃さ', v => w('bo', v))), at('1つ目の角の価格', 1), at('2つ目の角の価格', 3)],
    p: () => [ink, ...pen, tick('真ん中の線', 'md'), field('間を塗る', check(l.bg, '間を塗る', v => w('bg', v)), color(l.bc, '塗りの色', v => w('bc', v)), range(l.bo, '塗りの濃さ', v => w('bo', v))), ...ends(),
      field('2本目までの幅', number(l.d, '2本目までの幅', { min: -1e7, max: 1e7, step: 'any' }, v => { const d = +fmt(sym, v); if (d) w('d', d); }))],
    w: () => [ink, ...pen, at('根元の価格', 1), at('先の価格', 3)],
    f: () => [...l.lv.map((q, j) => field(`水準 ${j + 1}`, check(q[2], `水準 ${j + 1}を表示`, v => { q[2] = v; redraw(); }), number(q[0], `水準 ${j + 1}の値`, { min: -20, max: 20, step: 'any' }, v => { q[0] = v; redraw(); }), color(q[1], `水準 ${j + 1}の色`, v => { q[1] = v; redraw(); }))),
      ...pen, field('間を塗る', check(l.bg, '間を塗る', v => w('bg', v)), range(l.bo, '塗りの濃さ', v => w('bo', v))), tick('価格も出す', 'pr'), field('始点と終点を結ぶ線', check(l.ln, '始点と終点を結ぶ線', v => w('ln', v)), color(l.c, '結ぶ線の色', v => w('c', v))), tick('0と1を逆にする', 'rv'), ...ends()],
    x: () => [el('textarea', null, { value: l.txt, rows: 3, maxLength: 300, placeholder: 'ここに文字を入力', ariaLabel: '文字', oninput: e => w('txt', e.target.value) }), ink, field('大きさ', number(l.z, '大きさ', { min: 8, max: 80, step: 1 }, v => w('z', v))), tick('太字', 'b'), field('背景を付ける', check(l.bg, '背景を付ける', v => w('bg', v)), color(l.bc, '背景の色', v => w('bc', v)))],
  }[k]();
  rows.push(flag('マウスで動かないように固定', 'k'));
  if (['t', 'r', 'f', 'p'].includes(k)) rows.push(flag('右にずっと伸ばす', 'x'));
  $('nBody').replaceChildren(...rows);
}
function revertLine() {
  if (!lset) return;
  const { l, was, fresh, sym, k } = lset, arr = listOf(sym, k); lset = null;
  if (fresh) arr.splice(arr.indexOf(l), 1); else { for (const q of Object.keys(l)) delete l[q]; Object.assign(l, was); }
  redraw();
}
$('nOk').onclick = () => {
  const { sym, k, l, fresh } = lset;
  if (k === 'x' && !l.txt.trim()) { if (fresh) { revertLine(); return $('line').close(); } return $('nBody').querySelector('textarea').focus(); }
  lset = null; $('line').close(); redraw(); save();
};
$('nNo').onclick = () => { revertLine(); $('line').close(); };
$('line').onclose = () => { if (!$('line').open) revertLine(); };
$('nDef').onclick = () => { const { k, l } = lset; (S.ui.line ??= {})[k] = styleOf(k, l); save(); note(`次から${NAME[k]}はこの設定で引かれます`); };
$('nAll').onclick = () => { const { sym, k, l } = lset; listOf(sym, k).filter(x => x !== l && (x.t ?? k) === k).forEach(x => Object.assign(x, styleOf(k, l))); lset.was = structuredClone(l); redraw(); save(); note(`${S.symbols[sym].name}の${NAME[k]}を全部そろえました`); };

// ---- チャートの色 ----
let lookWas = null; // 開いたときの色。[値] の形で持ち、閉じている間は null
const allLook = () => cells.forEach(c => { c.applyLook(); c.left.tick(); c.drawObjects(); });
function renderLook() {
  const k = look(), w = (q, v) => { S.ui.look = { ...look(), [q]: v }; allLook(); };
  $('lBody').replaceChildren(field('背景', color(k.bg, '背景の色', v => w('bg', v))), field('文字', color(k.text, '文字の色', v => w('text', v))),
    field('マス目', check(k.gridOn, 'マス目を表示', v => w('gridOn', v)), color(k.grid, 'マス目の色', v => w('grid', v))),
    field('陽線', color(k.up, '陽線の色', v => w('up', v)), color(k.wup, '陽線のヒゲの色', v => w('wup', v)), el('span', '本体・ヒゲ', { className: 'hint' })),
    field('陰線', color(k.down, '陰線の色', v => w('down', v)), color(k.wdown, '陰線のヒゲの色', v => w('wdown', v)), el('span', '本体・ヒゲ', { className: 'hint' })),
    field('現在値の線の色を決める', check(!!k.price, '現在値の線の色を決める', v => { w('price', v ? k.text : ''); renderLook(); }), ...(k.price ? [color(k.price, '現在値の線の色', v => w('price', v))] : [el('span', '足と同じ色', { className: 'hint' })])),
    field('足が確定するまでの残り時間', check(k.count !== false, '足が確定するまでの残り時間', v => w('count', v))),
    field('ライン・エリアの色', color(k.line, 'ライン・エリアの色', v => w('line', v))),
    field('陽線を中抜きにする', check(k.hollow, '陽線を中抜きにする', v => w('hollow', v))), field('対数目盛り', check(k.log, '対数目盛り', v => w('log', v))));
}
$('symBtn').onclick = openSyms; $('yOk').onclick = () => $('syms').close();
$('lookBtn').onclick = () => { lookWas = [S.ui.look]; renderLook(); $('look').showModal(); };
document.querySelectorAll('#look [data-look]').forEach(b => { b.onclick = () => { S.ui.look = { ...LOOKS[b.dataset.look] }; allLook(); renderLook(); }; });
const revertLook = () => { if (!lookWas) return; [S.ui.look] = lookWas; lookWas = null; allLook(); };
$('lOk').onclick = () => { lookWas = null; $('look').close(); save(); };
$('lNo').onclick = () => { revertLook(); $('look').close(); };
$('look').onclose = () => { if (!$('look').open) revertLook(); };
$('aAdd').onclick = () => { const v = parseFloat($('aPrice').value); if (!(v > 0)) return $('aPrice').focus(); addAlert(cells[active].cfg.symbol, v, $('aMemo').value); $('aPrice').value = $('aMemo').value = ''; };
$('nTest').onclick = () => { beep(); api('test-notify', {}).catch(fail); };
$('hookSave').onclick = async () => { try { S.webhook = (await api('webhook', { url: $('hook').value })).webhook; $('hook').value = ''; renderSide(); } catch (e) { fail(e); } };
$('layouts').onclick = e => { if (e.target.dataset.n) { layout(+e.target.dataset.n); save(); } };

(async () => {
  try {
    S = await api('state'); seen = S.seq;
    // 開き直す前の古いサーバーは、3分と2時間を出せない
    for (const k of ['3m', '2h']) if (!S.tfs?.includes(k)) delete TFS[k];
    const mk = (symbol, tf) => ({ symbol, tf, inds: structuredClone(TPL[1].inds) });
    // スマホの画面の設定は別に覚える。最初はパソコンの構成を写す
    if (PHONE && S.phone !== undefined) {
      slot = 'phone';
      if (S.phone) S.ui = S.phone;
      else if (S.ui) { S.ui.n = 1; for (const c of S.ui.cells) { delete c.hs; delete c.fold; } }
    }
    S.ui ??= { n: 1, cells: [mk('XAUUSD', '15m'), mk('XAUUSD', '1h'), mk('BTCUSD', '1h'), mk('USDJPY', '1h')] };
    S.ui.tpl ??= []; S.ui.defs ??= {};
    // 以前の版で引いた線は、価格や座標だけの形で保存されている
    for (const d of Object.values(S.drawings)) { d.h = d.h.map(x => (typeof x === 'number' ? { ...LINE.h, p: x } : x)); d.t = d.t.map(x => (Array.isArray(x) ? { ...LINE.t, a: x } : x)); }
    // 以前の版で保存した指標も、そのまま使える形に直す
    for (const c of [...S.ui.cells, ...S.ui.tpl]) c.inds = c.inds.map(Ind.norm).filter(Boolean);
    for (const k of Object.keys(S.drawings)) synced[k] = pack(k);
    buildWatch(); layout(S.ui.n); poll();
    // 秒の変わり目に合わせて数える
    const tick = () => { cells.forEach(c => c.left.tick()); setTimeout(tick, 1000 - Date.now() % 1000 + 5); }; tick();
  } catch (e) { fail(e); }
})();
