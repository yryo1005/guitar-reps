/**
 * 教本：モードごとの基礎知識を，要素ごとのカードにまとめて見せる（スワイプ・タップでめくる）．
 */
import { MODES } from './modes/index.js';
import { fretboard } from './fretboard.js';
import { semitoneStrip } from './figures.js';
import { esc } from './ui.js';

/** C から1オクターブ上までの音名（半音ごと）． */
const C_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B', 'C'];
/** 半音数ごとの度数記号（0 は R，12 は 8）． */
const DEG_MARKS = ['R', 'm2', 'M2', 'm3', 'M3', 'P4', '♭5', 'P5', 'm6', 'M6', 'm7', 'M7', '8'];
/** C メジャー・スケールの音の半音数． */
const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12];

/**
 * 教本用の指板の図を作る．
 * @param {{s:number,f:number,cls:string,label:string}[]} marks 表示するマーク
 * @param {number} min 最小フレット
 * @param {number} max 最大フレット
 * @param {string} [cap] 図の下の説明
 * @returns {string} HTML 文字列
 */
function board(marks, min, max, cap) {
  return `<div class="fbwrap bkfb">${fretboard({ marks, min, max, allStrings: true })}</div>` +
    (cap ? `<div class="figcap">${esc(cap)}</div>` : '');
}

/**
 * 度数の一覧表を作る．
 * @returns {string} HTML 文字列
 */
function intervalTable() {
  const rows = [
    [1, 'm2', '短2度'], [2, 'M2', '長2度'], [3, 'm3', '短3度'], [4, 'M3', '長3度'],
    [5, 'P4', '完全4度'], [6, '♭5', '減5度（増4度）'], [7, 'P5', '完全5度'], [8, 'm6', '短6度'],
    [9, 'M6', '長6度'], [10, 'm7', '短7度'], [11, 'M7', '長7度'], [12, '8', '完全8度（オクターブ）']
  ];
  return `<table class="bktable"><tr><th>半音</th><th>記号</th><th>名前</th><th>C から</th></tr>${rows.map(([n, k, ja]) =>
    `<tr${MAJOR.includes(n) ? ' class="maj"' : ''}><td>${n}</td><td><b>${esc(k)}</b></td><td>${esc(ja)}</td><td>${esc(C_NAMES[n])}</td></tr>`).join('')}</table>`;
}

/**
 * 度数ごとの覚えやすい形の一覧表を作る．
 * @returns {string} HTML 文字列
 */
function shapeTable() {
  const rows = [
    ['m2', '同じ弦の1F先'], ['M2', '同じ弦の2F先'], ['m3', '1本高い弦の2F手前'], ['M3', '1本高い弦の1F手前'],
    ['P4', '1本高い弦の同じフレット'], ['♭5', '1本高い弦の1F先'], ['P5', '1本高い弦の2F先'], ['m6', '2本高い弦の2F手前'],
    ['M6', '2本高い弦の1F手前'], ['m7', '2本高い弦の同じフレット'], ['M7', '2本高い弦の1F先'], ['8', '2本高い弦の2F先']
  ];
  return `<table class="bktable"><tr><th>度数</th><th>R から見た位置</th></tr>${rows.map(([k, w]) =>
    `<tr><td><b>${esc(k)}</b></td><td>${esc(w)}</td></tr>`).join('')}</table>` +
    '<div class="figcap">3弦→2弦をまたぐときは，どの形も1F先（ボディ側）にずれる．</div>';
}

/**
 * 教本の内容．モード ID → { title, cards: [{part, h, body, fig}] }．part は目次の区切りの見出し（区切りの最初のカードだけ）．
 * body は段落の配列（HTML を含んでよい）．
 */
