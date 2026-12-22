/**
 * 出題の選択（苦手優先の重み付きランダム）．
 */
import { S } from './store.js';

/**
 * 項目の統計から出題の重みを求める．正答率が低い・回答が遅い・未出題ほど大きい．
 * @param {{a:number,c:number,t:number}|undefined} st 項目の統計
 * @returns {number} 正の重み
 */
export function weightOf(st) {
  if (!S().smart) return 1;
  if (!st || !st.a) return 3;
  const a = (st.c + 1) / (st.a + 2);       // ラプラス平滑化した正答率
  const avg = st.t / st.a;                  // 平均回答時間（ms）
  return 0.4 + (1 - a) * 5 + Math.min(avg / 4000, 1.5);
}

/**
 * 重み付きで1つ選ぶ．直前と同じ項目は出にくくする．
 * @param {Array<*>} items 候補の配列（1件以上）
 * @param {function(*): string} keyOf 候補 → 統計キー
 * @param {Object<string, object>} table 統計テーブル
 * @param {string|null} [lastKey=null] 直前に出題したキー
 * @returns {*} 選ばれた候補
 */
export function wpick(items, keyOf, table, lastKey = null) {
  const ws = items.map(it => {
    const k = keyOf(it);
    const w = weightOf(table[k]);
    return k === lastKey && items.length > 1 ? w * 0.05 : w;
  });
  let r = Math.random() * ws.reduce((x, y) => x + y, 0);
  for (let i = 0; i < items.length; i++) {
    r -= ws[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

/**
 * 配列から一様ランダムに1つ選ぶ．
 * @param {Array<*>} arr 候補の配列
 * @returns {*} 選ばれた要素
 */
export function rand(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * 配列をシャッフルした新しい配列を返す（Fisher-Yates 法）．
 * @param {Array<*>} arr 元の配列
 * @returns {Array<*>} シャッフル済みの配列
 */
export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
