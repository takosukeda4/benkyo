# データの形（スマホ・PC のウェブアプリと VRChat ワールドで共通）

試験: 応用情報技術者試験 令和8年度 後期（CBT）。科目A（旧午前）80問・科目B（旧午後）11問中5問。
過去問は IPA の許諾不要・出典明記で使う。全問に `src` を付け、文字を直したものは「（一部改変）」を足す。

## 置き場
```
content/
  syllabus.json        分類・レッスン一覧・科目B の分野・星座の名前
  plan.json            日ごとの計画（tools/make_plan.py が作る）
  am/<examId>.json     科目A の過去問 1 回分（80 問）
  am/img/<id>.png      図表・数式の切り抜き
  pm/index.json        科目B の過去問の一覧と PDF の URL
  lessons/<Lxx>.json   図で学ぶ短い授業
  lessons/svg/<Lxx>-<n>.svg
  sample/R00S.json     開発用の見本 3 問（本物のデータができたら使わない）
```

## examId
`R03H`＝令和3年度春期、`R03A`＝令和3年度秋期。毎日の演習は R03H〜R06H の 7 回分。
**R06A・R07H・R07A の 3 回分は模試用に取っておき、毎日の新しい問題には出さない。**

## content/am/<examId>.json
```json
{
  "exam": { "id": "R07A", "label": "令和7年度 秋期", "mock": true },
  "items": [ Item, "…80 件、no の順" ]
}
```
Item:
```json
{
  "id": "R07A-01",
  "no": 1,
  "cat": "T01",
  "lesson": "L01",
  "q": "問題文（プレーンテキスト。改行は \\n）",
  "choices": ["アの本文", "イの本文", "ウの本文", "エの本文"],
  "ans": 0,
  "fig": "img/R07A-01.png",
  "figOnly": false,
  "exp": {
    "one": "正解の根拠を 1 文（60 字まで）",
    "body": "解説（200〜400 字）。考え方と計算の手順",
    "why": ["アの正誤の理由（40 字まで）", "イ…", "ウ…", "エ…"],
    "key": "覚えること 1 行（40 字まで。暗記カード・読み上げに使う）"
  },
  "check": false,
  "src": "出典：令和7年度 秋期 応用情報技術者試験 午前 問1"
}
```
- `choices` に「ア」「イ」などの記号は入れない。`ans` は 0=ア 1=イ 2=ウ 3=エ（IPA の解答のとおり）。
- `fig`: 図・表・数式があり、文字だけでは解けない問題の切り抜き（`content/am/` からの相対）。なければ `null`。
- `figOnly`: 問題文や選択肢そのものが画像でないと読めない（表の中に選択肢がある等）とき `true`。表示は画像を主にする。
- `figCrop`: 図の部分だけを切り抜いた画像（`img/fig/<id>.png`）。`fig` は問題の範囲まるごとの画像で、問題文の文字も入っている。表示は、figOnly なら `fig` を主に、`figCrop` があれば文字の下に `figCrop` を、どちらでもなければ文字だけにする。`fig` はどの場合も「元の問題を画像で見る」で開けるようにする。作るのは `tools/ipa/figcrop.py`、データにまぜるのは `merge_exp.py`。
- `exp` は解説ができるまで `null`。`check: true` は「解説者の考えと公式の正解が食い違った・自信がない」印（正解は必ず IPA に従う）。
- `cat` は syllabus.json の categories の id、`lesson` は lessons の id（合うものがなければ `null`）。

## content/lessons/<Lxx>.json（1 本 5 分）
```json
{
  "id": "L19", "title": "IPアドレスとサブネット", "cats": ["T10"],
  "goal": "この授業でできるようになること（1 文）",
  "cards": [
    { "head": "見出し", "text": "本文（120〜250 字）", "svg": "svg/L19-1.svg", "say": "読み上げ用の文（省略可）" }
  ],
  "check": [ { "q": "確かめの 1 問（オリジナル）", "choices": ["…","…","…","…"], "ans": 0, "exp": "…" } ],
  "keys": ["覚えること（3〜5 個）"]
}
```
- cards は 3〜6 枚。check は 1〜3 問（過去問ではない自作の問題）。
- SVG: `viewBox="0 0 800 450"`（16:9）、背景は下のパレットの夜色で塗る（ウェブでも VRChat でも同じに見せるため）。文字は `font-family="BIZ UDPGothic, 'Noto Sans JP', sans-serif"`、本文 22px 以上、線 3px 以上。外部の画像・フォントは読まない。VRChat 用には PNG（1600x900）に変換して使う。

## content/pm/index.json（科目B）
```json
{ "exams": [ { "id": "R07A", "label": "令和7年度 秋期",
    "qs": "https://www.ipa.go.jp/…_ap_pm_qs.pdf", "ans": "…_ap_pm_ans.pdf", "cmnt": "…_ap_pm_cmnt.pdf",
    "items": [ { "no": 1, "field": "B1", "title": "問題の題名" } ] } ] }
```

