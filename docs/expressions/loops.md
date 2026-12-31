# ループと反復

Tsuzuri は、コレクションやイテレータ・整数範囲を走査する `for ... in`、両端を含む整数カウンタループ `for ... = ... to / downto`、および条件やパターン一致が成り立つ間繰り返す `while ... do`・`while let ... do` の反復構文を備えています。すべてのループ式は評価結果として `unit`（`()`）を返し、`break` と `continue` による制御および単一所有権の安全性検査が統一的に適用されます。

## 要点

- すべてのループ構文の本体と式全体の評価型は `unit`（`()`）です。集計結果を作る場合はループの外側で `let mut` 変数を宣言して更新します。
- `for pat in source do` は配列・スライス・リスト・`Vec`・文字列・整数範囲・`Seq`・組み込み型クラス `Iterator<Self, Item>` の実装型（値渡しおよび `ref mut` インプレース前進）・受信チャネルを直接走査し、配列やリストは複製せず共有借用します。
- 整数範囲は、半開区間 `a ..< b`、閉区間 `a ..= b` および `a .. b`、左開区間 `a <.. b`、開区間 `a <..< b`、ならびにステップ指定 `a .. step ..= b` などをサポートします。
- 末尾相対位置 `^k`（`^0` が末尾要素）は添字・スライス専用であり、配列の末尾基準で反復する場合はスライス借用 `for x in ref xs[1 ..< ^0] do` または `xs.length - k` を用います。
- `for i = a to b do` / `downto` は任意の整数型に対応し、型の最大値・最小値（符号なし型の `0` を含む）が終点であってもオーバーフローによる無限ループを起こさず安全に停止します。
- `while let パターン = 式 [when 条件] do 本体` は、パターン（および任意のガード）が一致する限り反復を続ける条件付きパターン束縛ループであり、網羅的なパターンや未更新ローカル変数による意図しない無限ループには警告 `W1003` が出ます。
- ループの外側で宣言した非 Copy 変数をループ本体内でムーブしたまま次の反復へ進むコードは `E1012` で拒否されます（反復末尾までの再代入、または直後の `break` で回復します）。

## 3 系統のループ構文の比較

| 構文 | 主な対象・用途 | ループ変数の束縛 | ステップ幅 |
| --- | --- | --- | --- |
| `for pat in source do` | コレクション要素の走査、ステップ付きや半開区間の整数範囲、`Iterator`、`Seq`、チャネル受信 | 網羅的なパターン `pat`（不変） | 範囲では任意の整数ステップ（既定 `1`） |
| `for i = a to b do`<br/>`for i = a downto b do` | 両端を含む単純な昇順・降順の整数カウンタ | 単一の識別子 `i`（不変） | `+1`（`to`）または `-1`（`downto`）固定 |
| `while cond do`<br/>`while let pat = expr [when g] do` | 反復回数が事前に定まらない状態駆動ループ・パターン一致駆動ループ | `while` はなし、`while let` は条件付きパターン `pat` | 任意 |

---

## コレクションの反復（for ... in）

```text
for パターン in コレクション式 do
    本体
```

`コレクション式` はループ開始時に 1 回だけ評価されます。各反復で要素が網羅的なパターン（識別子、タプル `(a, b)`、レコードなど）に束縛され、本体が実行されます（`Some x` のような条件付きパターンは `E1021` で拒否されます）。

```tsuzuri run=14
let pairs = [(1, 2), (3, 4)]
let mut weighted = 0

for (left, right) in pairs do
    weighted = weighted + left * right

weighted
```

### 直接反復できる型と Module.iter を使う型

`for ... in` が直接受け付ける型と、列挙される要素の型・所有権の扱いは次のとおりです。

| 走査対象 | 要素の型 | 所有権・借用の挙動 |
| --- | --- | --- |
| 配列 `[T]`、配列スライス `ref [T]` | `T`（非 Copy は読み取りビュー） | コレクション全体を共有借用（ディープコピーなし） |
| 連結リスト `[\|T\|]` | `T`（非 Copy は読み取りビュー） | 先頭チャンクから共有借用 |
| `Vec<T>` | `T`（非 Copy は読み取りビュー） | インデックス昇順に共有借用 |
| `string` | `i16u`（UTF-16 コード単位） | 文字列を共有借用（`.length` と同じ 16 ビット単位。サロゲートペアは 2 回） |
| `utf8string` | `ubyte`（UTF-8 バイト） | バイト列を共有借用（8 ビット単位） |
| 整数範囲（`0 ..< n` 等） | 境界と同じ整数型 | 値を 1 つずつ生成 |
| `Iterator<Self, Item>` 実装型（値 `iter`） | `Item` | 非 Copy イテレータの所有権を消費し、ループ終了時（`break` を含む）にデストラクタ（`Drop`）を 1 回だけ実行 |
| `ref mut Self`（`Self : Iterator<Item>`） | `Item` | 呼び出し元のイテレータをインプレースで前進（`break` 後に残りの要素を継続取得可能。共有参照 `ref Self` は `E1005`） |
| `Seq<'a>` | `'a` | **ワンショット消費**（`Seq` 自体がムーブされ再利用不可 `E1012`） |
| `Channel<T>`、`ReceiveOnly<T>`（および `ref`） | `T`（受信した所有値） | チャネルが閉じて空になるまで `Channel.recv` で待機・受信 |

