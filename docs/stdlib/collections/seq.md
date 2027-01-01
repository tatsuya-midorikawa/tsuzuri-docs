# Seq

`Seq<'a>` は、要求された要素だけをオンデマンドで順次計算する同期的・**1回消費型（single-use）**の遅延シーケンス型です。生産者ごとの具体型を単一の型 `Seq<'a>` へ型消去できるため、条件分岐で異なる遅延ストリームを返す関数、上限が動的に決まる無限列、および各標準コレクションに対する借用イテレータの共通表現として使用します（`Seq` は常時利用可能な予約標準モジュール `std/Seq.tz` であり、同名のユーザーモジュールは `E1011` となります）。

一方、ヒープクロージャのアロケーションを一切行わずスタック上の状態を単相化（モノモーフィゼーション）でインプレース更新したい場合は、組み込みプロトコル `Iterator<Self, Item>` と [`Iter`](./iter.md) モジュールを使用します。

## 要点

- 型は `Seq<'a>` で、要素型 `'a` にかかわらず常に非 `Copy` 型です（内部表現はオペークであり、フィールド参照やレコード分解は `E1022` となります）。
- .NET の `IEnumerable<T>` とは異なり、同じ `Seq` を複数回走査することはできません。`for ... in` ループ、`Seq.next`、`Seq.fold`、`Seq.each`、`Seq.any`、`Seq.find`、`Seq.to_array` で一度消費すると所有権が移動し、再利用は `E1012` としてコンパイル時に防止されます。
- `Seq.map`・`Seq.filter`・`Seq.take` は計算を即座に実行せず、終端操作（`for ... in`、`Seq.next`、`Seq.fold`、`Seq.each`、`Seq.any`、`Seq.find`、`Seq.to_array`）が呼ばれた時点で 1 要素ずつ評価を進めます。非エスケープの `Seq` パイプラインは `-O1` 以上でスタック上のステートマシンへ脱仮想化され、要素ごとの間接呼び出しとヒープ確保が除去されます。
- `Seq.to_array` は生成元からサイズヒントが得られる場合に必要容量を事前確保します。
- `for ... in` ループの途中で `break` して脱出した場合でも、未消費の先頭要素およびクロージャ環境が保持するリソースはデストラクタによって安全に解放されます。
- `Array.to_seqr` と `List.to_seqr` は要素への共有参照を列挙する `Seq` を返します（`Array.to_seq`・`List.to_seq` も同様）。`Vec`・`Map`・`Set`・`HashMap`・`HashSet`・`SmallVec`・`Arena`・`PriorityQueue` の `iter` は各モジュールの具体 `Iterator` レコードを返し、`Seq` が必要な場合は `Seq.of_iter` で変換します。
- ゼロアロケーションかつインプレース状態更新で高速に走査・変換したいホットパスや文字列・バイト列分割には、スタック値イテレータの [`Iter`](./iter.md) が適しています。

## 基本的な使い方

### 単一要素・空・遅延ステップからの生成

- **`Seq.empty()`**: 要素を持たない空シーケンスを生成します（0引数関数のため括弧を密着させます）。
- **`Seq.once value`**: 所有値1つだけを生成するシーケンスを作ります。
- **`Seq.defer step`**: 初回読み取り時まで `step ()`（戻り値 `(Seq<'a> * Maybe<'a>)`）の実行を遅延させます。
- **`Seq.unfold generator state`**: 状態遷移関数 `'state -> Maybe<('a * 'state)>` が `None` を返すまで要素と次状態を順次生成します（`'state` にはクロージャ捕捉可能な型を表す `Capture<'state>` 制約が課されます）。内部状態ボックスをその場で再利用するため、要素ごとのヒープ確保は行いません。
- **`Seq.of_iter iterator`**: 任意の値型 `Iterator<'it, 'a>` を遅延 `Seq<'a>` へ変換します（PR71 Phase 4）。`'it` には `Capture<'it>` 制約が要求され、`Rc`・利用者定義 `Drop` 型・スレッド非安全な状態を持つイテレータを渡すと `E1005` になります（直接 `for x in iterator` で走査すれば利用できます）。

