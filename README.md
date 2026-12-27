# とうばん（toban）

**PTA・子ども会・スポ少の当番表を、ブラウザの中だけで公平に作るツール。** 名簿はどこにも送られません。

旗当番・資源回収・行事の係・車出しなどを、家庭ごとの事情（NG曜日・NG日、免除・軽減、きょうだい、前年度にやった分）を考えて割り当て、
**「なぜこの家庭がこの回数なのか」の説明**は係の控えに残せます。配布用の表は全体・家庭別を選んで印刷、Excel、CSVで出力できます。家庭ごとのカレンダー（iCal）にも対応しています。

<p>
<img src="docs/screenshots/01-phone-fairness.png" width="240" alt="結果画面（素朴な輪番との公平さの比較）">
<img src="docs/screenshots/03-phone-edit-sheet.png" width="240" alt="1枠だけ手で差し替える（必須の条件に反すると警告）">
<img src="docs/screenshots/09-phone-delivery.png" width="240" alt="1家庭用の配布画面。日程の件数と出力範囲を確認できる">
</p>

## 複数のタブで開いたとき

同じブラウザで保存領域を共有しているタブの変更を検知すると、古い画面からの上書きと消去を止めます。
名簿や自動保存設定が別のタブで変わった場合は、手元の作業をJSONに保存してから再読み込みしてください。デモ画面からは実際の名簿を消去できません。

ファイルを読み込んでいる間に消去や当番表の切り替えをした場合、先の読み込み結果は破棄されます。複数のファイルは一つずつ、反映を確認してから次のファイルを選んでください。

起動時に保存済みの当番表を読めない場合は、自動保存を止めて元のデータを残します。「はじめに」の「元のデータをそのまま保存する」で読み込めなかった文字列をテキストファイルに退避できます。これは破損を修復する機能ではありません。新しい作業は「保存」で別のJSONに残します。ダウンロードが完了したことを確認してから初期化してください。
保存直前にも確認しますが、完全に同時の書き込みや、別のブラウザ・別のアプリによる更新は検知できない場合があります。編集は一つのタブで行ってください。

## 誰の、どんな困りごとか

くじで当番表係になった役員さんが、紙の名簿とLINEとExcelで、毎年ゼロから当番表を作っています。

- SNSでは、当番表づくりが面倒だという声と、名簿は個人情報なので生成AIに丸ごと任せられないという声が見られます。
- 文部科学省の委託調査では、PTA役員経験者の 59.1％ が「定員に満たない場合は話し合いやくじ引き等で役割を割り当てていた」と回答しています（[根拠](docs/sources.md)）。

toban は「公平に割り当てる」「理由を数字で説明する」「名簿を外に出さない」の3つだけをやります。

## ダウンロードして自分のPCで使う

サーバも、アカウントも、インストールもありません。**ダウンロードしたファイルを、自分のパソコンのブラウザで開くだけ**です（Windows・Mac、Chrome / Edge / Safari / Firefox。ネットがなくても動きます）。

1. 配布zip（`toban-v0.3.0.zip`。作り方は下の「開発」）を展開します。
2. 中の **`toban.html` をダブルクリック**します（ブラウザで開きます。1ファイルに全部入っています）。
3. **はじめに →「デモを開く」** で、架空の学校（60家庭・1年分）を試せます。「デモを閉じる」で元の表に戻ります。デモで試した編集や計算は自動保存されません。
4. **家庭** に名簿を入れます（CSV読み込み可）。**当番** で種類と日程を作ります（「平日の毎朝」「毎月第2土曜」を一括作成、祝日・長期休みを除外）。
5. **ルール** に決まりを足し、**作成・結果** で「当番表を作る」。印刷・Excel・CSV・カレンダー(.ics)で配ります。
6. 作った表を1枠だけ直したいときは、結果の表の名前をタップします（下の「手で直す」）。

zipには、日本語の短い説明書「使い方.txt」、デモのデータ、名簿のひな形CSVも入っています。

### データの保存

