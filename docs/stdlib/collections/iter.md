# Iter

`Iter` は、組み込み型クラス `Iterator<Self, Item>`（`Iterator.next :: ref mut Self -> Maybe<Item>`）に基づくスタック値イテレータの生成関数、バイト列・文字列のゼロコピー走査イテレータ、アダプタ、および終端消費関数を提供するオプトイン標準モジュールです。

クロージャ環境で生産者を型消去する [`Seq<'a>`](./seq.md) とは異なり、`Iter` の各イテレータは状態をスタック上の値レコードとしてインプレース保持し、コンパイル時の単相化（モノモーフィゼーション）によって具体型の `next` 関数への直接呼び出しループへ展開されます。そのため、ヒープアロケーション **0 回**・間接呼び出し **0 回**でパイプライン変換やテキスト分割・トークン走査を記述できます。`Iter` は名前を参照したプログラムにのみ読み込まれるオプトインの予約標準モジュール（`std/Iter.tz`）であり、同名のユーザーモジュールは `E1011` となります。

## 要点

- スタック値イテレータ生成関数 **9 関数**（ゼロ確保スライスビュー `windows`・`chunks` を含む）、バイト列・文字列のゼロコピー／ゼロアロケーション走査 **9 関数**、アダプタ **13 関数**、ステップ進行・終端消費・数値集計・収集 **16 関数**の計 **47 公開関数**と **30 個の具体イテレータ型**を提供します。
- 組み込みプロトコル `Iterator<Self, Item>`（メソッド `Iterator.next :: ref mut Self -> Maybe<Item>`）ではイテレータ型 `Self` が要素型 `Item` を一意に決定します。`dyn Iterator` による動的ディスパッチは行わず、記述するとコンパイル時に `E1028` となります。
- `for pattern in iter do body` は値渡しでイテレータを消費し（非 `Copy` 型は `break` 脱出時を含めループ終了時に 1 回だけ `Drop`）、`for pattern in ref mut iter do body` は呼び出し元のイテレータ状態をインプレースで進めるため `break` 後も残りの要素を読み進められます（共有参照 `ref Self` の反復は `E1005`）。
- 公開される全 30 個のイテレータレコード型はいずれもオペークであり、モジュール外からの直接構築・フィールドアクセス・レコード分解・レコード更新は `E1022` となります。
- 入力スライスや文字列を借用するイテレータ（`SliceIter`・`ByteLines`・`ByteSplitByte`・`ByteSplit`・`Utf8Split`・`Utf8Chars`・`Chars`・`LineRanges`・`SplitRanges`）は、各ステップの排他借用と元データの共有借用リージョン `{ r }` を分離しており、元データのスコープ外脱出（`E1013`）やイテレータ生存中の書き換え（`E1014`）を静的に防ぎつつ `@no_alloc` 関数内でも動作します。この分離は、アダプタ（`take`・`skip`・`step_by`・`enumerate`・`map`・`filter`・`filter_map`・`chain`・`zip`）を重ねたイテレータと、`Iter.next (ref mut it)` の呼び出しでも成り立つので、`Iter.last (Iter.take 3 (Iter.slice (ref xs)))` のようにアダプタの後ろで `last`・`find`・`nth`・`to_vec`・`to_array`・`collect_into`・参照を累積値に持つ `fold` を使えます。イテレータの型が具体型か、重複のない一意な総称 `Iterator` インスタンスへ解決される場合（制約付き総称インスタンスを含む）は、`Iterator.next (ref mut it)`、パイプライン `ref mut it |> Iterator.next`、`ref mut` パラメータへの連続呼び出し `Iterator.next it`、および `for` の要素でも成り立ちます。
- 自身の記憶域を貸し出す lending イテレータの要素は、アダプタを挟んでも次のステップへ持ち越せません（`E1014`・`E1013`）。型変数そのものをレシーバとする呼び出しなど、一意なインスタンスへ解決されないメソッド呼び出しでは、要素がイテレータの排他借用を持つものとして扱われるため、2 つの要素を同時に使う形や要素を外の変数へ持ち越す形は `E1014` です。この場合は `Iter.next (ref mut it)` と書くと受理されます（[ループ構文](../../expressions/loops.md#値型-iteratorself-item-とインプレース反復)）。
- 操作対象を受け取るすべての公開関数は[引数の順序](../conventions.md)に従い、対象のイテレータ・スライス・文字列・出力先 `Vec` を**最後の引数**に配置します。

## 基本的な使い方

生成関数とアダプタをパイプライン `|>` で連結し、`for ... in` ループや `Iter.fold`・`Iter.to_array` などの終端関数で消費します。アダプタ段では計算もヒープアロケーションも発生せず、終端で 1 要素ずつインプレースに状態が進みます。

```tsuzuri run=sum=100%20head=10%20next=20%20lines=alpha/beta
let sum =
    Iter.range 1 20
    |> Iter.filter (\x -> deref x % 2 == 0)
    |> Iter.map (\x -> x * 5)
    |> Iter.take 4
    |> Iter.fold (\acc x -> acc + x) 0

let mut it = Iter.range 10 50 |> Iter.step_by 10
let mut head = -1
for x in ref mut it do
    head = x
    break
let after_break = Iter.next (ref mut it) |> Maybe.or (-1)

let raw = "alpha\r\nbeta\n"B
let mut lines = u8""
for slice in Iter.lines_bytes (ref raw) do
    let part = Maybe.get (Utf8String.from_slice slice)
    lines = if lines.length == 0 then part else lines + u8"/" + part

$"sum={sum} head={head} next={after_break} lines={lines}"
```

## 引数の順序

[引数の順序](../conventions.md)の原則に従い、`Iter` の全関数は操作対象となるイテレータ・スライス・文字列・出力先コンテナを**最後の引数**に置きます。

- **単一イテレータのアダプタ・終端関数**: 個数・ステップ幅・インデックス・コールバック・初期アキュムレータが先に並び、対象の `iter` が最後です（例: `Iter.take count iter`、`Iter.step_by step iter`、`Iter.map transform iter`、`Iter.filter predicate iter`、`Iter.fold folder state iter`、`Iter.nth index iter`、`Iter.next (ref mut iter)`）。
- **2 つのイテレータを結合するアダプタ**: `Iter.chain first iter` と `Iter.zip first iter` は自然な左右順で先行・左辺の `first` を第 1 引数、後続・右辺の `iter` を最後の引数に取ります。
- **既存ベクタへの収集**: `Iter.collect_into iter (ref mut output)` は、読み取られる `iter` を先、書き換えられる出力先 `output: ref mut Vec<'a>` を最後の引数に置きます。借用を持つ要素（`Iter.slice` の要素 `ref 'a` など）も格納でき、その借用は `output` の所有者が保持するものとして扱われます。そのため、`output` を使い終わるまで元データを書き換えられず（`E1014`）、`output` が元データより長く生きることもできません（`E1013`）。
- **生成関数とデリミタ走査**: スライスビュー `Iter.windows size items`・`Iter.chunks size items` は幅 `size` が先で対象スライス `items` が最後です（`size <= 0` はトラップ）。デリミタ（区切り）を取る `Iter.split_byte sep bytes`・`Iter.split_bytes sep bytes`・`Iter.split_utf8 sep text`・`Iter.split_ranges sep text` はすべて区切り `sep` を第 1 引数、走査対象の `bytes` / `text` を最後の引数に置きます。また `Iter.repeat_n count value` は回数 `count` が先、`Iter.unfold step state` は遷移コールバック `step` が先で初期状態 `state` が最後、`Iter.range start finish` は半開区間 `[start, finish)` の境界順です（`Iter.empty()` は 0 引数生成関数です）。

```tsuzuri run=[12,%2024,%2036]
let mut out: Vec<i64> = Vec.with_cap 4
let evens =
    Iter.range 0 10
    |> Iter.skip 1
    |> Iter.filter (\n -> deref n % 2 == 0)
    |> Iter.map (\n -> n * 6)
    |> Iter.take 3
Iter.collect_into evens (ref mut out)
Vec.to_array out
```

## 組み込み `Iterator<Self, Item>` プロトコルと `for ... in`

### ユーザー定義イテレータと単相化制約

組み込みの 2 パラメータ型クラス `Iterator<Self, Item>` は、単一メソッド `Iterator.next :: ref mut Self -> Maybe<Item>` を持ちます。イテレータ型 `Self` が要素型 `Item` を一意に決定するため（重複する `Self` ヘッダや配列・`Vec`・`Seq` など組み込み反復対象型への実装は `E1016`）、ジェネリック関数や条件付きインスタンスでは `Iterator<'it, 'a> => ...`（または `@'it : Iterator<'a>`）と記述します。

`Iterator` は関連要素型と `ref mut Self` 引数を持つ静的単相化専用プロトコルであり、`dyn Iterator` のような動的ディスパッチ型は `E1028` として拒否されます。

### 値渡し反復と `ref mut` インプレース部分反復

- **`for pattern in iter do body`（値渡し）**: `iter` の所有権をスタック局所変数へ移動し、`Iterator.next` が `Maybe.None` を返すまで反復します。イテレータ型が `Drop` を持つ場合、`break` による途中脱出を含めループ終了時に 1 回だけ確実に解放されます。
- **`for pattern in ref mut iter do body`（排他借用渡し）**: 呼び出し元の可変変数 `iter` をインプレースで更新します。途中で `break` したあとも `iter` は未消費の残り状態を保持しているため、後続の `Iter.next (ref mut iter)` や別のループ・アダプタで続きを読むことができます。
- 共有参照 `ref Self` は状態を進められないため、`for x in ref iter` は `E1005` となります。また任意の `Iterator` は無限列も表現し得るため、`for ... in` は `while` と同様に `diverge` 効果を持ちます（アロケーションを行わないイテレータと本体であれば `@no_alloc` 関数内でそのまま使用できます）。

```tsuzuri run=custom=15%20first_two=10,20%20rest=[30,%2040]
record Counter { current: i64, finish: i64 }

instance Iterator<Counter, i64> {
    fn next self =
        if self.current > self.finish then Maybe.None
        else
            let v = self.current
            self.current = v + 1
            Maybe.Some v
}

def counter :: own i64 -> own i64 -> Counter
fn counter lo hi = Counter { current: lo, finish: hi }

@no_alloc
def sum_counter :: own i64 -> own i64 -> i64
fn sum_counter lo hi =
    let mut total = 0
    for n in counter lo hi do
        total += n
    total

let mut stepped = Iter.range 1 5 |> Iter.map (\x -> x * 10)
let mut picked: Vec<i64> = Vec.empty()
for v in ref mut stepped do
    Vec.push_mut v (ref mut picked)
    if Vec.len (ref picked) == 2 then break

let a = (Vec.as_slice (ref picked))[0]
let b = (Vec.as_slice (ref picked))[1]
let rest = Iter.to_array stepped
$"custom={sum_counter 1 5} first_two={a},{b} rest={rest}"
```

## 生成関数とゼロコピー文字列・バイト列走査

### スタック値イテレータ生成関数の概要

- **`Iter.empty()`**: 要素を 1 つも返さない空イテレータ `EmptyIter<'a>` を生成します（0 引数関数のため括弧を密着させます）。
- **`Iter.once value`** / **`Iter.repeat_n count value`**: `Copy<'a>` 要素を 1 回または `count` 回（`count <= 0` のときは 0 回）生成します。
- **`Iter.range start finish`**: 半開整数区間 `[start, finish)` を昇順に生成します（`start >= finish` のときは空）。
- **`Iter.slice (ref items)`**: スライス `ref { r } ['a]` の各要素への共有参照 `ref { r } 'a` を先頭から順に借用します。
- **`Iter.drain_back (ref mut values)`**: `Vec<'a>` の末尾から `Vec.pop_mut` で所有要素を逆順に 1 つずつ取り出します。途中で `break` した場合、未消費の前半要素は `values` 内にそのまま残ります（`DrainBack` は排他借用 `ref mut { r } Vec<'a>` を保持するため、汎用アダプタの型引数へ入れ子にせず `for ... in` または `Iter.next` で直接駆動します）。
- **`Iter.unfold step state`**: 初期状態 `state` をスタック上に保持し、各ステップで `step (ref mut state)` を呼び出してインプレース更新します。`Seq.unfold` と異なりヒープクロージャを作らないため、`Capture<'state>` 制約も不要です。

### バイト列・`utf8string`・`string` のゼロコピー走査（9 関数）

部分文字列や中間配列を一切アロケーションせず、元バッファの共有スライス `ref { r } [ubyte]`・文字スカラー・または半開オフセット区間 `(start, end)` を返します。

- **行走査（`lines_bytes`・`lines_utf8`・`lines_ranges`）**: `\n` および `\r\n` を行末デリミタとして除去し、非空入力の末尾にある最後の改行 1 つは無視します（空入力 `""` / `""B` からは 0 要素を返します）。`lines_bytes` と `lines_utf8` は `ref { r } [ubyte]`、`lines_ranges` は UTF-16 コード単位の `(start, end)` 区間を返します。
- **デリミタ分割（`split_byte`・`split_bytes`・`split_utf8`・`split_ranges`）**: 非空の `sep` に対しては空入力でも空セグメント 1 要素を返し、末尾が `sep` で終わる場合は末尾の空セグメントも返します。空デリミタ（`sep.length == 0`）を渡した場合は、空入力なら 0 要素、非空入力なら `split_bytes` は 1 バイト単位、`split_utf8` は 1 Unicode スカラー（UTF-8 文字境界）単位、`split_ranges` は 1 UTF-16 コード単位ずつの区間を返します。
- **文字走査（`chars_utf8`・`chars`）**: `chars_utf8` は `utf8string` から Unicode スカラー値 `utf8char` をデコードし、`chars` は UTF-16 `string` のコード単位 `char`（サロゲートペアは 2 要素）を順に返します。

```tsuzuri run=drain=c,b%20rem=1%20csv=3%20u8chars=5%20u16units=3%20spans=[(0,%202),%20(4,%207)]
let mut stack = Vec.of_array ["a", "b", "c"]
let mut drained = ""
let mut taken = 0
for item in Iter.drain_back (ref mut stack) do
    drained = if drained.length == 0 then item else drained + "," + item
    taken += 1
    if taken == 2 then break

let csv = "x,y,"B
let csv_parts = Iter.count (Iter.split_byte ','B (ref csv))
let u8_text = u8"héllo"
let u8_len = Iter.count (Iter.chars_utf8 (ref u8_text))
let emoji = "😀!"
let u16_len = Iter.count (Iter.chars (ref emoji))
let lines_src = "ab\r\ncde\n"
let spans = Iter.to_array (Iter.lines_ranges (ref lines_src))

$"drain={drained} rem={Vec.len (ref stack)} csv={csv_parts} u8chars={u8_len} u16units={u16_len} spans={spans}"
```

## アダプタ・終端消費とゼロアロケーション検証

- **`Iter.step_by step iter`**: 先頭要素（インデックス 0）を返したあと、`step` 個おきに要素を返します。`step <= 0` を渡すとアサーションによりトラップします。
- **`Iter.filter predicate iter`・`Iter.any`・`Iter.all`・`Iter.find`**: 要素を不要にコピー・移動しないよう、条件関数は共有参照 `ref 'a -> bool` を受け取ります。`any` は最初の `true`、`all` は最初の `false`、`find` は最初の一致で即座に短絡終了（ショートサーキット）します。
- **借用イテレータ・lending イテレータへの `filter`・`filter_map`**: `Iter.filter`・`Iter.filter_map` は見つけた要素を次のステップへ持ち越さないので、借用イテレータ（`Iter.slice` など）にも lending イテレータにも重ねられます。`Iter.slice` の要素は `ref 'a` なので、`Iter.filter` の条件関数は `ref (ref 'a)` を受け取り、要素の値を読むには `deref` を 2 回書きます。
- **`Iter.zip first iter`**: 左右を 1 要素ずつロックステップで進め、どちらかが `None` を返した時点で終了します（`first` が `Some` を返し `iter` が `None` を返した場合、そのステップの `first` 要素は消費済みになります）。
- **`Iter.nth index iter`**: 0 始まりの `index` 番目の要素を返し、`index < 0` のときは `iter` を 1 ステップも進めずに `Maybe.None` を返します。

次の例は、`Iter.slice` が返す借用イテレータに `filter`・`take`・`skip` を重ね、`count`・`last`・`to_vec`・`collect_into` で消費します。`last`・`to_vec` が返す要素と `collect_into` が格納する要素は、`xs` の要素への参照です。

```tsuzuri run=count=3%20last=3%20tail=2%20evens=6
let xs = [1, 2, 3, 4]
let count = Iter.count (Iter.filter (\v -> deref (deref v) > 1) (Iter.slice (ref xs)))
let last =
    match Iter.last (Iter.take 3 (Iter.slice (ref xs))) with
    | Maybe.Some v -> deref v
    | Maybe.None -> 0
let tail: Vec<ref i64> = Iter.to_vec (Iter.skip 2 (Iter.slice (ref xs)))

let mut evens: Vec<ref i64> = Vec.empty()
Iter.collect_into (Iter.filter (\v -> deref (deref v) % 2 == 0) (Iter.slice (ref xs))) (ref mut evens)
let picked = Vec.as_slice (ref evens)

$"count={count} last={last} tail={Vec.len (ref tail)} evens={deref picked[0] + deref picked[1]}"
```

### `@no_alloc` と `Alloc` によるゼロアロケーション検証

クロージャフィールドを持たない生成関数・走査・アダプタ（`range`・`slice`・`lines_bytes`・`split_byte`・`take`・`skip`・`step_by`・`enumerate`・`chain`・`zip` など）は静的に `@no_alloc` を満たします（`split_byte` は `Bytes.find_from` 経由で 16B SIMD スキャンを使用します）。また関数値を受け取る `unfold`・`map`・`filter`・`filter_map`・`fold` も、捕捉を持たないラムダや非エスケープのインラインコールバックを用いた全引数を渡す呼び出し（`|>` パイプライン形式を含む）では実行時のヒープアロケーション **0 回**で動作します。

```tsuzuri project=iter_zero_alloc file=ZeroAllocTest.tz
test "Iter の生成・ゼロコピー走査・アダプタ・終端集計はヒープ確保 0 回で動作する" =
    let payload = "10,20,30,40\r\n50,60\n"B
    let mut out: Vec<i64> = Vec.with_cap 8
    let start = Alloc.snapshot ()

    for line in Iter.lines_bytes (ref payload) do
        let parsed = Iter.filter_map (\field -> Bytes.parse_i64 field) (Iter.split_byte ','B line)
        let kept = Iter.filter (\n -> deref n >= 20) parsed
        Iter.collect_into kept (ref mut out)

    let unfolded = Iter.unfold (\s ->
        if deref s > 8 then Maybe.None
        else { let v = deref s; deref s = v * 2; Maybe.Some v }
    ) 1
    let mapped = Iter.map (\(idx, val) -> idx + val) (Iter.enumerate unfolded)
    let unfolded_sum = Iter.fold (\a b -> a + b) 0 mapped

    let used = Alloc.since start
    Test.is_true (
        used.allocs == 0 && used.reallocs == 0 && used.frees == 0 && used.bytes == 0
        && Vec.len (ref out) == 5
        && unfolded_sum == (0 + 1) + (1 + 2) + (2 + 4) + (3 + 8)
    )
```

## 具体イテレータ型一覧（全 30 型）

すべてのレコード型はオペーク（モジュール外からの構築・フィールド参照は `E1022`）であり、`Iterator<Self, Item>` を実装します。

| 型 | 対応する `Item` 型 | 主な生成関数 | 概要 |
| --- | --- | --- | --- |
| `Iter.EmptyIter<'a>` | `'a` | `Iter.empty` | 要素を持たない空イテレータ |
| `Iter.OnceIter<'a>` | `'a`（`Copy<'a>`） | `Iter.once` | 単一要素を 1 回だけ返すイテレータ |
| `Iter.RepeatN<'a>` | `'a`（`Copy<'a>`） | `Iter.repeat_n` | 同じ `Copy` 値を指定回数返すイテレータ |
| `Iter.RangeIter` | `i64` | `Iter.range` | 半開区間 `[start, finish)` の整数イテレータ |
| `Iter.SliceIter<'a> { r }` | `ref { r } 'a` | `Iter.slice` | スライス要素を先頭から共有借用するイテレータ |
| `Iter.Windows<'a> { r }` | `ref { r } ['a]` | `Iter.windows` | 幅 `size` のスライディングウィンドウ共有スライスイテレータ（ゼロ確保） |
| `Iter.Chunks<'a> { r }` | `ref { r } ['a]` | `Iter.chunks` | 最大幅 `size` の非重複チャンク共有スライスイテレータ（ゼロ確保） |
| `Iter.DrainBack<'a> { r }` | `'a` | `Iter.drain_back` | `Vec<'a>` 末尾から要素を逆順にポップするイテレータ |
| `Iter.Unfold<'state, 'a>` | `'a` | `Iter.unfold` | `ref mut 'state` をインプレース更新する状態遷移イテレータ |
| `Iter.ByteLines { r }` | `ref { r } [ubyte]` | `Iter.lines_bytes`, `Iter.lines_utf8` | `\n` / `\r\n` 区切りのゼロコピー行スライスイテレータ |
| `Iter.ByteSplitByte { r }` | `ref { r } [ubyte]` | `Iter.split_byte` | 単一バイト `ubyte` 区切りのゼロコピースライスイテレータ |
| `Iter.ByteSplit { r }` | `ref { r } [ubyte]` | `Iter.split_bytes` | バイトスライス区切りのゼロコピースライスイテレータ |
| `Iter.Utf8Split { r }` | `ref { r } [ubyte]` | `Iter.split_utf8` | `utf8string` 区切りのゼロコピー UTF-8 バイトスライスイテレータ |
| `Iter.Utf8Chars { r }` | `utf8char` | `Iter.chars_utf8` | `utf8string` の Unicode スカラーイテレータ |
| `Iter.Chars { r }` | `char` | `Iter.chars` | `string` の UTF-16 コード単位イテレータ |
| `Iter.LineRanges { r }` | `(i64 * i64)` | `Iter.lines_ranges` | `string` の各行の UTF-16 半開区間イテレータ |
| `Iter.SplitRanges { r }` | `(i64 * i64)` | `Iter.split_ranges` | `string` を `sep` で分割した UTF-16 半開区間イテレータ |
| `Iter.Take<'it>` | `'a` | `Iter.take` | 先頭 `count` 要素で打ち切るアダプタ |
| `Iter.Skip<'it>` | `'a` | `Iter.skip` | 先頭 `count` 要素を読み飛ばすアダプタ |
| `Iter.StepBy<'it>` | `'a` | `Iter.step_by` | 先頭および以後 `step` 個おきの要素を返すアダプタ |
| `Iter.Enumerate<'it>` | `(i64 * 'a)` | `Iter.enumerate` | 0 始まりインデックスとの組 `(index, item)` を返すアダプタ |
| `Iter.MapIter<'it, 'a, 'b>` | `'b` | `Iter.map` | 各要素に関数を遅延適用するアダプタ |
| `Iter.Filter<'it, 'a>` | `'a` | `Iter.filter` | 共有参照の条件関数を満たす要素のみを通過させるアダプタ |
| `Iter.FilterMap<'it, 'a, 'b>` | `'b` | `Iter.filter_map` | `Maybe.Some` を返した変換結果のみを通過させるアダプタ |
| `Iter.Chain<'first, 'it>` | `'a` | `Iter.chain` | 2 つの同要素型イテレータを直列連結するアダプタ |
| `Iter.Zip<'first, 'it>` | `('a * 'b)` | `Iter.zip` | 2 つのイテレータをロックステップで組にするアダプタ |
| `Iter.TakeWhile<'it, 'a>` | `'a` | `Iter.take_while` | 条件関数が真の間のみ要素を返し、最初の偽で終了するアダプタ |
| `Iter.SkipWhile<'it, 'a>` | `'a` | `Iter.skip_while` | 先頭の条件を満たす連続要素を読み飛ばして残りを返すアダプタ |
| `Iter.FlatMap<'it, 'a, 'inner>` | `'b` | `Iter.flat_map` | 各要素から生成した内側イテレータを平坦化して順次返すアダプタ |
| `Iter.Scan<'it, 'state, 'a>` | `'state` | `Iter.scan` | 累積状態を更新しながら各ステップの中間状態を返すアダプタ |

## 公開関数一覧（全 47 関数）

### スタック値イテレータ生成関数（9 関数）

| 関数 | 型シグネチャ | 計算量 | 説明 |
| --- | --- | --- | --- |
| `Iter.empty` | `EmptyIter<'a>` | $O(1)$ | 要素を持たない空イテレータを返す（`Iter.empty()` で呼び出す） |
| `Iter.once` | `Copy<'a> => own 'a -> OnceIter<'a>` | $O(1)$ | 単一の `Copy` 値 `value` を 1 回だけ返すイテレータを作る |
| `Iter.repeat_n` | `Copy<'a> => own i64 -> own 'a -> RepeatN<'a>` | 生成 $O(1)$ | `value` を `count` 回返すイテレータを作る（`count <= 0` は 0 回） |
| `Iter.range` | `own i64 -> own i64 -> RangeIter` | 生成 $O(1)$ | 半開整数区間 `[start, finish)` を昇順に返す `pure` イテレータを作る |
| `Iter.slice` | `{ r } :: ref { r } ['a] -> SliceIter<'a> { r }` | 生成 $O(1)$ | スライス `items` の各要素を順に共有借用するイテレータを作る |
| `Iter.windows` | `{ r } :: own i64 -> ref { r } ['a] -> Windows<'a> { r }` | 生成 $O(1)$ | 幅 `size` のスライディングウィンドウ共有スライス `ref { r } ['a]` をゼロ確保で順に返す（`size <= 0` はトラップ、`pure`） |
| `Iter.chunks` | `{ r } :: own i64 -> ref { r } ['a] -> Chunks<'a> { r }` | 生成 $O(1)$ | 最大幅 `size` の非重複チャンク共有スライス `ref { r } ['a]` をゼロ確保で順に返す（`size <= 0` はトラップ、`pure`） |
| `Iter.drain_back` | `{ r } :: ref mut { r } Vec<'a> -> DrainBack<'a> { r }` | 1 要素 $O(1)$ | `values` の末尾から `Vec.pop_mut` で所有要素を逆順に取り出すイテレータを作る |
| `Iter.unfold` | `own (ref mut 'state -> Maybe<'a>) -> own 'state -> Unfold<'state, 'a>` | 生成 $O(1)$ | `state` を `step` でインプレース更新しながら要素を生成するイテレータを作る |

### バイト列・文字列のゼロコピー走査（9 関数）

| 関数 | 型シグネチャ | 計算量 | 説明 |
| --- | --- | --- | --- |
| `Iter.lines_bytes` | `{ r } :: ref { r } [ubyte] -> ByteLines { r }` | 全走査 $O(n)$ | `bytes` の各行（`\n` / `\r\n` 除去、末尾改行無視）のバイトスライスを返す（`pure`） |
| `Iter.split_byte` | `{ r } :: own ubyte -> ref { r } [ubyte] -> ByteSplitByte { r }` | 全走査 $O(n)$ | 単一バイト `sep` で区切られた `bytes` の部分スライスを順に返す（`pure`） |
| `Iter.split_bytes` | `{ r } :: ref { r } [ubyte] -> ref { r } [ubyte] -> ByteSplit { r }` | 全走査 $O(n \cdot m)$ / SIMD | バイトスライス `sep` で区切られた `bytes` の部分スライスを順に返す（`pure`） |
| `Iter.lines_utf8` | `{ r } :: ref { r } utf8string -> ByteLines { r }` | 全走査 $O(n)$ | `utf8string` の各行（`\n` / `\r\n` 除去）の UTF-8 バイトスライスを返す（`pure`） |
| `Iter.split_utf8` | `{ r } :: ref { r } utf8string -> ref { r } utf8string -> Utf8Split { r }` | 全走査 $O(n)$ | `sep` で区切られた `utf8string` の各 UTF-8 バイトスライスを返す（`pure`） |
| `Iter.chars_utf8` | `{ r } :: ref { r } utf8string -> Utf8Chars { r }` | 全走査 $O(n)$ | `utf8string` の Unicode スカラー（`utf8char`）を順にデコードする（`pure`） |
| `Iter.chars` | `{ r } :: ref { r } string -> Chars { r }` | 全走査 $O(n)$ | `string` の UTF-16 コード単位（`char`）を順に返す（`pure`） |
| `Iter.lines_ranges` | `{ r } :: ref { r } string -> LineRanges { r }` | 全走査 $O(n)$ | `string` の各行の UTF-16 半開区間 `(start, end)` を順に返す（`pure`） |
| `Iter.split_ranges` | `{ r } :: ref { r } string -> ref { r } string -> SplitRanges { r }` | 全走査 $O(n)$ | `sep` で区切られた `string` の UTF-16 半開区間 `(start, end)` を順に返す（`pure`） |

### アダプタ（13 関数）

| 関数 | 型シグネチャ | 計算量 | 説明 |
| --- | --- | --- | --- |
| `Iter.take` | `Iterator<'it, 'a> => own i64 -> own 'it -> Take<'it>` | 生成 $O(1)$ | 最大で先頭 `count` 個の要素のみを返すアダプタ（`count <= 0` は 0 個） |
| `Iter.skip` | `Iterator<'it, 'a> => own i64 -> own 'it -> Skip<'it>` | 生成 $O(1)$ | 先頭 `count` 個の要素を読み飛ばして残りを返すアダプタ（`count <= 0` は 0 個） |
| `Iter.step_by` | `Iterator<'it, 'a> => own i64 -> own 'it -> StepBy<'it>` | 生成 $O(1)$ | 先頭要素と以後 `step` 個ごとの要素を返すアダプタ（`step <= 0` はトラップ） |
| `Iter.enumerate` | `Iterator<'it, 'a> => own 'it -> Enumerate<'it>` | 生成 $O(1)$ | 各要素に 0 始まりの連番を付けた `(index, item)` を返すアダプタ |
| `Iter.map` | `Iterator<'it, 'a> => own ('a -> 'b) -> own 'it -> MapIter<'it, 'a, 'b>` | 生成 $O(1)$ | 各要素に `transform` を遅延適用するアダプタ |
| `Iter.filter` | `Iterator<'it, 'a> => own (ref 'a -> bool) -> own 'it -> Filter<'it, 'a>` | 生成 $O(1)$ | `predicate (ref item)` が `true` の要素のみを通過させるアダプタ |
| `Iter.filter_map` | `Iterator<'it, 'a> => own ('a -> Maybe<'b>) -> own 'it -> FilterMap<'it, 'a, 'b>` | 生成 $O(1)$ | `transform` が `Maybe.Some out` を返した要素のみを取り出すアダプタ |
| `Iter.chain` | `(Iterator<'first, 'a>, Iterator<'it, 'a>) => own 'first -> own 'it -> Chain<'first, 'it>` | 生成 $O(1)$ | `first` の全要素に続けて `iter` の全要素を返すアダプタ |
| `Iter.zip` | `(Iterator<'first, 'a>, Iterator<'it, 'b>) => own 'first -> own 'it -> Zip<'first, 'it>` | 生成 $O(1)$ | `first` と `iter` の要素を組にし、片方が終了した時点で停止するアダプタ |
| `Iter.take_while` | `Iterator<'it, 'a> => own (ref 'a -> bool) -> own 'it -> TakeWhile<'it, 'a>` | 生成 $O(1)$ | `predicate (ref item)` が `true` を返す間のみ要素を通過させ、最初の `false` で停止するアダプタ |
| `Iter.skip_while` | `Iterator<'it, 'a> => own (ref 'a -> bool) -> own 'it -> SkipWhile<'it, 'a>` | 生成 $O(1)$ | 先頭から `predicate (ref item)` が `true` の要素を読み飛ばし、残りの全要素を返すアダプタ |
| `Iter.flat_map` | `(Iterator<'it, 'a>, Iterator<'inner, 'b>) => own ('a -> 'inner) -> own 'it -> FlatMap<'it, 'a, 'inner>` | 生成 $O(1)$ | 各要素を `transform` で内側イテレータへ変換して平坦化するアダプタ |
| `Iter.scan` | `(Iterator<'it, 'a>, Copy<'state>) => own ('state -> 'a -> 'state) -> own 'state -> own 'it -> Scan<'it, 'state, 'a>` | 生成 $O(1)$ | 初期値 `state` を各要素で更新しながら中間状態を順次返すアダプタ |

### ステップ進行・終端消費・数値集計・収集（16 関数）

| 関数 | 型シグネチャ | 計算量 | 説明 |
| --- | --- | --- | --- |
| `Iter.next` | `Iterator<'it, 'a> => ref mut 'it -> Maybe<'a>` | 1 ステップ分 | `iter` を 1 ステップ進めて次の要素または `Maybe.None` を返す |
| `Iter.count` | `Iterator<'it, 'a> => own 'it -> i64` | $O(n)$ | `iter` を終端まで消費して要素総数を返す |
| `Iter.fold` | `Iterator<'it, 'a> => own ('acc -> 'a -> 'acc) -> own 'acc -> own 'it -> 'acc` | $O(n)$ | 初期値 `state` から左畳み込みで全要素を集約する |
| `Iter.each` | `Iterator<'it, 'a> => own ('a -> unit) -> own 'it -> unit` | $O(n)$ | 各要素に対して順にコールバック `action` を実行する |
| `Iter.any` | `Iterator<'it, 'a> => own (ref 'a -> bool) -> own 'it -> bool` | 最悪 $O(n)$ | いずれかの要素が `predicate` を満たせば即座に `true` で短絡終了する |
| `Iter.all` | `Iterator<'it, 'a> => own (ref 'a -> bool) -> own 'it -> bool` | 最悪 $O(n)$ | すべての要素が `predicate` を満たすか判定する（最初の `false` で短絡終了） |
| `Iter.find` | `Iterator<'it, 'a> => own (ref 'a -> bool) -> own 'it -> Maybe<'a>` | 最悪 $O(n)$ | `predicate` を満たす最初の要素を返し、残りの走査を打ち切る |
| `Iter.nth` | `Iterator<'it, 'a> => own i64 -> own 'it -> Maybe<'a>` | $O(\text{index})$ | 0 始まりの `index` 番目の要素を返す（`index < 0` または要素不足は `Maybe.None`） |
| `Iter.last` | `Iterator<'it, 'a> => own 'it -> Maybe<'a>` | $O(n)$ | `iter` を終端まで消費して最後の要素を返す（空なら `Maybe.None`） |
| `Iter.sum` | `(Iterator<'it, 'a>, Numeric<'a>) => own 'it -> 'a` | $O(n)$ | 全要素の総和を返す（空は `0`、整数は 2 の補数ラップアラウンド） |
| `Iter.min` | `(Iterator<'it, 'a>, Ord<'a>) => own 'it -> Maybe<'a>` | $O(n)$ | 最小要素を `Some` で返す（同値は先頭優先、空は `None`） |
| `Iter.max` | `(Iterator<'it, 'a>, Ord<'a>) => own 'it -> Maybe<'a>` | $O(n)$ | 最大要素を `Some` で返す（同値は先頭優先、空は `None`） |
| `Iter.reduce` | `Iterator<'it, 'a> => own ('a -> 'a -> 'a) -> own 'it -> Maybe<'a>` | $O(n)$ | 先頭要素を初期値として左畳み込みし `Some` で返す（空は `None`） |
| `Iter.collect_into` | `Iterator<'it, 'a> => own 'it -> ref mut Vec<'a> -> unit` | $O(n)$ | `output` の既存容量を再利用して `iter` の全要素を末尾へ追記する（借用を持つ要素も格納でき、その借用は `output` の所有者が保持する） |
| `Iter.to_vec` | `Iterator<'it, 'a> => own 'it -> Vec<'a>` | $O(n)$ | 全要素を格納した新しい `Vec<'a>` を返す |
| `Iter.to_array` | `Iterator<'it, 'a> => own 'it -> ['a]` | $O(n)$ | 全要素を格納した所有配列 `['a]` を返す |

## 関連項目

- [Seq](./seq.md)
- [Array](./array.md)
- [Vec](./vec.md)
- [Bytes](../encoding/bytes.md)
- [String](../text/string.md)
- [Utf8String](../text/utf8string.md)
- [Regex](../text/regex.md)
- [Alloc](../testing/alloc.md)
- [ループ構文（`for` / `while`）](../../expressions/loops.md)
- [引数の順序](../conventions.md)
