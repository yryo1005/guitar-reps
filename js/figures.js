/**
 * 解説に添える図（SVG 文字列）：半音の帯と，指板上の音程の形．
 */
import { IV, CHORD_TYPES } from './music.js';
import { esc } from './ui.js';

/** メジャー・スケールの音の半音数（R から1オクターブ上まで）．長・完全の度数に当たる． */
const MAJOR_SEMIS = [0, 2, 4, 5, 7, 9, 11, 12];

/**
 * 半音数の度数表記（帯の上段のラベル）．
 * @param {number} semi 半音数（0〜12）
 * @returns {string} 'R'，'M3'，'8' など
 */
function semiLabel(semi) {
  if (semi === 0) return 'R';
  return IV[semi % 12].k;
}

/**
 * 半音の帯の図を作る．R から1オクターブ上までの13マスを並べ，メジャー・スケールの音（長・完全）を明るく描く．
 * @param {object} opts 描画オプション
 * @param {Object<number,string>} [opts.marks] 半音数 → 印のクラス（'root'，'ok'，'ng'，'tone'）
 * @param {string[]} [opts.top] 上段のラベル（13個．省略時は度数表記）
 * @param {string[]} [opts.bottom] 下段のラベル（13個．省略時は半音数）
 * @param {number[]} [opts.span] 括弧で結ぶ2つの半音数（[0, 7] など）
 * @param {string} [opts.caption] 図の下の説明
 * @param {string} [opts.head] 図の上の見出し（省略時は長・短の見分け方）
 * @param {boolean} [opts.play] マスを押すと R からその音程を鳴らせるようにするなら true（R のマスを除く）
 * @returns {string} HTML 文字列
 */
export function semitoneStrip(opts = {}) {
  const W = 360, pad = 6, n = 13;
  const cw = (W - pad * 2) / n;
  const marks = opts.marks || {};
  const top = opts.top || [...Array(n).keys()].map(semiLabel);
  const bottom = opts.bottom || [...Array(n).keys()].map(String);
  const span = opts.span;
  const H = span ? 92 : 72;
  let g = `<svg class="fig strip" viewBox="0 0 ${W} ${H}" role="img" aria-label="半音の帯">`;
  for (let i = 0; i < n; i++) {
    const x = pad + i * cw;
    const sc = MAJOR_SEMIS.includes(i) ? 'sc' : 'off';
    const mk = marks[i] ? ' ' + marks[i] : '';
    if (opts.play && i > 0) g += `<g class="snd" data-snd="seq:${i}" role="button" aria-label="${esc(top[i])} を鳴らす">`;
    g += `<rect class="cell ${sc}${mk}" x="${x + 1}" y="16" width="${cw - 2}" height="30" rx="5"/>`;
    g += `<text class="cl${mk}" x="${x + cw / 2}" y="35">${esc(top[i])}</text>`;
    if (opts.play && i > 0) g += '</g>';
    g += `<text class="cb" x="${x + cw / 2}" y="60">${esc(bottom[i])}</text>`;
  }
  const head = opts.head || '明るい枠＝メジャー・スケールの音（長・完全）．その半音下が短・減';
  g += `<text class="ch" x="${pad}" y="10">${esc(head)}</text>`;
  if (span) g += spanBracket(span, pad, cw);
  g += '</svg>';
  const cap = opts.caption ? `<div class="figcap">${esc(opts.caption)}</div>` : '';
  return `<div class="figwrap">${g}${cap}</div>`;
}

/**
 * 半音の帯の下に，2つのマスを結ぶ括弧と半音数を描く．
 * @param {number[]} span 結ぶ2つの半音数
 * @param {number} pad 左余白
 * @param {number} cw マスの幅
 * @returns {string} SVG 要素の文字列
 */
function spanBracket(span, pad, cw) {
  const [a, b] = span;
  const x0 = pad + a * cw + cw / 2;
  const x1 = pad + b * cw + cw / 2;
  return `<path class="br" d="M${x0} 68 V74 H${x1} V68"/>` +
    `<text class="bt" x="${(x0 + x1) / 2}" y="87">半音${Math.abs(b - a)}個</text>`;
}

/**
 * 音程の覚えやすい指板の形を求める．1本高い弦へ移ると半音5個（完全4度）上がる関係から，
 * k 本高い弦でのフレットの差は「半音数 − 5k」になる（3弦→2弦をまたがない場合）．
 * @param {number} iv 音程（0〜11．0 は1オクターブ）
 * @returns {{k:number, df:number}[]} 形の配列（k：何本高い弦か，df：フレットの差．最大3つ）
 */
