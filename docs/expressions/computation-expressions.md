# コンピュテーション式

コンピュテーション式は、失敗の短絡伝播（`Maybe`・`Result`）、遅延された入出力アクションの合成（`IO`）、要素の逐次生成（`yield`）などを、通常の直列的な手続きコードと同じ見た目で記述できる構文です。F# のコンピュテーション式に似ていますが、Tsuzuri の `Builder { ... }` は実行時のビルダーオブジェクトではなく **`.tc` モジュールへのコンパイル時の静的展開**として動作します。

## 要点

- `.tc` 拡張子のファイルが「1 ファイル = 1 ビルダー」を定義します（通常の `.tz` ファイルに関数を定義しただけではビルダーになりません）。
- `.tc` ファイルのトップレベルに `@alias 小文字名` を宣言すると、`Builder { ... }` に加えて `小文字名 { ... }` でも同じビルダーを呼び出せます。
- 標準ライブラリが提供する `.tc` ビルダーは `Maybe`・`Result`・`IO` の 3 つです（`Seq` や `Gen` は `.tz` のコンビネータモジュールです）。
- `let!`・`and!`・`do!`・`match!`・`use!`・`return`・`return!`・`yield`・`yield!`・`for`・`while` は、それぞれ対応するビルダー関数（`Bind`・`Return` など）へ静的にデシュガー（展開）されます。
- 関数本体・式ブロック・`Main.tz` トップレベルでは、期待される戻り値型などから一意に定まる場合に `Builder { ... }` の囲みを省略できます。
- 継続クロージャがエスケープしない連鎖はコンパイラによって直接呼び出しへ特殊化され、ヒープ確保なしで実行されます。

## 構文とデシュガー（展開）規則

解決されたビルダーモジュールを `B`、後続の計算列を `C` とします。`delay(C)` は `B.Delay` が定義されていれば `B.Delay (\() -> C)`、未定義であれば `C` そのものを表します。コンピュテーション式全体は `delay(本体)` でラップされ、さらに `B.Run` が定義されていれば `B.Run (delay(本体))` へ展開されます。

| コンピュテーション式内の構文 | コンパイル時の展開形 | 仕様と注意点 |
| --- | --- | --- |
| `let x = expr; C` | 通常のローカル束縛の後に `C` | ビルダー操作は呼ばない（`let rec ... and ...` も記述可） |
| `let! pat = src; C` | `B.Bind src (\pat -> C)` | 単一の `let!` 直後に `return e` があり `BindReturn` があれば `B.BindReturn` を優先 |
| `let! a = s1` + `and! b = s2; C` | `B.Bind2` または `B.MergeSources` | 左から右へ 1 回ずつ正格評価してから結合（スレッド並列ではない） |
| `do! src; C` | `B.Bind src (\() -> C)` | `unit` を生成する計算の実行と短絡（通常の `do expr` とは異なる） |
| `match! src with ...` | `B.Bind src (\v -> match v with ...)` | 網羅性検査（`E1021`）とガード規則は通常の `match` と同じ |
| `use x = expr; C` | 通常の `use` 束縛の後に `C` | スコープ終了時に言語の `Drop` を実行（`B.Using` は呼ばない） |
| `use! x = src; C` | `Drop` 型は `B.Bind src (\v -> { use x = v; C })`、非 `Drop` 型かつ `B.Dispose` 定義時は `B.Bind src (\raw -> B.Dispose raw (\x -> C))` | `Drop` 実装型はスコープ `Drop` を使用。非 `Drop` 型はビルダーに公開操作 `Dispose` があればそれへ展開され、未定義なら `E1005`。`and!` との併用不可（`E0002`） |
| `return expr` | `B.Return expr` | 文の位置で値をラップするビルダー操作（内側の `\x -> ...` ラムダ本体内の `return` はそのラムダからの早期リターン） |
| `return! src` | `B.ReturnFrom src` | 既存のビルダー計算値を二重にラップせずそのまま返す（コンピュテーション式外では `E0002`） |
| `yield expr` | `B.Yield expr` | 要素を 1 つ生成する（複数並べる場合は `Combine` が必要） |
| `yield! src` | `B.YieldFrom src` | 既存の列をそのまま取り込む |
| 空ブロック `{}` / 末尾の `unit` 式 | `B.Zero()` | `Zero` は引数なし関数 `def Zero :: ...` として定義する |
| `if cond { C1 } else { C2 }` | 通常の条件分岐 | `else` 省略時は `else { B.Zero() }` を補完 |
| `C1; C2` | `B.Combine C1 (delay(C2))` | `Delay` が未定義の場合は第 2 引数も先に正格評価される |
| `for pat in xs do C` | `B.For xs (\pat -> C)` | 走査可能な列の型は `B.For` の第 1 引数型が決める |
| `while cond do C` | `B.While (\() -> cond) (B.Delay (\() -> C))` | `While` と `Delay` の**両方**の定義が必須（不足時は `E1018`）。`while let` は `std::Arc<std::Atomic<bool>>` の継続フラグと 1 回分のローカル `let rec round` を用いて `B.While`・`B.Delay`・`B.Zero` へ展開される（`Combine` は後続文があるときのみ必要。展開内部の `let rec` の制約により型変数を含む値や遅延ビルダーでの所有値の直接捕捉は `E1005`・`E1013`・`E1012` となり、先に `let view = ref c` と借用へ束縛する。`IO { ... }` では直接ループへ下降。GD25） |

