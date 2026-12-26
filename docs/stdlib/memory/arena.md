# Arena

`Arena<'a>` は、要素を密な連続領域に保持し、世代付きハンドル `Arena.Handle<'a>` によって各要素を識別する所有コンテナです。有向グラフ、双方向連結リスト、構文木（AST）、キャッシュなどの相互参照・循環構造を、ガベージコレクタや参照カウントに頼らず所有権モデルのまま安全に表現できます。

`Arena` は名前を参照したプログラムにのみ読み込まれるオプトイン標準モジュールであり、型や関数は常に `Arena.Handle` や `Arena.insert` のように修飾名で記述します。

## 要点

- `Arena<'a>` は全ノードの所有権を一括保持する非 `Copy` のオペーク型であり、公開フィールドへの直接アクセスや構築は `E1022` で保護されている。
- `Arena.Handle<'a>` はアリーナ ID・スロット番号・世代番号の 3 つの `i64` からなる軽量な `Copy` 値である。ハンドル自体は要素の寿命を延ばさないため、ハンドル同士が循環してもメモリリークは発生しない。
- 正準操作 `Arena.insert`・`Arena.remove`・`Arena.update` は `ref mut Arena<'a>` をインプレース更新し、パイプライン向けの所有値消費版として `Arena.insert_owned`・`Arena.remove_owned`・`Arena.update_owned` も提供される。
- 単一ハンドル添字 `g[h]`（フィールド読み書き `g[h].field = v`・`ref g[h]`・`ref mut g[h]`）、2〜4 要素の同時排他借用 `ref mut g[h1, h2]`、オプショナル添字 `g?[h]`、同じ添字をハンドルを左に置いて左から右へ連鎖できる後置ルックアップ `h@[g]`・`h?@[g]`・`ref mut (h1, h2)@[g]`、および `Maybe` 汚染なしで循環グラフを宣言構築する `Arena.cyclic` ブロック（内部プリミティブ `Arena.reserve`・`Arena.put`）をサポートする。
- `Arena.remove` で要素を削除するとスロットの世代番号が進むため、削除前の古いハンドル（ダングリングハンドル）はスロット再利用後も確実に無効と判定される。
- 無効（または `Arena.reserve` 直後の未投入）ハンドルに対して `contains` は `false`、`get` / `get_mut`（および `g?[h]`）は `Maybe.None`、`remove` / `remove_owned` は無変更のまま `Maybe.None` を返し、`at` / `at_mut`（および `g[h]`）・`update` / `update_owned` はトラップする。
- アリーナ自体の `Drop` は内部の密な配列を先頭から反復解放するため、深い循環グラフであってもスタックオーバーフローを起こさずに一括解放される。

## 基本的な使い方：ハンドル添字・複数要素の同時排他借用・オプショナル連鎖

自己参照レコード `record Node { next: Node }` は無限サイズとなるため `E1010` で拒否されますが、`Arena.Handle<Node>` は固定サイズの整数組であるためレコード内に自由に保持できます。単一ノードの更新は `list[h1].next = ...`、異なる複数ノードの同時更新は `let (n2, n3) = ref mut list[h2, h3]`、欠損を含む多段走査はオプショナル添字・フィールド参照 `list?[h]?.next` で簡潔に記述できます。

```tsuzuri run=forward%3D30%20backward%3D10%20sum%3D60
record DNode {
    value: i64,
    prev: Maybe<Arena.Handle<DNode>>,
    next: Maybe<Arena.Handle<DNode>>,
}

def build_and_walk :: unit -> string
fn build_and_walk _ =
    let mut list: Arena<DNode> = Arena.with_cap 4
    let h1 = Arena.insert (DNode { value: 10, prev: Maybe.None, next: Maybe.None }) list
    let h2 = Arena.insert (DNode { value: 20, prev: Maybe.Some h1, next: Maybe.None }) list
    let h3 = Arena.insert (DNode { value: 30, prev: Maybe.None, next: Maybe.None }) list
    list[h1].next = Maybe.Some h2
    let (n2, n3) = ref mut list[h2, h3]
    n2.next = Maybe.Some h3
    n3.prev = Maybe.Some h2
    let forward = Maybe.or 0 (list?[list?[list?[h1]?.next]?.next]?.value)
    let backward = Maybe.or 0 (list?[list?[list?[h3]?.prev]?.prev]?.value)
    let mut sum = 0
    for (_h, node) in Arena.iter list do
        sum = sum + node.value
    $"forward={forward} backward={backward} sum={sum}"

build_and_walk ()
```

