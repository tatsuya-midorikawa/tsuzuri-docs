# ラムダ式とクロージャ

ラムダ式は名前を持たない無名関数（クロージャ）を生成する式です。高階関数へのコールバック渡し、パイプライン内でのデータ変換、および外側のスコープにある変数を捕捉（キャプチャ）した関数値の構築に用います。

## 要点

- 構文は `\引数1 引数2 -> 本体` であり、`\引数1 -> \引数2 -> 本体` と同じカリー化関数を生成します。
- 引数には変数名だけでなく、タプル分解 `\(a, b) ->`、`unit` パターン `\() ->`、型注釈付き引数 `\(x: i64) ->` などの網羅的なパターンを指定できます。
- 関数呼び出しの実引数として直接渡されたラムダ式は、他の実引数の型検査の後に検査されるため、多くの場合で引数の型注釈を省略できます。
- ラムダ式の本体内では早期リターン `return <式>`（`unit` 戻り値では単独の `return`）を使用でき、外側の包含関数ではなく**その最も内側のラムダ式自身**から活性スコープを逆順（LIFO）に解放して即座に値を返します。
- 通常の関数値（`A -> B`）は `Copy` 型であり、環境の複製が安全な型（`Capture` 制約を満たす型）のみを捕捉できます。また、関数のエフェクト水準は `pure <: 通常 <: io` の 3 段階であり、期待型または推論型が `io (A -> B)` であるラムダ本体では `io def` 関数を直接呼び出せます（`pure` や通常のラムダは `io (A -> B)` の位置へ単方向に渡せます）。
- 再利用・エスケープしうる通常のラムダ式で `Drop` を実装したリソース型、排他借用 `ref mut`、`Mutex` / `Atomic`、`Rc` などを捕捉すると `E1005` になります。一方、同期・非エスケープ・直列実行が保証されたコールバック引数に直接渡す無名ラムダ式では `ref mut T` や外側の `let mut` 変数を排他捕捉でき、リソースを所有する第一級関数値が必要な場合は非 Copy の `Owned.function` を使い分けます。

## ラムダ式の構文とカリー化

バックスラッシュ `\` に続けて 1 つ以上の仮引数パターンを空白区切りで並べ、`->` の右辺に本体式を記述します。本体はラムダ式を作った時点ではなく、必要な引数が揃って呼び出された時点で評価されます。

```tsuzuri run=42
let add = \left right -> left + right
let add_twenty = add 20

add_twenty 22
```

`\x y z -> body` は `\x -> \y -> \z -> body` と同じカリー化関数です。複数行の本体を書く場合は、`->` の次行を深くインデントするか、波括弧ブロック `{ ... }` を使用します。

第 1 引数を受け取った時点で前処理を実行し、その結果を閉じ込めた関数を返したい場合は、外側で束縛を行ってから内側のラムダ式を返します。

```tsuzuri run=42
def make_adder :: i64 -> (i64 -> i64) = \factor ->
    let base = factor * 2
    \amount -> base + amount

let f = make_adder 10
f 22
```

> [!NOTE]
> バックスラッシュを省いた旧記法 `x -> x + 1` は `E0004` で拒否されます。常に `\x -> ...` を使用してください。

## 引数パターンと型注釈

### 網羅的なパターンによる引数分解

仮引数の位置には、識別子・ワイルドカード `_`・`unit` パターン `()`・タプル・レコードなど、すべての値に必ず一致する**網羅的なパターン**を記述できます。

```tsuzuri run=50
let sum_pair = \(left, right) -> left + right
let lazy_two = \() -> 2

