/**
 * 練習モードの一覧（ID → モード定義）とカテゴリ．
 * ID はハッシュ（#/note など）と統計キーを兼ねる．
 */
import { note, find } from './fret.js';
import { interval, intervalFind, ear } from './interval.js';
import { chord, chordTones, chordDegree } from './chord.js';
import { scale } from './scale.js';
import { diatonic, analysis } from './diatonic.js';
import { circle } from './circle.js';

/** 出題形式（1問ずつ答える）のモード． */
export const MODES = {};
for (const m of [note, find, interval, intervalFind, ear, chord, chordTones, chordDegree, scale, diatonic, analysis, circle]) MODES[m.id] = m;

/** ホーム画面のカテゴリ．rhythm は出題エンジンではなく専用画面で動く． */
export const CATEGORIES = [
  { id: 'fret', name: '指板', modes: ['note', 'find'] },
  { id: 'interval', name: '度数', modes: ['interval', 'interval-find', 'ear'] },
  { id: 'chord', name: 'コード', modes: ['chord', 'chord-tones', 'chord-degree'] },
  { id: 'scale', name: 'スケール', modes: ['scale'] },
  { id: 'diatonic', name: '理論（度数でつなぐ）', modes: ['diatonic', 'analysis', 'circle'] },
  { id: 'rhythm', name: 'リズム', modes: ['rhythm', 'score'] }
];

/** リズム練習の表示情報（ホーム・履歴で使う）． */
export const RHYTHM_INFO = { id: 'rhythm', name: 'リズム', ic: '🥁', desc: 'メトロノームに合わせてタップ．裏拍・16分・両手・テンポが変わるドリル' };
/** リズム譜の表示情報（リズム練習の課題「リズム譜」をホームから直接開く）． */
export const SCORE_INFO = { id: 'score', name: 'リズム譜', ic: '🎵', desc: 'ランダムなリズム譜を見てタップ．初級〜上級（16分）' };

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