```tsuzuri run=single%3D42%20powers%3D%5B1%2C%202%2C%204%2C%208%2C%2016%5D
let one = Seq.once 42
let first = match Seq.next one with
    | (_, Some v) -> v
    | (_, None) -> 0

let powers =
    Seq.unfold (\n -> if n <= 16 then Some (n, n * 2) else None) 1
    |> Seq.to_array

$"single={first} powers={powers}"
```

### `Seq.next` による1ステップ進行

コンパイラ組み込み関数 `Seq.next` は現在の `Seq<'a>` を所有権ごと消費し、`(残りの Seq<'a> * Maybe<'a>)` のタプルを返します。終端に到達すると第2要素が `Maybe.None` になります。

## 引数の順序

[引数の順序](../conventions.md)の原則に従い、`Seq` を受け取る操作関数（`Seq.next`・`Seq.map`・`Seq.filter`・`Seq.take`・`Seq.fold`・`Seq.each`・`Seq.any`・`Seq.find`・`Seq.to_array`）はすべて対象の `Seq<'a>` を**最後の引数**にとります。生成関数の `Seq.unfold` は状態遷移コールバックを第1引数、初期状態を第2引数にとり、`Seq.of_iter` は変換元の反復子を引数にとります（`Seq.empty()` は0引数、`Seq.once`・`Seq.defer` は1引数関数です）。

```tsuzuri run=result%3D%5B0%2C%206%2C%2012%2C%2018%5D%20sum%3D36
let result =
    Seq.unfold (\v -> if v < 10 then Some (v, v + 1) else None) 0
    |> Seq.map (\x -> x * 2)
    |> Seq.filter (\r -> deref r % 3 == 0)
    |> Seq.to_array

$"result={result} sum={Array.sum result}"
```

`Seq.map` は要素の所有権を消費して変換し、`Seq.filter` は要素の共有参照 `ref 'a` を条件関数へ渡して真となる要素のみを通過させます。途中の `map` や `filter` の段階では配列は一切確保されません。

## `for ... in` ループとコレクションの反復

### `Seq` の反復と無限列の停止

`for item in seq do ...` は内部で `Seq.next` を繰り返してシーケンスを消費します。`Seq.unfold` などで無限列を構築した場合、`Seq.to_array` を呼ぶとメモリが枯渇するまで停止しないため、`for` ループ内で `break` を用いて打ち切ります。

```tsuzuri run=acc%3D21
let naturals = Seq.unfold (\n -> Some (n, n + 1)) 1
let mut acc = 0
for n in naturals do
    if n > 6 then break
    acc = acc + n
$"acc={acc}"
```

なお、ループ本体で非 `Copy` 要素への参照を外側の長命な変数へ逃がすことは寿命検査（`E1013`）によって拒否されます。

### 標準コレクションのイテレータ関数との対応

`Array`・`Vec`・`List`・文字列・整数範囲・`Seq` は `for ... in` に直接渡して走査できます。一方、`Map`・`Set`・`HashMap`・`HashSet`・`SmallVec`・`Arena`・`PriorityQueue` は直接 `for` に渡せないため（`E1005`）、以下の関数でイテレータまたは `Seq` を取得して走査します（各 `*.iter` は具体 `Iterator` レコードを返し、`Seq` が必要な場合は `Seq.of_iter` を使用します。これら 8 種の `*.Iter` レコードはオペークであり、定義モジュールの外での構築・フィールド参照・フィールド代入・パターン分解・レコード更新は `E1022` となりますが、型注釈・引数・戻り値・フィールド型としては利用できます）。