export const BOOKS = {
  interval: {
    title: '度数（音程）の基礎',
    cards: [
      {
        part: 'しくみ',
        h: '度数とは',
        body: [
          '度数は，2つの音の<b>距離</b>を表す呼び方である．基準の音を <b>R（ルート）</b>と呼び，R からどれだけ離れているかで音を表す．',
          '距離は<b>半音の数</b>で測る．ギターでは<b>1フレット＝半音1個</b>である．1オクターブは半音12個で，12フレット先で同じ音名に戻る．'
        ],
        fig: semitoneStrip({ marks: { 0: 'root', 7: 'ok' }, span: [0, 7], top: DEG_MARKS, bottom: C_NAMES, head: '1マス＝半音1個（ギターの1フレット）' })
      },
      {
        h: '名前は「数字」と「性質」',
        body: [
          '度数の名前は「長3度」のように<b>数字</b>と<b>性質</b>でできている．',
          '数字は，R から<b>音名をいくつ数えるか</b>で決まる．C から E は C・D・E と3つ数えるので3度である．♯や♭は数え方に影響しない．',
          '性質（長・短・完全・減など）は，同じ数字の中で<b>半音の数の違い</b>を表す．C→E は半音4個で<b>長3度</b>，C→E♭ は半音3個で<b>短3度</b>である．'
        ],
        fig: semitoneStrip({ marks: { 0: 'root', 3: 'tone', 4: 'ok' }, top: C_NAMES, bottom: DEG_MARKS, head: 'C→E♭（短3度）と C→E（長3度）', caption: 'どちらも C・D・E と3つ数えるので3度．半音の数で長と短が分かれる．' })
      },
      {
        h: '基準はメジャー・スケール',
        body: [
          'R から始まる<b>メジャー・スケール</b>（ドレミファソラシド）の音が，長・完全の度数になる．',
          'C メジャーなら，D が長2度，E が長3度，F が完全4度，G が完全5度，A が長6度，B が長7度，上の C が完全8度である．',
          'スケールの音の並びは「全・全・半・全・全・全・半」（全＝半音2個，半＝半音1個）．3と4の間，7と8の間だけが半音である．'
        ],
        fig: semitoneStrip({ marks: Object.fromEntries(MAJOR.map(n => [n, n === 0 || n === 12 ? 'root' : 'tone'])), top: C_NAMES, bottom: DEG_MARKS, head: '白＝C メジャー・スケールの音（長・完全の度数）' })
      },
      {
        h: '長と短，完全と減',
        body: [
          '<b>2・3・6・7度</b>には長と短がある．長を<b>半音1個狭く</b>すると短になる（長3度→短3度）．',
          '<b>1・4・5・8度</b>には長と短がなく，<b>完全</b>と呼ぶ．どちらの向きに数えても響きが安定する度数である．',
          '完全5度を半音1個狭くすると<b>減5度</b>（♭5），完全4度を半音1個広くすると<b>増4度</b>になる．どちらも半音6個で，オクターブのちょうど半分に当たり，<b>トライトーン</b>とも呼ぶ．'
        ],
        fig: semitoneStrip({ marks: { 0: 'root', 5: 'ok', 6: 'ng', 7: 'ok' }, top: DEG_MARKS, head: '緑＝完全4度・完全5度．赤＝その間の♭5（トライトーン）' })
      },
      {
        h: '記号の読み方と一覧',
        body: [
          '<b>M</b>＝長（Major），<b>m</b>＝短（minor），<b>P</b>＝完全（Perfect）．大文字と小文字で長短が逆になるので注意する．',
          'コードの構成音では，短の度数を ♭3，♭7 のように「長からの半音下」で書くことも多い．m3＝♭3，m7＝♭7 である．'
        ],
        fig: intervalTable()
      },
      {
        part: '指板の形',
        h: 'ギターの弦の関係',
        body: [
          '同じ弦では1フレット＝半音1個．隣の<b>1本高い弦</b>（細い弦）は，同じフレットで<b>半音5個（完全4度）高い</b>．',
          'ただし<b>3弦→2弦だけは半音4個（長3度）</b>である．標準チューニング E・A・D・G・B・E のうち，G→B だけが長3度になっている．',
          'この2つの決まりから，どの度数も「何本高い弦の何フレット先か」という<b>形</b>で覚えられる．'
        ],
        fig: board([
          { s: 5, f: 3, cls: 'root', label: 'C' }, { s: 4, f: 3, cls: 'ok', label: 'F' },
          { s: 3, f: 2, cls: 'root', label: 'A' }, { s: 2, f: 3, cls: 'ok', label: 'D' }
        ], 0, 5, '5弦3F（C）→4弦3F（F）は同じフレットで完全4度．3弦2F（A）→2弦3F（D）は1F先で完全4度．')
      },
      {
        h: '形で覚える①　P4・P5・8',
        body: [
          '最初に覚えるのは響きの安定した完全の度数である．',
          '<b>P4</b>：1本高い弦の同じフレット．<b>P5</b>：1本高い弦の2F先．<b>8</b>（オクターブ）：2本高い弦の2F先．',
          'R と P5 を一緒に弾くとパワーコードになる．R・P5・8 はパワーコードの指の形そのものである．'
        ],
        fig: board([
          { s: 6, f: 3, cls: 'root', label: 'R' }, { s: 5, f: 3, cls: 'ok', label: 'P4' },
          { s: 5, f: 5, cls: 'ok', label: 'P5' }, { s: 4, f: 5, cls: 'ok', label: '8' }
        ], 1, 7, '6弦3F（G）を R としたとき．')
      },
      {
        h: '形で覚える②　3度と6度',
        body: [
          '3度と6度は，長と短で<b>1フレットずれる</b>だけである．',
          '<b>M3</b>：1本高い弦の1F手前．<b>m3</b>：1本高い弦の2F手前．',
          '<b>M6</b>：2本高い弦の1F手前．<b>m6</b>：2本高い弦の2F手前．',
          '3度はコードの明るさ（メジャーかマイナーか）を決める大事な音である．'
        ],
        fig: board([
          { s: 6, f: 5, cls: 'root', label: 'R' }, { s: 5, f: 4, cls: 'ok', label: 'M3' }, { s: 5, f: 3, cls: 'tone', label: 'm3' },
          { s: 4, f: 4, cls: 'ok', label: 'M6' }, { s: 4, f: 3, cls: 'tone', label: 'm6' }
        ], 1, 7, '6弦5F（A）を R としたとき．緑＝長，白＝短．')
      },
      {
        h: '形で覚える③　2度・7度・♭5',
        body: [
          '<b>m2</b>：同じ弦の1F先．<b>M2</b>：同じ弦の2F先．',
          '<b>m7</b>：2本高い弦の同じフレット．<b>M7</b>：2本高い弦の1F先．',
          '<b>♭5</b>：1本高い弦の1F先（P4 と P5 の間）．',
          'M7 はオクターブ（2本高い弦の2F先）の1F手前，と覚えてもよい．'
        ],
        fig: board([
          { s: 6, f: 5, cls: 'root', label: 'R' }, { s: 6, f: 6, cls: 'tone', label: 'm2' }, { s: 6, f: 7, cls: 'ok', label: 'M2' },
          { s: 5, f: 6, cls: 'ng', label: '♭5' }, { s: 4, f: 5, cls: 'tone', label: 'm7' }, { s: 4, f: 6, cls: 'ok', label: 'M7' }
        ], 3, 8, '6弦5F（A）を R としたとき．')
      },
      {
        h: '3弦→2弦のずれ',
        body: [
          '3弦と2弦の間だけは半音4個なので，3弦以下から2弦以上へまたぐ形は<b>1F先（ボディ側）にずれる</b>．',
          '例えば P4 は，4弦→3弦なら同じフレットだが，3弦→2弦では1F先になる．同じフレットの音は M3 である．',
          '2本高い弦の形も，間に3弦→2弦を挟むなら1F先にずれる（4弦→2弦，3弦→1弦）．'
        ],
        fig: board([
          { s: 4, f: 2, cls: 'root', label: 'R' }, { s: 3, f: 2, cls: 'ok', label: 'P4' },
          { s: 3, f: 4, cls: 'root', label: 'R' }, { s: 2, f: 5, cls: 'ok', label: 'P4' }, { s: 2, f: 4, cls: 'oct', label: 'M3' }
        ], 0, 6, '左：4弦→3弦の P4 は同じフレット．右：3弦→2弦の P4 は1F先．')
      },
      {
        h: '形の一覧',
        body: ['R から高い弦の方へ見たときの形をまとめる．'],
        fig: shapeTable()
      },
      {
        part: '使い方',
        h: '上下をひっくり返す（転回）',
        body: [
          '2つの音の上下を入れ替えると，度数は<b>数字の和が9</b>，<b>半音の和が12</b>になる度数に変わる．',
          '性質は<b>長↔短</b>，<b>完全↔完全</b>，<b>増↔減</b>と入れ替わる．例：C から上の E は M3，E から上の C は m6．',
          'M2↔m7，m3↔M6，M3↔m6，P4↔P5．R より低い音を見たときや，下に数えるときに使える．'
        ],
        fig: semitoneStrip({ marks: { 0: 'root', 7: 'ok', 12: 'root' }, span: [7, 12], top: C_NAMES, bottom: DEG_MARKS, head: 'C→G は P5（半音7個）．G→上の C は P4（半音5個）' })
      },
      {
        h: '覚える順番',
        body: [
          '<b>1. P5・P4・8</b>：形が単純で，パワーコードやオクターブ奏法で毎日使う．',
          '<b>2. M3・m3</b>：コードがメジャーかマイナーかを決める．',
          '<b>3. m7・M7・M6</b>：セブンス・コードやシックス・コードの音．',
          '<b>4. M2・m2・♭5・m6</b>：スケールやテンションで使う．',
          '形を覚えたら，指板上で R を決めて「この音は何度か」と声に出しながら弾くと定着する．'
        ]
      }
    ]
  }
};