export function intervalShapes(iv) {
  const semis = iv === 0 ? 12 : iv;
  const out = [];
  for (let k = 0; k <= 2; k++) {
    const df = semis - 5 * k;
    if (k === 0 ? semis <= 5 : Math.abs(df) <= 4) out.push({ k, df });
  }
  return out.sort((a, b) => Math.abs(a.df) - Math.abs(b.df) || a.k - b.k).slice(0, 3).sort((a, b) => a.k - b.k);
}

/**
 * 形を言葉にする．
 * @param {{k:number, df:number}} sh 形
 * @returns {string} '1本高い弦の2F先（n弦mF → n−1弦m+2F）'
 */
export function shapeWords(sh) {
  const fret = sh.df === 0 ? '同じフレット' : `${Math.abs(sh.df)}F${sh.df > 0 ? '先' : '手前'}`;
  const where = sh.k === 0 ? '同じ弦' : `${sh.k}本高い弦`;
  const to = `${sh.k ? `n−${sh.k}` : 'n'}弦m${sh.df > 0 ? '+' + sh.df : sh.df < 0 ? '−' + -sh.df : ''}F`;
  return `${where}の${fret}（n弦mF → ${to}）`;
}

/**
 * 音程の覚えやすい形の説明文を作る．
 * @param {number} iv 音程（0〜11）
 * @returns {string} 説明（1〜2行）
 */
export function shapeLines(iv) {
  const shapes = intervalShapes(iv).map(shapeWords).join('／');
  return `${IV[iv].k} の覚えやすい形：${shapes}\n` +
    '仕組み：1本高い弦へ移ると半音5個（P4）上がる（3弦→2弦だけは半音4個なので1F先にずれる）．';
}

/**
 * 1つの形の小さな指板を描く（SVG の g 要素）．
 * @param {{k:number, df:number}} sh 形
 * @param {number} iv 音程
 * @param {number} ox 左端の x 座標
 * @param {number} w 幅
 * @returns {string} SVG 要素の文字列
 */
function miniBoard(sh, iv, ox, w) {
  const lo = Math.min(0, sh.df) - 1;
  const hi = Math.max(0, sh.df) + 1;
  const cols = hi - lo;
  const fw = w / cols;
  const rowY = r => 18 + r * 20;        // r=0 が 2本高い弦，r=2 が R の弦
  const colX = f => ox + (f - lo) * fw - fw / 2;
  let g = '';
  for (let r = 0; r < 3; r++) g += `<line class="ms" x1="${ox}" y1="${rowY(r)}" x2="${ox + w}" y2="${rowY(r)}"/>`;
  for (let c = 0; c <= cols; c++) g += `<line class="mf" x1="${ox + c * fw}" y1="${rowY(0) - 6}" x2="${ox + c * fw}" y2="${rowY(2) + 6}"/>`;
  g += `<g class="md root"><circle cx="${colX(0)}" cy="${rowY(2)}" r="8"/><text x="${colX(0)}" y="${rowY(2)}">R</text></g>`;
  g += `<g class="md ok"><circle cx="${colX(sh.df)}" cy="${rowY(2 - sh.k)}" r="8"/><text x="${colX(sh.df)}" y="${rowY(2 - sh.k)}">${esc(IV[iv].k)}</text></g>`;
  const where = sh.k === 0 ? '同じ弦' : `${sh.k}本上の弦`;
  const fret = sh.df === 0 ? '同じF' : `${Math.abs(sh.df)}F${sh.df > 0 ? '先' : '手前'}`;
  g += `<text class="mc" x="${ox + w / 2}" y="${rowY(2) + 22}">${where}・${fret}</text>`;
  return g;
}

/**
 * 音程の覚えやすい形を小さな指板に並べた図を作る（上が高い弦）．
 * @param {number} iv 音程（0〜11）
 * @returns {string} HTML 文字列
 */
export function shapeFigure(iv) {
  const shapes = intervalShapes(iv);
  const W = 360, gap = 12, maxW = 150;
  const w = Math.min(maxW, (W - gap * (shapes.length + 1)) / Math.max(shapes.length, 1));
  const left = (W - (w * shapes.length + gap * (shapes.length - 1))) / 2;
  let g = `<svg class="fig shapes" viewBox="0 0 ${W} 92" role="img" aria-label="${esc(IV[iv].ja)}の指板の形">`;
  shapes.forEach((sh, i) => { g += miniBoard(sh, iv, left + i * (w + gap), w); });
  g += '</svg>';
  return `<div class="figwrap">${g}<div class="figcap">上が高い弦（細い弦）．右がボディ側．3弦→2弦をまたぐ形は1F先にずれる．</div></div>`;
}

/**
 * 出題された R と ● の位置関係をそのまま描いた小さな指板を作る（上が高い弦）．
 * @param {{s:number,f:number}} r ルートの位置
 * @param {{s:number,f:number}} t 対象の位置
 * @param {number} iv 音程（0〜11）
 * @returns {string} HTML 文字列
 */
