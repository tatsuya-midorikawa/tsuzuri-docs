# リファインメント型と `@newtype`

Tsuzuri は、値が満たすべき条件を型や関数シグネチャで静的に検証しつつ、実行時オーバーヘッドをゼロに保つ仕組みとして、透過リファインメント型 `{ v: T | P }`、ノミナルリファインメント型 `@newtype`、および静的リファインメントコントラクト `@refines`・`@returns` を備えています。すべての条件式はコンパイラ内蔵ソルバーによってコンパイル時に検証され、単相化（ジェネリック関数の具体化）の前に消去されます。

## 要点

- **ゼロコスト消去と単相化コードの共有**: 単相化前に条件式と `@newtype` ラッパーが消去されるため、生成コードのメモリレイアウト・レジスタ表現・ABI は基底型 `T` と 1 ビット単位で一致し、ジェネリック関数の単相化コードも共有されます。
- **トラップ除去と整数区間ニッチ最適化**: 証明された範囲・非ゼロ条件は `@no_trap` 検査や配列境界チェック・除算トラップ・`@checked` オーバーフロー分岐の除去に直結します。`Maybe<Port>` のような整数範囲付き `@newtype` を包む共用体は、範囲外の整数値を `None` のタグに再利用して 4 バイト `i32` へ圧縮されます。
- **内蔵ソルバーによる高速・決定的な検証**: 外部 SMT ソルバープロセスは起動されず、内蔵の区間・差分ソルバーによって、整数のビット幅折り返しと IEEE 754 `NaN` の意味論を保ったままコンパイル時に検証されます。
- **すべての `--contracts` モードで実行時チェックなし**: 静的リファインメントコントラクトは動的コントラクト `@requires`・`@ensures` と異なり、どの `--contracts` モードでも実行時チェック命令を生成しません。

---

## 3 つの仕組みの使い分け

| 仕組み | 構文 | 主な用途 | 型の区別 | 実行時コスト |
| --- | --- | --- | --- | --- |
| 透過リファインメント型 | `{ v: T \| P }` | 局所的な非ゼロ除数、正の数値、非空配列などの制約 | 基底型 `T` としてそのまま利用可（構造的） | 0（単相化前に条件式を消去） |
| ノミナルリファインメント型 | `@newtype type Name = { v: T \| P }` | ポート番号・パーセント・ドメイン ID などスマートコンストラクタ代替 | 基底型 `T` および他の `@newtype` と厳密に別型 | 0（`try_make` のみ実行時チェック） |
| 静的リファインメントコントラクト | `@refines P` / `@returns \r -> Q` | 配列長とインデックスの紐付け、2 配列の等長保証、関数境界をまたぐ戻り値範囲 | 関数シグネチャの事前条件・事後条件 | 0（全 `--contracts` モードでチェックなし） |

```mermaid
flowchart LR
    Src["リファインメント付きソース<br/>{ v: T | P } / @newtype / @refines・@returns"] --> Check["型検査・内蔵ソルバー<br/>型の絞り込みと静的検証"]
    Check -->|未証明| Err["コンパイルエラー<br/>E1003 / E1005 / E1033"]
    Check -->|証明済み| Facts["範囲条件の引き継ぎ<br/>@no_trap・境界/除算/@checked 除去・ニッチ圧縮"]
    Facts --> Erase["条件式の消去と単相化<br/>基底型 T と同一レイアウト・同一特殊化"]
    Erase --> IR["ゼロコスト LLVM IR / 機械語"]
```

---

## 透過リファインメント型 `{ v: T | P }`

### 構文・対象となる基底型・ネストの平坦化

任意の型位置（関数引数・戻り値・`let`・`let mut`・レコードフィールド・共用体ペイロード・タプル・配列やコレクションの要素・関数型・透過型エイリアス）に `{ v: T | P }` を記述できます。変数名 `v` には任意の識別子を指定でき、`P` には `bool` 型の純粋な条件式を記述します。

