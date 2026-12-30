/**
 * 設定画面：出題範囲，練習の設定，リズムの遅延補正，進捗データの書き出し・読み込み・リセット．
 */
import { S, save, exportJSON, importJSON, resetProgress, today, settingsFor, modeOverrides, writeSetting, clearOverrides } from '../store.js';
import { fretLabel, seg, esc } from '../ui.js';
import { PRESETS, LANDMARKS, CHORD_SETS, currentPreset } from '../assist.js';
import { MODES, settingKeys } from '../modes/index.js';

/**
 * 設定画面で編集している対象のモード ID を，ハッシュ（#/settings?m=note）から得る．
 * @returns {string|null} モード ID（共通の設定なら null）
 */
export function settingScope() {
  const m = new URLSearchParams(location.hash.split('?')[1] || '').get('m');
  return MODES[m] ? m : null;
}

/**
 * モードの設定画面の上部（モード名，練習に戻る，共通に戻す，共通の設定へのリンク）を作る．
 * @param {string} scope 対象のモード ID
 * @returns {string} HTML 文字列
 */
function modeHeader(scope) {
  const own = Object.keys(modeOverrides(scope)).length;
  return `<div class="card scope">
    <div class="scopetitle">${MODES[scope].ic} ${esc(MODES[scope].name)} の設定</div>
    <p class="muted" style="margin:6px 0 0">このモードだけに効く設定である．このモードで使う項目だけを表示し，共通の設定と違う項目には ● を付ける．</p>
    <div class="row scopeacts">
      <a class="btn" href="#/${scope}">練習に戻る ▶</a>
      <button class="btn sub" data-act="clearMode" ${own ? '' : 'disabled'}>共通に戻す</button></div>
    <a class="tolink" href="#/settings">全モード共通の設定 ›</a>
  </div>`;
}

/**
 * 共通の設定画面に出す，個別の設定があるモードの一覧を作る．
 * @returns {string} HTML 文字列
 */
function overridesCard() {
  const ids = Object.keys(MODES).filter(id => Object.keys(modeOverrides(id)).length);
  const items = ids.map(id => `<li><a href="#/settings?m=${id}">● ${esc(MODES[id].name)}<span class="muted">（${Object.keys(modeOverrides(id)).length}項目）</span></a>
      <button class="mini" data-act="clearMode" data-m="${id}">共通に戻す</button></li>`).join('');
  const body = ids.length
    ? `<p class="muted" style="margin:0 0 6px">次のモードは個別の設定が優先される．</p><ul class="list ovlist">${items}</ul>`
    : '';
  return `<h2>モードごとの設定</h2><div class="card">${body}
    <p class="muted" style="margin:${ids.length ? '6px' : '0'} 0 0">練習画面の右上の ⚙ から，そのモードだけの設定（弦や範囲，サポートなど）を変えられる．</p></div>`;
}

/**
 * 設定の行を作る．モードを選んでいるときは，そのモードで使わない項目を出さず，個別の項目に ● を付ける．
 * @param {string|null} scope 対象のモード ID
 * @param {string} k 項目名（表示の判定に使う．複数の項目を扱う行は先頭の項目名）
 * @param {string} label 表示名
 * @param {string} ctrl 操作部の HTML
 * @returns {string} HTML 文字列（表示しない場合は空文字列）
 */
function row(scope, k, label, ctrl) {
  if (scope && !settingKeys(scope).includes(k)) return '';
  const own = scope && k in modeOverrides(scope) ? '<span class="own" title="このモードだけの設定">●</span>' : '';
  return `<div class="set"><label>${own}${label}</label>${ctrl}</div>`;
}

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
 * 「幹音のみ」の項目名．モードによって幹音に限るもの（音，ルート，キー）が違うため書き分ける．
 * @param {string|null} scope 対象のモード ID
 * @returns {string} 項目名
 */
function naturalLabel(scope) {
  if (['chord', 'chord-tones', 'chord-degree', 'circle'].includes(scope)) return '幹音のみ（ルートを幹音に）';
  if (['diatonic', 'analysis'].includes(scope)) return '幹音のみ（キーを幹音に）';
  return '幹音のみ（♯♭なし）';
}

/**
 * 初心者サポートのカードを作る．
 * @param {string|null} scope 対象のモード ID
 * @param {object} s 対象の実際の設定
 * @returns {string} HTML 文字列
 */
