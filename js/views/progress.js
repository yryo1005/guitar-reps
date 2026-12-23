/**
 * 進捗画面：連続日数，日別グラフ，指板ヒートマップ，度数別・コード別の正答率，
 * リズムのズレ推移，最近のラウンド．
 */
import { IV, IV_ORDER, CHORD_TYPES, FORM_TYPES, DEG, pcOf } from '../music.js';
import { state, dkey } from '../store.js';
import { QUIZ_MODE_IDS } from '../store.js';
import { fretboard } from '../fretboard.js';
import { positions } from '../modes/fret.js';
import { modeName } from '../modes/index.js';
import { lagText, sessionLabel } from '../rhythm.js';
import { esc, pct, accColor, sumTable, streak, noteShort, noteName, fretLabel, seg, bars } from '../ui.js';

/** 画面内の切り替え状態（日数，度数の集計元，コードの集計元）． */
const pv = { days: 14, iv: 'all', chord: 'chord' };

/**
 * 進捗画面のクリック（表示の切り替え）を処理する．
 * @param {MouseEvent} e クリックイベント
 * @param {HTMLElement} el 描画先の要素
 * @returns {boolean} 処理した場合 true
 */
export function handleProgressClick(e, el) {
  const b = e.target.closest('[data-act="pv"]');
  if (!b) return false;
  const k = b.dataset.k;
  pv[k] = k === 'days' ? +b.dataset.v : b.dataset.v;
  renderProgress(el);
  return true;
}

/**
 * 複数の統計をまとめる．
 * @param {Array<{a:number,c:number}|undefined>} list 統計の配列
 * @returns {{a:number,c:number}|null} 合計（回答なしは null）
 */
function merge(list) {
  let a = 0, c = 0;
  for (const st of list) if (st) { a += st.a; c += st.c; }
  return a ? { a, c } : null;
}

/**
 * 上部の集計（連続日数，総回答数，総正答率）．
 * @returns {string} HTML 文字列
 */
function summary() {
  let a = 0, c = 0;
  for (const id of QUIZ_MODE_IDS) { const t = sumTable(state.stats[id] || {}); a += t.a; c += t.c; }
  for (const r of state.rhythm) { a += r.n; c += r.perfect + r.good; }
  return `<div class="stats3">
    <div class="stat"><b>${streak()}<span class="fire">🔥</span></b><small>連続日数</small></div>
    <div class="stat"><b>${a}</b><small>総レップ数</small></div>
    <div class="stat"><b>${a ? pct(c / a) : '—'}</b><small>総正答率</small></div>
  </div>`;
}

/**
 * 日別の回答数グラフ（棒の高さ＝回答数，色＝正答率）．
 * @returns {string} HTML 文字列
 */
function dailyChart() {
  const days = [];
  const d = new Date();
  d.setDate(d.getDate() - (pv.days - 1));
  for (let i = 0; i < pv.days; i++) {
    days.push({ day: d.getDate(), k: dkey(d), v: state.days[dkey(d)] || { a: 0, c: 0 } });
    d.setDate(d.getDate() + 1);
  }
  const mx = Math.max(10, ...days.map(x => x.v.a));
  const dense = pv.days > 14;
  const cols = days.map((x, i) => {
    const tip = `${x.k}：${x.v.a}回${x.v.a ? '・正答率' + pct(x.v.c / x.v.a) : ''}`;
    const showDay = !dense || i % 3 === 0 || i === days.length - 1;
    return `<div class="col" title="${tip}"><em>${!dense && x.v.a ? x.v.a : ''}</em>
      <i style="height:${x.v.a / mx * 80}%;background:${x.v.a ? accColor(x.v.c / x.v.a) : 'var(--card2)'}"></i>
      <span>${showDay ? x.day : ''}</span></div>`;
  }).join('');
  return `<div class="h2row"><h2>日別のレップ数</h2>${seg('pv', 'days', [[14, '14日'], [30, '30日']], pv.days)}</div>
    <div class="card"><div class="chart${dense ? ' dense' : ''}">${cols}</div>
    <div class="legend">棒の高さ＝回答数，色＝正答率（赤→緑）</div></div>`;
}

/**
 * 指板ヒートマップと苦手ポジション TOP5（音名当ての成績）．
 * @returns {string} HTML 文字列
 */
