# Guitar Reps

Guitar Reps は，ギターの指板の音名，度数，コード，リズムを，1回数分の反復練習（レップ）で身につけるためのブラウザアプリである．
静的ファイル（HTML，CSS，JavaScript）のみで構成され，サーバー，データベース，外部 API，外部ライブラリ，音源ファイルを使用しない．
音は Web Audio API で合成し，進捗はブラウザの `localStorage` に保存する．
公開先は GitHub Pages（`https://yryo1005.github.io/guitar-reps/`）を想定している．

## 1. ディレクトリとファイルの役割

```text
./
├── index.html               # 単一ページの骨格（ヘッダー，ナビ，描画領域）
├── css/style.css            # モバイルファーストのダークテーマ
├── js/
│   ├── main.js              # エントリポイント．ハッシュルーティングとイベントの振り分け
│   ├── store.js             # 保存データ（versioned JSON）の読み書き，マイグレーション，記録
│   ├── music.js             # 音名・度数・コード・コードフォームの定義と計算（純粋関数）
│   ├── audio.js             # 撥弦音とメトロノームの合成，入力時刻の AudioContext 時刻への換算
│   ├── fretboard.js         # 共通の指板描画コンポーネント（SVG 文字列を生成）
│   ├── pick.js              # 苦手優先の重み付きランダム出題
│   ├── assist.js            # 初心者サポート（幹音のみ，目印の音，回答後の解説，プリセット）
│   ├── ui.js                # 表記・色・集計などの表示用ユーティリティ
│   ├── quiz.js              # 出題エンジン（ラウンドの進行，回答の記録，結果画面）
│   ├── rhythm.js            # リズム練習（準備画面，タップ判定，キャリブレーション，結果）
│   ├── rhythm_plan.js       # リズムの進行表（問題ごとのテンポ・課題，目標時刻，クリック）
│   ├── modes/
│   │   ├── index.js         # モード一覧とホームのカテゴリ
│   │   ├── fret.js          # 指板：音名当て，位置探し
│   │   ├── interval.js      # 度数：度数当て，度数位置探し，耳で度数
│   │   └── chord.js         # コード：コード名当て，構成音当て，フォーム内の度数
│   └── views/
│       ├── home.js          # ホーム画面
│       ├── progress.js      # 進捗画面
│       └── settings.js      # 設定画面（書き出し・読み込み・リセットを含む）
├── manifest.webmanifest     # PWA のマニフェスト
├── sw.js                    # Service Worker（ネットワーク優先，オフライン時のみキャッシュ）
├── icons/                   # アプリのアイコン（SVG と PNG）
├── .nojekyll                # GitHub Pages で Jekyll 処理を無効にする
├── tests/test_app.py        # E2E テスト（Playwright + pytest）
├── requirements_e2e.txt     # E2E テスト用 Python 環境のライブラリ
├── .orders/                 # 作業の指示書
└── .reports/                # 作業のレポートとその図
```

## 2. 主要なモジュールの関係

アプリ全体の依存関係を以下に示す．
矢印は「import する側 → される側」を表す．
`main.js` がハッシュを読み取り，出題形式のモードであれば `quiz.js` に，リズムであれば `rhythm.js` に，それ以外は各画面（`views/`）に描画を任せる．

```mermaid
graph TD
  main[main.js<br>ルーティング] --> quiz[quiz.js<br>出題エンジン]
  main --> rhythm[rhythm.js<br>リズム練習]
  main --> home[views/home.js]
  main --> progress[views/progress.js]
  main --> settings[views/settings.js]
  quiz --> modes[modes/index.js]
  modes --> fret[modes/fret.js]
  modes --> interval[modes/interval.js]
  modes --> chord[modes/chord.js]
  fret & interval & chord --> music[music.js<br>音楽理論]
  fret & interval & chord --> pick[pick.js<br>重み付き出題]
  fret & interval & chord --> audio[audio.js<br>音の合成]
  fret --> assist[assist.js<br>初心者サポート]
  home & settings --> assist
  quiz --> fb[fretboard.js<br>指板描画]
  progress --> fb
  rhythm --> audio
  rhythm --> plan[rhythm_plan.js<br>リズムの進行表]
  quiz & rhythm & home & progress & settings --> store[store.js<br>保存]
  quiz & home & progress & settings & fb --> ui[ui.js]
```

