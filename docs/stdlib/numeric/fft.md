# Fft

`Fft` は、任意長の離散フーリエ変換（DFT）および逆変換を $O(n \log n)$ の計算量で実行する opt-in 標準モジュールです。1 次元の複素・実数・エルミート対称変換、2 次元および N 次元変換、サンプリング周波数ビン生成とゼロ周波数シフト、反復実行向けの不変プラン `Fft.Plan<'a>`、ならびにバッチ軸をマルチコア並列化する `*_parallel` 関数を提供します。外部 C ライブラリに依存しない純粋な Tsuzuri 実装であり、ネイティブと WebAssembly の全ターゲットでビット単位に一致する結果を返します。

複素数値型については [`Complex`](complex.md) を、入出力となる多次元配列およびビューについては [`Tensor`](tensor.md) を参照してください。

## 要点

- 入力は共有借用ビュー `ref Tensor.View<Complex<'a>>`（実数順変換では `ref Tensor.View<'a>`）を受け取り、新しい所有 `Tensor` を返します。要素型 `'a` は `Elementary<'a>`（`f32` または `f64`）に対応します。
- 順変換は $X_k = \sum_{j=0}^{n-1} x_j e^{-2\pi i jk/n}$、逆変換は $x_j = \frac{1}{n}\sum_{k=0}^{n-1} X_k e^{2\pi i jk/n}$ で定義されます。正規化係数の配分は `Fft.Norm`（既定は NumPy と同一の `Backward`: 順変換 $1$、逆変換 $1/n$）で選択できます。
- 素因数が 2・3・5 のみで構成される変換長には混合基数（基数 4・2・3・5）Cooley–Tukey カーネルを直接適用し、大きな素因数を含む任意長（素数長など）には Bluestein のチャープ Z 変換アルゴリズムを用いることで、すべての長さに対して $O(n \log n)$ を保証します。
- 不正な軸番号・長さ 0 の変換軸・長さ不一致などの実行時エラーはトラップではなく `Result<_, Fft.Error>` として型安全に返却されます。
- 可変スライスへ書き込む `exec_into` / `exec_mut` および並列版 `*_parallel` を除く全公開関数は `pure def` として定義されています。

## 引数の順序

[標準ライブラリの設計規約](../conventions.md)に従い、変換対象のテンソルビュー `ref Tensor.View` を常に**最後の引数**に取ります。対象軸番号（`fwd_axis 0 view`）、出力長（`c2r_len 5 view`）、変換オプション（`fwd_with options view`）、事前計算プラン（`exec plan view`）はいずれもビューの前に置きます。事前確保バッファへ書き込む `exec_into plan input work output` および `exec_mut plan work data` では、最終的な書き込み先となる排他借用スライスが最後の引数です。なお、`freq spacing n` や `plan n direction` のような構築関数には処理対象ビューがないため対象外です。

## 基本的な使い方

実数信号の周波数解析と復元には `Fft.r2c` と `Fft.c2r` を組み合わせます。

```tsuzuri run=dc%3D10%20bins%3D3%20back%3D[1,%202,%203,%204]
let signal = Tensor.of_array [4] [1.0, 2.0, 3.0, 4.0]
let dc =
    match Fft.r2c (Tensor.view signal) with
    | Result.Ok spectrum ->
        let terms = Tensor.as_array spectrum
        $"dc={terms[0].re} bins={terms.length}"
    | Result.Error problem -> $"{problem}"
let back =
    match Fft.r2c (Tensor.view signal) with
    | Result.Ok spectrum ->
        match Fft.c2r (Tensor.view spectrum) with
        | Result.Ok samples -> $"{Tensor.to_array samples}"
        | Result.Error problem -> $"{problem}"
    | Result.Error problem -> $"{problem}"
$"{dc} back={back}"
```

複素信号の順変換・逆変換には `Fft.fwd` と `Fft.inv` を使用します。