function assistCard(scope, s) {
  const keys = scope ? settingKeys(scope) : null;
  const presetKeys = Object.keys(PRESETS.first.v).filter(k => !keys || keys.includes(k));
  const rows = [
    presetKeys.length ? `<div class="set"><label>おまかせ</label>${seg('set', 'assistPreset', Object.entries(PRESETS).map(([k, p]) => [k, p.name]), currentPreset(s, keys))}</div>` : '',
    row(scope, 'naturalOnly', naturalLabel(scope), seg('set', 'naturalOnly', [[true, 'ON'], [false, 'OFF']], s.naturalOnly)),
    row(scope, 'landmark', '目印の音', landmarkSeg(s)),
    row(scope, 'stepGuide', '音の距離ガイド', seg('set', 'stepGuide', [[true, '表示'], [false, 'なし']], s.stepGuide)),
    row(scope, 'openLabels', '開放弦の音名', seg('set', 'openLabels', [[true, '表示'], [false, 'なし']], s.openLabels)),
    row(scope, 'explain', '回答後の解説', seg('set', 'explain', [[true, 'ON'], [false, 'OFF']], s.explain)),
    row(scope, 'chordTypes', 'コードの種類', seg('set', 'chordTypes', Object.entries(CHORD_SETS).map(([k, c]) => [k, c.name]), s.chordTypes)),
    row(scope, 'chordHint', 'コードのヒント', seg('set', 'chordHint', [[true, '表示'], [false, 'なし']], s.chordHint)),
    row(scope, 'scaleNames', 'スケールの音名', seg('set', 'scaleNames', [[true, '表示'], [false, 'なし']], s.scaleNames))
  ].join('');
  const help = scope ? '' : `<p class="muted" style="margin:6px 0 0">「はじめて」は 6・5弦，0〜7F，幹音のみ，目印C，距離ガイドと開放弦の音名あり，コードはメジャー・マイナーだけでヒントあり，スケールは弾く音名を表示．6・5弦はパワーコードやバレーコードのルートを置く弦なので，最初に覚えると効果が大きい．コードのヒントは，フォームのルートに R を付け，コードの作り方（度数）を示す．目印の音と，開放弦の音名を表示しているときの開放弦は，答えが見えているため出題しない．目印「幹音」は幹音のみが OFF のとき（♯♭だけを練習するとき）に選べる．目印や幹音のみ，弦の限定を使ったラウンドは，履歴に 🔰 が付く．</p>`;
  return `<h2>初心者サポート</h2><div class="card">${rows}${help}</div>`;
}

/**
 * 出題範囲のカードを作る（範囲を使わないモードでは空文字列）．
 * @param {string|null} scope 対象のモード ID
 * @param {object} s 対象の実際の設定
 * @returns {string} HTML 文字列
 */
function rangeCard(scope, s) {
  if (scope && !settingKeys(scope).includes('min')) return '';
  const strings = row(scope, 'strings', '弦', `<div class="seg">${[1, 2, 3, 4, 5, 6].map(n =>
    `<button class="${s.strings.includes(n) ? 'on' : ''}" data-act="string" data-v="${n}">${n}</button>`).join('')}</div>`);
  return `<h2>出題範囲</h2>
  <div class="card">
    ${row(scope, 'min', 'プリセット', seg('set', 'preset', [['0-5', '0〜5F'], ['0-7', '0〜7F'], ['0-12', '0〜12F'], ['5-12', '5〜12F']], s.min + '-' + s.max))}
    ${row(scope, 'min', 'フレット', `<div class="row">
      <select id="selMin" aria-label="最小フレット">${fretOptions(0, 12, s.min)}</select><span class="muted">〜</span>
      <select id="selMax" aria-label="最大フレット">${fretOptions(3, 15, s.max)}</select></div>`)}
    ${strings}
    ${scope ? '' : '<p class="muted" style="margin:6px 0 0">コードのモードは，範囲内に収まるフォームから出題する（弦の設定は使わない）．</p>'}
  </div>`;
}

/**
 * 練習のカードを作る．モードを選んでいるときは，問題数と苦手優先だけを表示する．
 * @param {string|null} scope 対象のモード ID
 * @param {object} s 対象の実際の設定
 * @returns {string} HTML 文字列
 */