/**
 * モードに教本があるか．
 * @param {string} id モード ID
 * @returns {boolean} 教本があれば true
 */
export function hasBook(id) {
  return !!BOOKS[id];
}

/** 表示中の教本の状態． */
let cur = null;

/**
 * 教本の画面を描画する．1枚目は目次で，項目を押すとそのカードへ移る．
 * @param {HTMLElement} el 描画先の要素
 * @param {string} id モード ID
 * @returns {void}
 */
export function renderBook(el, id) {
  const book = BOOKS[id];
  if (!book) { location.hash = '#/'; return; }
  const toc = {
    h: '目次',
    body: [],
    fig: `<ol class="bktoc">${book.cards.map((c, i) => (c.part ? `<li class="part">${esc(c.part)}</li>` : '') +
      `<li><button data-go="${i + 1}"><span>${i + 1}</span>${esc(c.h)}</button></li>`).join('')}</ol>`
  };
  const cards = [toc, ...book.cards];
  const n = cards.length;
  const mode = MODES[id];
  cur = { id, n, i: 0, el };
  el.innerHTML = `
    <div class="book">
      <div class="bktop">
        <a class="quit" href="#/">✕ 閉じる</a>
        <b class="bkt">${mode ? mode.ic + ' ' : ''}${esc(book.title)}</b>
        <button class="bkn" data-act="bktoc" aria-label="目次へ">目次</button>
      </div>
      <div class="bktrack">${cards.map((c, i) => `
        <section class="bkcard" data-i="${i}"><div class="bkin">
          <h3>${esc(c.h)}</h3>
          ${c.body.map(p => `<p>${p}</p>`).join('')}
          ${c.fig || ''}
        </div></section>`).join('')}
      </div>
      <div class="bknav">
        <button class="bkarrow" data-act="bkprev" aria-label="前のカード">◀</button>
        <div class="bkdots">${cards.map((c, i) => `<i data-i="${i}"${i === 0 ? ' class="on"' : ''}></i>`).join('')}</div>
        <button class="bkarrow" data-act="bknext" aria-label="次のカード">▶</button>
      </div>
    </div>`;
  el.querySelector('.bktrack').addEventListener('scroll', onScroll, { passive: true });
  updateNav();
}

