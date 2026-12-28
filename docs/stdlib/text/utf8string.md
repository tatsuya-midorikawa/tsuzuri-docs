# Utf8String

`Utf8String` は、常に妥当な UTF-8 バイト列であることが型レベルで保証された組み込み型 `utf8string` の検索・切り出し・連結・変換を提供する標準モジュールです。長さと添字の単位はバイトであり、関数名と引数順序は[`String`](string.md)と揃えられていますが、スライス境界の検証や空パターン分割では Unicode スカラー値の境界が守られます。

`string` と `utf8string` の選択指針は[文字列](../../syntax/strings.md)、両者を共通の関数名で扱う型クラスは[`Text`](text.md)を参照してください。

## 要点

- 対象文字列を受け取る引数はすべて `ref utf8string`（共有借用）で末尾に置かれ、検索パターンや区切り文字列が先頭引数となります。
- `slice` と `sub` は範囲検査に加え、始点と終点がともに Unicode スカラー境界上になければ（長さ 0 の空区間であっても）`Maybe.None` を返します。
- 空文字列 `u8""` を区切り・パターンとした `split` と `replace` は、バイト単位ではなく Unicode スカラー境界ごとに分割・挿入を行います。
- `from_bytes` は不正な UTF-8 シーケンスを検出すると入力バッファを解放して `None` を返すため、構築済みの `utf8string` が不正なバイト列を保持することはありません。
- `as_bytes` は文字列のバイト列を複製せずに共有スライス `ref [ubyte]` として貸し、逆方向の `try_borrow`・`validate`・`decode_step` は検証済みの `[ubyte]` を 16 バイトのスライスディスクリプタ `ref utf8string` としてヒープ確保・コピーなしで借用返却します。
- 64-bit ターゲット（全ネイティブホストおよび `wasm64`）では、長さ `0`〜`15` バイトの所有 `utf8string` は 16 バイトのディスクリプタ内にインライン SSO（Small String Optimization）として格納されるため、ヒープ確保および解放が発生しません（`wasm32` はヒープ表現を維持します）。共有参照 `ref utf8string` は常に非タグ付き 16 バイトディスクリプタ `{ ptr, i64 }` として渡されるため、既存の借用・スライス操作のコストは増えません。
- `valid_up_to` と `validate`（`Utf8String.Error { valid_up_to, error_len }`）は先頭からの最長整形式境界とチャンク末尾の途中切断（`None`）か確定不正列（`Some (1..=3)`）かを特定し、`from_slice_lossy` および 4 バイト値型ストリーミングデコーダ（`StreamDecoder`・`decode_step`・`push_lossy`・`finish_lossy`）は Unicode 標準 §3.9 D93b に従って不正部分を `U+FFFD` へ置換します。
- 整形式 UTF-8 が型レベルで保証された `utf8string` から `string` への変換（`String.from_utf8`・`str` 等）は、構造の再検証を省略する高速単一パスデコーダで動作します。
- 複製関数は `Utf8String.clone` です（`string` の `strdup` とは異なりモジュール修飾が付きます）。

## 引数の順序

[標準ライブラリの設計規約](../conventions.md)に従い、操作対象の `utf8string`・配列・デコーダ、および書き込み先のバッファは常に最後の引数です。オフセット・バイト数・フラグはその前に配置されるため、パイプライン `|>` や関数合成 `>>` をそのまま利用できます。

- `Utf8String.find needle text` / `Utf8String.split separator text`
- `Utf8String.slice first last text` / `Utf8String.sub first count text`
- `Utf8String.replace needle replacement text` / `Utf8String.repeat count text`
- `Utf8String.as_bytes text` / `Utf8String.is_valid bytes` / `Utf8String.valid_up_to bytes` / `Utf8String.try_borrow bytes` / `Utf8String.validate bytes` / `Utf8String.from_slice bytes` / `Utf8String.from_slice_lossy bytes`
- `Utf8String.has_pending decoder` / `Utf8String.decode_step eof chunk decoder`（変換対象の `decoder` が最後）
- `Utf8String.push_lossy state chunk output` / `Utf8String.finish_lossy decoder output`（書き込み先の `output: ref mut Vec<ubyte>` が最後）

