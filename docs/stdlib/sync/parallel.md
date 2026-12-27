# Parallel

`Parallel` は、配列の初期化・要素変換・畳み込み・および排他スライスへのチャンク分割書き込みを、ハードウェア非依存の決定論的なチャンク境界で実行する同期データ並列モジュールです。呼び出し元へ制御が戻った時点ですべてのチャンクの計算が完了しており、出力配列の要素順は常に入力インデックス順に保たれます。

`Parallel` は常時利用可能な標準モジュールです。異種タスクの待ち合わせには [`Routine.scope`](./routine.md) や [`WaitGroup`](./waitgroup.md)、エラーによる早期中断を伴うタスク群には [`ErrGroup`](./errgroup.md) を使い分けます。

## 要点

- コンパイラ組み込みの並列プリミティブ（`init`・`init_with`・`init_with_worker`・`map`・`map_ref`・`reduce`・`for_each_chunk`・`for_each_chunk_with`）は全引数をその場で渡す直接完全適用が必須であり、部分適用や関数値化は `E1013` となる。
- チャンク分割境界は論理 CPU 数や実行ターゲットに依存せず入力長のみで一意に定まるため、`reduce` を含むすべての演算がネイティブと WebAssembly で決定論的に再現される（`init_with_worker` の決定性条件は後述）。
- `Parallel.init_with` は読み取り専用の共有コンテキスト `ref 's`（`Sync<'s>`）を複製せずに各タスクへ渡して可変長要素を含む新しい配列 `['a]` を並列構築する。
- `Parallel.init_with_worker` は全タスク数ではなく実行ワーカー数分だけ作業状態 `'w`（非 `Copy`・`Drop` 型可）を遅延初期化して `ref mut 'w` を再利用し、完了後・復帰前にすべての `'w` を決定的に `Drop` 解放する。
- 非 `Copy` 要素やコピーコストの大きい要素の変換には共有借用で渡す `Parallel.map_ref` を用いる。
- `Parallel.for_each_chunk_with` は読み取り専用の共有コンテキスト（複数配列の借用タプルや `Tensor.View`・`MatrixView` を含む）を追加のヒープ確保ゼロで全チャンクへ共有しながら、重複しない排他スライスへ直接書き込む。
- `Parallel.fold` は `Monoid` 法則（結合律・単位元）の下で逐次版 `Array.fold_monoid` とビット単位で一致する結果を返す（浮動小数点を含む型の `Monoid` は `E1039` で静的に除外される）。

## 生成・要素変換（`init` / `init_with` / `init_with_worker` / `map` / `map_ref`）

`Parallel.init n f` は長さ `n` の配列をインデックス関数 `f` で並列生成します（`n < 0` はトラップ、`n == 0` なら `f` を呼ばずに空配列を返します）。

要素変換には値を複製してコールバックへ渡す `Parallel.map` と、要素を共有借用 `ref 'a` のまま渡す `Parallel.map_ref` があります。`string` やレコードなどの非 `Copy` 型、あるいは深いコピーを伴う要素配列には `Parallel.map_ref` を使用します。

```tsuzuri run=doubled_sum%3D570%20lengths_sum%3D17
let squares = Parallel.init 10 (\i -> i * i)
let doubled = Parallel.map (\x -> x * 2) (ref squares)
let words = ["parallel", "chunk", "simd"]
let lengths = Parallel.map_ref String.len (ref words)
$"doubled_sum={Parallel.sum (ref doubled)} lengths_sum={Array.sum (ref lengths)}"
```

### `Parallel.init_with`：共有コンテキスト付きゼロコピー並列構築

`Parallel.init` のコールバックは外部の借用 `ref` を直接捕捉できないため（`E1013`）、大きな入力スライス `ref [ubyte]` や共有辞書を複製せずに読み取りながら、チャンクごとに長さが異なる結果配列 `[[ubyte]]` 等を並列構築したい場合は **`Parallel.init_with`** を使用します。