- **対象となる基底型 `T`**: 固定幅整数（`i8`〜`i128`・`ubyte` / `i8u`〜`i128u`）、2 進浮動小数点（`f16`〜`f128`）、10 進浮動小数点（`d32`〜`d128`）、固定小数点（`fix64<S>`・`fix128<S>`）、有理数（`r64`・`r128`）、`bool`、`char`・`utf8char`、配列 `[E]`・固定長配列 `[E; N]`、`Vec<E>`、`string`・`utf8string`、およびこれらを包む参照・タプル・レコード・共用体・関数型。
- **ネストの平坦化**: `{ w: { v: T | P } | Q }` のようにネストしたリファインメント型は、正規化時に `{ w: T | P[v := w] && Q }` へ平坦化されます。
- **ゼロコスト消去と単相化コードの共有**: 単相化前に条件式が消去されるため、`[i32]` と `[{ v: i32 | v > 0 }]` は同一のメモリレイアウトを持ち、ジェネリック関数の単相化コードも 1 つに共有されます。

### サブタイピングと型の絞り込み（ナローイング）

リファインメント型の代入・受け渡しには、次のサブタイピング規則が適用されます。

- **基底型への暗黙変換（アップキャスト、`{ v: T | P } <: T`）**: リファインメント型の値は、基底型 `T` を期待する場所へ暗黙かつ追加命令 0 でそのまま渡せます。
- **制約付きの型への絞り込み（`T_src <: { v: T | Q }`）**: 制御フローから得られる範囲条件と `T_src` の条件から、内蔵ソルバーが `Q` を証明できる場合のみ受理されます。証明できない場合はコンパイルエラー `E1003`（`refinement_unproven`）が報告されます。
- **制御フローによる型の絞り込み**: `if` / `elif` / `else` の条件分岐、`match` の `when` ガード、`assert` 式、`for` の範囲ループ、および `Alias.try_make`・`Name.try_make` の `Some` アームでは、変数や `.length` の取り得る範囲が自動的に絞り込まれます。
- **可変変数と `ref mut` の制約**: 型注釈のない `let mut x = e` は通常の基底型 `T` として推論されます。`let mut x: { v: T | P } = e` のように型を明示した場合は、初期化とすべての再代入で条件式 `P` の証明が必要です。また、`ref mut` は読み書きの両方を行うため条件式が一致している必要があり（不変 / invariant）、`ref mut { v: T | P }` を制約なしの `ref mut T` として渡すことはできません。可変変数への再代入や `Vec` 等への `ref mut` 借用が発生した時点で、その変数の値と `.length` に関する絞り込み情報は無効化されます。
- **関数型の引数制約（反変 / contravariant）**: `({ v: i32 | v > 0 } -> i32)` のように引数に条件を持つ関数を、制約のない `(i32 -> i32)` へ変換すると呼び出し側のチェックが抜けてしまうため、`E1003` で拒否されます。
- **`as` キャストの制限**: `0i32 as { v: i32 | v > 0 }` のようにリファインメント型へ直接 `as` キャストできません（`E1003`）。基底型へキャストした後、`if` 分岐や `try_make` で値を検証します。

```tsuzuri run=15:40
type PosI32 = { v: i32 | v > 0 }

@no_trap
def safe_div :: i32 -> PosI32 -> i32 = \a d ->
    a / d

def half_or_zero :: i32 -> i32 = \x ->
    if x > 0 then safe_div 30 x else 0

def checked_div :: i32 -> i32 -> i32 = \a b ->
    match PosI32.try_make b with
    | Some d -> safe_div a d
    | None -> 0

$"{half_or_zero 2}:{checked_div 120 3}"
```

### 型エイリアスと `Alias.try_make`

トップレベルの透過型エイリアス `type Alias<...> = { v: T | P }` を宣言すると、同じモジュール内に同名のモジュールや型が衝突しない限り、実行時バリデーション関数 **`Alias.try_make :: own T -> Maybe<Alias>`** が自動生成されます。

- 右辺の条件式に記述した定数名は、エイリアスの呼び出し側ではなく宣言元のモジュール環境で解決されます。
- `type Below<const N: i64> = { v: i64 | v < N }` のように定数ジェネリックパラメータを持つエイリアスでは、使用箇所の定数引数が条件式内へ展開されます。

---

## ノミナルリファインメント型 `@newtype`

### 構文と自動生成される関連関数

`@newtype` を `type` 宣言の直前に置くと、基底型 `T` と同じ実行時表現を保ったまま、型システム上で `T` や他の `@newtype` と厳密に区別されるノミナル型を定義できます。ドメインモデルの ID・ポート番号・パーセント値・非空配列などで、実行時コストゼロのスマートコンストラクタとして機能します。

