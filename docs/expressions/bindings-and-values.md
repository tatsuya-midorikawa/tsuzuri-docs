# 束縛と値

Tsuzuri は式指向の静的型付け言語であり、ブロックや制御構造を含むあらゆる計算が「値」を生成します。値への名前付けには不変束縛 `let`、ローカル状態の更新には可変束縛 `let mut`、コンパイル時に確定する定数には `const`（およびコンパイル時評価関数 `const def`）を使用します。

## 要点

- 変数束縛は既定で不変（`let`）であり、再代入が必要なローカル変数にのみ `let mut` を明示します。
- 再代入には `=`、等値比較には `==` を用います。既存の代入可能な変数・フィールド・要素群に対するタプル一括代入 `(p1, p2, ...) = expr`（一時変数なしの交換 `(a, b) = (b, a)` や `_` 破棄を含む）もサポートされており、代入式の評価値はいずれも `unit`（`()`）です。
- `let` の左辺にはタプルやレコードなどの網羅的な分解パターンを記述できます（条件付きパターンは `E1021`）。一方、ブロック内では不一致時に `return`・`break`・`continue` 等で確定的に脱出する発散ガード束縛 **`let <pattern> = <expr> else <diverging_expr>`** により、`Maybe`・`Result`・共用体の要素をネストなしでフラットに取り出せます。
- 同一スコープ内でのシャドーイング（同名での再束縛）が可能であり、異なる型への束縛し直しも許されます。
- `const` は明示的な具体型注釈を伴うコンパイル時定数です。ループや分岐・再帰・局所 `Vec` 構築・文字列走査・`Unicode` 分類を伴う定数生成には `const def` を併用でき、Copy な静的対象データの定数は実行ファイル内の読み取り専用静的データ（`.rodata`）を直接参照します。
- 未完成の式の位置には型付きホール `?`（または `?name`）を置くことができ、期待される型とスコープ内の候補を診断 `E1030` で対話的に確認できます。

## 宣言構文の選び方

値が確定するタイミングと、実行中の再代入の要否によって宣言構文を選択します。

| 構文 | 確定時期 | 再代入 | 型注釈 | 主な用途 |
| --- | --- | --- | --- | --- |
| `let pat = expr` | 実行時 | 不可 | 省略可（型推論） | 通常のローカル値束縛、タプル・レコードの分解 |
| `let pat = expr else div` | 実行時 | 不可 | 省略可（型推論） | 条件付きパターンのガード束縛（不一致時に `return`/`break`/`continue` で脱出） |
| `let mut x = expr` | 実行時 | 可（`=`） | 省略可（型推論） | ループ内の集計変数、ローカルな状態更新 |
| `const Name: T = expr` | コンパイル時 | 不可 | 必須（具体型） | プログラム定数、設定値、静的ルックアップ表 |
| `const def f :: ...` | コンパイル時 / 実行時 | — | 必須（具体型） | `const` の初期化式で使う表生成・ハッシュ・数列計算 |

```mermaid
flowchart TD
    start["値・計算の定義"] --> compile{"コンパイル時に確定させるか？"}
    compile -->|はい| complex{"ループ・match・再帰が必要か？"}
    complex -->|はい| const_def["const def で計算関数を定義し<br/>const から呼び出す"]
    complex -->|いいえ| const_decl["const Name: Type = 式"]
    compile -->|いいえ| mutable{"実行中に再代入が必要か？"}
    mutable -->|はい| let_mut["let mut name = 式"]
    mutable -->|いいえ| let_imm["let パターン = 式（基本推奨）"]
```

## 不変束縛（let）と分解束縛

ローカルな値への名前付けには `let` を使います。一度束縛した不変変数へ後から別の値を再代入しようとすると、コンパイルエラー `E1014` になります。

```text
let パターン [: 型] = 式
```

型注釈を省略すると、右辺の式や後続の使用箇所から双方向型推論によって型が決定されます。型を明示する場合はパターンの後ろに `: 型` を記述します。

```tsuzuri run=1320
let price: i64 = 1200
let tax_rate = 10
let tax = price * tax_rate / 100
let total = price + tax

total
```