- シグネチャ: `(Sync<'s>, Send<'a>) => i64 -> ref 's -> (ref 's -> i64 -> 'a) -> ['a]`
- `count < 0` はトラップ（`allocation size overflow`）、`count == 0` はコールバックを呼ばずに空配列 `[]` を返します。
- `shared: ref 's` は同期区間のあいだ複製なしで各タスクへ共有借用として渡されます。ジョブ数は $\min(\text{count}, 1024)$ であり、`count <= 1024` の粗粒度チャンク処理では 1 インデックス単位で動的に負荷分散されます。
- **借用脱出防止と純粋性**: 戻り値 `'a` は `Send` かつ借用を含まない所有値でなければならず、`shared` に由来する借用を戻り値・クロージャ環境・共有ミューテックス等の外部メモリ領域へ脱出させる記述は `E1013` / `E1005` で拒否されます。コールバックが純粋であれば `pure def` 内で使用でき、`tsuzuri check --report parallel` の検査対象にも含まれます。

```tsuzuri run=chunks%3D%5B3%2C%204%2C%205%5D%20sums%3D%5B3%2C%2018%2C%2045%5D
pure def slice_chunks :: ref [i64] -> [i64]
fn slice_chunks data =
    let starts = [0, 3, 7, 12]
    let ctx = (data, ref starts)
    Parallel.init_with 3 (ref ctx) (\shared idx ->
        match deref shared with
        | (src, offsets) ->
            let lo = offsets[idx]
            let hi = offsets[idx + 1]
            Array.sum (ref src[lo ..< hi]))

let data = new [i64](12, \i -> i)
let sums = slice_chunks (ref data)
let lengths = Parallel.init_with 3 (ref [3, 4, 5]) (\lens idx -> lens[idx])
$"chunks={lengths} sums={sums}"
```

### `Parallel.init_with_worker`：ワーカー単位の状態再利用と確定的 `Drop`

数百〜数千のタスクを少数のワーカースレッドで処理する際（並列コンプレッサやパーサ作業バッファなど）、タスクごとに大型の作業状態 `'w` を確保・初期化するのではなく、**実行ワーカーごとに最大 1 回だけ `'w` を生成して担当タスク間でロックなしに再利用**したい場合は **`Parallel.init_with_worker`** を使用します。

- シグネチャ: `(Sync<'s>, Send<'w>, Send<'a>) => i64 -> ref 's -> (unit -> 'w) -> (ref 's -> ref mut 'w -> i64 -> 'a) -> ['a]`
- `count < 0` はトラップ、`count == 0` は `make_worker` も `step` も呼ばずに空配列 `[]` を返します。
- 実際にインデックスを取得したワーカー（最大 $\min(\text{count}, W)$ 個。ネイティブでは $W = \text{TSUZURI\_MAXPROCS}$、[`Domain.run`](../core/domain.md) 等のトラップ境界内および既定のシングルスレッド WebAssembly では $W = 1$、`--wasm-feature threads` では $W = \text{ワーカー数} + 1$）が最初のインデックス取得時にだけ `make_worker ()` を 1 回呼び出し、非 `Copy` 型や `Drop` 実装型を含む任意の `Send` 型 `'w` を遅延初期化します。
- 各ワーカーは担当するすべてのインデックス `i` に対し `step shared (ref mut worker) i` を逐次実行します。全インデックス `0 ..< count` の完了後・呼び出し復帰前に、生成済みのすべての `'w` が決定的に `Drop` 解放されます。出力配列は実行順によらず常にインデックス順 `0 ..< count` で格納されます。
- **借用脱出防止**: 戻り値 `'a` および作業状態 `'w` は借用を含まない所有値でなければならず、`shared` や `ref mut 'w` からの借用を戻り値や外部メモリ領域へ持ち出すコードは `E1013` / `E1005` で拒否されます。
- **決定性および純粋性に関する注意**: `step` が各タスクの開始時に `'w` をスクラッチバッファとしてクリア・再初期化して使う通常の用法では、出力配列はワーカー数によらず完全に決定的になります。一方、前のインデックスの残留状態に依存する処理を書いた場合はワーカーへのタスク割当順に結果が依存し得るため、**`Parallel.init_with_worker` は `pure def` 内では使用できず（`E1029`）、`tsuzuri check --report parallel` の純粋性報告の対象外**として区別されます。

