# ライフタイムとリージョン

参照を安全に扱うための根本原則は「参照は、その参照先の所有者よりも長く生存してはならない」という点にあります。Tsuzuri は関数内部の借用期間を自動で推論するため、通常のコードで明示的なライフタイム注釈を書く必要はありません。複数の参照を受け取って特定の入力に由来する参照だけを返す関数や、借用を保持するレコード・判別共用体（`union`）を定義する場面に限って、波括弧で**リージョン**（region: `{r}`）を記述して入出力の依存関係を明示します。

## 要点

- 関数内部の借用期間や単一参照の入出力関係はコンパイラが自動推論し、注釈なしで検証される。
- ブロックや関数を抜ける時点で破棄されるローカル値への参照を外部へ持ち出すと、コンパイルエラー `E1013` となる。
- 複数の参照引数から一部のみを借用して返す関数では、`def f {r s} :: ref {r} T -> ref {s} U -> ref {r} T`（または `Maybe<(RespView {r} * i64)>` 等の複合戻り値型）のように名前付きリージョンを宣言して無関係な引数の拘束を解除できる。
- レコードおよび判別共用体（`union`）は共有借用（`ref {r} T`）と排他借用（`ref mut {r} T`、リージョン指定必須・共用体は非再帰のみ）を保持でき、最大 16 個までの独立リージョンを持てる。
- Rust の `'static` に相当する特別なライフタイム記法はなく、プレーンデータの `const` 定数への共有借用のみがプログラム全体で有効な静的借用となる。

## リージョン推論モデルとスコープ脱出防止（`E1013`）

### ローカル値の参照脱出防止

Tsuzuri では変数が宣言されたブロックを抜けると所有値が破棄されます。破棄されるローカル変数への参照を関数の戻り値やブロック式の値として外へ持ち出そうとすると、コンパイラは `E1013` を報告してダングリングポインタの発生を阻止します。

```text
def dangling :: unit -> ref string = \() ->
    let local = "temporary"
    ref local
```

このコードに対する診断出力は次のとおりです（終了コード `1`）。所有者の宣言位置と破棄されるタイミングがノートで示されます。

```text
./Main.tz:3:5: error[E1013]: borrowed value does not live long enough to leave this block
  3 |     ref local
    |     ^
  note: 'local' is declared here and dropped at the end of this block
    --> ./Main.tz:2:9
  2 |     let local = "temporary"
    |         ^
  help: return the value itself instead of a reference to it, or declare it in an outer scope
```

同様に、外側のスコープにある可変変数 `let mut r` に対して内側のブロックで宣言した短命な変数の参照を代入し、ブロックの外で `r` を使用しようとした場合も `E1013` となります。

### 入出力リージョンの自動結び付け

リージョン注釈を書かない関数が参照（または借用を含むレコード等）を返す場合、コンパイラは関数のシグネチャから安全に入出力の生存期間を結び付けます。

- **参照引数が1つの場合**: 戻り値の借用はその唯一の参照引数に由来するものとして正確に追跡されます。
- **参照引数が複数ありリージョン注釈がない場合**: 戻り値の借用は「すべての参照引数の共通生存期間」に依存するものとして保守的に扱われます（ただし、関数本体が `Maybe.None` のように借用を一切返さないと静的に証明できる場合を除きます）。

```tsuzuri run=5
def non_empty_or :: ref string -> ref string = \text ->
    text

let greeting = "hello"
let picked = non_empty_or (ref greeting)
picked.length
```

`const` で宣言されたプレーンデータ（数値・文字列リテラル・それらの配列やタプル・レコード）は実行ファイルの静的読み取り専用領域に配置されるため、`ref Table` のような借用はスコープに縛られずプログラム全体で有効です。

## 名前付きリージョン `{r}` による借用元の分離

2つ以上の参照を受け取り、そのうち特定の引数に由来する参照だけを返す関数では、名前付きリージョンを宣言することで無関係な引数を借用拘束から解放できます。

```mermaid
flowchart TD
    subgraph Inferred ["リージョン省略時（保守的統合）"]
        A1["引数 left"] --> M["共通リージョン"]
        A2["引数 right"] --> M
        M --> R1["戻り値（left と right の両方を拘束）"]
    end
    subgraph Explicit ["名前付きリージョン {r s} 指定時"]
        B1["引数 left : ref {r} string"] --> R2["戻り値 : ref {r} string"]
        B2["引数 right : ref {s} string"] -.-> Free["呼び出し直後に変更・破棄可能"]
    end
```

