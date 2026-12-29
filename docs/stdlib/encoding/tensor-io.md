# TensorIO

`TensorIO` は、[`TensorCodec`](./tensor-codec.md) のシリアライズ・デシリアライズ処理をファイルシステム I/O と統合する opt-in 標準モジュールです。`.npy`・`.npz`・Safetensors・CSV / TSV ファイルの読み書きに加え、大容量の重みファイル等をヒープへコピーせずに直接参照する**読み取り専用メモリマップ（`MappedTensor`）**を提供します。ファイルを開く・読み書きする 12 関数にはパッケージ権限 `fs` が必要です。

ソースコード中に `TensorIO` 識別子が現れたときにのみ、[`Tensor`](../numeric/tensor.md)・`TensorCodec`・`TensorElement` とともに自動ロードされます。

## 要点

- `save` / `load` 系関数は [`File`](../sys/file.md) のバイナリ読み書きと `TensorCodec` を組み合わせた直接実行の `io def` 関数であり、パスを共有借用 `string` で受け取って `Result<..., TensorIO.Error>` を返します。`save` が出力する `.npy` ファイルは NumPy の `np.save` とバイト単位で同一であり、`np.load` からそのまま読み込めます。
- `mmap` や `mmap_entry` はファイルを OS の仮想アドレス空間へ読み取り専用でマッピングし、`TensorIO.view` によってデータ複製なしの `Tensor.View` を借用できます（OS は実際にアクセスされたページのみをオンデマンドに読み込みます）。
- `MappedTensor` は `Drop` 実装を持つ非 `Copy` 所有ハンドルであり、スコープ終了時に 1 回だけマッピングを解除します。`TensorIO.view` が返すビューはリージョンによって `MappedTensor` の生存期間に紐づけられるため、アンマップ後のダングリング参照はコンパイル時に `E1013` / `E1014` で静的に阻止されます。
- 失敗はすべて `union TensorIO.Error = Io of Os.Error | Codec of TensorCodec.Error | Unmappable of string`（`Display` 実装）として返されます。
- WebAssembly 環境にはファイルマッピング機構がないため、`--wasm-host wasi` では通常の `save` / `load` 系関数が動作し、`mmap`・`mmap_as`・`mmap_entry`・`with_mmap` は `Io` エラーを返します（ホスト import なしの既定 `wasm32` では `File` と同様に `E2000` となります）。

## ファイルの読み書き（`save` / `load` 系）

```tsuzuri run=saved%0A[2,%202]%20[1,%202,%203,%204]%0A["weights",%20"labels"]%20[7,%208]%0Anot%20found
def path_error :: ref TensorIO.Error -> string
fn path_error error =
    match error with
    | TensorIO.Io reason -> (match reason.kind with | Os.NotFound -> "not found" | _ -> "io")
    | _ -> Display.display error

let t = Tensor.of_array [2, 2] [1.0, 2.0, 3.0, 4.0]
let view = Tensor.view t
let saved = TensorIO.save "weights.npy" (ref view)
IO.puts (match saved with
    | Result.Ok _ -> "saved"
    | Result.Error error -> Display.display error)

let weights: Result<Tensor<f64>, TensorIO.Error> = TensorIO.load "weights.npy"
match weights with
| Result.Ok tensor ->
    let read = Tensor.view tensor
    IO.puts $"{Tensor.shape read} {Tensor.as_array tensor}"
| Result.Error error -> IO.puts (Display.display error)

// 要素型の異なる複数のテンソルは Raw に変換して単一のアーカイブへ格納する
let labels = Tensor.of_array [2] [7i64, 8i64]
let tensors = [("weights", TensorCodec.to_raw (ref view)), ("labels", TensorCodec.to_raw (Tensor.view labels))]
let _packed = TensorIO.save_archive TensorCodec.NpzCompressed "model.npz" (ref tensors)
let opened = TensorIO.load_archive "model.npz"
match opened with
| Result.Ok archive ->
    let found: Result<Tensor<i64>, TensorCodec.Error> = TensorCodec.archive_get "labels" archive
    IO.puts $"{TensorCodec.archive_names archive} {Tensor.to_array (Result.get found)}"
| Result.Error error -> IO.puts (Display.display error)

let missing = TensorIO.load_raw "missing.npy"
let _a = File.rm "weights.npy"
let _b = File.rm "model.npz"
match missing with
| Result.Ok _ -> IO.puts "ok"
| Result.Error error -> IO.puts (path_error error)
```