`let` は「束縛先を後から差し替えられない」ことを表すものであり、右辺がコンパイル時定数である必要はありません。関数呼び出しの戻り値やヒープ上に確保したコレクションなど、任意の実行時計算の結果を束縛できます。

### パターンによる分解束縛

不変の `let` の左辺には、単一の識別子だけでなく、タプル・レコード・1 ケースのみの共用体・ワイルドカード `_` といった**網羅的なパターン**（どの値に対しても必ずマッチするパターン / irrefutable pattern）を記述して値を分解できます。

```tsuzuri run=42
record Point { x: i64, y: i64 }

let (base, scale) = (10, 3)
let Point { x = dx, y = dy } = Point { x: 8, y: 4 }

base * scale + dx + dy
```

一方、`let Some x = maybe_val` や定数リテラルを含むパターンのように、実行時の値によっては一致しない可能性がある**条件付きパターン**（refutable pattern）を単独の `let` に書くことはできず、コンパイルエラー `E1021` で拒否されます。失敗しうる値の分岐と取り出しには、次項の発散ガード束縛 `let ... else` または [`match` 式](./pattern-matching.md)を使用します。

### 発散ガード束縛（`let ... else`）

ブロック内部（関数本体・ラムダ本体・ループ本体・分岐本体・波括弧ブロック・コンピュテーション式内の通常 `let` 文）では、`else` 節で現在のスコープから確定的に脱出することを条件として、条件付きパターンの束縛変数をネストなしで外側の後続スコープへ導入できます（暗黙の型変換なし）。

```text
let パターン [: 型] = 式 else 発散式
```

- **発散要件（`E1003`）**: `発散式` のすべての実行経路は、包含関数からの早期 `return`、包含ループの `break` / `continue`、`unreachable ()`（`|>` パイプライン呼び出しを含む）、制約なし多相ボトム戻り値関数の呼び出し、または全経路が発散する `if` / `match` / 無限 `while true` で終わらなければなりません。通常の値へフォールスルー可能な式（`let Maybe.Some x = m else 0` など）は `E1003` で拒否されます。
- **構文制約（`E0002`）と到達不能警告（`W1003`）**: `let mut`・`let rec`・`use`・`let!`・`where` およびモジュールトップレベルには `else` を付与できません（`E0002`）。また、パターンが網羅的（例: `let (a, b) = pair else return 0`）である場合は `else` 節が到達不能となるため警告 `W1003` が報告されます。
- **2 アーム `match` との完全等価性**: 評価順序・所有権ムーブ・共有借用ビュー・`ref mut` 共用体の可変ペイロード束縛・`const def` 定数評価・未束縛部分および先行ローカル変数の LIFO 逆順 `Drop` 解放順序は、後続文全体を `<rest>` とした `match <expr> with | <pattern> -> <rest> | _ -> <diverging_expr>` と完全に同一です（ただし、`<expr>` 内の `ref <rvalue>` 一時スロット（`OWN-034`）は `match` と異なり `let` の初期化式の終端で解放されるため、その借用を `<rest>` へ持ち越すと `E1013` になります）。

```tsuzuri run=150%3Abad-port
def parse_endpoint :: Maybe<i64> -> Result<i64, string> -> Result<i64, string> = \port_opt weight_res ->
    let Maybe.Some port = port_opt else return Result.Error "bad-port"
    let Result.Ok weight = weight_res else
        return Result.Error "bad-weight"
    Result.Ok (port + weight)

let ok_val = match parse_endpoint (Maybe.Some 100) (Result.Ok 50) with
    | Result.Ok n -> str n
    | Result.Error e -> e
let err_val = match parse_endpoint Maybe.None (Result.Ok 50) with
    | Result.Ok n -> str n
    | Result.Error e -> e

$"{ok_val}:{err_val}"
```

### ローカルな再帰関数の束縛（let rec）

通常の `let` では、右辺の式の中から左辺の名前を参照できません（未定義の識別子 `E1002`）。関数本体やブロックの内部で自分自身を呼び出す補助関数を定義する場合は、`let rec`（相互再帰は `and`）を使用します。

```tsuzuri run=55
let rec sum_to = \n acc ->
    if n <= 0 then acc else sum_to (n - 1) (acc + n)

sum_to 10 0
```

