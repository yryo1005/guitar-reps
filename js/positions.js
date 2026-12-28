/**
 * コラム「スケールのポジション」：メジャー・ナチュラルマイナー・ペンタトニックの5つのポジションを，
 * 好きなキーで指板に描く．単独のページ（#/positions）と，練習画面の上に重ねる表示の両方で使う．
 */
import { OPEN, CHORD_ROOT, N_JA } from './music.js';
import { S } from './store.js';
import { fretboard } from './fretboard.js';
import { spellTone } from './assist.js';
import { esc } from './ui.js';

/** 扱うスケール．pent はそのスケールの土台になるペンタトニック． */
export const COL_SCALES = {
  major: { name: 'メジャー', full: 'メジャー・スケール', steps: [0, 2, 4, 5, 7, 9, 11], degs: ['R', '2', '3', '4', '5', '6', '7'], pent: 'pmaj', shapes: ['E', 'D', 'C', 'A', 'G'] },
  minor: { name: 'マイナー', full: 'ナチュラル・マイナー・スケール', steps: [0, 2, 3, 5, 7, 8, 10], degs: ['R', '2', '♭3', '4', '5', '♭6', '♭7'], pent: 'pmin', shapes: ['Em', 'Dm', 'Cm', 'Am', 'Gm'] },
  pmaj: { name: 'メジャー・ペンタ', full: 'メジャー・ペンタトニック・スケール', steps: [0, 2, 4, 7, 9], degs: ['R', '2', '3', '5', '6'], shapes: ['E', 'D', 'C', 'A', 'G'] },
  pmin: { name: 'マイナー・ペンタ', full: 'マイナー・ペンタトニック・スケール', steps: [0, 3, 5, 7, 10], degs: ['R', '♭3', '4', '5', '♭7'], shapes: ['Em', 'Dm', 'Cm', 'Am', 'Gm'] }
};

/** 表示の状態（スケール，キー，ラベル）． */
const view = { t: 'pmin', k: 9, label: 'deg' };

/**
 * 6弦（開放 E）でキーのルートが来る最も低いフレット．
 * @param {number} pc キーのピッチクラス
 * @returns {number} フレット（0〜11）
 */
function rootFret6(pc) {
  return (pc - 4 + 12) % 12;
}

/**
 * ペンタトニックの k 番目のポジション（ボックス）を作る．6弦のスケール音の k 番目から始め，
 * 低い弦から順に1本につき2音ずつ，音の高さの順に置いていく．
 * @param {number} pc キーのピッチクラス
 * @param {number[]} steps ペンタトニックの半音数（5音）
 * @param {number} k ポジションの番号（0〜4．0 は6弦のルートから始まる形）
 * @returns {{s:number, f:number, m:number}[]} 12音の位置（m は MIDI ノート番号）
 */
export function pentBox(pc, steps, k) {
  const pcs = steps.map(x => (pc + x) % 12);
  const notes = [];
  for (let m = OPEN[6] + rootFret6(pc) + steps[k]; notes.length < 12; m++) if (pcs.includes(m % 12)) notes.push(m);
  let pts = notes.map((m, i) => { const s = 6 - Math.floor(i / 2); return { s, f: m - OPEN[s], m }; });
  const lo = Math.min(...pts.map(p => p.f));
  const shift = lo < 0 ? 12 : lo >= 12 ? -12 : 0;
  if (shift) pts = pts.map(p => ({ s: p.s, f: p.f + shift, m: p.m + shift }));
  return pts;
}

/**
 * ペンタトニックのポジションに残りの2音を足して，7音のスケールのポジションを作る．
 * 足す音は，そのポジションのフレットの範囲に入る弦に置く（範囲に入らない内側の音だけ，1フレットはみ出して置く）．
 * @param {{s:number, f:number, m:number}[]} box ペンタトニックのポジション
 * @param {number} pc キーのピッチクラス
 * @param {number[]} extra 足す音の半音数（2つ）
 * @returns {{s:number, f:number, m:number, add?:boolean}[]} 位置の配列（足した音は add が true）
 */
export function fillScale(box, pc, extra) {
  const lo = Math.min(...box.map(p => p.f));
  const hi = Math.max(...box.map(p => p.f));
  const mLo = Math.min(...box.map(p => p.m));
  const mHi = Math.max(...box.map(p => p.m));
  const want = extra.map(x => (pc + x) % 12);
  const cands = new Map();
  for (let s = 1; s <= 6; s++) {
    for (let f = Math.max(0, lo - 1); f <= hi + 1; f++) {
      const m = OPEN[s] + f;
      if (!want.includes(m % 12)) continue;
      const own = box.filter(p => p.s === s).map(p => p.f);
      const out = f < lo || f > hi;
      const cost = (out ? 100 : 0) + Math.min(...own.map(x => Math.abs(x - f)));
      if (!cands.has(m)) cands.set(m, []);
      cands.get(m).push({ s, f, m, add: true, out, cost });
    }
  }
  const added = [];
  for (const [m, list] of cands) {
    const best = list.sort((a, b) => a.cost - b.cost)[0];
    if (best.out && (m < mLo || m > mHi)) continue;     // 外側の音ははみ出してまで足さない
    added.push({ s: best.s, f: best.f, m, add: true });
  }
  return [...box, ...added];
}

