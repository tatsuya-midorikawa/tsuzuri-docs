# BumpArena

`BumpArena` は、連続メモリチャンクからアラインメント付きで $O(1)$ のポインタ加算確保を行い、`BumpArena.reset` によって確保済みチャンクを保持したまま $O(1)$ 時間で一括再利用できるスコープ付き線形バンプアロケータです。リクエスト処理、プロトコルバッチ処理、コンパイラパス、フレーム単位の計算など、多数の異種バイト列やフラットスライスを一時的に確保してまとめて再利用・破棄する場面で、個別のヒープ確保・解放コストを排除できます。

`BumpArena` は名前を参照したプログラムにのみ読み込まれるオプトインの予約標準モジュール（`std/BumpArena.tz`）です。型・関数は `BumpArena.empty()` や `BumpArena.copy_slice` のように修飾名で記述し、同名のユーザーモジュールは定義できません（`E1011`）。

## 要点

- `BumpArena` は非 `Copy`・非 `Capture`・`Drop` 実装付きのオペークな標準レコードであり、直接構築・フィールド参照・分解・更新構文および内部プリミティブ `BumpArena.__*` の直接呼び出しは `E1022` で拒否されます。公開 ABI での使用（エクスポート不可、`E1008`）や `const` 初期化（`E1026`）も不可です。
- 確保関数（`alloc_bytes`・`alloc_records`・`copy_slice`・`init_slice`・`fill_slice`・`alloc`）は共有借用 `ref {r} BumpArena` を受け取り、返却するスライスまたは参照の寿命をリージョン `{r}` のみに束縛します。容量拡張時に既存チャンクを `realloc` 移動せず新規チャンクを連結するため、確保済みのポインタは `reset` または破棄まで不動です。
- `BumpArena.reset` は排他借用 `ref mut BumpArena` を要求するため、アリーナから切り出したスライスや参照（それらを保持する借用ビューレコードを含む）が 1 つでも生存している間の `reset` やムーブはコンパイルエラー `E1014` で阻止されます。また、アリーナのスコープ外へスライスや参照を持ち出すと `E1013` となります。
- 個別のデストラクタ走査を排して真の $O(1)$ `reset`・一括解放と `{r}` リージョン健全性を保証するため、`copy_slice`・`init_slice`・`fill_slice`・`alloc` の要素型は `Drop` 不要かつ借用を保持しない**フラット `Copy` 型**に限定されます（違反時は `E1005`）。
- `BumpArena.reset` は確保済みチャンク連結リストを解放せずカーソルを先頭へ巻き戻すため、ウォームアップ後または `with_cap` 事前確保後のバッチ反復では追加の OS ヒープ確保 0 回で再利用できます。
- 共有借用経由で内部カーソルを進めるため、`BumpArena` は `Send` 可・非 `Sync` です。また、共有借用を受け取る 7 関数は内部共有状態アクセス（`Effect::Rc`）を持つため `pure def` からは呼び出せません（`E1029`）。

## 基本的な使い方

単一の `BumpArena` の中に、異なる要素型のスライスや単一値をアラインメントを保ったまま混在して配置できます。切り出したスライスは通常の `ref [T]` と同様に添字アクセスやスライシングができ、使い終わったら `BumpArena.reset` でカーソルを先頭へ戻して再利用します。

```tsuzuri run=bytes%3D4%20sum%3D25%20pt%3D30%20after%3D0%20cap_kept%3Dtrue
record Point { x: i64, y: f64 }

let mut pool = BumpArena.with_cap 256
let raw = BumpArena.alloc_bytes 4 (ref pool)
let nums = BumpArena.init_slice 4 (\i -> i + 1) (ref pool)
let fives = BumpArena.fill_slice 3 5i64 (ref pool)
let pt = BumpArena.alloc (Point { x: 30, y: 1.5 }) (ref pool)
let bytes_len = raw.length
let sum = nums[0] + nums[1] + nums[2] + nums[3] + fives[0] + fives[1] + fives[2]
let px = pt.x
let cap_before = BumpArena.cap (ref pool)
// 切り出したすべてのスライス・参照の最終使用後なので reset できる
BumpArena.reset (ref mut pool)
let after = BumpArena.used (ref pool)
let cap_kept = BumpArena.cap (ref pool) == cap_before
$"bytes={bytes_len} sum={sum} pt={px} after={after} cap_kept={cap_kept}"
```

