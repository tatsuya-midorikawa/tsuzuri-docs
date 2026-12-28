# 借用と参照

所有権をムーブせずに値を一時的に読み書きする仕組みが**借用**（borrowing）であり、借用によって作られるポインタを**参照**（reference）と呼びます。Tsuzuri の借用チェッカーは、参照の生存期間とエイリアシング排他規則をコンパイル時に静的検証し、実行時オーバーヘッドなしにダングリング参照やデータ競合を防止します。

## 要点

- 共有借用 `ref x`（型 `ref T`）は読み取り専用で同時に複数作成でき、`Copy` として複製できる。
- 排他借用 `ref mut x`（型 `ref mut T`）は `let mut` 変数または既存の排他参照から1つだけ作成でき、生存中は同じ対象への他の読み書きやムーブをすべて遮断する（競合は `E1014`）。[リファインメント型](../types/refinement-types.md)に対して `ref mut` は不変（invariant）であり、`ref mut { v: T | P }` を制約なしの `ref mut T` へ渡すことはできず、可変変数や `Vec` への `ref mut` 借用・再代入が起きるとその変数の値と `.length` に関する型の絞り込み情報は無効化される。
- 参照の正準構文はキーワード形式（`ref` / `ref mut` / `deref`）であり、旧記号形式（`&` / `&mut` / `*`）は `E0004` となる。
- 借用の有効期間はブロック終端ではなく参照の**最終使用位置**（NLL: Non-Lexical Lifetimes 相当）で終了する。
- 変数やフィールド以外の値式（一時値）に対する明示的共有借用 `ref expr` は包含する文の終端まで生存する一時スロットへ自動昇格し（文外への持ち出しは `E1013`）、直接の完全適用呼び出しでは先行する `ref mut` 実引数の**2段階借用**（予約期間中の後続引数による一時共有読み取り）が機能する。
- スコープ付き同期・非エスケープ直列コールバックに直接渡す無名ラムダ式では、排他参照 `ref mut T` や外側の `let mut` 変数を捕捉して更新できる（再利用・エスケープ・並列文脈での排他捕捉は `E1005` / `E1013`）。
- 可変レコードの独立したフィールドパスに対する排他借用（`ref mut r.field`、`ref mut r.xs[0..]`）を同時に保持できるほか、可変な配列 `[T]`・排他スライス `ref mut [T..]`・固定長配列 `[T; N]` の要素に対する排他借用（`ref mut xs[index]`、`ref mut xs[index].field`）および固定長配列から排他スライスへのゼロコピー変換も可能である。
- 配列スライス（`ref xs[a..<b]` / `ref mut xs[a..<b]`）、スライスから固定長配列参照を切り出す `Array.sub_fixed*` / `Array.try_as_fixed*`、および `Tensor`・`Matrix` のビュー返却添字（`ref m[0..<2, ..]`）により、アロケーションなしで部分領域を安全に参照・更新できる（ビュー添字で `ref` を省略すると `E1042` または `E0002`）。

## 共有借用（`ref`）と排他借用（`ref mut`）

### キーワード形式

Tsuzuri の参照操作は英語キーワードで記述します。記号形式（`&x`、`&mut x`、`*r`、`&T`、`&mut T`）は構文エラー `E0004` となります。

| 操作・型 | 構文（正準形） | 意味と性質 |
| --- | --- | --- |
| 共有借用の作成 | `ref x` | 読み取り専用参照を作成（オペランドが参照なら1段の共有再借用） |
| 排他借用の作成 | `ref mut x` | 書き換え可能な排他参照を作成（オペランドが排他参照なら1段の排他再借用） |
| 参照外し（読み取り） | `deref r` | 参照先の `Copy` 値を読み出す |
| 参照先の上書き | `deref r = v` | 排他参照 `r` の参照先を新しい値 `v` で置換する（結果型は `unit`） |
| 共有参照型 | `ref T` | 共有借用の型（`Copy`） |
| 排他参照型 | `ref mut T` | 排他借用の型（非 `Copy`） |

### 共有借用と排他借用の基本動作

共有参照 `ref T` は対象の不変性を保証する代わりに、いくつでも同時に作成・複製できます。借用中も所有権は元の変数に留まるため、参照を使い終えたあとも元の変数をそのまま利用できます。