/**
 * スケールの5つのポジションを作る．
 * @param {string} t スケールの種類（COL_SCALES のキー）
 * @param {number} pc キーのピッチクラス
 * @returns {{no:number, shape:string, lo:number, hi:number, pts:object[]}[]} ポジションの配列
 */
export function scalePositions(t, pc) {
  const sc = COL_SCALES[t];
  const pent = sc.pent ? COL_SCALES[sc.pent] : sc;
  const extra = sc.steps.filter(x => !pent.steps.includes(x));
  return [0, 1, 2, 3, 4].map(k => {
    const box = pentBox(pc, pent.steps, k);
    const pts = extra.length ? fillScale(box, pc, extra) : box;
    const fs = pts.map(p => p.f);
    return { no: k + 1, shape: sc.shapes[k], lo: Math.min(...fs), hi: Math.max(...fs), pts };
  });
}

/**
 * 位置に付けるマークを作る．
 * @param {{s:number, f:number, m:number, add?:boolean}} p 位置
 * @param {string} t スケールの種類
 * @param {number} pc キーのピッチクラス
 * @param {boolean} [small] 小さく描くなら true
 * @returns {object} fretboard() のマーク
 */
function markOf(p, t, pc, small) {
  const sc = COL_SCALES[t];
  const semi = ((p.m - pc) % 12 + 12) % 12;
  const i = sc.steps.indexOf(semi);
  const deg = sc.degs[i];
  const label = small ? (deg === 'R' ? 'R' : null)
    : view.label === 'deg' ? deg : view.label === 'name' ? spellTone(pc, semi, deg) : null;
  return { s: p.s, f: p.f, cls: deg === 'R' ? 'root' : p.add ? 'tone add' : 'tone', label, small };
}

/**
 * キーの名前（ドレミ表記の設定ならドレミ）．
 * @param {number} pc ピッチクラス
 * @returns {string} 名前
 */
function keyName(pc) {
  return S().naming === 'ja' ? N_JA[pc] : CHORD_ROOT[pc];
}

/**
 * スケールごとの短い解説．
 * @param {string} t スケールの種類
 * @returns {string} HTML 文字列
 */
function introOf(t) {
  const common = '5つのポジションは，となり同士が同じ音を共有しながら指板全体をつないでいる．ポジション5の次は，12フレット上のポジション1に戻る．';
  const caged = t === 'major' || t === 'pmaj'
    ? 'ポジション名の E・D・C・A・G は，その位置で押さえられるメジャーコードのフォーム（CAGED）を表す．'
    : 'ポジション名の Em・Dm・Cm・Am・Gm は，その位置で押さえられるマイナーコードのフォームを表す．';
  const body = {
    pmin: 'どのポジションも<b>各弦2音</b>．ポジション1（6弦のルートから始まる形）が最もよく使われ，ブルースやロックのソロの基本になる．',
    pmaj: 'どのポジションも<b>各弦2音</b>．音の並びはマイナー・ペンタの形と同じで，ルートの位置だけが違う（短3度下のマイナー・ペンタと同じ5音）．',
    major: '<b>メジャー・ペンタの形に 4 と 7 を足した形</b>である．枠の付いた丸が足した2音．半音でぶつかる 3-4，7-R の場所を意識すると覚えやすい．',
    minor: '<b>マイナー・ペンタの形に 2 と ♭6 を足した形</b>である．枠の付いた丸が足した2音．同じ音を使う平行調のメジャー（短3度上のキー）と形は共通で，ルートの位置だけが違う．'
  }[t];
  return `<p>${body}</p><p>${common}${caged}</p>`;
}

/**
 * コラムの中身を作る．
 * @returns {string} HTML 文字列
 */