- **未定義操作の厳格な検出**: 使用した構文に対応する操作が `.tc` に定義されていない場合、恒等関数で暗黙補完することはせずコンパイルエラー `E1018` を報告します。操作名は大文字・小文字を区別します。
- **`try ... with ... finally` との組み合わせ**: `try` はビルダーのメソッド（F# の `TryWith` / `TryFinally`）には変換されず、`@checked` 算術の `OverflowException` を `Result<'T, 'E>`（`'E : Err`）へ変換する Tsuzuri 固有の式としてそのまま機能します。`Result { ... }` の内部では `let! v = try @checked (a * b) with | e -> e` のようにそのまま短絡結合できます。

```mermaid
flowchart LR
    ce["Result {<br/>  let! a = step1 ()<br/>  let! b = step2 a<br/>  return a + b<br/>}"]
    desugar["Result.Run (<br/>  Result.Delay (\() -><br/>    Result.Bind (step1 ()) (\a -><br/>      Result.Bind (step2 a) (\b -><br/>        Result.Return (a + b)))))"]
    ce -->|コンパイル時展開| desugar
```

---

## 標準ビルダーと関連モジュール

### 標準の .tc ビルダー（Maybe・Result・IO）

| ビルダー | 定義ファイル | 役割 | 短絡・実行の振る舞い |
| --- | --- | --- | --- |
| `Maybe` | `std/Maybe.tc` | 値の有無を伴う計算の連鎖 | `None` が返った時点で後続の継続をスキップし `None` を返す |
| `Result` | `std/Result.tc` | エラー情報を伴う計算の連鎖 | `Error e` が返った時点で後続をスキップする（ブロック内でエラー型は単一） |
| `IO` | `std/IO.tc` | 未実行の入出力アクションをファーストクラス値 `IO<T>`（内部表現 `io (unit -> T)`）として構築・合成 | 構築時点では副作用を起こさず、I/O 許可境界内で `do!` / `let!` により評価される（直接実行は `io def` を使用） |