- **連想コレクションの走査**: `Map`・`Set`・`HashMap`・`HashSet` は直接 `for ... in` に渡すと `E1005` になるため、`Map.iter (ref m)` のように明示的に各モジュールの具体 `Iterator` レコードへ変換してから走査します（ヒープ確保なし。`Seq` が必要な場合は `Seq.of_iter`）。
- **固定長配列 `[T; N]`**: 直接は反復できないため（`E1005`）、`for i in 0 ..< N do` のように添字範囲で走査するか、`ref values[0 ..< N]` などのスライスとして渡します。
- **走査中の保護と要素借用**: 配列・リスト・`Vec`・文字列の走査中は元のコレクションが共有借用されるため、ループ内で元のコレクションへ代入・ムーブ・排他借用を行うと `E1014` になります。また `for unit in text do` で得られる `string` のコード単位 `unit` は反復ごとの一時値であるため、`ref unit` を反復の外へ持ち出すことはできません（`E1013`）。配列要素への `ref` は配列自体の生存期間に従います。

```tsuzuri run=42
let scores = Map.singleton "answer" 42
let mut found = 0

for (key, value) in Map.iter (ref scores) do
    if deref key == "answer" then
        found = deref value

found
```

### 値型 `Iterator<Self, Item>` とインプレース反復

利用者定義のイテレータは、遅延クロージャによる `Seq<'a>` に加えて、スタック上の状態レコードや共用体をヒープアロケーションなしでインプレース更新する組み込み型クラス **`Iterator<Self, Item>`**（メソッド `Iterator.next :: ref mut Self -> Maybe<Item>`）によって定義できます。

- **単相化による直接呼び出し**: イテレータ型 `Self` が要素型 `Item` を一意に決定し（重複する `Self` インスタンスや配列・文字列など組み込み反復対象型の上書きは `E1016`）、関数や条件付きインスタンスでは `Iterator<'it, 'a> => ...`（または `@'it : Iterator<'a>`）で制約できます。`dyn Iterator` による動的ディスパッチは行わず（`E1028`）、すべてコンパイル時に具体型の `next` 関数への直接呼び出しへ単相化されます。
- **値消費（`for x in iter`）と部分消費（`for x in ref mut iter`）**: 値渡し `for x in iter do ...` は非 Copy イテレータを消費し、完走時・`break` 脱出時のいずれでも終了時にデストラクタ（`Drop`）を 1 回だけ実行します。一方、`for x in ref mut iter do ...` は呼び出し元のイテレータ状態をその場で進めるため、`break` で抜けた直後に `Iterator.next (ref mut iter)` や別の `for` ループで残りの要素を引き続き読み進められます（共有参照 `ref iter` は状態を進められないため `E1005` で拒否されます）。
- **効果と借用寿命**: 利用者定義の `Iterator` は無限列も表現できるため `while` と同じく `diverge` 効果を持ちます（`@terminates` の対象外）が、`next` とループ本体がヒープ確保を行わなければ **`@no_alloc` をそのまま満たします**。共有借用フィールドを持つイテレータ（標準モジュール `Iter` の `Iter.lines_bytes`・`Iter.split_byte` や `Regex.find_iter`・`Regex.find_bytes_iter` など）では、各反復の `ref mut` 借用と元バッファの共有借用リージョンが分離されるため、取り出したスライスを集約しつつ元バッファの生存中の書き換え（`E1014`）やスコープ外漏出（`E1013`）が静的に防止されます。この分離は `Iter` のアダプタ（`Iter.take`・`Iter.filter` など）を重ねたイテレータでも成り立ちます。要素は元バッファの借用だけを持つので、イテレータの型が具体型か、または重複のない一意な総称 `Iterator` インスタンスへ解決される場合（制約付き総称インスタンスを含む）は、次の形も受理されます。
  - `for line in Iter.lines_bytes (ref hay) do kept = line` のように要素を外の `let mut` 変数へ持ち越す形（`for v in ref mut it` も同じ）
  - 局所変数のイテレータから `Iterator.next (ref mut it)`・`Iter.next (ref mut it)`・パイプライン `ref mut it |> Iterator.next` で取り出した 2 つの要素を同時に使う形
  - 関数がパラメータとして受け取った `ref mut` イテレータをそのまま `Iterator.next it`（または `Vec.pop_mut v`）で 2 回呼び、2 つの要素を同時に使う形（暗黙・明示の再借用をたどってルート借用へ到達するため。lending イテレータや生存中の局所再借用とのエイリアス競合は引き続き `E1014`）

  次の形は `E1014` です。
  - イテレータ自身の記憶域を貸し出す lending イテレータの要素を、次の `next` の後に使う形（アダプタを挟んでも同じです）
  - 型変数そのものをレシーバとする呼び出しなど、一意なインスタンスへ解決されないメソッド呼び出しの要素を 2 つ同時に使う形や外の変数へ持ち越す形。`Iter.next (ref mut it)` と書くと受理されます