```tsuzuri run=results%3D%5B10%2C%20110%2C%20210%2C%20310%2C%20410%5D
record Scratch { buf: [i64] }

let base = [1, 2, 3, 4]
let make_worker = \() -> Scratch { buf: new [i64](4, \_ -> 0) }
let results = Parallel.init_with_worker 5 (ref base) make_worker (\shared scratch idx ->
    for j in 0i64 ..< 4i64 do
        Array.write j (shared[j] + idx * 25) (ref mut scratch.buf)
    Array.sum (ref scratch.buf))
$"results={results}"
```

## 排他スライスの分割更新（`for_each_chunk` / `for_each_chunk_with`）

既存の出力バッファをインプレースで並列更新したい場合は、配列（またはスライス）を先頭から `size` 要素ずつの互いに素な排他スライス `ref mut ['a..]` に分割する `for_each_chunk` 系 API を使用します（`size <= 0` はトラップ、末尾チャンクのみ端数長になります）。各コールバックには「そのチャンクの先頭インデックス `start`」と「チャンク自身の排他スライス `chunk`」が渡されるため、ロックなしで安全に `Array.write` 等を行えます。

### `Parallel.for_each_chunk`：単一バッファの分割書き込み

```tsuzuri run=56
def fill_scaled :: i64 -> ref mut [i64..] -> unit
fn fill_scaled start chunk =
    for i in 0i64 ..< chunk.length do
        Array.write i ((start + i) * 2) chunk

let mut buf = new [i64](8, \_i -> 0)
Parallel.for_each_chunk 3 fill_scaled (ref mut buf)
Array.sum (ref buf)
```

### `Parallel.for_each_chunk_with`：読み取り借用を伴うゼロコピー分割書き込み

`Parallel.for_each_chunk` のコールバックは外部の借用 `ref` を直接捕捉できないため（`E1013`）、1 つ以上の入力配列や [`MatrixView`](../numeric/matrix-view.md)・[`Tensor.View`](../numeric/tensor.md) を参照しながら出力スライスへ書き込むカーネル（行列積やテンソル演算など）には **`Parallel.for_each_chunk_with`** を使用します。

第2引数 `shared` に `ref 's` を渡すと、入力のコピーやクロージャスナップショットのヒープ確保を一切行わずに全チャンクから読み取れます。複数の入力を共有する場合は `let inputs = (ref a, ref b)` のようにローカル束縛へまとめてから `(ref inputs)` を渡します。

```tsuzuri run=fused_sum%3D188%20pure_ok%3Dtrue
pure def saxpy_parallel :: f64 -> ref [f64] -> ref [f64] -> [f64]
fn saxpy_parallel alpha x y =
    let n = x.length
    let mut out = new [f64](n, \_i -> 0.0)
    let inputs = (alpha, x, y)
    Parallel.for_each_chunk_with 4 (ref inputs) (\ctx start chunk ->
        match deref ctx with
        | (a, lx, ry) ->
            for i in 0i64 ..< chunk.length do
                let idx = start + i
                Array.write i (a * lx[idx] + ry[idx]) chunk) (ref mut out)
    out

let xs = [1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0]
let ys = [10.0, 10.0, 10.0, 10.0, 10.0, 10.0, 10.0, 10.0]
let res = saxpy_parallel 3.0 (ref xs) (ref ys)
let total = Array.fold (\acc v -> acc + v) 0.0 (ref res)
$"fused_sum={total as i64} pure_ok={res[7] == 34.0}"
```

- **エイリアシングの静的排除**: `shared` に含まれる借用元と出力対象 `values` が同一の配列を指している場合（タプルや `Tensor.View` 経由を含む）、共有借用と排他借用の競合としてコンパイル時に `E1014` で拒否されます。
- **`pure def` 内での利用**: コールバックが純粋であれば、`Parallel.for_each_chunk_with`（および他の閉じたデータ並列操作）は `pure def` の内部でも使用できます（コールバックが副作用を持つ場合は `E1029`）。