function heatmap() {
  const marks = positions().map(p => {
    const st = state.stats.note[p.s + '-' + p.f];
    if (st && st.a) return { s: p.s, f: p.f, cls: 'heat', fill: accColor(st.c / st.a), label: noteShort(pcOf(p.s, p.f)) };
    return { s: p.s, f: p.f, cls: 'ghost', label: null };
  });
  let h = `<h2>指板マップ（音名当て）</h2><div class="fbwrap">${fretboard({ marks })}</div>
    <div class="legend"><span><i style="background:${accColor(0)}"></i>苦手</span><span><i style="background:${accColor(0.5)}"></i>まあまあ</span><span><i style="background:${accColor(1)}"></i>得意</span><span><i class="ring"></i>未出題</span></div>`;
  const weak = Object.entries(state.stats.note).filter(([, st]) => st.a >= 2)
    .map(([k, st]) => { const [s, f] = k.split('-').map(Number); return { s, f, st, a: st.c / st.a }; })
    .sort((x, y) => x.a - y.a || y.st.t / y.st.a - x.st.t / x.st.a).slice(0, 5);
  if (weak.length) {
    h += `<h2>苦手ポジション TOP5</h2><div class="card"><ul class="list">${weak.map(w =>
      `<li><span>${w.s}弦 ${fretLabel(w.f)}（${esc(noteName(pcOf(w.s, w.f)))}）</span><span style="color:${accColor(w.a)}">${pct(w.a)}・${(w.st.t / w.st.a / 1000).toFixed(1)}秒</span></li>`).join('')}</ul></div>`;
  }
  return h;
}

/**
 * 位置探しの音名別正答率．
 * @returns {string} HTML 文字列
 */
function findByNote() {
  const rows = [...Array(12).keys()].map(pc => ({
    label: noteShort(pc),
    st: merge(Object.entries(state.stats.find).filter(([k]) => +k.split('-')[1] === pc).map(([, st]) => st))
  }));
  return `<h2>位置探し（音名別）</h2><div class="card">${bars(rows)}</div>`;
}

/**
 * 度数別の正答率（集計元のモードを切り替えられる）．
 * @returns {string} HTML 文字列
 */
function intervals() {
  const src = { all: ['interval', 'interval-find', 'ear'], interval: ['interval'], 'interval-find': ['interval-find'], ear: ['ear'] }[pv.iv];
  const rows = IV_ORDER.map(i => ({ label: IV[i].k, st: merge(src.map(m => state.stats[m][String(i)])) }));
  return `<div class="h2row"><h2>度数別</h2>${seg('pv', 'iv', [['all', 'すべて'], ['interval', '当て'], ['interval-find', '位置'], ['ear', '耳']], pv.iv)}</div>
    <div class="card">${bars(rows)}</div>`;
}

/**
 * コード別（コードの種類別，またはフォーム内の度数別）の正答率．
 * @returns {string} HTML 文字列
 */
function chords() {
  let rows;
  if (pv.chord === 'chord') {
    rows = FORM_TYPES.map(t => ({ label: 'X' + CHORD_TYPES[t].sym, st: state.stats.chord[t] }));
  } else if (pv.chord === 'chord-tones') {
    const t = state.stats['chord-tones'];
    rows = Object.keys(CHORD_TYPES).map(k => ({ label: 'X' + CHORD_TYPES[k].sym, st: merge([t[k + '|n'], t[k + '|d']]) }));
  } else {
    rows = [0, 3, 4, 6, 7, 10, 11].map(s => ({ label: DEG[s], st: state.stats['chord-degree'][DEG[s]] }));
  }
  return `<div class="h2row"><h2>コード別</h2>${seg('pv', 'chord', [['chord', 'コード名'], ['chord-tones', '構成音'], ['chord-degree', 'フォーム度数']], pv.chord)}</div>
    <div class="card">${bars(rows)}</div>`;
}

/**
 * リズムのズレの推移（直近20セッション）と，BPM帯別の集計表．
 * @returns {string} HTML 文字列
 */
function rhythmTrend() {
  const ss = state.rhythm.slice(-20);
  if (!ss.length) return '<h2>リズムのズレ推移</h2><div class="card muted">まだ記録がない．リズム練習をすると表示される．</div>';
  return `<h2>リズムのズレ推移</h2><div class="card">${trendSvg(ss)}
    <div class="legend">点＝平均ズレ，縦線＝ばらつき（±標準偏差）．上＝もたり，下＝走り．点の下の数字は BPM（可変＝テンポが変わるドリル）</div>
    ${bpmTable()}</div>`;
}

/**
 * セッションごとの平均ズレとばらつきを描く SVG（ホバーで詳細を表示）．
 * @param {object[]} ss セッションの配列（古い順）
 * @returns {string} SVG の文字列
 */
