/**
 * 設定画面：出題範囲，練習の設定，リズムの遅延補正，進捗データの書き出し・読み込み・リセット．
 */
import { S, save, exportJSON, importJSON, resetProgress, today } from '../store.js';
import { fretLabel, seg } from '../ui.js';
import { PRESETS, LANDMARKS, CHORD_SETS, currentPreset } from '../assist.js';

/**
 * フレットの選択肢（option 要素）を作る．
 * @param {number} from 最小値
 * @param {number} to 最大値
 * @param {number} cur 現在の値
 * @returns {string} HTML 文字列
 */
function fretOptions(from, to, cur) {
  let o = '';
  for (let i = from; i <= to; i++) o += `<option value="${i}" ${i === cur ? 'selected' : ''}>${fretLabel(i)}</option>`;
  return o;
}

/**
 * 目印の音のセグメントボタンを作る．幹音のみが ON のときは，出題できる音が無くなる「幹音」を選べなくする．
 * @param {object} s 設定
 * @returns {string} HTML 文字列
 */
function landmarkSeg(s) {
  const h = seg('set', 'landmark', Object.entries(LANDMARKS).map(([k, l]) => [k, l.name]), s.landmark);
  return s.naturalOnly ? h.replace('data-v="natural"', 'data-v="natural" disabled') : h;
}

/**
 * 設定画面を描画する．
 * @param {HTMLElement} el 描画先の要素
 * @returns {void}
 */
export function renderSettings(el) {
  const s = S();
  el.innerHTML = `
  <h2>初心者サポート</h2>
  <div class="card">
    <div class="set"><label>おまかせ</label>${seg('set', 'assistPreset', Object.entries(PRESETS).map(([k, p]) => [k, p.name]), currentPreset())}</div>
    <div class="set"><label>幹音のみ（♯♭なし）</label>${seg('set', 'naturalOnly', [[true, 'ON'], [false, 'OFF']], s.naturalOnly)}</div>
    <div class="set"><label>目印の音</label>${landmarkSeg(s)}</div>
    <div class="set"><label>音の距離ガイド</label>${seg('set', 'stepGuide', [[true, '表示'], [false, 'なし']], s.stepGuide)}</div>
    <div class="set"><label>開放弦の音名</label>${seg('set', 'openLabels', [[true, '表示'], [false, 'なし']], s.openLabels)}</div>
    <div class="set"><label>回答後の解説</label>${seg('set', 'explain', [[true, 'ON'], [false, 'OFF']], s.explain)}</div>
    <div class="set"><label>コードの種類</label>${seg('set', 'chordTypes', Object.entries(CHORD_SETS).map(([k, c]) => [k, c.name]), s.chordTypes)}</div>
    <div class="set"><label>コードのヒント</label>${seg('set', 'chordHint', [[true, '表示'], [false, 'なし']], s.chordHint)}</div>
    <div class="set"><label>スケールの音名</label>${seg('set', 'scaleNames', [[true, '表示'], [false, 'なし']], s.scaleNames)}</div>
    <p class="muted" style="margin:6px 0 0">「はじめて」は 0〜5F・幹音のみ・目印C・距離ガイドと開放弦の音名あり，コードはメジャー・マイナーだけでヒントあり，スケールは弾く音名を表示．コードのヒントは，フォームのルートに R を付け，コードの作り方（度数）を示す．目印の音と，開放弦の音名を表示しているときの開放弦は，答えが見えているため出題しない．目印「幹音」は幹音のみが OFF のとき（♯♭だけを練習するとき）に選べる．目印や幹音のみを使ったラウンドは，履歴に 🔰 が付く．</p>
  </div>
  <h2>出題範囲</h2>
  <div class="card">
    <div class="set"><label>プリセット</label>${seg('set', 'preset', [['0-5', '0〜5F'], ['0-7', '0〜7F'], ['0-12', '0〜12F'], ['5-12', '5〜12F']], s.min + '-' + s.max)}</div>
    <div class="set"><label>フレット</label><div class="row">
      <select id="selMin" aria-label="最小フレット">${fretOptions(0, 12, s.min)}</select><span class="muted">〜</span>
      <select id="selMax" aria-label="最大フレット">${fretOptions(3, 15, s.max)}</select></div></div>
    <div class="set"><label>弦</label><div class="seg">${[1, 2, 3, 4, 5, 6].map(n =>
      `<button class="${s.strings.includes(n) ? 'on' : ''}" data-act="string" data-v="${n}">${n}</button>`).join('')}</div></div>
    <p class="muted" style="margin:6px 0 0">コードのモードは，範囲内に収まるフォームから出題する（弦の設定は使わない）．</p>
  </div>
  <h2>練習</h2>
  <div class="card">
    <div class="set"><label>1回の問題数</label>${seg('set', 'perRound', [[10, '10'], [20, '20'], [30, '30'], [50, '50']], s.perRound)}</div>
    <div class="set"><label>苦手を多めに出す</label>${seg('set', 'smart', [[true, 'ON'], [false, 'OFF']], s.smart)}</div>
    <div class="set"><label>音名表記</label>${seg('set', 'naming', [['en', 'C D E'], ['ja', 'ドレミ']], s.naming)}</div>
    <div class="set"><label>構成音の答え方</label>${seg('set', 'tonesBy', [['mix', 'ミックス'], ['note', '音名'], ['deg', '度数']], s.tonesBy)}</div>
    <div class="set"><label>音を鳴らす</label>${seg('set', 'sound', [[true, 'ON'], [false, 'OFF']], s.sound)}</div>
  </div>
  <h2>リズム</h2>
  <div class="card">
    <div class="set"><label>遅延補正</label><div class="row">
      <button class="mini" data-act="lat" data-v="-5">−</button><b>${s.latency}ms</b>
      <button class="mini" data-act="lat" data-v="5">＋</button></div></div>
    <a class="btn sub" href="#/calibrate">キャリブレーションで測定する</a>
  </div>
  <h2>進捗データ</h2>
  <div class="card stack">
    <p class="muted" style="margin:0">進捗はこのブラウザに保存されている．機種変更やブラウザのデータ削除に備えて，ときどき書き出しておくと安心である．</p>
    <button class="btn sub" data-act="export">進捗を書き出す（JSON）</button>
    <button class="btn sub" data-act="import">進捗を読み込む</button>
    <button class="btn danger" data-act="reset">進捗をリセット</button>
  </div>`;
  el.querySelector('#selMin').onchange = e => setRange(el, +e.target.value, S().max);
  el.querySelector('#selMax').onchange = e => setRange(el, S().min, +e.target.value);
}

