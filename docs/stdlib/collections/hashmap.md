# HashMap

`HashMap<'key, 'value>` は、オープンアドレス法と密なエントリ配列を組み合わせた高速な連想配列です。平均 **$O(1)$** で検索・挿入・削除を行え、反復走査はエントリ配列に沿って決定論的かつキャッシュ効率よく実行されます。

`HashMap.randomized` および `HashMap.try_randomized` を呼び出すパッケージには `random` 権限が必要です（[パッケージ管理と権限](../../modules/packages.md)）。また `HashMap` は予約モジュール名であり、同名のユーザーファイルは `E1011` となります。

## 要点

- 型は `HashMap<'key, 'value>` で、常に非 `Copy` 型です（内部構造はオペークであり、フィールド参照・分解は `E1022`、`export def` での公開は `E1008` となります）。
- キー型には `Hash<'key>` と `Eq<'key>` が必要です（`Ord` は不要。ユーザー定義型では `deriving (Eq, Hash)` で自動実装可能）。比較前に反射性 `Eq.eq key key` を検査するため、`NaN` を含むキーは空マップへの検索でもトラップします（`-0.0` と `+0.0` は等価なキーとして扱われます）。
- キーの所有権を消費しない借用版 API（`has_ref`、`get_ref`、`at_ref`、`try_at_ref`、`remove_ref`）、排他借用 `ref mut HashMap` によるインプレース更新・単一プローブ取得挿入 API（`insert_mut`、`remove_mut`、`clear_mut`、`reserve_mut`、`get_or_insert*`）、および `Copy<'value>` 向けのブラケット添字 `map[key]`（`Index` インスタンス）を備えています。
- 反復順序はハッシュ値やシードに依存しない**挿入順**ですが、`remove` / `remove_ref` / `remove_mut` は末尾エントリを削除位置へ詰める **swap-remove** を行うため、削除後は末尾要素がその位置へ移動します。
- 内部の索引スロット表はテーブルサイズに応じた適応ビット幅（空マップは未確保、`size <= 128` は `i8`、`size <= 32,768` は `i16`、`size <= 2^31` は `i32`、それ以上は `i64`）へ自動圧縮され、メモリ使用量とキャッシュミスを削減します（公開 API・反復順序・HashDoS 対策の挙動には影響しません）。
- 信頼できない外部入力に対する HashDoS 対策として、SipHash-1-3 で鍵付き混合を行う `with_seed`・`with_cap_seed`・`randomized`・`try_randomized` を提供します。

## 生成・更新・要素アクセス

### 基本操作とブラケット添字

空マップは `HashMap.empty()`（0引数関数のため括弧を密着させます）、事前容量確保は `HashMap.with_cap count`（`0 <= count <= 2^60`、範囲外はトラップ）で生成します。既存キーへの `HashMap.insert` はキー代表値と並び位置を保ったまま値のみを置換します。

```tsuzuri run=len%3D3%20alice%3D100%20bob%3D85
let scores =
    HashMap.empty()
    |> HashMap.insert "Alice" 90
    |> HashMap.insert "Bob" 85
    |> HashMap.insert "Charlie" 95
    |> HashMap.insert "Alice" 100

let alice = scores["Alice"]
let bob = HashMap.get "Bob" scores |> Maybe.or 0
$"len={HashMap.len scores} alice={alice} bob={bob}"
```

### キーを消費しない借用版 API（`*_ref` と `try_at_ref`）

`string` などの非 `Copy` キーを手元に残したまま検索・削除したい場合は `*_ref` 関数を使用します。

- **`HashMap.at_ref {r s}`**: マップの領域 `r` とキーの領域 `s` が分離されているため、取得した値参照 `ref {r} 'value` は一時的な検索キーの寿命に縛られず、マップが生存している限り有効です。
- **`HashMap.try_at_ref`**: 1回のハッシュ探査で `Maybe<ref 'value>` を返します（`has_ref` と `at_ref` に分ける2回探査を回避できます）。ただし `Maybe` 内の参照はキーとマップ双方の借用を引き継ぐため、検索キーより長く参照を保持したい場合は `at_ref` を使用します。

