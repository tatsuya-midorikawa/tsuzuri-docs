# TensorCodec

`TensorCodec` は、多次元配列 [`Tensor`](../numeric/tensor.md) と標準的な交換フォーマット（NumPy の `.npy` / `.npz`、Hugging Face の Safetensors、および CSV / TSV）の間でインメモリのバイト列（`[ubyte]`）や UTF-8 テキスト（`utf8string`）を相互変換する opt-in 標準モジュールです。ファイルシステムには直接触れず純粋なデータ変換のみを担うため、パッケージ権限は不要であり、ホスト import を持たない既定の WebAssembly（`wasm32` / `wasm64`）でもそのまま動作します。実ファイルの読み書きや読み取り専用メモリマップについては [`TensorIO`](./tensor-io.md) が担当します（[`Json`](./json.md) と [`File`](../sys/file.md) の役割分担と同じ設計です）。

ソースコード中に `TensorCodec` または型クラス名 `TensorElement` が現れたときにのみ、`Complex`・`Json`・`Tensor`・`TensorElement` とともに自動ロードされます。

## 要点

- `TensorCodec.encode` が出力する `.npy` バイト列は、同一配列に対して NumPy の `np.save` が出力するファイルと**バイト単位で完全に一致**します。デコード側（`decode`・`decode_raw`）は `.npy` フォーマットバージョン 1.0・2.0・3.0、リトルエンディアン / ビッグエンディアン、および行優先（C 順）/ 列優先（Fortran 順）のすべてを受理します。
- `.npz`（無圧縮 `np.savez` 互換・DEFLATE 圧縮 `np.savez_compressed` 互換）と Safetensors のマルチテンソルアーカイブは、`ArchiveFormat` を指定する `encode_archive` と形式を自動判別する `decode_archive` で統一的に扱えます。RFC 1951 の純粋 Tsuzuri 実装による `deflate`・`inflate` および `crc32` は単独のユーティリティ関数としても利用できます。
- サポートされる要素型は全 14 型（`bool`、8〜64 ビット符号付き/符号なし整数、`f16`・`f32`・`f64`、`Complex<f32>`・`Complex<f64>`）です。型付きデコード関数は**呼び出し文脈の期待型から要素型を決定**します。
- 破損データ・途中切断・悪意ある過大サイズ宣言はすべて `Result.Error`（`TensorCodec.Error`）として安全に拒否され、入力データに起因する実行時トラップや過剰なメモリ確保は発生しません。また `.npy` の `object`（Python pickle）dtype は一切評価せず `UnsupportedDtype` として拒否します。
- 浮動小数点値は IEEE 754 ビット表現をそのまま保存・復元するため、`NaN` の符号ビットやペイロード、`-0.0`、非正規化数も欠損なく保持されます。エンコード出力はターゲットや最適化レベルによらず決定論的に同一です。

## 基本的な使い方

```tsuzuri run=160%20[2,%202]%20[1.5,%202.5,%203.5,%204.5]%0Aexpected%20dtype%20int32,%20found%20float64
let t = Tensor.of_array [2, 2] [1.5, 2.5, 3.5, 4.5]
let bytes = Result.get (TensorCodec.encode (Tensor.view t))

// デコード結果の型注釈から期待する要素型（f64）が決定される
let decoded: Result<Tensor<f64>, TensorCodec.Error> = TensorCodec.decode bytes
let back = Result.get decoded
let view = Tensor.view back
do! IO.puts $"{bytes.length} {Tensor.shape view} {Tensor.as_array back}"

// ファイル側の dtype と期待型が一致しない場合は DtypeMismatch となる
let wrong: Result<Tensor<i32>, TensorCodec.Error> = TensorCodec.decode bytes
match wrong with
| Result.Ok _ -> IO.puts "ok"
| Result.Error error -> IO.puts (Display.display error)
```

## 対応要素型（`Dtype`）と型クラス `TensorElement`

格納データの要素型は判別共用体 `union TensorCodec.Dtype = Bool | I8 | I16 | I32 | I64 | U8 | U16 | U32 | U64 | F16 | F32 | F64 | Complex64 | Complex128`（`Eq`・`Display` 実装）で表されます。