/**
 * フレット範囲を変更する（3フレット未満の幅は不可）．
 * @param {HTMLElement} el 描画先の要素
 * @param {number} min 最小フレット
 * @param {number} max 最大フレット
 * @returns {void}
 */
function setRange(el, min, max) {
  if (max - min < 3) alert('3フレット以上の範囲にしてください');
  else { S().min = min; S().max = max; save(); }
  renderSettings(el);
}

/**
 * 進捗を JSON ファイルとしてダウンロードさせる．
 * @returns {void}
 */
function download() {
  const blob = new Blob([exportJSON()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `guitar-reps-${today()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/**
 * 設定画面のクリックを処理する．
 * @param {MouseEvent} e クリックイベント
 * @param {HTMLElement} el 描画先の要素
 * @returns {boolean} 処理した場合 true
 */
export function handleSettingsClick(e, el) {
  const b = e.target.closest('[data-act]');
  if (!b) return false;
  const act = b.dataset.act;
  const v = b.dataset.v;
  if (act === 'set') applySetting(b.dataset.k, v);
  else if (act === 'string') toggleString(+v);
  else if (act === 'lat') S().latency = Math.max(-300, Math.min(500, S().latency + +v));
  else if (act === 'export') { download(); return true; }
  else if (act === 'import') { document.getElementById('importFile').click(); return true; }
  else if (act === 'reset') {
    if (!confirm('すべての進捗を消去します．元に戻せません．よろしいですか？')) return true;
    resetProgress();
  } else return false;
  save();
  renderSettings(el);
  return true;
}

/**
 * セグメントボタンの設定値を反映する．
 * @param {string} k 設定名
 * @param {string} v ボタンの値
 * @returns {void}
 */
function applySetting(k, v) {
  if (k === 'preset') { const [a, b] = v.split('-').map(Number); S().min = a; S().max = b; }
  else if (k === 'perRound') S().perRound = +v;
  else if (k === 'assistPreset') Object.assign(S(), PRESETS[v].v);
  else if (BOOL_KEYS.includes(k)) S()[k] = v === 'true';
  else S()[k] = v;
  if (k === 'naturalOnly' && S().naturalOnly && S().landmark === 'natural') S().landmark = 'ceg';
}

/** ON/OFF（真偽値）として保存する設定． */
const BOOL_KEYS = ['smart', 'sound', 'naturalOnly', 'openLabels', 'explain', 'stepGuide', 'chordHint', 'scaleNames'];

/**
 * 出題する弦の ON/OFF を切り替える（最低1本は残す）．
 * @param {number} n 弦番号
 * @returns {void}
 */
function toggleString(n) {
  const arr = S().strings;
  if (arr.includes(n)) { if (arr.length > 1) arr.splice(arr.indexOf(n), 1); }
  else { arr.push(n); arr.sort(); }
}

/**
 * 読み込みファイルが選ばれたときの処理（確認の上で進捗を置き換える）．
 * @param {File} file 選択された JSON ファイル
 * @param {function(): void} done 完了後に呼ぶ関数（再描画など）
 * @returns {void}
 */
export function importFile(file, done) {
  const rd = new FileReader();
  rd.onload = () => {
    if (!confirm('今の進捗を，読み込んだデータで置き換えます．よろしいですか？')) return;
    try {
      importJSON(rd.result);
      alert('読み込みました');
      done();
    } catch (err) {
      alert('このファイルは読み込めませんでした');
    }
  };
  rd.readAsText(file);
}