```tsuzuri run=sum%3D6%20next%3D4
record Counter { current: i64, finish: i64 }

instance Iterator<Counter, i64> {
    fn next self =
        if self.current > self.finish then Maybe.None
        else
            let v = self.current
            self.current = v + 1
            Maybe.Some v
}

@no_alloc
def partial_sum :: unit -> (i64 * i64) = \() ->
    let mut it = Counter { current: 1, finish: 5 }
    let mut sum = 0
    for x in ref mut it do
        sum = sum + x
        if x == 3 then
            break
    let next_val = Maybe.or (-1) (Iterator.next (ref mut it))
    (sum, next_val)

let (sum, next_val) = partial_sum ()
$"sum={sum} next={next_val}"
```

---

## 整数範囲の反復

`for i in ... do` では、`i8`〜`i128` および `i8u`〜`i128u` のすべての整数型について、端点の開閉を明示した範囲構文とステップ幅指定を使用できます。

| 範囲構文 | 区間の意味 | ステップ指定の可否 | 用途・備考 |
| --- | --- | --- | --- |
| `a ..< b` | 半開区間 $[a, b)$（始端を含み終端を含まない） | `a .. step ..< b` | 添字走査 `0 ..< xs.length` に推奨 |
| `a ..= b` | 閉区間 $[a, b]$（始端・終端ともに含む） | `a .. step ..= b` | 終端を含むことを明示する形式 |
| `a .. b` | 閉区間 $[a, b]$（始端・終端ともに含む） | `a .. step .. b` | `..=` と同じ閉区間の正準形 |
| `a <.. b` | 左開右閉区間 $(a, b]$（`a + 1` から `b` まで） | 不可（`E0002`） | 始端を除き終端を含む区間 |
| `a <..< b` | 開区間 $(a, b)$（`a + 1` から `b - 1` まで） | 不可（`E0002`） | 両端を含まない開区間 |

```tsuzuri run=idx%3D123%20step%3D28%20open%3D5
let words = ["a", "bb", "ccc"]
let mut idx = 0
for i in 0 ..< words.length do
    idx = idx * 10 + words[i].length

let mut step_sum = 0
for n in 10 .. -2 ..= 4 do
    step_sum = step_sum + n

let mut open_sum = 0
for k in 1 <..< 4 do
    open_sum = open_sum + k

$"idx={idx} step={step_sum} open={open_sum}"
```

### 範囲評価・境界安全性・スライスとの連携