## 決定論的チャンク境界とリダクション（`reduce` / `sum` / `fold`）

### チャンク分割の算術規則

`init`・`map`・`map_ref`・`reduce`・`sum`・`fold` におけるチャンク数 $k$ は、入力長 $n$（$n > 0$）に対してハードウェアに依存せず次式で決定されます（$n = 0$ のときは $k = 0$）。

$$k = \min\left(1024,\ \lceil n / 4096 \rceil\right)$$

チャンク番号 $c$（$0 \le c < k$）は半開区間 $[\lfloor(n \cdot c)/k\rfloor,\ \lfloor(n \cdot (c + 1))/k\rfloor)$ を担当します（実装は整数オーバーフローを起こさない $(n / k) \cdot c + ((n \bmod k) \cdot c) / k$ で計算します）。$n < 4096$ の配列は常に 1 チャンクとなり、単一タスク上で先頭から順に処理されます。また `for_each_chunk` / `for_each_chunk_with` でも並列ジョブ数は最大 1024 個に抑えられ、チャンク数が 1024 を超える場合は各ジョブが連続チャンクを順次処理します。

### `reduce`・`sum`・`fold` と逐次結果との一致条件

`Parallel.reduce zero combine values` は、各チャンク内で `zero` のコピーを初期値として昇順に畳み込み、最後に全チャンクの部分結果を再び `zero` からチャンク番号順に `combine` で結合します。

```tsuzuri run=int_same%3Dtrue%20monoid_val%3D55%20f64_differs%3Dtrue
let ints = new [i64](8193, \i -> (i * 7919 + 13) % 1009)
let int_same = Array.sum (ref ints) == Parallel.sum (ref ints)

let monoid_items = new [Monoids.Sum<i64>](10, \i -> Monoids.Sum { value: i + 1 })
let folded = Parallel.fold (ref monoid_items)

let floats = new [f64](8193, \i -> (((i * 7919 + 13) % 1009) as f64) / 10.0 + 0.1)
let f64_differs = Array.sum (ref floats) != Parallel.sum (ref floats)

$"int_same={int_same} monoid_val={folded.value} f64_differs={f64_differs}"
```

| 関数 | 逐次 API との一致保証 | 条件・注意点 |
| --- | --- | --- |
| `Parallel.fold` | `Array.fold_monoid` とビット単位で完全一致 | `Monoid` の結合律・単位元則・純粋性が成立し、かつ `combine` が全域（途中の値でトラップしない）であること（浮動小数点を含む型は `E1039` で禁止。`r64` / `r128` の `Monoids.Sum` / `Product` 等のように途中計算でトラップしうる `combine` では、結合順の違いにより片方のみトラップする場合がある） |
| `Parallel.sum`（整数） | `Array.sum` と完全一致 | 2 の補数整数加算は結合律を満たすためチャンク境界に不変 |
| `Parallel.sum`（浮動小数点） | 実行ごとに決定的だが `Array.sum` とは異なりうる | IEEE 754 加算は非結合的（`fast-math` は不使用。高精度総和は `Math` / `Array.sum_pairwise` 等を参照） |
| `Parallel.reduce` | 実行ごとに決定的 | `zero` が単位元かつ `combine` が結合的なら `fold` と同一、非結合的ならチャンク木に依存 |
| `init` / `init_with` / `map` / `map_ref` / `for_each_chunk*` | 対応する逐次処理と完全一致 | コールバックが純粋であること |
| `init_with_worker` | スクラッチ用途なら逐次処理と一致 | 前のタスクの残留状態に依存するとワーカー割当に依存し得る（`pure def` 不可・`--report parallel` 対象外） |

なお、`tsuzuri check PATH --report parallel` を実行すると、コードベース内の `Array.map`・`Array.mapr`・`Array.fold_monoid`・整数 `Array.sum` のうち並列化可能な候補の検出と、既存 `Parallel.*` コールバック（`init_with_worker` を除く）の純粋性検証レポートを確認できます。

