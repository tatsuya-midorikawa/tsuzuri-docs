# Linalg

`Linalg` は、[`Tensor`](tensor.md) および `Tensor.View` 上で動作する移植可能な線形代数・テンソル縮約・行列分解・連立一次方程式求解・特異値分解（SVD）・最小二乗法・固有値計算を提供する opt-in 標準モジュールです。外部の C / Fortran ライブラリを一切リンクせず、ネイティブ（macOS・Linux・Windows）と WebAssembly の全ターゲットで決定的に動作します。

外部の BLAS・LAPACK 実装（Apple Accelerate、OpenBLAS、Intel MKL 等）を明示的に呼び出す高速バックエンドについては [`Blas / Lapack`](blas-lapack.md)、2 次元専用の固定ランク行列型については [`Matrix`](matrix.md) を参照してください。

## 要点

- **移植可能・決定的**: すべてのアルゴリズムは純 Tsuzuri で実装されており、WebAssembly を含む全ターゲットで外部リンクなしに同一の丸め規則・決定的な結果を得られます。外部ライブラリを呼び出す [`Blas` / `Lapack`](blas-lapack.md) への暗黙の切り替えや自動フォールバックは行いません。
- **バッチ次元対応**: `matmul`・`lu`・`cholesky`・`qr`・`solve`・`inv`・`slogdet`・`det`・`svd`・`eigh` などの主要ルーチンは、末尾 2 軸を行列とみなす 3 軸以上のバッチテンソルにも対応します（`Blas` / `Lapack` は 1〜2 軸専用）。
- **ビュー入力と事前確保出力**: 入力はすべて `ref Tensor.View<'a>`（または `einsum` の `ref [Tensor.View<'a>]`）を受け取り、転置ビューやスライスビューをコピーなしで直接渡せます。事前確保済みの `ref mut Tensor.Mut<'a>` へ結果を格納する `Linalg.matmul_into` は、`Linalg.matmul` と同一の軸昇格・バッチブロードキャスト規則で中間結果を確保・計算したうえで出力先へコピー格納します。
- **失敗は `Result`**: 形状不一致・非正方行列・特異行列・非正定値・反復未収束・不正な `einsum` 添字指定はすべて `Result<_, Linalg.Error>` として返却されます。

## 引数の順序

[標準ライブラリの設計規約](../conventions.md)に従い、単一のテンソルビューを操作する関数では処理対象の `ref Tensor.View` を**最後の引数**に配置します。モード・ノルム種別・軸番号・許容閾値などの設定引数は対象ビューの前に置きます（例: `Linalg.qr Linalg.QrMode.Reduced view`、`Linalg.matrix_power 3 view`、`Linalg.pinv 1e-12 view`）。

2 つのビューを受け取る二項演算や連立方程式求解では数式の左右順（`Linalg.matmul left right`、`Linalg.solve coefficients rhs`）を維持し、出力先ビューへ書き込む `Linalg.matmul_into left right out` では書き込み先 `out` を最後に置きます。

## データ型とエラー型

```text
union Error =
    | ShapeMismatch of ([i64] * [i64])
    | NotSquare of [i64]
    | SingularMatrix
    | NotPositiveDefinite
    | DidNotConverge
    | InvalidEinsum of string
    | InvalidRank of i64
    deriving (Eq)             // instance Display<Error> 実装済み

union QrMode = Reduced | Complete deriving (Eq)
union Triangle = Lower | Upper deriving (Eq)
union VectorNorm = L1 | L2 | Inf | NegInf | P of f64 deriving (Eq)
union MatrixNorm = Frobenius | One | Infinity | Nuclear | Spectral deriving (Eq)

record SvdOptions { full_matrices: bool } deriving (Eq)

record LstsqResult<'a> {
    solution: Tensor<'a>,
    residuals: Tensor<'a>,
    rank: Tensor<i64>,
    singular_values: Tensor<'a>,
}
```

## 基本的な使い方

行列積・アインシュタイン縮約（`einsum`）・連立一次方程式求解・特異値分解の実行例です。