出題形式のモードは，すべて同じインターフェースを実装する．
出題エンジンは，このインターフェースだけを通してモードを呼び出すため，新しいモードは `modes/` にオブジェクトを追加し，`modes/index.js` に登録するだけで追加できる．

| メンバー | 役割 |
| :---: | :--- |
| `id`, `cat`, `name`, `ic`, `desc` | モード ID（ハッシュと統計キーを兼ねる），カテゴリ，表示名，アイコン，説明 |
| `gen(lastKey)` | 問題を作る．戻り値は統計キー `key` を含む |
| `view(q, fb, sel)` | 問い，指板の描画オプション，回答ボタンの HTML を返す |
| `judge(q, val)` | 回答を判定し，音を鳴らし，正誤と表示文を返す |
| `miss(q)` | 結果画面の「間違えた問題」に載せる文を返す |
| `multi`, `onShow`, `play` | 複数選択の有無，表示時の処理，再生ボタンの処理（任意） |
| `assist()` | 有効な初心者サポートの内容を返す（任意．ラウンド履歴に記録される） |

`judge` の戻り値に `extra` を含めると，回答後に解説として表示され，待ち時間が延び，「次へ」ボタンで先に進めるようになる．
1問の流れは，`gen` による出題，`view` による描画，ユーザーの回答，`judge` による判定，`store.recordAnswer` による記録，`view` によるフィードバックの描画，待ち時間の後の次の問題，の順である．

## 3. ルーティング

画面はハッシュで切り替わり，各モードを URL で直接開くことができる．

| ハッシュ | 画面 |
| :---: | :--- |
| `#/` | ホーム |
| `#/note`，`#/find` | 指板：音名当て，位置探し |
| `#/interval`，`#/interval-find`，`#/ear` | 度数：度数当て，度数位置探し，耳で度数 |
| `#/chord`，`#/chord-tones`，`#/chord-degree` | コード：コード名当て，構成音当て，フォーム内の度数 |
| `#/rhythm` | リズム練習 |
| `#/calibrate` | 遅延キャリブレーション |
| `#/progress` | 進捗 |
| `#/settings` | 設定 |

## 4. 保存データ

保存キーは `guitarReps.v1` である．
GitHub Pages では `yryo1005.github.io` 配下の他リポジトリとオリジンを共有するため，キーには接頭辞を付けている．
データは `v` フィールドを持つ JSON であり，形式を変更する場合は `store.js` の `VERSION` を上げ，`MIGRATIONS` に旧版から新版への変換関数を追加する．
読み込み時と JSON の読み込み時には，`migrate()` が変換と欠損項目の補完を行う．
初回起動時に `guitarReps.v1` が無く，旧プロトタイプのキー `fretTrainer.v1` がある場合は，その統計と設定を取り込む．

| 項目 | 内容 |
| :---: | :--- |
| `settings` | フレット範囲，弦，表記，音の ON/OFF，問題数，苦手優先，構成音の答え方，BPM，リズムの課題，小節数，遅延補正，リズムの叩く手（`rHands`），テンポの方式（`rTempo`），ドリルの BPM の範囲（`bpmMin`，`bpmMax`）と問題数（`drillN`），課題のランダム化（`rRandom`），クリックの鳴らし方（`rClick`），初心者サポート（`naturalOnly`，`landmark`，`openLabels`，`explain`，`stepGuide`） |
| `stats[モードID][項目キー]` | 項目ごとの回答数 `a`，正解数 `c`，合計回答時間 `t`（ms） |
| `days[YYYY-MM-DD]` | 日ごとのレップ数 `a` と正解数 `c`（リズムは Perfect と Good を正解に数える） |
| `rounds` | ラウンドの履歴（直近300件）．初心者サポートを使ったラウンドは `assist` に内容（例：`幹音のみ・目印C`）を持つ |
| `rhythm` | リズム練習の履歴（BPM，課題，判定数，平均ズレ，標準偏差．両手では手ごとの集計 `hands`，ドリルでは BPM の範囲と問題ごとの集計 `segs` を加える．直近300件） |