## 他の並行プリミティブとの選択指針

```mermaid
flowchart TD
    Start["複数の処理を並列に進めたい"] --> Data{"対象は配列/スライスの各要素・チャンクへの一様処理か?"}
    Data -- "はい" --> Write{"既存の出力スライスへ直接書き込むか?"}
    Write -- "いいえ（新配列の生成・集計）" --> MapReduce["Parallel.init / init_with / init_with_worker / map / map_ref / fold / sum"]
    Write -- "はい（別入力も読む）" --> ChunkWith["Parallel.for_each_chunk_with"]
    Write -- "はい（出力のみ更新）" --> Chunk["Parallel.for_each_chunk"]
    Data -- "いいえ（異種タスク・相互通信）" --> Err{"最初の Result.Error で他をキャンセルしたいか?"}
    Err -- "はい" --> EG["ErrGroup"]
    Err -- "いいえ" --> Scope["Routine.scope または tzroutine + WaitGroup"]
```

- **コールバック内での相互待機に関する注意**: `Parallel` では同一チャンク内の要素が 1 つの実行フローで順次処理されるため、ある要素のコールバックが別要素のコールバックからのチャネル送信を待つような処理は完了しません。タスク間で相互通信を行う場合は子ごとに独立した `tzroutine` を持つ [`Routine.scope`](./routine.md) を使用します。
- **環境所有権の証明**: コールバック、入力配列内の関数要素、および `init_with`・`init_with_worker`・`for_each_chunk_with` の `shared` 内に含まれる関数値は、外部の借用を持たない所有環境であることが静的に証明できなければなりません（未知の関数値や借用捕捉クロージャは `E1013`）。またコールバックへ `Atomic` や `Mutex` を値捕捉することは `E1005` になります。

## ランタイム実行モデルと WebAssembly 対応

- **ネイティブ環境**: `tzroutine` スケジューラ上で呼び出し元タスクと最大 $P$ 個（`P = Routine.max_procs ()`、`TSUZURI_MAXPROCS` で指定可能）のヘルパー `tzroutine` がチャンクまたはインデックスを動的に取得して並列実行します（`init_with_worker` は呼び出し元を含め合計最大 $\min(\text{count}, P)$ ワーカーがそれぞれ最大 1 回 `make_worker` を呼び出します）。入れ子の `Parallel.*` 呼び出しでもワーカースレッド枯渇によるデッドロックは発生しません。なお、[`Domain.run`](../core/domain.md) のトラップ隔離領域内および `--trap-mode return` のエクスポート呼び出し内では、トラップを確実に境界へ回収するためヘルパーを起動せず呼び出しスレッド上で逐次実行します（`init_with_worker` でもワーカーは 1 個となります）。
- **WebAssembly 環境**:
  - **既定の構成（単一スレッドおよび `--wasm-feature jspi`）**: ネイティブと同一のチャンク分割順を保つインモジュール逐次実行となり、追加のホスト import は不要です（`init_with_worker` はワーカー 1 個で全 `count` 回分の作業状態 `'w` を再利用します）。
  - **マルチスレッド構成（`--wasm-feature threads`）**: `tsuzuri build --target wasm32 --emit wasm --wasm-feature threads` でビルドすると共有メモリ上のワーカープールでチャンクを並列実行します（`init_with_worker` は最大 $\min(\text{count}, \text{ワーカー数} + 1)$ 個のワーカーで状態を再利用します。`check` / `run` サブコマンドでは `E2000`）。

## 引数の順序

`Parallel` モジュールは [引数の順序](../conventions.md) の原則に従い、読み取りまたは更新の対象となる**配列・スライスを常に最後の引数**に取ります（`Parallel.map f (ref xs)`、`Parallel.for_each_chunk_with size (ref shared) body (ref mut out)`）。対象コレクションを持たない構築関数の `Parallel.init`・`Parallel.init_with`・`Parallel.init_with_worker` は長さ `count`・共有借用 `shared`・初期化／ステップ関数の順に受け取ります。なお、コンパイラ組み込みの 8 関数は直接完全適用が必須ですが、`std/Parallel.tz` で定義された `Parallel.sum` と `Parallel.fold` は `xs |> Parallel.sum` のようにパイプラインでも渡せます。