引数を持たない `BumpArena.empty` は 0 引数関数であるため、`BumpArena.empty()` と記述します（空白を入れた `BumpArena.empty ()` は `unit` 引数渡しと解釈され `E1006` になります）。`BumpArena.empty()` は初回に非空の確保が行われるまでデータチャンクを確保しません。

## 引数の順序

`BumpArena` モジュールは[引数の順序](../conventions.md)の原則に従い、対象である **`BumpArena`（`ref {r} BumpArena` または `ref mut BumpArena`）を常に最後の引数**に取ります。これにより `|>` によるパイプライン表記で確保やリセットを記述できます。

```tsuzuri run=copied%3D6%20len%3D8%20reset%3D0
let mut pool = BumpArena.with_cap 128
let src = [1i64, 2i64, 3i64]
let copied = ref pool |> BumpArena.copy_slice (ref src)
let buf = ref pool |> BumpArena.alloc_bytes 8
let total = copied[0] + copied[1] + copied[2]
let len = buf.length
ref mut pool |> BumpArena.reset
$"copied={total} len={len} reset={BumpArena.used (ref pool)}"
```

## リージョン `{r}` による寿命束縛と借用安全性

### 入力元の寿命との分離

`BumpArena.copy_slice` と `BumpArena.init_slice` は、返却スライスのリージョン `{r}` を `arena` のみに結び付けます。そのため、短命な入力配列 `source` やクロージャが借用するローカル配列がブロックを抜けて破棄された後も、アリーナへ複製・生成したスライスを安全に使い続けられます。

```tsuzuri run=copied%3D60%20built%3D300
let pool = BumpArena.empty()
let copied = {
    let tmp = [10i64, 20i64, 30i64];
    BumpArena.copy_slice (ref tmp) (ref pool)
}
let built = {
    let bias = [1i64, 2i64, 3i64];
    BumpArena.init_slice 3 (\i -> bias[i] * 100) (ref pool)
}
$"copied={copied[0] + copied[1] + copied[2]} built={built[2]}"
```

### チャンク成長時のポインタ不動性

現在のチャンクに空き容量が足りない場合、`BumpArena` は既存のチャンクを `realloc` で移動させず、新しいチャンクを確保して内部のチャンク連結リストに追加します。これにより、複数の確保やチャンク境界を跨ぐ拡張が発生しても、以前に切り出した全スライス・参照のポインタは `reset` または `Drop` まで一切移動・破損しません。同一アリーナ内のスライスを同じアリーナへ `copy_slice` することや、`init_slice` のコールバック内から同じアリーナへ再入確保することも安全です。

### 借用排他（`E1014`）とスコープ脱出防止（`E1013`）

- **`reset` やムーブとの競合（`E1014`）**: 確保したスライス、単一参照、またはそれらをフィールドに保持する借用ビューレコード（例: `record RespView {r} { bulk: ref {r} [ubyte] }`）が 1 つでも生存している間に `BumpArena.reset (ref mut pool)` や `pool` のムーブを行うと、借用チェッカーが `E1014` で拒否します。
- **スコープ脱出の防止（`E1013`）**: アリーナの寿命を超えてスライスや借用ビューをブロック外・関数外へ返す操作や、一時的な `BumpArena.with_cap` から直接切り出して利用する操作は `E1013` で拒否されます。

```text
// E1014: 切り出したスライス s が生存中のため reset できない
let mut pool = BumpArena.empty()
let s = BumpArena.alloc_bytes 16 (ref pool)
BumpArena.reset (ref mut pool)
s.length
```

```text
// E1013: ローカル変数 pool のスコープ外へスライスを返せない
def escape :: unit -> ref [ubyte]
fn escape _ =
    let pool = BumpArena.empty()
    BumpArena.alloc_bytes 8 (ref pool)
```

## フラット `Copy` 要素型の制約（`E1005`）