```tsuzuri run=42%20%2F%20overflow
union CalcErr = InvalidQty | Overflow

instance Err<CalcErr> {
    fn msg err =
        match err with
        | InvalidQty -> "qty must be positive"
        | Overflow -> "overflow"
}

def checked_total :: i32 -> i32 -> i32 -> Result<i32, CalcErr> = \price qty fee ->
    Result {
        if qty <= 0i32 then
            return! Result.Error InvalidQty
        else
            let! subtotal =
                try
                    @checked (price * qty)
                with
                | _ is OverflowException -> Overflow
            let! total =
                try
                    @checked (subtotal + fee)
                with
                | _ is OverflowException -> Overflow
            return total
    }

def show :: Result<i32, CalcErr> -> string = \r ->
    match r with
    | Result.Ok n -> str n
    | Result.Error err -> Err.msg err

$"{show (checked_total 12i32 3i32 6i32)} / {show (checked_total 1000000i32 5000i32 0i32)}"
```

なお、`Maybe` と `Result` の相互変換は自動では行われないため、`Maybe.to_result` または `Result.to_maybe` を明示します。また `IO.tc` は他ビルダーの計算を `IO` 内で走らせる `IO.Using` も定義しています。

### Seq・Gen モジュールとの関係

標準ライブラリの [`Seq`](../stdlib/collections/seq.md)（遅延シーケンス）および [`Gen`](../stdlib/testing/gen.md)（プロパティテスト用ランダム生成器）は `.tz` で実装された関数モジュールであり、標準では `.tc` ビルダーを持っていません（`Seq { ... }` や `Gen { ... }` と書くと `E1018` になります）。

- `Seq` の構築には `Seq.unfold`・`Seq.defer`・`Seq.of_iter`・`Seq.map`・`Seq.filter` を使用します。
- `Gen` の合成には `Gen.map`・`Gen.bind`・`Gen.pair`・`Gen.one_of` を使用します。
- `yield` を用いたコレクション構築構文や独自の `Gen` 風 DSL が必要な場合は、次節のようにプロジェクト内で独自の `.tc` ビルダーを定義できます。

> [!NOTE]
> 旧バージョンに存在した `task { ... }` および `async { ... }` / `Async { ... }` は削除されており、同名の `@alias` ビルダーを定義していない限り `E1040` が報告されます。並行処理には [`tzroutine { ... }`](../concurrency/tzroutine.md) を使用してください。

---

## and! によるアプリカティブ結合と match!

### and!（独立した計算の結合）

互いに依存しない複数の計算を結合する場合は、`let!` に続けて `and!` を並べます。

```tsuzuri run=left%0Aright%0A42
def main :: unit -> i32 = \() ->
    let! total = IO {
        let! left = IO {
            IO.puts "left"
            return 20
        }
        and! right = IO {
            IO.puts "right"
            return 22
        }
        return left + right
    }
    IO.puts (str total)
    0
```

- `and!` グループの各右辺は**左から右へ 1 回ずつすべて評価**されます（左が `None` や `Error` でも右辺の式自体は評価され、その後の継続呼び出しが短絡されます。`Result` で両方が `Error` の場合は左側の `Error` が優先されます）。
- 同じ `let! ... and!` グループ内で束縛した変数を、同じグループの別の右辺から参照することはできません（`E1002`）。前の結果に依存する計算は通常の連続した `let!` で記述します。
- `and!` はスレッド並列実行ではありません。CPU 並列処理には `Parallel.*` または `tzroutine` を使用します。

### match!（取り出しと同時のパターン照合）

`let! tmp = src` の直後に `match tmp with ...` を行う処理は、`match! src with ...` と 1 段で記述できます。後続文 `C` がある場合は、`B.Combine (B.Bind value (\x -> match x with arms)) (delay(C))` として展開されます（暗黙本体の標準 `Maybe`・`Result`・`IO` および異種ビルダー右辺を除く。GD38）。なお、`return!`・`yield!`・`do!`・`match!` の `!` はキーワード直後に空白なしで記述します（空白・改行・コメントを挟んだ `!` は単項論理否定です）。ただし文先頭で `!` の前後両方に空白がある `match ! value with` は `match! value with` と同じに解釈され（`tsuzuri fmt` が `match!` へ正規化）、`let`・`use`・`and` の後の `!` は空白があっても束縛の `!` として扱われます。