```tsuzuri run=found%3D300%20missing%3Dnone%20key_kept%3Dtea
let menu = HashMap.empty() |> HashMap.insert "tea" 300 |> HashMap.insert "cake" 500
let key = "tea"
let other = "milk"

let found = match HashMap.try_at_ref (ref key) menu with
    | Some price -> str (deref price)
    | None -> "none"
let missing = match HashMap.try_at_ref (ref other) menu with
    | Some price -> str (deref price)
    | None -> "none"

$"found={found} missing={missing} key_kept={key}"
```

### `ref mut` インプレース更新と単一プローブ `get_or_insert` 系

所有権をムーブせずに `ref mut HashMap` を直接更新する関数と、1 回のハッシュ計算・プローブで「既存値の取得または初期値の挿入」を行うエントリ系 API を備えています。

- **`HashMap.insert_mut` / `HashMap.remove_mut` / `HashMap.clear_mut` / `HashMap.reserve_mut`**: `insert_mut` は既存キーを上書きしたとき旧値を `Maybe.Some old` で返し（新規挿入は `Maybe.None`）、`remove_mut` は共有借用キー `ref 'key` で検索して削除した値を `Maybe<'value>` で返します。`clear_mut` は確保済み `entries`・`slots` 容量を維持したまま全エントリを削除し、`reserve_mut` は追加 `additional` 件分の容量をインプレース確保します。
- **`HashMap.get_or_insert_mut` / `get_or_insert_with_mut` / `get_or_insert_with_ref_mut` / `try_insert`**: 単一プローブで検索し、キーが存在すればコールバック `make` を評価せず既存値を返し、不在時のみ 1 回挿入してその値を返します。`get_or_insert_with_ref_mut` は共有参照 `ref {r} 'value` を返すため非 `Copy` の値型にも使用できます。所有渡し版の `HashMap.get_or_insert` / `HashMap.get_or_insert_with` は `(HashMap<'key, 'value> * 'value)` を返し、新規挿入と既存ヒットを区別したいインターン用途向けの `HashMap.try_insert` は `(HashMap<'key, 'value> * 'value * bool)`（第 3 要素が新規挿入なら `true`、既存ヒットなら `false`）を返します。

```tsuzuri run=prev=none,10%20cached=100,100%20ref_len=5%20owned=7,7%20try=10,true,10,false%20removed=100%20cleared=0
let mut map: HashMap<string, i64> = HashMap.empty()
HashMap.reserve_mut 8 (ref mut map)
let p1 = match HashMap.insert_mut "a" 10 (ref mut map) with | Maybe.None -> "none" | Maybe.Some v -> $"{v}"
let p2 = HashMap.insert_mut "a" 20 (ref mut map) |> Maybe.or 0

let c1 = HashMap.get_or_insert_mut "b" 100 (ref mut map)
let c2 = HashMap.get_or_insert_with_mut "b" (\() -> 999) (ref mut map)
let k_b = "b"
let removed = HashMap.remove_mut (ref k_b) (ref mut map) |> Maybe.or 0
HashMap.clear_mut (ref mut map)

let mut labels: HashMap<i64, string> = HashMap.empty()
let ref_len = (HashMap.get_or_insert_with_ref_mut 1 (\() -> "hello") (ref mut labels)).length

let (m1, o1) = HashMap.empty() |> HashMap.get_or_insert "k" 7
let (m2, o2) = HashMap.get_or_insert_with "k" (\() -> 99) m1
let (m3, t1, a1) = HashMap.try_insert "n" 10 m2
let (_m4, t2, a2) = HashMap.try_insert "n" 99 m3
$"prev={p1},{p2} cached={c1},{c2} ref_len={ref_len} owned={o1},{o2} try={t1},{a1},{t2},{a2} removed={removed} cleared={HashMap.len (ref map)}"
```

## 引数の順序

シード計算補助の `HashMap.sip13` や引数なしの生成関数を除き、すべての操作関数は対象の `HashMap` を**最後の引数**にとります（[標準ライブラリの設計規約と引数の順序](../conventions.md)）。

