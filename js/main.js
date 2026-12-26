/**
 * エントリポイント：ハッシュルーティング，ナビゲーション，イベントの振り分け，Service Worker の登録．
 *
 * ルート一覧：
 *   #/            ホーム
 *   #/{モードID}  出題形式の練習（note, find, interval, interval-find, ear, chord, chord-tones, chord-degree）
 *   #/rhythm      リズム練習
 *   #/score       リズム譜（課題をリズム譜にしたリズム練習）
 *   #/calibrate   遅延キャリブレーション
 *   #/progress    進捗
 *   #/settings    設定
 */
import { setActiveMode } from './store.js';
import { MODES } from './modes/index.js';
import { startQuiz, stopQuiz, isActive, handleClick as quizClick } from './quiz.js';
import {
  renderRhythmSetup, renderCalibrate, openRhythm, handleRhythmClick, stopRhythm, isRunning, onTap, onRelease
} from './rhythm.js';
import { renderHome, handleHomeClick } from './views/home.js';
import { renderBook, handleBookClick, handleBookKey } from './book.js';
import { renderPositions, handlePositionsClick, closePositionsOverlay } from './positions.js';
import { renderProgress, handleProgressClick } from './views/progress.js';
import { renderSettings, handleSettingsClick, importFile } from './views/settings.js';

const view = document.getElementById('view');

/** ナビに表示しないルート → 強調するナビ項目． */
const NAV_OF = { calibrate: 'settings' };
/** リズム練習でタップとして扱うキー → 手（F が左手，J・スペース・Enter が右手）． */
const TAP_KEYS = { KeyF: 'L', KeyJ: 'R', Space: 'R', Enter: 'R' };

/**
 * 現在のハッシュからルート名を取り出す．
 * @returns {string} ルート名（ホームは空文字）
 */
function currentRoute() {
  return location.hash.replace(/^#\/?/, '').split('?')[0];
}

/**
 * ナビゲーションの強調表示を更新する．
 * @param {string} p 'home' | 'progress' | 'settings'
 * @returns {void}
 */
function setNav(p) {
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.nav === p));
}

/**
 * ハッシュに応じて画面を切り替える．進行中の練習は止める．
 * @returns {void}
 */
function route() {
  closePositionsOverlay();
  stopQuiz();
  stopRhythm();
  const r = currentRoute();
  setActiveMode(MODES[r] ? r : null);
  window.scrollTo(0, 0);
  if (MODES[r]) { setNav('home'); startQuiz(r, view); return; }
  if (r === 'rhythm' || r === 'score') { setNav('home'); openRhythm(r === 'score'); renderRhythmSetup(view); return; }
  if (r === 'positions') { setNav('home'); renderPositions(view, new URLSearchParams(location.hash.split('?')[1] || '')); return; }
  if (r === 'book') { setNav('home'); renderBook(view, new URLSearchParams(location.hash.split('?')[1] || '').get('m')); return; }
  if (r === 'progress') { setNav('progress'); renderProgress(view); return; }
  if (r === 'settings') { setNav('settings'); renderSettings(view); return; }
  if (r === 'calibrate') { setNav(NAV_OF.calibrate); renderCalibrate(view); return; }
  setNav('home');
  renderHome(view);
}

/**
 * 画面内のクリックを，現在のページの処理へ振り分ける．
 * @param {MouseEvent} e クリックイベント
 * @returns {void}
 */
function onViewClick(e) {
  const r = currentRoute();
  const again = e.target.closest('[data-act="again"]');
  if (again) { startQuiz(again.dataset.mode, view); window.scrollTo(0, 0); return; }
  if (MODES[r]) { quizClick(e); return; }
  if (r === 'rhythm' || r === 'score' || r === 'calibrate') { handleRhythmClick(e); return; }
  if (r === 'book') { handleBookClick(e); return; }
  if (r === 'positions' && e.target.closest('[data-act="pos-back"]') && history.length > 1) { e.preventDefault(); history.back(); return; }
  if (r === 'positions') { const box = view.querySelector('.posbox'); if (box) handlePositionsClick(e, box); return; }
  if (r === 'progress') { handleProgressClick(e, view); return; }
  if (r === 'settings') { handleSettingsClick(e, view); return; }
  if (!r) handleHomeClick(e, view);
}

/**
 * ナビのクリック時，練習中なら中断の確認をする．
 * @param {MouseEvent} e クリックイベント
 * @returns {void}
 */
function onNavClick(e) {
  const a = e.target.closest('a[data-nav]');
  if (!a) return;
  if ((isActive() || isRunning()) && !confirm('練習を中断しますか？（ここまでの回答は記録済みです）')) {
    e.preventDefault();
    return;
  }
  if (a.getAttribute('href') === location.hash || (a.dataset.nav === 'home' && !currentRoute())) route();
}

view.addEventListener('click', onViewClick);
view.addEventListener('pointerdown', e => {
  const pad = e.target.closest('.pad');
  if (!pad) return;
  e.preventDefault();
  if (pad.setPointerCapture) pad.setPointerCapture(e.pointerId);   // 指がパッドの外へずれても離した時刻を受け取る
  onTap(e, pad.dataset.hand || 'R');
});
for (const type of ['pointerup', 'pointercancel']) {
  view.addEventListener(type, e => {
    const pad = e.target.closest('.pad');
    if (pad) onRelease(e, pad.dataset.hand || 'R');
  });
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.querySelector('.posov')) { closePositionsOverlay(); return; }
  if (currentRoute() === 'book' && handleBookKey(e)) { e.preventDefault(); return; }
  const hand = TAP_KEYS[e.code];
  if (!isRunning() || e.repeat || !hand) return;
  e.preventDefault();
  onTap(e, hand);
});
document.addEventListener('keyup', e => {
  const hand = TAP_KEYS[e.code];
  if (!isRunning() || !hand) return;
  onRelease(e, hand);
});
document.getElementById('nav').addEventListener('click', onNavClick);
document.getElementById('importFile').addEventListener('change', e => {
  const file = e.target.files[0];
  if (file) importFile(file, () => renderSettings(view));
  e.target.value = '';
});
window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch(err => console.warn('Service Worker を登録できませんでした', err));
}