```tsuzuri run=letter%3D%E3%81%84%20twice%3D%E3%81%84%E3%81%84%20bytes%3D6
let middle = Utf8String.sub 3 3 >> Maybe.or u8""
let letter = u8"あいう" |> middle
let twice = letter |> Utf8String.repeat 2
$"letter={letter} twice={twice} bytes={Utf8String.len (ref twice)}"
```

## 長さ・要素取得・走査

| 関数 | シグネチャ | 失敗 | 計算量 | 説明 |
| --- | --- | --- | --- | --- |
| `Utf8String.len` | `ref utf8string -> i64` | なし | $O(1)$ | UTF-8 バイト数を返す（`.length` と等価） |
| `Utf8String.count_chars` | `ref utf8string -> i64` | なし | $O(n)$ | 先頭から走査して Unicode スカラー値の個数を返す |
| `Utf8String.chars` | `ref utf8string -> [utf8char]` | なし | $O(n)$ | 全スカラー値を順に格納した配列を返す |
| `Utf8String.decode_at` | `i64 -> ref utf8string -> (utf8char * i64)` | 非境界・範囲外でトラップ | $O(1)$ | 指定バイト位置のスカラー値と次スカラーの開始バイト位置を返す |

`decode_at` に負の位置、範囲外の位置、またはマルチバイト文字の後続バイト（continuation byte: 上位 2 ビットが `10`）のオフセットを渡すとトラップします。先頭 `0` から返却された次オフセットを順に辿る限り、常に妥当なスカラー境界上に留まります。

```tsuzuri run=mid%3Dnone%20parts%3D%5Bu8%22%E3%81%82%22%5D%20decoded%3D12354%403%20count%3D1
let bytes = u8"あ"
let mid_text = match Utf8String.slice 1 3 (ref bytes) with
    | Some _ -> "some"
    | None -> "none"
let parts = Utf8String.split u8"" bytes
let decoded = match Utf8String.decode_at 0 (ref bytes) with
    | (value, next) -> str (Utf8Char.to_u32 value) + "@" + str next
$"mid={mid_text} parts={parts} decoded={decoded} count={Utf8String.count_chars bytes}"
```

直接添字 `bytes[index]` および `for byte in bytes` が返す要素型は `utf8char` ではなく 1 バイトの `ubyte` です。末尾バイトは `bytes[^0]` で参照でき、負の整数リテラル添字 `bytes[-1]` には警告 `W1014` が出力されます。

## 検索と比較

空パターン `u8""` の扱いは `String` と同一であり、`find u8"" text` は `Some 0`、`rfind u8"" text` は `Some text.length`、`contains`・`has_pfx`・`has_sfx` は `true` を返します。

`find`・`rfind`・`contains`・`split`・`replace` は、文字列のバイト列を [Bytes](../encoding/bytes.md) の `Bytes.find_sub`・`Bytes.rfind_sub` で検索します。`needle` の先頭と末尾のバイトをベクトルで走査してから Two-Way 法で照合するので、`"aaaa…ab"` のような周期的な入力でも最悪 $O(n + m)$ 時間です（`n` は `text`、`m` は `needle` のバイト数）。`split` と `replace` は、前の一致の終わりから次の一致を検索します。整形式の UTF-8 では、整形式の `needle` の一致は必ずスカラー境界で始まってスカラー境界で終わるので、結果のオフセットは 1 バイトずつ比較する探索と同じです。`find`・`rfind`・`contains` は確保・複製・トラップをしないので、`@no_alloc`・`@no_copy`・`@no_trap` を指定した関数と `pure def` から呼べます。

