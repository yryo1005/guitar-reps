/**
 * 練習モードの一覧（ID → モード定義）とカテゴリ．
 * ID はハッシュ（#/note など）と統計キーを兼ねる．
 */
import { note, find } from './fret.js';
import { interval, intervalFind, ear, intervalNote } from './interval.js';
import { chord, chordTones, chordDegree } from './chord.js';
import { scale } from './scale.js';
import { diatonic, analysis } from './diatonic.js';
import { circle } from './circle.js';

/** 出題形式（1問ずつ答える）のモード． */
export const MODES = {};
for (const m of [note, find, interval, intervalFind, intervalNote, ear, chord, chordTones, chordDegree, scale, diatonic, analysis, circle]) MODES[m.id] = m;

/** ホーム画面のカテゴリ．rhythm は出題エンジンではなく専用画面で動く． */
export const CATEGORIES = [
  { id: 'fret', name: '指板', modes: ['note', 'find'] },
  { id: 'interval', name: '度数', modes: ['interval', 'interval-find', 'interval-note', 'ear'] },
  { id: 'chord', name: 'コード', modes: ['chord', 'chord-tones', 'chord-degree'] },
  { id: 'scale', name: 'スケール', modes: ['scale'] },
  { id: 'diatonic', name: '理論（度数でつなぐ）', modes: ['diatonic', 'analysis', 'circle'] },
  { id: 'rhythm', name: 'リズム', modes: ['rhythm', 'score'] }
];

/**
 * モードごとの目標の回答時間（秒）．スコアは，正解で目標時間以内なら 100 点，目標時間の3倍で 50 点となる．
 * 複数の入力が必要なモード（構成音当て，スケール，度数分析，円でスケール）や，音を聞くモードは長めにする．
 */
export const TIME_GOAL = {
  note: 2.5, find: 3, interval: 3, 'interval-find': 4, 'interval-note': 4, ear: 4,
  chord: 4, 'chord-tones': 8, 'chord-degree': 3, scale: 15, diatonic: 4, analysis: 10, circle: 10
};

/** すべての出題モードで使う設定の項目． */
const COMMON_KEYS = ['perRound', 'smart'];
/** 指板の音名を扱うモードで使う設定の項目． */
const NOTE_KEYS = ['min', 'max', 'strings', 'naturalOnly', 'landmark', 'stepGuide', 'openLabels', 'explain'];
/** 度数のモードで使う設定の項目． */
const INTERVAL_KEYS = ['min', 'max', 'strings', 'naturalOnly', 'openLabels', 'explain'];
/** コードのモードで使う設定の項目． */
const CHORD_KEYS = ['min', 'max', 'naturalOnly', 'openLabels', 'explain', 'chordTypes', 'chordHint'];

/** モードごとに設定画面へ表示する項目（モードの設定で使う項目だけを表示する）． */
export const SETTING_USES = {
  note: NOTE_KEYS, find: NOTE_KEYS,
  interval: INTERVAL_KEYS, 'interval-find': INTERVAL_KEYS, 'interval-note': ['naturalOnly', 'stepGuide', 'explain'], ear: ['naturalOnly', 'explain'],
  chord: CHORD_KEYS, 'chord-tones': CHORD_KEYS, 'chord-degree': CHORD_KEYS,
  scale: ['min', 'max', 'naturalOnly', 'openLabels', 'explain', 'scaleNames'],
  diatonic: ['naturalOnly', 'chordTypes', 'explain'], analysis: ['naturalOnly', 'chordTypes', 'explain'], circle: ['naturalOnly', 'scaleNames', 'explain']
};

/**
 * モードで使う設定の項目を返す．
 * @param {string} id モード ID
 * @returns {string[]} 項目名の配列
 */
export function settingKeys(id) {
  return (SETTING_USES[id] || []).concat(COMMON_KEYS);
}

/** リズム練習の表示情報（ホーム・履歴で使う）． */
export const RHYTHM_INFO = { id: 'rhythm', name: 'リズム', ic: '🥁', desc: 'メトロノームに合わせてタップ．裏拍・16分・両手・テンポが変わるドリル' };
/** リズム譜の表示情報（リズム練習の課題「リズム譜」をホームから直接開く）． */
export const SCORE_INFO = { id: 'score', name: 'リズム譜', ic: '🎵', desc: 'ランダムなリズム譜を見てタップ．16分・3連符・タイ（長押し）' };

/**
 * モード ID から表示名を得る．
 * @param {string} id モード ID
 * @returns {string} 表示名
 */
export function modeName(id) {
  if (id === 'rhythm') return RHYTHM_INFO.name;
  if (id === 'score') return SCORE_INFO.name;
  return MODES[id] ? MODES[id].name : id;
}