```tsuzuri run=17
def total_length :: ref string -> ref string -> i64 = \a b ->
    a.length + b.length

let first = "hello"
let second = "tsuzuri"
let sum = total_length (ref first) (ref second)
sum + first.length
```

排他参照 `ref mut T` は参照先の値をインプレースで更新するための参照です。元の変数は `let mut` で宣言されている必要があります（不変な `let` 束縛に対する `ref mut` や再代入は `E1014`）。

```tsuzuri run=42
def add_in_place :: i64 -> ref mut i64 -> unit = \delta target ->
    deref target = deref target + delta

let mut count = 30
add_in_place 12 (ref mut count)
count
```

### 再借用とクロージャ捕捉の制限

すでに参照型である変数 `r` に対して `ref r` や `ref mut r` を適用すると、多重ポインタ（`ref ref T`）ではなく参照先を1段貸し直す**再借用**（reborrow）になります。再借用先の参照が生きている間は元の参照 `r` への直接アクセスが一時停止し、再借用先の最終使用が終わると再び `r` を使えるようになります。なお、型推論の段階でオペランドが未確定の型変数 `'a` であった `ref x` が後から参照型と判明した場合は、意図の曖昧さを防ぐため `E1015` となります（仮引数に型注釈を付けて解決します）。

```tsuzuri run=25
def step_twice :: ref mut i64 -> unit = \r ->
    let inner = ref mut r
    deref inner = deref inner + 10
    deref r = deref r + 15

let mut n = 0
step_twice (ref mut n)
n
```

また、第一級値として変数束縛・返却・複製できる通常のクロージャ（`'a -> 'b`）は `Copy` であるため、その環境へ排他参照 `ref mut T`（や外側の `let mut` 変数の排他借用）を捕捉することはできません（`E1005` `capture_exclusive_in_reusable_function`。`tzroutine` や `Parallel.*` 等の並行・並列境界を跨ぐ捕捉は `E1013`）。

一方、呼び出し元と同一の実行コンテキスト上で同期的・直列にのみ実行され、呼び出し完了後に保持されない**スコープ付き非エスケープコールバック引数に直接記述した無名ラムダ式**（`Mutex.with_lock`・`RwMutex.with_write`・`Array.update`・`Routine.with_locked_thread`・`List.map`・`List.mapr`・`List.map_owned`・`List.fold`・`List.foldr` 等の同期組み込みや、`Array.iter`・`Array.map`・`Array.fold`・利用者定義の直列高階関数など）では、外側の `ref mut T`（可変スライス `ref mut [T..]` を含む）の再借用捕捉および外側の `let mut` 変数への直接代入が許可されます。ただし、ラムダのパラメータ数（捕捉を除く）が呼び出し先のコールバックに渡すパラメータ数より多い場合は、部分適用が残るため対象外となり `E1005` で拒否されます（GA95）。捕捉された排他借用はその呼び出し式全体の評価期間にわたって保持されるため、同一呼び出しの他の実引数で同じ変数や要素へアクセスすると `E1014` となり、排他捕捉先から派生する参照をコールバックの戻り値や外部コンテナへ持ち出すと `E1013` となります（詳細は[ラムダ式とクロージャ](../expressions/lambdas.md)を参照）。

```tsuzuri run=90
let m = Mutex.create [10, 20]
let mut total = 0
let mut out: Vec<i64> = Vec.of_array []
let out_ref = ref mut out
Mutex.with_lock (ref m) (\xs ->
    Array.iter (\x ->
        total = total + x
        Vec.push_mut (x * 2) out_ref
    ) xs
)
total + out[0] + out[1]
```

## 関数呼び出し時の暗黙借用と一時値

### 実引数の暗黙借用と自動参照外し

関数適用の実引数では、仮引数の型シグネチャに合わせてコンパイラが借用・再借用・`Copy` 型の参照外しを自動補完します。通常の `def` で修飾子なしの読み取り引数（`string` 等）を受け取る場合も同じ規則が適用されるため、パイプライン演算子 `|>` とも自然に組み合わせられます。

