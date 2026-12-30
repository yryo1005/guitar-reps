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

/** C から半音ごとに並べた音名（C からの度数に合った表記）． */
const FROM_C_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

/**
 * 音程の転回（上下を入れ替えた音程）を求める．
 * @param {number} iv 音程（1〜11）
 * @returns {{k:string, ja:string, deg:number, inv:{k:string, ja:string, deg:number}}} 元の音程と転回した音程（deg は度数の数字）
 */
export function inversionOf(iv) {
  const num = ja => +ja.replace(/\D/g, '');
  const inv = iv === 6 ? { k: '♯4', ja: '増4度', deg: 4 } : { k: IV[12 - iv].k, ja: IV[12 - iv].ja, deg: num(IV[12 - iv].ja) };
  return { k: IV[iv].k, ja: IV[iv].ja, deg: num(IV[iv].ja), inv };
}

/**
 * 転回の説明（9の法則）を作る．C から上の音と，その音から上の C を例にする．
 * @param {number} iv 音程（0〜11．0 は1オクターブ）
 * @returns {string} 説明（1〜2行）
 */
export function inversionText(iv) {
  if (iv === 0) return '転回（9の法則）：8度の上下を入れ替えると同じ音（1度）になる．8＋1＝9．';
  const x = inversionOf(iv);
  const to = FROM_C_NAMES[iv];
  const swap = iv === 6 ? '減⇄増' : x.ja.startsWith('完全') ? '完全⇄完全' : x.ja.startsWith('長') ? '長⇄短' : '短⇄長';
  return `転回（9の法則）：C→${to} は ${x.k}（${x.ja}），${to}→上の C は ${x.inv.k}（${x.inv.ja}）．` +
    `度数は ${x.deg}＋${x.inv.deg}＝9，半音は ${iv}＋${12 - iv}＝12．性質は${swap}と入れ替わる．\n` +
    `R より低い ● や「〜度下」は，転回した度数で数えると速い（${x.k} 下＝${x.inv.k} 上の音名）．`;
}

/**
 * 転回の図：C→C♯→…→B と巡る12音の円に，上の音への弧（外側）と，その音から上の元の音への弧（内側）を描く．
 * 2つの弧で円を1周する（半音の和が12，度数の和が9）．
 * @param {number} iv 外側の弧の半音数（1〜11）
 * @param {object} [o] 指定（省略時は C から上の音の例）
 * @param {function(number): string} [o.name] 円の一番上の音から半音 i 個上の音名（省略時は C からの表記）
 * @param {{k:string, ja:string}} [o.outer] 外側の弧の度数（省略時は iv の度数）
 * @param {{k:string, ja:string}} [o.inner] 内側の弧の度数（省略時は外側の転回）
 * @param {string} [o.cap] 図の下の説明（省略時は円の説明）
 * @returns {string} HTML 文字列（iv が 0 なら空文字）
 */
export function inversionFigure(iv, o = {}) {
  if (!iv) return '';
  const x = inversionOf(iv);
  const outer = o.outer || { k: x.k, ja: x.ja };
  const inner = o.inner || x.inv;
  const num = ja => +ja.replace(/\D/g, '');
  const name = o.name || (i => FROM_C_NAMES[i]);
  const size = 320, c = size / 2, r = 112;
  const ang = p => (p / 12) * Math.PI * 2 - Math.PI / 2;
  const at = (p, rr) => ({ x: c + rr * Math.cos(ang(p)), y: c + rr * Math.sin(ang(p)) });
  const f = n => n.toFixed(1);
  const arc = (from, span, rr, cls) => {
    const trim = span <= 1 ? 0.12 : 0.42;                 // 短い弧は端を詰めすぎない
    const a = at(from + trim, rr), b = at(from + span - trim, rr);
    return `<path class="arc ${cls}" d="M${f(a.x)} ${f(a.y)} A${rr} ${rr} 0 ${span > 6 ? 1 : 0} 1 ${f(b.x)} ${f(b.y)}" marker-end="url(#invArr-${cls})"/>`;
  };
  let g = `<svg class="circle invfig" viewBox="0 0 ${size} ${size}" role="img" aria-label="転回の図">`;
  g += '<defs>' + ['up', 'back'].map(k => `<marker id="invArr-${k}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path class="ah ${k}" d="M0 0 L10 5 L0 10 z"/></marker>`).join('') + '</defs>';
  g += `<circle class="ring" cx="${c}" cy="${c}" r="${r}"/>`;
  g += arc(0, iv, r + 26, 'up') + arc(iv, 12 - iv, r - 36, 'back');
  for (let i = 0; i < 12; i++) {
    const q = at(i, r);
    const cls = i === 0 ? 'root' : i === iv ? 'ok' : '';
    g += `<g class="cn ${cls}"><circle cx="${f(q.x)}" cy="${f(q.y)}" r="18"/><text x="${f(q.x)}" y="${f(q.y)}">${esc(name(i))}</text></g>`;
  }
  g += `<text class="sum" x="${c}" y="${c - 8}">${num(outer.ja)} ＋ ${num(inner.ja)} ＝ 9</text>`;
  g += `<text class="sum2" x="${c}" y="${c + 18}">半音 ${iv} ＋ ${12 - iv} ＝ 12</text>`;
  g += '</svg>';
  const from = name(0), to = name(iv);
  const leg = `<div class="invleg"><span class="up"><i></i>外側：${esc(from)}→${esc(to)}　<b>${esc(outer.k)}</b>（${esc(outer.ja)}・半音${iv}）</span>` +
    `<span class="back"><i></i>内側：${esc(to)}→上の ${esc(from)}　<b>${esc(inner.k)}</b>（${esc(inner.ja)}・半音${12 - iv}）</span></div>`;
  const cap = o.cap || 'C→C♯（D♭）→D→…→B と巡る円．2つの弧で円を1周するので，半音の和は12，度数の和は9になる．';
  return `<div class="figwrap">${g}${leg}<div class="figcap">${esc(cap)}</div></div>`;
}