sum_pair (20, 28) + lazy_two ()
```

- **タプル引数と複数引数の違い**: `\(left, right) -> ...` は 2 要素タプルを 1 つ受け取る関数（型 `(A * B) -> R`）であり、カリー化された 2 引数関数 `\left right -> ...`（型 `A -> B -> R`）とは異なります。
- **`unit` パターン**: `\() -> 42` は `unit` 型の値を 1 つ受け取る関数であり、呼び出しは `f ()` です（引数 0 個の `def f :: i64` に対する `f()` とは異なります）。
- **可変引数束縛**: `\mut count -> { count = count + 1; count }` のように `mut` を付けると、受け取ったローカル引数束縛を本体内で再代入できます。
- **条件付きパターンの禁止**: `Some x` や定数リテラルのような条件付きパターン（および単一引数の `when` ガード）をラムダ引数に直接書くと `E1021` で拒否されます。条件分岐を伴うラムダには、[関数](./functions.md)で解説した関数ガード `\v -> | x when x > 0 -> x | _ -> 0` または本体の `match` を使用します。また、非 Copy 値や排他借用を `as` パターンで 2 つの名前へ同時に束縛すると `E1012` になります。

### 型注釈と双方向型推論

ラムダ引数の型を明示する場合は、`\(value: i64) -> value + 1` のように仮引数を括弧で囲みます。束縛側の変数に `let inc: i64 -> i64 = \v -> v + 1` と注釈することもできます。

Tsuzuri の型チェッカーは、関数呼び出しで**ラムダ式以外の実引数を先に検査**します。そのため、パイプラインやコレクション操作では要素型が先に確定し、ラムダ引数の型注釈を書く必要がありません。

```tsuzuri run=10
let words = ["tz", "fast", "safe"]
let lengths = words |> Array.map (\w -> w.length)

Array.sum lengths
```

`Array.map` や `Array.fold` などの読み取りコールバックでは、無注釈の `\w -> ...` は要素の読み取りビューを受け取ります。仮引数に `\(w: ref string) -> ...`（数値リテラル配列に対しても `\(x: ref i64) -> deref x * 2`）のように明示的な参照型を注釈した場合は、その参照型そのものとして束縛されます。

型を書かずに `let` で束縛したラムダの引数の型は、後の使用で決まります。`let scale = \v -> v * 3 + 1` のように、本体の数値リテラルや演算子の制約を参照の型では満たせないラムダを `xs |> Array.map scale` へ渡すと、直接書いた形と同じく要素の値を読みます（結果は `[i64]`）。

```tsuzuri run=21
let xs = [1, 2, 3]
let scale = \v -> v * 3 + 1

xs |> Array.map scale |> Array.sum
```

次の場合は、直接書いた形と結果が違います。

- 制約のない `let same = \v -> v` は要素の参照を受け取るので、`Array.map same xs` は `[ref i64]` です（直接書いた `Array.map (\v -> v) xs` は `[i64]`）。
- 要素がヒープを所有する `Copy` の型（`[i64]` のような配列や、配列のフィールドを持つレコード）のときは、要素ごとの複製を避けるため、引数は参照のままです。`record Bag { items: [i64], tag: i64 } deriving (Eq)` の配列へ `let same = \b -> b == b` を渡すと `E1005`（`no instance for Eq<ref Main.Bag>`）です。コールバックを検査する時点で要素型が未確定な場合（部分適用 `let m = Array.map same` の後の `m bags` や、配列より先に検査される `Array.mapr same bags`）も、同一関数内で要素型が後から `Bag` に確定すると同様に `E1005` などになります。
- 要素が `string` のような `Copy` でない型で、引数が本体から値の型に決まるとき（`let is_a = \t -> t == "a"`）は `E1012` です。

2 つ目と 3 つ目の場合は、ラムダを引数の位置に直接書くか、`\(b: ref Bag) -> b == b` のように仮引数に参照の型を書くと受理されます。

なお、関数内のローカル `let` に束縛したラムダ式は**単相（1 つの具体型）**として扱われます。型注釈も呼び出しも存在せず型変数が未確定のまま残った場合は `E1015` になります。複数の型に対して多相的に呼び出したい関数はトップレベルの `def` として宣言します。

## ラムダ式内の早期リターン（`return`）

`\x -> ...` ラムダ式の本体内では、`return <式>`（戻り値型が `unit` の場合は単独の `return`）によって、外側の関数ではなく**最も内側のラムダ式自身**から即座に値を返して抜けることができます（[関数 — 早期リターン](./functions.md#早期リターンreturn)）。

- **型推論と発散型**: オペランド `<式>` はそのラムダ式の戻り値型と単一化され、戻り値型が未注釈のラムダでも他の経路の型と統合して推論されます。`return` 式自身は発散型を持つため、`if x < 0 then return 0` のような片側分岐にもそのまま記述できます。
- **確定的 LIFO デストラクタ（`Drop`）解放**: `<式>` を先行評価したのち、評価途中の未解放一時値およびそのラムダフレーム内の活性スコープにある未ムーブ所有値・`Drop` 値を宣言の逆順（LIFO）に解放してから呼び出し元へ戻ります（返却する値自体は解放されません）。同一ブロック内で `return` の直後に続く到達不能な文には警告 `W1003` が報告され、`return` 自体は追加の効果（`alloc`・`copy`・`trap`・`diverge`）を持ちません。
- **コンピュテーション式・高階関数・末尾再帰との関係**:
  - `Maybe { ... }`・`Result { ... }`・`IO { ... }` などのコンピュテーション式の内部で定義・渡された `\x -> ...` ラムダは独立した関数境界を作るため、そのラムダ本体内の `return` はビルダーの `Return` ではなく**そのラムダからの早期リターン**として動作します（ラムダを介さずにコンピュテーション式境界や `try ... finally` を跨ぐ `return` は `E1023`）。
  - `let rec` で定義した再帰ラムダでは、明示的な `return loop (i + 1)` は呼び出し後にスコープ解放する通常呼び出しになるため、ループ化させたい末尾分岐では `return` を付けずに `loop (i + 1)` と記述します（別分岐に早期 `return` があっても末尾分岐のループ化は維持されます）。

```tsuzuri run=40
let sanitized = [-4, 5, 10] |> Array.map (\x ->
    if x < 0 then
        return 0
    x * 2
)