- **自動保存（初期でオン）**: 作った内容はこのPCのブラウザの中（localStorage）に保存され、次に開いたときに続きから使えます。共用PCでは「はじめに」でオフにできます。
- **保存／読込（JSONファイル）**: 画面上部の「保存」で、全データを1つのJSONファイルに書き出せます（バックアップ・別のPCへの引っ越し用）。「読込」で戻せます。作った当番表も一緒に入ります。
- ブラウザのデータを消すと自動保存も消えます。**大事な内容は「保存」でファイルにしておいてください。**
- 保存したJSONやExcel・.icsには名簿の情報が入っています。名簿と同じように扱ってください。

### 当番表を配る前に

「作成・結果」の **配布先** を確認し、下の表で日付、担当名、当番名、場所を確かめてください。印刷には表の名前も入ります。これらの欄に個別の事情を書かないでください。

| 渡す相手 | 選択・操作 | 入る内容 |
|---|---|---|
| 1家庭 | 配布先でその家庭を選び、印刷・Excel・CSV・カレンダーから選ぶ | 選択した家庭の日程だけ。同じ枠のほかの担当名は省きます。 |
| 全体 | 「全体の表」で印刷・Excel・CSV | 担当名と未定の枠を含む全日程。Excelは当番表1シートです。 |
| 係の控え | 「係専用のファイル」を開き、説明つきExcel・家庭別CSVを選ぶ | 配布先の選択に関係なく、全家庭の負担、免除・軽減区分やルールに関する説明が入ります。 |

配布用の表に家庭ごとの説明や公平さの集計は入りません。画面上では係向けの情報も確認できるので、**画面のスクリーンショットは配布しないでください**。印刷時はブラウザのヘッダー・フッターにPC上のファイル名やパスが入らないよう印刷プレビューを確認してください。

未定の枠や必須条件の違反が残ると、配布ボタンを押したときに確認が出ます。「公平さ・違反の詳細を見る」で見直せます。個別ファイルの家庭名の前の番号は、配布先の家庭名の前に表示される名簿順の番号です。名字が同じ家庭は呼び名を区別してください。

### 手で直す（1枠だけの差し替え）

配布先を「全体の表」にして、表の名前をタップ → 差し替える家庭を選ぶ（または別の枠と入れ替える）。**必須の条件（NG曜日・免除・必要なこと・最低間隔・ルール）に反する場合は、理由つきの警告を出して**、それでも直すかどうかを選べます。直すと、公平さの数字・家庭ごとの説明は**その場で**計算し直されます。直した内容も保存されます。

### 当番どうしの間隔（スライダー）

設定の「当番の間をあける強さ」（弱い／ふつう／強い／とても強い。初期は「強い」）で、同じ家庭の当番をどれだけ離したいかを調整できます。強くすると間隔が空きやすくなり、公平さ（負担の幅）は少し犠牲になります。

### カレンダー(.ics)

結果の「家庭ごとの説明」の各家庭にある **「カレンダー(.ics)」ボタン**でも、その家庭の当番だけのファイルを保存できます。スマホのカレンダーに取り込めます。時刻は日本時間で、開始・終了ともに空なら終日、開始だけなら終了時刻なしになります。終了時刻には開始時刻より後の同日内の時刻を指定してください。当番の自由記述メモはカレンダーに含めません。予定の識別子には当番IDと家庭IDを使うので、個人情報をIDに含めないでください。

「係専用のファイル」で担当のある全家庭分をZIPにまとめられます。ZIPを展開して、配布先とファイル名を確認し、各家庭にはその家庭のファイルだけを渡してください。

### 祝日データ