| Tsuzuri の型 | `Dtype` ケース | `dtype_name` | `.npy` 型ディスクリプタ | Safetensors 表記 |
| --- | --- | --- | --- | --- |
| `bool` | `Bool` | `"bool"` | `\|b1` | `"BOOL"` |
| `i8` / `i16` / `i32` / `i64` | `I8` / `I16` / `I32` / `I64` | `"int8"`〜`"int64"` | `\|i1`, `<i2`, `<i4`, `<i8` | `"I8"`〜`"I64"` |
| `i8u` / `i16u` / `i32u` / `i64u` | `U8` / `U16` / `U32` / `U64` | `"uint8"`〜`"uint64"` | `\|u1`, `<u2`, `<u4`, `<u8` | `"U8"`〜`"U64"` |
| `f16` / `f32` / `f64` | `F16` / `F32` / `F64` | `"float16"`〜`"float64"` | `<f2`, `<f4`, `<f8` | `"F16"`, `"F32"`, `"F64"` |
| `Complex<f32>` / `Complex<f64>` | `Complex64` / `Complex128` | `"complex64"` / `"complex128"` | `<c8`, `<c16` | （非対応） |

要素型ごとの個別関数（`encode_f64` 等）を設ける代わりに、opt-in 型クラス `TensorElement`（`std/TensorElement.tt`、ユーザーコードからの修飾名は `TensorElement.TensorElement<'a>`）によって多相的にディスパッチします。

```tsuzuri run=float32%2012
def describe :: (TensorElement.TensorElement<'a>, Copy<'a>) => ref Tensor.View<'a> -> string
fn describe view =
    let raw = TensorCodec.to_raw view
    $"{TensorCodec.dtype_name raw.dtype} {raw.data.length}"

let t = Tensor.of_array [3] [1.0f32, 2.0f32, 3.0f32]
describe (Tensor.view t)
```

`TensorElement` のインスタンスは上表の 14 型のみに固定されており、**ユーザー定義型に対する新規インスタンス追加は禁止（sealed）**されています。これはクラスメソッド `element_type` の戻り値型 `TensorCodec.ElementType<'a>` がモジュール外から構築できないオペークレコード（`E1022`）になっているためであり、[`TensorIO.view`](./tensor-io.md) がメモリマップ領域を直接 `'a` として参照する際のメモリ安全性（ポインタや不正ビットパターンを含み得る型の排除）を静的に保証しています。なお、クラスメソッド `element_type`・`to_le_bytes`・`of_le_bytes` は内部変換用であり、通常のアプリケーションコードでは `TensorCodec` の公開関数を使用します。

### 型消去表現 `TensorCodec.Raw`

`record TensorCodec.Raw { dtype: Dtype, shape: [i64], data: [ubyte] }`（`Eq` 実装）は、要素型を実行時タグ `dtype` と行優先・リトルエンディアンの生バイト列 `data` として保持する型消去コンテナです。読み込み前にファイルの要素型が不明な場合（`decode_raw`）や、要素型の異なる複数のテンソルを単一の `.npz` / Safetensors アーカイブへ格納する場合（`encode_archive`）に使用します。`data.length` が「`shape` の要素積 × 要素バイトサイズ」と一致しない不正な `Raw` は、利用時に `InvalidHeader` として拒否されます。

```tsuzuri run=int16%20[2]%20[1,%200,%202,%201]%0A[1,%20258]
let t = Tensor.of_array [2] [1i16, 258i16]
let raw = TensorCodec.to_raw (Tensor.view t)
do! IO.puts $"{TensorCodec.dtype_name raw.dtype} {raw.shape} {raw.data}"
let again: Result<Tensor<i16>, TensorCodec.Error> = TensorCodec.of_raw raw
IO.puts (Tensor.to_array (Result.get again))
```

## `.npy` フォーマットの読み書きとヘッダー検査