`let rec` の右辺はラムダ式に限られます。環境捕捉や末尾再帰最適化の詳細については、[関数](./functions.md)を参照してください。

## 可変束縛（let mut）と再代入

ループ内での累積計算や状態の段階的更新など、ローカル変数の値を置き換える必要がある場合は `let mut` を使用します。

```tsuzuri run=60
let mut sum: i64 = 0
for x in [10, 20, 30] do
    sum = sum + x

sum
```

再代入には `=` を使い、等値比較には `==` を使います（F# の `<-` ではありません）。代入式 `sum = sum + x` 自体の評価結果は `unit`（`()`）であり、代入によって変数の型を別の型へ変更することはできません（型不一致は `E1003`）。

また、可変の所有者（`let mut` で束縛したレコードや配列、`Vec` など）に対しては、フィールドや要素の直接更新も記述できます（文字列は不変であるため要素代入はできません）。

```tsuzuri run=35
record Score { points: i64, bonus: i64 }

let mut current = Score { points: 20, bonus: 5 }
current.points = current.points + 10
current.points + current.bonus
```

関数越しに呼び出し元の値を書き換える場合は、`mut T` 引数または排他借用 `ref mut` を使用します。なお、再利用可能な第一級関数値として束縛するラムダ式が外側の `let mut` 変数を捕捉した場合、クロージャ内部では捕捉時点の値のスナップショットとして不変に保持されます（外側の `let mut` を直接更新できるスコープ付き直列コールバックについては[ラムダ式とクロージャ](./lambdas.md)を参照）。

### タプル一括代入（`(p1, p2, ...) = expr`）

すでに存在する 2 つ以上の代入可能な変数・フィールド・要素の組に対して、タプルを返す式の結果を **`(p1, p2, ...) = expr`** で一括代入できます（式の評価型は `unit`）。入れ子のタプル `(a, (b, c)) = expr` や、不要な要素を捨てるワイルドカード `_` も自由に組み合わせられます。

- **左辺に指定できる代入可能な変数・フィールド・要素**: 単一代入で有効なすべての代入可能な変数・フィールド・要素——`let mut` ローカル変数、可変レコードフィールド `r.f`、配列・固定長配列・`Vec`・リストの要素添字 `a[idx]`、`IndexMut` を実装した型の添字 `m[i, j]`、および排他参照の逆参照 `deref p`（`ref mut arr[i]` 等を含む）——とワイルドカード `_` を記述できます（不変の `let` 変数は `E1014`、条件付きパターン `Some x = expr` は不可）。
- **右辺先行評価と左から右への順次格納**: まず右辺 `expr` を完全に先行評価して一時タプル値を得た後、左辺の各代入先（添字式を含む）を左から右へ順番に評価・格納します。右辺の読み取りがすべて完了してから書き込みが始まるため、**`(a, b) = (b, a)` のような値の交換が一時変数なしで安全に動作**します（`string` や利用者定義 `Drop` 型などの非 Copy 値でも同様です）。
- **デストラクタ（`Drop`）の確定的解放**: 左辺で上書きされる古い所有値、および `_` で破棄されるタプル要素のデストラクタは、漏れや二重解放を起こすことなくちょうど 1 回だけ実行されます。
- **重複・重なり合う代入先の禁止（`E1014`）と格納借用検査（`E1013`）**: 同一の一括代入内で同じ場所や包含関係にある場所へ複数回書き込む記述——同一ローカル変数 `(x, x) = ...`、親とフィールド `(r, r.f) = ...`、同一添字 `(a[0], a[0]) = ...` / `(a[i], a[i]) = ...`、およびエイリアスする排他参照 `(deref p, x) = ...`——はすべてコンパイル時に **`E1014`** で拒否されます。また、短命な借用を外側の代入可能な変数・フィールド・要素へ格納しようとする違反は単一代入と同じく **`E1013`** で拒否されます。

