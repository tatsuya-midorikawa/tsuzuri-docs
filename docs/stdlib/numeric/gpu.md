# Gpu

`Gpu` は、要素並列のスカラーカーネルから WGSL（WebGPU）および SPIR-V（Vulkan）コンピュートシェーダーを抽出し、CPU 参照実装・WebGPU・Vulkan、およびコスト見積りに基づく自動選択バックエンド（`Gpu.Auto`）上で実行する**実験的（experimental）**な標準モジュールです。

> [!WARNING]
> `Gpu` モジュールは実験的機能です。明示的に `Gpu.WebGpu` や `Gpu.Vulkan` を要求して利用不能だった場合に暗黙で CPU へフォールバックすることはなく、必ず `Result.Error Gpu.Unavailable`（または未対応カーネル実行時の明示的トラップ）として報告されます。また、現在のバッファは呼び出しのたびにホスト・デバイス間で転送と完了同期を行う設計であり、GPU デバイスメモリ常駐バッファはまだ提供されていません。

パッケージマニフェストで権限（capabilities）を制限している場合、`request`・`init`・`map`・`map2`・`reduce`・`matmul`（と各 `*_relaxed`）・`last_backend`・`surface`・`resize`・`present` の呼び出しには `gpu` 権限が必要です（[パッケージ管理](../../modules/packages.md)参照）。

## 要点