| 仮引数の要求型 | 渡した実引数 | 自動補完される操作 |
| --- | --- | --- |
| `ref T`（または既定借用引数） | 所有値 `x: T` | `ref x`（共有借用） |
| `ref T`（または既定借用引数） | `r: ref T` または `ref mut T` | `ref r`（共有再借用） |
| `ref mut T`（または `mut T`） | 可変な所有値 `x: T` / 可変フィールド・配列要素パス | `ref mut x` / `ref mut r.f` / `ref mut xs[i]`（排他借用） |
| `ref mut [T..]` | 可変な `[T]`・`[T; N]`、`ref mut [T]`・`ref mut [T; N]` | 全体排他スライス `ref mut xs[0..]` へのゼロコピー変換（`[T; N]` から `ref mut [T]` への変換は `E1003`） |
| `ref mut T`（または `mut T`） | `r: ref mut T` | `ref mut r`（排他再借用） |
| 値型 `T`（`Copy` 型のみ） | `r: ref T` または `ref mut T` | `deref r`（自動参照外し） |

型がまだ決まっていない演算の結果を `ref 'a` の仮引数へ渡すと、結果は `'a` の値として貸されます（型を書かない `let show = \a b -> Debug.print (a + b)` の `a + b`。`show 1 2` は `3` を出力します）。

```tsuzuri run=30
def twice_len :: ref string -> i64 = \s -> s.length * 2

let word = "hello"
let a = twice_len (ref word)
let b = twice_len word
let c = word |> twice_len
a + b + c
```

### 明示的共有借用 `ref <rvalue>` と一時値の文末寿命

関数呼び出しの暗黙借用引数だけでなく、明示的な共有借用 `ref expr` でも、`expr` が変数やフィールド以外の値式（一時値）（文字列・配列・レコードリテラル、関数呼び出し結果、算術・キャスト式、`if` / `match` / ブロック式の値など）である場合は、包含する最小の文（`let` 初期化式、式文、ブロック末尾式、分岐アーム、条件式・短絡論理演算の評価単位）の終端まで生存する匿名一時スロットへ自動的に束縛されます。同一文内に複数の `ref expr` 一時スロットが存在する場合は左から右へ評価され、文の終端で逆順に `Drop` およびヒープ解放が行われます。なお、結果が借用を持たない直接呼び出しへ全仮引数を一度に渡す形で直接渡した `ref expr` は暗黙借用引数と同じ呼び出し一時値となり呼び出し直後に生成順で破棄され、パターン分解 `let`（`let ... else` を含む）では一時スロットの寿命は初期化式の終端までです。

一時スロットの借用を `let r = ref (Vec.to_array v)` のように変数へ束縛して次の文へ持ち越したり、関数の戻り値・部分適用（`let f = use_ref (make_temp ())`）・外部コンテナへの格納によって文の終端より外側へ延長したりするコードは [`E1013`](lifetimes.md)（`borrow_of_temporary` 等）で拒否されます。また、排他借用 `ref mut expr` は代入可能な変数・フィールド・要素のみを対象とし、変数やフィールド以外の一時値に対する `ref mut (make_state ())` は `E1013` となります。

```tsuzuri run=42
def pass_through :: ref [i64] -> ref [i64] = \xs -> xs

let mut v: Vec<i64> = Vec.of_array [17]
Vec.push_mut 25 (ref mut v)
let same = Eq.eq (ref "std") (ref ("s" + "td"))
if same then Array.sum (pass_through (ref (Vec.to_array v))) else 0
```

### 直接呼び出し実引数における 2 段階借用（Two-Phase Borrows）

直接の完全適用呼び出し `f arg_0 ... arg_{n-1}`（名前付き関数・組み込み関数・型クラスメソッド）では、最終引数より前の実引数 `arg_i` が変数や要素 `p` の直接の排他借用（明示 `ref mut p`・暗黙排他借用・排他再借用 `ref mut r`）である場合、その排他借用は後続引数 `arg_{i+1} .. arg_{n-1}` の評価が完了するまで**予約（Reserved）**状態に置かれ、全実引数の評価完了直後に**活性化（Active）**されます。

予約期間中は、後続引数が `p`（およびその部分経路）を一時的に共有読み取りすること（`Copy` フィールドの読み出しや、活性化前に共有借用が終了する補助関数呼び出し）が許可されます。一方、予約期間中の `p` への代入・ムーブ・2つ目の排他借用、活性化時点を超えて共有借用が生存する呼び出し（`alias_both (ref mut x) (ref x)`、`alias (ref mut v) (Vec.at 0 (ref v))`、外部コンテナへの格納、呼び出し前から生存している共有参照との競合）、ならびに部分適用・一般関数値呼び出し・タプル／レコード構築内の `ref mut` は `E1014` で拒否されます。