let bonus = Maybe {
    let clamp = \v ->
        if v > 100 then return 100
        v
    let! raw = Maybe.Some 120
    return clamp raw - 90
}

Array.sum sanitized + Maybe.or 0 bonus
```

## 環境捕捉と Capture 制約

ラムダ式の本体が外側のスコープにある変数を参照すると、その値はクロージャの環境へ捕捉されます。Tsuzuri では通常の関数値（`A -> B`）自体が **`Copy` 型**であるため、環境ごと安全に複製できるかどうかによって捕捉の可否と所有権の扱いが決まります。

```mermaid
flowchart TD
    cap["ラムダ式が外側の変数を参照"] --> kind{"変数の型・用途の分類"}
    kind -->|"スカラー Copy 型 (i64, bool 等)"| by_copy["値をコピーして捕捉<br/>（外の変数も引き続き使用可）"]
    kind -->|"値セマンティクスの所有型 (string, Vec, Arc 等)"| by_move["環境へムーブして捕捉<br/>（外の変数は消費済み E1012）"]
    kind -->|"共有借用 (ref T)"| by_ref["参照をコピーして捕捉<br/>（所有者のスコープ外への流出は E1013）"]
    kind -->|"排他借用 (ref mut T) / 外側 let mut 更新"| by_excl["同期・非エスケープ直列コールバック直接渡しのみ可<br/>（再利用・エスケープは E1005、並行境界は E1013）"]
    kind -->|"Drop 型・Mutex・Rc 等"| err_e1005["Capture 制約違反で E1005<br/>（Owned.function 等へ切り替え）"]
```

### 1. Copy 型と値所有型の捕捉

整数や `bool` などのスカラー Copy 型は環境へコピーされ、外側の変数もそのまま使い続けられます。一方、`string` や `Vec<T>` のように利用者定義の `Drop` を持たない値所有型は、ラムダ作成時に所有権が環境へ**ムーブ**されます（元の変数を後から使うと `E1012`）。

```tsuzuri run=12
let prefix = "tz:"
let format_item: string -> string = \name -> prefix + name

let a = format_item "one"
let b = format_item "two"
a.length + b.length
```

`format_item` 自体は `Copy` の関数値であるため、複数回呼び出したり別の変数へコピーしたりできます（その際、環境内の `string` は独立したコピーとして扱われます）。なお、再利用可能な関数値として束縛するラムダが外側の `let mut` 変数を読み取る場合は捕捉時点の不変スナップショットとなり、外側の `let mut` を直接書き換えるには次節のスコープ付き直列コールバック位置で渡す必要があります（再利用可能な関数値内での書き換えは `E1005`）。

### 2. 共有借用（ref T）の捕捉とライフタイム

共有参照 `ref T` を捕捉したラムダ式は、参照元の所有者が生存しているスコープ内でのみ有効です。所有者のブロックスコープより外側へその関数値を返そうとすると、ライフタイム違反 `E1013` として拒否されます。

```tsuzuri run=7
let header = "Tsuzuri"
let header_ref = ref header
let check_len = \n -> header_ref.length + n