| 関数 | シグネチャ | 失敗 | 計算量 | 説明 |
| --- | --- | --- | --- | --- |
| `Utf8String.find` | `ref utf8string -> ref utf8string -> Maybe<i64>` | 一致なしで `None` | $O(n + m)$ | 先頭から検索し、最初の一致のバイトオフセットを返す |
| `Utf8String.rfind` | `ref utf8string -> ref utf8string -> Maybe<i64>` | 一致なしで `None` | $O(n + m)$ | 末尾から検索し、最後の一致のバイトオフセットを返す |
| `Utf8String.contains` | `ref utf8string -> ref utf8string -> bool` | なし | $O(n + m)$ | `needle` が `text` に含まれるかを判定 |
| `Utf8String.has_pfx` | `ref utf8string -> ref utf8string -> bool` | なし | $O(m)$ | `text` が `prefix` で始まるかを判定 |
| `Utf8String.has_sfx` | `ref utf8string -> ref utf8string -> bool` | なし | $O(m)$ | `text` が `suffix` で終わるかを判定 |
| `Utf8String.compare` | `ref utf8string -> ref utf8string -> i64` | なし | $O(\min(n, m))$ | 符号なしバイト順（Unicode スカラー順と一致）で `-1`・`0`・`1` を返す |

UTF-8 の符号なしバイト辞書順は Unicode コードポイント順と完全に一致します（補助平面文字と `U+FFFD` などの順序が逆転しうる UTF-16 コード単位順との相違点です）。

## 部分文字列の切り出し

`utf8string` には配列スライス構文（`ref xs[a ..< b]`）は適用できないため、`Utf8String.slice` または `Utf8String.sub` を用います（複製せずにバイト単位で区間を参照するだけなら、`Utf8String.as_bytes` で借りたスライスにスライス構文を使えます）。`slice first last text` は半開区間 `[first, last)` を表します。

| 関数 | シグネチャ | 失敗 | 計算量 | 説明 |
| --- | --- | --- | --- | --- |
| `Utf8String.slice` | `i64 -> i64 -> ref utf8string -> Maybe<utf8string>` | 不正範囲・非境界で `None` | $O(k)$ | バイト区間 `[first, last)` を新しい `utf8string` として切り出す |
| `Utf8String.sub` | `i64 -> i64 -> ref utf8string -> Maybe<utf8string>` | 不正範囲・非境界で `None` | $O(k)$ | `first` から `count` バイトを切り出す |

負のオフセット、`last < first`、範囲外、加算オーバーフローに加え、`first` または `last` がマルチバイト文字の途中バイトを指している場合は（たとえ `first == last` の空区間であっても）安全に `None` を返します。

`slice`・`sub` と、後述の `split`・`trim` 系・`join`・`concat`・`replace`・`repeat`・`lower`・`upper` は、入力が整形式であることと文字境界の確認から結果も整形式と分かるため、区間をまとめて複製（`memcpy`）して結果を作り、UTF-8 の再検証は行いません。

## 分割・連結・置換・反復

| 関数 | シグネチャ | 失敗 | 計算量 | 説明 |
| --- | --- | --- | --- | --- |
| `Utf8String.concat` | `ref [utf8string] -> utf8string` | 長さ上限超過でトラップ | $O(n + k)$ | 区切りなしで配列要素を連結（空配列は `u8""`） |
| `Utf8String.join` | `ref utf8string -> ref [utf8string] -> utf8string` | 長さ上限超過でトラップ | $O(n + k)$ | `separator` を挟んで配列要素を連結（空配列は `u8""`） |
| `Utf8String.split` | `ref utf8string -> ref utf8string -> [utf8string]` | なし | $O(n + m + k)$ | `separator` の出現箇所ごとに分割した配列を返す |
| `Utf8String.replace` | `ref utf8string -> ref utf8string -> ref utf8string -> utf8string` | 長さ上限超過でトラップ | $O(n + m + k)$ | 左から重ならない `needle` を `replacement` に置換 |
| `Utf8String.repeat` | `i64 -> ref utf8string -> utf8string` | 負数・上限超過でトラップ | $O(k)$ | `text` を `count` 回繰り返した文字列を返す（`0` 回は `u8""`） |