- 内閣府の「国民の祝日」CSV（syukujitsu.csv）を**同梱**しています（2015〜2027年。取得日と出典はアプリの「当番」画面に表示されます）。
- **新しい年の分が必要なとき**: 「当番」画面の「祝日データ」から内閣府のCSVを開いて保存し、画面にドロップ（またはファイルを選ぶ／内容を貼り付け）します。Shift_JISのまま読めます。取り込んだデータはこのPCに保存され、同梱データより優先されます。
- **自動ダウンロードはしていません。** 試した結果、ダウンロードした `toban.html` をダブルクリックで開いたページ（`file://`）からは、内閣府のサーバがブラウザからの取得（CORS）を許可していないため、取得できません（`curl -I` で応答ヘッダにCORS許可がないこと、ヘッドレスChromeで取得が失敗することを確認）。取得を許す設定にすると、通信を一切許可しない現在の安全策（`connect-src 'none'`）を緩めることにもなります。名簿が外に出ないことを証明できる状態を優先しました。詳しくは [`docs/holidays.md`](docs/holidays.md)。
- データがない年は、**推測せず警告**を出します（「2028年の祝日データがありません」）。
- 配布版を作る人は `node scripts/update-holidays.js` で同梱データを更新できます（Node.jsは CORS の制約を受けません）。

<img src="docs/screenshots/04-phone-holidays.png" width="260" alt="祝日データの出典・取得日と、更新の手順">

## 普通の日本語でルールを書く（Grok Bot スキル）

「低学年の親は平日朝の旗当番を優先」「車出しは運転できる人だけ」のような文を、Grok Bot がルールJSONに変換し、アプリが検査します。**APIキー不要・API代ゼロ**。

1. アプリの「ルール」に文を書き、「Grok Bot への依頼文をコピー」
2. Grok Bot（[`skills/toban-rules/SKILL.md`](skills/toban-rules/SKILL.md) を入れたもの）に貼る
3. 返ってきたJSONをアプリに貼って「検査する」→ 通ったものだけ追加

**依頼文に名簿は入りません**（当番の種類・学年のまとまり・タグ名と、書いた文だけ）。家庭の名前は文に出てきた呼び名のまま返り、名簿との照合はアプリの中で行います。
変換例16件（`tests/golden/nl_rules.json`）は CI で毎回、検証器と JSON Schema（[`schema/rules.schema.json`](schema/rules.schema.json)）の両方で検査しています。
実際に10件を Grok Bot に変換させ、当番表を作るまで試した記録: [`examples/grok_trial/TRIAL.md`](examples/grok_trial/TRIAL.md)。

| ルールの種類 | 例 |
|---|---|
| `prefer` 優先 | 低学年の親は平日朝の旗当番を優先 |
| `avoid` 入れない／なるべく避ける | 1年生の親は4月の旗当番なし |
| `require_skill` 必要なこと | 車出しは運転できる人だけ |
| `max_count` 回数の上限 | 旗当番は1家庭あたり月2回まで |
| `min_gap_days` 間隔 | 同じ家庭は2週間あける |
| `pair` 2家庭の組み合わせ | 石田さんと上野さんは同じ日にしない |
| `load_factor` 持ち分 | 介護中の家庭は負担を半分に |
| `sibling_mode` きょうだい | きょうだいがいても1家庭1人分で数える |

## 公平さの考え方

- **回数ではなく負担の重さで均します**（30分の旗当番=1、半日の行事=3 など、重さは団体が決めます）。
- **持ち分**: 免除・軽減は区分ごとの係数（団体が決める。初期値は 乳幼児・介護・本人の事情=0.5、ひとり親・その他=1）。期間つきの免除は期間外の割合で調整。
- **きょうだい**: 初期設定は「1家庭で1人分」。子どもの人数分にも切り替えられます。
- **前年度**: 前年度の負担を一部（初期50%）引き継ぎます。記録のない家庭は平均とみなします。
- **連続を避ける**: 同じ家庭の当番の間を最低7日（変更可）あけ、28日より近い組はなるべく避けます。
- **手挙げ優先**: 「やってもいい当番」に手を挙げた家庭から優先して入れます。
- 公平さの物差しとして、公平分割の研究で使われる **重み付きEF1**（自分の当番を1つ減らせば、持ち分あたりで他の家庭より多くない）を満たさない組の数も表示します。

### 同じ条件で割り当てを確かめる