- **エンコード（`encode` / `encode_raw`）**: `.npy` バージョン 1.0（ヘッダー長が 65,535 バイトを超える場合のみ 2.0）、リトルエンディアン、行優先（C 順）で出力します。Python 辞書リテラルの直後に軸長追記用の余白と 64 バイト境界整列用の空白パディングおよび改行 `\n` を配置し、`np.save` と完全に同一のバイト列を生成します。非連続なストライドビュー（転置・スライス反転・間引き等）を渡した場合は自動的に行優先へ詰め直して出力します。
- **ヘッダー検査（`inspect`）**: 要素データを走査せずにヘッダーのみを解析し、`Header { dtype, shape, fortran_order, big_endian, data_offset }` を返します。
- **デコード（`decode` / `decode_raw`）**: ビッグエンディアン入力は要素単位（複素数は実部・虚部単位）でバイトスワップし、列優先（`fortran_order = true`）入力は行優先へ転置・再配置したうえで返します（データ領域末尾の余剰バイトは無視されます）。ヘッダー解析にはコード実行を伴わない専用パーサを用い、`descr`・`fortran_order`・`shape` の 3 キーが各 1 回ずつ現れる辞書のみを受理します（`object` pickle・構造体 dtype・文字列・日時・128 ビット浮動小数点等は `UnsupportedDtype`）。

```tsuzuri run=float64%20[2,%203]%20128%0Aint16%20[2]
let t = Tensor.init [2, 3] (\i -> flt i)
let bytes = Result.get (TensorCodec.encode (Tensor.view t))
match TensorCodec.inspect bytes with
| Result.Ok header -> do! IO.puts $"{TensorCodec.dtype_name header.dtype} {header.shape} {header.data_offset}"
| Result.Error error -> do! IO.puts (Display.display error)

let small = Tensor.of_array [2] [7i16, 9i16]
let unknown = Result.get (TensorCodec.encode (Tensor.view small))
match TensorCodec.decode_raw unknown with
| Result.Ok raw -> IO.puts $"{TensorCodec.dtype_name raw.dtype} {raw.shape}"
| Result.Error error -> IO.puts (Display.display error)
```

## マルチテンソルアーカイブ（`ArchiveFormat` と `Archive`）

`TensorCodec` は複数テンソルを格納する `.npz` と Safetensors の双方を、コンテナ形式を表す判別共用体 `TensorCodec.ArchiveFormat` と共通のランダムアクセス型 `TensorCodec.Archive` で統一的に扱います。

```text
union TensorCodec.ArchiveFormat =
    | Safetensors
    | SafetensorsWith of [(string * string)]
    | Npz
    | NpzCompressed
    | NpzWith of NpzOptions
```

- **エンコード（`encode_archive format tensors`）**: 第 1 引数の `ArchiveFormat` でコンテナ形式とオプション（`NpzOptions { compress, zip64 }` または Safetensors の `__metadata__`）を指定し、名前付き `Raw` 配列をバイト配列へ符号化します。
- **形式自動判別のデコード（`decode_archive bytes`）**: アーカイブ全体のバイト配列を所有権ムーブで受け取り（`File.read_all` の結果をコピーなしで渡せます）、ヘッダーから `.npz`（ZIP）か Safetensors かを自動判別したうえで、セントラルディレクトリ（ZIP64 対応）または JSON ヘッダー全体を検証して `Archive` を構築します。個々のテンソルの伸長・CRC-32 検証・デコードは `archive_get` または `archive_raw` で名前指定された時点でオンデマンドに実行されます。

| `Archive` 操作関数 | 説明 |
| --- | --- |
| `archive_names` | 格納順に並んだテンソル名配列を返す（`.npz` では末尾の `.npy` 拡張子を除いた論理名） |
| `archive_get` | 指定名のテンソルを期待型 `'a` としてデコードする（型不一致は `DtypeMismatch`、未登録名は `EntryNotFound`） |
| `archive_raw` | 指定名のテンソルを要素型消去表現 `Raw` として取得する |
| `archive_inspect` | 要素を展開・コピーせずに `Header`（`dtype`・`shape`・アーカイブ内 `data_offset`）を取得する（DEFLATE 圧縮エントリの `data_offset` は `-1`） |
| `archive_metadata` | Safetensors の `__metadata__` キー・バリュー配列を返す（`.npz` アーカイブでは常に空配列 `[]`） |

### `.npz` フォーマット

`.npz` は各テンソル `name` を `name.npy` エントリとして格納した ZIP アーカイブです。`TensorCodec.Npz`（無圧縮・Stored、`np.savez` 相当）、`TensorCodec.NpzCompressed`（DEFLATE 圧縮、`np.savez_compressed` 相当）、および `TensorCodec.NpzWith (TensorCodec.NpzOptions { compress, zip64 })` で出力します。決定論的出力を保証するため DOS タイムスタンプは `1980-01-01 00:00:00` に固定されており（`np.savez` は現在時刻を記録するため ZIP ヘッダーのみ異なりますが、格納される各 `.npy` ペイロードは一致します）、サイズやエントリ数が 32 ビット上限を超える場合や `zip64: true` 指定時には自動的に ZIP64 レコードを出力します。空名・重複名・不正なパス文字を含むエントリ名は `InvalidArchive` になります。

