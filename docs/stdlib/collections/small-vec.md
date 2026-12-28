# SmallVec

`SmallVec<'a, const N: i64>` は、最大 `N` 個までの要素を値自身の固定長配列領域 `['a; N]` に**ヒープ確保ゼロ**でインライン保持し、要素数が `N` を超えた時点で自動的にヒープ上の `Vec<'a>` へ移行（spill）する汎用スモールバッファベクタです。

コマンド引数リスト、グラフの小次数隣接リスト、パーサの短いトークンバッファなど、大半のケースが少数要素で収まりつつまれに大きな要素数へ伸び得る用途でヒープ確保を削減できます。バイト列に特化した 30 バイト固定インライン版には [SmallBytes](./small-bytes.md) があります。

`SmallVec` は名前を参照したプログラムにのみ読み込まれるオプトイン標準モジュールであり、使用しないプログラムのコンパイル時間と出力 IR に影響しません。また `SmallVec` は予約モジュール名であり、同名のユーザーファイルは `E1011` となります。

## 要点

- 型は `SmallVec<'a, const N: i64>` で、常に非 `Copy` のオペークな標準レコードです（外部からの構築・フィールド参照・パターン分解・レコード更新構文は `E1022`、公開 ABI への `export def` は `E1008` となります）。
- 定数長さパラメータ `const N: i64` は固定長配列と同じ `0 <= N <= 65,536` の範囲をとります（65,536 超過または具体化後の型サイズが 64 KiB のインラインレイアウト上限を超える場合は `E1010`）。`N = 0` も有効であり、空時はインラインのまま初回追加で即座にヒープへ移行します。
- 純粋な標準ライブラリ実装として内部に固定長配列 `['a; N]` を保持するため、要素型 `'a` は `Copy<'a>` を対象とします。`empty`・`of_slice`・`of_array`・`Default` はインラインスロット初期化のため `Default<'a>` も要求しますが、`Default` を持たない `Copy` 型では任意の初期値を渡す `SmallVec.with_fill` を使用できます。
- 要素数が `N` 以下の間はヒープ確保 **0 回**で動作し、`N` を超過すると容量 `max(必要要素数, if N < 2 then 4 else N * 2)` の `Vec<'a>` へ 1 回でスピルします。スピル後は `pop` や `clear` を行ってもヒープ容量を維持して再利用します。
- `as_slice` は `ref ['a]`、`at` は `ref 'a`、`iter` は `SmallVec.Iter<'a, N> { r }`（`Iterator`）をコピー・確保なしで返します。
- `Eq`・`Ord`・`Hash`・`Display`・`Default` インスタンスを提供し、比較・ハッシュ・表示はすべて `as_slice` 経由で定義されるため、インライン状態とスピル後で同一要素列であれば常に結果が一致します。

## 基本的な使い方

### 生成・インライン保持・自動スピル

`SmallVec.empty()` や `SmallVec.of_array` 等は、`SmallVec<i64, 4>` のように期待型または型注釈からインライン容量 `N` を決定して使用します（`empty()` は 0 引数関数のため括弧を密着させます）。

- **`of_slice`**: `slice.length <= N` ならヒープ確保 0 回でインライン格納します。
- **`of_array`**: `items.length <= N` ならインライン格納し、超過時は所有配列をコピーなしで `Vec.of_array` へ移送します。
- **`to_array`**: スピル済みならコピーなしでヒープバッファを所有配列へ移送し、インラインなら有効要素を新規配列へ複製します。

```tsuzuri run=inline4%3Dtrue%20cap4%3D4%20inline5%3Dfalse%20sum5%3D150
let mut v: SmallVec<i64, 4> = SmallVec.empty()
for i in 1 ..= 4 do
    SmallVec.push_mut (i * 10) (ref mut v)

let inline4 = SmallVec.is_inline (ref v)
let cap4 = SmallVec.cap (ref v)

SmallVec.push_mut 50 (ref mut v)
let inline5 = SmallVec.is_inline (ref v)
let sum5 = Array.sum (SmallVec.as_slice (ref v))

$"inline4={inline4} cap4={cap4} inline5={inline5} sum5={sum5}"
```

### `Default` を持たない `Copy` 型の `with_fill` と `N = 0`

ユーザー定義の `Copy` レコードなど `Default` インスタンスを持たない要素型には、`SmallVec.with_fill placeholder` でインライン領域の初期充填値を指定します。また `N = 0` を指定すると、空状態ではインラインのまま最初の追加時に即座にヒープへ移行します。