```text
@newtype
[private] type Name<'a, const N: i64, ...> = { v: T | P }
    [deriving (Eq, Ord, Hash, Display, Default, Arbitrary, Encode, Decode)]

@newtype
[private] type Name = T
    [deriving (...)]
```

右辺には条件式を省いた `= T` も記述できます。宣言が受理されると、標準ライブラリの規約（[引数順序規約](../stdlib/conventions.md)）に沿った次の 4 つの関連関数が自動生成されます。

| 関連関数 | シグネチャ | 性質と実行時動作 |
| --- | --- | --- |
| `Name.make` | `own { v: T \| P } -> Name` | `pure`、`@no_alloc @no_copy @no_trap @terminates`、`const def` 可。条件式 `P` の静的証明を要求し、実行時命令は 0 |
| `Name.try_make` | `own T -> Maybe<Name>` | `pure`、`const def` 可。実行時に `P` を判定し、真ならコピーなしのムーブで `Some`、偽なら解放して `None` を返す |
| `Name.get` | `own Name -> { v: T \| P }` | `pure`、`const def` 可。実行時命令は 0。条件式 `P` の証明を保ったまま内部値を取り出す |
| `Name.get_ref` | `{ r } :: ref { r } Name -> ref { r } { v: T \| P }` | `pure`。実行時命令は 0。内部値の共有参照を取得する（制約条件を保護するため `ref mut` 参照の取得関数は生成されない） |

```tsuzuri run=8080:443:0:true
@newtype
type Port = { v: i32 | v >= 1 && v <= 65535 } deriving (Eq, Ord, Hash, Display)

@newtype
type Percent = { v: i32 | v >= 0 && v <= 100 } deriving (Eq, Default)

let http = Port.make 8080
let r = Port.get_ref (ref http)
let https = match Port.try_make 443 with
    | Some p -> Port.get p
    | None -> 0
let zero_pct: Percent = Default.default()
let ordered = http > Port.make 443

$"{deref r}:{https}:{Percent.get zero_pct}:{ordered}"
```

### `deriving` の規則と制約

`@newtype` では標準の 8 クラスすべてを `deriving (...)` で自動実装できます。基底型への透過的な委譲と制約条件の保護を両立するため、各クラスには次の規則が適用されます。

| クラス | `@newtype` での動作と制約 |
| --- | --- |
| `Eq` / `Ord` / `Hash` / `Display` | 基底型 `T` の実装へそのまま委譲される（`Display` は型名を付けず内部値そのものを表示） |
| `Default` | 基底型 `T` のデフォルト値（`0`・`0.0`・`false`・空配列など）が条件式 `P` をコンパイル時に満たす場合のみ受理される。満たさない場合は `E1025`（`newtype_default_violates_refinement`） |
| `Encode` / `Decode` | `Encode` は基底型 `T` としてシリアライズする。`Decode` は基底型としてデコードした後に `Name.try_make` で検証し、条件を満たさない入力を `Json.ErrorKind.NumberRange` のエラーにする |
| `Arbitrary` | 条件なしの `@newtype` は基底型のジェネレータへ委譲する。条件付きの `@newtype` は `i64` で表現可能な単一の連続整数範囲が証明できる場合のみ自動実装でき、`\|\|` で離れた複数の範囲をつないだ条件や `v % 2 == 0` のような単一区間にならない条件は `E1025` で拒否される（`instance Arbitrary<Name>` を手動実装する） |

`@newtype` の宣言とカプセル化には次の制約があります。

- **宣言構文の制限（`E0002` `invalid_newtype_declaration`）**: `type` 宣言以外（`record` や `union` 等）への付与、重複した `@newtype`、リージョンパラメータや借用参照（`ref T`・`ref mut T`）を含む基底型、および基底型内部にネストした透過リファインメント型は拒否されます。
- **内部表現のカプセル化（`E1022`）**: 外部モジュールだけでなく同一モジュール内の手書き `instance` からも、自動生成された関連関数を通さずに内部表現を直接構築したりフィールド参照したりすることはできません。
- **カスタム `Drop` 実装の禁止（`E1016`）**: 基底型と同一のゼロコスト表現を保つため、`@newtype` に対して独自の `instance Drop<Name>` を実装できません。

### ゼロコスト表現と整数区間ニッチ最適化