```tsuzuri run=true
let x = Tensor.of_array [4] [Complex.of 1.0 0.0, Complex.of 1.0 0.0, Complex.of 1.0 0.0, Complex.of 1.0 0.0]
match Fft.fwd (Tensor.view x) with
| Result.Ok y ->
    let s = Tensor.as_array y
    s[0].re == 4.0 && s[1].re == 0.0 && s[2].re == 0.0 && s[3].re == 0.0
| Result.Error _ -> false
```

## データ型・オプション・正規化モード

| 型 | 定義・役割 |
| --- | --- |
| `Fft.Norm` | 正規化モード共用体（`Eq` 実装）。`Backward`（順変換 $1$・逆変換 $1/n$、既定）、`Ortho`（双方 $1/\sqrt{n}$ のユニタリ正規化）、`Forward`（順変換 $1/n$・逆変換 $1$） |
| `Fft.Direction` | プランの変換方向共用体（`Eq` 実装）。`Direct`（指数符号 $-$ の順変換）または `Inverse`（指数符号 $+$ の逆変換） |
| `Fft.Options` | 1 次元変換設定 `{ axis: i64, n: Maybe<i64>, norm: Fft.Norm }`。負の `axis` は末尾軸からの相対指定、`n = None` は入力軸長をそのまま使用 |
| `Fft.NdOptions` | N 次元変換設定 `{ axes: Maybe<[i64]>, shape: Maybe<[i64]>, norm: Fft.Norm }`。`axes = None` は全軸（`shape` が $k$ 要素の場合は末尾 $k$ 軸）を対象とする |
| `Fft.Plan<'a>` | 特定の変換長 `n` と方向に対する回転因子・置換表・Bluestein フィルタを事前計算した不変・オペークレコード。内部可変状態を持たないため複数スレッドから同時に共有借用可能 |
| `Fft.Error` | `EmptyAxis axis` \| `InvalidAxis (axis, rank)` \| `RepeatedAxis axis` \| `InvalidLength n` \| `LengthMismatch (expected, found)`（`Eq`・`Display` 実装） |

`Options.n`（または `NdOptions.shape` の各要素）が入力軸長より大きい場合は末尾がゼロパディングされ、小さい場合は先頭 `n` 要素のみに切り詰められます。既定値コンストラクタとして `Fft.options ()` は `{ axis: -1, n: Maybe.None, norm: Fft.Norm.Backward }`、`Fft.nd_options ()` は `{ axes: Maybe.None, shape: Maybe.None, norm: Fft.Norm.Backward }` を返します。

```tsuzuri run=terms%3D4%20first%3D0.5
let x = Tensor.of_array [2] [Complex.of 1.0 0.0, Complex.of 1.0 0.0]
let opts = Fft.Options { axis: 0, n: Maybe.Some 4, norm: Fft.Norm.Forward }
match Fft.fwd_with opts (Tensor.view x) with
| Result.Ok y ->
    let terms = Tensor.as_array y
    $"terms={terms.length} first={terms[0].re}"
| Result.Error problem -> $"{problem}"
```

## 公開関数一覧（全 48 関数）

特記のない限り、変換関数はすべて型クラス制約 `Elementary<'a> =>` を持ちます（`shift` / `ishift` 系 4 関数は `Copy<'a> =>`、`freq`・`rfreq`・`options`・`nd_options` は型パラメータなし）。