```tsuzuri run=inline2%3Dtrue%20inline3%3Dfalse%20last%3D5%3A6%20zero_spilled%3Dfalse
record Pair { a: i64, b: i64 } deriving (Eq)

let mut pairs: SmallVec<Pair, 2> = SmallVec.with_fill (Pair { a: 0, b: 0 })
SmallVec.push_mut (Pair { a: 1, b: 2 }) (ref mut pairs)
SmallVec.push_mut (Pair { a: 3, b: 4 }) (ref mut pairs)
let inline2 = SmallVec.is_inline (ref pairs)

SmallVec.push_mut (Pair { a: 5, b: 6 }) (ref mut pairs)
let inline3 = SmallVec.is_inline (ref pairs)
let last = SmallVec.at 2 (ref pairs)

let mut zero: SmallVec<i64, 0> = SmallVec.empty()
SmallVec.push_mut 7 (ref mut zero)
let zero_spilled = SmallVec.is_inline (ref zero)

$"inline2={inline2} inline3={inline3} last={last.a}:{last.b} zero_spilled={zero_spilled}"
```

## 引数の順序

構築関数を除くすべての操作関数は、対象となる `SmallVec` を**最後の引数**に配置します（[標準ライブラリの設計規約と引数の順序](../conventions.md)）。`SmallVec.inline_cap v` も `ref SmallVec<'a, N>` を受け取る 1 引数関数です。

```tsuzuri run=%5B10%2C%2099%2C%2030%5D
let build: SmallVec<i64, 4> -> SmallVec<i64, 4> =
    SmallVec.push 10 >> SmallVec.push 20 >> SmallVec.push 30 >> SmallVec.set 1 99
let v: SmallVec<i64, 4> = SmallVec.empty() |> build
SmallVec.to_array v
```

## 参照・反復・標準型クラスインスタンス

`SmallVec` を `for x in v` へ直接渡すことはできないため（`E1005`）、`for x in SmallVec.iter v` で `SmallVec.Iter<'a, N> { r }`（`Iterator`）を走査するか、`SmallVec.as_slice v` で共有スライスを取得します。

`SmallVec<'a, N>` は要素型の制約に応じて以下の 5 つの標準インスタンスを提供します。

- **`Eq<'a> => Eq<SmallVec<'a, N>>`**
- **`Ord<'a> => Ord<SmallVec<'a, N>>`**
- **`Hash<'a> => Hash<SmallVec<'a, N>>`**
- **`Display<'a> => Display<SmallVec<'a, N>>`**
- **`(Copy<'a>, Default<'a>) => Default<SmallVec<'a, N>>`**

`Eq`・`Ord`・`Hash`・`Display` はいずれも `as_slice` 上で定義されているため、インライン表現とスピル後表現で要素列が等しければハッシュ値・順序・表示が完全に一致します。なお `SmallVec.clone` は、複製元がインラインであればヒープ確保 0 回でインライン複製し、すでにスピル済みであれば現在長分のヒープ `Vec` を確保してスピル状態のまま複製します。

```tsuzuri run=eq%3Dtrue%20hash_eq%3Dtrue%20iter_sum%3D60%20cleared%3Dtrue
let mut spilled: SmallVec<i64, 4> = SmallVec.of_array [10, 20, 30, 40, 50]
let _ = SmallVec.pop_mut (ref mut spilled)
let _ = SmallVec.pop_mut (ref mut spilled)

let inline_v: SmallVec<i64, 4> = SmallVec.of_array [10, 20, 30]
let eq = spilled == inline_v
let hash_eq = Hash.hash (ref spilled) == Hash.hash (ref inline_v)

let mut iter_sum = 0
for x in SmallVec.iter (ref spilled) do
    iter_sum = iter_sum + deref x

SmallVec.clear_mut (ref mut spilled)
$"eq={eq} hash_eq={hash_eq} iter_sum={iter_sum} cleared={SmallVec.is_empty (ref spilled)}"
```

## 公開関数一覧（全24関数）