`@newtype` の値表現は基底型 `T` と 1 ビット単位で同一です。タグバイトは一切付かず、配列 `[Port]` の要素ストライドも `[i32]` と一致します。ジェネリック関数でも条件式と `@newtype` ラッパーが消去されるため、`[Port]` と `[i32]` は同一の単相化コードを共有します。

さらに、条件付きの整数 `@newtype` を単一ペイロードとする 2 ケース共用体（代表例は `Maybe<Port>`）では、**整数区間ニッチ最適化**が自動的に適用されます。

- `Port = { v: i32 | v >= 1 && v <= 65535 }` の場合、型システム上 `Port` は `65536` を取り得ません。範囲外の整数値のうち非ゼロのセンチネル値（この例では `65536`）が優先して `None` の表現に割り当てられ、`Maybe<Port>` 全体がタグ 0 バイトの **4 バイト `i32`** へ圧縮されます（通常の `Maybe<i32>` は 8 バイト）。
- `NonZeroI32 = { v: i32 | v != 0 }` のように `0` のみが範囲外となる型では `0` がセンチネルになります。この場合は部分ムーブ時のゼロクリアと衝突しないよう、`Drop` を持つ別フィールドを含む複合型での外側ニッチ伝播のみが抑止されます。
- `record MaybeBox<'a> { value: Maybe<'a> }` のようなジェネリックレコード・共用体へ `Port` を具体化した際も、`MaybeBox<Port>` は `Maybe<Port>` のニッチ圧縮済みレイアウトを維持します。

---

## 静的リファインメントコントラクト `@refines` と `@returns`

### 構文と動的コントラクトとの違い

トップレベル関数（`def`・`pure def`・`const def`・`def rec`）の本体の先頭行に、**`@refines <bool式>`**（静的事前条件）と **`@returns \<結果名> -> <bool式>`**（静的事後条件）を記述できます。同じ関数に動的コントラクト `@requires`・`@ensures` を並記できます。

| 項目 | 静的リファインメントコントラクト（`@refines` / `@returns`） | 動的コントラクト（`@requires` / `@ensures`） |
| --- | --- | --- |
| 検証タイミング | コンパイル時（内蔵ソルバー） | 実行時（`--contracts check` / `test`）または外部 SMT（`tsuzuri prove`） |
| 条件違反時の挙動 | コンパイルエラー `E1003` | 実行時トラップ（`contract requires/ensures failed`） |
| 実行時コスト | 全 `--contracts` モードで常に 0 | `check` / `test` で条件式の評価コストが発生 |
| 最適化への利用 | `@no_trap` 検証、境界・除算・`@checked` トラップ除去に利用可 | 最適化の前提には使わない |
| `const def` への付与 | 可 | 不可（`E1033`） |
| 自己末尾再帰と `own` ムーブ | 出口チェックを挿入しないため、末尾ループ化とゼロコピームーブを維持 | `@ensures` があると出口チェックのため末尾ループ化されない |

`@refines` は呼び出し側で内蔵ソルバーが証明できなければ `E1003`（`refinement_precondition_unproven`）、`@returns` は早期 `return` を含むすべての返却経路で証明できなければ `E1003`（`refinement_postcondition_unproven`）となります。

```tsuzuri run=340:100
@no_trap
def at_safe :: i64 -> ref [i32] -> i32 = \i xs ->
    @refines i >= 0 && i < xs.length
    xs[i]

@no_trap
def dot_equal :: ref [i32] -> ref [i32] -> i32 = \xs ys ->
    @refines xs.length == ys.length
    let mut acc: i32 = 0
    for i in 0 ..< xs.length do
        acc = acc + xs[i] * ys[i]
    acc

@no_trap
def clamp_index :: i64 -> ref [i32] -> i64 = \i xs ->
    @refines xs.length > 0
    @returns \r -> r >= 0 && r < xs.length
    if i < 0 then 0
    elif i >= xs.length then xs.length - 1
    else i

def rec tail_count :: i64 -> i64 -> i64 -> i64 = \n acc limit ->
    @refines n >= 0 && acc >= 0 && acc <= limit && limit <= 10000000
    @returns \r -> r >= 0
    if n == 0 then acc
    else
        let next_acc = if acc < limit then acc + 1 else acc
        tail_count (n - 1) next_acc limit

let xs = [10, 20, 30, 40]
let ys = [1, 2, 3, 4]
let idx = clamp_index 99 (ref xs)
let sum = at_safe idx (ref xs) + dot_equal (ref xs) (ref ys)
$"{sum}:{tail_count 100 0 1000}"
```