引数を持たない `Arena.empty` は 0 引数関数であるため、`Arena.empty()` と記述します（空白を入れた `Arena.empty ()` は `unit` 引数渡しと解釈され `E1006` になります）。

### `Arena.cyclic` による宣言的な循環グラフ構築

常に接続先が存在する循環グラフや双方向リングでは、仮登録のためにフィールド型を `Maybe<Arena.Handle<T>>` に変える必要はありません。`Arena.cyclic` ブロック（または低水準 API の `Arena.reserve` と `Arena.put`）を用いると、全ノードのハンドルを先に予約した状態で相互参照・自己参照レコードを一括構築できます。

```tsuzuri run=loop%3Dtrue%20last%3D30
record RingNode {
    value: i64,
    prev: Arena.Handle<RingNode>,
    next: Arena.Handle<RingNode>,
}

let mut ring: Arena<RingNode> = Arena.with_cap 3
let (h1, _h2, _h3) = Arena.cyclic ring {
    let a = RingNode { value: 10, prev: c, next: b }
    let b = RingNode { value: 20, prev: a, next: c }
    let c = RingNode { value: 30, prev: b, next: a }
    (a, b, c)
}
let step3 = ring[ring[ring[h1].next].next].next
let back = ring[h1].prev
$"loop={step3 == h1} last={ring[back].value}"
```

### 後置ルックアップ `h@[g]`・`h?@[g]` による左から右の走査

`g[h]`・`g?[h]` はアリーナを外側に書くため、リンクを多段に辿ると内側から読む入れ子になります。後置ルックアップ `h@[g]`（`g[h]` と同じ添字）と `h?@[g]`（`g?[h]` と同じ添字）はハンドルを左に置き、辿る順に左から右へ書けます。左辺値としての扱い（フィールド代入・複合代入・`ref`・`ref mut`・ハンドル組による同時排他借用）も `g[h]` と同じです。評価順序は「ハンドル → アリーナ」で、`h?@[g]` はハンドルが `Maybe.None` のときアリーナ式を評価しません（詳細は [演算子と式](../../expressions/operators.md) を参照）。

```tsuzuri run=step3%3Dtrue%20last%3D130%20pair%3D40
record RingNode {
    value: i64,
    prev: Arena.Handle<RingNode>,
    next: Arena.Handle<RingNode>,
}

let mut ring: Arena<RingNode> = Arena.with_cap 3
let (h1, h2, _h3) = Arena.cyclic ring {
    let a = RingNode { value: 10, prev: c, next: b }
    let b = RingNode { value: 20, prev: a, next: c }
    let c = RingNode { value: 30, prev: b, next: a }
    (a, b, c)
}
let step3 = h1@[ring].next@[ring].next@[ring].next
h1@[ring].prev@[ring].value += 100
let (first, second) = ref mut (h1, h2)@[ring]
first.value = first.value + second.value
second.value = first.value - second.value
$"step3={step3 == h1} last={h1@[ring].prev@[ring].value} pair={h1@[ring].value + h2@[ring].value}"
```

`Arena.cyclic` の各右辺評価中は対象アリーナが排他借用されているため、未投入スロットを誤って読み書きするコードは借用検査 `E1014` によりコンパイル時に拒否されます。

## 引数の順序と所有値消費パイプライン

`Arena` モジュールは [引数の順序](../conventions.md) の原則に従い、読み取りまたは更新の対象である **`Arena<'a>` を常に最後の引数**に取ります。純粋関数型のパイプライン連鎖を行いたい場合は `insert_owned`・`remove_owned`・`update_owned` を使用します。

```tsuzuri run=count%3D1%20val%3D42%20present%3Dtrue
let init: Arena<i64> = Arena.empty()
match init |> Arena.insert_owned 40 with
| (arena, h) ->
    let bump_twice = Arena.update_owned h (\x -> x + 1) >> Arena.update_owned h (\x -> x + 1)
    let updated = arena |> bump_twice
    let val = updated[h]
    let present = updated |> Arena.contains h
    $"count={Arena.len updated} val={val} present={present}"
```

なお、`Arena.update_owned h f >> Arena.at h` のように一時生成された `Arena` から内部参照 `ref 'a` を返す関数を直接合成すると、一時値の寿命を超える参照返却となるため `E1013` で検出されます。参照を取り出す際は、更新後の `Arena` を一度ローカル束縛に置いてから借用します。