```tsuzuri run=35
record Counter { value: i64 }

def doubled :: ref Counter -> i64 = \c -> c.value * 2
def add_both :: ref mut Counter -> i64 -> i64 -> unit = \c a b ->
    c.value = c.value + a + b
def push_head :: ref mut Vec<i64> -> i64 -> unit = \dst x ->
    Vec.push_mut x dst

let mut c = Counter { value: 5 }
add_both (ref mut c) c.value (doubled (ref c))
let mut v: Vec<i64> = Vec.of_array [15]
push_head (ref mut v) v[0]
c.value + v[1]
```

## エイリアシング排他規則（`E1014`）と最終使用による借用終了

Tsuzuri の借用規則は、任意の時点で次のいずれか一方のみを許可します。

- **1つ以上の共有参照（`ref T`）**: 読み取りのみ可能。所有値のムーブ・上書き・排他借用は不可。
- **ただ1つの排他参照（`ref mut T`）**: 排他参照経由の読み書きのみ可能。他の共有借用・排他借用・所有値への直接アクセスやムーブはすべて不可。

```mermaid
flowchart TD
    subgraph Shared ["共有借用モード（複数同時可）"]
        S0["所有値 x"] --> S1["ref x (1)"]
        S0 --> S2["ref x (2)"]
    end
    subgraph Exclusive ["排他借用モード（単独のみ）"]
        E0["可変所有値 mut y"] --> E1["ref mut y"]
        E0 -.->|遮断 E1014| E2["他の読み取り・書き込み・ムーブ"]
    end
```

借用の生存期間はブロックの終端まで引き延ばされるのではなく、**その参照が最後に使われる位置**（同一の文・式の中の後続部分、分岐枝、および全体代入の右辺の後の代入先を含む最終使用）で自動的に終了します（ループ本体内の全体が参照する変数や条件分岐の合流地点などは保守的に検証されます）。

```tsuzuri run=110
let mut score = 100
let r = ref mut score
deref r = deref r + 10
// ここで r の最終使用が完了するため、直後から共有借用や読み取りが可能
let view = ref score
deref view
```

反対に、参照 `r` の最終使用より前に元の変数へアクセスしたり別の借用を作ったりすると、`E1014` が報告されます。コンパイラは借用の発生箇所と、その借用を生かし続けている後続の使用箇所の両方を診断ノートで明示します。

```text
let mut score = 100
let r1 = ref mut score
let r2 = ref score
deref r1
```

このコードに対する診断出力は次のとおりです（終了コード `1`）。

```text
./Main.tz:3:10: error[E1014]: access conflicts with a live borrow; use the reference or end its last use before moving, replacing, or borrowing exclusively
  3 | let r2 = ref score
    |          ^
  note: value mutably borrowed here
    --> ./Main.tz:2:10
  2 | let r1 = ref mut score
    |          ^
  note: the borrow is used here, so it is still alive
    --> ./Main.tz:4:7
  4 | deref r1
    |       ^
  help: end the borrow before this access: stop using 'r1' first, or move this access after its last use
```

## レコードフィールドパスへの排他借用と要素代入

`let mut` で束縛された所有者または `ref mut` 参照を起点として、直接のフィールド代入（`b.x = 10`）・添字代入（`xs[i] = 10`）に加え、**フィールド単位の排他借用**（`ref mut b.x`、可変スライス `ref mut b.xs[0..]`）および可変な配列 `[T]`・排他スライス `ref mut [T..]`・固定長配列 `[T; N]` の**要素単位の排他借用**（`ref mut xs[i]`、`ref mut xs[i].field`）を行えます。

異なるレコードフィールドパス同士はメモリ領域が重ならないため、一方のフィールドを排他借用しながら別のフィールドを共有借用または排他借用できます。コンパイラはこれらの独立した参照に対して LLVM の `noalias` 属性を付与して最適化にも活用します。