`BumpArena` は要素ごとのデストラクタを呼び出さずに $O(1)$ で `reset`・`Drop` を行い、かつ返却スライスの寿命を `{r}` のみに束縛します。この健全性を守るため、`copy_slice`・`init_slice`・`fill_slice`・`alloc` の要素型 `'a` は、**`Copy` かつ `Drop` 不要かつ借用を保持しないフラット型**に限定されます。条件を満たさない型を指定すると `E1005`（`BumpArena elements must be flat Copy values without Drop or borrows`）が報告されます（ジェネリック関数経由の特殊化でも同様に検査されます）。

| 分類 | 許可／拒否 | 具体例 |
| --- | --- | --- |
| プリミティブ・SIMD・単位型 | 許可 | `i8`〜`i128`、`ubyte`〜`i128u`、`f32`、`f64`、`bool`、`char`、`utf8char`、`unit`、`f64x2`・`f64x4` 等の SIMD ベクトル |
| フラット複合型 | 許可 | フラット要素の固定長配列 `[i32; 3]`、タプル `(ubyte * i64)`、フラットレコード（空レコード含む）、非再帰なフラット共用体 |
| 非 `Copy` 型 | 拒否（`E1005`） | `string`、`utf8string`、`Vec<T>`、`Drop` 実装付きレコード |
| ヒープ所有を持つ `Copy` 型 | 拒否（`E1005`） | 動的配列 `[T]`、連結リスト `[|T|]`、関数値（クロージャ） |
| 借用を保持する `Copy` 型 | 拒否（`E1005`） | `ref T`、`ref [ubyte]`、リージョン付き借用ビューレコード |

## `reset` によるチャンク再利用とゼロ確保バッチ処理

`BumpArena.reset` は保持中の全チャンクを解放せずにカーソルだけを先頭チャンクの先頭へ巻き戻し、`used` を `0` にリセットします。チャンク連結リストはそのまま再利用されるため、2 バッチ目以降の処理や `with_cap` で十分量を事前確保したバッチ処理では OS ヒープ確保回数が 0 回になります。

```tsuzuri project=bump_arena_reuse file=ReuseTest.tz
test "reset 後のバッチ反復は追加のヒープ確保を行わない" =
    let mut pool = BumpArena.empty()
    let source = new [ubyte](32, \i -> ((i * 7 + 3) % 251) as ubyte)
    // 初回バッチでチャンクをウォームアップする
    let mut expected = 0i64
    for i in 0i64 ..< 500i64 do
        let len = (i % 32) + 1
        let copied = BumpArena.copy_slice (ref source[0 ..< len]) (ref pool)
        expected = expected + (copied[0] as i64) + (copied[len - 1] as i64)
    BumpArena.reset (ref mut pool)
    Test.equal (ref 0) (ref (BumpArena.used (ref pool)))

    let start = Alloc.snapshot ()
    let mut total = 0i64
    for _batch in 0i64 ..< 10i64 do
        let mut batch_sum = 0i64
        for i in 0i64 ..< 500i64 do
            let len = (i % 32) + 1
            let copied = BumpArena.copy_slice (ref source[0 ..< len]) (ref pool)
            batch_sum = batch_sum + (copied[0] as i64) + (copied[len - 1] as i64)
        total = total + batch_sum
        BumpArena.reset (ref mut pool)
    let used = Alloc.since start
    Test.is_true (
        used.allocs == 0 && used.reallocs == 0 && used.frees == 0 && used.bytes == 0
        && total == expected * 10
    )
```

## `Arena` との違い

Tsuzuri の標準ライブラリには用途の異なる 2 種類のアリーナがあります。バッチ一時領域には `BumpArena`、個別削除や循環参照を伴うノードグラフには [`Arena<'a>`](./arena.md) を使い分けます。

| 観点 | `BumpArena` | [`Arena<'a>`](./arena.md) |
| --- | --- | --- |
| 主な用途 | リクエスト・バッチ・フレーム単位の異種一時スライス確保と一括リセット | グラフ・双方向リスト・AST などの相互参照・循環構造 |
| 格納できる要素型 | 同一アリーナ内に複数の**フラット `Copy` 型**を混在可能（`Drop`・借用不可） | 単一の型 `'a`（`string` や `Vec` 等の非 `Copy`・`Drop` 型も可） |
| 参照・アクセス方式 | リージョン `{r}` に束縛された直接参照 `ref {r} ['a]`・`ref {r} 'a` | 世代付きハンドル `Arena.Handle<'a>` 経由（`contains`・`get`・`at`） |
| 解放・再利用 | `BumpArena.reset` で $O(1)$ 一括巻き戻し（チャンク保持）、または `Drop` で全チャンク解放 | `Arena.remove` で個別 $O(1)$ スワップ削除とスロット再利用、または `Drop` で全要素解放 |
| スレッド安全性 | `Send` 可・非 `Sync` | `'a: Send` なら `Send`、`'a: Sync` なら `Sync` |