上記の `at_safe` のように、処理対象 `xs` を末尾引数に置く標準ライブラリの引数順（インデックス `i` が先、配列 `xs` が最後）のまま、`@refines` でインデックスと配列長の関係を記述できます。

### カリー化と部分適用のルール

Tsuzuri の関数はカリー化されているため、静的リファインメントコントラクトを持つ関数の部分適用には次のルールが適用されます。

- **単一の引数のみを参照する `@refines`**: その引数が渡された段階で条件が直ちに検証され、残りの引数に対する部分適用もそのまま使えます。
- **複数の引数を参照する `@refines`、または引数と戻り値を参照する `@returns`**: 全引数を渡す通常の呼び出し（`f a b`）およびパイプライン呼び出し（`b |> f a`）でのみ呼び出せます。引数を途中で分ける部分適用や、関数値として変数へ代入したり高階関数へ渡したりする操作は `E1005`（`dependent_refinement_partial_application`）で拒否されます。

### `@no_trap`・トラップ除去と `TSUZURI_RANGE_FLAGS`

`{ v: T | P }`・`@newtype`・`@refines`・`@returns` で証明された範囲条件は、そのまま関数本体の静的エフェクト検証 [`@no_trap`](../expressions/contracts-and-attributes.md#静的エフェクト検証no_allocno_copyno_trapterminates) と LLVM コード生成のトラップ除去に引き継がれます。

- **配列・スライス境界チェックの除去**: `0 <= i && i < xs.length` が証明された `xs[i]` や、`xs.length == ys.length` 下での `0 ..< xs.length` ループ内の `ys[i]` から境界チェック分岐が除去されます。
- **除算・剰余トラップの除去**: 非ゼロかつ `MIN / -1` を起こさないことが証明された整数除数（例: `PosI32` や `{ d: i32 | d > 0 }`）、および非ゼロが証明された固定小数点 `fixW<S>`・有理数 `rW` 除数から除算トラップ分岐が除去されます。
- **`@checked` オーバーフロー分岐の除去**: 両オペランドの範囲から型の上下限内に収まることが証明された `@checked (a + b)` 等の整数演算では、オーバーフロー検査分岐が除去されます。
- **監査モード（`TSUZURI_RANGE_FLAGS=audit`）**: 環境変数 [`TSUZURI_RANGE_FLAGS`](../compiler/options.md#整数範囲証明フラグtsuzuri_range_flags) の既定値 `proven` では、これらのトラップ除去が有効になります。`TSUZURI_RANGE_FLAGS=audit` を指定すると、すべての前提条件と省略された分岐箇所に実行時チェック命令が挿入され、範囲証明器の健全性を実行時に検証できます。

---

## 内蔵ソルバーの対応式と境界ルール

### 条件式に記述できる演算と健全性

コンパイル時間を予測可能に保つため、リファインメントの条件式（`{ v: T | P }`・`@refines`・`@returns`）は外部ソルバーを使わず、内蔵の区間・差分（ゾーン）ソルバーが判定できる純粋式に限定されています。対応外の式（副作用を持つ式、一般のユーザー定義関数呼び出し、ループなど）を記述すると `E1033`（`refinement_predicate_unsupported`）が報告されます。

| 分類 | 条件式内で使用できる式 |
| --- | --- |
| 値・定数 | リテラル、`const` 定数、`const` 型パラメータ、スコープ内の不変変数・引数 |
| 論理・比較 | `==`、`!=`、`<`、`<=`、`>`、`>=`、`&&`、`||`、`!` |
| 整数・固定小数点演算 | `+`、`-`（整数・`fixW<S>`）、整数定数との `*`・`/`・`%`・`&`・`>>>`・`>>>>`、`Int.min`、`Int.max`、`Int.abs` |
| 浮動小数点・有理数 | 定数比較（`f16`・`f32`・`f64` は各型精度の浮動小数点比較、`f128`・`d32`〜`d128`・`r64`〜`r128` は `0.0` との比較）、`Math.is_finite`、`Math.is_nan` |
| 長さプロパティ | 配列・固定長配列・`Vec`・文字列の `.length` |

数値演算の意味論を損なわないよう、内蔵ソルバーでは次の健全性ルールとリソース上限が適用されます。

- **ビット幅折り返しの健全性**: 固定幅整数の算術式は、モジュロ折り返しが発生しないことが型のビット幅上下限内で証明できた場合のみ数学的な線形範囲として扱われます。折り返しが発生しうる式では、範囲を特定しない（制約なしとして扱う）安全な判定になります。
- **IEEE 754 `NaN` の健全性**: 浮動小数点の `x != 0.0` は `x` が `NaN` でないことを意味しないため、`!Math.is_nan x` は自動仮定されません。`x > 0.0` のような順序比較や明示的な `Math.is_finite x` / `!Math.is_nan x` は分岐・別名変数・合流をまたいで追跡されます。
- **リソース上限（`E1017` `refinement_solver_limit`）**: 条件式のネスト深さ上限は **64**、1 関数あたりの追跡変数上限は **256** です。超過時はコンパイルが停滞せず直ちに `E1017` が報告されます。

### FFI 境界とツール連携

- **FFI 境界の保護（`E1008` `refined_type_in_ffi`）**: 外部の C / WebAssembly コードは Tsuzuri のコンパイル時条件を保証できないため、次の宣言は `E1008` で拒否されます。
  - `export def` の引数に透過リファインメント型または条件付き `@newtype` を直接指定すること
  - `export def` に `@refines` を付与すること
  - `extern def` の戻り値に透過リファインメント型または条件付き `@newtype` を直接指定すること
  ホストから値を受け取る `export def` では基底型（`i32` 等）を受け取り、関数入口で `Port.try_make` 等を使ってバリデーションします。
- **ツールチェーン連携**: `@newtype`・`@refines`・`@returns` は `tsuzuri doc` のドキュメント出力、LSP のホバー表示、および `.tzlib` パッケージ要約に保持されます。[`tsuzuri api-diff`](../compiler/stability.md#tsuzuri-api-diff-による公開-api-互換性検査) では、公開関数への `@refines` の追加（事前条件の厳格化）と `@returns` の削除（事後条件の緩和）が `breaking` 変更として検出されます。

---

## 関連する診断コード

| コード | `kind` | 主な発生条件 |
| --- | --- | --- |
| `E0002` | `invalid_newtype_declaration` | `type` 以外への `@newtype`、重複指定、リージョン・借用参照・ネストした透過リファインメント型を含む基底型 |
| `E1003` | `refinement_unproven` | 式の値が期待される `{ v: T \| P }` の条件式を満たすことを証明できない、または `as { v: T \| P }` の直接キャスト |
| `E1003` | `refinement_precondition_unproven` | 関数呼び出し箇所で呼び出し先の `@refines` を証明できない |
| `E1003` | `refinement_postcondition_unproven` | 関数本体の末尾または早期 `return` 経路で `@returns` を証明できない |
| `E1005` | `dependent_refinement_partial_application` | 複数引数 `@refines` または引数参照 `@returns` を持つ関数の部分適用・関数値としての受け渡し |
| `E1008` | `refined_type_in_ffi` | `export def` の引数・`@refines`、または `extern def` の戻り値へのリファインメント型・条件付き `@newtype` の指定 |
| `E1016` | — | `@newtype` に対するカスタム `Drop` の実装 |
| `E1017` | `refinement_solver_limit` | 条件式のネスト深さ上限（64）または 1 関数あたり追跡変数上限（256）の超過 |
| `E1022` | — | 関連関数を通さない `@newtype` 内部表現への直接アクセス・構築 |
| `E1025` | `newtype_default_violates_refinement` | `@newtype` の `deriving (Default)` で基底型のデフォルト値が条件式を満たさない（`deriving (Arbitrary)` の非連続範囲エラーも `E1025`） |
| `E1033` | `refinement_predicate_unsupported` | 条件式に対応外の演算や副作用式を記述した |

## 関連項目

- [型システムの概要](overview.md)
- [判別共用体（union）](unions.md)
- [明示的型キャスト](casts.md)
- [型クラス](type-classes.md)
- [コントラクトと属性](../expressions/contracts-and-attributes.md)
- [借用と参照](../ownership/borrowing.md)
- [メモリレイアウトとアロケータ](../ownership/memory-layout.md)
- [ネイティブ連携と C ABI](../compiler/native-interop.md)
- [コンパイラオプションと環境変数](../compiler/options.md)
- [安定性と互換性ポリシー](../compiler/stability.md)
- [診断メッセージとエラーコード](../compiler/diagnostics.md)