export function positionsHtml() {
  const { t, k } = view;
  const sc = COL_SCALES[t];
  const ps = scalePositions(t, k);
  const maxF = Math.max(15, ...ps.map(p => p.hi));
  const all = [];
  for (const p of ps) for (const q of p.pts) if (!all.some(x => x.s === q.s && x.f === q.f)) all.push(q);
  const tabs = Object.keys(COL_SCALES).map(id =>
    `<button class="${id === t ? 'on' : ''}" data-act="pos-t" data-v="${id}">${esc(COL_SCALES[id].name)}</button>`).join('');
  const keys = [...Array(12).keys()].map(pc =>
    `<button class="${pc === k ? 'on' : ''}" data-act="pos-k" data-v="${pc}">${esc(keyName(pc))}</button>`).join('');
  const labs = [['deg', '度数'], ['name', '音名'], ['none', 'なし']].map(([id, n]) =>
    `<button class="${id === view.label ? 'on' : ''}" data-act="pos-l" data-v="${id}">${n}</button>`).join('');
  const boards = ps.map(p => {
    const lo = Math.max(0, p.lo - 1), hi = p.hi + 1;
    const marks = p.pts.map(q => markOf(q, t, k));
    return `<div class="pos"><h3>ポジション${p.no}<span>${esc(p.shape)} フォーム・${p.lo === 0 ? '開放' : p.lo + 'F'}〜${p.hi}F</span></h3>
      <div class="fbwrap">${fretboard({ marks, min: lo, max: hi, allStrings: true, mark2: true })}</div></div>`;
  }).join('');
  const legend = t === 'major' || t === 'minor'
    ? '<span><i class="lg root"></i>ルート</span><span><i class="lg tone"></i>ペンタの音</span><span><i class="lg add"></i>足した2音</span>'
    : '<span><i class="lg root"></i>ルート</span><span><i class="lg tone"></i>スケールの音</span>';
  const legend2 = `${legend}<span><i class="lg s2"></i>2弦</span>`;
  return `
    <div class="poscol">
      <div class="seg postabs">${tabs}</div>
      <div class="seg poskeys">${keys}</div>
      <div class="poslab"><span class="muted">表示</span><div class="seg">${labs}</div></div>
      <h2>${esc(keyName(k))} ${esc(sc.full)}</h2>
      <div class="posintro">${introOf(t)}</div>
      <div class="fbwrap posall">${fretboard({ marks: all.map(q => markOf(q, t, k, true)), min: 0, max: maxF, allStrings: true })}</div>
      <div class="figcap">指板全体（0〜${maxF}F）．下の5つのポジションを並べると，この図になる．</div>
      <div class="poslegend">${legend2}</div>
      ${boards}
    </div>`;
}

/**
 * 表示するスケールとキーを決める．
 * @param {{t?:string, k?:number}} [o] スケールの種類とキー（省略した項目は前回のまま）
 * @returns {void}
 */
export function setPositionsView(o = {}) {
  if (o.t && COL_SCALES[o.t]) view.t = o.t;
  if (o.k != null && o.k >= 0 && o.k < 12) view.k = o.k;
}

/**
 * コラムの操作（スケール・キー・表示の切り替え）を処理する．
 * @param {Event} e クリックイベント
 * @param {HTMLElement} box コラムを描いている要素
 * @returns {boolean} 処理したら true
 */
export function handlePositionsClick(e, box) {
  const b = e.target.closest('[data-act^="pos-"]');
  if (!b) return false;
  const a = b.dataset.act;
  if (a === 'pos-t') view.t = b.dataset.v;
  else if (a === 'pos-k') view.k = +b.dataset.v;
  else if (a === 'pos-l') view.label = b.dataset.v;
  box.innerHTML = positionsHtml();
  return true;
}

/**
 * 単独のページとして描く（#/positions?t=major&k=0）．
 * @param {HTMLElement} el 描画先
 * @param {URLSearchParams} params クエリ
 * @returns {void}
 */
export function renderPositions(el, params) {
  setPositionsView({ t: params.get('t'), k: params.has('k') ? +params.get('k') : null });
  el.innerHTML = `<div class="qtop"><a class="quit" href="#/" data-act="pos-back">← もどる</a><b class="postitle">スケールのポジション</b></div><div class="posbox">${positionsHtml()}</div>`;
}

/**
 * 練習画面の上に重ねて開く．閉じると練習画面に戻る．
 * @param {{t?:string, k?:number}} [o] 最初に表示するスケールとキー
 * @returns {void}
 */
export function openPositionsOverlay(o) {
  closePositionsOverlay();
  setPositionsView(o);
  const ov = document.createElement('div');
  ov.className = 'posov';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-label', 'スケールのポジション');
  ov.innerHTML = `<div class="posovin"><div class="qtop"><b class="postitle">スケールのポジション</b><button class="quit" data-act="pos-close" aria-label="閉じる">✕ 閉じる</button></div><div class="posbox">${positionsHtml()}</div></div>`;
  ov.addEventListener('click', e => {
    if (e.target.closest('[data-act="pos-close"]') || e.target === ov) { closePositionsOverlay(); return; }
    handlePositionsClick(e, ov.querySelector('.posbox'));
  });
  document.body.appendChild(ov);
  document.body.classList.add('noscroll');
}

/**
 * 重ねて開いたコラムを閉じる．
 * @returns {void}
 */
export function closePositionsOverlay() {
  const ov = document.querySelector('.posov');
  if (ov) ov.remove();
  document.body.classList.remove('noscroll');
}