非空の `separator` や `needle` は妥当な UTF-8 同士の比較となるため、バイト列の一致位置は自動的にスカラー境界となります。一方、空の `u8""` を渡した `split` は各スカラーを 1 文字ずつの `utf8string` に分割し、`replace` は各スカラー境界と両端（空文字列に対しては 1 回のみ）に `replacement` を挿入します。結果バイト長は確保前に `i64` の上限に対して検査され、溢れる場合はトラップします。

## 空白除去と ASCII 大小文字変換

| 関数 | シグネチャ | 失敗 | 計算量 | 説明 |
| --- | --- | --- | --- | --- |
| `Utf8String.trim` | `ref utf8string -> utf8string` | なし | $O(n)$ | 先頭および末尾の ASCII 空白バイトを除去 |
| `Utf8String.trim_start` | `ref utf8string -> utf8string` | なし | $O(n)$ | 先頭の ASCII 空白バイトを除去 |
| `Utf8String.trim_end` | `ref utf8string -> utf8string` | なし | $O(n)$ | 末尾の ASCII 空白バイトを除去 |
| `Utf8String.lower` | `ref utf8string -> utf8string` | なし | $O(n)$ | ASCII 英大文字 `'A'`〜`'Z'` を小文字に変換 |
| `Utf8String.upper` | `ref utf8string -> utf8string` | なし | $O(n)$ | ASCII 英小文字 `'a'`〜`'z'` を大文字に変換 |

対象となる空白はバイト値 `9`〜`13` と `32` のみです。UTF-8 の自己同期性により、ASCII 範囲（`0x00`〜`0x7F`）のバイト操作がマルチバイト文字の後続バイト（`0x80`〜`0xBF`）を誤って書き換えることはありません。Unicode 全域の大小文字変換や正規化には[`Unicode`](unicode.md)の `_utf8` 系関数を使用します。

## バイト列のゼロコピー借用・エラー位置検証・Lossy 置換

```text
record Error { valid_up_to: i64, error_len: Maybe<i64> } // Copy、Eq、Display
```

`Utf8String.Error` は不正または未完了の UTF-8 バイト列の詳細を表します。`valid_up_to` は先頭からの最長整形式 UTF-8 プレフィックスのバイトオフセット（`0 <= valid_up_to < bytes.length`）であり、`error_len` は残りの `bytes[valid_up_to..]`（1〜3 バイト）が有効なマルチバイト文字の先頭プレフィックスのまま入力末尾で途切れている場合に `Maybe.None`、後続バイトによらず不正が確定している極大部分列（Unicode 標準 §3.9 D93b の maximal subpart）である場合に `Maybe.Some len`（`1 <= len <= 3`）となります。

| 関数 | シグネチャ | 所有権 | 失敗 | 計算量 | 説明 |
| --- | --- | --- | --- | --- | --- |
| `Utf8String.as_bytes` | `ref utf8string -> ref [ubyte]` | 共有借用（結果は元の文字列を借用） | なし | $O(1)$ | 同じバッファ・同じ長さの共有スライスを返す。確保・複製なし |
| `Utf8String.is_valid` | `ref [ubyte] -> bool` | 共有借用 | なし | $O(n)$ | 整形式 UTF-8 なら `true`。確保なし |
| `Utf8String.valid_up_to` | `ref [ubyte] -> i64` | 共有借用 | なし | $O(n)$ | 先頭からの最長整形式 UTF-8 境界オフセットを返す（全体が整形式なら `bytes.length`）。`pure`・確保なし |
| `Utf8String.try_borrow` | `ref [ubyte] -> Maybe<ref utf8string>` | 共有借用（結果は元のスライスを借用） | 不正 UTF-8 で `None` | $O(n)$ | 整形式なら確保・コピーなしで同一領域を指す `Some (ref utf8string)` を返す。`pure` |
| `Utf8String.validate` | `ref [ubyte] -> Result<ref utf8string, Utf8String.Error>` | 共有借用（`Ok` は元のスライスを借用） | 不正・途中切断で `Error` | $O(n)$ | 整形式ならゼロコピーの `Ok (ref utf8string)`、不正または末尾切断なら `Error { valid_up_to, error_len }` を返す。`pure` |
| `Utf8String.from_slice` | `ref [ubyte] -> Maybe<utf8string>` | 共有借用（結果は独立した所有値） | 不正 UTF-8 で `None` | $O(n)$ | 整形式なら 1 回の確保と一括コピーで新しい `utf8string` を返す。不正なら確保せずに `None` |
| `Utf8String.from_slice_lossy` | `ref [ubyte] -> utf8string` | 共有借用（結果は独立した所有値） | 長さ上限超過でトラップ | $O(n)$ | 整形式なら一括コピーし、不正部分を含む場合は Unicode 標準 §3.9 D93b に従い各不正極大部分列を `U+FFFD`（`EF BF BD`）へ置換した `utf8string` を返す |