### 構文と検証規則

リージョン名は小文字 ASCII 識別子（`r`、`s`、`src` など）で、型変数（`'a`）とは独立した名前空間を持ちます。`def` の関数名、または `record`・`union` の型名（型パラメータがある場合は `<...>` の直後）に `{r s}`（またはカンマ区切り `{r, s}`）として宣言し、参照型に `ref {r} T` / `ref mut {r} T`、借用集約型に `View {r}` / `RespView {r}` と付与します。

- 宣言できるリージョン数の上限は、関数で最大 128 個、レコードおよび判別共用体（`union`）で最大 16 個です（超過は `E1017`）。
- 関数の戻り値には、`ref {r} T` や `View {r}` のように型全体へリージョンを付与する形だけでなく、`Maybe<(RespView {r} * i64)>` や `Result<RespView {r}, DecodeError>` のようにリージョン指定の外部に未注釈の借用や自由な型変数を含まない複合型も記述できます。
- 未宣言のリージョン名の使用、大文字始まりのリージョン名、宣言したもののシグネチャ・フィールド・ケースで一度も使われない未使用リージョンはすべて `E1013` です。
- リージョンは単なるドキュメントではなく検査対象のコントラクトです。戻り値を `ref {r} string` と宣言した関数本体が `{s}` 側の参照を返すと、`E1013`（`returned borrow does not match the declared result region`）になります。また、リージョン注釈の有無で実行時レイアウトや生成される LLVM IR は変わりません。

```tsuzuri run=5
def select_first {r s} :: ref {r} string -> ref {s} string -> ref {r} string = \left right ->
    assert (right.length > 0)
    left

let primary = "alpha"
let mut scratch = "temp"
let chosen = select_first (ref primary) (ref scratch)
// chosen は primary ({r}) のみを借用しているため、scratch ({s}) は即座に上書き可能
scratch = "overwritten"
chosen.length
```

もし `select_first` に `{r s}` を付けなかった場合、`chosen` が生きている間の `scratch = "overwritten"` は借用競合 [`E1014`](borrowing.md) となります。

### 高階関数のリージョン量化

高階関数の仮引数として「特定のリージョンコントラクトを満たす関数」を要求する場合は、関数型の先頭に波括弧で局所リージョンを量化します。

```tsuzuri run=7
def apply_keep {r} :: ({s t} ref {s} string -> ref {t} string -> ref {s} string) -> ref {r} string -> ref string -> ref {r} string = \pick kept temp ->
    pick kept temp

def first {s t} :: ref {s} string -> ref {t} string -> ref {s} string = \a _b -> a

let outer = "tsuzuri"
let kept = {
    let short = "xy";
    apply_keep first (ref outer) (ref short)
}
kept.length
```

`({s t} ref {s} string -> ref {t} string -> ref {s} string)` は「第1引数の借用のみを返す関数」を表します。このため内側のブロックで短命な `short` が破棄されても、戻り値 `kept` は `outer` の借用のみを保持してブロックの外へ安全に返却できます。なお、リージョン量化された関数型は名前付き関数の仮引数型全体にのみ記述でき、その関数は直接呼び出し専用となります（関数値としての取り出しや部分適用は `E1013`）。

## 借用を保持するレコード

レコードのフィールドには共有借用と排他借用の双方を格納できます。単一の共有借用のみを持つレコードではリージョン宣言を省略できますが、複数の独立した借用元を区別する場合や排他借用フィールドを持つ場合はレコードにリージョンを宣言します。

### 複数リージョンを持つレコード

```tsuzuri run=7
record PairView<'a> {r s} { left: ref {r} 'a, right: ref {s} 'a }

def make_pair {r s} :: ref {r} string -> ref {s} string -> PairView<string> {r s} = \left right ->
    PairView { left: left, right: right }

def left_only {r s} :: PairView<string> {r s} -> ref {r} string = \pair ->
    pair.left

let long_lived = "abcdefg"
let extracted = {
    let short_lived = "xy";
    let pair = make_pair (ref long_lived) (ref short_lived);
    left_only pair
}
extracted.length
```

`PairView<string> {r s}` はフィールドごとに借用元を個別に追跡するため、`short_lived` が内側のブロックで破棄されても `{r}` 側の `pair.left` だけをブロック外へ取り出せます。レコード更新構文 `{ pair with right = ref other }` でも各フィールドのリージョンスロットが保たれます。