/**
 * 横スクロール（スワイプ）に合わせて，表示中のカードの番号を更新する．
 * @returns {void}
 */
function onScroll() {
  const t = cur && cur.el.querySelector('.bktrack');
  if (!t) return;
  const i = Math.round(t.scrollLeft / t.clientWidth);
  if (i !== cur.i) { cur.i = Math.max(0, Math.min(cur.n - 1, i)); updateNav(); }
}

/**
 * カードの番号，ドット，矢印の状態を更新する．
 * @returns {void}
 */
function updateNav() {
  const el = cur.el;
  el.querySelector('.bkn').textContent = cur.i === 0 ? '目次' : `${cur.i}/${cur.n - 1}`;
  el.querySelectorAll('.bkdots i').forEach((d, k) => d.classList.toggle('on', k === cur.i));
  el.querySelector('[data-act="bkprev"]').disabled = cur.i === 0;
  el.querySelector('[data-act="bknext"]').disabled = cur.i === cur.n - 1;
}

/**
 * 指定のカードへめくる．
 * @param {number} i カードの番号（0 始まり）
 * @returns {void}
 */
export function goCard(i) {
  if (!cur) return;
  const t = cur.el.querySelector('.bktrack');
  if (!t) return;
  cur.i = Math.max(0, Math.min(cur.n - 1, i));
  t.scrollTo({ left: cur.i * t.clientWidth, behavior: 'smooth' });
  updateNav();
}

/**
 * 教本の画面のクリックを処理する．カードの左3分の1をタップすると前へ，それ以外は次へめくる．
 * @param {MouseEvent} e クリックイベント
 * @returns {boolean} 処理した場合 true
 */
export function handleBookClick(e) {
  if (!cur) return false;
  const act = e.target.closest('[data-act]');
  if (act && act.dataset.act === 'bkprev') { goCard(cur.i - 1); return true; }
  if (act && act.dataset.act === 'bknext') { goCard(cur.i + 1); return true; }
  if (act && act.dataset.act === 'bktoc') { goCard(0); return true; }
  const go = e.target.closest('[data-go]');
  if (go) { goCard(+go.dataset.go); return true; }
  const dot = e.target.closest('.bkdots i');
  if (dot) { goCard(+dot.dataset.i); return true; }
  const card = e.target.closest('.bkcard');
  if (!card || e.target.closest('a, button') || String(window.getSelection() || '')) return false;
  const r = card.getBoundingClientRect();
  goCard(e.clientX - r.left < r.width / 3 ? cur.i - 1 : cur.i + 1);
  return true;
}

/**
 * 教本の画面のキー操作（← → でめくる）を処理する．
 * @param {KeyboardEvent} e キーイベント
 * @returns {boolean} 処理した場合 true
 */
export function handleBookKey(e) {
  if (!cur || !cur.el.querySelector('.book')) return false;
  if (e.key === 'ArrowLeft') { goCard(cur.i - 1); return true; }
  if (e.key === 'ArrowRight') { goCard(cur.i + 1); return true; }
  return false;
}
