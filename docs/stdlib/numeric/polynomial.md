# Polynomial

`Polynomial` は、1 変数多項式の評価・四則演算・微分・不定積分・最小二乗フィッティング・求根、ならびにチェビシェフ（Chebyshev）級数およびルジャンドル（Legendre）級数の評価・フィッティングを提供する opt-in 標準モジュールです。すべての公開関数は副作用のない `pure def` として定義されています。

最小二乗フィッティングと求根は [`Tensor`](tensor.md) 上の線形代数ルーチン（特異値分解 SVD による最小二乗法、およびコンパニオン行列の一般固有値計算）に基づいており、多項式の根は [`Complex`](complex.md) の配列として返されます。

## 要点

- 多項式の係数は**昇べきの順**（低次から高次）の配列 `['a]` で表現します。たとえば `[1.0, 2.0, 3.0]` は $1 + 2x + 3x^2$ を表します（`numpy.polynomial` パッケージと同一の順序であり、最高次を先頭に置く旧来の `np.polyval` / `np.polyfit` とは逆順です）。空配列 `[]` は零多項式として扱われます。
- 標本点や観測値ベクトルには 1 次元ビュー `ref Tensor.View<'a>` を受け取り、求根結果は `[Complex<'a>]` を返します。要素型 `'a` は `Elementary<'a>`（`f32` または `f64`）に対応します。
- 四則演算（`add`・`sub`・`mul`）の結果配列から最高次側の `0` 係数が自動的に除去されることはありません。不要な末尾の微小係数を落とす場合は `Polynomial.trim` を明示的に呼び出します。
- ゼロ多項式による除算・次元不一致・収束失敗などのエラーは `Result<_, Polynomial.Error>` で返却されます。一方、負の指数・負の微分階数・負の許容差は事前条件違反としてトラップします。

## 引数の順序

[標準ライブラリの設計規約](../conventions.md)に従い、単一の多項式を操作する関数では係数配列 `ref ['a]` を**最後の引数**に取ります。評価点（`eval x coeffs`）、指数（`pow 2 coeffs`）、積分定数（`integ_const k coeffs`）はいずれも係数配列の前に置きます。2 つの多項式を取る `add`・`sub`・`mul`・`divmod` は数式どおり左オペランド・右オペランド（被除数・除数）の順です。また、テンソルビューを処理対象とする関数ではビューが末尾に置かれ、`eval_tensor coeffs points` は評価点ビューが最後、`fit degree points values` は目的変数ビュー `values` が最後になります。

## 基本的な使い方

```tsuzuri run=value%3D17%20product%3D[3,%2011,%2019,%2015]%20slope%3D[2,%206]
let p = [1.0, 2.0, 3.0]
let value = Polynomial.eval 2.0 p
let product = Polynomial.mul p [3.0, 5.0]
let slope = Polynomial.deriv p
$"value={value} product={product} slope={slope}"
```

観測データに対する最小二乗フィッティングや求根は `Result` を返します。

```tsuzuri run=true
let x = Tensor.of_array [4] [0.0, 1.0, 2.0, 3.0]
let y = Tensor.of_array [4] [1.0, 3.0, 7.0, 13.0]
match Polynomial.fit 2 (Tensor.view x) (Tensor.view y) with
| Result.Ok c -> Math.abs (c[0] - 1.0) < 1e-10 && Math.abs (c[1] - 1.0) < 1e-10 && Math.abs (c[2] - 1.0) < 1e-10
| Result.Error _ -> false
```

## 公開関数一覧（全 23 関数）

すべての公開関数は型クラス制約 `Elementary<'a> =>` を持ちます（`roots` のみ `Neg<'a>` も要求）。

### 1. 多項式の評価（3 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Polynomial.eval` | `'a -> ref ['a] -> 'a` | ホーナー法（Horner's method）により実数点 `x` で多項式を評価 |
| `Polynomial.eval_complex` | `Complex<'a> -> ref ['a] -> Complex<'a>` | 実係数多項式を複素数点 `z` で評価 |
| `Polynomial.eval_tensor` | `ref ['a] -> ref Tensor.View<'a> -> Tensor<'a>` | ビューの各要素で多項式を評価し、同一形状のテンソルを返す |