## 並行処理（`Send` / 非 `Sync`）

`BumpArena` の確保関数は共有借用 `ref BumpArena` から内部のカーソルを非原子的に更新するため、`BumpArena` は **`Send` 可・非 `Sync`** です。

- **所有権のムーブ（`Send`）**: 所有する `BumpArena` を 1 つの `tzroutine` へムーブして、そのルーチン内で専有利用できます。
- **共有借用の禁止（非 `Sync`）**: `Routine.scope`、`Parallel.for_each_chunk_with`、`Arc<BumpArena>`、あるいは `ref pool` を `tzroutine` に捕捉する形での複数スレッド間共有は、データ競合を防ぐためコンパイル時に `E1013` で拒否されます。

```tsuzuri run=6
let ch: Channel<i64> = Channel.make 1
let tx = Channel.share ch
let pool = BumpArena.with_cap 128
tzroutine {
    let nums = BumpArena.init_slice 4 (\i -> i) (ref pool)
    Channel.send tx (nums[0] + nums[1] + nums[2] + nums[3])
}
Maybe.or 0 (Channel.recv ch)
```

## API リファレンス（全 11 関数）

`std::BumpArena` モジュールの全 11 公開関数の一覧です（スライス要素数を $n$ とします）。

### 生成と状態取得・リセット

| 関数 | 型シグネチャ | 計算量 | 説明 |
| --- | --- | --- | --- |
| `BumpArena.empty` | `BumpArena`（`BumpArena.empty()` で呼び出し） | $O(1)$ | 空のバンプアリーナを生成する（初回確保までデータチャンク未確保） |
| `BumpArena.with_cap` | `own i64 -> BumpArena` | $O(1)$ | 指定バイト数の初期チャンクを事前確保したバンプアリーナを生成する（負数はトラップ） |
| `BumpArena.reset` | `ref mut BumpArena -> unit` | $O(1)$ | 確保済みチャンクを保持したままカーソルを先頭へ巻き戻し、`used` を `0` にする |
| `BumpArena.used` | `ref BumpArena -> i64` | $O(1)$ | 生成または直前の `reset` 以降に確保されたペイロードの総バイト数を返す |
| `BumpArena.cap` | `ref BumpArena -> i64` | $O(1)$ | 現在保持しているチャンクの使用可能容量の合計（バイト）を返す |

### 領域確保

| 関数 | 型シグネチャ | 計算量 | 説明 |
| --- | --- | --- | --- |
| `BumpArena.alloc_bytes` | `{r} :: own i64 -> ref {r} BumpArena -> ref {r} [ubyte]` | 償却 $O(1)$ | `count` バイトの 0 初期化バイトスライスを確保する（負数はトラップ、`0` は空スライス） |
| `BumpArena.alloc_records` | `{r} :: PlainBytes<'a> => own i64 -> ref {r} BumpArena -> ref mut {r} ['a..]` | 償却 $O(1)$ | `count` 個のアラインメント済み・0 初期化 `PlainBytes` 要素の排他スライスを確保する（負数・乗算オーバーフローはトラップ。同一 `ref arena` から切り出した複数スライスを同時に書き換え可能） |
| `BumpArena.copy_slice` | `{r} :: Copy<'a> => ref ['a] -> ref {r} BumpArena -> ref {r} ['a]` | $O(n)$ | フラット `Copy` 要素スライス `source` を複製し、`arena` のみに寿命を束縛したスライスを返す |
| `BumpArena.init_slice` | `{r} :: Copy<'a> => own i64 -> own (i64 -> 'a) -> ref {r} BumpArena -> ref {r} ['a]` | $O(n)$ | `count` 個のフラット `Copy` 要素を確保し、添字 `i` を `init i` で初期化する（負数はトラップ、`0` では `init` 未呼出） |
| `BumpArena.fill_slice` | `{r} :: Copy<'a> => own i64 -> own 'a -> ref {r} BumpArena -> ref {r} ['a]` | $O(n)$ | フラット `Copy` 値 `value` を `count` 個並べたスライスを確保する（負数はトラップ） |
| `BumpArena.alloc` | `{r} :: Copy<'a> => own 'a -> ref {r} BumpArena -> ref {r} 'a` | 償却 $O(1)$ | フラット `Copy` 値 1 個をアリーナへ配置し、共有参照を返す |