```tsuzuri run=55
record State { total: i64, items: [i64] }
record Outer { state: State, factor: i64 }

def accumulate :: ref mut i64 -> ref [i64] -> i64 -> unit = \dst xs factor ->
    deref dst = deref dst + Array.sum xs * factor

let mut outer = Outer { state: State { total: 5, items: [1, 3] }, factor: 5 }
let elem_ref = ref mut outer.state.items[0]
let factor_ref = ref outer.factor
deref elem_ref = deref factor_ref + 2
// elem_ref と factor_ref の使用が終わった後、state 内の独立した 2 フィールドを同時に借用
accumulate (ref mut outer.state.total) (ref outer.state.items) outer.factor
outer.state.total
```

フィールドパスおよび要素排他借用に関する境界規則は次のとおりです。

- **所有者全体との排他性**: いずれかのフィールドまたは要素への借用が生きている間、所有者全体（`outer` や `outer.state`、または同じ配列の別要素）をムーブ・上書き・全体借用すると `E1014` となります（同じ配列の異なる 2 要素を同時に排他借用する場合は後述の `Array.split_at_mut` を使用します）。
- **添字評価中の共有ガード**: `ref mut values[index]` では `index` を評価している間ベース `values` が共有ガードされるため、`ref mut values[mutate (ref mut values)]` のように添字式内でベース自身を書き換えるコードは `E1014` で拒否されます。
- **リスト・`Vec` 添字・タプル経由の直接排他借用禁止**: 連結リスト `[|T|]` や `Vec<T>` のブラケット添字、およびタプル成分に対する直接の `ref mut` 要素借用（`ref mut v[0]` など）はありません（`E1014`）。`Vec` の 1 要素への排他参照は `Vec.at_mut index (ref mut v)` で取得します（[Vec](../stdlib/collections/vec.md)。また、名前付き共用体の `ref mut U` に対する `match` / `if let` ではペイロードを `ref mut` として束縛できます）。
- **一時値とオペーク型**: 一時値のフィールドへの借用 `ref mut (make ()).total` は `E1013`、標準ライブラリのオペークレコード（`Tensor` など）の内部フィールドへのアクセスは `E1022` となります。

## 配列スライスとビュー返却添字の借用

### 共有スライス（`ref [T]`）・可変スライス（`ref mut [T..]`）・固定長配列ビュー

配列 `[T]` およびインライン固定長配列 `[T; N]` の連続した部分範囲をコピーせずに参照するにはスライス構文を使用します。共有スライスの型は `ref [T]` であり、要素をインプレースで書き換える可変スライスの型は `ref mut [T..]` です（配列全体の置換を許す `ref mut [T]` と区別されます）。可変な `[T; N]`（`let mut` 束縛、可変レコードフィールド、`ref mut [T; N]` の参照外し）も、`ref mut values[a..<b]`・全体 `let s: ref mut [T..] = ref mut values`・`ref mut [T..]` 仮引数への直接渡しによってゼロコピーで可変スライスへ変換できます（`[T; N]` から `ref mut [T]` への変換は `E1003`）。

スライスおよび `for` ループの範囲記法は次のとおりです。

| 範囲構文 | 区間の意味 | 備考 |
| --- | --- | --- |
| `a ..< b` | 半開区間 $[a, b)$（`b` を含まない） | 添字走査で推奨される半開形式 |
| `a ..= b` / `a .. b` | 閉区間 $[a, b]$（`b` を含む） | `..=` と境界付き `..` はともに閉区間 |
| `a <.. b` / `a <..< b` | 左開区間 $(a, b]$ / 開区間 $(a, b)$ | 始端 `a` を含まない区間 |
| `a..` / `..<b` / `..=b` | 片側開放範囲 | `..` 単独は多次元添字の軸全体セレクタ |
| `^k` | 末尾相対位置 `len - 1 - k`（`^0` が末尾要素） | ブラケット添字・スライス境界専用（負リテラル添字は警告 `W1014`） |

```tsuzuri run=90
let values = [10, 20, 30, 40, 50]
let middle = ref values[1 ..< ^0]
middle[0] + middle[1] + middle[2]
```