```tsuzuri run=["weights",%20"labels"]%0A[1.5,%202.5]%20[7,%208,%209]%0Atrue
let weights = Tensor.of_array [2] [1.5, 2.5]
let labels = Tensor.of_array [3] [7i64, 8i64, 9i64]
let tensors = [("weights", TensorCodec.to_raw (Tensor.view weights)), ("labels", TensorCodec.to_raw (Tensor.view labels))]
let plain = Result.get (TensorCodec.encode_archive TensorCodec.Npz tensors)
let packed = Result.get (TensorCodec.encode_archive TensorCodec.NpzCompressed tensors)
let sizes = packed.length != plain.length

let archive = Result.get (TensorCodec.decode_archive packed)
do! IO.puts (TensorCodec.archive_names archive)
let first: Result<Tensor<f64>, TensorCodec.Error> = TensorCodec.archive_get "weights" archive
let second: Result<Tensor<i64>, TensorCodec.Error> = TensorCodec.archive_get "labels" archive
do! IO.puts $"{Tensor.to_array (Result.get first)} {Tensor.to_array (Result.get second)}"
IO.puts sizes
```

暗号化アーカイブ・マルチディスク分割・範囲外オフセットやエントリ領域の重なり・エントリ名重複・DEFLATE の理論最大膨張率（1,032 倍）を超えるサイズ宣言（ZIP ボム）はすべて確保前に `InvalidArchive` で拒否され、ストリーム破損や CRC-32 不一致は `CorruptData`、DEFLATE 以外の圧縮方式は `UnsupportedCompression` となります。

### Safetensors フォーマット

Safetensors は「先頭 8 バイトのリトルエンディアン JSON ヘッダー長 + UTF-8 JSON ヘッダー（最大 100 MB） + 連続データバッファ」で構成されるゼロコピー指向のフォーマットです。

- **デコードと単一エントリ検査（`decode_archive` / `inspect_entry`）**: JSON ヘッダーが `{` で始まるオブジェクトであること、重複キーがないこと、各エントリの `dtype`・`shape`・`data_offsets` が整合し、かつ全テンソルのデータ区間がデータバッファ全体を**隙間も重なりもなく被覆**していることを厳格に検査します。`inspect_entry name bytes` はバイト配列の所有権を奪わず借用のまま同じ検証し、指定名テンソルの `Header`（`data_offset` を含む）を取得します。
- **エンコード（`TensorCodec.Safetensors` / `TensorCodec.SafetensorsWith metadata`）**: 要素アライメントの大きい型から順（同一サイズ内ではテンソル名の UTF-8 辞書順）に配置し、JSON ヘッダー末尾を空白で 8 バイト境界にパディングして出力します。重複名・`__metadata__` というテンソル名・不正な文字列は `InvalidHeader` となります。
- **対応 `dtype`**: `BOOL`・`U8`・`I8`・`I16`・`U16`・`F16`・`I32`・`U32`・`F32`・`F64`・`I64`・`U64` の 12 種を読み書きします。`BF16` などの未対応 dtype を含むファイルも `Archive` のインデックス構築自体は成功し、該当エントリを取り出そうとした時点で `UnsupportedDtype` を返します（複素数テンソルの書き出しも `UnsupportedDtype` となります）。

```tsuzuri run=["w"]%20[("format",%20"pt")]%0Afloat32%20[2]%20true
let t = Tensor.of_array [2] [1.0f32, 2.0f32]
let file = Result.get (TensorCodec.encode_archive (TensorCodec.SafetensorsWith [("format", "pt")]) [("w", TensorCodec.to_raw (Tensor.view t))])
let place = Result.get (TensorCodec.inspect_entry "w" file)
let aligned = place.data_offset % 8 == 0
let archive = Result.get (TensorCodec.decode_archive file)
do! IO.puts $"{TensorCodec.archive_names archive} {TensorCodec.archive_metadata archive}"
IO.puts $"{TensorCodec.dtype_name place.dtype} {place.shape} {aligned}"
```