check_len 0
```

### 3. スコープ付き同期直列コールバックでの排他借用捕捉（`ref mut` / `let mut`）

呼び出し区間内で呼び出し元と同一の実行コンテキスト上で同期的・直列にのみ実行され、呼び出し完了後に決して保持されない非エスケープコールバック引数に**直接記述された無名ラムダ式**（パイプライン `xs |> f (\x -> ...)`・`(\() -> ...) |> g`、および配列・リスト初期化子 `new [T](n, \i -> ...)`・`new [|T|](n, \i -> ...)` を含む。計算式ビルダー操作 `.tc` および `IO { ... }` のデシュガーは対象外）では、外側の排他参照 `ref mut T`（可変スライス `ref mut [T..]` を含む）の再借用捕捉、および外側の `let mut` 変数の暗黙排他借用捕捉・直接代入が許可されます。

- **対象となる高階関数・組み込み**:
  - 同期直列組み込み（`Mutex.with_lock`・`RwMutex.with_read`・`RwMutex.with_write`・`OnceValue.get`・`Anchor.read`・`Anchor.read_shared`・`Anchor.update`・`Routine.with_locked_thread`・`ObjC.pool`・`Array.update`・`FixedArray.init`・`Cond.wait_with`。スタックアンワインドを伴う `Domain.run` および `pure` 関数型仮引数は対象外）。
  - コールグラフ解析により、コールバック仮引数が返却・格納・部分適用・並列／並行実行（`Parallel.*`・`tzroutine`）・ホスト関数渡し・同一呼び出し内での重複渡し・自己再入呼び出しのいずれも行われないと証明された非 `pure` 関数仮引数の完全適用位置（`Array.iter`・`Array.map`・`Array.fold`・`Maybe.map`・`Result.map`・`Once.call` や利用者定義の直列高階関数）。直接渡しのコールバックでは捕捉した `ref mut` ポインタがヒープ確保ゼロで受け渡されます。
- **排他性と寿命の検査規則**:
  - **再利用・エスケープ・遅延・並列・再入の拒否**: ラムダを変数へ束縛・返却・部分適用する場合、遅延列（`Seq.map` 等）・再入呼び出し・重複渡し（`both f f`）・`Domain.run`・`pure` 仮引数・`Owned.function` で排他借用を捕捉する場合は `E1005`（`capture_exclusive_in_reusable_function` 等）、`tzroutine` や `Parallel.*` 等の並行・並列境界を跨ぐ場合は `E1013` で拒否されます。
  - **呼び出し期間中の外側エイリアス遮断（`E1014`）**: 捕捉された排他借用はその呼び出し式全体の評価期間にわたって保持されるため、同一呼び出しの他の実引数で同じ変数や要素を読み書きしたり、複数のコールバック引数で同じ変数を排他捕捉したりすると `E1014`（`borrow_conflict`）になります。
  - **排他捕捉からの借用返却・漏洩禁止（`E1013`）**: 後続の直列呼び出しによる上書き解放を防ぐため、捕捉した排他借用先から派生する参照をコールバックの戻り値や別の外部格納先へ残すこと、およびロック内部参照や局所変数の借用を捕捉した `ref mut` 先へ格納することは `E1013` で拒否されます。

```tsuzuri run=92
def run_twice :: own (unit -> unit) -> unit = \step ->
    step ()
    step ()