```tsuzuri run=len%3D1%20val%3D10%20has2%3Dfalse
let update = HashMap.insert 1 10 >> HashMap.remove 2
let table = HashMap.empty() |> HashMap.insert 2 20 |> update
$"len={HashMap.len table} val={HashMap.at 1 table} has2={HashMap.has 2 table}"
```

## 反復順序と swap-remove

`HashMap` の走査（`iter`、`fold`、`keys`、`values`、`to_array`）は内部の密な `entries` 配列を先頭から順にたどります。削除を行わない限り厳密な挿入順となり、シード値やターゲット環境（ネイティブ / WASM）によって順序が変動することはありません。

一方、`remove` / `remove_ref` は $O(1)$ を維持するために末尾エントリを空いたインデックスへ移動（swap-remove）します。

```tsuzuri run=keys%3D%5B10%2C%2040%2C%2030%5D
let m =
    HashMap.empty()
    |> HashMap.insert 10 "a"
    |> HashMap.insert 20 "b"
    |> HashMap.insert 30 "c"
    |> HashMap.insert 40 "d"
    |> HashMap.remove 20

$"keys={HashMap.keys m}"
```

`[10, 20, 30, 40]` から `20` を削除したことで、末尾の `40` がインデックス `1` に移動し、`[10, 40, 30]` となります。なお、`for x in map` と直接書くことはできないため（`E1005`）、ループ走査には `for (k, v) in HashMap.iter map` を使用します。

## 内部構造とスロット幅の適応圧縮

`HashMap` は、挿入順に要素を密に格納するエントリ配列 `entries`（各エントリは混合済みハッシュ値 `i64`・キー・値を保持）と、オープンアドレス法（線形探査・後方シフト削除・トゥームストーンなし、負荷率上限 $1/2$、最小テーブルサイズ `8`）の索引スロット表 `slots` の 2 層で構成されます。

索引スロット表には空スロットを表すセンチネル `-1` と有効エントリの添字 `0 ..< entries.length` のみを格納するため、テーブルサイズ `size`（常に 2 の冪乗）に応じて符号付き整数幅を自動圧縮します。

| テーブルサイズ `size` | 最大要素数（負荷率上限 1/2） | 内部スロット配列 | 1 スロット幅 | 固定 `i64` 比メモリ削減 |
| --- | --- | --- | --- | --- |
| `0`（空マップ） | `0` | 未確保 | 0 バイト | ヒープ確保 0 回 |
| `8 ..= 128` | `64` | `Vec<i8>` | 1 バイト | −87.5% |
| `256 ..= 32,768` | `16,384` | `Vec<i16>` | 2 バイト | −75.0% |
| `65,536 ..= 2,147,483,648` | $2^{30}$ | `Vec<i32>` | 4 バイト | −50.0% |
| $2^{31}$ 超 | $2^{30}$ 超 | `Vec<i64>` | 8 バイト | — |

- **ゼロ複製・余剰容量なし**: 各幅のスロット表は非 `Copy` の `Vec<i8>`・`Vec<i16>`・`Vec<i32>`・`Vec<i64>` として必要サイズちょうどの 1 回確保で生成されるため、更新時の暗黙コピーや余分な確保が発生しません。空マップ（`empty()`・`with_seed`・`with_cap 0`）はスロット表を確保しません。
- **キャッシュ効率とプローブ最適化**: スロット幅の縮小によりキャッシュライン当たりに収まるスロット数が増加し、L1/L2 キャッシュ効率が向上します。検索・挿入・削除・`longest_probe` では内側プローブループの**外側で 1 回だけ**幅タグを分岐し、幅別の専用関数へ境界証明（`assert (mask >= 0 && mask < table.length)`）付きでディスパッチするため、ループ内にタグ分岐オーバーヘッドが入りません。また、リサイズを伴わない新規 `insert` では既存キー探索時に見つかった空きスロット位置へそのまま書き込み、2 重プローブを回避します。
- **ハッシュ値の保持**: 各エントリは全キー型共通で混合済みハッシュ値 `i64` を保持しており、リサイズ時の再ハッシュ（`Hash.hash` の再呼び出し）を避けるとともに、探査時はハッシュ値が一致したエントリに対してのみ `Eq.eq` を呼び出します（スカラーキー専用のハッシュ保持省略は現時点では行っていません）。