### 2. 四則演算・累乗・係数トリミング（6 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Polynomial.add` | `ref ['a] -> ref ['a] -> ['a]` | 多項式の加算（長さは長い方の入力長、最低 1 要素） |
| `Polynomial.sub` | `ref ['a] -> ref ['a] -> ['a]` | 多項式の減算 `left - right` |
| `Polynomial.mul` | `ref ['a] -> ref ['a] -> ['a]` | 多項式の乗算（係数配列の離散畳み込み） |
| `Polynomial.divmod` | `ref ['a] -> ref ['a] -> Result<(['a] * ['a]), Polynomial.Error>` | 多項式の整除による `(商, 剰余)`。除数が零多項式のときは `ZeroDivisor` |
| `Polynomial.pow` | `i64 -> ref ['a] -> ['a]` | 非負整数べき `exponent` による累乗（負の指数はトラップ） |
| `Polynomial.trim` | `'a -> ref ['a] -> ['a]` | 最高次側から絶対値が `tolerance` 以下の係数を除去（最低 1 要素は残す。`tolerance < 0` はトラップ） |

`divmod` は被除数・除数の最高次側にある厳密な `0.0` 係数を内部で除いたうえで筆算を実行し、除数より低次の剰余を返します。

```tsuzuri run=[1,%201]%20[2]
match Polynomial.divmod [3.0, 2.0, 1.0] [1.0, 1.0] with
| Result.Ok (quotient, remainder) -> $"{quotient} {remainder}"
| Result.Error problem -> $"{problem}"
```

### 3. 微分と不定積分（4 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Polynomial.deriv` | `ref ['a] -> ['a]` | 1 階導関数の係数配列を返す（定数多項式の導関数は `[0]`） |
| `Polynomial.deriv_n` | `i64 -> ref ['a] -> ['a]` | `order` 階導関数の係数配列を返す（`order < 0` はトラップ） |
| `Polynomial.integ` | `ref ['a] -> ['a]` | 定数項を `0` とする原始関数（不定積分）を返す |
| `Polynomial.integ_const` | `'a -> ref ['a] -> ['a]` | $x = 0$ での値（定数項）を `constant` とする原始関数を返す |

### 4. 根からの構築と求根（3 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Polynomial.from_roots` | `ref ['a] -> ['a]` | 指定した実根列を持つモニック多項式 $\prod_i (x - r_i)$ の係数を構築 |
| `Polynomial.from_roots_complex` | `ref [Complex<'a>] -> [Complex<'a>]` | 指定した複素根列を持つモニック複素多項式の係数を構築 |
| `Polynomial.roots` | `ref ['a] -> Result<[Complex<'a>], Polynomial.Error>` | 全複素根を実部昇順・虚部昇順で返す |

`roots` は最高次側の厳密な `0.0` 係数を除去したのち、コンパニオン行列を平衡化してから固有値分解により全根を求めます（定数および零多項式は空配列 `[]`、1 次式は直接除算で算出します）。各根は係数への微小な相対摂動（後方安定性）に相当する条件数に応じた精度で求まり、重複度 $m$ の重根や悪条件な近接根では精度が低下します。反復法が収束しなかった場合は `Solver Linalg.Error.DidNotConverge` を返します。

```tsuzuri run=-2+0i%201+0i%203+0i
match Polynomial.roots [6.0, -5.0, -2.0, 1.0] with
| Result.Ok found -> $"{Complex.of (Math.round found[0].re) (Math.round found[0].im)} {Complex.of (Math.round found[1].re) (Math.round found[1].im)} {Complex.of (Math.round found[2].re) (Math.round found[2].im)}"
| Result.Error problem -> $"{problem}"
```

### 5. ファンデルモンド行列と最小二乗フィッティング（3 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Polynomial.vander` | `i64 -> ref Tensor.View<'a> -> Result<Tensor<'a>, Polynomial.Error>` | 次数 `degree` の昇べきファンデルモンド行列（第 `i` 行が $[1, x_i, x_i^2, \dots, x_i^d]$）を生成 |
| `Polynomial.fit` | `i64 -> ref Tensor.View<'a> -> ref Tensor.View<'a> -> Result<['a], Polynomial.Error>` | 標本点 `points` と値 `values` に対する次数 `degree` の最小二乗多項式係数を算出 |
| `Polynomial.fit_weighted` | `i64 -> ref Tensor.View<'a> -> ref Tensor.View<'a> -> ref Tensor.View<'a> -> Result<['a], Polynomial.Error>` | 重み `weights` 付きで $\sum_i (w_i (y_i - p(x_i)))^2$ を最小化する係数を算出（`degree`・`weights`・`points`・`values` の順） |

