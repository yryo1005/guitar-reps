/**
 * 進捗データと設定の保存（localStorage）．
 * データは versioned JSON（v フィールド）で保持し，読み込み時にマイグレーションする．
 */

/** 保存キー．同一オリジンの他リポジトリと衝突しないよう接頭辞を付ける． */
export const KEY = 'guitarReps.v1';
/** プロトタイプ（index.html 仮版）の保存キー．初回起動時に取り込む． */
const LEGACY_KEY = 'fretTrainer.v1';
/** 現在のデータ形式のバージョン． */
export const VERSION = 1;

/** 1問ごとの統計を持つ練習モードの ID． */
export const QUIZ_MODE_IDS = [
  'note', 'find', 'interval', 'interval-find', 'interval-note', 'ear', 'chord', 'chord-tones', 'chord-degree', 'scale', 'diatonic', 'analysis', 'circle'
];

const MAX_ROUNDS = 300;
const MAX_RHYTHM = 300;

/**
 * 初期状態のデータを作る．
 * @returns {object} 既定値で埋めた状態オブジェクト
 */
export function defaults() {
  const stats = {};
  for (const id of QUIZ_MODE_IDS) stats[id] = {};
  return {
    v: VERSION,
    settings: {
      min: 0, max: 12, strings: [1, 2, 3, 4, 5, 6], naming: 'en', sound: true,
      perRound: 20, smart: true, tonesBy: 'mix',
      bpm: 80, pattern: 'q', bars: 8, latency: 0,
      rHands: false, rTempo: 'fixed', bpmMin: 60, bpmMax: 120, drillN: 8, rRandom: false, rClick: 'always', rLevel: 1,
      naturalOnly: false, landmark: 'none', openLabels: false, explain: true, stepGuide: false,
      chordTypes: 'all', chordHint: false, scaleNames: false,
      modes: {}, favorites: [], perMode: true
    },
    stats,
    days: {},
    rounds: [],
    rhythm: []
  };
}

/** モードごとに上書きできる設定の項目． */
export const MODE_KEYS = [
  'min', 'max', 'strings', 'naturalOnly', 'landmark', 'stepGuide', 'openLabels', 'explain',
  'chordTypes', 'chordHint', 'scaleNames', 'perRound', 'smart'
];

/**
 * 練習の設定を，全モード共通の値からモードごとの値へ移す（共通の設定は廃止した）．
 * 共通の値が既定値と違う項目は，その項目を持っていないモードの設定へ写し，共通の値は既定値に戻す．
 * 実際に使われる設定は変わらない．モードの設定のうち既定値と同じ項目は消す．
 * @param {object} st 設定（settings）．書き換える
 * @returns {object} 同じ設定
 */
function toPerMode(st) {
  const d = defaults().settings;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const modes = st.modes || (st.modes = {});
  if (!st.perMode) {
    const diff = MODE_KEYS.filter(k => k in st && !same(st[k], d[k]));
    for (const id of QUIZ_MODE_IDS) {
      const own = modes[id] || {};
      for (const k of diff) if (!(k in own)) own[k] = st[k];
      modes[id] = own;
    }
    for (const k of diff) st[k] = d[k];
    st.perMode = true;
  }
  for (const id of Object.keys(modes)) {
    for (const k of Object.keys(modes[id])) if (same(modes[id][k], d[k])) delete modes[id][k];
    if (!Object.keys(modes[id]).length) delete modes[id];
  }
  return st;
}

/**
 * バージョンごとのマイグレーション関数．キーは移行元のバージョン．
 * 形式を変更する場合は VERSION を上げ，ここに「旧 → 新」の変換を追加する．
 * @type {Object<number, function(object): object>}
 */
const MIGRATIONS = {
  // 例：1: s => { s.newField = ...; s.v = 2; return s; }
};

/**
 * 任意の版の保存データを現在の形式に変換し，欠けている項目を既定値で補う．
 * @param {object} raw JSON.parse した保存データ
 * @returns {object} 現在の形式の状態オブジェクト
 * @throws {Error} 形式が不正な場合
 */