共有参照 `ref utf8string` は共有スライス `ref [ubyte]` と同一の 16 バイトディスクリプタ（`{ ptr, i64 }`、`Maybe<ref utf8string>` は負の長さニッチ）として値渡しされます。そのため、`as_bytes` と逆方向の `try_borrow`・`validate`（および後述の `decode_step`）はレジスタ上のディスクリプタ詰め直しのみで動作し、関数呼び出し境界を越えてもヒープ確保・コピーを一切行わずに元のバイトスライスを借用返却できます。借用規則は配列スライスと同一であり、一時値やローカル配列の借用を関数やブロックの外へ返すと `E1013`、借用結果を使い終わる前に元の文字列や配列を書き換え・ムーブ・排他借用すると `E1014` です。一方、`from_slice` と `from_slice_lossy` はバイト列を新しいバッファへコピーするため、結果の返却後に元の配列を自由に書き換えられます。

整形式の判定は Unicode 標準の表 3-7 に従います。先頭バイトのない継続バイト（`0x80`〜`0xBF` の単独出現）、過長符号（`0xC0 0x80`、`0xE0 0x80 0x80` など）、サロゲート符号位置 U+D800〜U+DFFF の符号（`0xED 0xA0 0x80` など）、U+10FFFF を超える符号（`0xF4 0x90 0x80 0x80`、`0xF5`〜`0xFF` の先頭バイト）、末尾で途切れた列、継続バイトが続かない先頭バイトはすべて不正です。`is_valid`・`valid_up_to`・`try_borrow`・`validate`・`from_slice`・`from_bytes` は共通の SIMD バリデータ＋32-bit Shift-DFA（ネイティブの 32 バイト以上は CPU の SIMD 経路、`--wasm-feature simd128` の WebAssembly は 128-bit ベクトル、既定の WebAssembly はスカラー SWAR＋Shift-DFA）を使うため、判定はターゲットや最適化レベルによらず一致します。また `from_slice_lossy`（および [`String.from_utf8_lossy`](string.md)）の `U+FFFD` 置換結果は WHATWG Encoding Standard（`TextDecoder("utf-8", { fatal: false })`）と全入力で一致します。

`as_bytes`・`is_valid`・`valid_up_to`・`try_borrow`・`validate` は確保・複製・トラップをしないため、`@no_alloc`・`@no_copy`・`@no_trap`・`@terminates` を指定した関数から呼べます。`from_slice` と `from_slice_lossy` はヒープ確保を行うため `@no_alloc` 関数からは呼べません（`E1031`）。

```tsuzuri run=valid%3Dtrue%20borrowed%3DGET%20cut%3D4%3Atrue%20overlong%3D1%3A1%20lossy%3Dtrue
let packet: [ubyte] = [0x47, 0x45, 0x54, 0x20, 0xE3, 0x81]
let valid_head = Utf8String.is_valid (ref packet[0 ..< 4])
let borrowed = match Utf8String.try_borrow (ref packet[0 ..< 3]) with
    | Maybe.Some s -> String.from_utf8 s
    | Maybe.None -> "?"
let cut_info = match Utf8String.validate (ref packet) with
    | Result.Ok _ -> "ok"
    | Result.Error e -> $"{e.valid_up_to}:{Maybe.is_none (ref e.error_len)}"
let overlong: [ubyte] = [0x61, 0xE0, 0x80, 0x80]
let bad_info = match Utf8String.validate (ref overlong) with
    | Result.Ok _ -> "ok"
    | Result.Error e -> $"{e.valid_up_to}:{Maybe.or (-1) e.error_len}"
let repaired = Utf8String.from_slice_lossy (ref [0xE4ubyte, 0xB8ubyte, 0x41ubyte])
$"valid={valid_head} borrowed={borrowed} cut={cut_info} overlong={bad_info} lossy={repaired == u8"\u{FFFD}A"}"
```