項目キーは，音名当てが `弦-フレット`，位置探しが `弦-ピッチクラス`，度数系が音程の半音数，コード名当てがコードの種類，構成音当てが `種類|答え方`，フォーム内の度数が度数表記である．

## 5. 苦手優先の出題

苦手優先を ON にすると，項目の統計から重み $` w `$ を求め，重みに比例する確率で出題する．
回答数を $` a `$，正解数を $` c `$，平均回答時間を $` \bar{t} `$（ms）とすると，重みは以下で定義される．

```math
w = 0.4 + 5 \left( 1 - \frac{c + 1}{a + 2} \right) + \min \left( \frac{\bar{t}}{4000}, 1.5 \right)
```

未出題の項目は $` w = 3 `$ とし，直前と同じ項目の重みは 0.05 倍にして連続出題を避ける．

## 6. 初心者サポート

初心者サポートは音名当てと位置探しに適用され，設定画面の「初心者サポート」欄で切り替える．
「幹音のみ」は出題を C D E F G A B の7音に限定し，音名当ての回答ボタンを7個にする．
「目印の音」は，指定した音（C，C・E・G，幹音すべて）の位置を指板に小さく表示する．
目印と同じ音名は，答えが見えているため出題しない．
「開放弦の音名」は指板の左端に各弦の開放弦の音名を表示する．
表示中は，音名当てでは開放弦（0F）の位置を，位置探しではその弦の開放弦と同じ音名を出題しない．
「幹音のみ」と目印「幹音」を同時に選ぶと出題できる音が無くなるため，幹音のみが ON のときは目印「幹音」を選べない．
幹音のみ OFF と目印「幹音」の組み合わせは，幹音を手がかりに♯・♭だけを練習する設定となる．
条件を満たす出題候補が無い場合は，目印と開放弦の除外を外して出題する．
「回答後の解説」は，回答後に同じ音名の別の位置を指板に破線の丸で示し，近い2か所の位置と高さの関係（同じ高さ，1オクターブ上など）を文章で示す．
「音の距離ガイド」は，指板の下に幹音を `C D E F G A B C D E F G` の順に並べ，隣り合う音の間に弧と「全音・半音」とフレット数を表示する．
回答後の解説では，正解と同じ弦の上にある出発点から正解までを幹音でたどった道のり（例：`同じ弦の C（1F）から長3度上：C→D→E（2＋2＝4フレット上）`）を示す（`routeOnString()`）．出発点の候補は，同じ弦の上の目印の音と，開放弦の音名を表示しているときの開放弦であり，表示範囲内の候補を優先し，その中で正解に最も近いものを選ぶ．範囲内に候補が無い場合は同じ弦の上で最も近い範囲外の目印を用い，解説に「表示範囲外」と記す．道のりの向きは出発点と正解のフレットの位置関係で決まり（`stepPath()` の向きの指定），回答後には指板上の出発点と途中の幹音に印を付け（`routeMarks()`），距離ガイドが表示されていればその区間を色付けする．
正解が♯・♭の音の場合は，道のりの最後に半音（1フレット）を加える．
プリセット「はじめて」は 0〜5F・幹音のみ・目印C・距離ガイドと開放弦の音名あり，「慣れてきた」は 0〜12F・幹音のみ・目印なし，「全部」は 0〜12F・♯♭あり・目印なしである．
サポートを使った回答も通常どおり統計に記録し，ラウンド履歴と結果画面に 🔰 の印を付けて区別する．

## 7. リズムの判定