- バックエンド指定子 `Gpu.Backend` には `CpuReference`・`WebGpu`・`Vulkan`・`Cuda`・`Metal`・`Auto` があります。`CpuReference` と `Auto` は常に `Result.Ok` を返し、`Cuda` と `Metal` は現在常に `Result.Error Gpu.Unavailable` を返します。
- 単項の `init`・`map` に加え、2 入力要素単位演算 `Gpu.map2`（等長または長さ 1 のスカラーブロードキャスト）、256 レーン完全二分木による多段縮約 `Gpu.reduce`、および 64×64 レジスタブロック共有メモリタイル（16×16 ワークグループ・1 スレッドあたり 4×4 出力）による 2 次元行列積 `Gpu.matmul` と、それぞれの緩和精度版 `*_relaxed` を提供します。
- 厳密 API（`Gpu.init`・`Gpu.map`・`Gpu.map2`・`Gpu.reduce`・`Gpu.matmul`）は、言語の整数折り返しや IEEE 754 丸め・符号付きゼロ・非正規化数をビット単位で再現できるカーネルのみを GPU 上で実行します（WebGPU は `i32` / `i32u`、Vulkan はそれに加えて `shaderInt64` 対応時の `i64` / `i64u`、および `VK_KHR_shader_float_controls` 申告と実行時適合プローブの双方を通過したデバイスでの `f32`）。
- 浮動小数点の積和融合・再結合・非正規化数フラッシュ・2.5 ULP 除算を許容して GPU 実行したい場合は、名前で明示的に分離された緩和 API（`Gpu.init_relaxed`・`Gpu.map_relaxed`・`Gpu.map2_relaxed`・`Gpu.reduce_relaxed`・`Gpu.matmul_relaxed`、および `--emit wgsl-relaxed` / `--emit spirv-relaxed`）を選択します。
- macOS では、`Gpu.surface`・`Gpu.present`・`Gpu.resize` が Vulkan か WebGPU のデバイスでピクセルバッファを CAMetalLayer に提示します（[ウィンドウに表示する](#ウィンドウに表示するmacos)）。GPU のライブラリは、`.app` の `Contents/Frameworks` に同梱したものも探します（[`.app` に同梱する](#app-に同梱するmacos)）。
- `Gpu.Auto` は論理デバイスを事前オープンせず、呼び出しごとに演算量と転送要素数のコストモデルから「CPU 参照」と「統合 GPU 上の Vulkan」のどちらで実行するかを動的に選択します（`matmul` / `matmul_relaxed` では $O(M K N)$ 演算と $O(M K + K N + M N)$ 転送を分離見積りするため、大規模行列積は自動的に Vulkan へオフロードされます。実際に選ばれたバックエンドは `Gpu.last_backend ()` で確認できます）。

## 引数の順序

[標準ライブラリの設計規約](../conventions.md)では、`Gpu.Device` はリソースハンドルの免除カテゴリに属するため、共有借用 `ref Gpu.Device` が第 1 引数に置かれ、対象の `Gpu.Buffer<'a>` は `Gpu.map (ref device) f buffer`・`Gpu.map2 (ref device) f (ref left) (ref right)`・`Gpu.reduce (ref device) init f (ref buffer)`・`Gpu.matmul (ref device) m k n (ref left) (ref right)`・`Gpu.to_array buffer` のとおり最後の引数に置かれます。書き込む対象の `Gpu.Surface` も最後で、`Gpu.present (ref pixels) (ref mut surface)`・`Gpu.resize width height (ref mut surface)` です（`Gpu.surface (ref device) width height layer` は `Surface` を作る関数です）。ただし、カーネル抽出を伴う関数群（`init`・`map`・`map2`・`reduce`・`matmul`・各 `*_relaxed`・`from_array`）は直接の完全適用が必須であり、`|>` による部分適用形式も `E1018` となる点に注意してください（`Gpu.to_array` はパイプライン利用が可能です）。

## 基本的な使い方（CPU 参照・明示的フォールバック・`Gpu.Auto`）

`Gpu.WebGpu` や `Gpu.Vulkan` を要求した場合、デバイス非対応時は `Result.Error Gpu.Unavailable` が返るため、CPU 参照へ切り替えるかどうかを呼び出し側で明示的に記述できます。

```tsuzuri run=explicit%3D35%20auto_sum%3D18%20cuda%3Dunavailable
def step_kernel :: i32 -> i32
fn step_kernel x = x * 3i32 + 1i32

def run_on :: ref Gpu.Device -> i32
fn run_on dev =
    let buf = Gpu.init dev 5 step_kernel
    let arr = Gpu.to_array buf
    Array.sum (ref arr)

let explicit = match Gpu.request Gpu.Vulkan with
    | Result.Ok dev -> run_on (ref dev)
    | Result.Error Gpu.Unavailable ->
        let cpu = Result.get (Gpu.request Gpu.CpuReference)
        run_on (ref cpu)

let auto_dev = Result.get (Gpu.request Gpu.Auto)
let init_buf = Gpu.init (ref auto_dev) 4 (\i -> i * i)
let auto_buf = Gpu.map (ref auto_dev) (\v -> v + 1i32) init_buf
let auto_sum = auto_buf |> Gpu.to_array |> Array.sum
let _which = Gpu.last_backend ()

let cuda_state = match Gpu.request Gpu.Cuda with
    | Result.Ok _ -> "ok"
    | Result.Error Gpu.Unavailable -> "unavailable"

$"explicit={explicit} auto_sum={auto_sum} cuda={cuda_state}"
```

## データ型と公開関数一覧（全 18 関数）

### データ型

```text
union Backend = CpuReference | WebGpu | Vulkan | Cuda | Metal | Auto
union Error   = Unavailable
record Device         // 不透明・非 Copy レコード（ref Gpu.Device として渡す）
record Buffer<'a>     // 不透明・非 Copy レコード（map / map_relaxed / to_array でムーブ消費、map2 / reduce / matmul は ref 借用）
record Surface        // 不透明・非 Copy レコード（macOS の CAMetalLayer への提示先。破棄で layer の参照を返す）
```

### 公開関数一覧

`init`・`map`・`map2`・`reduce`・`matmul`・各 `*_relaxed`・`from_array` はカーネル抽出の対象となるため、部分適用や関数値としての束縛は行えず、呼び出し箇所ですべての引数を揃えて呼び出す必要があります（違反時は `E1018`）。また、レーン数およびバッファ長の有効範囲は `0 <= count <= 2,147,483,647` です。

| 関数 | シグネチャ | 失敗・トラップ条件 | 説明 |
| --- | --- | --- | --- |
| `Gpu.request` | `Gpu.Backend -> Result<Gpu.Device, Gpu.Error>` | 未対応・機能不足は `Error Unavailable` | 指定バックエンドのデバイスハンドルを要求 |
| `Gpu.backend` | `ref Gpu.Device -> Gpu.Backend` | なし | デバイス要求時に指定された `Backend` を返す（`Auto` デバイスなら `Auto`） |
| `Gpu.last_backend` | `unit -> Gpu.Backend` | なし | 非 CPU バックエンドを含むプログラムで直前の操作を実行した実バックエンドを返す（初期値は `CpuReference`） |
| `Gpu.init` | `ref Gpu.Device -> i64 -> (i32 -> 'a) -> Gpu.Buffer<'a>` | `count` 範囲外・非対応カーネル実行時にトラップ | インデックス `0 ..< count`（`i32`）から厳密セマンティクスでバッファを生成 |
| `Gpu.map` | `Copy<'a> => ref Gpu.Device -> ('a -> 'b) -> Gpu.Buffer<'a> -> Gpu.Buffer<'b>` | 非対応カーネル実行・デバイス上限超過でトラップ | バッファを消費し、各要素に厳密カーネルを適用した新バッファを返す |
| `Gpu.init_relaxed` | `ref Gpu.Device -> i64 -> (i32 -> 'a) -> Gpu.Buffer<'a>` | `count` 範囲外・デバイスエラーでトラップ | GPU 上で `f32` / `f16` の緩和浮動小数点規則を許可してバッファを生成（CPU 参照では厳密評価） |
| `Gpu.map_relaxed` | `Copy<'a> => ref Gpu.Device -> ('a -> 'b) -> Gpu.Buffer<'a> -> Gpu.Buffer<'b>` | デバイスエラーでトラップ | GPU 上で緩和浮動小数点規則を許可して各要素を変換（CPU 参照では厳密評価） |
| `Gpu.map2` | `(Copy<'a>, Copy<'b>) => ref Gpu.Device -> ('a -> 'b -> 'c) -> ref Gpu.Buffer<'a> -> ref Gpu.Buffer<'b> -> Gpu.Buffer<'c>` | 非互換なバッファ長・上限超過・非対応カーネルでトラップ | 2 つのバッファを要素単位（または長さ 1 スカラーブロードキャスト）で厳密結合した新バッファを返す |
| `Gpu.map2_relaxed` | `(Copy<'a>, Copy<'b>) => ref Gpu.Device -> ('a -> 'b -> 'c) -> ref Gpu.Buffer<'a> -> ref Gpu.Buffer<'b> -> Gpu.Buffer<'c>` | 非互換なバッファ長・デバイスエラーでトラップ | 緩和浮動小数点規則を許可した 2 入力結合 |
| `Gpu.reduce` | `Copy<'a> => ref Gpu.Device -> 'a -> ('a -> 'a -> 'a) -> ref Gpu.Buffer<'a> -> 'a` | 上限超過・非対応カーネルでトラップ | 256 レーン完全二分木の多段縮約を行い `combine identity reduced` を返す（空バッファは `identity`）。ストライド二分木で非隣接ペアを結合するため `combine` は結合律に加えて**可換律**も満たす必要がある |
| `Gpu.reduce_relaxed` | `Copy<'a> => ref Gpu.Device -> 'a -> ('a -> 'a -> 'a) -> ref Gpu.Buffer<'a> -> 'a` | デバイスエラーでトラップ | 緩和浮動小数点規則を許可した 256 レーン二分木縮約（同じく `combine` は結合律・可換律を満たす必要がある） |
| `Gpu.matmul` | `Numeric<'a> => ref Gpu.Device -> i64 -> i64 -> i64 -> ref Gpu.Buffer<'a> -> ref Gpu.Buffer<'a> -> Gpu.Buffer<'a>` | 寸法不一致・上限超過・非対応レーンでトラップ | 行優先 2 次元行列積 `[m, k] × [k, n] -> [m, n]`（64×64 レジスタブロックタイル、`NoContraction` と `p = 0 ..< k` 昇順加算、`k == 0` はゼロ行列、WebGPU 既定ワークグループ上限での最大寸法は `4,194,240`） |
| `Gpu.matmul_relaxed` | `Numeric<'a> => ref Gpu.Device -> i64 -> i64 -> i64 -> ref Gpu.Buffer<'a> -> ref Gpu.Buffer<'a> -> Gpu.Buffer<'a>` | 寸法不一致・デバイスエラーでトラップ | 緩和浮動小数点規則を許可した 64×64 レジスタブロック共有メモリタイル行列積 |
| `Gpu.from_array` | `Copy<'a> => ref Gpu.Device -> ref ['a] -> Gpu.Buffer<'a>` | なし | ホスト配列を複製して `Buffer<'a>` を作成 |
| `Gpu.to_array` | `Gpu.Buffer<'a> -> ['a]` | なし | バッファを消費してホスト配列 `['a]` を取り出す |
| `Gpu.surface` | `ref Gpu.Device -> i64 -> i64 -> ref ObjC.Object -> Result<Gpu.Surface, Gpu.Error>` | `CpuReference`・`Auto`・未対応・上限超過は `Error Unavailable`。CAMetalLayer でない layer、1 未満の大きさでトラップ | CAMetalLayer に `width`×`height` 画素の surface を作る（macOS） |
| `Gpu.resize` | `i64 -> i64 -> ref mut Gpu.Surface -> Result<unit, Gpu.Error>` | 上限超過・今は作れない layer は `Error Unavailable`。1 未満の大きさでトラップ | スワップチェーンを新しい大きさで作り直す |
| `Gpu.present` | `ref Gpu.Buffer<i32u> -> ref mut Gpu.Surface -> Result<unit, Gpu.Error>` | 今は提示できない surface は `Error Unavailable`。ピクセル数の不一致・デバイスの喪失でトラップ | `0xAARRGGBB` のピクセルを drawable にコピーして提示する（FIFO） |

```tsuzuri run=relaxed_sum%3D3.5%20roundtrip%3D%5B7%2C%208%2C%209%5D%20mm%3D%5B19%2C%2022%2C%2043%2C%2050%5D%20red%3D36
let dev = Result.get (Gpu.request Gpu.CpuReference)
let rbuf = Gpu.init_relaxed (ref dev) 4 (\i -> (i as f32) * 0.5f32 + 0.125f32)
let rsum = Array.sum (Gpu.to_array rbuf)
let copy_buf = Gpu.from_array (ref dev) [7, 8, 9]
let a = Gpu.from_array (ref dev) [1, 2, 3, 4]
let b = Gpu.from_array (ref dev) [5, 6, 7, 8]
let s = Gpu.map2 (ref dev) (\x y -> x + y) (ref a) (ref b)
let red = Gpu.reduce (ref dev) 0 (\x y -> x + y) (ref s)
let mm = Gpu.to_array (Gpu.matmul (ref dev) 2 2 2 (ref a) (ref b))
$"relaxed_sum={rsum} roundtrip={Gpu.to_array copy_buf} mm={mm} red={red}"
```

## バックエンド別の対応型・カーネル制約・シェーダー出力

カーネルコールバックには環境をキャプチャしない静的な関数またはラムダのみを指定でき、内部で使用できるのはスカラー局所変数・算術/ビット/比較演算・キャスト・`if` 分岐・既知の純粋スカラー関数呼び出しに限られます（ループ・再帰・ヒープ確保・借用・`assert` は `E1018`、式ノード上限や WGSL の 127 段ネスト上限超過は `E1017`）。整数の `/`・`%` および累乗 `**` は GPU シェーダーで言語のトラップコントラクトを再現できないため全バックエンドで拒否されます。

| バックエンド / CLI 出力 | 厳密モード対応レーン | 緩和モード（`*_relaxed`）対応レーン | 実行時ライブラリ・ターゲット要件 |
| --- | --- | --- | --- |
| `CpuReference` | `i32`, `i32u`, `i64`, `i64u`, `f16`, `f32`, `f64` | 同左（常に厳密評価） | 追加依存なし（全プラットフォーム・WASM 対応） |
| `WebGpu` / `--emit wgsl[-relaxed]` | `i32`, `i32u` | `i32`, `i32u`, `f32`, `f16`（要 `shader-f16`） | ネイティブは `wgpu-native` v29 を動的ロード（`TSUZURI_WEBGPU_LIBRARY`、macOS は `.app` の `Contents/Frameworks` も）、WASM は `--wasm-feature webgpu` + JSPI ホスト |
| `Vulkan` / `--emit spirv[-relaxed]` | `i32`, `i32u`, `i64`/`i64u`（要 `shaderInt64`）, `f32`（要 float controls + 27 レーン適合プローブ通過、`f32` の `/` は不可） | `i32`, `i32u`, `f32`（`/` 可、`f32`→整数キャスト不可） | ネイティブ専用。Vulkan ローダーを安全パス（macOS は `.app` の `Contents/Frameworks` を先に）または `TSUZURI_VULKAN_LIBRARY` から動的ロード |
| `Auto` | カーネル単位で `CpuReference` または統合 GPU の `Vulkan` を自動選択 | 同左 | コスト閾値は `TSUZURI_GPU_AUTO_MIN_WORK`、判定ログは `TSUZURI_GPU_DEBUG=1` で確認可能 |

単一のエクスポート関数 `export def kernel :: ...` のみを持つソースファイルに対して `tsuzuri build Kernel.tz --emit wgsl`（または `wgsl-relaxed` / `spirv` / `spirv-relaxed`）を実行すると、外部シェーダーコンパイラに依存せず決定論的な WGSL / SPIR-V 1.3 コンピュートシェーダーを直接出力できます。

## ウィンドウに表示する（macOS）

`Gpu.surface`・`Gpu.present`・`Gpu.resize` は、`Gpu.Buffer<i32u>` のピクセルを CAMetalLayer に提示します。描画パイプラインやシェーダーの API ではなく、計算したピクセルバッファをコピーして表示するだけです。デバイスは `Gpu.Vulkan`（MoltenVK）か `Gpu.WebGpu`（wgpu-native）で、`CpuReference`・`Auto` のデバイスでは `Gpu.surface` が `Result.Error Gpu.Unavailable` になります（CPU には切り替えません）。

```tsuzuri
@c_layout
record CGPoint { x: f64, y: f64 }

@c_layout
record CGSize { width: f64, height: f64 }

@c_layout
record CGRect { origin: CGPoint, size: CGSize }

@trusted
extern class NSObject : ObjC.Object

@trusted
@link(framework = "QuartzCore")
extern class CAMetalLayer : NSObject {
    class layer :: unit -> Self
    "setFrame:" set_frame :: CGRect -> unit
    "setContentsScale:" set_contents_scale :: f64 -> unit
}

def main :: unit -> i32 = \() ->
    let layer = CAMetalLayer.layer ()
    CAMetalLayer.set_contents_scale (ref layer) 1.0
    CAMetalLayer.set_frame (ref layer) (CGRect { origin: CGPoint { x: 0.0, y: 0.0 }, size: CGSize { width: 2.0, height: 1.0 } })
    match Gpu.request Gpu.Vulkan with
    | Result.Error Gpu.Unavailable -> 1
    | Result.Ok device ->
        match Gpu.surface (ref device) 2 1 (ObjC.upcast (ref layer)) with
        | Result.Error Gpu.Unavailable -> 2
        | Result.Ok made -> {
            let mut surface = made;
            // 赤と青の 2 画素（0xAARRGGBB）。
            let pixels = Gpu.from_array (ref device) [0xFFFF0000i32u, 0xFF0000FFi32u];
            match Gpu.present (ref pixels) (ref mut surface) with
            | Result.Ok _ -> 0
            | Result.Error Gpu.Unavailable -> 3
        }
```

- **画素**: 1 要素が 1 画素の `0xAARRGGBB`（メモリの並びは B・G・R・A。`BGRA8Unorm`）で、並びは左上から行ごとです。要素の数が `width * height` でなければトラップします。sRGB の非線形の色空間で、値を変換せずに提示します（ガンマの変換をしません）。両方のバックエンドで同じ並び・向きです。
- **待機動作**: 提示の方式は FIFO です。`Gpu.present` は drawable が空くまで（最大でおよそ 1 フレーム）待機し、ピクセルのコピーが終わってから提示します。
- **提示できないとき**: surface が古くなった、失われた、タイムアウト、または layer のサイズと合わない（suboptimal）ときは `Result.Error Gpu.Unavailable` です。`Gpu.resize` で新しい大きさにしてから、提示し直します。MoltenVK は、layer の `bounds` と `contentsScale` から求めた大きさが surface と違うと suboptimal を返します（その画素は提示されます）。ビューの大きさが変わったら、layer と surface の両方の大きさを合わせてください。デバイスの喪失はトラップします。
- **コントラクト**: `layer` が CAMetalLayer でない（実行時に確かめます）、大きさが 1 未満のときはトラップします。どちらの辺も 65,536 画素を超える大きさと、デバイスの上限を超える大きさは `Result.Error Gpu.Unavailable` です。surface は、生きている間 `layer` の参照を 1 つ持ちます。
- **破棄**: `Gpu.Surface` を破棄すると、ランタイムの surface を解放し、layer の参照を返します。この `Drop` は予約モジュール名 `GpuSurface` の std モジュールにあり、ソースに `Gpu.surface`・`Gpu.resize`・`Gpu.present` か型の名前 `Surface`（修飾の有無を問わない）が現れたプログラムだけが読み込みます（`Gpu` は常に読み込むモジュールなので、ほかのプログラムに破棄を持たせないためです）。
- **スレッド**: `Gpu.Surface` は所有の値で、tzroutine へ移せますが（Send）、共有はできません（Sync でなく、共有の借用もほかのスレッドへ渡せません）。layer を作ってビューに付けるのは AppKit のコードで、メインスレッドで行います（[MainThread](../sync/mainthread.md)）。
- **コスト**: 1 回の提示で `width * height * 4` byte をホストから GPU へコピーします。`Gpu.Buffer` はホストのメモリにあるので、Gpu で計算した画素は、計算の読み戻しと提示の書き込みで 2 回境界を越えます。性能は測っていません。
- **target**: `tsuzuri check` はどの target でも受け入れます。`build`・`run` は macOS（`aarch64-apple-darwin`）だけで、ほかの native の target は `E2002` `platform_unsupported_api`、WebAssembly は `E2000` `wasm_gpu_surface_unsupported` です。layer を作る Objective-C のコードは、それより先に `E1008` になります。
- **確かめた範囲**: Apple M1 Max の MoltenVK 1.4.2 と Homebrew の wgpu-native 29.0.1.1（バージョン 0 を返すため `TSUZURI_WEBGPU_LIBRARY` で明示指定）で、ウィンドウに入れない CAMetalLayer への提示と画素の読み戻しを確かめました。ウィンドウに付けた layer、ほかの GPU と OS では確かめていません。

## `.app` に同梱する（macOS）

ランタイムは、GPU のライブラリを `dlopen` で探します。環境変数（`TSUZURI_VULKAN_LIBRARY`・`TSUZURI_WEBGPU_LIBRARY`）がなければ、実行ファイルの実パス（シンボリックリンクを解決したもの）が `<名前>.app/Contents/MacOS/<ファイル>` のときに限り、まずその `.app` の `Contents/Frameworks` を探し、次に Homebrew の場所（`/opt/homebrew/lib`・`/usr/local/lib`）を探します。

| バックエンド | `Contents/Frameworks` で探す名前（この順） |
| --- | --- |
| Vulkan | `libvulkan.1.dylib`、`libMoltenVK.dylib` |
| WebGPU | `libwgpu_native.dylib` |

- 作業ディレクトリ、相対パス、`.app` の外の `../Frameworks` は探しません。環境変数は今までどおり最優先で、空の値はそのバックエンドを無効にします。
- **MoltenVK だけを同梱する**のを勧めます。`libMoltenVK.dylib` は単独で動き、ICD の manifest が要りません。Vulkan のローダー（`libvulkan.1.dylib`）を同梱するときは、ドライバの manifest も要ります（確かめていません）。ローダーが読み込めてドライバが見つからないと、同梱した MoltenVK には戻らず `Unavailable` になります。
- Homebrew の wgpu-native はバージョン 0 を返すので、同梱しても受け入れません。公式のリリース（バージョン 29）を同梱してください。
- Hardened Runtime の実行ファイルは、同じ Team ID で署名したライブラリだけを読み込みます。ad-hoc の署名には Team ID がないので拒まれます。Developer ID で、内側から署名してください（[macOS アプリケーションバンドル](../../compiler/macos-app-bundle.md) の `[macos] embed`、[プラットフォーム](../../compiler/platforms.md)）。ライブラリの検証を外す entitlement は勧めません。
- `TSUZURI_GPU_DEBUG=1` のとき、`Contents/Frameworks` にファイルがあるのに読み込めない理由（`dlerror()`。署名の Team ID の違いなど）を標準エラーに出します。

## 現在の制限事項

- `Gpu.Cuda` と `Gpu.Metal` は未実装であり、常に `Unavailable` を返します。
- GPU デバイスメモリ上に常駐するバッファはまだなく、各操作（`init`・`map`・`map2`・`reduce`・`matmul`）の呼び出しごとにホスト配列との転送とフェンス完了待ちが発生します。
- ユーザー定義コールバックで任意の多次元添字やループを直接記述する機能はなく、行列積と縮約は組み込み操作 `Gpu.matmul` / `Gpu.reduce` を用います。
- `Gpu.Auto` のコストモデル定数は Apple Silicon 統合 GPU（MoltenVK）での実測に基づく経験則であり、離散 GPU や WebGPU は `Auto` の自動選択対象に含まれません。
- 提示は macOS の CAMetalLayer だけです。Windows（HWND）・Linux（Wayland・X11）のサーフェス、描画のパイプライン・シェーダー・テクスチャーの API、文字の描画、計算の結果を読み戻さずに提示する経路はありません。

## 関連項目

- [Simd](simd.md)
- [Matrix](matrix.md)
- [Parallel](../sync/parallel.md)
- [Result](../core/result.md)
- [パッケージ管理](../../modules/packages.md)
- [コンパイラオプション](../../compiler/options.md)
- [WebAssembly](../../compiler/webassembly.md)
- [標準ライブラリの設計規約](../conventions.md)