### 生成

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `SmallVec.empty` | `(Copy<'a>, Default<'a>) => SmallVec<'a, N>` | 空のインライン `SmallVec` を生成する（ヒープ確保 0 回、`SmallVec.empty()` で呼び出す） |
| `SmallVec.with_fill` | `Copy<'a> => own 'a -> SmallVec<'a, N>` | 初期充填値 `fill` を用いて空のインライン `SmallVec` を生成する（`Default` 不要） |
| `SmallVec.of_slice` | `(Copy<'a>, Default<'a>) => ref ['a] -> SmallVec<'a, N>` | スライスから生成する（`slice.length <= N` ならヒープ確保 0 回） |
| `SmallVec.of_array` | `(Copy<'a>, Default<'a>) => own ['a] -> SmallVec<'a, N>` | 所有配列から生成する（`N` 個以下はインライン、超過時はコピーなしでヒープ移送） |

### 検査・参照・反復・変換

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `SmallVec.len` | `ref SmallVec<'a, N> -> i64` | 現在の要素数を返す |
| `SmallVec.cap` | `ref SmallVec<'a, N> -> i64` | 再確保なしで格納できる容量を返す（インライン時は `N`、スピル後は `Vec` の容量） |
| `SmallVec.inline_cap` | `ref SmallVec<'a, N> -> i64` | 型パラメータで定まる固定インライン容量 `N` を返す |
| `SmallVec.is_empty` | `ref SmallVec<'a, N> -> bool` | 要素数が `0` であれば `true` を返す |
| `SmallVec.is_inline` | `ref SmallVec<'a, N> -> bool` | ヒープバッファを使わずインライン格納していれば `true` を返す |
| `SmallVec.as_slice` | `ref SmallVec<'a, N> -> ref ['a]` | 保持中の要素をコピー・確保なしで連続スライスとして借用する |
| `SmallVec.get` | `Copy<'a> => own i64 -> ref SmallVec<'a, N> -> Maybe<'a>` | `index` 位置の要素のコピーを `Some` で返す（範囲外は `None`） |
| `SmallVec.at` | `own i64 -> ref SmallVec<'a, N> -> ref 'a` | `index` 位置の要素への共有参照を返す（範囲外はトラップ） |
| `SmallVec.iter` | `ref { r } SmallVec<'a, N> -> SmallVec.Iter<'a, N> { r }` | 添字順に要素の共有参照を列挙する `Iterator` レコードを返す |
| `SmallVec.clone` | `Copy<'a> => ref SmallVec<'a, N> -> SmallVec<'a, N>` | 複製を返す（インライン時はヒープ確保 0 回） |
| `SmallVec.to_array` | `Copy<'a> => own SmallVec<'a, N> -> ['a]` | 所有配列へ変換する（スピル済みならコピーなしでバッファを移送） |

### 更新操作

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `SmallVec.push` | `Copy<'a> => own 'a -> own SmallVec<'a, N> -> SmallVec<'a, N>` | 末尾に要素を追加した `SmallVec` を返す（`N` 個超過で自動スピル） |
| `SmallVec.push_mut` | `Copy<'a> => own 'a -> ref mut SmallVec<'a, N> -> unit` | 末尾に要素をその場で追加する（`N` 個超過で自動スピル） |
| `SmallVec.extend_slice` | `Copy<'a> => ref ['a] -> ref mut SmallVec<'a, N> -> unit` | スライスの全要素をその場で末尾に追加する（合計 `N` 個超過時は 1 回でスピル） |
| `SmallVec.pop` | `Copy<'a> => own SmallVec<'a, N> -> (SmallVec<'a, N> * Maybe<'a>)` | 末尾要素を取り出し、残りの `SmallVec` とのタプルで返す（空なら `None`） |
| `SmallVec.pop_mut` | `Copy<'a> => ref mut SmallVec<'a, N> -> Maybe<'a>` | 末尾要素をその場で取り出す（空なら `None`、容量は維持） |
| `SmallVec.set` | `Copy<'a> => own i64 -> own 'a -> own SmallVec<'a, N> -> SmallVec<'a, N>` | `index` 位置の要素を上書きした `SmallVec` を返す（範囲外はトラップ） |
| `SmallVec.set_mut` | `Copy<'a> => own i64 -> own 'a -> ref mut SmallVec<'a, N> -> unit` | `index` 位置の要素をその場で上書きする（範囲外はトラップ） |
| `SmallVec.clear` | `own SmallVec<'a, N> -> SmallVec<'a, N>` | 長さを `0` にリセットした `SmallVec` を返す（確保済み容量は維持） |
| `SmallVec.clear_mut` | `ref mut SmallVec<'a, N> -> unit` | 長さをその場で `0` にリセットする（確保済み容量は維持） |