## シード設定と HashDoS 対策

`HashMap.empty()` と `with_cap` は高速な固定混合関数（MurmurHash3 系の fmix64）を使用します。外部ネットワーク入力など攻撃者がキーを選べる環境では、スロット衝突を誘発する HashDoS を防ぐため、128ビット鍵付き **SipHash-1-3** でスロット位置を分散させる以下のコンストラクタを使用します。

- **`HashMap.with_seed seed`** / **`HashMap.with_cap_seed count seed`**: 指定した `i64u` シードを SplitMix64 で128ビット鍵に展開して使用します。
- **`HashMap.randomized ()`** / **`HashMap.try_randomized ()`**: OS の乱数源（`Random.next_u64 ()`）からシードを取得する `IO` アクションです（`unit` 引数をとるため `HashMap.randomized ()` のように呼び出します。OS API を持たない既定の `wasm32` ターゲットでは `E2000` となるため、ホストから渡したシードで `with_seed` を呼びます）。

```tsuzuri run=20%20true
let seeded =
    HashMap.with_cap_seed 16 2028i64u
    |> HashMap.insert "x" 10
    |> HashMap.insert "y" 20

$"{ seeded["y"] } {HashMap.longest_probe seeded >= 0}"
```

なお、SipHash-1-3 は `Hash.hash` が返した64ビットダイジェストに対して鍵付き最終混合を行います。完全な64ビットハッシュ衝突自体を排除したい信頼不能入力に対しては、最悪でも比較 $O(\log n)$ が保証される順序付き [Map](./map.md) の使用も有効です。

## 公開関数一覧（全38関数）

### 生成・シード・容量・診断

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `HashMap.empty` | `HashMap<'key, 'value>` | 固定混合の空マップを生成する（`HashMap.empty()` で呼び出す） |
| `HashMap.with_cap` | `own i64 -> HashMap<'key, 'value>` | `count` 件まで再確保なしで格納できる空マップを生成する（負荷率上限 0.5） |
| `HashMap.with_seed` | `own i64u -> HashMap<'key, 'value>` | 指定シードによる SipHash-1-3 混合を行う空マップを生成する |
| `HashMap.with_cap_seed` | `own i64 -> own i64u -> HashMap<'key, 'value>` | 容量事前確保とシード指定を同時に行う空マップを生成する |
| `HashMap.randomized` | `own unit -> IO<HashMap<'key, 'value>>` | OS 乱数シードで初期化する `IO` アクション（乱数取得失敗時はトラップ、`random` 権限） |
| `HashMap.try_randomized` | `own unit -> IO<Result<HashMap<'key, 'value>, Os.Error>>` | OS 乱数シードで初期化し失敗を `Result.Error` で返す `IO` アクション（`random` 権限） |
| `HashMap.reserve_mut` | `own i64 -> ref mut HashMap<'key, 'value> -> unit` | 追加 `additional` 件分の容量をインプレースで事前確保する |
| `HashMap.clear_mut` | `ref mut HashMap<'key, 'value> -> unit` | 確保済み容量を維持したまま全エントリをインプレース削除する |
| `HashMap.len` | `ref HashMap<'key, 'value> -> i64` | エントリ数を返す |
| `HashMap.is_empty` | `ref HashMap<'key, 'value> -> bool` | エントリ数が `0` であれば `true` を返す |
| `HashMap.longest_probe` | `ref HashMap<'key, 'value> -> i64` | 理想スロットからの最大線形探査距離を返す（空マップは `0`、診断用） |
| `HashMap.sip13` | `own i64u -> own i64u -> own i64u -> i64u` | 128ビット鍵 `(key0, key1)` による1ワード（64ビット）の SipHash-1-3 を計算する |

