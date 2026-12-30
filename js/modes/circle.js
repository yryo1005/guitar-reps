/**
 * 円でスケール：12音を円に並べ，スケールの音を円の上で選ぶ．
 * スケールを「円の上で回せる型」として見る覚え方と，5度ずつたどると星形になる一筆書きを示す．
 */
import { S, state } from '../store.js';
import { pluck } from '../audio.js';
import { wpick, rand } from '../pick.js';
import { esc } from '../ui.js';
import { spellTone, naturalOnly } from '../assist.js';
import { CIRCLE_SCALES, KEYS, circleLabel, usesFlats, circlePos, fifthsOrder } from '../theory.js';

/** マイナー系のスケールで出題するルート（A，E，B，D，G，C，F）． */
const MINOR_ROOTS = [9, 4, 11, 2, 7, 0, 5];
/** ペンタトニックの度数（音名の綴りに使う）． */
const PENTA_DEGS = { majPenta: [1, 2, 3, 5, 6], minPenta: [1, 3, 4, 5, 7] };
/** 円の大きさ（viewBox の一辺，中心，音を置く半径）． */
const SIZE = 320;
const C = SIZE / 2;
const R = 122;

/**
 * スケールの音のピッチクラス．
 * @param {number} root ルート
 * @param {string} type CIRCLE_SCALES のキー
 * @returns {number[]} ピッチクラスの配列（ルートから順）
 */
export function scalePcs(root, type) {
  return CIRCLE_SCALES[type].steps.map(s => (root + s) % 12);
}

/**
 * スケールの音名を，度数に合った文字で並べる．
 * @param {number} root ルート
 * @param {string} type CIRCLE_SCALES のキー
 * @returns {string[]} 音名の配列
 */
export function scaleSpelled(root, type) {
  const steps = CIRCLE_SCALES[type].steps;
  const degs = PENTA_DEGS[type] || steps.map((_, i) => i + 1);
  return steps.map((s, i) => spellTone(root, s, String(degs[i])));
}

/**
 * 隣り合う音の距離の並び（全・半・1音半）．
 * @param {string} type CIRCLE_SCALES のキー
 * @returns {string} '全全半全全全半' など
 */
function stepWords(type) {
  const st = [...CIRCLE_SCALES[type].steps, 12];
  return st.slice(1).map((v, i) => ({ 1: '半', 2: '全', 3: '1音半' }[v - st[i]])).join('・');
}

/**
 * 円の SVG を作る．
 * @param {object} q 問題
 * @param {object|null} fb フィードバック
 * @param {Set<number>} sel 選択中の音
 * @returns {string} SVG 文字列
 */
function circleSvg(q, fb, sel) {
  const ans = new Set(q.answer);
  let g = `<svg class="circle" viewBox="0 0 ${SIZE} ${SIZE}" role="group" aria-label="12音の円">`;
  g += `<circle class="ring" cx="${C}" cy="${C}" r="${R}"/>`;
  if (fb) {
    const pts = fifthsOrder(q.answer).map(p => circlePos(p, R, C));
    g += `<polyline class="star" points="${pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}"/>`;
  }
  for (let pc = 0; pc < 12; pc++) {
    const p = circlePos(pc, R, C);
    let cls = sel.has(pc) ? 'sel' : '';
    if (fb) cls = ans.has(pc) ? (sel.has(pc) ? 'ok' : 'missed') : (sel.has(pc) ? 'ng' : '');
    if (pc === q.root) cls += ' root';
    g += `<g class="ans cn ${cls}" data-v="${pc}" role="button" aria-label="${esc(circleLabel(pc, q.flat))}">`;
    g += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="24"/>`;
    g += `<text x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}">${esc(circleLabel(pc, q.flat))}</text></g>`;
  }
  return g + '</svg>';
}