### 1. 1 次元複素 FFT（6 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Fft.fwd` | `ref Tensor.View<Complex<'a>> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 最終軸（`axis = -1`）に沿った 1 次元複素順変換 |
| `Fft.fwd_axis` | `i64 -> ref Tensor.View<Complex<'a>> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 指定軸に沿った 1 次元複素順変換 |
| `Fft.fwd_with` | `Fft.Options -> ref Tensor.View<Complex<'a>> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 軸・変換長・正規化モードを指定した 1 次元複素順変換 |
| `Fft.inv` | `ref Tensor.View<Complex<'a>> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 最終軸に沿った 1 次元複素逆変換 |
| `Fft.inv_axis` | `i64 -> ref Tensor.View<Complex<'a>> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 指定軸に沿った 1 次元複素逆変換 |
| `Fft.inv_with` | `Fft.Options -> ref Tensor.View<Complex<'a>> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 軸・変換長・正規化モードを指定した 1 次元複素逆変換 |

### 2. 1 次元実数・エルミート対称 FFT（11 関数）

実数列の離散フーリエ変換はエルミート対称性（$X_{n-k} = \overline{X_k}$）を持つため、`r2c` は非冗長な前半 `n / 2 + 1` 個の複素周波数成分のみを返します（偶数長の `r2c` は長さ `n / 2` の複素 FFT 1 回へ帰着して高速に計算されます）。逆変換 `c2r` の既定出力長は入力長 `m` に対して偶数長 `2 * (m - 1)` となるため、元の信号長が奇数の場合は `c2r_len` または `c2r_with` で出力長 `n` を明示します。NumPy と同様、`c2r` では直流成分（第 0 項）および偶数長時のナイキスト成分（第 `n / 2` 項）の虚部は無視されます。

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Fft.r2c` | `ref Tensor.View<'a> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 最終軸に沿った実数順変換（出力軸長 `n / 2 + 1`） |
| `Fft.r2c_axis` | `i64 -> ref Tensor.View<'a> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 指定軸に沿った実数順変換 |
| `Fft.r2c_with` | `Fft.Options -> ref Tensor.View<'a> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 軸・入力点数・正規化を指定した実数順変換 |
| `Fft.c2r` | `ref Tensor.View<Complex<'a>> -> Result<Tensor<'a>, Fft.Error>` | `r2c` スペクトルからの実数逆変換（出力軸長 `2 * (m - 1)`） |
| `Fft.c2r_len` | `i64 -> ref Tensor.View<Complex<'a>> -> Result<Tensor<'a>, Fft.Error>` | 出力実数点数 `n` を明示した `c2r` |
| `Fft.c2r_with` | `Fft.Options -> ref Tensor.View<Complex<'a>> -> Result<Tensor<'a>, Fft.Error>` | 軸・出力点数・正規化を指定した `c2r` |
| `Fft.h2r` | `ref Tensor.View<Complex<'a>> -> Result<Tensor<'a>, Fft.Error>` | 時間領域でエルミート対称な信号（先頭 `m` 項）の実数スペクトル変換（出力軸長 `2 * (m - 1)`） |
| `Fft.h2r_len` | `i64 -> ref Tensor.View<Complex<'a>> -> Result<Tensor<'a>, Fft.Error>` | 出力スペクトル長 `n` を指定した `h2r` |
| `Fft.h2r_with` | `Fft.Options -> ref Tensor.View<Complex<'a>> -> Result<Tensor<'a>, Fft.Error>` | 軸・出力長・正規化を指定した `h2r` |
| `Fft.r2h` | `ref Tensor.View<'a> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 実数スペクトルに対する `h2r` の逆変換（出力軸長 `n / 2 + 1`） |
| `Fft.r2h_with` | `Fft.Options -> ref Tensor.View<'a> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 軸・入力長・正規化を指定した `r2h` |

なお、`h2r` は複素共役を取った入力に対するスケーリング反転版の `c2r`、`r2h` は `r2c` の複素共役に対応します（既定の `Backward` では `h2r` が無スケール、`r2h` が $1/n$ 倍となります）。

```tsuzuri run=[2,%202,%202]
let half = Tensor.of_array [2] [Complex.of 6.0 0.0, Complex.of 0.0 0.0]
match Fft.c2r_len 3 (Tensor.view half) with
| Result.Ok samples -> $"{Tensor.to_array samples}"
| Result.Error problem -> $"{problem}"
```

### 3. 2 次元・N 次元 FFT（12 関数）

`fwd2` / `inv2` / `r2c2` / `c2r2` は末尾 2 軸を、`fwdn` / `invn` / `r2cn` / `c2rn` は全軸を対象として、指定された軸リストの末尾側から順に変換を適用します。実数多次元変換（`r2c2` / `r2cn`）では末尾の対象軸のみが実数変換（出力軸長 `n / 2 + 1`）となり、残りの軸には複素変換が適用されます。

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Fft.fwd2` / `Fft.inv2` | `ref Tensor.View<Complex<'a>> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 末尾 2 軸の 2 次元複素順変換・逆変換 |
| `Fft.fwdn` / `Fft.invn` | `ref Tensor.View<Complex<'a>> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 全軸に対する N 次元複素順変換・逆変換 |
| `Fft.fwdn_with` / `Fft.invn_with` | `Fft.NdOptions -> ref Tensor.View<Complex<'a>> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 対象軸・各軸長・正規化を指定した N 次元複素順変換・逆変換 |
| `Fft.r2c2` / `Fft.r2cn` | `ref Tensor.View<'a> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 2 次元・N 次元の実数順変換 |
| `Fft.c2r2` / `Fft.c2rn` | `ref Tensor.View<Complex<'a>> -> Result<Tensor<'a>, Fft.Error>` | 2 次元・N 次元の実数逆変換（最終軸の既定出力長は `2 * (m - 1)`） |
| `Fft.r2cn_with` | `Fft.NdOptions -> ref Tensor.View<'a> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 対象軸・各軸長・正規化を指定した N 次元実数順変換 |
| `Fft.c2rn_with` | `Fft.NdOptions -> ref Tensor.View<Complex<'a>> -> Result<Tensor<'a>, Fft.Error>` | 対象軸・各軸出力長（奇数長復元時に必須）・正規化を指定した N 次元実数逆変換 |

```tsuzuri run=[2,%203]%20true
let image = Tensor.of_array [2, 4] [1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0]
match Fft.r2c2 (Tensor.view image) with
| Result.Ok spectrum ->
    let view = Tensor.view spectrum
    let shape = Array.copy (Tensor.shape view)
    match Fft.c2r2 view with
    | Result.Ok back -> $"{shape} {Tensor.to_array back == Tensor.to_array (Tensor.own (Tensor.view image))}"
    | Result.Error problem -> $"{problem}"