## チャンク跨ぎストリーミングデコーダ

ネットワーク受信やファイル分割読み込みのように任意のバイト境界で分割されたチャンク列を、マルチバイト文字の境界分断による文字化けを起こさずに逐次デコードするための値型状態機械です。

```text
record StreamDecoder // オペーク 4 バイト値型、Copy、Eq
record StreamStep { r } {
    decoder: Utf8String.StreamDecoder,
    prefix: Maybe<utf8char>,
    valid: ref { r } utf8string,
    consumed: i64,
    malformed: bool
}
```

- `StreamDecoder` はチャンク末尾で途切れた最大 3 バイトの未完了先頭バイトのみを 32-bit ワード内に保持する 4 バイトの `Copy` 値型であり、ヒープ確保を一切行いません（内部フィールドへの直接アクセスは `E1022`）。
- `decode_step eof chunk decoder` は、前回からの保留バイトと `chunk` の先頭バイトから解決された 1 文字（または不正列・`eof = true` 時の末尾切断に対する置換文字 `u8'\u{FFFD}'`）を `prefix` に格納し、それに続く `chunk` 内の最長整形式区間を `valid`（`ref { r } utf8string`）としてゼロコピーで借用返却します。`consumed < chunk.length` となった場合は、残りのスライス `ref chunk[step.consumed ..< chunk.length]` に対して `step.decoder` で再度 `decode_step` を呼び出すことでチャンク全体をヒープ確保ゼロで走査できます。
- チャンク列を `U+FFFD` 置換付きで `Vec<ubyte>` バッファへ直接蓄積する場合は、各チャンクに `push_lossy` を呼び出し、ストリーム終端で `finish_lossy` を呼び出します。`decoder`・`has_pending`・`decode_step` は `pure` であり、`@no_alloc`・`@no_copy`・`@no_trap`・`@terminates` 関数から呼び出せます。

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Utf8String.decoder` | `unit -> Utf8String.StreamDecoder` | 保留バイトを持たない初期状態のデコーダを返す（`pure`・$O(1)$） |
| `Utf8String.has_pending` | `own Utf8String.StreamDecoder -> bool` | 前チャンクからの未完了先頭バイト（1〜3 バイト）を保持していれば `true`（`pure`・$O(1)$） |
| `Utf8String.decode_step` | `{ r } own bool -> ref { r } [ubyte] -> own Utf8String.StreamDecoder -> Utf8String.StreamStep { r }` | チャンク `chunk`（最終チャンクは `eof = true`）をヒープ確保なしで 1 ステップ進め、境界跨ぎ文字 `prefix` とゼロコピー整形式スライス `valid` を返す（`pure`・$O(n)$） |
| `Utf8String.push_lossy` | `ref mut Utf8String.StreamDecoder -> ref [ubyte] -> ref mut Vec<ubyte> -> unit` | 非最終チャンクをデコードし、整形式バイト列と `U+FFFD`（`EF BF BD`）置換を `output` へ追記して末尾の未完了プレフィックスを `state` に残す（$O(n)$） |
| `Utf8String.finish_lossy` | `own Utf8String.StreamDecoder -> ref mut Vec<ubyte> -> unit` | ストリーム終端時点で `decoder` に未完了バイトが残っていれば `U+FFFD`（`EF BF BD`）を `output` へ追記する（$O(1)$） |

```tsuzuri run=pending%3Dtrue%20step%3D%E6%97%A5%E6%9C%AC%E8%AA%9E%20lossy%3Dtrue
let c1: [ubyte] = [0xE6, 0x97]
let c2: [ubyte] = [0xA5, 0xE6, 0x9C, 0xAC, 0xE8, 0xAA, 0x9E]
let s1 = Utf8String.decode_step false (ref c1) (Utf8String.decoder ())
let pending = Utf8String.has_pending s1.decoder
let s2 = Utf8String.decode_step true (ref c2) s1.decoder
let stitched = (match s2.prefix with | Maybe.Some ch -> str ch | Maybe.None -> "") + String.from_utf8 s2.valid