## 世代付きハンドルの安全性とスロット再利用

各スロットは 0 から始まる 64 ビット世代番号を持ち、`Arena.remove`（または `remove_owned`）で要素が取り除かれるたびに世代が進みます。空いたスロットは LIFO（後入れ先出し）順で次の `Arena.insert` / `Arena.reserve` に再利用されますが、旧ハンドルの世代番号とは一致しないため、削除済み要素への誤参照（ABA 問題）は発生しません。

```tsuzuri run=old_valid%3Dfalse%20new_valid%3Dtrue%20old_lookup%3Dnone
let mut a: Arena<string> = Arena.empty()
let h_old = Arena.insert "v1" a
let _removed = Arena.remove h_old a
let h_new = Arena.insert "v2" a
let old_valid = Arena.contains h_old a
let new_valid = Arena.contains h_new a
let old_lookup =
    match a?[h_old] with
    | Maybe.Some s -> $"{s}"
    | Maybe.None -> "none"
$"old_valid={old_valid} new_valid={new_valid} old_lookup={old_lookup}"
```

- **別アリーナの検出**: 各アリーナはプロセス内で原子的に採番される固有 ID を持ちます。異なるアリーナで発行されたハンドルを渡した場合も無効ハンドルとして扱われます。
- **世代番号の上限**: スロットの世代番号が `i64` 最大値（`9223372036854775807`）に達した状態で削除された場合、そのスロットはリタイア（retire）し以降は再利用されません。トラップや世代の折り返しは起きません。
- **`Eq`・`Ord`・`Hash` の決定性**: `Arena.Handle<'a>` は `Eq`・`Ord`・`Hash` を実装していますが、並行実行時にもコレクションの順序が非決定的にならないよう、比較とハッシュ計算にはスロット番号と世代番号のみを用い、アリーナ ID は含めません。`Map` や `HashMap` のキーとして使う場合は、単一アリーナのハンドルのみを格納するか、識別用の番号とのタプルをキーにしてください。

## 密な配置と反復順序（Swap-Remove）

`Arena` は内部の `Vec<'a>` に要素を隙間なく詰めて保持します。削除が発生するまでは挿入順に並びますが、`Arena.remove` は削除位置に末尾の要素を移動して詰める（swap-remove）ため、計算量 $O(1)$ を維持する代わりに要素の並び順が変化します。

```tsuzuri run=0423
let mut arena: Arena<i64> = Arena.empty()
let mut hs: Vec<Arena.Handle<i64>> = Vec.empty()
for v in 0i64 ..= 4 do
    let h = Arena.insert v arena
    Vec.push h hs
let _ = Arena.remove hs[1] arena
let mut out = ""
for (_h, item) in Arena.iter arena do
    out = out + str (deref item)
out
```

## 所有権・借用と並行処理

- `get`・`get_mut`・`at`・`at_mut`・`iter`・`ref g[h]`・`ref mut g[h1, h2]` が返した参照が生きている間は、競合する `Arena` の変更やムーブはできません（`E1014`）。ただし代入文 `g[h1].value = g[h2].value + 1` は右辺先行評価のため、右辺の共有借用が完了した後に左辺の排他更新が行われ安全に成立します。
- `'a` が `Send` であれば `Arena<'a>` 自体を `tzroutine` へムーブできます。また `'a` が `Sync` であれば `Routine.scope` を通じて複数の `tzroutine` から `ref Arena<'a>` を同時に読み取れます。`Arena.Handle<'a>` は `'a` によらず常に `Copy`・`Send`・`Sync` です。

```tsuzuri run=99
let mut a: Arena<i64> = Arena.empty()
let ch: Channel<i64> = Channel.make 1
let h = Arena.insert 90 a
a[h] += 9
let tx = Channel.share ch
tzroutine {
    Channel.send tx a[h]
}
Maybe.or 0 (Channel.recv ch)
```

## API リファレンス

`std::Arena` モジュールの全公開関数の一覧です（要素数を $n$ とします）。

### 生成と要素数