| Result.Error problem -> $"{problem}"
```

### 4. 周波数ビン生成・ゼロ周波数シフト・既定オプション（8 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Fft.freq` | `f64 -> i64 -> Tensor<f64>` | 標本間隔 `spacing`・点数 `n` に対する離散フーリエ周波数ビン（`0, 1, ...` に続き負周波数、単位 `1 / (n * spacing)`。`n <= 0` はトラップ） |
| `Fft.rfreq` | `f64 -> i64 -> Tensor<f64>` | `r2c` に対応する非負周波数ビン（長さ `n / 2 + 1`、`n <= 0` はトラップ） |
| `Fft.shift` | `Copy<'a> => ref Tensor.View<'a> -> Tensor<'a>` | 全軸について直流成分（周波数 0）を中央へ循環シフト（添字 `i` を `(i + n / 2) % n` へ移動） |
| `Fft.shift_axes` | `Copy<'a> => [i64] -> ref Tensor.View<'a> -> Result<Tensor<'a>, Fft.Error>` | 指定軸のみに `shift` を適用 |
| `Fft.ishift` | `Copy<'a> => ref Tensor.View<'a> -> Tensor<'a>` | `shift` の逆シフト（奇数長の軸でも正確に元の配置へ戻す） |
| `Fft.ishift_axes` | `Copy<'a> => [i64] -> ref Tensor.View<'a> -> Result<Tensor<'a>, Fft.Error>` | 指定軸のみに `ishift` を適用 |
| `Fft.options` | `unit -> Fft.Options` | 1 次元変換の既定オプションレコードを返す |
| `Fft.nd_options` | `unit -> Fft.NdOptions` | N 次元変換の既定オプションレコードを返す |

> **引数順の注意**: `Fft.freq spacing n` および `Fft.rfreq spacing n` は、標本間隔 `spacing` が第 1 引数、点数 `n` が第 2 引数です（NumPy の `np.fft.fftfreq(n, d)` とは逆順です）。

```tsuzuri run=[0,%200.25,%20-0.5,%20-0.25]%20[-0.5,%20-0.25,%200,%200.25]
let frequencies = Fft.freq 1.0 4
let centered = Fft.shift (Tensor.view frequencies)
$"{Tensor.as_array frequencies} {Tensor.as_array centered}"
```

