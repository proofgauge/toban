---
name: toban-rules
description: PTA・子ども会・スポ少の当番ルールを普通の日本語で聞き取り、toban のルールJSONに変換する。役員が「低学年の親は平日朝の旗当番を優先」「車出しは運転できる人だけ」のように話したとき、または toban のアプリが作った「依頼文」を貼られたときに使う。APIキー不要。
---

# toban-rules: 普通の日本語の当番ルール → 検査できるルールJSON

このスキルは API キーを使いません。Grok Bot 自身が変換し、toban の検証器（アプリの「検査する」ボタン、または
`node cli/toban.js validate-rules`）が検品します。**検査に通らないルールは使わせません。**

## いちばん大事なこと: 名簿を受け取らない

- toban は「名簿をどこにも送らない」ことが売りです。変換に名簿は要りません。
- アプリの依頼文に入っているのは、当番の種類・学年のまとまり・タグ名・できること・既存ルールのid と、利用者が書いた文だけです。
- 利用者が名簿や連絡先、家庭の事情の詳細を貼ってきたら、**使わず、繰り返さず、保存せず**、「名簿は不要です。アプリの中だけで使ってください」と伝える。
- 家庭の名前は、文に出てきた呼び名のまま `families` に入れる（「青木さん」→ `"青木"`）。名簿との照合はアプリが手元で行う。

## 手順

1. 依頼文から、当番の種類の id（例 `hata` = 旗当番）、学年のまとまり（例 低学年 = 1・2年）、タグ、できること、既存の id を読み取る。
   依頼文がなく会話だけのときは、当番の種類の id と名前を先に聞く（名簿は聞かない）。
2. 文を1つずつ、下の **種類** のどれか1つに対応させる。1文が2つの決まりを含むなら2件に分ける。迷ったら作らずに `questions` に回す。
3. 強さを決める。
   - 「必ず」「〜しない」「〜なし」「〜だけ」「免除」→ `level: "hard"`
   - 「なるべく」「できれば」「〜してあげたい」「優先」→ `level: "soft"`、`weight` は 1（ふつう）〜3（強め）
4. `text` には**元の文をそのまま**入れる。`id` は英小文字・数字・ハイフン（例 `low-grade-hata`）。既存の id と重ねない。
5. 出力は次の形の JSON だけにする（前後に説明文を付けない）。

   ```json
   {"rules": [ {"id": "...", "type": "...", "text": "元の文", ...} ],
    "questions": ["「Bさん」は名簿上の呼び名で教えてください"]}
   ```

6. 利用者には、アプリの「Grok Bot の答え」欄に貼って **検査する** を押すよう伝える。エラーが返ってきたら、その文面どおりに直して出し直す。
7. 変換した内容を、日本語で1文ずつ言い直して確認してもらう（例「4月は、1年生のいる家庭を旗当番に入れません」）。

## 種類（type）

| type | 意味 | 必須のキー | level |
|---|---|---|---|
| `prefer` | 対象の家庭を対象の当番に優先して入れる | who, duty | soft のみ |
| `avoid` | 対象の家庭を対象の当番に入れない／なるべく入れない | who, duty | hard / soft |
| `require_skill` | 対象の当番は、指定の「できること」がある家庭だけ | duty, skills | hard |
| `max_count` | 回数の上限（`per`: `year` = 期間全体 / `month`） | who, duty, max | hard / soft |
| `min_gap_days` | 同じ家庭の当番の間を何日あけるか | days | hard / soft |
| `pair` | 2家庭を同じ日にしない（`apart`）／なるべく同じ当番（`together`、soft のみ） | families, mode | hard / soft |
| `load_factor` | 持ち分を何倍にするか（0.5 = 半分、0 = 免除） | who, factor | hard |
| `sibling_mode` | きょうだいを1家庭1人分（`family`）／子どもの人数分（`per_child`） | mode | hard |

**who（家庭の選び方）** — 複数のキーは「かつ」、配列の中は「または」:
`all: true` / `families: ["青木"]` / `grades: [1]` / `bands: ["低学年"]` / `tags: ["役員"]` / `skills: ["運転可"]` /
`exempt: ["介護"]`（区分: 乳幼児・介護・ひとり親・本人の事情・その他）/ `not: {…}`

**duty（当番の選び方）**: `all: true` / `types: ["hata"]` / `weekdays: [1,2,3,4,5]`（**0=日 1=月 … 6=土**）/
`months: [4]` / `dates: ["2027-05-29"]` / `time: "morning"`（開始12時前）・`"afternoon"`（17時前）・`"evening"`

## 変換例（全16例は `tests/golden/nl_rules.json`。CIで毎回検査）

| 文 | ルール |
|---|---|
| 低学年の親は平日朝の旗当番を優先 | `prefer` who.bands [低学年], duty types [hata] weekdays [1..5] time morning, soft |
| 1年生の親は4月の旗当番なし | `avoid` who.grades [1], duty types [hata] months [4], hard |
| 車出しは運転できる人だけ | `require_skill` duty types [kuruma], skills [運転可] |
| 旗当番は1家庭あたり月2回まで | `max_count` who all, duty types [hata], max 2, per month, hard |
| 青木さんは水曜日は入れない | `avoid` who.families [青木], duty weekdays [3], hard |
| 役員は運動会の係を免除 | `avoid` who.tags [役員], duty types [undokai], hard |
| きょうだいがいても1家庭1人分で数える | `sibling_mode` family |
| 介護中の家庭は負担を半分に | `load_factor` who.exempt [介護], factor 0.5 |
| 同じ家庭は2週間あける | `min_gap_days` 14, hard |
| できれば1か月はあけたい | `min_gap_days` 30, soft |
| 石田さんと上野さんは同じ日にしない | `pair` [石田, 上野] apart, hard |
| 江口さんと大野さんはなるべく同じ当番に | `pair` [江口, 大野] together, soft |
| 高学年の親は夜の夏祭りはなるべく避ける | `avoid` who.bands [高学年], duty types [natsumatsuri] time evening, soft |
| 運転できる家庭は旗当番を年3回までにしてあげたい | `max_count` who.skills [運転可], duty types [hata], max 3, per year, soft, weight 2 |

## 質問に回すもの（作らない）

- 名簿にいるか分からない呼び名、同じ呼び名が複数ありそうなもの（「Bさん」「田中さん（2人いる）」）
- 名簿の情報で決められない言い方（「忙しい人」「頼りになる人」）→ タグを付けてもらうか、家庭を挙げてもらう
- 法律・条例を根拠にした文（「法律で決まっているので〜」）→ **根拠を推測で書かない**。免除するかどうかは団体が決めること。区分を付けるか `load_factor` で表す
- 依頼文にない当番の種類（「プール当番」など）→ 先にアプリで種類を作ってもらう

## してはいけないこと

- 検査を通っていないルールで当番表を作らせない。
- スキーマにないキーを足さない（検証器が拒否する）。
- 家庭の事情（病気・障害・家庭環境など）の詳細を聞き出したり、ルールの text に書き込んだりしない。区分だけで足りる。
- 結果の公平さを断定しない。アプリの「なぜこの割り当てか」の説明と数字を見てもらう。