```tsuzuri run=prod%3D%5B58%2C%2064%2C%20139%2C%20154%5D%20trace_ab%3D212
let a = Tensor.of_array [2, 3] [1.0, 2.0, 3.0, 4.0, 5.0, 6.0]
let b = Tensor.of_array [3, 2] [7.0, 8.0, 9.0, 10.0, 11.0, 12.0]
let va = Tensor.view a
let vb = Tensor.view b
let prod = match Linalg.matmul va vb with
    | Result.Ok c -> Tensor.to_array c
    | Result.Error _ -> []
let trace_ab = match Linalg.einsum "ik,ki->" [va, vb] with
    | Result.Ok s -> (Tensor.to_array s)[0]
    | Result.Error _ -> -1.0
$"prod={prod} trace_ab={trace_ab}"
```

連立一次方程式 $3x + y = 5,\ x + 2y = 5$ の求解と行列式の計算例です。

```tsuzuri run=true
let a = Tensor.of_array [2, 2] [3.0, 1.0, 1.0, 2.0]
let rhs = Tensor.of_array [2] [5.0, 5.0]
let va = Tensor.view a
let ok_solve = match Linalg.solve va (Tensor.view rhs) with
    | Result.Ok x ->
        let xs = Tensor.to_array x
        Math.abs (xs[0] - 1.0) < 1e-12 && Math.abs (xs[1] - 2.0) < 1e-12
    | Result.Error _ -> false
let ok_det = match Linalg.det va with
    | Result.Ok d -> Math.abs ((Tensor.to_array d)[0] - 5.0) < 1e-12
    | Result.Error _ -> false
ok_solve && ok_det
```

## 公開関数一覧（全 46 関数）

### 1. 行列積・内積・外積・クロネッカー積・対角・縮約（20 関数）

