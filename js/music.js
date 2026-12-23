/**
 * 音楽理論の定数と計算（音名・度数・コード・コードフォーム）．
 * UI や保存処理には依存しない純粋なモジュール．
 */

/** 標準チューニングの開放弦の MIDI ノート番号（1弦=E4 … 6弦=E2）． */
export const OPEN = { 1: 64, 2: 59, 3: 55, 4: 50, 5: 45, 6: 40 };

export const N_SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const N_FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
export const N_JA = ['ド', 'ド♯', 'レ', 'レ♯', 'ミ', 'ファ', 'ファ♯', 'ソ', 'ソ♯', 'ラ', 'ラ♯', 'シ'];

/** コード名のルート表記（慣用的な異名同音を採用）． */
export const CHORD_ROOT = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

/** 音程（半音数 mod 12 をインデックスとする．0 は完全8度として扱う）． */
export const IV = [
  { k: '8', ja: '完全8度' }, { k: 'm2', ja: '短2度' }, { k: 'M2', ja: '長2度' }, { k: 'm3', ja: '短3度' },
  { k: 'M3', ja: '長3度' }, { k: 'P4', ja: '完全4度' }, { k: '♭5', ja: '減5度' }, { k: 'P5', ja: '完全5度' },
  { k: 'm6', ja: '短6度' }, { k: 'M6', ja: '長6度' }, { k: 'm7', ja: '短7度' }, { k: 'M7', ja: '長7度' }
];

/** 回答ボタンに並べる音程の順序（m2 → M7 → 8度）． */
export const IV_ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0];

/** コード内の度数表記（半音数をインデックスとする既定の表記）． */
export const DEG = ['R', '♭2', '2', '♭3', '3', '4', '♭5', '5', '♯5', '6', '♭7', '7'];
/** 度数ボタンの補助表記（異名の度数）． */
export const DEG_ALT = ['', '♭9', '9', '♯9', '', '11', '♯11', '', '♭6', '♭♭7', '', ''];

/**
 * コードの種類．tones は [半音数, 度数表記] の配列．
 * forms はフォーム表示に対応するルート弦の型（E=6弦ルート，A=5弦ルート，D=4弦ルート）．
 */
export const CHORD_TYPES = {
  maj: { sym: '', ja: 'メジャー', tones: [[0, 'R'], [4, '3'], [7, '5']] },
  m: { sym: 'm', ja: 'マイナー', tones: [[0, 'R'], [3, '♭3'], [7, '5']] },
  '7': { sym: '7', ja: 'セブンス', tones: [[0, 'R'], [4, '3'], [7, '5'], [10, '♭7']] },
  M7: { sym: 'M7', ja: 'メジャーセブンス', tones: [[0, 'R'], [4, '3'], [7, '5'], [11, '7']] },
  m7: { sym: 'm7', ja: 'マイナーセブンス', tones: [[0, 'R'], [3, '♭3'], [7, '5'], [10, '♭7']] },
  m7b5: { sym: 'm7♭5', ja: 'ハーフディミニッシュ', tones: [[0, 'R'], [3, '♭3'], [6, '♭5'], [10, '♭7']] },
  '6': { sym: '6', ja: 'シックス', tones: [[0, 'R'], [4, '3'], [7, '5'], [9, '6']] },
  sus4: { sym: 'sus4', ja: 'サスフォー', tones: [[0, 'R'], [5, '4'], [7, '5']] },
  dim7: { sym: 'dim7', ja: 'ディミニッシュセブンス', tones: [[0, 'R'], [3, '♭3'], [6, '♭5'], [9, '♭♭7']] },
  aug: { sym: 'aug', ja: 'オーギュメント', tones: [[0, 'R'], [4, '3'], [8, '♯5']] },
  dim: { sym: 'dim', ja: 'ディミニッシュ', tones: [[0, 'R'], [3, '♭3'], [6, '♭5']] }
};

/**
 * コードの種類ごとの聞こえ方と，その響きを生む音．
 * 響きの印象と結び付けて覚えるために解説で示す．
 */
export const CHORD_FEEL = {
  maj: '明るく安定した響き．3（長3度）が明るさを生む．',
  m: '暗く切ない響き．♭3（短3度）が暗さを生む．',
  '7': '明るさに少し濁りが混ざり，次のコードへ進みたくなる響き（ブルースでもおなじみ）．3と♭7の間の減5度が緊張を生む．',
  M7: '柔らかくおしゃれで，浮遊感のある響き．ルートの半音下の7が透明な濁りを加える．',
  m7: '暗さが和らいだ，落ち着いてしっとりした響き．♭7がマイナーの角を丸める．',
  m7b5: '暗く不安定で，次へ進みたくなる響き．♭5が不安定さを生む．',
  '6': '明るくのどかで，どこか懐かしい響き．6が甘さを加える．',
  sus4: '3が無いので明るくも暗くもない，宙に浮いた響き．4が3へ戻りたくなる．',
  dim7: '非常に不安定で緊迫した響き．短3度を3つ積み重ねた形．',
  aug: '不思議でふわっと広がる，落ち着かない響き．♯5が上へ引っ張る．',
  dim: '暗く不安定で，すぐ次へ進みたくなる響き．♭5が緊張を生む．'
};

/** コードフォームを持つ（コード名当て・フォーム内の度数で使う）コードの種類． */
export const FORM_TYPES = ['maj', 'm', '7', 'M7', 'm7', 'm7b5'];

/** スケール（ルートからの半音数，1オクターブ7音）． */
export const SCALES = {
  major: { name: 'メジャー・スケール', short: 'メジャー', steps: [0, 2, 4, 5, 7, 9, 11] },
  minor: { name: 'ナチュラル・マイナー・スケール', short: 'マイナー', steps: [0, 2, 3, 5, 7, 8, 10] }
};