/** 円でスケール：12音の円の上で，スケールの音をすべて選ぶ． */
export const circle = {

  /**
   * ヒント用に正解の回答値を返す．
   * @param {object} q 問題
   * @returns {*} 正解の回答値
   */
  answerOf(q) {
    return [...q.answer];
  },
  id: 'circle', cat: 'diatonic', name: '円でスケール', ic: '⭕', desc: '12音の円の上でスケールの音を選ぶ（5度でたどると星形）',
  multi: true,
  assist: () => (S().scaleNames ? 'スケールの型' : ''),

  /**
   * 問題を作る．スケールの種類ごとの成績で重み付けし，ルートはランダムに選ぶ．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {object} 問題（type, root, flat, answer）
   */
  gen(lastKey) {
    const type = wpick(Object.keys(CIRCLE_SCALES), t => t, state.stats.circle, lastKey);
    const minor = type === 'minor' || type === 'minPenta';
    const root = rand(naturalOnly(minor ? MINOR_ROOTS : KEYS));      // 幹音のみならルートを幹音に限る
    return { key: type, type, root, flat: usesFlats(root, type), answer: scalePcs(root, type) };
  },

  /**
   * 画面の内容を作る．
   * @param {object} q 問題
   * @param {object|null} fb フィードバック
   * @param {Set<number>} sel 選択中の音
   * @returns {object} 画面の構成要素
   */
  view(q, fb, sel) {
    const n = q.answer.length;
    const tip = S().scaleNames && !fb ? `型：${stepWords(q.type)}．` : '';
    let body = `<div class="circlewrap">${circleSvg(q, fb, sel)}</div>`;
    body += `<button class="btn submit" data-act="submit" ${fb ? 'disabled' : ''}>決定（${sel.size}/${n}つ選択中）</button>`;
    return {
      prompt: `${spellTone(q.root, 0, '1')} ${CIRCLE_SCALES[q.type].name}の${n}音は？`,
      board: null,
      hint: `${tip}円の上で${n}つ選んで「決定」（太い枠がルート）`,
      body
    };
  },

  /**
   * 回答を判定する（選んだ音の集合が完全に一致すれば正解）．
   * @param {object} q 問題
   * @param {number[]} v 選んだ音
   * @returns {{ok:boolean, val:number[], msg:string, extra:string}} 判定結果
   */
  judge(q, v) {
    const base = 48 + q.root + (q.root > 6 ? 0 : 12);
    CIRCLE_SCALES[q.type].steps.forEach((st, i) => pluck(base + st, i * 0.15, 0.25));
    const a = [...q.answer].sort((x, y) => x - y).join(',');
    const b = [...v].sort((x, y) => x - y).join(',');
    const names = scaleSpelled(q.root, q.type);
    const msg = `${names[0]} ${CIRCLE_SCALES[q.type].name}：${names.join(' ')}`;
    return { ok: a === b, val: v, msg, extra: S().explain ? explainCircle(q) : '' };
  },

  /**
   * 間違えた問題の一覧用ラベル．
   * @param {object} q 問題
   * @returns {string} ラベル
   */
  miss(q) {
    const names = scaleSpelled(q.root, q.type);
    return `${names[0]} ${CIRCLE_SCALES[q.type].name}：${names.join(' ')}`;
  }
};

/**
 * 回答後の解説（型，5度の一筆書き，ペンタトニックと開放弦，平行調）．
 * @param {object} q 問題
 * @returns {string} 解説文
 */
function explainCircle(q) {
  const order = fifthsOrder(q.answer).map(p => circleLabel(p, q.flat)).join('→');
  const lines = [`型：${stepWords(q.type)}`, `5度ずつたどると一筆書き：${order}（線が星形になる）`];
  if (q.type === 'majPenta' || q.type === 'minPenta') {
    lines.push('ギターの開放弦の E・A・D・G・B は，G メジャー／E マイナー・ペンタトニックの5音');
  } else {
    const rel = q.type === 'major' ? (q.root + 9) % 12 : (q.root + 3) % 12;
    const relName = spellTone(q.root, (rel - q.root + 12) % 12, q.type === 'major' ? '6' : '3');
    lines.push(q.type === 'major'
      ? `${relName} マイナーと同じ7音（型の始まる位置が6番目の音になるだけ）`
      : `${relName} メジャーと同じ7音（型の始まる位置が3番目の音になるだけ）`);
  }
  return lines.join('\n');
}