### 5. 事前計算プラン `Fft.Plan`（7 関数）

同一長の変換を繰り返し実行する場合は、`Fft.plan` で回転因子テーブル・桁反転置換・Bluestein チャープフィルタを 1 回だけ構築し、`exec` 系関数で再利用できます。`exec_into` および `exec_mut` は呼び出し側が用意した作業スライス `work` を使用するため、実行中のヒープ確保が一切発生しません。

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Fft.plan` | `i64 -> Fft.Direction -> Result<Fft.Plan<'a>, Fft.Error>` | 長さ `n` と変換方向のプランを構築（正規化は `Backward`、`n <= 0` は `InvalidLength`） |
| `Fft.plan_with` | `Fft.Norm -> i64 -> Fft.Direction -> Result<Fft.Plan<'a>, Fft.Error>` | 正規化モード・長さ `n`・変換方向を指定してプランを構築 |
| `Fft.plan_len` | `ref Fft.Plan<'a> -> i64` | プランに設定された変換長 `n` を取得 |
| `Fft.plan_work_len` | `ref Fft.Plan<'a> -> i64` | `exec_into` / `exec_mut` に必要な作業バッファ `work` の最小要素数を取得 |
| `Fft.exec` | `ref Fft.Plan<'a> -> ref Tensor.View<Complex<'a>> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 最終軸（長さ `n`）にプランを適用し、新しいテンソルを返す |
| `Fft.exec_into` | `ref Fft.Plan<'a> -> ref [Complex<'a>] -> ref mut [Complex<'a>..] -> ref mut [Complex<'a>..] -> Result<unit, Fft.Error>` | 長さ `n` の `input` を変換して `output` スライスへ書き込む（ヒープ確保 0 回） |
| `Fft.exec_mut` | `ref Fft.Plan<'a> -> ref mut [Complex<'a>..] -> ref mut [Complex<'a>..] -> Result<unit, Fft.Error>` | 長さ `n` の連続バッチ列 `data` をその場でインプレース変換する（ヒープ確保 0 回） |

作業バッファ `work` には `plan_work_len plan` 以上の長さを持つ可変スライスを渡し、呼び出し完了後の `work` の内容は未規定となります。1 つの `Fft.Plan` を複数スレッドで共有する際は、スレッドごとに独立した `work` と出力スライスを確保してください。

```tsuzuri run=[3,%20-1]
let made: Result<Fft.Plan<f64>, Fft.Error> = Fft.plan 2 Fft.Direction.Direct
let input = [Complex.of 1.0 0.0, Complex.of 2.0 0.0]
let mut work = [Complex.of 0.0 0.0, Complex.of 0.0 0.0]
let mut output = [Complex.of 0.0 0.0, Complex.of 0.0 0.0]
match made with
| Result.Ok plan ->
    match Fft.exec_into plan input (ref mut work) (ref mut output) with
    | Result.Ok _ -> $"{Array.map (\z -> z.re) output}"
    | Result.Error problem -> $"{problem}"
| Result.Error problem -> $"{problem}"
```

### 6. マルチコア並列 FFT（4 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Fft.fwd_parallel` / `Fft.inv_parallel` | `ref Tensor.View<Complex<'a>> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 最終軸に沿った 1 次元スライス群を CPU コア間で並列に順変換・逆変換 |
| `Fft.fwd2_parallel` / `Fft.inv2_parallel` | `ref Tensor.View<Complex<'a>> -> Result<Tensor<Complex<'a>>, Fft.Error>` | 末尾 2 軸の行方向・列方向スライス群をそれぞれ並列に順変換・逆変換 |

内部では [`Parallel.for_each_chunk_with`](../sync/parallel.md) を用いて 1 チャンクあたり 16,384 要素以上の粒度でバッチ軸を分割します。各 1 次元スライスの演算自体は逐次版と完全に同一であるため、得られる結果およびエラーの値は `fwd` / `fwd2` と完全に一致します（シングルスレッドの WebAssembly 環境では自動的に逐次実行へフォールバックします。バッチ軸を持たない単一 1 次元配列自体の内部並列分割は行いません）。

```tsuzuri run=true
let x = Tensor.init [3, 4] (\i -> Complex.of (i as f64) 0.0)
match (Fft.fwd_parallel (Tensor.view x), Fft.fwd (Tensor.view x)) with
| (Result.Ok parallel, Result.Ok serial) -> parallel == serial
| _ -> false
```

## エラー条件と入力検証

```tsuzuri run=axis%200%20has%20no%20elements%20to%20transform%20/%20axis%202%20is%20out%20of%20bounds%20for%20rank%201
let empty: Tensor<Complex<f64>> = Tensor.of_array [0] []
let line = Tensor.of_array [2] [Complex.of 1.0 0.0, Complex.of 2.0 0.0]
let first =
    match Fft.fwd (Tensor.view empty) with
    | Result.Error problem -> $"{problem}"
    | Result.Ok _ -> "ok"
let second =
    match Fft.fwd_axis 2 (Tensor.view line) with
    | Result.Error problem -> $"{problem}"
    | Result.Ok _ -> "ok"
$"{first} / {second}"
```

- **`EmptyAxis axis`**: 変換対象軸の長さ（または明示した出力長 `n`）が `0` の場合（変換対象外のバッチ軸が長さ `0` であればエラーにならず空テンソルが返ります）。
- **`InvalidAxis (axis, rank)`**: 指定された軸番号がテンソルのランク範囲外である場合（ランク `0` のスカラーテンソルに対する変換も含みます）。
- **`RepeatedAxis axis`**: `NdOptions.axes` に同一軸が重複して指定された場合（NumPy と異なり、同一軸への暗黙の二重変換ではなくエラーとして検出します）。
- **`InvalidLength n`**: 負の変換長、または `0` 以下のプラン長が指定された場合。
- **`LengthMismatch (expected, found)`**: `NdOptions.shape` と `axes` の要素数不一致、プラン長と入力スライス長の不一致、または作業バッファ `work` の要素数不足。

## 数値精度と決定論的実行保証

- **高精度な回転因子生成**: 回転因子 $e^{\pm 2\pi i k/n}$ は反復乗算ではなく、整数演算で角度を第 1 八分円へ折りたたんだうえで倍精度 `Math.cos` / `Math.sin` を 1 回ずつ評価し、対象の要素型へ単一丸めして算出します。そのため長大な変換長でも累積誤差が生じず、$k = n/4$ などの軸上の点では厳密な `0` および `±1` が得られます。
- **Bluestein チャープ位相の厳密剰余**: Bluestein アルゴリズムにおけるチャープ位相は $k^2 \bmod 2n$ を整数演算で厳密に求めてから評価するため、単精度 `f32` で大きなインデックス $k$ を扱う際も位相精度が劣化しません。
- **ターゲット・最適化間のビット一致**: `fast-math`・浮動小数点再結合・暗黙の FMA 融合を一切行わないため、同一入力に対してネイティブと WebAssembly、`-O0` と `-O3` のすべてでビット単位に同一の出力が得られます（NumPy の `pocketfft` とは内部アルゴリズムが異なるため、丸め誤差の範囲で一致しますが最終ビットまでは一致しません）。

## 現在の制限事項

- SIMD 専用バタフライカーネル、GPU オフロード、および FFTW・Apple Accelerate 等の外部ネイティブライブラリ接続は備えていません。
- 窓関数（Hann / Hamming 等）、短時間フーリエ変換（STFT）、離散コサイン変換（DCT）は含まれていません。
- 並列版 `*_parallel` は既定の `Backward` 正規化・末尾軸固定となっています（任意の軸や正規化で並列変換したい場合は、事前に [`Tensor.permute`](tensor.md) 等で対象軸を末尾へ移動してください）。

## 関連項目

- [Complex](complex.md)
- [Tensor](tensor.md)
- [Math](math.md)
- [Polynomial](polynomial.md)
- [Parallel](../sync/parallel.md)
- [標準ライブラリの設計規約と引数順序](../conventions.md)