| 関数 | シグネチャ | 計算量（代表値） | 説明 |
| --- | --- | --- | --- |
| `Linalg.matmul` | `Numeric<'a> => ref Tensor.View<'a> -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(m \cdot k \cdot n)$ | ベクトル・行列・バッチテンソルの行列積（NumPy `matmul` 互換の軸昇格・バッチブロードキャスト、$B$ パネルパッキングとキャッシュタイル化高速経路つき） |
| `Linalg.matmul_parallel` | `(Numeric<'a>, Send<'a>) => ref Tensor.View<'a> -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(m \cdot k \cdot n)$ | 形状のみでチャンク境界が決まるゼロコピー入力共有データ並列版 `matmul`（スレッド数によらず `matmul` とビット完全一致） |
| `Linalg.matmul_into` | `Numeric<'a> => ref Tensor.View<'a> -> ref Tensor.View<'a> -> ref mut Tensor.Mut<'a> -> Result<unit, Error>` | $O(m \cdot k \cdot n)$ | `matmul` と同一の軸昇格・バッチブロードキャスト規則で計算した積を事前確保済みの書き込み可能ビュー `out` へコピー格納（中間結果の確保とコピーを伴う） |
| `Linalg.matmul_complex` | `(Float<'a>, Neg<'a>) => ref Tensor.View<Complex<'a>> -> ref Tensor.View<Complex<'a>> -> Result<Tensor<Complex<'a>>, Error>` | $O(m \cdot k \cdot n)$ | 複素テンソルの行列積（共役を取らない通常の積） |
| `Linalg.dot` | `Numeric<'a> => ref Tensor.View<'a> -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(n)$〜$O(m \cdot k \cdot n)$ | 1 次元同士は内積スカラーテンソル `[]`、2 次元同士は行列積、一般ランクは `left` 末尾軸と `right` 最後から 2 番目の軸の縮約 |
| `Linalg.vdot` | `Numeric<'a> => ref Tensor.View<'a> -> ref Tensor.View<'a> -> Result<'a, Error>` | $O(N)$ | 平坦化した全要素同士の内積スカラー |
| `Linalg.vdot_complex` | `(Float<'a>, Neg<'a>) => ref Tensor.View<Complex<'a>> -> ref Tensor.View<Complex<'a>> -> Result<Complex<'a>, Error>` | $O(N)$ | 第 1 引数の複素共役を取るエルミート内積 $\sum \overline{a_i} b_i$ |
| `Linalg.inner` | `Numeric<'a> => ref Tensor.View<'a> -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(N \cdot k)$ | 両入力の最終軸同士を縮約する一般化内積 |
| `Linalg.outer` | `Numeric<'a> => ref Tensor.View<'a> -> ref Tensor.View<'a> -> Tensor<'a>` | $O(m \cdot n)$ | 入力を平坦化したベクトル同士の外積行列 `[m, n]` |
| `Linalg.outer_complex` | `(Float<'a>, Neg<'a>) => ref Tensor.View<Complex<'a>> -> ref Tensor.View<Complex<'a>> -> Tensor<Complex<'a>>` | $O(m \cdot n)$ | 複素ベクトルの外積行列 `[m, n]`（共役なし） |
| `Linalg.kron` | `Numeric<'a> => ref Tensor.View<'a> -> ref Tensor.View<'a> -> Tensor<'a>` | $O(\lVert A \rVert_0 \cdot \lVert B \rVert_0)$ | クロネッカー積 $A \otimes B$ |
| `Linalg.cross` | `Numeric<'a> => i64 -> ref Tensor.View<'a> -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(N)$ | 指定軸 `axis`（長さ 2 または 3）に沿った 3 次元/2 次元ベクトル外積 |
| `Linalg.diagonal_view` | `i64 -> i64 -> i64 -> ref Tensor.View<'a> -> Result<Tensor.View<'a>, Error>` | $O(1)$ | `offset`, `axis1`, `axis2` で指定した 2 軸の対角成分をゼロコピーで参照する `Tensor.View` |
| `Linalg.diagonal` | `Copy<'a> => i64 -> i64 -> i64 -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(\min(m, n))$ | `diagonal_view` の対角要素を連続バッファへコピーした所有 `Tensor` |
| `Linalg.trace` | `Numeric<'a> => i64 -> i64 -> i64 -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(\min(m, n))$ | `offset`, `axis1`, `axis2` で指定した 2 軸の対角和 |
| `Linalg.tensordot` | `Numeric<'a> => ([i64] * [i64]) -> ref Tensor.View<'a> -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | 縮約寸法積に比例 | 指定した軸リスト対 `(axes_a, axes_b)` に沿う一般テンソル縮約 |
| `Linalg.tensordot_complex` | `(Float<'a>, Neg<'a>) => ([i64] * [i64]) -> ref Tensor.View<Complex<'a>> -> ref Tensor.View<Complex<'a>> -> Result<Tensor<Complex<'a>>, Error>` | 縮約寸法積に比例 | 複素テンソルに対する軸指定縮約 |
| `Linalg.einsum_path` | `ref string -> ref [[i64]] -> Result<[(i64 * i64)], Error>` | オペランド数 3〜6 は最小乗算回数木を探索、それ以外は貪欲探索 | アインシュタイン縮約記法 `subscripts` と各オペランド形状列からペアワイズ縮約順序を算出（3〜6 オペランドでは各段の乗算回数合計が最小の縮約木を選択し、同コスト時は決定論的に選択。`...` はオペランドごとの軸数に合わせて右寄せでブロードキャスト） |
| `Linalg.einsum` | `Numeric<'a> => ref string -> ref [Tensor.View<'a>] -> Result<Tensor<'a>, Error>` | 縮約経路に依存 | アインシュタイン縮約記法（例: `"ij,jk->ik"`、`"ii->i"`、`"bij,bjk->bik"`、`"...i,...i->..."`、暗黙出力形式 `"ij,jk"`）の評価。`...` はオペランドごとに右寄せで必要な個数だけバッチ軸として展開 |
| `Linalg.einsum_complex` | `(Float<'a>, Neg<'a>) => ref string -> ref [Tensor.View<Complex<'a>>] -> Result<Tensor<Complex<'a>>, Error>` | 縮約経路に依存 | 複素テンソル列に対するアインシュタイン縮約評価（`...` はオペランドごとの軸数に合わせて右寄せ展開） |

### 2. 行列分解・線形方程式求解・逆行列・行列式・累乗（11 関数）

すべての関数は型クラス制約 `Elementary<'a> =>`（`f32` / `f64`）を持ちます。