### 排他借用フィールド（`ref mut {r} T`）

作業バッファやカウンタへの排他参照を束ねるビュー型を作るには、フィールド型を `ref mut {r} T`（または可変スライス `ref mut {r} [T..]`）と宣言します。排他借用フィールドには**リージョン `{r}` の明記が必須**です（省略すると `E1013`）。配列・リスト・`Vec`・レコード内のタプルフィールド・リージョン未宣言または再帰的な共用体・共有参照の内側に排他借用を格納することはできません（`E1013` / `E1005`。ただし後述する非再帰の名前付きリージョン共用体、および `T` が排他参照を含まない標準の `Maybe<ref mut T>` は保持可能です）。

```tsuzuri run=31
record Acc {r} { target: ref mut {r} i64, step: i64 }

def advance {r} :: Acc {r} -> unit = \acc ->
    deref acc.target = deref acc.target + acc.step

let mut total = 1
let acc = Acc { target: ref mut total, step: 15 }
advance (Acc { target: ref mut acc.target, step: acc.step })
deref acc.target = deref acc.target + 15
total
```

排他借用フィールドを含むレコードは非 `Copy` です。`acc.target` を `ref mut` 仮引数へ渡す操作や `ref mut acc.target` は再借用となるため、`acc` 自体を `let mut` にする必要はありません（一方で `let moved = acc.target` のように変数へ取り出すと部分ムーブになります）。また、`ref Acc {r}` のような共有参照越しに内部の排他参照先を書き換えたり排他再借用したりすることは `E1014` で禁止されます。

### 参照自体のリージョンと参照先レコードのリージョンの分離

借用を持つレコードへの排他参照を通じてレコード全体を上書き置換する場合、「参照そのものの生存期間 `{r}`」と「参照先レコードが保持する借用の生存期間 `{s}`」を `ref mut {r} Note {s}` のように分けて記述します。

```tsuzuri run=65
record Note {s} { text: ref {s} string }

def replace_note {r s} :: ref mut {r} Note {s} -> ref {s} string -> ref {s} string = \slot next ->
    let previous = (deref slot).text
    deref slot = Note { text: next }
    previous

let first = "alpha"
let second = "beta!!"
let mut note = Note { text: ref first }
let old = replace_note (ref mut note) (ref second)
note.text.length * 10 + old.length
```

書き込む `next` が参照先レコードと同じリージョン `{s}` を持つことが型で保証されるため、呼び出し元の `note` より短命なローカル文字列を誤って格納してしまう事故が防がれます。

`replace_note` のように結果のリージョンが参照先のリージョン `{s}` である関数を、すべての引数を渡して直接呼んだ結果は、参照先が保持する借用だけを持ち、`slot` に渡した参照の排他借用を持ちません。上の例で `old` が生きている間も `note` を使えるのはこのためです。型クラスのメソッド呼び出し（`Iterator.next (ref mut it)`、パイプライン `ref mut it |> Iterator.next`、利用者定義の型クラスメソッド）も、レシーバの型が具体型か、重複のない一意な総称インスタンス（制約付き総称インスタンスを含む）へ解決されるときは、そのインスタンス関数の直接呼び出しとして借用が決まります。

## 借用を保持する判別共用体（`union {r s}`）

[判別共用体](../types/unions.md)にもレコードと同じく最大 16 個までの名前付きリージョン `union Name<'a> {r s} = ...`（17 個目は `E1017`）を宣言でき、ゼロコピーのパーサトークン・プロトコル応答・編集コマンドをアロケーションなしで表現できます。

- **独立リージョンとケース別の `match` 借用解放**: `EitherBorrow {r s}` のように複数のリージョンを持つ共用体では、ケースごとにどのリージョンスロットに属するかが追跡されます。`match` / `if let` で分解した際、`Left s` を取り出した結果は `{r}` のみを引き継ぎ、`Number n` のように借用を持たないケースのアームでは検査対象の不要なリージョン借用が NLL により即座に解放されるため、直後に元のバッファを書き換え・破棄できます。
- **排他リージョンのケース間共有**: レコードでは 1 つの排他リージョンを 1 フィールドにしか使えませんが、**非再帰の共用体**では一度にいずれか 1 つのケースしか成立しないため、互いに異なるケース間で同じ排他リージョン `{r}` を共有できます（例: `union Edit {r} = Add of ref mut {r} i64 | Zero of ref mut {r} i64 | Skip`）。一方、単一ケースのペイロード内で同一の排他リージョンを複数箇所に使うことや、再帰的な共用体に排他借用を持たせることは `E1013` になります。
- **複合戻り値とレイアウト不変性**: `Maybe<(Token {r} * i64)>` や `Result<Token {r}, string>` のような複合戻り値型をそのまま関数のリージョンコントラクトに記述でき、実行時レイアウト（2 ケース共用体の null ポインタ・ディスクリプタニッチ最適化を含む）はリージョンなしの共用体と完全に同一です。