let shared = Mutex.create [10, 20]
let mut total = 0
let mut doubled: Vec<i64> = Vec.of_array []
let dst = ref mut doubled
Mutex.with_lock (ref shared) (\items ->
    Array.iter (\x ->
        total = total + x
        Vec.push_mut (x * 2) dst
    ) items
)
run_twice (\() -> { total = total + 1 })
total + doubled[0] + doubled[1]
```

### 4. 第一級関数値で捕捉できない型（E1005）の理由

第一級として変数束縛・返却できる通常の関数値はいつでも複製（`Copy`）でき、かつ別の `tzroutine`（スレッド）へ渡せる（`Send`）設計になっています。そのため、**複製すると意味論や安全性が壊れる型**、および**スレッド間移動が安全でない型**は組み込みの `Capture` 制約を満たさず、再利用可能なラムダ式で捕捉するとコンパイルエラー **`E1005`** になります。

| 再利用可能なラムダで捕捉できない型（`E1005`） | 禁止される理由 | 代替手段 |
| --- | --- | --- |
| `Drop` を実装した型、`Channel` など | 関数値のコピーによって同じリソースが二重解放（double free）されるため | `Owned.function` でラップするか、1 回実行の `tzroutine { ... }` へムーブする |
| 排他借用 `ref mut T`（および外側 `let mut` の更新） | 関数値のコピーや再入によって排他参照が複数同時に存在してしまうため | スコープ付き同期・非エスケープ直列コールバックに直接ラムダを渡すか、関数の引数として渡す |
| `Atomic`、`Mutex`、`RwMutex` 等の同期セル | 値ごと複製すると別個のロックやカウンタに分裂してしまうため | `ref mutex` で共有借用するか、`Arc<Mutex<T>>` に入れて共有する |
| `Rc<T>`、`Rc.Weak<T>`、スレッド束縛ハンドル | 非アトミックな参照カウントであり `tzroutine` 間の移動が安全でないため | スレッド安全な `Arc<T>` を使うか、引数として渡す |
| `Owned.Function<'a, 'b>`、非 Copy の `dyn` | 所有権の一意性を要求し複製できないため | `Owned.function` 内へムーブするか、`ref` で借用呼び出しする |

```text
record Ticket { id: i64 }
instance Drop<Ticket> { fn drop _t = () }

let ticket = Ticket { id: 1 }
let bad = \x -> ticket.id + x
// error[E1005]: cannot capture Main.Ticket in a reusable function;
// fully apply exclusive borrows, or move the value into a tzroutine body, which runs once
```

### 5. Owned.function との使い分け

`Drop` 型のリソースや `Owned.Function` を保持したままコールバックとして持ち運びたい場合は、標準ライブラリの **`Owned.function`** を使用します。`Owned.Function<'a, 'b>` は**非 Copy** の所有関数値型であり、環境をただ 1 つだけ保持して破棄時に 1 回だけ `Drop` を実行します。呼び出しには共有借用を取る `Owned.call` を用います。

```tsuzuri run=drop%2040%0A85
record Ticket { id: i64 }

instance Drop<Ticket> {
    fn drop t = IO.puts $"drop {t.id}"
}

def main :: unit -> i32 = \() ->
    let sum = {
        let ticket = Ticket { id: 40 };
        let calc = Owned.function (\extra -> ticket.id + extra);
        let first = Owned.call (ref calc) 2;
        let second = Owned.call (ref calc) 3;
        first + second
    }
    IO.puts (str sum)
    0
```

`Owned.function` は呼び出し箇所に直接記述した **1 引数**のラムダ式（または借用を持たない関数値）を受け取り、捕捉値はすべて所有値でなければなりません（`ref` を含む値を捕捉すると `E1013`）。また、複数回 `Owned.call` できるようにするため、`Owned.function` の本体内では捕捉した値は共有借用として読み取られ、外へムーブすることはできません（`E1012`）。

用途ごとの無名関数・ローカル関数の選び方は次の表のとおりです。

| 手段 | 関数値の Copy | 非 Copy 変数の扱い | `Drop` 型の捕捉 | 主な用途 |
| --- | --- | --- | --- | --- |
| 通常のラムダ `\x -> ...`（第一級値） | 可（`Copy`） | 環境へムーブ（複製可の型のみ） | 不可（`E1005`） | 変数束縛・返却する関数値、`Seq.map` |
| スコープ付き直列コールバック直接渡し | 保持不可（呼び出し内完結） | `ref mut` 再借用・外側 `let mut` 更新も可 | 不可（`ref` 借用は可） | `Mutex.with_lock`、`Array.iter` / `map` / `fold` / `update` |
| ローカル `let rec f = \x -> ...` | スコープ内利用 | **共有借用**（ムーブしない） | 不可（`E1005`） | 外側の配列や文字列を参照する再帰ループ |
| `Owned.function (\x -> ...)` | 不可（所有値） | 環境が唯一所有（本体は借用参照） | **可**（`ref` 捕捉は不可） | リソースを保持するコールバック、`Routine.go` |
| `tzroutine { ... }` | タスクハンドル | タスクへ 1 回ムーブ | **可**（本体で消費も可） | 1 回限り並行実行する処理 |

## 高階関数・パイプラインでの実践例

パイプライン `|>` と無名ラムダを組み合わせることで、中間変数を増やさずにフィルタリング・変換・畳み込みを簡潔に表現できます。

```tsuzuri run=220
record Order { category: string, unit_price: i64, qty: i64 }