| 関数 | シグネチャ | 計算量（$n \times n$） | 説明 |
| --- | --- | --- | --- |
| `Linalg.lu` | `ref Tensor.View<'a> -> Result<(Tensor<'a> * Tensor<'a> * Tensor<'a> * Tensor<i64>), Error>` | $O(n^3)$ | 部分ピボット選択付き LU 分解 $(P, L, U, \text{pivots})$（$A = P L U$、すなわち $P^\top A = L U$） |
| `Linalg.cholesky` | `ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(n^3)$ | 実対称正定値行列のコレスキー分解 $L$（$A = L L^\top$、$B=32$ 左参照 2×2 レジスタブロック化により昇順内積を維持、非正定値は `NotPositiveDefinite`） |
| `Linalg.qr` | `QrMode -> ref Tensor.View<'a> -> Result<(Tensor<'a> * Tensor<'a>), Error>` | $O(m n^2)$ | ハウスホルダー反射による QR 分解 $(Q, R)$（`Reduced` または `Complete`） |
| `Linalg.solve_triangular` | `Triangle -> bool -> ref Tensor.View<'a> -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(n^2 k)$ | 下三角/上三角行列 $T X = B$ の前進・後退代入求解（第 2 引数 `unit_diagonal` が `true` なら対角を 1 とみなす。参照した対角が厳密に `0` または参照範囲に `NaN` を含む場合のみ `SingularMatrix`） |
| `Linalg.lu_solve` | `ref Tensor.View<'a> -> ref Tensor.View<'a> -> ref Tensor.View<i64> -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(n^2 k)$ | 分解済みの $(L, U, \text{pivots})$ を用いた右辺 `rhs` の高速求解（$\lvert U_{k,k} \rvert \le 4 n \varepsilon (\lvert L \rvert \lvert U \rvert)_{k,k}$ となるピボットは `SingularMatrix`） |
| `Linalg.cholesky_solve` | `ref Tensor.View<'a> -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(n^2 k)$ | コレスキー因子 $L$ を用いた $L L^\top X = B$ の求解 |
| `Linalg.solve` | `ref Tensor.View<'a> -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(n^3)$ | 一般正方連立一次方程式 $A X = B$ の求解（ピボット精度消失または厳密ゼロ・`NaN` は `SingularMatrix`） |
| `Linalg.inv` | `ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(n^3)$ | 正方行列の逆行列 $A^{-1}$ |
| `Linalg.slogdet` | `ref Tensor.View<'a> -> Result<(Tensor<'a> * Tensor<'a>), Error>` | $O(n^3)$ | 行列式の符号と絶対値自然対数 $(\text{sign}, \ln \lvert \det A \rvert)$（スケール非依存。厳密なゼロピボット時のみ符号 `0`・`-inf`） |
| `Linalg.det` | `ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(n^3)$ | 正方行列の行列式 $\det A$（スケール非依存。厳密なゼロピボット時のみ `0`） |
| `Linalg.matrix_power` | `i64 -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(n^3 \log \lvert p \rvert)$ | 繰り返し二乗法による正方行列の整数累乗 $A^p$（$p = 0$ は単位行列、$p < 0$ は $A^{-1}$ の累乗） |

### 3. ノルム・特異値分解（SVD）・擬似逆行列・階数・条件数・最小二乗法（9 関数）

すべての関数は型クラス制約 `Elementary<'a> =>`（`f32` / `f64`）を持ちます。