```tsuzuri run=42
let resolved = Maybe {
    match! Maybe.Some (true, 42) with
    | (true, n) -> return n
    | (false, _) -> return 0
}

Maybe.or (-1) resolved
```

---

## ビルダー名の省略形

関数の本体、波括弧ブロック、`Main.tz` のトップレベルでは、`Builder { ... }` で囲まずに直接 `let!`・`do!`・`return` 等を記述できます。コンパイラは次の優先順位でビルダーを静的に決定します。

1. 関数の戻り値型や変数注釈など、そのブロックに**期待される結果型**が単一の `.tc` ビルダーに対応していれば（例: `Maybe<i64>` なら `Maybe`、`Result<T, E>` なら `Result`）、そのビルダーを選択します。
2. 期待型が未確定であれば、最初の `let!` または `do!` の右辺の型から対応するビルダーを選択します（先頭の通常 `let` にはパターン分解 `let (a, b) = ...` も含まれます。サフィックスなし整数リテラル右辺は `Bind` 第 1 引数が整数型または型変数のビルダーと、小数リテラル右辺は浮動小数点型または型変数のビルダーとのみ適合し、候補が複数または 0 個の場合は曖昧性エラー `E1018` になります）。
3. 期待される結果型がビルダー型でない場合（例: `def main :: unit -> i32` や戻り値が `unit` の `io def` 本体など）は、遅延 `IO<T>` アクションに対する `let!` / `do!` を遅延させず**その場で即時実行**します。なお、直接実行の `io def` 関数（`IO.puts`・`File.reads` 等）に対して旧来の `do!` や非ビルダー文脈での `let!` を記述した場合は `E1040`（`migrated_direct_io_call`）が報告され、`tsuzuri fix` で 1 ラウンドで直接呼び出しへ書き換えられます。ビルダーの `For` 操作へ展開される `for`（`Maybe`・`Result`・利用者定義ビルダー）では整数範囲（`a ..= b`、`= a to b`、`= a downto b`）を渡せません（`E1005`）。直接実行される本体（`IO { ... }` 等）ではそのまま使用できます。

また、戻り値型が標準の `Result<T, E>` または `Maybe<T>` に確定しているビルダー名省略本体（`def`・`pure def`・`io def` 共通）では、外側の期待エラー型 `E`（匿名共用体 `(E1 | E2)` を含む）が各 `let!`・`do!`・`match!`・`and!`・`return!` の右辺へトップダウンに伝播し、明示的な `Result { ... }` / `Maybe { ... }` と同一の匿名共用体注入（`Result.map_err (\e -> e) step`）およびゼロクロージャ展開が適用されます。

```tsuzuri run=42%20%2F%20bad%20input
def parse_step :: string -> Result<i64, string> = \s ->
    if s == "20" then Result.Ok 20 else Result.Error "bad input"

def check_limit :: i64 -> Result<i64, i64> = \n ->
    if n < 100 then Result.Ok (n + 22) else Result.Error n

def load_value :: string -> Result<i64, (string | i64)> = \raw ->
    let! base = Result.map_err (\e -> e) (parse_step raw)
    let! total = Result.map_err (\e -> e) (check_limit base)
    return total

def format_loaded :: own Result<i64, (string | i64)> -> string = \res ->
    match res with
    | Result.Ok v -> str v
    | Result.Error (:? string as msg) -> msg
    | Result.Error (:? i64 as code) -> $"limit:{code}"

$"{format_loaded (load_value "20")} / {format_loaded (load_value "bad")}"
```

```tsuzuri run=42
def compute_bonus :: i64 -> Maybe<i64> = \base ->
    let! extra = if base > 0 then Maybe.Some 22 else Maybe.None
    return base + extra

Maybe.or 0 (compute_bonus 20)
```