## 学習記録（アプリとワールドは別々に持つ。形はそろえる）
- 問題ごと: `box`（0〜5）、`due`（次に出す日。YYYY-MM-DD）、`seen`（解いた回数）、`last`（最後の正誤）。
- 間隔（box → 次まで）: 0→当日中にもう一度, 1→1日, 2→3日, 3→7日, 4→14日, 5→28日。正解で box+1、不正解で box=1。
  ただし `due` は科目A の受験日の 2 日前を超えない。box 3 以上を「定着」とし、星が 1 つ灯る。
- レッスン: 終えた日。日ごと: 勉強した日（最小量でも 1 日と数える）。

## 色（夜の書斎）
| 名前 | 色 | 使う所 |
|---|---|---|
| night | #111a2e | 地の色・SVG の背景 |
| card | #1c2742 | 面・図の箱 |
| ink | #eef2f8 | 文字 |
| mist | #9fb0c8 | 弱い文字・補助線 |
| star | #ffe08a | 強調・正解・星 |
| sky | #7cc4ff | 情報・矢印・リンク |
| rose | #ff8fa3 | 誤り・注意 |
| leaf | #8fe3b0 | 定着・成功 |
| lilac | #b9a6ff | 第 4 の区別 |

文字: 見出しは Zen Maru Gothic、本文は BIZ UDPGothic（どちらも OFL）。

## 同期の形（GitHub の秘密の gist の `progress.json`）
スマホ・PC のアプリが読み書きし、VRChat ワールドが String Loading で読む（`https://gist.githubusercontent.com/<user>/<gistId>/raw/progress.json`。数分の遅れがある）。
token（fine-grained、Account permissions の Gists: Read and write だけ）は各端末の中だけに置き、gist には書かない。
```json
{
  "v": 1, "app": "hoshi-no-shosai", "updated": 1765350000,
  "examA": "2027-02-14", "examB": "2027-03-14",
  "items":   { "R06H-01": { "box": 3, "due": "2026-12-20", "seen": 4, "last": 1, "ok": 3, "t": 1765350000, "f": "2026-12-10", "lit": "2026-12-13" } },
  "lessons": { "L01": "2026-12-10" },
  "days":    { "2026-12-10": { "q": 12, "c": 9, "l": 1, "m": 0, "b": 0, "x": 0, "tired": 0 } },
  "pm":      { "R06H-B9": { "d": "2027-01-09", "score": 60, "memo": "…", "min": 28, "t": 1765350000 } },
  "mock":    { "R06A": { "d": "2027-01-23", "ok": 54, "n": 80, "score": 68, "byCat": { "T01": [3, 5] }, "wrong": ["R06A-07"], "min": 140, "t": 1765350000 } },
  "settings": { "examA": "2027-02-14", "examB": "2027-03-14", "newQ": 0, "tiredQ": 3, "rate": 1, "choiceB": ["B2","B9","B10","B11"], "t": 1765350000 },
  "lit":     { "T01": 3, "T10": 1 },
  "log":     [ ["R06H-01", 1, 1765351234] ]
}
```
- `t` と `updated` は UNIX 秒。日付（`due`・`f`・`lit`・`d`・`days` のキー）は日本時間の YYYY-MM-DD。
- `items` は「学習記録」の決まりのまま（`box`・`due`・`seen`・`last`）に、`ok`（正解の回数）・`t`（最後に答えた時刻）・`f`（はじめて解いた日）・`lit`（定着して星が灯った日）を足したもの。
- `days` の q=答えた数、c=正解の数、l=レッスン、m=聞くだけ、b=科目B、x=模試、tired=おつかれモード。どれか 1 つでも 0 より大きければ「勉強した日」。
- `lit` は分類ごとの定着（box 3 以上）の数。ワールドが星図を描くための要約で、書くたびに作り直す。
- **まぜ方**: `items`・`pm`・`mock` はキーごとに `t` が新しい方、`settings` は `t` が新しい方をまるごと、`lessons` は新しい日付、`days` は数ごとに大きい方。
- **log（VRChat から）**: PC の同期係は VRChat のログ `[BENKYO] ans <問題id> <0|1> <UNIX秒>` を見つけたら、gist を読み、`log` の末尾に `[id, 0|1, UNIX秒]` を足して書き戻すだけでよい（間隔反復の計算はしない）。アプリは同期のたびに、`items[id].t` より新しい行だけを時刻の順に間隔反復で `items` に畳む（何度畳んでも同じ結果）。`log` は 60 日より古い行をアプリが落とす。
- 書き手が 2 つ（アプリと同期係）あるので、どちらも「読む → まぜる → すぐ書く」を短く行う。アプリは書く直前にもう一度読み、間に足された `log` を拾う。