## API リファレンス

`Parallel` モジュールの全 10 公開関数（コンパイラ組み込み関数 8 個＋標準ライブラリ定義関数 2 個）の一覧です。

### 生成・変換

| 関数 | 型シグネチャ | 説明 |
| --- | --- | --- |
| `Parallel.init` | `Send<'a> => i64 -> (i64 -> 'a) -> ['a]` | 長さとインデックス関数から新しい配列をチャンク並列に生成する（直接適用必須） |
| `Parallel.init_with` | `(Sync<'s>, Send<'a>) => i64 -> ref 's -> (ref 's -> i64 -> 'a) -> ['a]` | 読み取り専用の共有借用 `ref 's` を複製せずに各タスクへ渡して新しい配列を並列構築する（直接適用必須） |
| `Parallel.init_with_worker` | `(Sync<'s>, Send<'w>, Send<'a>) => i64 -> ref 's -> (unit -> 'w) -> (ref 's -> ref mut 'w -> i64 -> 'a) -> ['a]` | 実行ワーカーごとに最大 1 回だけ作業状態 `'w` を遅延初期化・再利用し、完了時に全 `'w` を `Drop` 解放して配列を並列構築する（直接適用必須） |
| `Parallel.map` | `(Copy<'a>, Send<'a>, Send<'b>) => ('a -> 'b) -> ref ['a] -> ['b]` | 各要素を複製して関数へ渡し、変換結果の配列を生成する（直接適用必須） |
| `Parallel.map_ref` | `(Send<'a>, Send<'b>) => (ref 'a -> 'b) -> ref ['a] -> ['b]` | 各要素を共有借用のまま関数へ渡し、変換結果の配列を生成する（直接適用必須） |

### 集計・畳み込み

| 関数 | 型シグネチャ | 説明 |
| --- | --- | --- |
| `Parallel.reduce` | `(Copy<'a>, Send<'a>) => 'a -> ('a -> 'a -> 'a) -> ref ['a] -> 'a` | 単位元の複製から各チャンクを畳み込み、部分結果をチャンク順に結合する（直接適用必須） |
| `Parallel.sum` | `(Numeric<'a>, Add<'a>, Copy<'a>, Send<'a>) => ref ['a] -> 'a` | `0` を起点として `Parallel.reduce` で要素の総和を求める |
| `Parallel.fold` | `(Monoid<'m>, Copy<'m>, Send<'m>) => ref ['m] -> 'm` | `Monoid.empty ()` と `Monoid.combine` を用いてチャンク並列に畳み込む |

### 排他スライスのチャンク分割更新

| 関数 | 型シグネチャ | 説明 |
| --- | --- | --- |
| `Parallel.for_each_chunk` | `Send<'a> => i64 -> (i64 -> ref mut ['a..] -> unit) -> ref mut ['a..] -> unit` | 出力スライスを `size` 要素ずつの排他チャンクに分け、`(開始添字, チャンク)` で更新する（直接適用必須） |
| `Parallel.for_each_chunk_with` | `(Sync<'s>, Send<'a>) => i64 -> ref 's -> (ref 's -> i64 -> ref mut ['a..] -> unit) -> ref mut ['a..] -> unit` | 読み取り専用の共有借用 `ref 's` をコピーなしで全チャンクへ渡しながら排他チャンクを更新する（直接適用必須） |

## 関連項目

- [Routine](./routine.md)
- [ErrGroup](./errgroup.md)
- [Array](../collections/array.md)
- [Monoid](../core/monoid.md)
- [Domain](../core/domain.md)
- [Matrix](../numeric/matrix.md)
- [Tensor](../numeric/tensor.md)
- [Simd](../numeric/simd.md)
- [Math](../numeric/math.md)
- [引数の順序](../conventions.md)
- [CLI コマンドリファレンス](../../compiler/cli.md)
- [WebAssembly 出力](../../compiler/webassembly.md)