```tsuzuri run=right%3Aleft%3A21%3A109
record Cursor { pos: i64 }

let mut a = "left"
let mut b = "right"
(a, b) = (b, a)

let mut prev = 0
let mut curr = 1
for _ in 0 ..< 8 do
    (prev, curr) = (curr, prev + curr)

let mut cur = Cursor { pos: 0 }
let mut buf = [0, 0]
(cur.pos, (buf[1], _)) = (10, (99, "discarded"))

$"{a}:{b}:{prev}:{cur.pos + buf[1]}"
```

## シャドーイング

Tsuzuri では、同一スコープ内または内側のスコープで、既存の変数と同じ名前の新しい `let` 束縛を宣言できます。これを**シャドーイング**と呼びます。

```tsuzuri run=25
let count = 10
let doubled = count * 2
let count = doubled + 5

count
```

右辺の式は新しい束縛が導入される前に評価されるため、2 つ目の `let count = doubled + 5` の右辺では前の束縛から計算された値が正しく参照されます。その行以降では新しい `count` が前の `count` を隠します。

再代入（`=`）とは異なり、シャドーイングは新しい変数束縛を導入するため、以前の変数とは異なる型で束縛し直すことも可能です。

```tsuzuri run=5
let raw_input = "hello"
let raw_input: i64 = raw_input.length

raw_input
```

シャドーイングは既存のメモリ領域を破壊的に上書きする操作ではありません。なお、意図しない名前の隠蔽を検査したい場合は、コンパイラの警告オプションでシャドーイング警告 `W1004`（`shadowed_local`）を有効にできます。

## コンパイル時定数（const と const def）