### 検索・参照取得・更新・削除

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `HashMap.has` | `(Hash<'key>, Eq<'key>) => own 'key -> ref HashMap<'key, 'value> -> bool` | キーを消費して存在判定する |
| `HashMap.has_ref` | `(Hash<'key>, Eq<'key>) => ref 'key -> ref HashMap<'key, 'value> -> bool` | キーを共有借用して存在判定する |
| `HashMap.get` | `(Hash<'key>, Eq<'key>, Copy<'value>) => own 'key -> ref HashMap<'key, 'value> -> Maybe<'value>` | キーを消費し、対応する値のコピーを `Some`（不在なら `None`）で返す |
| `HashMap.get_ref` | `(Hash<'key>, Eq<'key>, Copy<'value>) => ref 'key -> ref HashMap<'key, 'value> -> Maybe<'value>` | キーを共有借用し、対応する値のコピーを `Some`（不在なら `None`）で返す |
| `HashMap.at` | `(Hash<'key>, Eq<'key>) => own 'key -> ref HashMap<'key, 'value> -> ref 'value` | キーを消費し、値への共有参照を返す（不在時はトラップ） |
| `HashMap.at_ref` | `{r s} :: (Hash<'key>, Eq<'key>) => ref {s} 'key -> ref {r} HashMap<'key, 'value> -> ref {r} 'value` | キーを共有借用し、マップの領域 `r` に紐づく値参照を返す（不在時はトラップ） |
| `HashMap.try_at_ref` | `(Hash<'key>, Eq<'key>) => ref 'key -> ref HashMap<'key, 'value> -> Maybe<ref 'value>` | キーを共有借用し、1回の探査で `Maybe<ref 'value>` を返す |
| `HashMap.insert` | `(Hash<'key>, Eq<'key>) => own 'key -> own 'value -> own HashMap<'key, 'value> -> HashMap<'key, 'value>` | エントリを追加または値を上書きした新しいマップを返す |
| `HashMap.insert_mut` | `(Hash<'key>, Eq<'key>) => own 'key -> own 'value -> ref mut HashMap<'key, 'value> -> Maybe<'value>` | インプレースでエントリを追加または上書きし、置換時は旧値を `Some`（新規は `None`）で返す |
| `HashMap.change` | `(Hash<'key>, Eq<'key>) => own 'key -> own (Maybe<'value> -> Maybe<'value>) -> own HashMap<'key, 'value> -> HashMap<'key, 'value>` | 単一プローブで現在値（`Some` / `None`）を変換関数へ渡し、`Some` なら挿入・置換、`None` なら削除した新しいマップを返す |
| `HashMap.change_mut` | `(Hash<'key>, Eq<'key>) => own 'key -> own (Maybe<'value> -> Maybe<'value>) -> ref mut HashMap<'key, 'value> -> unit` | 単一プローブで現在値をインプレース挿入・置換・削除する |
| `HashMap.get_or_insert` | `(Hash<'key>, Eq<'key>, Copy<'value>) => own 'key -> own 'value -> own HashMap<'key, 'value> -> (HashMap<'key, 'value> * 'value)` | キーが存在すれば既存値、不在なら `default_value` を挿入し `(map, value)` を返す |
| `HashMap.get_or_insert_with` | `(Hash<'key>, Eq<'key>, Copy<'value>) => own 'key -> own (unit -> 'value) -> own HashMap<'key, 'value> -> (HashMap<'key, 'value> * 'value)` | キー不在時のみ `make ()` を評価して挿入し `(map, value)` を返す |
| `HashMap.try_insert` | `(Hash<'key>, Eq<'key>, Copy<'value>) => own 'key -> own 'value -> own HashMap<'key, 'value> -> (HashMap<'key, 'value> * 'value * bool)` | 単一プローブで不在時のみ `(key, value)` を挿入し `(map, value, true)`、既存時は無変更で `(map, existing, false)` を返す |
| `HashMap.get_or_insert_mut` | `(Hash<'key>, Eq<'key>, Copy<'value>) => own 'key -> own 'value -> ref mut HashMap<'key, 'value> -> 'value` | 単一プローブで既存値を返すか `default_value` をインプレース挿入して返す |
| `HashMap.get_or_insert_with_mut` | `(Hash<'key>, Eq<'key>, Copy<'value>) => own 'key -> own (unit -> 'value) -> ref mut HashMap<'key, 'value> -> 'value` | 単一プローブで既存値を返すか、不在時のみ `make ()` を評価してインプレース挿入して返す |
| `HashMap.get_or_insert_with_ref_mut` | `{r} :: (Hash<'key>, Eq<'key>) => own 'key -> own (unit -> 'value) -> ref mut {r} HashMap<'key, 'value> -> ref {r} 'value` | 単一プローブで既存値または遅延挿入値への共有参照を返す（非 `Copy` 値対応） |
| `HashMap.remove` | `(Hash<'key>, Eq<'key>) => own 'key -> own HashMap<'key, 'value> -> HashMap<'key, 'value>` | キーを消費して対象エントリを swap-remove したマップを返す |
| `HashMap.remove_ref` | `(Hash<'key>, Eq<'key>) => ref 'key -> own HashMap<'key, 'value> -> HashMap<'key, 'value>` | キーを共有借用して対象エントリを swap-remove したマップを返す |
| `HashMap.remove_mut` | `(Hash<'key>, Eq<'key>) => ref 'key -> ref mut HashMap<'key, 'value> -> Maybe<'value>` | キーを共有借用してインプレースで swap-remove し、削除した値を `Maybe` で返す |