- **評価順序とゼロステップトラップ**: 始点・ステップ・終点は同じ整数型でなければならず、ループ開始前に左から右へ 1 回ずつ評価されます。ステップを省略すると `1` になり、負のステップを指定すると降順になります。ステップが `0` の場合は範囲が空であっても実行時に `range step is zero` でトラップします。
- **型の端における安全性**: 次の値がその整数型の表現範囲を超える場合はオーバーフローして無限ループになることなくその場で反復を終了します。また `127i8 <.. 127i8` や `255i8u <.. 255i8u` のように始点が型の最大値である左開区間も、`start + 1` を折り返さずに 0 回の反復として安全に終了します。
- **境界検査の除去と `@no_trap`**: `for i in 0 ..< xs.length do`（および `0 ..= xs.length - 1`）の内部での `xs[i]` アクセスは、コンパイラによって境界内であることが証明され、境界検査の省略および `@no_trap` の通過対象になります。`while` ループでも、`pos >= 0 && pos <= xs.length - k` の中の `xs[pos + d]`（`d < k`。`pos` が次に変わるまで）や、`while i < xs.length do ... i = i + 1` のカウンターの `xs[i]` は同じく証明されます（[Array](../stdlib/collections/array.md#インデックス添字と末尾相対位置-k)）。
- **値としての保存不可**: 整数範囲は `for ... in` 専用の構文であり、`let r = 0 ..< 10` のように変数へ束縛すると `E1005` になります。
- **閉区間 `a .. b` の一貫性**: `for i in a .. b` と配列スライス `ref xs[a..b]` の双方が「終端を含む閉区間」として統一されています（半開区間は `a ..< b` / `ref xs[a..<b]`）。
- **末尾相対境界 `^k` との組み合わせ**: `^0`（末尾要素）や `^1`（末尾の 1 つ手前）は対象コレクションの長さに対する相対指定であるため、ブラケット `[...]` の外にある整数範囲 `for i in 0 ..< ^1 do` には直接書けません（`E0002` `from_end_outside_index`）。末尾を基準に一部区間を走査したい場合は、スライス借用 `ref xs[1 ..< ^0]` を `for ... in` に渡すか、`xs.length - 1` を使用します。

```tsuzuri run=90
let xs = [10, 20, 30, 40, 50]
let mut middle_sum = 0

for v in ref xs[1 ..< ^0] do
    middle_sum = middle_sum + v

middle_sum
```

---

## カウンタループ（for ... to / downto）

両端を含むステップ幅 `1` の昇順ループは `for 識別子 = start to finish do`、ステップ幅 `-1` の降順ループは `for 識別子 = start downto finish do` でも記述できます。

```tsuzuri run=55%203210
let mut asc: i64 = 0
for i = 1 to 10 do
    asc = asc + i as i64

let mut desc: i64 = 0
for b = 3i8u downto 0i8u do
    desc = desc * 10 + b as i64

$"{asc} {desc}"
```

- ループ変数は不変の単一識別子であり（パターン分解は不可、本体での再代入は `E1014`）、型は `start` と `finish` から推論されます（`i8`〜`i128`・`i8u`〜`i128u` すべてに対応し、文脈がなければ `i32`）。
- 走査方向に対してすでに空の範囲（`10 to 1` や `1 downto 10`）では本体は 1 度も実行されません。
- `2147483647i32` までの `to` や `0i8u` までの `downto` など、型の限界値を終点に指定してもカウンタ折り返しを起こさず最終反復の直後に停止します。

---

## 条件反復ループ（while ... do）

事前に反復回数が定まらない処理には `while 条件式 do 本体` を使用します。

```tsuzuri run=16
let mut value = 1

while value < 10 do
    value = value * 2

value
```

- 条件式は厳密に `bool` 型でなければならず（`E1003`）、各反復の開始前に毎回評価されます。初回から `false` であれば本体は 1 度も実行されません。
- `while true do` と `break` を組み合わせて本体途中に脱出条件を持つループを書けます。なお、静的効果検査 `@terminates` で `while` および `while let` ループは停止保証の対象外（`diverge`）と判定されます。

### 条件付きパターン束縛ループ（while let）

`if let` と対称な条件付きパターン束縛ループ **`while let <パターン> = <式> [when <ガード式>] do <本体>`**（および波括弧形式 `while let <パターン> = <式> [when <ガード式>] { <本体> }`）を使用できます。

```text
while true do
    match <式> with
    | <パターン> [when <ガード式>] -> <本体>
    | _ -> break
```

`while let` は上記の `while` + `match` と **100% 同一**の意味論・評価順序・所有権移動・借用ビュー束縛（`ref mut` 共用体に対する可変ペイロード束縛を含む）・デストラクタ（`Drop`）解放順序・`break` / `continue` の挙動・`const def` でのコンパイル時評価・コンピュテーション式対応（`IO { ... }` での直接ループ展開およびカスタム `.tc` ビルダーでの `While` / `Delay` / `Zero` 展開。`Combine` は後続文があるときのみ必要。展開内部でローカルの `let rec` を使うため、型変数を含む値や遅延ビルダーでの所有値の直接捕捉は `E1005`・`E1013`・`E1012` となり、必要に応じて先に `let view = ref c` と借用へ束縛する。GD25）・効果解析（`diverge` 効果）・生成 LLVM IR を持ちます。

- **不一致時の一時所有値の確定解放**: `<式>` が非 Copy の所有値を返す場合、パターン不一致または `when` ガード不成立でループを終了する経路でも、その一時所有値のデストラクタが確実に実行されてからループを抜けます。
- **`continue` と `break`**: 本体内の `continue` は次の反復の `<式>` の再評価へ進み、`break` はパターン束縛変数と内側の活性スコープを宣言の逆順（LIFO）に解放してループを終了します。
- **意図しない無限ループを防ぐ静的警告（`W1003`）**:
  1. `when` ガードを持たない `<パターン>` が網羅的である場合（例: `while let (a, b) = next_pair () do ...` のように終了分岐が到達不能になる場合）に `W1003` が報告されます。
  2. `<式>` が単純なローカル変数 `v`（またはその共有借用 `ref v`）であり、`<ガード式>` と `<本体>` の中で `v` への再代入も `ref mut v`・`ref mut v[a..b]` や `ref mut [T..]` 引数渡し（`Array.write 0 9 v` 等）による排他借用も行われず、`break` や早期 `return` による脱出も存在しない場合（`if let` と書き間違えた `while let Maybe.Some x = opt do ...` など）にも `W1003` が報告されます（`<ガード式>` が読むローカル変数を更新または排他借用する場合も報告されません）。

```tsuzuri run=60
let mut stack = Vec.of_array [5, 10, 20, 30]
let mut total = 0

while let Maybe.Some top = Vec.pop_mut (ref mut stack) when top >= 10 do
    total = total + top

total
```

---

## break と continue

すべてのループ構文では、`break` と `continue` を使用できます。両者とも評価型は `unit` です。

```tsuzuri run=12
let mut sum = 0

for n in 1 ..= 10 do
    if n % 2 == 1 then
        continue
    if n > 6 then
        break
    sum = sum + n

sum
```

- **`break`**: 最も内側のループを即座に終了します。その反復内で作成されたローカル所有値は逆順（LIFO）に解放されます。
- **`continue`**: 現在の反復の残りを破棄（ローカル所有値を解放）し、次の反復のステップ更新・条件判定へ進みます。`while` ループで `continue` を使う際は、カウンタ更新がスキップされて無限ループにならないよう配置順に注意してください。
- **越えられない境界（`E1023`）**: 値付き `break` や外側のループを指定するラベル付き脱出はありません。また、ラムダ式、`tzroutine { ... }`、コンピュテーション式、および `finally` 節を持つ `try` 式の内側からは外側のループへ `break` / `continue` できません（`E1023`。`finally` を持たない `try ... with` からは脱出可能です）。

---

## ループ内の所有権管理（E1012 と再代入による回復）

ループ本体は複数回実行されうるため、ループの外側で宣言された非 Copy 変数（`string` や `Vec` など）を本体内でそのまま消費（ムーブ）して次の反復へ進むと、2 回目の反復でムーブ済みの値を読むことになるためコンパイルエラー **`E1012`**（`note: value moved here, in the previous iteration of the loop`）になります。

```text
def consume :: own string -> i64 = \s -> s.length

let token = "once"
for _ in 0 ..< 3 do
    let _ = consume token
// error[E1012]: use of moved or partially moved value 'token'
```

ループ内で外側の非 Copy 変数をムーブしたい場合は、次のいずれかの方法で所有権の整合性を保ちます。

1. **参照で渡す**: 値を消費する必要がなければ、共有借用（`ref token` または共有借用引数の関数）で読み取ります。
2. **`let mut` と再代入で回復する**: 変数を `let mut` で宣言し、次の反復が始まる前（`continue` 経路を含むすべての継続経路）に新しい所有値を再代入します。
3. **ムーブ直後に `break` で脱出する**: 消費した反復で必ず `break` してループを終える場合、次の反復は実行されないため再代入なしでコンパイルを通過します。

```tsuzuri run=step-3%3A16
def consume_and_count :: own string -> i64 = \s -> s.length

let mut state = "init"
let mut total_chars = 0

for step in 1 ..= 3 do
    total_chars = total_chars + consume_and_count state
    state = $"step-{step}"

$"{state}:{total_chars}"
```

## 関連項目

- [条件分岐](./conditionals.md)
- [関数型の書き方の性能指針](./functional-performance.md)
- [演算子と式](./operators.md)
- [束縛と値](./bindings-and-values.md)
- [パターンマッチング](./pattern-matching.md)
- [コントラクトと属性](./contracts-and-attributes.md)
- [所有権とムーブ](../ownership/ownership-and-move.md)
- [借用と参照](../ownership/borrowing.md)
- [Seq](../stdlib/collections/seq.md)
- [Channel](../stdlib/sync/channel.md)
- [Slice](../stdlib/numeric/slice.md)