無修飾の `do expr`（`!` なし）は、`unit` 型の通常式を文として実行するだけで、束縛ではありません。`Main.tz` のトップレベルに無修飾の `do` があっても、`let!`・`do!` などの束縛が無ければ、末尾の式は `do` の無い同じコードと同じく入口の値になり、[終了コードとトップレベル式の評価](../stdlib/sys/io.md#終了コードとトップレベル式の評価)の規則で表示・実行されます。

```tsuzuri run=42
let n = 41
do Debug.print "x"
n + 1
```

- 末尾の式の型が `unit` の場合と、`unreachable ()` のように型が決まらない場合は、その式を `unit` の文として扱います（何も表示しません）。
- 末尾の文が `do expr` の場合、その文は値になりません。`do` のオペランドは `unit` でなければならず、`do 42` で終わるコードは `E1003` です。末尾の式の値の位置（ブロックの結果、`if` のブランチ、`match` のアーム）にある本体が `do expr` で終わる場合、末尾の式は全体が `unit` の文として検査されます。
- 末尾の式が `match` で、そのアームが `do`・`do!` を含む本体である場合、アームの本体は記述した位置でそのまま実行されます。束縛を含まず無修飾の `do` のみがある本体は、期待型がビルダーの型に一意に決まる場合でも先に通常のブロックとして検査し、末尾の式が `unit` で結果型と合わないときだけビルダー計算（`Zero`）として扱います（`unit` を返すビルダーがあるプロジェクトで `unit` が期待される場合は、関数・ラムダの本体だけを通常のブロックとし、`match` アームや `if` 分岐はビルダーの文脈を保ちます。GD38）。
- 制御文（`if`・`if let`・`for`・`while`・`while let`・通常の `match`）の内部にのみ束縛があり、後ろに文のある `return` を含まない本体で期待型のビルダーが 1 つに決まる場合、標準 `IO` は `IO { ... }`（次いで暗黙計算）、標準 `Maybe`／`Result` および `Delay` のない利用者ビルダーは通常ブロック（次いで本体全体の計算）、`Delay` のある利用者ビルダーは本体全体の計算（次いで通常ブロック）の順に解釈されます（GD38）。
- 値を使わない文（セミコロン `;` で値を破棄する文など）の中にあるブランチ・アーム・入れ子ブロックに `do!` や `let!` が含まれる場合、最初の束縛が標準 `IO` または制御文内の束縛のみであればその場で直接実行され、それ以外のビルダー（`Maybe`・`Result`・カスタムビルダー）であれば計算を組み立てて値を破棄します（GD81）。
- 束縛を持つ本体（ビルダーで組み立てる計算）の末尾の通常式は `unit` に限られ、暗黙の `return` はありません。
- ビルダー名を明示した本体（`Maybe { ... }` など）では `;` は文の区切りとしてのみ機能し、式文は引き続き `unit` 型に限定されます。ビルダー名を省略した本体（`do`・`do!`・`let!` などを含む本体）では、通常ブロックと同様に途中の式文の末尾 `;` が任意の型の値を破棄しますが（`do 式;` および `do! 式 |> f;` のパイプ結果、ならびに最終文の末尾 `;` は値を破棄しません）、値を持つ `if` 文を式として破棄する場合は `(if c then a else b);` のように丸括弧で囲みます。
- レコードリテラルとの構文解決では、省略記法のフィールドを 1 つだけ持つ `Name { field }` は `Name` がレコード型として解決され `field` フィールドを持つ場合にレコードリテラルとして解釈されます（他フィールド不足時は `E1007`）。また空の波括弧 `Name {}` は、同一プロジェクト内に利用者定義の `Name.tc` がある場合は空のコンピュテーション式、同一ファイルに宣言された空レコードが標準ビルダー名（`Result`・`Maybe`・`IO` 等）と重なる場合またはビルダーが存在しない場合は空レコードとして解釈されます（別モジュールの空レコードを明示したい場合は `Module.Name {}` と修飾します）。

結果の型が決まらない本体（結果の型の注釈がないラムダの本体、`let` の値のブロック、期待する型の無い `if` のブランチや `match` のアーム）にも、同じ規則が適用されます。`let!`・`do!` などの束縛が無ければ、無修飾の `do` の後の最後の式が本体の値になります。

```tsuzuri run=42
def main :: unit -> i32 = \() ->
    let f = \() ->
        let n = 41
        do Debug.print "x"
        n + 1
    IO.puts (str (f ()))
    0
```

- 最後の式の型が、その式を検査する時点で決まっていない場合（型の未定の引数をそのまま返す `\x -> …` の `x` など）は、`unit` の文として扱います。値を返すには、引数か結果の型を注釈します。
- 最後の文が `if`・`while`・`for` の文である本体は対象外で、ビルダーが決まらなければ `E1018` です。

### 通常関数・ラムダの早期リターン（`return`）との境界規則

Tsuzuri では、通常の関数・ラムダにおける[早期リターン](./functions.md#早期リターンreturn)とコンピュテーション式のビルダー操作が以下のスコープ規則で明確に分離されています。

- **コンピュテーション式の文の位置にある `return` / `return!`**: 明示的な `Builder { ... }`（`Maybe { ... }`・`Result { ... }`・`IO { ... }`・カスタム `.tc`）および `let!`・`do!`・`return!`・`yield` 等でビルダー計算を組み立てる暗黙コンピュテーション式の文の位置では、`return expr` は `B.Return expr`、`return! src` は `B.ReturnFrom src` へ展開されます（外側の関数からの命令型早期脱出ではありません）。
- **ネストした `\x -> ...` ラムダ内の `return`**: コンピュテーション式の内部で記述した無名関数ラムダ `\x -> ...` は新しい関数スコープを導入するため、そのラムダ本体内の `return expr`（または単独の `return`）は**そのラムダ自身からの早期リターン**として動作します。
- **境界越えの禁止（`E1023`）**: ラムダを介さずにコンピュテーション式の境界を越えて外側の関数から早期リターンしようとする記述（例: `Maybe { let y = (if cond then return Maybe.None else 1); return y }` のように通常式の内部に置かれた `return`）や、`try ... finally` を跨ぐ `return` はコンパイルエラー **`E1023`** で拒否されます（コンピュテーション式の外側での `return!` は `E0002`）。

```tsuzuri run=42
let computed: Result<i64, string> = Result {
    let normalize = \n ->
        if n < 0 then
            return 0
        n * 2
    let! raw = Result.Ok 21
    return normalize raw + normalize (-5)
}

match computed with
| Result.Ok v -> v
| Result.Error _ -> -1
```

---

## カスタムビルダー（.tc）の定義と @alias

プロジェクト内に `<BuilderName>.tc` ファイルを作成すると、ファイル名がそのままビルダー名として使えるようになります。さらに `.tc` ファイルのトップレベルに `@alias 小文字名` を記述すると、小文字の別名でも同じビルダーを呼び出せます。

以下は、`yield`・`yield!`・`for`・`if` を使って条件に合う要素を配列へ収集するカスタムビルダー `Bag.tc`（別名 `bag`）の例です。

```tsuzuri project=CustomBag file=Bag.tc
@alias bag

def Yield :: own 'a -> ['a] = \item -> [item]

def YieldFrom :: Copy<'a> => ['a] -> ['a] = \items -> Array.copy items

def Zero :: ['a] = []

def Delay :: own (unit -> ['a]) -> (unit -> ['a]) = \thunk -> thunk

def Combine :: Copy<'a> => ['a] -> own (unit -> ['a]) -> ['a] = \left right_thunk ->
    let right = right_thunk ()
    Array.append left (ref right)

def For :: (Copy<'a>, Copy<'b>) => ['a] -> own ('a -> ['b]) -> ['b] = \items body ->
    let mut acc: ['b] = []
    for x in items do
        let part = body x
        acc = Array.append (ref acc) (ref part)
    acc

def Run :: own (unit -> ['a]) -> ['a] = \thunk -> thunk ()
```

```tsuzuri run=1%2C10%2C2%2C20%2C99 project=CustomBag file=Main.tz
let collected = bag {
    for n in [1, 2] do
        yield n
        yield n * 10
    if true {
        yield! [99]
    }
}

let texts = Array.map (\n -> str n) collected
String.join "," texts
```

`@alias` とビルダー構文には次の規則があります。

- ビルダー名（または別名）と開き波括弧 `{` は**同じ行**に記述します（次行に `{` を送ると `E1002`）。
- `@alias` の名前は予約語でない小文字始まりの ASCII 識別子に限定され、`.tc` ファイルのトップレベルに 1 行で記述します（`.tz` や `.tt` に書くと `E1018`、構文違反は `E0002`）。
- 別名は `{` の直前でのみ使用でき、`bag.Yield` のような関数修飾には元のモジュール名 `Bag.Yield` を使います。複数のインポート元が同じ別名を宣言して衝突した場合は `E1004` になるため、元のモジュール名で明示します。
- カスタムビルダーを含むパッケージをクローズド配布パッケージ（`tsuzuri build --emit tzapi`）として書き出す場合、利用側でコンピュテーション式を展開できるように、公開するビルダー操作（`Bind`・`Return`・`Yield` 等）すべてに [`@inlinable`](./contracts-and-attributes.md#inlinable公開関数本体のパッケージ外保持許可) を付与する必要があります（未付与は `E1011` `tzapi_requires_inlinable`）。

---

## 所有権・借用規則と継続特殊化

1. **継続クロージャの `Capture` 制約**: `let!` や `use!` の後続コードは継続関数（`\x -> ...`）へ展開されます。継続は再利用可能な関数値として検査されるため、`let!` をまたいで後続の継続の中へ `Drop` 型の値や排他借用 `ref mut`、`Rc` などを捕捉させることはできません（`E1005`）。
2. **可変変数のスコープ**: コンピュテーション式の外側にある `let mut` 変数は継続内部からは再代入できません（`E1014`）。継続の内部でローカルに値を更新したい場合は `let mut` または `let! mut acc = ...` を使います。
3. **継続の直接呼び出し特殊化**: `Bind` が継続をその場で呼び出しエスケープさせない標準的な連鎖（`Maybe` や `Result` の `let!` 連鎖など）では、コンパイラが最大 1,024 箇所まで継続クロージャのヒープ確保を除去して直接呼び出しへインライン特殊化します。特に標準ライブラリの `Maybe` と `Result` のブロックは、`Rc`・`Arc`・`Drop` 値・ObjC/COM オブジェクトを扱う場合も含めて継続を関数値にせず、`match` で書いた場合と同じく呼び出し側の制御フローとして 1 回だけ実行します（ブロックが捕捉した値の所有者は増えず、消費時はその時点で、未消費時はブロック終端で解放されます。同名でも利用者定義ビルダーには適用されず、`try` 内で `@checked` を含む継続は例外捕捉境界を保つため関数値のまま残ります）。上限を超えた箇所も意味論を変えることなく通常のクロージャ経路へフォールバックします。

## 関連項目

- [エラー処理と例外](./error-handling.md)
- [リソース管理とアサーション](./resources-and-assertions.md)
- [ラムダ式とクロージャ](./lambdas.md)
- [パターンマッチング](./pattern-matching.md)
- [コントラクトと属性](./contracts-and-attributes.md)
- [Maybe](../stdlib/core/maybe.md)
- [Result](../stdlib/core/result.md)
- [IO](../stdlib/sys/io.md)
- [Seq](../stdlib/collections/seq.md)
- [Gen](../stdlib/testing/gen.md)
- [tzroutine](../concurrency/tzroutine.md)
