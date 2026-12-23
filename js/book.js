/**
 * 教本：モードごとの基礎知識を，要素ごとのカードにまとめて見せる（スワイプ・タップでめくる）．
 */
import { esc } from './ui.js';
import { FRET_BOOKS } from './books/fret.js';
import { INTERVAL_BOOKS } from './books/interval.js';
import { CHORD_BOOKS } from './books/chord.js';
import { SCALE_BOOKS } from './books/scale.js';
import { THEORY_BOOKS } from './books/theory.js';
import { RHYTHM_BOOKS } from './books/rhythm.js';
import { MODES, RHYTHM_INFO, SCORE_INFO } from './modes/index.js';

/**
 * 教本の内容．モード ID → { title, cards: [{part, h, body, fig}] }．
 * part は目次の区切りの見出し（区切りの最初のカードだけ），body は段落の配列（HTML を含んでよい）．
 * 内容はギターと音楽理論の知識に限り，カードの順と配分はモードで求められる力から逆算して決める．
 */
export const BOOKS = Object.assign({}, FRET_BOOKS, INTERVAL_BOOKS, CHORD_BOOKS, SCALE_BOOKS, THEORY_BOOKS, RHYTHM_BOOKS);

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
  const mode = MODES[id] || { rhythm: RHYTHM_INFO, score: SCORE_INFO }[id];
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