クリック音は `AudioContext` の時刻で予約する．
タップの時刻は `AudioContext.getOutputTimestamp()` を用いて，イベントの発生時刻をスピーカーから聞こえている音の `AudioContext` 時刻に換算し，さらに設定の遅延補正を差し引く．
`getOutputTimestamp()` が使えない環境では，`currentTime` から `outputLatency` と `baseLatency` を差し引いて近似する．
各タップは最も近い未判定の目標に対応付け，ズレの絶対値が 30ms 以内を Perfect，70ms 以内を Good，それ以外と未入力を Miss とする．
どの目標にも対応しないタップは「余分なタップ」として別に数える．
練習の進行は `rhythm_plan.js` の `buildPlan()` が，問題（区間）ごとのテンポと課題，各手の目標時刻，クリックの時刻をまとめた進行表として作る．
両手の練習では左手の目標を4分音符，右手の目標を選んだ課題とし，タップはパッド（PC では F キーが左手，J キーが右手）に対応する手の目標だけに対応付け，手ごとに集計する．
テンポを問題ごとに変えるドリルでは，1問を2小節とし，設定した BPM の範囲から直前の問題と近すぎないテンポを選ぶ．各問題の前に 1.2 秒の間を置いて次の BPM を表示し，新しいテンポで4拍のカウントインを入れる．課題を問題ごとにランダムにする設定では，直前と異なる課題を選び，両手のときは左手と同じ4分を除く．
クリックを「カウントインだけ」にした場合は，演奏中のクリックと拍の表示を止め，自分で拍を保つ練習とする．
進捗画面の BPM 帯別の表では，ドリルの記録を問題ごとに分け，それぞれの BPM の帯に数える．
キャリブレーションでは，100 BPM の4分音符に合わせた16回のタップのズレの中央値を遅延補正として保存する．

## 8. ローカルでの動作確認

ES Modules を使用しているため，`file://` で `index.html` を直接開くと動作しない．
リポジトリ直下でローカルサーバーを起動し，ブラウザで開く．

```bash
python3 -m http.server 8000
# ブラウザで http://localhost:8000/ を開く
```

スマホ実機で確認する場合は，PC と同じネットワークで `http://<PCのIPアドレス>:8000/` を開く．
ただし Service Worker は `localhost` または HTTPS でしか動作しないため，実機での PWA の確認は GitHub Pages で公開した後に行う．

## 9. E2E テスト

E2E テストは Playwright（ヘッドレス Chromium）と pytest で実装している．
テストはローカルサーバーを自動で起動し，390×844 の画面で全モード，ラウンドの結果，初心者サポート，リズム判定，キャリブレーション，設定，書き出し・読み込み・リセット，旧データの移行，PWA のファイルを検証する．
すべてのテストで，コンソールエラーとページ例外が無いことも確認する．
スクリーンショットは `outputs/screenshots/` に保存される（Git 管理外）．

```bash
uv venv --python 3.12 .venv_e2e
uv pip install --python .venv_e2e/bin/python -r requirements_e2e.txt
.venv_e2e/bin/python -m playwright install chromium
.venv_e2e/bin/python -m pytest tests -q
```

## 10. GitHub Pages での公開

1. 変更を `main` ブランチに push する．
2. GitHub のリポジトリで Settings → Pages を開き，Source を「Deploy from a branch」，Branch を `main` / `/ (root)` にして保存する．
3. 数分後に `https://yryo1005.github.io/guitar-reps/` で公開される．

ビルド工程は無く，リポジトリ直下のファイルがそのまま配信される．
`.nojekyll` により，GitHub Pages の Jekyll 処理は行われない．
Service Worker はネットワーク優先で動作するため，push した更新は次回の読み込みで反映される．
キャッシュの内容を明示的に作り直したい場合は，`sw.js` の `CACHE` の名前を変更する．

## 11. Git 管理上の注意

`.venv_*/`，`outputs/`，`tokens.json` は `.gitignore` で除外している．
`.ai/` 配下はサブモジュールであり，GitHub Pages の配信には影響しない．
`.orders/` と `.reports/` は作業記録として Git で管理する．
API キー等の秘密情報は使用していない．