コンパイル時に値が確定する定数は `const` で宣言します。型推論は行われないため、コロン `:` に続けて具体型を明示する必要があります（省略すると `E0002`）。定数名には `UPPER_SNAKE_CASE`（例: `const MAX_SIZE: i64 = 100`）を推奨します（構文上の強制はなく、`const def` は関数のため `snake_case` を推奨します。詳細は [コーディングスタイル](../syntax/lexical-structure.md#コーディングスタイル) 参照）。

```text
[private] const NAME: Type = 定数式
```

```tsuzuri run=42
const ANSWER: i64 = BASE + 2
const BASE: i64 = 40

ANSWER
```

`const` 宣言には次の規則が適用されます。

- **前方参照とモジュール間参照**: 同一ファイル内で後から宣言される定数を参照できます。既定で公開され、他モジュールからは `Module.NAME` で参照します（非公開にする場合は `private const`）。
- **常時検査**: どこからも参照されない定数であっても、コンパイル時に型検査と定数評価が行われます。
- **名前空間と配置可能ファイル**: 関数と同じ値の名前空間に属し、同名の関数や定数との重複は `E1001` です。`.tz` および `.tc` ファイルのトップレベルに配置でき、型クラス定義ファイル `.tt` に置くと `E1018` になります。
- **`@literal` 形式**: `@literal def PI :: f64 = 3.141592653589793` のように `@literal` 属性を付けた `def` でも、`const` とまったく同じコンパイル時定数を宣言できます（[コントラクトと属性](./contracts-and-attributes.md)を参照）。

```tsuzuri project=ConstConfig file=Config.tz
const MAX_RETRIES: i64 = 3
const TIMEOUT_MS: i64 = 1500
```

```tsuzuri run=4500 project=ConstConfig file=Main.tz
Config.MAX_RETRIES * Config.TIMEOUT_MS
```

### 定数式で使える構文と数値規則

`const` の右辺に直接記述できる式と記述できない式は次のとおりです。

| 分類 | `const` 右辺で直接使えるもの | 直接使えないもの（`const def` を使うか対象外） |
| --- | --- | --- |
| 値・データ | 数値、真偽値、文字、文字列、配列、固定長配列、タプル、レコード、共用体構築、他の定数 | 連結リスト `[\|...\|]`、`new` による確保、`Vec<T>`（最終定数型には不可）、外部ハンドル |
| 演算・参照 | 算術（文字列連結 `+` を含む）、比較、論理（`&&`・`\|\|`）、ビット演算、`**`、`as`、`\|>`、定数のフィールド・添字参照、共有スライス読み取り（`ref xs[a..<b]`・`deref`） | 再代入、許可されたスライス・読み取り以外の借用、文字列補間、`@checked` |
| 制御・呼び出し | `if ... then ... else`、`const def` の完全適用、`FixedArray.init`、`Int.*`・`not`・`Bool.likely`・`Bool.unlikely`、`String`／`Utf8String`／`Char`／`Utf8Char` の純粋読み取り・変換、`Unicode` の純粋分類・テーブル参照 | ループ（`for`・`while`）、`match`、`try`、上記以外の通常関数呼び出し、部分適用、`FixedArray.init` 実引数以外のラムダ式、型クラスメソッド |

定数評価における数値の意味論は実行時と完全に一致します。

- 整数の加減乗・べき乗・単項負符号は型のビット幅で折り返し、シフト量はビット幅でマスクされます。ゼロ除算、符号付き最小値の `-1` による除算、負の整数指数はコンパイルエラー `E1026` になります。
- 2 進浮動小数点（`f16`・`f32`・`f64`・`f128`）は IEEE 754 の最近接偶数丸めで評価され、`NaN`・無限大・符号付きゼロ・非正規化数を保持します。浮動小数点から整数への `as` キャストは実行時と同じくゼロ方向切り捨てと範囲飽和を行います。
- 10 進浮動小数点（`d32`・`d64`・`d128`）の定数式で許可されるのはリテラル、単項負符号、同一型への `as` のみであり、四則演算や比較は `E1026` になります。

### 読み取り専用の静的データ（.rodata）配置と借用

定数の値が **Copy な静的対象データ**のみで構成されている場合、コンパイラは実行ファイル内に読み取り専用の単一実体（`.rodata` 静的データ）を配置します。

- **静的対象データに該当する型**: 整数、浮動小数点（`f16`〜`f128` および decimal を含む）、`bool`、`char`、`utf8char`、`unit`、不変配列 `[T]`（ネスト配列 `[[T]]` を含む）、およびそれらのみで構成されるタプル・レコード（利用者定義の `Drop` や非 Copy フィールドを持たないもの）・固定長配列 `[T; N]`・単一ペイロード型または列挙型／負長ニッチ表現の共用体（`Maybe<[T]>` 等）です。オートマトン構造体のように `[T]` フィールドを複数持つレコードも `.rodata` の静的データへ昇格します。
- **静的対象データに該当しない型**: `string`、`utf8string`、連結リスト、`Vec`、または利用者定義の `Drop` を持つ型を含む定数は静的データ対象外であり、値として使用されるたびに複製が展開されます（なお、トップレベル `const` の最終型に `Vec<T>` を含めることはできず、`const def` 内で `Vec.to_array` により不変配列 `[T]` へ凍結します）。

```tsuzuri run=42
const PRIMES: [i64] = [2, 3, 5, 7, 11, 13]

def primes_table :: unit -> ref [i64] = \() -> ref PRIMES

def slice_window :: i64 -> i64 -> ref [i64] = \from until -> ref PRIMES[from..<until]

PRIMES[0] + (primes_table ())[5] + Array.sum (slice_window 1 4) + PRIMES.length * 2
```

静的データの定数に対する `ref C`、`ref C.field`、`C[i]`、`C.field[i]`、`C.length`、`C.field`、`ref C[a..<b]`、`for x in C` は、配列や構造体を複製せず実行時のヒープ確保 0 回でバイナリ内の `.rodata` を直接読み取ります。この共有借用はプログラムの実行全体にわたって有効なため、関数の戻り値として返したり、参照フィールドを持つレコードに格納したりしてもライフタイムエラー（`E1013`）にならず、複数 `tzroutine` からもロックなしで同時に読み取れます（ただし書き込みや `ref mut C` は `E1013` で拒否されます）。一方、`let copy = Primes`、`let t = C.field`、`deref (ref C)` のように所有値として束縛・複製した場合は新規ヒープ領域へ独立した複製が作られるため、スコープ終了時の解放処理（`@tz.free`）が `.rodata` 領域へ到達することはありません。

### コンパイル時評価関数（const def）

ループ、`match`、配列の添字、動的初期化 `new [T](n, f)`、局所 `Vec` による可変長データの組み立て、文字列走査、`Unicode` 分類、再帰を伴う定数計算は、シグネチャに `const` を付けた **`const def`** として記述します。`const` の初期化式から呼び出されるとコンパイラがコンパイル時に評価し、実行時のコードから呼び出されると通常の関数として動作します。

```tsuzuri run=3421780262
const def crc_entry :: i32u -> i32u = \index ->
    let mut value = index
    for _ in 1 ..= 8 do
        value = if (value &&& 1i32u) == 1i32u then (value >>> 1i32u) ^^^ 0xEDB88320i32u else value >>> 1i32u
    value

const def build_crc_table :: [i32u] =
    new [i32u](256, \i -> crc_entry (i as i32u))

const CrcTable: [i32u] = build_crc_table()

def crc32 :: string -> i32u = \text ->
    let mut crc = ~~~0i32u
    for unit in text do
        let byte = (unit as i32u) &&& 0xFFi32u
        crc = CrcTable[((crc ^^^ byte) &&& 0xFFi32u) as i64] ^^^ (crc >>> 8i32u)
    ~~~crc

crc32 "123456789"
```

次の例では、`const def` 内で局所 `Vec`・`Utf8String.decode_at`・`Utf8Char.of_u32_unchecked`・`Unicode` 分類関数を組み合わせて静的テーブルを構築し、`Vec.to_array` で凍結したレコードを `.rodata` 定数として実行時にゼロ確保で参照します。

```tsuzuri run=2077
record CharIndex {
    codes: [i64],
    ascii_flags: [ubyte],
}

const def build_index :: utf8string -> CharIndex = \text ->
    let mut codes: Vec<i64> = Vec.with_cap 8
    let mut offset = 0
    while offset < Utf8String.len (ref text) do
        let (ch, next) = Utf8String.decode_at offset (ref text)
        if Unicode.is_alphabetic ch then
            Vec.push (Utf8Char.to_u32 ch as i64) (ref mut codes)
        offset = next
    let mut flags: Vec<ubyte> = Vec.with_cap 128
    for code in 0 ..< 128 do
        let ch = Utf8Char.of_u32_unchecked (code as i32u)
        let mut mask: ubyte = 0ubyte
        if Unicode.is_alphabetic ch then mask = mask ||| 1ubyte
        if Unicode.is_whitespace ch then mask = mask ||| 2ubyte
        Vec.push mask (ref mut flags)
    CharIndex { codes: Vec.to_array codes, ascii_flags: Vec.to_array flags }

const IndexTable: CharIndex = build_index u8"A 9あ"

IndexTable.codes.length * 1000 + IndexTable.codes[0] + (IndexTable.ascii_flags[65] as i64) * 10 + (IndexTable.ascii_flags[32] as i64)
```

`const def` には以下の規則と上限があります。

- **シグネチャの型**: 引数と戻り値はすべて具体型の値型（数値、`bool`、`unit`、`char`、`utf8char`、`string`、`utf8string`、`[T]`、`[T; N]`、およびそれらからなるタプル・レコード・共用体）に限られます。型変数、参照 `ref`、関数型、連結リスト、`Vec`、`Drop` 型は指定できません（`E1026`）。`Vec<T>` は `const def` 実行フレーム内の局所値としてのみ保持でき、最終戻り値では `Vec.to_array` によって不変配列 `[T]` へ凍結します。また `pure def` や `@cpu` との併用はできません。
- **本体で使える構文と標準 API**:
  - 制御と局所更新: `let`、`let mut` への再代入、タプル一括代入 `(a, b) = expr`、局所 `let mut` をルートとする配列・固定長配列・`Vec` 要素およびレコードフィールドへの代入・複合代入（`arr[i] = v`、`v[i] = x`、`rec.f = v` 等）、`if`（`if let` を含む）、`match`（ガードを含む）、`while`・`while let`、範囲・配列・`Vec`・共有スライス・文字列の `for`、`break`、`continue`、早期リターン `return`、共有スライス読み取り（`ref xs[a..<b]`・`deref`）、パイプライン `|>`、`xs[i]`、`new [T](n, f)`、`FixedArray.init f`、および他の `const def` の完全適用が使用できます。
  - 局所 `Vec` 操作: `Vec.empty`、`Vec.with_cap`、`Vec.of_array`、`Vec.to_array`、`Vec.push`／`Vec.push_mut`／`Vec.push_owned`、`Vec.pop`、`Vec.len`、`Vec.cap`、`Vec.is_empty`、`Vec.get`、`Vec.set`、`Vec.swap`、`Vec.reserve`、`Vec.truncate`、`Vec.clear`、`Vec.clone`、および `v[i]`・`v[i] = x`・`for x in v` が使用できます。
  - 文字列・文字走査と `Unicode` 分類: `String`／`Utf8String` の読み取り・変換関数（`len`、`slice`、`sub`、`decode_at`、`count_chars`、`chars`、`find_from`、`rfind`、`to_u16`、`of_u16`、`to_bytes`、`as_bytes`、`from_bytes`、`from_slice`、`from_slice_lossy`、`is_valid`、`valid_up_to`、`compare`、`from_utf8`、`from_utf8_lossy`、`try_from_utf8_slice`、`of_str`、`is_well_formed`、`to_well_formed`、`clone`）、`Char`／`Utf8Char` 変換・ASCII 判定（`Utf8Char.to_u32`、`Utf8Char.of_u32`、`Utf8Char.of_u32_unchecked`、`Utf8Char.is_alpha`・`is_digit`・`is_lower`・`is_upper`・`lower`・`upper` 等）、`Unicode` モジュールの純粋分類・テーブル参照関数（`version`、`category`、`is_alphabetic`、`is_whitespace`、`is_cased`、`is_case_ignorable`、`is_join_control`、`simple_case_fold`、`simple_case_folding`、`property_ranges`）、および `Int.*`・`not`・`Bool.likely`・`Bool.unlikely` を呼び出せます。コンパイル時のみ `Unicode` を参照した場合、実行時バイナリには Unicode ランタイムテーブルがリンクされません。
  - 禁止される構文（`E1026`）: 連結リスト `[|...|]`、文字列補間、`@checked`、`try`、許可された読み取り・局所 `Vec` 更新以外の借用束縛や排他スライス、上記以外の関数・型クラスメソッド・`extern` の呼び出し、および `Vec<T>` を `const` や `const def` の引数・最終戻り値として使用する記述は `E1026` です。
- **コンパイル時のトラップ検出（`E1026`）**: 実行時にトラップする操作はコンパイル時に `E1026`（kind `const_evaluation_trapped`）として検出され、原因に応じたメッセージが出力されます。

| トラップ条件 | 診断メッセージ（先頭） |
| --- | --- |
| 整数の `/`・`%`・`Int.div_floor`・`Int.rem_floor` のゼロ除算、`MIN / -1` | `const division trapped on zero or signed overflow` |
| 符号付き整数の負の指数、`Int.wrapping_pow` の負の指数 | `const power trapped on a negative exponent` |
| `Int.clamp` で `low > high` | `const evaluation trapped: Int.clamp lower bound exceeds upper bound` |
| 範囲外・負の添字またはスライス境界 | `const evaluation trapped: index out of bounds` |
| 範囲のステップ（`step`）が 0 | `const evaluation trapped: range step is zero` |
| `new [T](n, f)` の `n` が負 | `const evaluation trapped: negative array length` |
| `Vec.with_cap n` の `n` が負 | `const evaluation trapped: negative Vec capacity` |
| `Utf8String.decode_at` のオフセットが UTF-8 文字境界外 | `const evaluation trapped: invalid UTF-8 character boundary` |
| `Utf8Char.of_u32_unchecked` に不正な Unicode スカラー値 | `const evaluation trapped: invalid Unicode scalar value` |
| どのパターンにも一致しない（`for` の分解パターンなど） | `const evaluation trapped: no pattern matched` |

- **コンパイル時の評価上限**: 定数の依存深さおよび `const def` の呼び出し深さ・データ入れ子深さは最大 128、探索定数数は 1,024、プログラム全体の定数評価予算は 1,048,576 ノード、1 回の定数評価における局所 `Vec` の累積仮想確保上限は 16 MiB（16,777,216 バイト）・単一 `Vec` の要素数および容量上限は 262,144 要素、静的データ（`.rodata`、入れ子配列バッファを含む）の合計サイズは 4 MiB（4,194,304 バイト）に制限され、超過時は `E1026` が報告されます。

## 式としてのブロックとトップレベル規則

Tsuzuri ではインデントブロックも波括弧ブロック `{ ... }` も値を返す式です。ブロック内の最後の式の評価結果がブロック全体の値になり、末尾の式にセミコロン `;` を付けるか空ブロック `{}` とした場合は `unit`（`()`）になります。

```tsuzuri run=42
let result = {
    let a = 20;
    let b = 22;
    a + b
}

result
```

値の受け渡しは型ごとに **Copy**（整数・浮動小数点・`bool`・`char`・共有参照 `ref T` などの自動複製）または **ムーブ**（`string`・`Vec` などの所有権移動、移動後の再使用は `E1012`）に従います。詳細は[所有権とムーブ](../ownership/ownership-and-move.md)を参照してください。

また、トップレベルに実行式や通常のローカル `let` 束縛を直接記述できるのはエントリポイントである `Main.tz` のみです（`Main.tz` 内で `def main` とトップレベル実行式を混在させると `E2004`）。それ以外のモジュールファイルのトップレベルには型宣言・`const`・関数宣言（`def` / `fn`、および先行する `def` に対する関数実装 `let name = \x -> ...`）のみを配置でき、実行式を置くと `E2004` になります。

## 型付きホール（? と ?name）による対話的型確認

実装途中の式の位置に `?` または空白を挟まない `?name` を記述すると、コンパイラはその位置を**型付きホール**として扱います。型付きホールを含むコードは実行ファイルを生成せず、ホールごとに 1 件の診断エラー `E1030`（kind `typed_hole`）を出力して、その位置に求められる型と利用可能な候補を提示します。

> [!NOTE]
> Tsuzuri の `?` は型付きホールであり、Rust のようなエラー伝播演算子ではありません。`Maybe` や `Result` の短絡伝播には[コンピュテーション式](./computation-expressions.md)の `let!` を使用します。

```text
def add_offset :: i64 -> i64 = \n -> n + ?delta
```

上記のコードに対して `tsuzuri check` を実行した際の診断出力は次のとおりです（終了コード `1`）。

```text
./Main.tz:1:42: error[E1030]: typed hole '?delta' of type 'i64'; replace it with an expression of that type
  1 | def add_offset :: i64 -> i64 = \n -> n + ?delta
    |                                          ^^^^^^
  help: fill the hole with a value of type 'i64'
  fix (maybe): Replace '?delta' with 'n'
```

`tsuzuri check --json` を用いると、エディタ連携や自動支援ツール向けに構造化された情報を取得できます。

| フィールド / 記法 | 仕様 |
| --- | --- |
| `?` / `?name` | 式を書ける任意の位置に配置可能（`f ?a ?` は 2 つの引数ホール）。パターン・型・宣言位置の `?` は構文エラー `E0002` |
| `expected` | 双方向型推論から定まった期待型（未確定部分は `_`）。注釈付き `let`、関数末尾、引数、二項演算の右辺、`if` / `match` の分岐、レコードフィールドなどで確定 |
| `scope` | ホール位置から見えるローカル束縛の一覧（最大 32 件、期待型に合致するものを優先表示） |
| `candidates` | 期待型の値を構成できる式候補（1 関数内の先頭 16 ホールまで、各最大 10 件）。ローカル変数、レコードフィールド、ローカル値で引数を埋められる関数呼び出し、定数・共用体ケースの順に提示 |
| `fixes` | スコープ内に期待型と一致するローカル変数がちょうど 1 つある場合、置換候補（applicability `maybe`）を提示 |

## 関連項目

- [演算子と式](./operators.md)
- [関数](./functions.md)
- [コントラクトと属性](./contracts-and-attributes.md)
- [パターンマッチング](./pattern-matching.md)
- [型推論](../types/type-inference.md)
- [所有権とムーブ](../ownership/ownership-and-move.md)
- [借用と参照](../ownership/borrowing.md)
- [名前空間とモジュール](../modules/namespaces-and-modules.md)