計算中は、各家庭の当番を日付順にも保持します。候補を試すたびに、担当が変わった家庭の日程に該当の当番を追加・削除します。点数の加算、抽選、必須条件の判定と試行回数の規則は従来と同じです。同じ日に別の当番がある場合も、同一の当番の複数枠とは区別します。

同じ案を再現する場合は、名簿と日程を含む入力の並び、設定、乱数の種（`seed`）と試行回数を揃えてください。開発用の `node --test tests/solver-order.test.js` は、小数の負担、月別・年間の回数上限、同日の当番、未定の枠を含む架空の例で割り当てと点数を照合します。

### デモの結果（架空の学校・60家庭・465枠）

素朴な輪番（名簿順に回し、入れない日だけ飛ばす）との比較。全部の数字は [`docs/demo-results.md`](docs/demo-results.md)（`node scripts/demo-report.js` で再生成）。

| 指標 | 素朴な輪番（子ども単位の名簿） | 素朴な輪番（家庭単位の名簿） | toban |
|---|---|---|---|
| 前年度込み・持ち分あたりの負担の幅 | 16.45 | 17.15 | **1.5** |
| 目標との差の最大（負担） | 10.63 | 6.38 | **0.93** |
| 重み付きEF1を満たさない組（全3422組中） | 1240 | 1144 | **132** |
| 同じ家庭が7日未満で再び当番 | 27 | 0 | **0** |
| 同じ家庭が28日未満で再び当番 | 134 | 11 | **2** |
| 当番どうしの最短間隔（日） | 0 | 25 | **26** |
| 希望・優先の当番に入った回数 | 207 | 192 | **260** |
| 必ず守る条件の違反・埋まらない枠 | 27・0 | 0・0 | **0・0** |

正直な補足:
- 「今年の負担」だけを見ると toban の幅（2〜12）は家庭単位の輪番（5〜14）と大差ありません。前年度に多くやった家庭・軽減の家庭を今年少なくしているためです。
- **間隔について（v0.1 からの改善）**: 以前の版は最短間隔が15日で、家庭単位の輪番（25日）に負けていました。「当番の間をあける強さ」の初期値を上げ（重み3→6）、最短26日・28日未満2組にしました（輪番は25日・11組）。ただし重みを上げるほど負担の幅は少し広がります（スライダーで調整できます）。

## 個人情報について

- **外部と一切通信しません。** ページに Content-Security-Policy（`connect-src 'none'` ほか）を入れ、ブラウザに通信を禁止させています。外部フォント・画像・スクリプトもありません（自動テストで確認）。
- 名簿の項目は最小限です（呼び名・子の学年・タグ・できること・NG曜日/日・免除区分・前年度の負担）。住所・電話・子どもの名前の欄はありません。
- 免除・軽減は**区分だけ**を選びます。個人情報保護委員会は、要配慮個人情報を取得する場合は「本人の同意を得る必要があります」としています。病気などの詳しい事情は書かないでください。
- PTA・子ども会も、名簿を活動に使えば個人情報保護法の「個人情報取扱事業者」に当たります。名簿を配るには原則として本人の同意が要ります。全体の当番表を配る前に、利用目的の説明と同意を取ってください。家庭ごとの表示と家庭別 iCal で、全体表を配らない運用もできます。
- このPCのブラウザへの自動保存は初期状態でオンです（共用PCではオフにできます）。「全部消す」で消せます。デモは保存されません。

根拠と引用は [`docs/sources.md`](docs/sources.md) にまとめています（個人情報保護委員会の資料3件、文部科学省の委託調査報告書、公平分割の論文2本）。

## 限界（正直に）