| コレクション | 反復子の取得 | 戻り値の型 | 備考 |
| --- | --- | --- | --- |
| **[Array](./array.md)** | `Array.to_seqr xs` | `Seq<ref 'a>` | インデックス昇順（`Copy` 値列は `Array.to_seq`） |
| **[Vec](./vec.md)** | `Vec.iter v` | `Vec.Iter<'a> { r }` | インデックス昇順（`Iterator`、ヒープ確保なし） |
| **[List](./list.md)** | `List.to_seqr xs` | `Seq<ref 'a>` | チャンクカーソルによる $O(1)$ 生成の遅延走査（`List.to_seq \|> Seq.take k` は $O(k)$） |
| **[Map](./map.md)** | `Map.iter m` | `Map.Iter<'k, 'v> { r }` | キーの `Ord` 昇順（`Iterator`、ヒープ確保なし） |
| **[Set](./set.md)** | `Set.iter s` | `Set.Iter<'k> { r }` | 要素の `Ord` 昇順（`Iterator`、ヒープ確保なし） |
| **[HashMap](./hashmap.md)** | `HashMap.iter m` | `HashMap.Iter<'k, 'v> { r }` | 内部エントリ配列順（`Iterator`、ヒープ確保なし） |
| **[HashSet](./hashset.md)** | `HashSet.iter s` | `HashSet.Iter<'k> { r }` | 内部エントリ配列順（`Iterator`、ヒープ確保なし） |
| **[SmallVec](./small-vec.md)** | `SmallVec.iter v` | `SmallVec.Iter<'a, N> { r }` | 添字順（`Iterator`、ヒープ確保なし） |
| **[Arena](../memory/arena.md)** | `Arena.iter a` | `Arena.Iter<'a> { r }` | 密な格納順（`Iterator`、ヒープ確保なし） |
| **[PriorityQueue](./priority-queue.md)** | `PriorityQueue.iter q` | `PriorityQueue.Iter<'e, 'p> { r }` | 内部ヒープ配列順（`Iterator`、ヒープ確保なし） |

借用イテレータ `Seq<ref ...>` が生存している間、借用元のコレクションに対するムーブや更新・排他借用はコンパイル時に禁止されます（`E1014`）。

```tsuzuri run=total_len%3D11
let words = ["Tsuzuri", "Docs"]
let mut total_len = 0
for w in Array.to_seqr words do
    total_len = total_len + w.length
$"total_len={total_len}"
```

## `Seq` と `Iter`（`Iterator`）の使い分け

Tsuzuri にはクロージャベースの `Seq<'a>` と、スタック値プロトコル `Iterator<Self, Item>` に基づく [`Iter`](./iter.md) の 2 種類の遅延反復機構があります。用途に応じて次のように選択します。

| 観点 | `Iterator<Self, Item>` / [`Iter`](./iter.md) | `Seq<'a>` |
| --- | --- | --- |
| 状態の配置とアロケーション | スタック上の具体レコード（**ヒープアロケーション 0 回**、`@no_alloc` 対応） | `Seq.unfold`・`map`・`filter`・`of_iter`・`to_seq` は構築時に環境ボックスを 1 回確保し再利用（**要素ごとの確保なし**）。`Seq.defer` のみステップごとに確保 |
| 進行プロトコルとディスパッチ | `Iterator.next :: ref mut Self -> Maybe<Item>` をインプレース更新し、具体型へ単相化（間接呼び出しなし） | `Seq.next :: own Seq<'a> -> (Seq<'a> * Maybe<'a>)` で所有権を移動し、クロージャを間接呼び出し |
| 型の統一（型消去） | アダプタごとに具体型（`Take`・`MapIter`・`Filter` 等）が異なり、`dyn Iterator` は不可（`E1028`） | 生産者の種類やアダプタ段数にかかわらず単一の型 `Seq<'a>` に統一される |
| 部分消費後の再開 | `for x in ref mut iter` で `break` 後も元の変数から残りを読み進められる | `for x in seq` は所有権を消費（ステップ単位の保持には手動の `Seq.next` ループを使用） |
| 主な適所 | ホットループ、短文の文字列・バイト列分割（`Iter.lines_bytes` 等）、正規表現の順次検索（`Regex.find_*_iter`）、豊富なアダプタ合成 | 分岐ごとに異なる生産者を同じ `Seq<'a>` 型で返す API、`Map.iter` / `HashMap.iter` 等の標準コレクション走査、再帰的な遅延列定義 |

```tsuzuri run=erased=[10,%2020]%20in_place=20
// 条件分岐で異なるパイプラインを単一の戻り値型 Seq<i64> に型消去する例（Seq が適する）
def choose_seq :: own bool -> Seq<i64>
fn choose_seq non_empty =
    if non_empty then
        Seq.unfold (\n -> if n <= 2 then Maybe.Some (n, n + 1) else Maybe.None) 1
        |> Seq.map (\x -> x * 10)
    else
        Seq.empty()

// スタック上で静的な @no_alloc のままインプレース集計する例（Iter が適する）
@no_alloc
def sum_even_squares :: own i64 -> i64
fn sum_even_squares limit =
    let mut total = 0
    for n in Iter.step_by 2 (Iter.range 2 limit) do
        total += n * n
    total

$"erased={Seq.to_array (choose_seq true)} in_place={sum_even_squares 5}"
```