- **要素型の決定**: `load` や `load_text` の要素型は受け取り側の型注釈（例: `Result<Tensor<f64>, TensorIO.Error>`）から決定され、ファイル側の `dtype` と異なる場合は `Codec (DtypeMismatch ...)` となります。事前に `dtype` が分からない `.npy` ファイルを読む際は `load_raw` を使用します。
- **直接実行と共有借用**: `save`・`save_raw`・`save_archive`・`save_text` は呼び出し時点でビューをバイト列へシリアライズし、ファイルへ直接書き出します。パス文字列は共有借用 `string` で受け取るため呼び出し元で複製する必要がなく、遅延アクションとして扱いたい場合は `IO { ... }` ブロックで包みます。
- **アーカイブと文字コード**: `save_archive` は `TensorCodec.ArchiveFormat` でコンテナ形式（`Safetensors`・`SafetensorsWith`・`Npz`・`NpzCompressed`・`NpzWith`）を指定し、`load_archive` は `.npz` か Safetensors かをヘッダーから自動判別して [`TensorCodec.Archive`](./tensor-codec.md#マルチテンソルアーカイブarchiveformat-と-archive) を返します。また `load_text` はファイルが妥当な UTF-8 でない場合に `Codec (CsvParseError (0, ...))` を返します。

## 読み取り専用メモリマップ（`MappedTensor`）

`TensorIO.mmap path` は `.npy` ファイル全体を読み取り専用でメモリマップし（POSIX は `mmap`、Windows は `CreateFileMappingW` / `MapViewOfFile`）、要素データをコピーすることなくヘッダーのみを検証します。続く `TensorIO.view` により、マッピングされたメモリ領域を直接参照するゼロコピーの `Tensor.View` を取得できます。

```tsuzuri run=float64%20[2,%203]%2015%205%0Aexpected%20dtype%20float32,%20found%20float64%0A15
let t = Tensor.init [2, 3] (\i -> flt i)
let view = Tensor.view t
let _saved = TensorIO.save "big.npy" (ref view)

let opened = TensorIO.mmap "big.npy"
match opened with
| Result.Ok mapped ->
    // ビューは mapped を共有借用し、要素データのコピーは一切発生しない
    let elements: Tensor.View<f64> = TensorIO.view (ref mapped)
    let total = Tensor.fold (\sum value -> sum + value) 0.0 (ref elements)
    IO.puts $"{TensorCodec.dtype_name (TensorIO.mapped_dtype (ref mapped))} {TensorIO.mapped_shape (ref mapped)} {total} {deref (Tensor.at [1, 2] (ref elements))}"
| Result.Error error -> IO.puts (Display.display error)

// オープン時に期待する dtype もあわせて検査する
let typed = TensorIO.mmap_as TensorCodec.F32 "big.npy"
match typed with
| Result.Ok _ -> IO.puts "ok"
| Result.Error error -> IO.puts (Display.display error)

// スコープ内でマップとアンマップを完結させたい場合は with_mmap を使う
let summed = TensorIO.with_mmap "big.npy" (\mapped ->
    let elements: Tensor.View<f64> = TensorIO.view mapped
    Tensor.fold (\sum value -> sum + value) 0.0 (ref elements))
let _removed = File.rm "big.npy"
match summed with
| Result.Ok total -> IO.puts total
| Result.Error error -> IO.puts (Display.display error)
```

### メモリマップ可能なファイルの条件

- **エンディアンとアライメント**: 要素が**リトルエンディアン**（1 バイト型はエンディアン無関係）であり、かつファイル先頭からのデータ開始オフセットが**要素サイズのアライメント境界に整列**している必要があります（`np.save` および `TensorIO.save` の出力は 64 バイト境界に整列しています）。ビッグエンディアンや非整列オフセットのファイルは `Unmappable` となります（コピーを伴う `load` では読み込み可能です）。
- **`bool` 要素のビットパターン検証**: `bool` 型のファイルについては、`0` または `1` 以外の不正なバイト値が含まれていないことをオープン時に 1 回走査して検証します（不正バイトがある場合は `Unmappable`）。
- **通常ファイル限定（FIFO 等での非ブロック保証）**: マッピング対象は通常ファイル（regular file）に限られます。ディレクトリ・名前付きパイプ（FIFO）・デバイスファイルを指定した場合はブロックすることなく即座に `Io` エラーとして拒否されます。
- **列優先（Fortran 順）と Safetensors 対応**: Fortran 順の `.npy` ファイルも転置コピーを行わず、列優先ストライドを持つ `Tensor.View` としてそのままゼロコピーで公開されます。また `mmap_entry name path` は Safetensors ファイル全体のヘッダー整合性を検証したうえで、指定名テンソルの領域をマッピングします。

### リージョンによる寿命保証と注意点

`TensorIO.view` のシグネチャ `ref { r } MappedTensor -> Tensor.View<'a> { r }` により、返却されたビューの生存期間は借用元の `MappedTensor` を決して超えられません。

```text
def leak :: own TensorIO.MappedTensor -> Tensor.View<f64>
fn leak mapped = TensorIO.view (ref mapped)
// error[E1013]: cannot return a reference to a local value
```

- ビューが生存している間に `MappedTensor` をムーブまたは破棄しようとすると `E1014` で拒否されます。
- `TensorIO.view` の戻り値型 `'a` がファイル側の実際の `dtype` と一致しない場合は、要素アクセス前に**実行時トラップ**となります。事前に `mapped_dtype` で確認するか、`mmap_as` を用いて `Result` として検査してください。
- `MappedTensor` は `Drop` 型であるため、スコープ終了時に自動でアンマップされます。明示的な `IO { ... }` コンピュテーション式の `let!` 境界をまたいで保持することはできません（`E1005`）が、直接実行の `io def` や `def main` では通常の `let` 束縛でそのまま扱えます。コールバック完了時に確実にアンマップしたい場合は `with_mmap`（コールバック型 `io (ref MappedTensor -> 'a)`、外部ローカル変数の借用も可能）を使用します。
- マッピング中に外部プロセスが対象ファイルを切り詰めた（truncate）場合、失われたページへアクセスした時点で OS シグナル（`SIGBUS` 等）によりプロセスが終了します（POSIX `mmap` の仕様。Windows ではマップ中のファイル切り詰め自体が OS により拒否されます）。なお、書き込み可能なメモリマップは提供していません。

## エラー型（`TensorIO.Error`）

| エラーケース | 発生条件 |
| --- | --- |
| `Io error` | ファイルシステムや OS レベルの失敗（`Os.Error`：ファイル不在、権限不足、通常ファイル以外の指定、WASI でのマップ呼び出し等） |
| `Codec error` | フォーマット不正または期待する `dtype` との不一致（`TensorCodec.Error`） |
| `Unmappable reason` | ファイル自体は妥当だがゼロコピーでマップできない（ビッグエンディアン、要素境界の非整列、`0` / `1` 以外のバイトを含む `bool`） |

## 引数の順序

[標準ライブラリの設計規約](../conventions.md)に従い、書き出し対象のビュー・`Raw`・テンソル配列、および読み取り対象の `MappedTensor` が常に**最後の引数**となります。ファイルパス・形式指定・オプション・エントリ名はその前に置きます（例: `save path view`、`save_archive format path tensors`、`save_text options path view`、`mmap_as dtype path`、`mmap_entry name path`、`with_mmap path body`）。

## 公開関数一覧（全 15 関数）

### 1. ファイル読み書き（8 関数、`io def`、要 `fs` 権限）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `TensorIO.save` | `(TensorElement<'a>, Copy<'a>) => string -> ref Tensor.View<'a> -> Result<unit, Error>` | テンソルビューを `.npy` ファイルへ書き出す |
| `TensorIO.load` | `TensorElement<'a> => string -> Result<Tensor<'a>, Error>` | `.npy` ファイルを期待型 `'a` のテンソルとして読み込む |
| `TensorIO.save_raw` | `string -> ref TensorCodec.Raw -> Result<unit, Error>` | 型消去表現 `Raw` を `.npy` ファイルへ書き出す |
| `TensorIO.load_raw` | `string -> Result<TensorCodec.Raw, Error>` | `.npy` ファイルをファイル側の `dtype` のまま `Raw` として読み込む |
| `TensorIO.save_archive` | `own TensorCodec.ArchiveFormat -> string -> ref [(string * TensorCodec.Raw)] -> Result<unit, Error>` | 指定した `ArchiveFormat`（Safetensors / `.npz`）で名前付きテンソル列をファイルへ書き出す |
| `TensorIO.load_archive` | `string -> Result<TensorCodec.Archive, Error>` | `.npz` / Safetensors ファイルを自動判別して読み込み `Archive` を構築 |
| `TensorIO.save_text` | `Display<'a> => own TensorCodec.CsvOptions -> string -> ref Tensor.View<'a> -> Result<unit, Error>` | 0〜2 次元ビューを CSV / TSV ファイルへ書き出す |
| `TensorIO.load_text` | `Parse<'a> => own TensorCodec.CsvOptions -> string -> Result<Tensor<'a>, Error>` | CSV / TSV ファイルを 2 次元テンソルとして読み込む |

### 2. 読み取り専用メモリマップ（7 関数）

`mmap`・`mmap_as`・`mmap_entry`・`with_mmap` の 4 関数は `io def` であり、パッケージ権限 `fs` を要します。マッピング済みハンドルに対する `mapped_dtype`・`mapped_shape`・`view` の 3 関数は権限不要の純粋参照操作です。

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `TensorIO.mmap` | `string -> Result<MappedTensor, Error>` | `.npy` ファイルを読み取り専用でメモリマップする（`io def`） |
| `TensorIO.mmap_as` | `own TensorCodec.Dtype -> string -> Result<MappedTensor, Error>` | 期待する `Dtype` の一致も検証して `.npy` をメモリマップする（`io def`） |
| `TensorIO.mmap_entry` | `string -> string -> Result<MappedTensor, Error>` | Safetensors 内の指定名テンソル（`name`・`path` の順）をメモリマップする（`io def`） |
| `TensorIO.with_mmap` | `string -> io (ref MappedTensor -> 'a) -> Result<'a, Error>` | `.npy` をマップしてコールバックを実行し、戻る前に確実にアンマップする（`io def`） |
| `TensorIO.mapped_dtype` | `ref MappedTensor -> TensorCodec.Dtype` | マッピング済みテンソルの `Dtype` を取得 |
| `TensorIO.mapped_shape` | `ref { r } MappedTensor -> ref { r } [i64]` | マッピング済みテンソルの形状スライスを共有借用で取得 |
| `TensorIO.view` | `TensorElement<'a> => ref { r } MappedTensor -> Tensor.View<'a> { r }` | データコピーなしの読み取り専用 `Tensor.View` を取得（型不一致時はトラップ） |

## 関連項目

- [TensorCodec](./tensor-codec.md)
- [Tensor](../numeric/tensor.md)
- [File](../sys/file.md)
- [Os](../sys/os.md)
- [ライフタイムとリージョン](../../ownership/lifetimes.md)
- [Drop と自動リソース解放](../../ownership/drop.md)
- [標準ライブラリの設計規約と引数順序](../conventions.md)