function trendSvg(ss) {
  const W = 340, H = 170, top = 14, bot = 30, left = 34;
  const lim = Math.min(150, Math.max(40, ...ss.map(s => Math.abs(s.mean) + s.sd)));
  const ph = H - top - bot;
  const y = v => top + ph / 2 - Math.max(-lim, Math.min(lim, v)) / lim * (ph / 2);
  const step = (W - left - 6) / Math.max(ss.length, 1);
  let g = `<svg class="tchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="リズムのズレ推移">`;
  for (const v of [lim, lim / 2, 0, -lim / 2, -lim]) {
    g += `<line class="${v === 0 ? 'zero' : 'gl'}" x1="${left}" x2="${W - 4}" y1="${y(v)}" y2="${y(v)}"/>`;
    g += `<text class="ax" x="${left - 4}" y="${y(v) + 3}" text-anchor="end">${v > 0 ? '+' : ''}${Math.round(v)}</text>`;
  }
  ss.forEach((s, i) => {
    const x = left + step * (i + 0.5);
    const tip = `${s.date}　${sessionLabel(s)}\n平均 ${lagText(s.mean)}・ばらつき ${Math.round(s.sd)}ms\nPerfect ${s.perfect} / Good ${s.good} / Miss ${s.miss}`;
    g += `<line class="whisk" x1="${x}" x2="${x}" y1="${y(s.mean + s.sd)}" y2="${y(s.mean - s.sd)}"/>`;
    g += `<circle class="pt" cx="${x}" cy="${y(s.mean)}" r="4.5"/>`;
    g += `<text class="ax" x="${x}" y="${H - bot + 14}" text-anchor="middle">${s.drill ? '可変' : s.bpm}</text>`;
    g += `<rect class="hov" x="${x - step / 2}" y="0" width="${step}" height="${H}"><title>${esc(tip)}</title></rect>`;
  });
  return g + '</svg>';
}

/**
 * BPM帯の集計に使う単位を列挙する．ドリルの記録は問題ごとに分け，それぞれの BPM で数える．
 * @returns {{bpm:number, n:number, mean:number, sd:number, perfect:number, good:number}[]} 集計単位の配列
 */
function bpmUnits() {
  return state.rhythm.flatMap(r => (Array.isArray(r.segs) ? r.segs : [r]));
}

/**
 * BPM帯（10刻み）ごとの集計表を作る（回数はドリルの問題を1回と数える）．
 * @returns {string} HTML 文字列
 */
function bpmTable() {
  const groups = {};
  for (const s of bpmUnits()) {
    const b = Math.floor(s.bpm / 10) * 10;
    (groups[b] = groups[b] || []).push(s);
  }
  const rows = Object.keys(groups).map(Number).sort((a, b) => a - b).map(b => {
    const g = groups[b];
    const n = g.reduce((x, s) => x + s.n, 0);
    const mean = g.reduce((x, s) => x + s.mean * s.n, 0) / n;
    const sd = g.reduce((x, s) => x + s.sd * s.n, 0) / n;
    const ok = g.reduce((x, s) => x + s.perfect + s.good, 0) / n;
    return `<tr><td>${b}〜${b + 9}</td><td>${g.length}</td><td>${esc(lagText(mean))}</td><td>${Math.round(sd)}ms</td><td>${pct(ok)}</td></tr>`;
  }).join('');
  return `<table class="tbl"><thead><tr><th>BPM</th><th>回数</th><th>平均ズレ</th><th>ばらつき</th><th>P+G</th></tr></thead><tbody>${rows}</tbody></table>`;
}

/**
 * 最近のラウンド履歴（8件）．
 * @returns {string} HTML 文字列
 */
function recentRounds() {
  const rec = state.rounds.slice(-8).reverse();
  if (!rec.length) return '';
  const note = rec.some(r => r.assist) ? '<div class="legend">🔰＝初心者サポート（幹音のみ・目印）を使ったラウンド</div>' : '';
  return `<h2>最近のラウンド</h2><div class="card"><ul class="list">${rec.map(r =>
    `<li><span>${r.date.slice(5)}　${esc(modeName(r.mode))}${r.assist ? ` <span class="tag" title="${esc(r.assist)}">🔰</span>` : ''}</span><span style="color:${accColor(r.c / r.n)}">${r.c}/${r.n}（${pct(r.c / r.n)}）${typeof r.sc === 'number' ? `<small class="hsc">${r.sc}点</small>` : ''}</span></li>`).join('')}</ul>${note}</div>`;
}

/**
 * 進捗画面を描画する．
 * @param {HTMLElement} el 描画先の要素
 * @returns {void}
 */
export function renderProgress(el) {
  el.innerHTML = summary() + dailyChart() + heatmap() + findByNote() + intervals() + chords() + rhythmTrend() + recentRounds();
}