## CSV / TSV テキスト変換

区切り文字・先頭スキップ行数・行コメント開始文字列は `record CsvOptions { delimiter: utf8string, skip_rows: i64, comment: utf8string }` で指定します。既定設定として `TensorCodec.csv ()` はカンマ `,` 区切り・`#` コメント、`TensorCodec.tsv ()` はタブ `\t` 区切り・`#` コメントを返します（`delimiter` に空文字列 `u8""` を指定した場合は、NumPy の `loadtxt` / `savetxt` と同じく読み込み時は連続する空白・タブ、書き出し時は半角空白 1 文字として動作します）。

- **書き出し（`encode_text options view`）**: 2 次元ビューは行ごと、1 次元ビューは 1 行 1 要素、0 次元スカラービューは 1 行として LF（`\n`）改行で出力します（ランク 3 以上は `UnsupportedRank`）。整数および `f32` / `f64` の `Display` 出力は最短往復表現（`nan`・`inf`・`-inf` を含む）となるため、`decode_text` や `np.loadtxt` でビット単位に元の値へ復元できます。
- **読み込み（`decode_text options text`）**: 型クラス `Parse<'a>` を満たす要素型（整数・浮動小数点数・`bool`）の 2 次元テンソル（形状 `[行数, 列数]`）へ変換します。CRLF / LF の双方に対応し、先頭 `skip_rows` 行・コメント部分・空行を除外したうえで解析します（`inf` / `Infinity` / `nan` は大文字・小文字非依存）。列数の不揃い・空セル・数値変換失敗は 1 始まりの行番号を伴う `CsvParseError (line, reason)` となり、有効データ行が 0 行の場合は形状 `[0, 0]` の空テンソルを返します。

```tsuzuri run=1.5,-2%0A0.25,inf%0A[2,%203]%20[1,%202,%203,%204,%205,%206]%0Aline%202:%20expected%202%20fields,%20found%201
let t = Tensor.of_array [2, 2] [1.5, -2.0, 0.25, 1.0 / 0.0]
do! IO.print (Result.get (TensorCodec.encode_text (TensorCodec.csv ()) (Tensor.view t)))

let text = u8"# x,y,z\n1,2,3\n\n4, 5, 6 # last\n"
let decoded: Result<Tensor<i64>, TensorCodec.Error> = TensorCodec.decode_text (TensorCodec.csv ()) text
let table = Result.get decoded
let view = Tensor.view table
do! IO.puts $"{Tensor.shape view} {Tensor.as_array table}"

let ragged: Result<Tensor<f64>, TensorCodec.Error> = TensorCodec.decode_text (TensorCodec.tsv ()) u8"1\t2\n3\n"
match ragged with
| Result.Ok _ -> IO.puts "ok"
| Result.Error error -> IO.puts (Display.display error)
```

## DEFLATE 圧縮・展開と CRC-32

zlib / gzip ラッパーを持たない生 DEFLATE ストリーム（RFC 1951、Python の `zlib.decompress(data, -15)` と互換）および IEEE 802.3 CRC-32 チェックサムを単独関数としても公開しています。

- **`TensorCodec.deflate bytes`**: 32 KiB スライディングウィンドウの貪欲一致探索を行い、ブロックごとに「無圧縮・固定ハフマン・動的ハフマン」の中から最小ビット長の形式を選択して決定論的に圧縮します。
- **`TensorCodec.inflate limit bytes`**: 出力バイト数の上限 `limit` を課して展開します。展開結果が `limit` を超える場合は途中で `CorruptData` として打ち切られ、上限（および入力長の 1,032 倍）を超えるメモリ確保は行いません。不正なビットストリームは `CorruptData`、終端ブロック到達前の途切れは `TruncatedData` となります。
- **`TensorCodec.crc32 bytes`**: ZIP・PNG・gzip 標準の 32 ビット CRC-32 値を返します。

```tsuzuri run=true%20true%0A3421780262
let text = Utf8String.to_bytes (Utf8String.repeat 100 u8"tensor ")
let packed = TensorCodec.deflate text
let back = Result.get (TensorCodec.inflate text.length packed)
do! IO.puts $"{packed.length < 40} {back == text}"
IO.puts (TensorCodec.crc32 (Utf8String.to_bytes u8"123456789"))
```