条件数の悪化を抑えるため、ファンデルモンド行列の各列をユークリッドノルムで正規化したうえで SVD 最小二乗ソルバーを適用します（NumPy の `polyfit` と同等のスケーリング前処理）。標本点数が係数個数（`degree + 1`）未満の劣決定系では、列を正規化した方程式に対する最小ノルム解（係数に列ノルムを掛けたベクトルのノルムが最小の解）が返されます。

### 6. チェビシェフ・ルジャンドル直交多項式級数（4 関数）

第 1 種チェビシェフ多項式 $T_k(x)$（例: $T_2(x) = 2x^2 - 1$）およびルジャンドル多項式 $P_k(x)$（例: $P_2(x) = (3x^2 - 1)/2$）を基底とする級数の評価と最小二乗フィッティングを行います。評価には数値的に安定な Clenshaw の漸化式を用います。

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Polynomial.cheb_eval` | `'a -> ref ['a] -> 'a` | チェビシェフ級数 $\sum_k c_k T_k(x)$ を点 `x` で評価 |
| `Polynomial.cheb_fit` | `i64 -> ref Tensor.View<'a> -> ref Tensor.View<'a> -> Result<['a], Polynomial.Error>` | 次数 `degree` のチェビシェフ級数による最小二乗フィッティング |
| `Polynomial.leg_eval` | `'a -> ref ['a] -> 'a` | ルジャンドル級数 $\sum_k c_k P_k(x)$ を点 `x` で評価 |
| `Polynomial.leg_fit` | `i64 -> ref Tensor.View<'a> -> ref Tensor.View<'a> -> Result<['a], Polynomial.Error>` | 次数 `degree` のルジャンドル級数による最小二乗フィッティング |

```tsuzuri run=7%205.5
let third_term = [0.0, 0.0, 1.0]
$"{Polynomial.cheb_eval 2.0 third_term} {Polynomial.leg_eval 2.0 third_term}"
```

## エラー型（`Polynomial.Error`）と事前条件

| エラーケース | 発生条件 |
| --- | --- |
| `Polynomial.Error.ZeroDivisor` | `divmod` の除数が零多項式（全係数が `0` または空配列） |
| `Polynomial.Error.InvalidDegree degree` | `vander`・`fit`・`fit_weighted`・`cheb_fit`・`leg_fit` に負の次数を指定 |
| `Polynomial.Error.InvalidRank rank` | 標本点・観測値・重みのテンソルビューが 1 次元（ランク 1）でない |
| `Polynomial.Error.ShapeMismatch (left, right)` | 標本点と観測値（または重み）の要素数が一致しない |
| `Polynomial.Error.EmptyData` | フィッティング対象の標本点数が `0` |
| `Polynomial.Error.Solver cause` | 内部の固有値計算・SVD ソルバーの失敗（`cause` は `Linalg.Error`） |

```tsuzuri run=division%20by%20the%20zero%20polynomial
match Polynomial.divmod [1.0, 2.0] [0.0] with
| Result.Ok _ -> "ok"
| Result.Error problem -> $"{problem}"
```

## NumPy との相違点

- **係数の並び順**: `numpy.polynomial.polynomial` と同じ昇べき順（`c[0] + c[1]*x + ...`）を採用しており、旧 `np.polyfit` / `np.polyval` / `np.roots` の降べき順とは逆です。
- **末尾ゼロ係数の保持**: `add`・`sub`・`mul` は最高次側が打ち消し合って `0` になっても自動削除しません（必要な場合は `Polynomial.trim` を呼び出します）。
- **不定積分の下端**: `integ` / `integ_const` は常に配列長を 1 増やし、積分下端は $0$ に固定されています。
- **根の整列順序**: `roots` は実部昇順・虚部昇順でソートして返します（固有値ソルバーの丸め差により、極めて近接した根同士の順序は NumPy と前後する場合があります）。

## 現在の制限事項

- 複素係数多項式に対する一般四則演算・求根、エルミート（Hermite）・ラゲール（Laguerre）基底、および異なる多項式基底間の相互変換は含まれていません。
- `fit` 系関数は残差二乗和・有効ランク・特異値などの診断情報を同時返却しません（これらが必要な場合は `Polynomial.vander` で生成した計画行列に対して線形代数ソルバーを直接適用してください）。

## 関連項目

- [Complex](complex.md)
- [Tensor](tensor.md)
- [Fft](fft.md)
- [Math](math.md)
- [標準ライブラリの設計規約と引数順序](../conventions.md)