function practiceCard(scope, s) {
  const global = scope ? '' : `
    <div class="set"><label>音名表記</label>${seg('set', 'naming', [['en', 'C D E'], ['ja', 'ドレミ']], s.naming)}</div>
    <div class="set"><label>構成音の答え方</label>${seg('set', 'tonesBy', [['mix', 'ミックス'], ['note', '音名'], ['deg', '度数']], s.tonesBy)}</div>
    <div class="set"><label>音を鳴らす</label>${seg('set', 'sound', [[true, 'ON'], [false, 'OFF']], s.sound)}</div>`;
  return `<h2>練習</h2>
  <div class="card">
    ${row(scope, 'perRound', '1回の問題数', seg('set', 'perRound', [[10, '10'], [20, '20'], [30, '30'], [50, '50']], s.perRound))}
    ${row(scope, 'smart', '苦手を多めに出す', seg('set', 'smart', [[true, 'ON'], [false, 'OFF']], s.smart))}${global}
  </div>`;
}

/**
 * 共通の設定でだけ表示するカード（リズム，進捗データ）を作る．
 * @param {object} s 共通の設定
 * @returns {string} HTML 文字列
 */
function globalCards(s) {
  return `<h2>リズム</h2>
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
}

/**
 * 設定画面を描画する．ハッシュで対象のモードを指定したときは，そのモードだけの設定を編集する．
 * @param {HTMLElement} el 描画先の要素
 * @returns {void}
 */
export function renderSettings(el) {
  const scope = settingScope();
  const s = settingsFor(scope);
  const hasOwn = Object.keys(MODES).some(id => Object.keys(modeOverrides(id)).length);
  const head = scope ? modeHeader(scope) : (hasOwn ? overridesCard() : '');
  const tail = scope ? '' : (hasOwn ? '' : overridesCard()) + globalCards(s);
  el.innerHTML = head + assistCard(scope, s) + rangeCard(scope, s) + practiceCard(scope, s) + tail;
  const selMin = el.querySelector('#selMin');
  if (!selMin) return;
  selMin.onchange = e => setRange(el, +e.target.value, settingsFor(scope).max);
  el.querySelector('#selMax').onchange = e => setRange(el, settingsFor(scope).min, +e.target.value);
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
  else { const m = settingScope(); writeSetting(m, 'min', min); writeSetting(m, 'max', max); save(); }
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
  if (act === 'set') applySetting(settingScope(), b.dataset.k, v);
  else if (act === 'string') toggleString(settingScope(), +v);
  else if (act === 'clearMode') clearOverrides(b.dataset.m || settingScope());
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
 * @param {string|null} scope 対象のモード ID（null なら共通の設定）
 * @param {string} k 設定名
 * @param {string} v ボタンの値
 * @returns {void}
 */
function applySetting(scope, k, v) {
  const put = (key, val) => writeSetting(scope, key, val);
  if (k === 'preset') { const [a, b] = v.split('-').map(Number); put('min', a); put('max', b); }
  else if (k === 'perRound') put('perRound', +v);
  else if (k === 'assistPreset') applyPreset(scope, PRESETS[v].v);
  else if (BOOL_KEYS.includes(k)) put(k, v === 'true');
  else put(k, v);
  const s = settingsFor(scope);
  if (s.naturalOnly && s.landmark === 'natural') put('landmark', 'ceg');
}

/**
 * 初心者サポートのプリセットを反映する．モードを選んでいるときは，そのモードで使う項目だけを書き込む．
 * @param {string|null} scope 対象のモード ID
 * @param {object} preset プリセットの値（項目名 → 値）
 * @returns {void}
 */
function applyPreset(scope, preset) {
  const keys = scope ? settingKeys(scope) : null;
  for (const [k, val] of Object.entries(preset)) {
    if (keys && !keys.includes(k)) continue;
    writeSetting(scope, k, Array.isArray(val) ? [...val] : val);
  }
}

/** ON/OFF（真偽値）として保存する設定． */
const BOOL_KEYS = ['smart', 'sound', 'naturalOnly', 'openLabels', 'explain', 'stepGuide', 'chordHint', 'scaleNames'];

/**
 * 出題する弦の ON/OFF を切り替える（最低1本は残す）．
 * @param {string|null} scope 対象のモード ID（null なら共通の設定）
 * @param {number} n 弦番号
 * @returns {void}
 */
function toggleString(scope, n) {
  const arr = [...settingsFor(scope).strings];
  if (arr.includes(n)) { if (arr.length > 1) arr.splice(arr.indexOf(n), 1); }
  else { arr.push(n); arr.sort(); }
  writeSetting(scope, 'strings', arr);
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