/** 各型のルート弦． */
export const FORM_ROOT_STRING = { E: 6, A: 5, D: 4 };

/**
 * 移動可能なコードフォーム．値は弦番号 → ルートのフレットからの相対フレット．
 * 記載のない弦はミュートする．
 */
export const SHAPES = {
  maj: {
    E: { 6: 0, 5: 2, 4: 2, 3: 1, 2: 0, 1: 0 },
    A: { 5: 0, 4: 2, 3: 2, 2: 2, 1: 0 },
    D: { 4: 0, 3: 2, 2: 3, 1: 2 }
  },
  m: {
    E: { 6: 0, 5: 2, 4: 2, 3: 0, 2: 0, 1: 0 },
    A: { 5: 0, 4: 2, 3: 2, 2: 1, 1: 0 },
    D: { 4: 0, 3: 2, 2: 3, 1: 1 }
  },
  '7': {
    E: { 6: 0, 5: 2, 4: 0, 3: 1, 2: 0, 1: 0 },
    A: { 5: 0, 4: 2, 3: 0, 2: 2, 1: 0 },
    D: { 4: 0, 3: 2, 2: 1, 1: 2 }
  },
  M7: {
    E: { 6: 0, 4: 1, 3: 1, 2: 0 },
    A: { 5: 0, 4: 2, 3: 1, 2: 2, 1: 0 },
    D: { 4: 0, 3: 2, 2: 2, 1: 2 }
  },
  m7: {
    E: { 6: 0, 5: 2, 4: 0, 3: 0, 2: 0, 1: 0 },
    A: { 5: 0, 4: 2, 3: 0, 2: 1, 1: 0 },
    D: { 4: 0, 3: 2, 2: 1, 1: 1 }
  },
  m7b5: {
    E: { 6: 0, 4: 0, 3: 0, 2: -1 },
    A: { 5: 0, 4: 1, 3: 0, 2: 1 }
  }
};

/**
 * 弦とフレットから MIDI ノート番号を求める．
 * @param {number} s 弦番号（1〜6）
 * @param {number} f フレット番号（0=開放）
 * @returns {number} MIDI ノート番号
 */
export function midi(s, f) {
  return OPEN[s] + f;
}

/**
 * 弦とフレットからピッチクラス（0=C … 11=B）を求める．
 * @param {number} s 弦番号（1〜6）
 * @param {number} f フレット番号
 * @returns {number} ピッチクラス（0〜11）
 */
export function pcOf(s, f) {
  return midi(s, f) % 12;
}

/**
 * 2つの MIDI ノート間の音程を半音数 mod 12 で求める．
 * @param {number} from 基準音の MIDI ノート番号
 * @param {number} to 対象音の MIDI ノート番号
 * @returns {number} 0〜11 の半音数（0 は同音または完全8度）
 */
export function ivBetween(from, to) {
  return (((to - from) % 12) + 12) % 12;
}

/**
 * コード名を作る（例：pc=9, type='m7' → 'Am7'）．
 * @param {number} pc ルートのピッチクラス
 * @param {string} type CHORD_TYPES のキー
 * @returns {string} コード名
 */
export function chordName(pc, type) {
  return CHORD_ROOT[pc] + CHORD_TYPES[type].sym;
}

/**
 * コードの構成音のピッチクラスを求める．
 * @param {number} pc ルートのピッチクラス
 * @param {string} type CHORD_TYPES のキー
 * @returns {number[]} 構成音のピッチクラスの配列（ルートから順）
 */
export function chordPcs(pc, type) {
  return CHORD_TYPES[type].tones.map(([semi]) => (pc + semi) % 12);
}

/**
 * フォームの型とルートのフレットから，実際に押さえる位置（ボイシング）を作る．
 * @param {string} type FORM_TYPES のキー
 * @param {string} form 'E' | 'A' | 'D'
 * @param {number} r ルート弦上のルートのフレット
 * @returns {{type:string, form:string, r:number, rootPc:number,
 *   notes:{s:number, f:number, semi:number, deg:string}[], muted:number[]}} ボイシング
 */
export function voicing(type, form, r) {
  const shape = SHAPES[type][form];
  const rootS = FORM_ROOT_STRING[form];
  const rootMidi = midi(rootS, r);
  const degOf = new Map(CHORD_TYPES[type].tones);
  const notes = [];
  const muted = [];
  for (let s = 1; s <= 6; s++) {
    if (!(s in shape)) { muted.push(s); continue; }
    const f = r + shape[s];
    const semi = ivBetween(rootMidi, midi(s, f));
    notes.push({ s, f, semi, deg: degOf.get(semi) });
  }
  return { type, form, r, rootPc: rootMidi % 12, notes, muted };
}

/**
 * 指定のフレット範囲に収まるボイシングをすべて列挙する．
 * @param {number} min 範囲の最小フレット
 * @param {number} max 範囲の最大フレット
 * @param {string[]} [types=FORM_TYPES] 対象とするコードの種類
 * @returns {object[]} voicing() の戻り値の配列
 */
export function voicingsInRange(min, max, types = FORM_TYPES) {
  const out = [];
  for (const type of types) {
    for (const form in SHAPES[type]) {
      const offs = Object.values(SHAPES[type][form]);
      const lo = Math.min(...offs);
      const hi = Math.max(...offs);
      for (let r = Math.max(min - lo, 0); r + hi <= max; r++) out.push(voicing(type, form, r));
    }
  }
  return out;
}