### 変換・畳み込み・反復

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `HashMap.to_array` | `(Copy<'key>, Copy<'value>) => ref HashMap<'key, 'value> -> [('key * 'value)]` | エントリ配列順の `(key, value)` タプル配列を返す |
| `HashMap.of_array` | `(Hash<'key>, Eq<'key>) => own [('key * 'value)] -> HashMap<'key, 'value>` | 所有タプル配列から容量を事前確保して一括構築する（重複キーは後の値が優先） |
| `HashMap.keys` | `Copy<'key> => ref HashMap<'key, 'value> -> ['key]` | エントリ配列順のキー配列を返す |
| `HashMap.values` | `Copy<'value> => ref HashMap<'key, 'value> -> ['value]` | エントリ配列順の値配列を返す |
| `HashMap.fold` | `own ('state -> ref 'key -> ref 'value -> 'state) -> own 'state -> ref HashMap<'key, 'value> -> 'state` | エントリ配列順にキーと値を共有借用して左畳み込みを行う |
| `HashMap.try_fold` | `own ('state -> ref 'key -> ref 'value -> Result<'state, 'error>) -> own 'state -> ref HashMap<'key, 'value> -> Result<'state, 'error>` | `Result.Error` で即座に短絡終了する左畳み込みを行う |
| `HashMap.iter` | `ref { r } HashMap<'key, 'value> -> HashMap.Iter<'key, 'value> { r }` | エントリ配列順に `(ref 'key * ref 'value)` を列挙する `Iterator` レコードを返す |

## 計算量

以下の表は `std/HashMap.tz` の `@complexity` タグから自動生成された時間計算量です。平均・償却計算量はハッシュ値が一様に分散する前提の値であり、`longest_probe`・`with_cap` 系の `k` は内部スロット表サイズを表します。