- **最適の保証はありません。** 手書きの局所探索です。「これ以上公平な案はない」「この条件では組めない」とは証明できません。埋まらない枠は「未定」と表示します。
- **現場の検証はまだです。** デモは架空のデータで、実際のPTAで使った記録はありません。負担の重さ・係数の初期値は仮のもので、団体で決める必要があります。
- **法的な助言ではありません。** 個人情報の扱いは、資料に書かれた範囲で設計に反映しただけです。団体の規約・同意の取り方は各団体で確認してください。
- **手で直せるのは「1枠ずつ」です。** 複数枠をまとめて動かす・ドラッグ操作はありません。必須の条件に反する差し替えは、警告のうえで許可します（止めはしません）。
- **祝日は自動では取得できません。** 同梱は2027年分まで。それ以降は、内閣府のCSVを自分でダウンロードして取り込む手作業が要ります（理由は上の「祝日データ」）。データがない年は警告を出し、祝日を除外しません。
- **ブラウザのデータはブラウザごと・PCごとです。** Chromeで作った内容はSafariには出ません。別のPCへは「保存」したJSONで移します。ブラウザのデータを消すと自動保存も消えます。
- **配布zipに署名はありません。** 入手元は自分で確認してください（ファイルは1つのHTMLなので、中身をテキストエディタで読めます）。
- 所要時間は端末や同時に動いている処理で変わります。ブラウザでは計算中に画面操作が一時的に止まることがあります。**スマホ実機では未計測**です。数千枠を超える規模は試していません。
- Grok Bot の変換は間違えることがあります。だから検証器を通し、変換内容を日本語で読み上げて確認する手順にしています。検証器は「形が正しいか・名簿と合うか」を見るだけで、「意味が文と合っているか」は人が確認します。

## 開発

依存パッケージはありません（Node.js 20 以上）。

```sh
npm test                 # ソルバー・ルール検証器・書き出し・祝日・手での直し・ビルドのテスト
npm run build            # src/ と app/ から site/toban.html（1ファイル）を作る
npm run release          # release/toban-v0.3.0.zip（toban.html + 使い方.txt + 例）を作る
node scripts/e2e.mjs     # ヘッドレス Chrome で toban.html を file:// で開いて全工程を操作する確認
node scripts/e2e.mjs --loopback  # file:// が禁止された管理端末で、同じ配布HTMLを127.0.0.1から検査
node scripts/update-holidays.js   # 同梱の祝日データを内閣府から取り直す（配布版を作る人向け）
node cli/toban.js solve examples/demo-school.json -o toban-out   # CLI（任意）
node cli/toban.js validate-rules rules.json --project examples/demo-school.json
```

ブラウザ試験はNode.js 22以上とChromeを使います。Chromiumを使う場合は環境変数 `CHROME` に実行ファイルを指定します。`--loopback` は試験中だけHTMLをローカル配信します。配布物そのものにはサーバーも外部通信も必要ありません。この試験では `file://` 固有の動作は確認できません。

**CLIの出力先変更（v0.3.0）**　`solve` は出力先の直下に全体用の `当番表.xlsx` と `当番表.csv` を作ります。全員分の控えは `係用/` に、家庭別のカレンダーは `係用/ical/` に入ります。以前のファイルは消さないため、別の名簿や計算結果には新しい出力先を使ってください。フォルダごと配らないでください。当番表CSVと家庭別CSVでは、数式と解釈され得る文字列の先頭に `'` を付けます。名簿交換用のCSVは再読み込み用に入力を保持します。

設計: [`docs/design.md`](docs/design.md)（なぜ手書きの局所探索か、目的関数、手順）

---

## English (one page, for reviewers)

**toban** is a browser-only, offline, zero-dependency tool that fairly assigns volunteer duties (crossing-guard shifts, recycling days, event helpers, carpool driving) for Japanese PTAs, children's associations (子ども会), and youth sports clubs (スポ少).