## 公開関数一覧（全12公開関数 + 1組み込み関数）

`std/Seq.tz` の12公開関数およびコンパイラ組み込み関数 `Seq.next` の仕様は次のとおりです。

| 関数 | シグネチャ | 計算量 | 説明 |
| --- | --- | --- | --- |
| `Seq.empty` | `Seq<'a>` | $O(1)$ | 要素を持たない空シーケンスを返す（`Seq.empty()` で呼び出す） |
| `Seq.once` | `own 'a -> Seq<'a>` | $O(1)$ | 単一の所有値 `value` のみを生成するシーケンスを返す |
| `Seq.defer` | `own (unit -> (Seq<'a> * Maybe<'a>)) -> Seq<'a>` | $O(1)$ | 初回読み取り時に `step ()` を評価する遅延シーケンスを返す |
| `Seq.unfold` | `Capture<'state> => own ('state -> Maybe<('a * 'state)>) -> own 'state -> Seq<'a>` | 生成 $O(1)$ / 1要素ごとに遷移1回 | 初期状態から `None` が返るまで要素と次状態を遅延生成する |
| `Seq.of_iter` | `(Iterator<'it, 'a>, Capture<'it>) => own 'it -> Seq<'a>` | 生成 $O(1)$ / 1要素ごとに1ステップ | 任意の値型 `Iterator<'it, 'a>` を遅延 `Seq<'a>` へ変換する |
| `Seq.next` | `own Seq<'a> -> (Seq<'a> * Maybe<'a>)` | 先頭保持時 $O(1)$ / 遅延時ステップ1回分 | シーケンスを1段階消費し、残りのシーケンスと次要素の組を返す（組み込み） |
| `Seq.map` | `Capture<'a> => own ('a -> 'b) -> own Seq<'a> -> Seq<'b>` | 生成 $O(1)$ / 全走査 $O(n)$ | 各要素に関数を遅延適用するシーケンスを返す |
| `Seq.filter` | `Capture<'a> => own (ref 'a -> bool) -> own Seq<'a> -> Seq<'a>` | 生成 $O(1)$ / 全走査 $O(n)$ | 要素の共有参照が条件関数を満たすもののみを遅延抽出する |
| `Seq.take` | `Capture<'a> => own i64 -> own Seq<'a> -> Seq<'a>` | 生成 $O(1)$ / 走査 $O(k)$ | 最大で先頭 `count` 個の要素のみを遅延生成する（`count <= 0` は空） |
| `Seq.fold` | `own ('acc -> 'a -> 'acc) -> own 'acc -> own Seq<'a> -> 'acc` | $O(n)$ | 初期値 `state` から左畳み込みで全要素を集約する |
| `Seq.each` | `own ('a -> unit) -> own Seq<'a> -> unit` | $O(n)$ | 各要素に対して順にコールバック `action` を実行する |
| `Seq.any` | `own (ref 'a -> bool) -> own Seq<'a> -> bool` | 最悪 $O(n)$ | いずれかの要素が `predicate` を満たせば即座に `true` で短絡終了する |
| `Seq.find` | `own (ref 'a -> bool) -> own Seq<'a> -> Maybe<'a>` | 最悪 $O(n)$ | `predicate` を満たす最初の要素を `Some` で返し、残りの走査を打ち切る |
| `Seq.to_array` | `own Seq<'a> -> ['a]` | $O(n)$ | シーケンスを終端まで消費し、サイズヒントに基づく事前確保で所有配列を返す |

## 関連項目

- [標準ライブラリの設計規約と引数の順序](../conventions.md)
- [Iter](./iter.md)
- [Array](./array.md)
- [Vec](./vec.md)
- [List](./list.md)
- [Map](./map.md)
- [HashMap](./hashmap.md)
- [ループ構文（`for` / `while`）](../../expressions/loops.md)
- [所有権とムーブ](../../ownership/ownership-and-move.md)