```tsuzuri run=kept%3D7%20edited%3D50
union EitherBorrow {r s} =
    | Left of ref {r} string
    | Right of ref {s} string
    | Number of i64

union Edit {r} =
    | AddTen of ref mut {r} i64
    | Zero of ref mut {r} i64
    | Skip

def pick_left {r s} :: EitherBorrow {r s} -> ref {r} string -> ref {r} string = \item fallback ->
    match item with
    | EitherBorrow.Left s -> s
    | _ -> fallback

let outer = "tsuzuri"
let kept_len = {
    let short = "xy";
    let v = if short.length > 0 then EitherBorrow.Left (ref outer) else EitherBorrow.Right (ref short);
    let chosen = pick_left v (ref outer);
    chosen.length
}

let mut cell = 40
let cmd = Edit.AddTen (ref mut cell)
match cmd with
| Edit.AddTen p -> deref p = deref p + 10
| Edit.Zero p -> deref p = 0
| Edit.Skip -> ()

$"kept={kept_len} edited={cell}"
```

## 一時値の寿命規則と `E1013`

式の中で生成された一時値（文字列・配列・レコードリテラル、関数呼び出しの戻り値、算術式、型キャストなど）を借用する場合の寿命規則は次のとおりです。

1. **文末寿命の一時スロット（明示的 `ref <rvalue>` と暗黙借用引数）**: 変数やフィールド以外の値式（一時値）に対する明示的共有借用 `ref expr` は、包含する最小の文（`let` 初期化式、式文、ブロック末尾式、分岐アーム、条件式・短絡論理演算の評価単位）の終端まで生存する匿名一時スロットへ自動的に昇格します。同一文内に複数の `ref expr` 一時スロットがある場合は左から右へ評価され、文の終端で逆順に `Drop` およびヒープ解放が行われます。ただし、結果が借用を持たない呼び出しへ全引数を一度に渡す形で直接渡した `ref expr`（関数値の呼び出しは 1 引数時、リージョン契約付き関数では結果の借用元でない仮引数）は暗黙借用引数と同じ呼び出し一時値となり、呼び出し完了直後に生成順で破棄されます（タプル要素、借用を返す関数を通した引数、2 引数以上の関数値呼び出し、パイプライン左辺の `ref expr`、および `(ref expr).field` は文の一時スロットを使います）。また、パターン分解 `let`（`let ... else` を含む）の文は初期化式までであり、初期化式の値が一時スロットの借用を持つと `E1013` になります。関数呼び出しの暗黙借用引数（`inspect (make_record ())`）でも同様に呼び出し完了直後に破棄されます。
2. **文外・スコープ外への持ち出し禁止（`E1013`）**: 一時スロットの借用を `let r = ref (Vec.to_array v)` のように変数へ束縛して次の文へ持ち越そうとしたり、関数の戻り値 `ref (make_string ())`・部分適用 `let f = pair_with (n as i64)`・外部コンテナへの格納（`Vec.push_mut (ref (make_string ())) (ref mut out)`）によって文の終端より外側へ延長しようとしたりすると `E1013`（`borrow_of_temporary` 等）になります（文字列リテラルに対する `ref "..."` も静的昇格は行われず文末寿命に従います）。また、呼び出し先がそのリファレンスを呼び出し後も残る場所（値渡しされた `Rc`・`Arc` の共有セル、キーを借用する `Index` の結果、`Anchor.create`・`Anchor.create_shared` など）に保存する場合も `E1013` で拒否されます（GA97）。複数の文を跨いで参照を保持する場合は、先に `let value = ...` で所有者を変数へ束縛するか、トップレベルの `const` を借用します。
3. **排他借用とビュー添字のベース（`E1013`）**: 変数やフィールド以外の一時値に対する排他借用 `ref mut (make_record ())`、および `Tensor`・`Matrix`・配列のスライスウィンドウ `ref (make_tensor ())[0..<2]` のように一時値をベースとするビュー生成は `E1013`（`borrow_of_temporary`）となります。
4. **関数値の呼び出しへの一時値（`E1013`）**: 関数値（`let` で束縛したラムダや部分適用、関数型の引数、レコードのフィールド）の呼び出しで、暗黙借用の引数へ一時値を貸せるのは、引数が 1 個の呼び出しだけです。関数値は引数を段階に分けて受け取ることがあり、一時値を貸すと後の引数が最初の段階より前に評価されるためです。`let show = \a b -> Debug.print a` では `a` の型が `Debug.print` の仮引数から `ref 'a` に決まるので、`show 1 2` は `E1013`（`borrow_of_temporary`）です。`let one = 1` で束縛して `show one 2` と渡すか、`\(a: i64) b -> Debug.print a` のように仮引数の型を書きます。