export function questionShapeFigure(r, t, iv) {
  const sTop = Math.min(r.s, t.s), sBot = Math.max(r.s, t.s);
  const rows = Math.max(2, sBot - sTop + 1);
  const fLo = Math.min(r.f, t.f) - 1, fHi = Math.max(r.f, t.f) + 1;
  const cols = fHi - fLo;
  const W = 360, w = Math.min(200, cols * 34), ox = (W - w) / 2, fw = w / cols;
  const rowY = s => 16 + (s - sTop) * 20;
  const colX = f => ox + (f - fLo) * fw - fw / 2;
  const H = rowY(sTop + rows - 1) + 12;
  let g = `<svg class="fig shapes qshape" viewBox="0 0 ${W} ${H}" role="img" aria-label="この問題の形">`;
  for (let i = 0; i < rows; i++) {
    const y = rowY(sTop + i);
    const b2 = sTop + i === 2 ? ' b2' : '';
    g += `<line class="ms${b2}" x1="${ox}" y1="${y}" x2="${ox + w}" y2="${y}"/>`;
    g += `<text class="mc${b2}" x="${ox - 16}" y="${y}">${sTop + i}弦</text>`;
  }
  for (let c = 0; c <= cols; c++) g += `<line class="mf" x1="${ox + c * fw}" y1="${rowY(sTop) - 6}" x2="${ox + c * fw}" y2="${rowY(sTop + rows - 1) + 6}"/>`;
  g += `<g class="md root"><circle cx="${colX(r.f)}" cy="${rowY(r.s)}" r="8"/><text x="${colX(r.f)}" y="${rowY(r.s)}">R</text></g>`;
  g += `<g class="md ok"><circle cx="${colX(t.f)}" cy="${rowY(t.s)}" r="8"/><text x="${colX(t.f)}" y="${rowY(t.s)}">${esc(IV[iv].k)}</text></g>`;
  g += '</svg>';
  return `<div class="figwrap">${g}<div class="figcap">この問題の形（上が高い弦，右がボディ側）</div></div>`;
}

/**
 * 音程の解説の図（半音の帯と，指板の形）をまとめて作る．
 * @param {number} iv 正解の音程（0〜11）
 * @param {number|null} [wrong] 間違えて選んだ音程（無ければ null）
 * @param {{r:{s:number,f:number}, t:{s:number,f:number}}|null} [pos] 出題された R と ● の位置（あれば先頭に描く）
 * @returns {string} HTML 文字列
 */
export function intervalFigure(iv, wrong = null, pos = null, play = false) {
  const semis = iv === 0 ? 12 : iv;
  const marks = { 0: 'root', [semis]: 'ok' };
  if (wrong != null && wrong !== iv) marks[wrong === 0 ? 12 : wrong] = 'ng';
  const q = pos ? questionShapeFigure(pos.r, pos.t, iv) : '';
  const caption = play ? 'マスを押すと，同じ R からその音程を鳴らす．' : undefined;
  return q + semitoneStrip({ marks, span: [0, semis], play, caption }) + shapeFigure(iv);
}

/**
 * 解説で音程を聞き比べるボタンを作る（正解の音程を順に・同時に．間違えたときは選んだ音程も）．
 * @param {number} iv 正解の音程（0〜11．0 は1オクターブ）
 * @param {number|null} [wrong] 間違えて選んだ音程
 * @returns {string} HTML 文字列
 */
export function soundButtons(iv, wrong = null) {
  const semi = x => (x === 0 ? 12 : x);
  const row = (x, cls, who) => `<div class="sndrow ${cls}"><span>${who} ${esc(IV[x].k)}</span>` +
    `<button class="sndbtn" data-snd="seq:${semi(x)}">▶ 順に</button><button class="sndbtn" data-snd="harm:${semi(x)}">▶ 同時に</button></div>`;
  return `<div class="sndbox">${row(iv, 'ok', '正解')}${wrong != null && wrong !== iv ? row(wrong, 'ng', '選んだ') : ''}</div>`;
}

/**
 * コードの構成音を半音の帯に示した図を作る．
 * @param {string} type コードの種類（CHORD_TYPES のキー）
 * @returns {string} HTML 文字列（種類が不明なら空文字）
 */
export function chordFigure(type) {
  const t = CHORD_TYPES[type];
  if (!t) return '';
  const marks = {};
  const top = [...Array(13).keys()].map(semiLabel);
  for (const [semi, deg] of t.tones) {
    marks[semi] = semi === 0 ? 'root' : 'tone';
    top[semi] = deg;
  }
  const semis = t.tones.map(x => x[0]).join('・');
  return semitoneStrip({ marks, top, head: '白＝構成音．明るい枠＝メジャー・スケールの音', caption: `${t.ja}：R から半音 ${semis} 個の音を重ねる．` });
}