export function migrate(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.v !== 'number') throw new Error('invalid data');
  let s = JSON.parse(JSON.stringify(raw));
  while (s.v < VERSION) {
    const fn = MIGRATIONS[s.v];
    if (!fn) throw new Error('no migration from v' + s.v);
    s = fn(s);
  }
  if (s.v > VERSION) throw new Error('newer version');
  return normalize(s);
}

/**
 * 現在の版のデータについて，欠けている項目を既定値で補う．
 * @param {object} s 状態オブジェクト（現在の版）
 * @returns {object} 補完済みの状態オブジェクト
 */
function normalize(s) {
  const d = defaults();
  const stats = Object.assign(d.stats, s.stats || {});
  return {
    v: VERSION,
    settings: toPerMode(Object.assign(d.settings, s.settings || {}, { perMode: !!(s.settings && s.settings.perMode) })),
    stats,
    days: s.days || {},
    rounds: Array.isArray(s.rounds) ? s.rounds : [],
    rhythm: Array.isArray(s.rhythm) ? s.rhythm : []
  };
}

/**
 * プロトタイプ版の保存データを現在の形式へ変換する．
 * @param {object} old プロトタイプの保存データ（v:1, stats:{note,find,interval}）
 * @returns {object} 現在の形式の状態オブジェクト
 */
function fromLegacy(old) {
  const s = defaults();
  const keep = ['min', 'max', 'strings', 'naming', 'sound', 'perRound', 'smart'];
  for (const k of keep) if (old.settings && k in old.settings) s.settings[k] = old.settings[k];
  for (const m of ['note', 'find', 'interval']) s.stats[m] = (old.stats && old.stats[m]) || {};
  s.days = old.days || {};
  s.rounds = old.rounds || [];
  s.settings.perMode = false;
  toPerMode(s.settings);
  return s;
}

/**
 * localStorage から状態を読み込む．無い場合はプロトタイプのデータ，それも無ければ既定値を使う．
 * @returns {object} 状態オブジェクト
 */
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw));
    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY));
    if (legacy && legacy.v === 1 && legacy.stats) return fromLegacy(legacy);
  } catch (e) {
    console.warn('保存データを読み込めませんでした', e);
  }
  return defaults();
}

/** アプリ全体で共有する状態（ES Modules のライブバインディングで参照される）． */
export let state = load();

/**
 * 状態を localStorage に保存する．
 * @returns {void}
 */
export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('保存に失敗しました', e);
  }
}


/** 練習中のモード ID（モードごとの設定を S() に反映する．練習中でなければ null）． */
let activeMode = null;

/**
 * 練習中のモードを設定する．以降の S() はそのモードの設定を返す．
 * @param {string|null} id モード ID（練習中でなければ null）
 * @returns {void}
 */
export function setActiveMode(id) {
  activeMode = id;
}

/**
 * モードの設定の上書き（無ければ空のオブジェクト）を返す．
 * @param {string} id モード ID
 * @returns {object} 項目名 → 値
 */
export function modeOverrides(id) {
  const all = state.settings.modes || {};
  return all[id] || {};
}

/**
 * モードの実際の設定（既定値にモードの設定を重ねたもの）を返す．
 * @param {string|null} id モード ID（null ならアプリ全体の設定そのもの）
 * @returns {object} 設定（id を指定したときは複製）
 */
export function settingsFor(id) {
  if (!id) return state.settings;
  const own = modeOverrides(id);
  if (!Object.keys(own).length) return state.settings;
  return Object.assign({}, state.settings, own);
}

/**
 * 設定の値を書き込む．モード ID を指定したときは，そのモードの上書きとして保存する．
 * @param {string|null} id モード ID（null ならアプリ全体の設定）
 * @param {string} k 項目名
 * @param {*} v 値
 * @returns {void}
 */
export function writeSetting(id, k, v) {
  if (!id || !MODE_KEYS.includes(k)) { state.settings[k] = v; return; }
  const all = state.settings.modes || (state.settings.modes = {});
  const own = all[id] = all[id] || {};
  if (JSON.stringify(v) === JSON.stringify(defaults().settings[k])) delete own[k];   // 既定値と同じなら持たない
  else own[k] = v;
  if (!Object.keys(own).length) delete all[id];
}