## 計算量

以下の表は `std/SmallVec.tz` の時間計算量です。$k$ はインライン容量 `N`（`empty` と `with_fill` は `N` 個のインラインスロットを初期化します）、$n$ は現在の要素数、$m$ は追加するスライスの要素数を表します。

| 関数 | 計算量 | 関連 |
| --- | --- | --- |
| `SmallVec.empty` | $O(k)$ | - |
| `SmallVec.with_fill` | $O(k)$ | - |
| `SmallVec.of_slice` | $O(n + k)$ | - |
| `SmallVec.of_array` | $O(n + k)$ | - |
| `SmallVec.len` | $O(1)$ | - |
| `SmallVec.cap` | $O(1)$ | - |
| `SmallVec.inline_cap` | $O(1)$ | - |
| `SmallVec.is_empty` | $O(1)$ | - |
| `SmallVec.is_inline` | $O(1)$ | - |
| `SmallVec.as_slice` | $O(1)$ | - |
| `SmallVec.get` | $O(1)$ | - |
| `SmallVec.at` | $O(1)$ | - |
| `SmallVec.iter` | $O(1)$ | - |
| `SmallVec.clone` | $O(n + k)$ | - |
| `SmallVec.to_array` | $O(n)$ | - |
| `SmallVec.push_mut` | 償却 $O(1)$、最悪 $O(n)$ | `SmallVec.push` |
| `SmallVec.push` | 償却 $O(1)$、最悪 $O(n)$ | `SmallVec.push_mut` |
| `SmallVec.extend_slice` | 償却 $O(m)$、最悪 $O(n + m)$ | - |
| `SmallVec.pop_mut` | $O(1)$ | `SmallVec.pop` |
| `SmallVec.pop` | $O(1)$ | `SmallVec.pop_mut` |
| `SmallVec.set_mut` | $O(1)$ | `SmallVec.set` |
| `SmallVec.set` | $O(1)$ | `SmallVec.set_mut` |
| `SmallVec.clear_mut` | $O(1)$ | `SmallVec.clear` |
| `SmallVec.clear` | $O(1)$ | `SmallVec.clear_mut` |

なお、大きいインライン容量 `N` に対するループ内の末尾取り出しでは、`let (rest, item) = SmallVec.pop v; v = rest` がタプル返却のため `SmallVec` 全体を複製する点に注意し、インプレース更新する `SmallVec.pop_mut` の使用を推奨します。

## 所有権・借用・トラップと制約

- **オペーク性と予約名**: `SmallVec` は常に非 `Copy` のオペークな標準レコードであり、外部からの構築・フィールド参照・パターン分解・レコード更新構文は `E1022`、ムーブ後の再利用は `E1012`、公開 ABI への `export def` は `E1008`、`SmallVec` モジュールの再定義は `E1011` となります。
- **長さ・型クラス制約**: インライン容量 `N` が `0..=1024` の範囲外である場合は `E1010` となります。`Copy`・`Default` などの型クラス制約を満たさない型での呼び出しは `E1005` です。
- **借用安全性**: `as_slice`・`at`・`iter` が返す参照は `SmallVec` 本体を共有借用します。参照が生存している間に元の `SmallVec` を変更またはムーブしようとすると `E1014`、所有者のスコープ外へ返却しようとすると `E1013` となります。
- **トラップ条件**: `at`・`set`・`set_mut` は `index < 0` または `index >= length` のときトラップします。範囲外を値として扱いたい場合は `get` を使用します。
- **対象範囲と並行性**: 現行の `SmallVec` は `Copy` 要素を対象としており、任意の非 `Copy` / `Drop` 要素のインライン保持および `as_mut_slice` は提供していません（非 `Copy` / `Drop` 要素や排他スライスが必要な場合は [Vec](./vec.md) を使用します）。`Send` / `Sync` は要素型 `'a` に従い、全 5 ホストおよび WebAssembly（`-O0` / `-O3`）で同一の動作を保証します。

## 関連項目

- [標準ライブラリの設計規約と引数の順序](../conventions.md)
- [SmallBytes](./small-bytes.md)
- [Vec](./vec.md)
- [Array](./array.md)
- [Seq](./seq.md)
- [ジェネリクス](../../types/generics.md)
- [型クラスと制約](../../types/type-classes.md)
- [借用と参照](../../ownership/borrowing.md)