let orders = [
    Order { category: "book", unit_price: 30, qty: 2 },
    Order { category: "tool", unit_price: 80, qty: 1 },
    Order { category: "book", unit_price: 40, qty: 4 }
]

let book_revenue =
    orders
    |> Array.map (\o -> if o.category == "book" then o.unit_price * o.qty else 0)
    |> Array.filter (\v -> v > 0)
    |> Array.fold (\acc subtotal -> acc + subtotal) 0

book_revenue
```

`orders` の各要素 `Order` は `string` フィールドを持つ非 Copy レコードですが、`Array.map` はコールバック引数を読み取りビューとして渡すため、非 Copy 要素から `i64` の小計配列を複製なしで抽出できます（`Array.filter` は一致した要素を新しい配列へコピーして並べるため要素型に `Copy` を要求します。そのため非 Copy 要素の配列では先に `Array.map` で Copy 型へ射影するか、`Array.fold` で直接集計します）。

## コンパイラによるクロージャ最適化

Tsuzuri コンパイラは、意味論・評価順序・所有権・公開 ABI を一切変えない範囲で、関数値とラムダ式に伴う間接呼び出し・ヒープ確保・不要 IR 生成を自動的に削減します。

- **クロージャアダプタのオンデマンド生成**: 部分適用や関数値（`%tz.closure`）として参照される関数には静的ディスクリプタ `@tz.desc.*`・段階適用アダプタ `@tz.apply.*`・捕捉環境の複製／解放ヘルパー `@tz.env.clone.*`・`@tz.env.drop.*` が必要になりますが、コンパイラはこれらを全関数へ無条件には出力せず、コード生成中に実際に関数値や `tzroutine` 起動経路から参照された関数に対してのみオンデマンドで生成します。直接完全適用のみで呼ばれる多引数関数、組み込みラッパー、直接呼び出しへ展開される配列初期化ラムダ（`new [T](n, \i -> ...)` 等）にはアダプタが生成されないため、生成 IR サイズとコンパイル時間が削減されます。
- **同期高階関数・高階組み込みへの非エスケープラムダ直接展開と捕捉環境スタック化**:
  - ユーザー定義の高階関数および標準ライブラリの同期高階関数（`Array.init`・`Array.map`・`Array.fold`・`List.map`・`Maybe.bind`・`Seq.*` 等）へ非エスケープなラムダ式を渡す場合、コンパイラの継続特殊化によって既知ラムダの直接呼び出しと捕捉環境の関数フレーム（スタック）配置へ最適化されます。
  - さらに、コンパイラ組み込みとして直接 IR 生成される同期高階組み込み関数群（`Array.update`・`Mutex.with_lock`・`RwMutex.with_read`／`RwMutex.with_write`・`Anchor.read`／`Anchor.read_shared`／`Anchor.update`・`OnceValue.get`・`Routine.with_locked_thread`・`ObjC.pool`・`Cond.wait_with`）についても、非エスケープなラムダ式を直接（またはパイプライン `|>` 経由で）完全適用すると、`%tz.closure` を構築せずに呼び出し地点へインライン展開し捕捉値を直接受け渡します。これにより、16 バイトのインライン即値スロットを超える複数ローカル変数を捕捉するラムダを渡しても、クロージャ環境のヒープ確保および間接呼び出しが発生しません（左から右の引数評価順序・境界検査・ロックや autorelease pool の獲得／解放境界・`Drop` 順序は完全に維持されます）。
  - トラップ隔離境界を持つ `Domain.run` については、`setjmp` / VEH の関数呼び出し境界を保ったまま単一特殊化経由で呼び出し、1 KiB 以下（1 関数あたり追加スタック予算合計 4 KiB 以下）の捕捉環境を呼び出し元のスタックフレーム（エントリーブロックの `alloca`）へ配置してヒープ確保を省略します（再帰関数・`tzroutine` 本体などの対象外経路では従来どおりヒープ確保へフォールバックします）。

```tsuzuri run=115
let scale = 3
let bias = 10
let bonus = 5
let cap = 200