/**
 * モードの設定を消し，初期値に戻す．
 * @param {string} id モード ID
 * @returns {void}
 */
export function clearOverrides(id) {
  if (state.settings.modes) delete state.settings.modes[id];
}

/**
 * 設定オブジェクトを返す．練習中は，そのモードの上書きを重ねた設定を返す（この場合は読み取り専用の複製）．
 * @returns {object} 設定
 */
export function S() {
  const s = settingsFor(activeMode);
  return forceExplain ? Object.assign({}, s, { explain: true }) : s;
}

/** ヒントを表示している間は，解説の設定によらず解説を出す． */
let forceExplain = false;

/**
 * 解説の設定によらず解説を出すかを切り替える（ヒントを表示している間だけ true にする）．
 * @param {boolean} on true なら解説を必ず出す
 * @returns {void}
 */
export function setForceExplain(on) {
  forceExplain = !!on;
}

/**
 * 日付を 'YYYY-MM-DD' のキーにする．
 * @param {Date} d 日付
 * @returns {string} 日付キー
 */
export function dkey(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/**
 * 今日の日付キーを返す．
 * @returns {string} 'YYYY-MM-DD'
 */
export function today() {
  return dkey(new Date());
}

/**
 * 今日のレップ数（回答数）と正解数を加算する．
 * @param {number} a 加算する回答数
 * @param {number} c 加算する正解数
 * @returns {void}
 */
export function addDay(a, c) {
  const d = state.days[today()] || (state.days[today()] = { a: 0, c: 0 });
  d.a += a;
  d.c += c;
}

/**
 * 1問の回答結果を記録して保存する．
 * @param {string} mode 練習モードの ID
 * @param {string} key 出題項目のキー（ポジション，度数，コード等）
 * @param {boolean} ok 正解なら true
 * @param {number} ms 回答時間（ミリ秒）
 * @returns {void}
 */
export function recordAnswer(mode, key, ok, ms) {
  const t = state.stats[mode] || (state.stats[mode] = {});
  const st = t[key] || (t[key] = { a: 0, c: 0, t: 0 });
  st.a++;
  if (ok) st.c++;
  st.t += Math.min(Math.round(ms), 15000);
  addDay(1, ok ? 1 : 0);
  save();
}

/**
 * ラウンドの結果を履歴に追加して保存する．
 * @param {{mode:string, n:number, c:number, ms:number}} r ラウンドの結果
 * @returns {void}
 */
export function pushRound(r) {
  state.rounds.push(Object.assign({ date: today() }, r));
  if (state.rounds.length > MAX_ROUNDS) state.rounds = state.rounds.slice(-MAX_ROUNDS);
  save();
}

/**
 * リズム練習のセッション結果を追加して保存する．
 * @param {object} sess セッション結果（bpm, pattern, n, perfect, good, miss, extra, mean, sd）
 * @returns {void}
 */
export function pushRhythm(sess) {
  state.rhythm.push(Object.assign({ date: today() }, sess));
  if (state.rhythm.length > MAX_RHYTHM) state.rhythm = state.rhythm.slice(-MAX_RHYTHM);
  save();
}

/**
 * 状態を JSON 文字列に書き出す．
 * @returns {string} 整形済み JSON
 */
export function exportJSON() {
  return JSON.stringify(state, null, 1);
}

/**
 * JSON 文字列を読み込み，現在の状態を置き換えて保存する．
 * @param {string} text 書き出したファイルの内容
 * @returns {void}
 * @throws {Error} 形式が不正な場合
 */
export function importJSON(text) {
  const raw = JSON.parse(text);
  if (!raw || !raw.stats) throw new Error('invalid data');
  state = migrate(raw);
  save();
}

/**
 * 設定を残して進捗だけを消去する．
 * @returns {void}
 */
export function resetProgress() {
  const keep = state.settings;
  state = defaults();
  state.settings = keep;
  save();
}