可変スライス `ref mut [T..]`（および共有スライス `ref [T]`）に対しては、`xs[i] = v`・`ref mut xs[i]` に加え、以下のゼロコピー組み込み API が提供されています。

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Array.at_mut` | `own i64 -> ref mut ['a..] -> ref mut 'a` | 指定位置の要素への排他参照を返す（範囲外は `BoundsCheck` トラップ、`@no_alloc`・`@no_copy`） |
| `Array.try_at_mut` | `own i64 -> ref mut ['a..] -> Maybe<ref mut 'a>` | 指定位置の要素への排他参照を `Some` で返し、範囲外ならトラップせず `None` を返す（`@no_trap`） |
| `Array.try_as_fixed` | `ref ['a] -> Maybe<ref ['a; N]>` | `slice.length == N` のときのみゼロコピーで `Some (ref ['a; N])` を返す（`pure`・`@no_trap`） |
| `Array.try_as_fixed_mut` | `ref mut ['a..] -> Maybe<ref mut ['a; N]>` | `slice.length == N` のときのみゼロコピーで `Some (ref mut ['a; N])` を返す（`pure`・`@no_trap`） |
| `Array.sub_fixed` | `own i64 -> ref ['a] -> Maybe<ref ['a; N]>` | `0 <= start && start + N <= slice.length` のとき `[start ..< start + N]` の固定長配列参照を返す（`pure`・`@no_trap`） |
| `Array.sub_fixed_mut` | `own i64 -> ref mut ['a..] -> Maybe<ref mut ['a; N]>` | `0 <= start && start + N <= slice.length` のとき `[start ..< start + N]` の排他固定長配列参照を返す（`pure`・`@no_trap`） |
| `Array.write` | `i64 -> 'a -> ref mut ['a..] -> unit` | 指定位置の要素を置換し、古い要素を破棄する（範囲外はトラップ） |
| `Array.swap_in` | `i64 -> i64 -> ref mut ['a..] -> unit` | 2箇所の要素をインプレースで交換する |
| `Array.copy_within` | `Copy<'a> => own i64 -> own i64 -> own i64 -> ref mut ['a..] -> unit` | 同じスライスの中で範囲をコピーする（範囲は重なってよい。範囲外はトラップ） |
| `Array.sort_mut` | `Ord<'a> => ref mut ['a..] -> unit` | 追加バッファなしで安定ソートする |
| `Array.split_at_mut` | `i64 -> ref mut ['a..] -> (ref mut ['a..] * ref mut ['a..])` | 重ならない前半・後半2つの可変スライスへ分割する |
| `Array.prefetch_write` | `i64 -> ref mut ['a..] -> unit` | 指定位置の要素を書き込み用にキャッシュへプリフェッチするヒント（範囲外は何もしない） |

`try_as_fixed*`・`sub_fixed*` の固定長 `N` は期待型や `Some (chunk: ref mut [i64; 2])` のパターン型注釈から推論され（未確定時は `E1015` / `E1005`）、標準ライブラリの **`Maybe<ref mut T>`**（`T` がさらに排他参照を含まないもの）は単一所有の非 `Copy` 値として元の排他借用および格納借用追跡をそのまま引き継ぎます。

```tsuzuri run=145
let mut fixed: [i64; 4] = [4, 1, 3, 2]
Array.sort_mut fixed
match Array.split_at_mut 2 (ref mut fixed) with
| (left, right) ->
    let p0 = Array.at_mut 0 left
    deref p0 = 100
    match Array.try_as_fixed_mut right with
    | Some (pair: ref mut [i64; 2]) ->
        pair[0] = 15
        pair[1] = 30
    | None -> ()
fixed[0] + fixed[2] + fixed[3]
```

[標準ライブラリの引数順序規約](../stdlib/conventions.md)により、`Array.write` のような書き込み関数は対象スライスを**最後の引数**に取ります。このため `Array.write 0 (part[1] * 10) part` のように前の引数で `part` を読み取ってから書き込む呼び出しは正当ですが、パイプライン `part |> Array.write 0 (part[1] * 10)` は先に `part` の排他借用が始まるため `E1014` になります。また、参照を含む値（借用を捕捉したクロージャや `ref string`）を可変スライスや `Mutex` 等へ書き込むと、その借用は書き込み先の所有者に引き継がれ、借用元より長く生き残ることはできません（`E1013` / `E1014`）。

### ビュー返却添字と `ref` 明示規則（`E1042` / `E1043`）

[`Tensor`](../stdlib/numeric/tensor.md)・[`Matrix`](../stdlib/numeric/matrix.md)・[`MatrixView`](../stdlib/numeric/matrix-view.md) や利用者定義の `Index` 型クラスでは、単一要素の読み出し（`m[1, 2]`）だけでなく、元のバッファを借用する部分ビュー（`Tensor.View<T>` や `MatrixView<T>`）を切り出す添字が提供されています。

結果の型がベース（コンテナ）を借用する添字式には、配列スライスと同様に**必ず先頭に `ref` を付けて借用であることを明示**します。`ref` は添字式に吸収され、式全体の型は `Tensor.View<T>` や `MatrixView<T>` になります。

```tsuzuri run=17
let m = Matrix.of_array 3 3 [1, 2, 3, 4, 5, 6, 7, 8, 9]
let sub = ref m[0..<2, 1..=2]
let corner = m[^0, ^0]
sub[0, 0] + sub[1, 1] + corner
```

添字と借用に関する診断規則は次のとおりです。

- **`ref` の欠落（`E1042` / `E0002`）**: `[Slice.range 0 2]` や利用者定義キーでビューを返す `Index` から `ref` を省くと `E1042`（`index_view_requires_ref`）になります。角括弧内に `..` 系の範囲や `..`（軸全体）を直接書いたスライスウィンドウ構文で `ref` を省いた場合は構文エラー `E0002`（`slice_must_be_borrowed`）となります。
- **読み取り専用ビューへの `ref mut`（`E1042`）**: 共有ビューを返す `Index` 式に `ref mut` を付けると `E1042`（`index_view_not_writable`）になります。要素の書き換えには `Tensor.borrow_mut` や `MatrixView.of_array_mut` で作成した可変ビューに対する `mt[i, j] = v`（`IndexMut`）を使用します。
- **一時値のベース禁止（`E1013`）**: `ref (make_tensor ())[[Slice.range 0 2]]` のように一時値をベースとしてビューを切り出すことはできません（先に `let` で束縛します。ただし `ref t[1..=2, ..][0, ..]` のような既存ビューからの連鎖切り出しは元の所有者 `t` の借用を引き継ぐため有効です）。
- **候補の曖昧さ（`E1043`）**: 型サフィックスのない数値リテラル等により複数の `Index` / `IndexMut` インスタンス候補が同時に適合する場合は、暗黙の優先選択を行わず `E1043` を報告します（`0i64` のように型を明示して解決します）。

## 検証済み借用コントラクトと最適化

コンパイラは借用チェッカーが証明した不変条件を内部関数の LLVM IR 属性へ反映します。独立性が証明された排他参照には `noalias`、内部可変性（`Atomic`・`Mutex`・オペーク標準レコード・参照カウント・捕捉環境など）に到達しない共有参照には `readonly`、スカラー参照やスカラースライスには型別 TBAA および scoped alias メタデータが付与されます。これらは境界検査・評価順序・トラップ条件を一切変えない純粋な最適化情報として機能します。

借用を保持せず、共有の状態や隠れた状態（参照カウント・オペーク標準レコード・ハンドル・関数値・`dyn`）に到達しないレコードへの参照（`ref State`・`ref mut State`）では、レコード自体のメモリ領域と、そのレコードが所有するスカラー要素の配列フィールド（`[T]`）の要素領域にも、それぞれ独立した scoped alias メタデータが付与されます。配列フィールドが対象になるのは、関数の中でその配列が再代入されないことをコンパイラが確認できる場合だけです。フィールドへの配列の代入、フィールドやレコードを `ref mut` で別の関数へ渡す操作、レコード全体の代入などがあると対象外になり、要素への代入（`st.tab[k] = v`・`Array.write k v st.tab`）では対象から除外されません。これにより、出力スライスへの書き込みとフィールドの要素の読み込みが重複しないことが LLVM に伝わり、ループ内で変化しない要素の読み込みがループ外へ移動したり、ベクトル化の実行時の重複検査が省略されたりします。

## 関連項目

- [所有権とムーブ](ownership-and-move.md)
- [ライフタイムとリージョン](lifetimes.md)
- [メモリレイアウトとアロケータ](memory-layout.md)
- [Drop とリソース解放](drop.md)
- [型クラス](../types/type-classes.md)
- [リファインメント型と `@newtype`](../types/refinement-types.md)
- [Array](../stdlib/collections/array.md)
- [Slice](../stdlib/numeric/slice.md)
- [Tensor](../stdlib/numeric/tensor.md)