## エラー型（`TensorCodec.Error`）

| エラーケース | 発生条件 |
| --- | --- |
| `InvalidMagic` | 先頭マジックバイトが対象フォーマットと一致しない |
| `UnsupportedVersion (major, minor)` | `.npy` のフォーマットバージョンが `1.0`・`2.0`・`3.0` 以外 |
| `InvalidHeader reason` | ヘッダー構文・スキーマの不正（`.npy` 辞書、Safetensors JSON、サイズ不整合な `Raw`、不正なテンソル名） |
| `DtypeMismatch (expected, found)` | 型付きデコードで指定した要素型とファイル内の `dtype` が一致しない |
| `UnsupportedDtype name` | 非対応の `dtype`（pickle・構造体・文字列・日時、Safetensors の `BF16`、複素数の Safetensors 書き出し等） |
| `TruncatedData` | ヘッダーやブロックが宣言するバイト数に達する前にデータが終了している |
| `ShapeOverflow` | 形状の要素積または必要バイト数が上限（$2^{62}$ 以上）を超過している |
| `EntryNotFound name` | `Archive` や Safetensors 内に指定された名前のテンソルが存在しない |
| `UnsupportedCompression method` | `.npz` エントリの ZIP 圧縮方式が無圧縮（0）でも DEFLATE（8）でもない |
| `CsvParseError (line, reason)` | CSV / TSV の指定行（1 始まり）で列数不一致または要素パース失敗が発生した |
| `InvalidArchive reason` | ZIP アーカイブ構造の破損、オフセット重複、重複エントリ名、または上限超過の膨張率 |
| `CorruptData reason` | DEFLATE ストリームの破損、`inflate` 上限超過、または CRC-32 チェックサム不一致 |
| `UnsupportedRank rank` | ランク 3 以上のテンソルビューを CSV / TSV へ書き出そうとした |

## 引数の順序

[標準ライブラリの設計規約](../conventions.md)に従い、読み取り・変換の対象となるビュー・`Raw`・`Archive`・バイト配列・テキストが常に**最後の引数**となります。エントリ名・展開上限・形式指定・各種オプションはその前に置きます（例: `archive_get name archive`、`inspect_entry name bytes`、`inflate limit bytes`、`encode_archive format tensors`、`encode_text options view`、`decode_text options text`）。

## 公開関数一覧（全 26 関数）

### 1. 要素型クエリと型消去変換 `Raw`（6 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `TensorCodec.dtype_name` | `ref Dtype -> string` | NumPy 互換の型名文字列（`"float64"` 等）を返す |
| `TensorCodec.dtype_size` | `ref Dtype -> i64` | 1 要素あたりのバイト数を返す |
| `TensorCodec.element_dtype` | `TensorElement<'a> => ref ['a] -> Dtype` | 配列の要素型 `'a` に対応する `Dtype` を返す（配列の中身は走査しない） |
| `TensorCodec.dtype_of` | `TensorElement<'a> => ref Tensor.View<'a> -> Dtype` | テンソルビューの要素型 `'a` に対応する `Dtype` を返す |
| `TensorCodec.to_raw` | `(TensorElement<'a>, Copy<'a>) => ref Tensor.View<'a> -> Raw` | ビューを行優先・リトルエンディアンの型消去表現 `Raw` へコピー変換 |
| `TensorCodec.of_raw` | `TensorElement<'a> => ref Raw -> Result<Tensor<'a>, Error>` | `Raw` を検証して期待型 `'a` の所有テンソルを構築 |

### 2. `.npy` エンコード・デコード・ヘッダー検査（5 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `TensorCodec.inspect` | `ref [ubyte] -> Result<Header, Error>` | `.npy` のヘッダーのみを検証・解析して返す |
| `TensorCodec.encode` | `(TensorElement<'a>, Copy<'a>) => ref Tensor.View<'a> -> Result<[ubyte], Error>` | テンソルビューを `.npy` バイト配列へ符号化 |
| `TensorCodec.encode_raw` | `ref Raw -> Result<[ubyte], Error>` | 型消去表現 `Raw` を `.npy` バイト配列へ符号化 |
| `TensorCodec.decode` | `TensorElement<'a> => ref [ubyte] -> Result<Tensor<'a>, Error>` | `.npy` バイト配列を期待型 `'a` のテンソルへ復号 |
| `TensorCodec.decode_raw` | `ref [ubyte] -> Result<Raw, Error>` | `.npy` バイト配列をファイル側の `dtype` のまま `Raw` へ復号 |