let mut dec = Utf8String.decoder ()
let mut out: Vec<ubyte> = Vec.with_cap 16
Utf8String.push_lossy (ref mut dec) [0xE6ubyte, 0x97ubyte] (ref mut out)
Utf8String.push_lossy (ref mut dec) [0xA5ubyte, 0xE4ubyte, 0xB8ubyte] (ref mut out)
Utf8String.push_lossy (ref mut dec) [0x41ubyte, 0xF0ubyte] (ref mut out)
Utf8String.finish_lossy dec (ref mut out)
let lossy_ok = Maybe.get (Utf8String.from_bytes (Vec.to_array out)) == u8"日\u{FFFD}A\u{FFFD}"
$"pending={pending} step={stitched} lossy={lossy_ok}"
```

## バイト配列・`string` との相互変換と複製

| 関数 | シグネチャ | 所有権 | 失敗 | 説明 |
| --- | --- | --- | --- | --- |
| `Utf8String.to_bytes` | `utf8string -> [ubyte]` | 入力をムーブ | なし | 内部バッファを `[ubyte]` 配列へ移譲（ヒープ確保済みならゼロコピー） |
| `Utf8String.from_bytes` | `[ubyte] -> Maybe<utf8string>` | 入力をムーブ | 不正 UTF-8 で `None` | UTF-8 妥当性を検証し、成功時はバッファを移譲、失敗時は解放して `None` |
| `Utf8String.clone` | `ref utf8string -> utf8string` | 共有借用 | なし | バイト列を複製して新しい所有値を返す（$O(n)$） |
| `Utf8String.of_str` | `ref string -> utf8string` | 共有借用 | 孤立サロゲートでトラップ | UTF-16 の `string` を UTF-8 へ符号化（SIMD 対応、$O(n)$） |

`from_bytes` は入力配列の所有権を受け取るため、結果が `None` であった場合も元の配列を再利用することはできません。`of_str` に外部由来の `string` を渡す際は、あらかじめ `String.is_well_formed` で確認するか `String.to_well_formed` で孤立サロゲートを置換してください（定数評価中も孤立サロゲートを含む場合は `const evaluation trapped: unpaired surrogate in Utf8String.of_str` で停止します）。

逆方向の `utf8string` から `string` への変換（[`String.from_utf8`](string.md)・`str`・文字列補間・`Display`）は、入力が整形式 UTF-8 であることが型不変条件で保証されているため、構造の再検証を省略する高速単一パスデコーダ（SIMD レーン独立リダクションによる UTF-16 コード単位数算出、全バイト ASCII 時は直接 Latin-1 `memcpy` または SSO 格納）で実行されます。また、`Os.decode`・`IO.try_gets`・`Cbor.decode` などの `[ubyte]` → `string` 入力境界も中間 `utf8string` を確保せず単一パスで検証・変換します。

```tsuzuri run=bad%3Dnone%20back%3DA%20bytes%3D%5B65%5D
let bad_text = match Utf8String.from_bytes [255ubyte] with
    | Some _ -> "some"
    | None -> "none"
let raw = Utf8String.to_bytes u8"A"
let back_text = match Utf8String.from_bytes raw with
    | Some value -> str value
    | None -> "none"
$"bad={bad_text} back={back_text} bytes={Utf8String.to_bytes u8"A"}"
```

## 関連項目

- [文字列](../../syntax/strings.md)
- [String](string.md)
- [Char と Utf8Char](char.md)
- [Text](text.md)
- [Format](format.md)
- [Unicode](unicode.md)
- [Regex](regex.md)
- [標準ライブラリの設計規約](../conventions.md)