**Who and what pain.** Every spring a parent volunteer—often picked by lottery—builds a year of duty rosters from a paper list, LINE messages and Excel. Complaints are about unfair spread (siblings counted twice, heavy events counted like 30-minute shifts, last year's load forgotten), constant rescheduling, and privacy: the roster is personal data, so people hesitate to paste it into AI tools or cloud apps. In a 2026 report commissioned by Japan's education ministry, 59.1% of 614 former PTA officers said their PTA used volunteer-first selection with fixed quotas and filled shortfalls "by discussion or lottery".

**What it does.**
- **Distribution: download and run on your own PC.** One self-contained file, `toban.html` (all CSS/JS inlined), shipped in a small release zip with a short Japanese how-to. Double-click it: it works offline from `file://` on Windows and Mac, no install, no server, no account. State auto-saves to the browser's localStorage and can be exported/imported as a JSON file (backup, moving PCs). Japanese UI, phone-friendly. A Content-Security-Policy with `connect-src 'none'` makes the browser itself refuse network access; an end-to-end test verifies it. No fonts, scripts or images are loaded from anywhere.
- Solver: greedy construction → ejection-chain repair → simulated annealing, hand-written in plain JS (~60 KB of source). It minimizes squared deviation of burden-weighted, entitlement-normalized cumulative load (with a configurable share of last year's load), penalizes clustered assignments, and honors hard constraints (unavailable weekdays/dates, exemption periods, required skills, minimum gap, hard rule limits) which an independent checker re-verifies. Why not CP-SAT: OR-Tools ships no browser build; we traded optimality proofs for a zero-dependency, offline, phone-friendly solver, and say so.
- Explanations: every family gets a plain-Japanese account of its assignment (load, share and why, inherited history, gap to target, blocked days by reason, honored preferences, minimum spacing). Reports include weighted EF1 violations as a yardstick from the fair-division literature.
- Exports: choose the whole schedule or one family for print, CSV and single-sheet Excel. The individual view omits co-assignees. Organizers can separately save the full explanatory workbook and a ZIP of per-family calendars. Only send each family its own calendar.
- Manual single-slot edit: tap a name to replace/swap; hard rules are re-checked, violations are listed with reasons, fairness metrics update live. Spacing is an adjustable weight (default raised after the first version lost to a naive rotation on minimum gap).
- Public holidays: the Cabinet Office `syukujitsu.csv` (2015–2027) is bundled; newer years can be imported (Shift_JIS handled) by dropping the CSV. **Auto-download is deliberately not done**: the Cabinet Office server sends no CORS header, so a page opened from `file://` cannot fetch it (verified), and allowing the request would weaken the `connect-src 'none'` guarantee that the roster never leaves the PC. Missing years produce a warning, never a guess.

**Where Grok fits.** Officers write rules in everyday Japanese ("lower-grade parents get priority for weekday-morning flag duty"). A Grok Bot skill (`skills/toban-rules/SKILL.md`) turns them into rule JSON—no API key, no API cost—and the app's validator (mirrored by `schema/rules.schema.json`) accepts only rules that type-check and resolve against the local roster. **The prompt the app generates contains no roster**: only duty-type ids, grade bands, tag names and the sentences. 16 golden conversions plus 14 rejection cases run in CI.

**Demo (fictional school, 60 families, 465 slots, 2027 school year).** Versus a naive roster rotation: spread of history-inclusive load per share **16.45 → 1.5**, worst deviation from target **10.63 → 0.93**, weighted-EF1 violating pairs **1240 → 132** of 3422, same-family repeats within 7 days **27 → 0**, hard-rule violations **27 → 0**, all slots filled, ~1.7 s on a dev machine (not yet measured on phones). A family-ordered rotation spaces shifts more evenly (min gap 25 vs 26 days after raising the default spacing weight; the first version lost on this at 15 days, and the trade-off against the spread is adjustable). Numbers regenerate with `node scripts/demo-report.js`.

**Grounded in sources we actually opened** (exact quotes in `docs/sources.md`): Personal Information Protection Commission guidance for PTAs and community groups (purpose specification, consent for sensitive data and for distributing rosters, access control), the ministry-commissioned PTA reform report (volunteer-first models, "reduces the burden on families with many siblings", showing numbers to win agreement), and fair-division papers on EF1 / weighted EF1 for indivisible chores.

**Limits.** No optimality or infeasibility proofs; no field trial yet; default weights are placeholders for each group to decide; manual edits are one slot at a time (no drag-and-drop); holidays beyond 2027 need a manual CSV import; browser storage is per browser/PC (use the JSON backup); the release zip is unsigned; not legal advice.

MIT License © proofgauge