| 関数 | 型シグネチャ | 計算量 | 説明 |
| --- | --- | --- | --- |
| `Arena.empty` | `Arena<'a>`（`Arena.empty()` で呼び出し） | $O(1)$ | ヒープ確保を行わず空のアリーナを生成する |
| `Arena.with_cap` | `own i64 -> Arena<'a>` | $O(1)$ | 指定個数分の内部領域を事前確保した空のアリーナを生成する（負数はトラップ） |
| `Arena.len` | `ref Arena<'a> -> i64` | $O(1)$ | 現在格納されている有効要素数を返す |

### 検証と参照取得

| 関数 | 型シグネチャ | 計算量 | 説明 |
| --- | --- | --- | --- |
| `Arena.contains` | `own Arena.Handle<'a> -> ref Arena<'a> -> bool` | $O(1)$ | ハンドルがこのアリーナの生存要素を指していれば `true`、無効・予約中なら `false` |
| `Arena.get` | `own Arena.Handle<'a> -> ref Arena<'a> -> Maybe<ref 'a>` | $O(1)$ | 有効ハンドルなら共有借用を `Some` で返し、無効・予約中なら `None`（`g?[h]`・`h?@[g]` と等価） |
| `Arena.get_mut` | `own Arena.Handle<'a> -> ref mut Arena<'a> -> Maybe<ref mut 'a>` | $O(1)$ | 有効ハンドルなら排他借用を `Some` で返し、無効・予約中なら `None` |
| `Arena.at` | `own Arena.Handle<'a> -> ref Arena<'a> -> ref 'a` | $O(1)$ | 要素の共有借用を返す（無効・予約中はトラップ。`ref g[h]`・`ref h@[g]` と等価） |
| `Arena.at_mut` | `own Arena.Handle<'a> -> ref mut Arena<'a> -> ref mut 'a` | $O(1)$ | 要素の排他借用を返す（無効・予約中はトラップ。`ref mut g[h]`・`ref mut h@[g]` と等価） |
| `Arena.iter` | `ref { r } Arena<'a> -> Arena.Iter<'a> { r }` | 全体 $O(n)$ | 密な格納順で `(ハンドル, 要素の共有借用)` を列挙する `Iterator` レコードを返す |

### 挿入・削除・更新・先行予約

| 関数 | 型シグネチャ | 計算量 | 説明 |
| --- | --- | --- | --- |
| `Arena.insert` | `own 'a -> ref mut Arena<'a> -> Arena.Handle<'a>` | 償却 $O(1)$ | 要素をインプレース挿入し、新しいハンドルを返す |
| `Arena.insert_owned` | `own 'a -> own Arena<'a> -> (Arena<'a> * Arena.Handle<'a>)` | 償却 $O(1)$ | アリーナを消費して要素を挿入し、更新後アリーナとハンドルの組を返す |
| `Arena.remove` | `own Arena.Handle<'a> -> ref mut Arena<'a> -> Maybe<'a>` | $O(1)$ | 要素をインプレースで取り出して `Some` で返す（無効・予約中は `None`） |
| `Arena.remove_owned` | `own Arena.Handle<'a> -> own Arena<'a> -> (Arena<'a> * Maybe<'a>)` | $O(1)$ | アリーナを消費して要素を取り出す（無効・予約中は無変更で `None`） |
| `Arena.update` | `own Arena.Handle<'a> -> own ('a -> 'a) -> ref mut Arena<'a> -> unit` | $O(1)$ + 関数実行 | 要素を変換関数でインプレース置換する（無効・予約中は関数未呼出でトラップ） |
| `Arena.update_owned` | `own Arena.Handle<'a> -> own ('a -> 'a) -> own Arena<'a> -> Arena<'a>` | $O(1)$ + 関数実行 | アリーナを消費して要素を変換関数で置換する（無効・予約中はトラップ） |
| `Arena.reserve` | `ref mut Arena<'a> -> Arena.Handle<'a>` | 償却 $O(1)$ | 値を格納せずスロットと世代のみ先行予約してハンドルを発行する |
| `Arena.put` | `own Arena.Handle<'a> -> own 'a -> ref mut Arena<'a> -> unit` | 償却 $O(1)$ | `Arena.reserve` で予約したスロットへ値を格納して有効化する（予約中でない場合はトラップ） |

## 関連項目

- [Rc と Arc](./rc.md)
- [Vec](../collections/vec.md)
- [Seq](../collections/seq.md)
- [引数の順序](../conventions.md)
- [所有権とムーブ](../../ownership/ownership-and-move.md)
- [Drop とリソース解放](../../ownership/drop.md)