<!-- generated:complexity:HashMap -->
| 関数 | 計算量 | 導入版 | 関連 |
| --- | --- | --- | --- |
| `HashMap.empty` | $O(1)$ | - | - |
| `HashMap.len` | $O(1)$ | - | - |
| `HashMap.is_empty` | $O(1)$ | - | - |
| `HashMap.sip13` | $O(1)$ | - | - |
| `HashMap.with_cap` | $O(k)$ | - | - |
| `HashMap.with_seed` | $O(1)$ | - | - |
| `HashMap.with_cap_seed` | $O(k)$ | - | - |
| `HashMap.try_randomized` | $O(1)$ | - | - |
| `HashMap.randomized` | $O(1)$ | - | - |
| `HashMap.has_ref` | 平均 $O(1)$、最悪 $O(n)$ | - | `HashMap.has` |
| `HashMap.has` | 平均 $O(1)$、最悪 $O(n)$ | - | `HashMap.has_ref` |
| `HashMap.get_ref` | 平均 $O(1)$、最悪 $O(n)$ | - | `HashMap.get` |
| `HashMap.get` | 平均 $O(1)$、最悪 $O(n)$ | - | `HashMap.get_ref` |
| `HashMap.at_ref` | 平均 $O(1)$、最悪 $O(n)$ | - | `HashMap.at` |
| `HashMap.try_at_ref` | 平均 $O(1)$、最悪 $O(n)$ | - | `HashMap.at_ref` |
| `HashMap.at` | 平均 $O(1)$、最悪 $O(n)$ | - | `HashMap.at_ref` |
| `HashMap.insert_mut` | 償却 $O(1)$、最悪 $O(n \cdot n)$ | 0.1.0 | `HashMap.insert` |
| `HashMap.insert` | 償却 $O(1)$、最悪 $O(n \cdot n)$ | - | - |
| `HashMap.change_mut` | 償却 $O(1)$、最悪 $O(n \cdot n)$ | 0.1.0 | `HashMap.change` |
| `HashMap.change` | 償却 $O(1)$、最悪 $O(n \cdot n)$ | 0.1.0 | `HashMap.change_mut` |
| `HashMap.remove_mut` | 平均 $O(1)$、最悪 $O(n)$ | 0.1.0 | `HashMap.remove_ref` |
| `HashMap.clear_mut` | $O(k)$ | 0.1.0 | - |
| `HashMap.reserve_mut` | $O(k)$ | 0.1.0 | `HashMap.with_cap` |
| `HashMap.get_or_insert_mut` | 償却 $O(1)$、最悪 $O(n \cdot n)$ | 0.1.0 | `HashMap.get_or_insert_with_mut` |
| `HashMap.get_or_insert_with_mut` | 償却 $O(1)$、最悪 $O(n \cdot n)$ | 0.1.0 | `HashMap.get_or_insert_mut` |
| `HashMap.get_or_insert_with_ref_mut` | 償却 $O(1)$、最悪 $O(n \cdot n)$ | 0.1.0 | `HashMap.get_or_insert_with_mut` |
| `HashMap.get_or_insert` | 償却 $O(1)$、最悪 $O(n \cdot n)$ | 0.1.0 | `HashMap.get_or_insert_mut`, `HashMap.try_insert` |
| `HashMap.try_insert` | 償却 $O(1)$、最悪 $O(n \cdot n)$ | 0.1.0 | `HashMap.get_or_insert` |
| `HashMap.get_or_insert_with` | 償却 $O(1)$、最悪 $O(n \cdot n)$ | 0.1.0 | `HashMap.get_or_insert_with_mut` |
| `HashMap.remove_ref` | 平均 $O(1)$、最悪 $O(n)$ | - | `HashMap.remove` |
| `HashMap.remove` | 平均 $O(1)$、最悪 $O(n)$ | - | `HashMap.remove_ref` |
| `HashMap.longest_probe` | $O(k)$ | - | - |
| `HashMap.to_array` | $O(n)$ | - | - |
| `HashMap.keys` | $O(n)$ | - | - |
| `HashMap.values` | $O(n)$ | - | - |
| `HashMap.of_array` | 平均 $O(n)$、最悪 $O(n \cdot n)$ | 0.1.0 | `HashMap.to_array` |
| `HashMap.fold` | $O(n)$ | - | - |
| `HashMap.try_fold` | $O(n)$ | 0.1.0 | `HashMap.fold` |
| `HashMap.iter` | $O(1)$ | - | - |
<!-- /generated:complexity:HashMap -->

## 関連項目

- [標準ライブラリの設計規約と引数の順序](../conventions.md)
- [HashSet](./hashset.md)
- [Map](./map.md)
- [Seq](./seq.md)
- [Random](../sys/random.md)
- [型クラスと制約](../../types/type-classes.md)
- [生存期間と領域（リージョン）](../../ownership/lifetimes.md)