```tsuzuri run=11
def select_non_empty {r s} :: ref {r} string -> ref {s} string -> ref {r} string = \primary fallback ->
    assert (fallback.length > 0)
    primary

let kept = "tsuzuri"
// 第2引数の ref ("tmp" + "!") は文末で破棄されるが、戻り値は {r} のみを保持するため束縛可能
let view = select_non_empty (ref kept) (ref ("tmp" + "!"))
let sum = Array.sum (ref [2, 2])
view.length + sum
```

## 保守的解析の境界条件

名前付きリージョンによる入力ごとの分離は、名前付き関数の直接の完全適用、`let` および多リージョンレコード・共用体を直接の型に持つ `let mut` の束縛・全体代入・フィールド代入、`if` / `match` / `while` / `for` の合流、レコード構築とフィールド読み出しで精密に機能します（`Drop` の破棄順序検査では引き続き全スロットの和集合が検査されます）。一方、次のケースではコンパイラは健全性を優先して関係するすべてのリージョンを保守的に統合します。

| 構文・操作 | リージョン・借用解析の扱い |
| --- | --- |
| 関数値化・部分適用、クロージャ捕捉、リージョン未注釈の可変セル（`Mutex` 等）、タプル・配列・リージョン未宣言の共用体への格納 | 関係する全リージョンの借用をまとめて保持する |
| 型エイリアス `type`、リージョン未宣言の共用体ケース、`const`、ローカル変数の型注釈への `{r}` 指定 | 記述不可（`E1013`） |
| `ref mut` や共有セル（`Mutex`・`SyncMap` 等）への借用値の書き込み | 書き込んだ値の借用が書き込み先の所有者へ伝播する。関数内のローカル値の借用を呼び出し元の参照先へ書き込むと `E1013`。また、自身の局所値やロックの中身の借用を渡しうる関数値の型（`lend_types`・`lock_types`）では、渡したコールバックがその借用を残すと `E1013` となり、関数値の本体の内部で捕捉した関数に局所値やロックの中身の借用を渡して残す場合も関数値生成位置で `E1013`（GD22） |
| `ref mut {r} T {s}` の書き込み先コントラクトへ一時値を渡す呼び出し | リージョン `s` を持つ `ref` パラメータ（`ref {s} U` や `ref View {s}`）に一時値（`ref (expr)` や暗黙借用）を渡すと `E1013`。先に `let` で束縛するか、仮引数を `ref {a} View {s}` と書く |
| スコープ付き直列コールバックでの排他借用捕捉 | 捕捉した `ref mut` 先から派生する参照をコールバックの戻り値や外部格納先へ残すと、後続呼び出しによる上書き解放を防ぐため `E1013` |
| [`Drop`](drop.md) を持つ値への借用格納 | `Drop.drop` 実行時に参照先がすでに破棄されている順序（後から宣言した変数の借用を保持する場合や逆順フィールドの自己参照）を `E1013` で拒否 |
| 収束しないループ内借用伝播 | セルを所有するクロージャへ参照仮引数経由の借用を反復格納する等、借用集合が発散するループは上限判定により `E1017`（`loop_ownership_limit`）で停止 |

関数値として渡した途端に `E1013` や `E1014` が生じる場合は、名前付き関数を直接呼び出す形にするか、参照ではなく所有値を返す設計に切り替えます。

## 関連項目

- [所有権とムーブ](ownership-and-move.md)
- [借用と参照](borrowing.md)
- [メモリレイアウトとアロケータ](memory-layout.md)
- [Drop とリソース解放](drop.md)
- [レコード](../types/records.md)
- [判別共用体](../types/unions.md)
- [ラムダ式](../expressions/lambdas.md)