| 関数 | シグネチャ | 計算量（代表値） | 説明 |
| --- | --- | --- | --- |
| `Linalg.norm` | `ref Tensor.View<'a> -> 'a` | $O(N)$ | 全要素のユークリッド（フロベニウス）ノルム $\sqrt{\sum x_i^2}$ |
| `Linalg.vector_norm` | `VectorNorm -> Maybe<i64> -> bool -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(N)$ | ノルム種別（`L1`, `L2`, `Inf`, `NegInf`, `P p`）・対象軸 `axis`（`None` は全要素）・`keepdims` を指定するベクトルノルム |
| `Linalg.svd` | `SvdOptions -> ref Tensor.View<'a> -> Result<(Tensor<'a> * Tensor<'a> * Tensor<'a>), Error>` | $O(\min(m^2 n, m n^2))$ | 特異値分解 $(U, S, V^\top)$（$S$ は降順非負特異値、`full_matrices` で完全/縮小を選択） |
| `Linalg.svdvals` | `ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(\min(m^2 n, m n^2))$ | 降順の特異値ベクトル $S$ のみを計算 |
| `Linalg.pinv` | `'a -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | SVD と同程度 | 相対閾値 `rcond` 未満の特異値を切断するムーア・ペンローズ擬似逆行列 $A^+$ |
| `Linalg.matrix_rank` | `'a -> ref Tensor.View<'a> -> Result<Tensor<i64>, Error>` | SVD と同程度 | 特異値閾値 `tol`（$\le 0$ の場合は自動既定閾値）を超える数値階数 |
| `Linalg.matrix_norm` | `MatrixNorm -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(m n)$ または SVD | 行列ノルム（`Frobenius`, `One`, `Infinity`, `Nuclear`, `Spectral`） |
| `Linalg.cond` | `MatrixNorm -> ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(n^3)$ / SVD | 指定した行列ノルムに基づく条件数 $\kappa(A) = \lVert A \rVert \cdot \lVert A^{-1} \rVert$ |
| `Linalg.lstsq` | `ref Tensor.View<'a> -> ref Tensor.View<'a> -> Result<LstsqResult<'a>, Error>` | $O(\min(m^2 n, m n^2))$ | SVD による線形最小二乗解 $\min_X \lVert A X - B \rVert_2$（解・残差二乗和・有効階数・特異値を格納した `LstsqResult`） |

### 4. 対称・エルミート・一般固有値分解（6 関数）

| 関数 | シグネチャ | 計算量（$n \times n$） | 説明 |
| --- | --- | --- | --- |
| `Linalg.eigh` | `Elementary<'a> => ref Tensor.View<'a> -> Result<(Tensor<'a> * Tensor<'a>), Error>` | $O(n^3)$ | 実対称行列の固有値（昇順）と正規直交固有ベクトル列行列 $(w, V)$（$A V = V \operatorname{diag}(w)$） |
| `Linalg.eigvalsh` | `Elementary<'a> => ref Tensor.View<'a> -> Result<Tensor<'a>, Error>` | $O(n^3)$ | 実対称行列の昇順固有値ベクトルのみを計算 |
| `Linalg.eigh_complex` | `(Elementary<'a>, Neg<'a>) => ref Tensor.View<Complex<'a>> -> Result<(Tensor<'a> * Tensor<Complex<'a>>), Error>` | $O(n^3)$ | 複素エルミート行列の実固有値（昇順）とユニタリ固有ベクトル列行列 $(w, V)$ |
| `Linalg.eigvalsh_complex` | `(Elementary<'a>, Neg<'a>) => ref Tensor.View<Complex<'a>> -> Result<Tensor<'a>, Error>` | $O(n^3)$ | 複素エルミート行列の昇順実固有値のみを計算 |
| `Linalg.eig` | `(Elementary<'a>, Neg<'a>) => ref Tensor.View<'a> -> Result<(Tensor<Complex<'a>> * Tensor<Complex<'a>>), Error>` | $O(n^3)$ | 一般実正方行列の複素固有値と右固有ベクトル列行列 $(w, V)$（QR 反復） |
| `Linalg.eigvals` | `(Elementary<'a>, Neg<'a>) => ref Tensor.View<'a> -> Result<Tensor<Complex<'a>>, Error>` | $O(n^3)$ | 一般実正方行列の複素固有値ベクトルのみを計算 |

## `Linalg` と `Blas` / `Lapack` の使い分け

| 観点 | `Linalg`（本ページ） | [`Blas` / `Lapack`](blas-lapack.md) |
| --- | --- | --- |
| ターゲット | 全ターゲット（macOS・Linux・Windows・wasm32・wasm64） | ネイティブ専用（WebAssembly は `E1008`） |
| 外部リンク | 不要（単一バイナリで完結） | 利用者が Accelerate / OpenBLAS 等をリンク |
| 再現性 | 全環境でビット単位に決定的 | ライブラリ・CPU・スレッド数により丸めが変動しうる |
| バッチ次元 | 3 軸以上のバッチテンソルに対応 | 1〜2 軸のみ対応 |
| 大規模密行列の速度 | 移植可能な単一スレッド実装 | ベンダー最適化 SIMD・マルチスレッド実装 |

## 関連項目

- [Tensor](tensor.md)
- [Blas / Lapack](blas-lapack.md)
- [Matrix](matrix.md)
- [Complex](complex.md)
- [Polynomial](polynomial.md)