### 3. `.npz`・Safetensors・`Archive` 操作（8 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `TensorCodec.encode_archive` | `own ArchiveFormat -> ref [(string * Raw)] -> Result<[ubyte], Error>` | 指定した `ArchiveFormat`（Safetensors / `.npz`）で名前付きテンソル列を符号化 |
| `TensorCodec.decode_archive` | `own [ubyte] -> Result<Archive, Error>` | `.npz` / Safetensors を自動判別し、ヘッダーと領域整合性を検証して `Archive` を構築 |
| `TensorCodec.inspect_entry` | `ref string -> ref [ubyte] -> Result<Header, Error>` | Safetensors 内の単一テンソルの `Header` をバイト列借用のまま取得 |
| `TensorCodec.archive_names` | `ref Archive -> [string]` | アーカイブ内の全テンソル名を格納順に取得 |
| `TensorCodec.archive_metadata` | `ref Archive -> [(string * string)]` | Safetensors の `__metadata__` 一覧を取得（`.npz` では空配列） |
| `TensorCodec.archive_inspect` | `ref string -> ref Archive -> Result<Header, Error>` | 指定名テンソルの `dtype`・`shape`・データオフセットを取得 |
| `TensorCodec.archive_raw` | `ref string -> ref Archive -> Result<Raw, Error>` | 指定名テンソルを展開・検証して `Raw` として取得 |
| `TensorCodec.archive_get` | `TensorElement<'a> => ref string -> ref Archive -> Result<Tensor<'a>, Error>` | 指定名テンソルを期待型 `'a` の所有テンソルとして取得 |

### 4. CSV / TSV テキスト変換（4 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `TensorCodec.csv` | `unit -> CsvOptions` | カンマ `,` 区切り・`#` コメントの既定 CSV オプションを返す |
| `TensorCodec.tsv` | `unit -> CsvOptions` | タブ `\t` 区切り・`#` コメントの既定 TSV オプションを返す |
| `TensorCodec.encode_text` | `Display<'a> => own CsvOptions -> ref Tensor.View<'a> -> Result<utf8string, Error>` | 0〜2 次元ビューを区切りテキスト（UTF-8）へ整形 |
| `TensorCodec.decode_text` | `Parse<'a> => own CsvOptions -> ref utf8string -> Result<Tensor<'a>, Error>` | 区切りテキストを解析して 2 次元テンソルへ変換 |

### 5. DEFLATE 圧縮・展開・CRC-32（3 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `TensorCodec.deflate` | `ref [ubyte] -> [ubyte]` | バイト配列を生 DEFLATE ストリーム（RFC 1951）へ決定論的に圧縮 |
| `TensorCodec.inflate` | `own i64 -> ref [ubyte] -> Result<[ubyte], Error>` | 出力サイズ上限 `limit` 付きで生 DEFLATE ストリームを展開 |
| `TensorCodec.crc32` | `ref [ubyte] -> i32u` | バイト配列の IEEE 802.3 CRC-32 チェックサムを算出 |

## 現在の制限事項

- `.npy` の `object`（pickle）・構造体・文字列・日時 dtype、ならびに 128 ビット整数・`f128`・10 進浮動小数点型は対象外です。
- Tsuzuri が対象とする全アーキテクチャ（x86-64・Arm64・`wasm32`・`wasm64`）に合わせて書き出しは常にリトルエンディアンで行われます（ビッグエンディアン `.npy` の読み込みには対応しています）。
- `encode_archive` / `decode_archive` はアーカイブ全体のバイト列をメモリ上で扱います。大容量ファイルをヒープへ読み込まずに参照する場合は [`TensorIO.mmap` / `mmap_entry`](./tensor-io.md) を使用してください。

## 関連項目

- [TensorIO](./tensor-io.md)
- [Tensor](../numeric/tensor.md)
- [Complex](../numeric/complex.md)
- [Json](./json.md)
- [Cbor](./cbor.md)
- [標準ライブラリの設計規約と引数順序](../conventions.md)