- `count == 0` の `alloc_bytes`・`init_slice`・`fill_slice` および空スライスに対する `copy_slice` は、空の `BumpArena` に対してデータチャンクを新たに確保しません。
- `BumpArena` がスコープを抜けて `Drop` されると、連結された全チャンクと状態ヘッダが一括解放されます。

## 効果・属性・制約

### 内部共有状態（`Effect::Rc`）と `pure def`

共有参照 `ref BumpArena` を受け取る 8 関数（`alloc_bytes`・`alloc_records`・`copy_slice`・`init_slice`・`fill_slice`・`alloc`・`used`・`cap`）は、共有借用経由で内部のカーソルや容量状態を変更・観測するため、効果解析では内部共有状態効果（`Effect::Rc`）が付与されます。`Effect::Rc` は `pure def` で禁止される効果に含まれるため、これらの呼び出しは `pure def` 内で `E1029` となります。また、`BumpArena` 自体がユーザー `Drop` を持つため、`pure def` 内で `BumpArena.empty()` や `BumpArena.with_cap` により値を保持することも `E1029` で拒否されます。

| 関数群 | `@no_alloc` | `@no_copy` | `@no_trap` | `pure def` | 備考 |
| --- | --- | --- | --- | --- | --- |
| `used`・`cap` | 可 | 可 | 可 | 不可（`E1029`） | `Effect::Rc` のみ |
| `reset` | 可 | 可 | 可 | 不可（`ref mut` 引数） | チャンク再利用のみで確保・トラップなし |
| `copy_slice`・`alloc` | 不可 | 可 | 可 | 不可（`E1029`） | `Effect::Rc` + チャンク拡張時に確保 |
| `alloc_bytes`・`alloc_records`・`fill_slice`・`init_slice` | 不可 | – | 不可 | 不可（`E1029`） | 負数カウント・乗算オーバーフローでトラップ（`init_slice` はコールバック効果も継承） |
| `empty`・`with_cap` | 不可 | – | 不可 | 不可（`E1029`） | 状態ブロック・チャンク確保および負数容量でトラップ |

なお、`BumpArena` はユーザー定義 `Drop` を実装しているため、`BumpArena` 操作を含む関数は保守的な停止性検査により `@terminates` の対象外となります（`E1031`）。

### オペークレコード・その他の制約

- **オペーク性（`E1022`）**: `BumpArena { state: 0 }` の直接構築、`pool.state` のフィールド参照、パターン分解、レコード更新構文 `{ pool with ... }`、および内部プリミティブ `BumpArena.__*` の直接呼び出しはいずれも `E1022` です。
- **ムーブ・捕捉・ABI・定数**: 非 `Copy` のためムーブ後の再利用は `E1012`、クロージャへの値捕捉は `E1005`、`export def` / `extern def` での使用は `E1008`、`const` 初期化は `E1026` となります。
- **コード生成と移植性**: チャンク内の確保はインライン展開されたアラインメント付きポインタ加算の高速経路を通り、容量不足時のみコールドな低速経路（`@tz.bump.alloc_slow`）を呼び出します。外部権限（capabilities）は不要で、全 5 ネイティブホストおよび WebAssembly の `-O0`・`-O3` で決定論的に同一の動作をします。

## 関連項目

- [Arena](./arena.md)
- [Rc と Arc](./rc.md)
- [ライフタイムとリージョン](../../ownership/lifetimes.md)
- [借用と参照](../../ownership/borrowing.md)
- [Drop とリソース解放](../../ownership/drop.md)
- [Alloc](../testing/alloc.md)
- [引数の順序](../conventions.md)