let values =
    [10, 20, 30]
    |> Array.update 1 (\x ->
        let next = x * scale + bias + bonus
        if next > cap then cap else next
    )

values[0] + values[1] + values[2]
```

**関数値の最後の呼び出し**: 変数や `Copy` のレコードのフィールドにある関数値を呼び出し、その呼び出しが変数の最後の使用だとコンパイラが判定すると、環境を複製せずに呼び出しへムーブします。`IO` の値を 1 回だけ実行するときも同じです。環境と捕捉した値は、呼び出しの中で解放されます。計算の結果は変わらず、変わるのは `Alloc` で数えられる確保と解放の回数と時点だけです。ただし、`Rc`・`Arc`（弱参照を含む）、`Drop` を実装した値、Objective-C・COM のオブジェクトのどれかを扱うプログラムでは、最後の呼び出しも従来どおり環境を複製します。複製を省くと、解放の時点や `Arc.strong_count` の値が変わるからです。

変数を 1 か所でだけ使い、その使用がループの中にないときは、その呼び出しが最後の使用です。それ以外のときは、次のどれかの呼び出しを最後の使用と判定しません。

- 変数をパターンで束縛している（`let (f, n) = pair`、`match` の `Some f`）。
- 変数を `ref` で借りて別の変数に入れている（`let r = ref f`）。または、変数が持つ配列のフィールドを `for` で反復している（`for x in w.data do ...` の後の `w.f 1`）。
- 呼び出しが、値をムーブしない式の中にある。`ref` で借りる一時値（`Vec.len (ref (f 2))`）、文字列補間、`try`、レコード更新（`{ r with x = f 2 }`）、フィールドや要素の読み出しの対象（`(f 2).tag`、`xs[len (f 2)]`）、`match` のガードがこれに当たります。
- 呼び出しが `while`・`for` の中にあり、変数がループの外にある。次の周回で同じ変数を読むためです。

次の場合は、変数の使い方によらず、複製が残ります。

- 本体が捕捉をムーブする関数値は、後で変数を使わなくても、呼び出しのたびに環境を複製します。
- コンパイラが呼び出し先を特定できるクロージャ（同じ関数の中で作ったクロージャ）を呼び出し、その本体が、捕捉した配列を値として使う（`let f = \x -> total items + x` の `f 1`）。この呼び出しは、捕捉をムーブせずに本体を直接呼びます。複製されるのは、本体が使う配列です。
- 関数値の持ち主を、その関数値へ渡す最初の引数の中でも値として使う（`f (g f)`、`s.step (finish s)`）。関数値は最初の引数へ適用するまで使われるので、`g` や `finish` へは `f` や `s` の複製が渡ります。この複製があると、`@no_alloc` の関数は `E1031` になります。`s` が配列を持つなら、`@no_copy` の関数も `E1031` になり、`W1006` の対象です。引数が、代入、`ref mut` の借用（同じレコードの分岐する別フィールドへの直接 `ref mut` 借用のみの場合は除く）、文字列補間、構造的な比較のどれかを含むときは、代わりに、呼び出す関数値が複製されます。`f x (g f)` のように 2 つ目以降の引数の中で使う `f` は、`x` へ適用された後に読まれるので、どの対象にもなりません。

## 関連項目

- [関数](./functions.md)
- [演算子と式](./operators.md)
- [束縛と値](./bindings-and-values.md)
- [型推論](../types/type-inference.md)
- [所有権とムーブ](../ownership/ownership-and-move.md)
- [借用と参照](../ownership/borrowing.md)
- [ライフタイムと領域](../ownership/lifetimes.md)
- [Drop と自動リソース解放](../ownership/drop.md)
- [Owned](../stdlib/memory/owned.md)
- [tzroutine](../concurrency/tzroutine.md)
