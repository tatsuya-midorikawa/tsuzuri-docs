# Objective-C 連携（`extern class` と `ObjC`）

macOS（Apple Silicon）ターゲットでは、Objective-C のクラスを Tsuzuri の静的型として宣言し、Foundation や AppKit をはじめとする Cocoa フレームワークのメソッドを直接呼び出すことができます。C ラッパー関数や `objc_msgSend` の手書き宣言は不要です。

`extern class` の値は Objective-C オブジェクトへの強参照（strong reference）を 1 つ所有し、スコープを抜けて `Drop` される際に自動的に `objc_release` を呼び出します。Tsuzuri の設計原則どおり、生ポインタ型・ポインタ演算・`unsafe` ブロックは導入しておらず、安全性の前提は `extern def` と同じく「外部宣言がホスト側の実装コントラクトと一致していること」（`@trusted` およびパッケージ権限 `ffi` による監査対象）に集約されています。

このページの宣言は手で書くことも、`tsuzuri bindgen --objc` で手元の macOS SDK のヘッダーから生成することもできます（[Objective-C のヘッダーからの自動生成](./native-interop.md#objective-c-のヘッダーからの自動生成)）。

## 要点

- `extern class NSWindow : NSResponder { ... }` で Objective-C クラスを所有型として宣言します。代入や引数渡しはムーブとして扱われ、スコープ終了時に自動解放されます。`nil` はゼロコストのポインタニッチ表現により `Maybe<C>` の `None` で表します。
- 既定のクラスは生成元の OS スレッドに拘束されます（`extern type local` と同一の `pinned` 規則）。スレッド間で安全に共有できる不変クラスには `extern class sync`、AppKit の `NSWindow` や `NSView` のようにプロセスのメインスレッド専用となるクラスには `extern class main` を指定します。
- メソッド呼び出し `C.member (ref receiver) args...` はシグネチャに対応する C 関数型へキャストした `objc_msgSend` への直接呼び出しにコンパイルされます。`bool` は Objective-C の `BOOL`、`f32` / `f64` は浮動小数点レジスタ、`@c_layout` レコードは C 構造体の値渡し・値返しに対応します。
- 戻り値オブジェクトの参照カウント管理は Cocoa の標準命名規則（`alloc`・`new`・`copy`・`mutableCopy`・`init` メソッドファミリ）に従って自動化され、必要に応じて `@returns_retained` / `@returns_not_retained` で明示的に上書きできます。
- コンパイラ組み込みモジュール `ObjC` が、明示的な参照カウント増加 `retain`、ゼロコストの基底型変換 `upcast` / `upcast_owned`、実行時型検査付き変換 `downcast`、セレクタ定数 `sel`、定数 `NSString` リテラル `literal`、autorelease pool のスコープ `pool`、弱参照 `ObjC.Weak<C>`（`weak`・`load`・`dup_weak`）、および受け取った例外の型 `Exception` と名前・理由の取り出し `exc_name` / `exc_reason` を提供します。
- Cocoa の `NSError **` のようなオブジェクト出力引数は `ref mut Maybe<C>` で宣言し、Clang ARC と同じ pass-by-writeback で受け取ります（[オブジェクト出力引数](#オブジェクト出力引数nserror-)）。
- メソッドや `extern def` の戻り値型を `Result<R, ObjC.Exception>` と宣言すると、その呼び出しの間にホストが送出した Objective-C 例外（`NSException` など）を、その呼び出し地点で `Error` 値として受け取れます（例外の境界）。Tsuzuri のフレームはアンワインドされず、境界でない呼び出しから送出された例外は従来どおりプロセスを異常終了させます。
- Objective-C を使用する実行ファイルは `main` 全体を autorelease pool の中で実行し、`tzroutine` はワーカースレッドを手放すたびに、その実行区間で autorelease されたオブジェクトを解放します。長いループや OS スレッドに固定した処理では `ObjC.pool` で明示的に区切ります。
- Objective-C 連携を使用するコードは Apple ターゲット（`aarch64-apple-darwin`）でのみビルド可能です。リンク時には `-lobjc` が自動付与され、使用するシステムフレームワークは `--framework AppKit` 等で指定します。

## クラスとカテゴリの宣言

Objective-C のクラス階層およびカテゴリは、トップレベル宣言 `extern class` と `extern category` で記述します。

```text
[@trusted] [@weak] [private] extern ["実行時クラス名"] class [sync | main] Name : Base [ { メンバー宣言... } ]
[@trusted] [private] extern category Name : Class { メンバー宣言... }
```

すべての `extern class` には基底クラスの指定が必須であり、階層のルートには組み込み型 `ObjC.Object`（Objective-C の `id` に相当）を指定します。Tsuzuri 側の宣言ではホスト側の継承階層の中間クラスを省略しても構いません（例: `NSNumber` の基底を直接 `NSObject` として宣言可能）。なお、Tsuzuri の型システム自体にサブタイプ継承や暗黙のアップキャストは導入されないため、基底クラス型として渡す際は `ObjC.upcast` または `ObjC.upcast_owned` を明記します。

```tsuzuri
@trusted
extern class NSObject : ObjC.Object

@trusted
extern class NSResponder : NSObject

// 実行時の Objective-C クラス名を文字列で明示（Tsuzuri 上の型名は Window）
@trusted
extern "NSWindow" class Window : NSResponder

// スレッド間で受け渡し・共有可能な不変クラス
@trusted
extern class sync NSNumber : NSObject
```

- **実行時クラス名の指定**: `extern` の直後に文字列リテラル（C 識別子形式、最大 255 バイト）を置くと実行時の Objective-C クラス名となり、省略時は Tsuzuri の型名がそのまま使用されます。
- **文脈キーワード**: `sync`・`main`（`class` の直後かつ同一行に型名が続く位置）および `category`（`extern` の直後）は文脈キーワードです。たとえば `extern class sync : NSObject` と書いた場合は `sync` という名前のクラス宣言として解釈されます。
- **階層と可視性の検査**: クラス階層の宣言深さは最大 32 段です。継承の循環は `E1008`（`objc_class_base_cycle`）、クラス以外の基底型指定は `E1003`（`objc_class_base_not_class`）となります。`private` 修飾や他モジュールからの `Module.Name` 参照は `extern type` と同じ規則に従います。複数のモジュールで同一の Objective-C クラスを個別に宣言すると互いに異なる Tsuzuri 型として扱われるため、共通クラスの宣言は 1 つのモジュールに集約してください。

### スレッド親和性と値の所有特性

| 型・宣言形式 | 所有権と `Drop` | スレッド親和性・効果 | 主な制約と用途 |
| --- | --- | --- | --- |
| `extern class C` / `ObjC.Object` | 強参照を 1 つ所有（`Drop` 時に `objc_release`） | 生成した OS スレッドに拘束（非 `Send`・非 `Sync`、`pinned` 効果） | 一般クロージャへの捕捉は `E1005`、`tzroutine` 等での別スレッド起動は `E1013`（`pinned_code_spawned`） |
| `extern class sync C` | 強参照を 1 つ所有（`Drop` 時に `objc_release`） | `Send` かつ `Sync` | `NSString`・`NSNumber` 等のスレッド安全なクラス。`tzroutine` へのムーブや `Arc<C>` による共有が可能 |
| `extern class main C` | 強参照を 1 つ所有（`Drop` 時に `objc_release`） | プロセスのメインスレッドに拘束（非 `Send`・非 `Sync`、`pinned` + `main_thread` 効果） | `NSWindow`・`NSView` 等の UI クラス。一般クロージャへの捕捉は `E1005`、ワーカー起動は `E1013` |
| `ObjC.Class` / `ObjC.Sel` | 非所有（`Copy`） | `Send` かつ `Sync` | Objective-C の `Class` メタクラスポインタおよび `SEL` セレクタ識別子 |

- **複製とコンテナ格納**: クラス型の値は `Copy` も `Clone` も実装しません。同一オブジェクトへの新たな所有参照を作るには `ObjC.retain` を呼び出します。値はレコード・判別共用体・タプル・`Maybe`・`Vec`・配列の要素としてそのまま格納できます。
- **`nil` の型安全な表現**: `Maybe<C>` はタグなしの 1 ポインタ（8 バイト）で表現され、`None` が `nil` に対応します。`Maybe` でラップされていない `C` や `ref C` の位置にホスト側から `nil` が渡されると、境界検査により即座に `null extern handle` トラップが発生します。
- **基底クラスとの修飾子整合性**: `sync` クラスを継承する派生クラスは自身も `sync` でなければならず（違反時は `E1008` `objc_class_sync_base`）、`main` クラスを継承する派生クラスは自身も `main` でなければなりません（違反時は `E1008` `objc_class_main_base`）。`sync` と `main` の同時指定は `E0002`（`extern_type_modifier_conflict`）です。
- **`main_thread` 効果の検査**: `extern class main` の値を扱う関数や、そのクラスへメッセージを送信する関数（レシーバを取らないクラスメソッド呼び出しを含む）には `main_thread` 効果が推論されます。これらの関数を実行できるのは、エントリーポイント `main` から直接たどれる呼び出し、[`MainThread.post` / `MainThread.after`](../stdlib/sync/mainthread.md) に `Owned.function` で直接渡したクロージャ、および入口でスレッド検査するコールバック・`FnPtr`・`export def` に限られます。`tzroutine` 等で起動すると `E1013`（`main_thread_code_spawned`）、一般の関数値として束縛・格納すると `E1013`（`main_thread_function_value`）となります（詳細は [ネイティブ連携と C ABI](./native-interop.md#メインスレッド専用ハンドルextern-type-main) を参照）。

## メソッド宣言とメッセージ送信

`extern class` および `extern category` の波括弧ブロック内には、呼び出し対象となるインスタンスメソッドまたはクラスメソッドを列挙します。

```text
[@returns_retained | @returns_not_retained] [class] ["セレクタ文字列"] name :: 関数型
```

```tsuzuri
@trusted
extern class NSObject : ObjC.Object {
    class alloc :: unit -> Self
    init :: unit -> Maybe<Self>
}

@trusted
extern class NSValue : NSObject

@trusted
extern class NSNumber : NSValue {
    class "numberWithDouble:" with_double :: f64 -> Self
    "doubleValue" double_value :: unit -> f64
    "boolValue" bool_value :: unit -> bool
}

@trusted
extern class NSString : NSObject {
    "initWithBytes:length:encoding:" init_with_bytes :: ref [ubyte] -> i64u -> Maybe<Self>
    length :: unit -> i64u
    "isEqualToString:" is_equal_to_string :: ref NSString -> bool
}

def describe :: unit -> string = \() ->
    let number = NSNumber.with_double 2.5
    let bytes = Utf8String.to_bytes u8"こんにちは"
    match NSString.init_with_bytes (NSString.alloc ()) (ref bytes) 4i64u with
    | Maybe.None -> "no string"
    | Maybe.Some text ->
        let expected: NSString = ObjC.literal "こんにちは"
        let same = NSString.is_equal_to_string (ref text) (ref expected)
        $"{NSNumber.double_value (ref number)} {NSString.length (ref text)} {same}"
```

- **インスタンスメソッドとクラスメソッド**: インスタンスメソッド `m :: P1 -> ... -> R` は、第 1 引数にレシーバ `ref C`（`init` ファミリのみ所有値 `C`）を取る `C.m :: ref C -> P1 -> ... -> R` として呼び出します。実引数を持たないインスタンスメソッドは `unit -> R` と宣言し、呼び出し時は `C.m (ref receiver)` のようにレシーバのみを渡します。先頭に `class` を付けたクラスメソッドはレシーバを取らず、`NSObject.alloc ()` のように宣言どおりの引数で呼び出します。
- **セレクタの構文とアリティ検査**: セレクタ文字列は単一識別子（例: `"length"`）または `識別子:` の連結（例: `"setTitle:"`、`"initWithBytes:length:encoding:"`、最大 1,024 バイト）で記述します。引数を持たないメソッド（`unit -> R`）に限りセレクタ文字列を省略でき、その場合は Tsuzuri 側のメソッド名がそのままセレクタ名になります。セレクタ内のコロン `:` の個数は、ABI 上で渡される C 引数の個数と厳密に一致しなければなりません（`ref [T]` や `ref string` などの借用バッファはポインタと要素数 `i64` の **2 引数**に展開されます）。C 引数がコロン数より多い可変長引数メソッドは `E1008`（`objc_variadic_method`）、その他の個数不一致は `E1008`（`objc_selector_arity`）で拒否されます。
- **継承メソッドの呼び出しと `Self`（`instancetype`）**: 基底クラスで宣言されたメソッドは派生クラス名でも直接呼び出せます（例: `NSWindow.alloc ()`）。レシーバの期待型および戻り値型の `Self` / `Maybe<Self>`（Objective-C の `instancetype` に相当）は、呼び出し時に指定したクラス型へ自動的に具体化されます。
- **カテゴリ（`extern category`）**: カテゴリ宣言は新しい型を作らず、メソッド呼び出し用の名前空間を定義します。`extern category Geometry : NSView { ... }` のメソッドは `Geometry.m (ref view)` の形式で呼び出します。
- **完全適用呼び出しの強制と重複禁止**: メソッドは常に全引数を与えた直接呼び出しの形で使用する必要があり、部分適用や関数値としての取り出しは `E1008`（`objc_method_not_called`）になります。また、基底クラスを含む同一継承チェーン内で同じ Tsuzuri メソッド名を重複宣言すると `E1001`（`duplicate_objc_member`）になります。

## Cocoa メモリ管理規約と所有権

Objective-C メソッドが返すオブジェクトの参照カウント規約は、Cocoa / Clang ARC と同一の**メソッドファミリ規則**によって決定され、必要に応じて属性で明示的に上書きできます。戻り値型が型エイリアスや `std::Maybe<C>` で書かれていても、エイリアスを解決したオブジェクト型で判定されます。

```mermaid
flowchart LR
    send["objc_msgSend 呼び出し"] --> family{"メソッドファミリ / 属性"}
    family -->|"alloc / new / copy / mutableCopy\nまたは @returns_retained"| plus1["+1（所有権をそのまま受領）"]
    family -->|"init ファミリ\n（レシーバ C を消費）"| init["+1（新インスタンスを所有 / nil 時は解放済み）"]
    family -->|"その他のメソッド\nまたは @returns_not_retained"| plus0["+0（受領直後に objc_retain）"]
    plus1 --> scope["Tsuzuri 所有値 C / Maybe&lt;C&gt;\nスコープ終了時に objc_release"]
    init --> scope
    plus0 --> scope
```

| メソッド分類・属性 | 戻り値の参照カウント規約 | コンパイラの処理 |
| --- | --- | --- |
| `alloc`・`new`・`copy`・`mutableCopy` ファミリ、または `@returns_retained` | `+1`（呼び出し側が所有） | 追加の retain を行わず、返された参照をそのまま所有値とする |
| `init` ファミリ（インスタンスメソッドのみ） | `+1`（レシーバを消費し、初期化後の値を返す） | レシーバ `C` をムーブで消費し、戻り値（通常 `Maybe<Self>`）をそのまま所有する |
| 上記以外のメソッド、または `@returns_not_retained` | `+0`（autoreleased / 非所有参照） | 受け取った直後に `objc_retain` を呼び出して強参照を獲得する |

- **メソッドファミリの判定規則**: セレクタの第 1 ラベルから先頭のアンダースコア `_` を除いた文字列が `alloc`・`new`・`copy`・`mutableCopy`・`init` のいずれかで始まり、かつその直後の文字が英小文字でない場合に該当ファミリと判定されます（例: `newObject`・`copyWithZone:`・`initWithFrame:` は該当、`newer`・`copying`・`initialize` は非該当）。この判定は Clang ARC の `getMethodFamily` と同一であり、戻り値が Objective-C オブジェクト型のときにのみ作用します（`ObjC.Block` 戻り値には作用せず `+0` となります）。
- **`init` 失敗時の安全性**: `init` メソッドが初期化失敗により `nil`（`Maybe.None`）を返した場合、渡した未初期化レシーバは Cocoa の規約どおり呼び出し先で解放済みであるため、Tsuzuri 側で二重に `release` されることはありません。
- **オブジェクト引数の借用規則**: メソッドに渡すオブジェクト引数は共有借用 `ref C` または `Maybe<ref C>`（`+0` 渡し）で宣言します。所有値 `C` を引数に取る宣言は `E1008`（`objc_owned_object_argument`）となります。

## Autorelease Pool（`ObjC.pool`）

Cocoa の多くの API は、オブジェクトを現在の OS スレッドの autorelease pool に積んで返すか、内部で一時オブジェクトを積みます。pool のないスレッドで autorelease されたオブジェクトは解放されません。Tsuzuri は次の 3 種類の pool を用意します。

| pool | 設置される場所 | 解放のタイミング |
| --- | --- | --- |
| `ObjC.pool f` | 利用者が書いた位置（入れ子可） | `f ()` が返り、`f` のクロージャを `Drop` した直後 |
| 実行ファイルの `main` の pool | Objective-C を使用するプログラムの `main`（トップレベル式を含む）全体 | `main` が返り、`main` が起動した `tzroutine` の完了を待った後 |
| `tzroutine` の実行区間の pool | Objective-C を使用するプログラムのワーカースレッド上の各 `tzroutine` | その `tzroutine` がワーカースレッドを手放した時（待機・`Routine.yield`・プリエンプション・終了） |

```tsuzuri
@trusted
extern class NSObject : ObjC.Object

@trusted
extern class NSMutableArray : NSObject {
    class array :: unit -> Self
    count :: unit -> i64u
}

// 1,000 回ごとに pool を区切り、Foundation が内部で autorelease した一時オブジェクトを解放する。
def churn :: i64 -> i64u = \rounds ->
    let mut total = 0i64u
    for _ in 1 ..= rounds do
        total = total + ObjC.pool (\() ->
            let mut count = 0i64u
            for _ in 1 ..= 1000 do
                let items = NSMutableArray.array ()
                count = count + NSMutableArray.count (ref items) + 1i64u
            count)
    total

def main :: unit -> i32 = \() ->
    tzroutine {
        let _total = churn 100
    }
    0
```

- **`ObjC.pool :: (unit -> 'a) -> 'a`**: `objc_autoreleasePoolPush` の後に `f ()` を 1 回呼び出し、`f` のクロージャを `Drop` してから `objc_autoreleasePoolPop` を呼び出して、`f` の戻り値を返します。戻り値に含まれる `extern class` の値は所有値（`+1`）であるため、pop の後も有効です。`f` の中でトラップした場合は pop を行わずにプロセスが終了します。
- **OS スレッドへの固定**: autorelease pool は OS スレッドごとの LIFO スタックであり、push と異なるスレッドで pop するとランタイムが異常終了します。`tzroutine` は待機から別のワーカースレッドで再開することがあるため、`tzroutine` を起動する（または `Parallel.*` を呼び出す）プログラムでは、`ObjC.pool` が push の前から pop の後まで、呼び出した `tzroutine` を [`Routine.with_locked_thread`](../stdlib/sync/routine.md) と同じ仕組みで OS スレッドに固定します。したがって `f` の中で待機（`Time.sleep`、チャネルの送受信など）してもかまいません。
- **スレッド固定境界としての扱い**: `f` の中では `pinned` 効果を持つ関数（既定の `extern class` に触れる関数）を呼び出せ、その `pinned` は呼び出し元へ伝播しません。上の例の `churn` は、スレッド拘束クラス `NSMutableArray` を pool の中だけで扱うので、`tzroutine` から呼び出せます。`main_thread` 効果は `Routine.with_locked_thread` と同じく止まりません（`extern class main` の値を `tzroutine` 内の pool から扱うと `E1013` `main_thread_code_spawned`）。
- **実行ファイルの `main` の pool**: Xcode が生成する `main` の `@autoreleasepool` と同じく、`main` の本体全体をラップします。`[NSApp run]` に入った後は AppKit がイベントごとに内側の pool を回します。ライブラリ出力の `tsuzuri_main`、`export def`、`test`、`bench`、ホストから呼ばれるコールバックの本体はラップされません（ホスト側の責務です。必要であれば本体を `ObjC.pool` でラップします）。
- **`tzroutine` の実行区間の pool**: ワーカースレッドで `tzroutine` を走らせる前にランタイムが pool を push し、その `tzroutine` がスレッドを手放した時に pop します。`Routine.yield` と終了では、`tzroutine` が先へ進む前（終了では、完了を待つ側へ終了が伝わる前）に解放が済みます。待機では、起こす側が速い場合に解放より先に再開することがあります。OS スレッドに固定された `tzroutine`（`ObjC.pool`・`Routine.with_locked_thread`・ホストコールバックの中）はスレッドを手放さないため、その間は区間の pool も解放されません。長いループでは反復ごと、または一定回数ごとに `ObjC.pool` でラップしてください。プロセスのメインスレッドとホストが作成したスレッドには区間の pool はありません。`tsuzuri test` / `tsuzuri bench` のランナーも同じランタイムでビルドされるため、テストやベンチが起動した `tzroutine` にも区間の pool があります（ランナーのスレッド上で実行されるテスト本体そのものはラップされません）。
- **解放されるのは所有していないオブジェクトのみ**: 型付きの宣言（`extern class` の値、メッセージ送信、オブジェクトを返す `extern def`）で受け取ったオブジェクトはすべて所有値であり、`+0` 戻り値の retain は `tzroutine` がスレッドを手放せない区間の中で完了するため、区間の pool によって解放されることはありません。
- **手書きの `i64` の `id` に関する注意**: `extern "objc_msgSend"` などを手書きで宣言し、`+0` の戻り値を `i64` の `id` として保持する旧来の書き方は、Objective-C を使用するプログラムの `tzroutine` 上では、スレッドを手放した時点（プリエンプションを含むため位置は予測できません）で `id` が解放される可能性があります。この書き方は `ObjC.pool`（または `Routine.with_locked_thread`）の中に置くか、型付きの宣言へ書き換えてください。なお、`objc_autoreleasePoolPush` / `objc_autoreleasePoolPop` を `extern def` で宣言しただけのプログラムは「Objective-C を使用するプログラム」には当たらず、`main` の pool も区間の pool も持ちません。
- **区間の pool が呼び出す `dealloc`**: スケジューラのスタック（静的な上限が求まらない `tzroutine` のスタックと同じ大きさで、既定は 8 MiB）の上で、`tzroutine` の外（ホストのスレッドと同じ扱い）として実行されます。そこから呼び出される Tsuzuri のコールバックでは待機しないでください。
- **効果・権限・ターゲット**: `ObjC.pool` は `extern` 効果を持ち（`pure def` の中では `E1029`、`@no_alloc` などの検査付き属性の中では `E1031` `effect_extern_in_attribute`）、パッケージ権限 `ffi` の使用として扱われます。利用者の宣言を持たない組み込み関数であるため `W1010` の対象にはなりません。WebAssembly ターゲットでは `E1008`（`abi_native_only`）、Apple 以外のネイティブターゲットでは `E1008`（`abi_apple_only`）です。
- **`--trap-mode return` との併用不可**: `ObjC.pool` に到達するプログラムを `--trap-mode return` でビルドすると `E2000`（`option_conflict`）になります。トラップがホストへ復帰すると pop とスレッド固定の解除が実行されず、pool がホストのスレッドに残るためです。この構成では、ホスト側が呼び出しを自身の autorelease pool でラップしてください。

## オブジェクト出力引数（`NSError **`）

Cocoa の失敗報告の多くは `NSError **` の出力引数で返ります。`extern def` と `extern class` / `extern category` のメンバーの引数に `ref mut Maybe<C>`（`C` はオブジェクト型）を書くと、C の `C * __autoreleasing *` 引数 1 つとして渡され、セレクタの `:` 1 つに数えられます。

```tsuzuri
@trusted
extern class NSObject : ObjC.Object

@trusted
extern class NSString : NSObject

@trusted
extern class NSArray : NSObject

@trusted
extern class NSError : NSObject {
    code :: unit -> i64
}

@trusted
extern class NSFileManager : NSObject {
    class "defaultManager" default_manager :: unit -> Self
    "contentsOfDirectoryAtPath:error:" contents_of_directory :: ref NSString -> ref mut Maybe<NSError> -> Maybe<NSArray>
}

def list :: ref NSString -> Result<NSArray, i64> = \path ->
    let manager = NSFileManager.default_manager ()
    let mut error: Maybe<NSError> = None
    match NSFileManager.contents_of_directory (ref manager) path (ref mut error) with
    | Maybe.Some items -> Result.Ok items
    | Maybe.None ->
        match error with
        | Maybe.Some e -> Result.Error (NSError.code (ref e))
        | Maybe.None -> Result.Error 0
```

呼び出しは Clang ARC の pass-by-writeback と同じ手順で行われます。

| 時点 | 処理 | 所有権 |
| --- | --- | --- |
| 実引数の評価（左から右） | 場所の値（`Some p` なら `p`、`None` なら nil）を一時領域へコピーする | retain しない。場所は排他借用の間も参照を持ち続ける |
| 呼び出し中 | 呼び出し先が一時領域を読み書きする。書かれるオブジェクトは Cocoa の規約で autorelease 済み（+0） | 一時領域は所有しない |
| 戻った直後 | `objc_storeStrong(場所, 一時領域の値)` で書き戻す | 場所は新しいオブジェクトを +1 で持ち、前のオブジェクトは release される。nil なら `None`、同じオブジェクトなら何もしない |

- **プールの後も使える**: 書き戻しで retain するので、autorelease pool の pop の後も場所のオブジェクトを使えます。`tzroutine` を使うプログラムでは、呼び出し・戻り値の retain・書き戻しをひとつのブロッキング境界の中で行うため、その間に実行区間の pool が書かれたオブジェクトを解放することはありません。
- **呼び出し先が書かなかったとき**: 場所は呼び出し前の値のままです。ARC は `out` 修飾付きの引数を nil で始めますが、Tsuzuri の宣言は `out` を表さないので、ARC と同じにするには呼ぶ前に `None` を入れます。エラーが不要でも捨てる場所を渡します（`NULL` を渡す形はありません）。
- **書けない形**: `ref mut C`（`Maybe` でないオブジェクト）は `E1008` `objc_inout_object` です（呼び出し先は書かないことも nil を書くこともあり、`__strong` の入出力引数は扱いません）。`ref mut Maybe<ref C>` と非オブジェクトの `ref mut Maybe<T>` は `extern def` で `E1008` `abi_nullable_payload`、メンバーで `objc_member_type` です。`export def`・コールバック・`extern view` の位置は `E1008` `objc_object_position`、`FnPtr<F>` の中は `fnptr_signature` です。
- **宣言の誤りに注意**: `__strong` の出力引数（`T * __strong *`）や、要素数を別引数で渡すオブジェクト配列（`id *`）を `ref mut Maybe<C>` と宣言すると、二重解放や一時領域外への書き込みになります。コンパイラは見分けられないため、`@trusted` の監査で確認してください。

## 弱参照（`ObjC.Weak<C>`）

`ObjC.Weak<C>` はオブジェクトへの弱参照を 1 つ所有する値で、Clang の `__weak` に相当します（[`@weak`](#ターゲット制約フレームワークリンク信頼性監査) によるシンボルの弱 import とは別物です）。オブジェクトを生存させず、オブジェクトが解放されると `ObjC.load` は `None` を返します。delegate・target・親への参照のように、強参照にすると循環してしまう参照に使います。

```tsuzuri
@trusted
extern class NSObject : ObjC.Object

@trusted
extern class NSTimer : NSObject {
    invalidate :: unit -> unit
}

/// The run loop owns the scheduled timer; the controller only watches it.
record Controller { timer: ObjC.Weak<NSTimer> }

def stop :: ref Controller -> unit = \controller ->
    match ObjC.load (ref controller.timer) with
    | Maybe.Some timer -> NSTimer.invalidate (ref timer)
    | Maybe.None -> ()
```

| 関数 | 型 | 処理 |
| --- | --- | --- |
| `ObjC.weak` | `ref C -> ObjC.Weak<C>` | 8 バイトのヒープ領域（ボックス）を確保し、`objc_initWeak` で弱参照の場所として登録する |
| `ObjC.load` | `ref ObjC.Weak<C> -> Maybe<C>` | `objc_loadWeakRetained` で読み、生きていれば retain 済みの `Some`、解放済み・解放中なら `None` |
| `ObjC.dup_weak` | `ref ObjC.Weak<C> -> ObjC.Weak<C>` | 新しいボックスに `objc_copyWeak` で同じオブジェクトへの弱参照を作る |

- **ボックスは移動しない**: libobjc は弱参照の場所のアドレスを表に登録するため、場所は移動してはなりません。値はボックスのアドレスだけを持ち、ムーブしてもボックス自体は移動しないので、レコード・共用体・タプル・`Maybe`・`Vec`・配列・`Anchor<T>` に格納して自由に移動できます。`Drop` で `objc_destroyWeak` を呼んでボックスを解放します。内部表現は外から見えません（`E1022`）。
- **値の性質**: `Copy` でも複製可能でもなく（複製は `ObjC.dup_weak`）、`Drop` で外部関数を呼ぶため再利用可能なクロージャには捕捉できません（`E1005`）。`Eq`・`Display`・`Hash` はありません。スレッド親和性は `C` と同じで、既定のクラスへの弱参照は生成スレッドに拘束され（触れる関数は `pinned`）、`extern class sync` のクラスへの弱参照は `tzroutine` へムーブできます。
- **コスト**: 作成と複製は確保 1 回と libobjc の呼び出し 1 回（弱参照表のロック）、読み出しは呼び出し 1 回、`Drop` は呼び出し 1 回と解放 1 回です。`objc_moveWeak`・`objc_storeWeak`・`objc_loadWeak` は使いません（代入は新しい弱参照を作り、古い値を `Drop` します）。
- **弱参照を許可しないクラス**: `-allowsWeakReference` が `NO` を返すクラスのオブジェクトに `ObjC.weak` を呼ぶと、`__weak` と同じく libobjc が `Cannot form weak reference to instance ...` を出力してプロセスを異常終了させます。タグ付きポインタのオブジェクト（小さな `NSNumber` など）と定数文字列（`ObjC.literal`）は解放されないため、`None` になりません。
- **トラップの戻りとメモリビュー**: `ObjC.weak`・`ObjC.dup_weak` を使うプログラムは `--trap-mode return` と組み合わせられません（`E2000` `option_conflict`。ホストへ戻るトラップが弱参照のボックスを登録解除せずに解放してしまうため）。メモリをコピー（マップ）する `extern view`（アドレスを受け取る形とデータシンボルの読み出し）のレコードにも `ObjC.Weak` は含められません（`E1008` `objc_object_position`）。
- **診断**: 型引数がオブジェクト型でない `ObjC.Weak<T>` や `ObjC.weak` の呼び出しは `E1005` `objc_target_not_class`、ABI 位置（`extern def`・メンバー・`export def`・コールバック・`FnPtr`・`@c_layout`・`extern view`）の `ObjC.Weak<C>` は `E1008` `objc_object_position`、3 つの関数を関数値として取り出すと `E1008` `objc_builtin_not_called` です。

## Objective-C 例外の境界（`Result<R, ObjC.Exception>`）

AppKit や Foundation は、範囲外の添字、未定義セレクタの送信、`nil` を許さない引数への `nil` などのプログラムの誤りを `NSException` で通知します。メソッド（`extern class`・`extern category` のメンバー）または `extern def` の戻り値型を `Result<R, ObjC.Exception>`（戻り値のない呼び出しは `Result<unit, ObjC.Exception>`）と宣言すると、その呼び出しは**例外の境界**になります。呼び出しの間にホストが Objective-C オブジェクトを送出すると、そのオブジェクトをこの呼び出し地点で受け取り、`Error` として返します。

```tsuzuri
@trusted
extern class TzThrower : ObjC.Object {
    class "new" make :: unit -> Self
    boom :: unit -> Result<unit, ObjC.Exception>
}

def main :: unit -> i32 = \() ->
    let thrower = TzThrower.make ()
    match TzThrower.boom (ref thrower) with
    | Ok () -> 1
    | Error e ->
        IO.puts $"{ObjC.exc_name (ref e)}: {ObjC.exc_reason (ref e)}"
        0
```

`-boom` が `@throw [NSException exceptionWithName:@"TzProbe" reason:@"from host" userInfo:nil]` を実行するホストとリンクすると、`-O0`・`-O3` のどちらでも `TzProbe: from host` を出力して終了コード 0 で終わります。

| 呼び出し中に起きたこと | 結果 |
| --- | --- |
| 正常に戻った | `Ok r`。`r` は `Result` なしで宣言した場合と同じ規則で作られます（`+0` のオブジェクトの retain、`BOOL` の正規化、`nil` の `None`。`Maybe` でないオブジェクト型の戻り値が `nil` なら `null extern handle` のトラップ） |
| Objective-C オブジェクトが送出された（`@throw`、`-[NSException raise]`。`NSException` 以外のオブジェクトも含む） | `Error e`。`e` は送出されたオブジェクトへの強参照を 1 つ所有します |
| C++ の例外などそのほかの外来の例外 | 受け取りません。従来どおり探索の段階でプロセスが異常終了します（ホストのフレームのデストラクタは実行されません） |

- **書ける位置と `R`**: `R` には、その位置に `Result` なしで書ける戻り値型（スカラー、`unit`、`bool`、オブジェクト `C` / `Maybe<C>`（`ObjC.Exception` を除く）、`Self` / `Maybe<Self>`、ハンドル、`@c_layout` レコード、`extern def` では所有バッファ）を書きます。C の関数型は `R` のものです（境界は C の ABI を変えません）。メソッドファミリや `@returns_retained` による所有規則も `R` に適用されます。`Result` やエラー型は型エイリアスや `std::Result` で書いてもかまいません（ファミリはエイリアスを解決した `R` で判定されます）。ただし `R` に `Self` / `Maybe<Self>` を書けるのは、`Result<_, ObjC.Exception>` または `std::Result<_, ObjC.Exception>` と綴った場合だけです（それ以外は `E0002` `objc_self_position`）。`R` が規則に合わない場合は `Result` なしと同じ診断です（`extern def` は `E1008` `unsupported_extern_signature`、メソッドは `E1008` `objc_member_type`）。エラー型が `ObjC.Exception` でない `Result` は境界ではありません。`@last_error` とは併用できません（`E1008` `last_error_result_shape`）。
- **アンワインドの範囲**: アンワインドされるのは、送出したホストのフレームから境界の呼び出しまでのホストのフレームだけです。Tsuzuri のフレームはアンワインドされず、`Drop` が飛ばされることもありません。ホストのフレームのクリーンアップはホストのコードの性質に従います（clang の ARC は既定で例外経路の release を省くため、Objective-C の `@catch` と同じくホスト側でオブジェクトが解放されないことがあります）。
- **例外経路での引数の扱い**: 呼び出しのために作った一時値（コンパクト文字列の UTF-16 へのコピー、借用のために退避した値）は例外経路でも解放されます。`ref mut` のレコードとスカラー、およびオブジェクト出力引数（`ref mut Maybe<C>`）は書き戻されず、呼び出し前の値のままです（ホストが送出前に一時領域へ書いたオブジェクトは場所に置かれず、retain も release もされません。ARC の `@catch` と同じです）（コピーせずに渡すバッファには、ホストが送出前に書き込んだ内容が残ることがあります）。`init` ファミリのメソッドが送出した場合、レシーバは消費済みとして扱われ、release されません。
- **境界でない呼び出し**: `Result<_, ObjC.Exception>` と宣言していない呼び出し、コールバックや `export def` のフレームを越える例外は、従来どおり最初の Tsuzuri のフレームで探索が止まり、プロセスが異常終了します（終了コード 134。外側にホストの `@catch` があっても届きません）。境界と同じ関数の中にある境界でない呼び出しも同じです。最適化によって末尾呼び出しになり Tsuzuri のフレームがスタックに残らない場合は外側の `@catch` に届くことがありますが、言語はこれを保証しないため、頼らないでください。
- **`ObjC.Exception`**: ルートが `ObjC.Object` の組み込みのオブジェクト型で、`sync`（Send かつ Sync）です。`Drop` 時に `objc_release` を 1 回呼びます。`Copy` ではなく、再利用できる関数値には捕捉できません。`ObjC.upcast (ref e)` / `ObjC.upcast_owned e` で `ObjC.Object` に、`ObjC.downcast` で宣言済みのクラス（`NSException` など）に変換でき、`ref ObjC.Exception` として `extern def` に借用で渡せます。境界以外で値を作る方法はなく（`ObjC.retain` は受け取ったオブジェクトの参照を増やすだけです）、`extern def`・メソッドの戻り値（`Maybe` や `Result` の `Ok` の中を含む）と C グローバルデータシンボルの読み取りに書くと `E1008` `objc_object_position`、`ObjC.downcast` の変換先にすると `E1005` `objc_target_not_class`、`extern class` の基底にすると `E1003` `objc_class_base_not_class` です。標準ライブラリの `Exception`（[エラー処理](../expressions/error-handling.md)の `try ... with`）とは別の型で、`try` の節には現れず、`Display`・`Eq` のインスタンスもありません。
- **`ObjC.exc_name` / `ObjC.exc_reason`**: `NSException`（とその派生）かどうかを実行時に `objc_lookUpClass("NSException")` と `objc_opt_isKindOfClass` で判定します（CoreFoundation のリンクは不要です）。名前は `-name`、理由は `-reason`（`nil` は空文字列）です。`NSException` でないオブジェクトの名前は空文字列、理由は `-description` に応答するなら `-description`、そうでなければ空文字列です。文字列は `-length` と `-getCharacters:range:` で UTF-16 のコード単位をそのままコピーします。取り出しの送信は境界ではありません。
- **`tzroutine`**: `tzroutine` の中でも受け取れ、スタックアンワインドはその `tzroutine` のスタックの中で終わります。境界の呼び出しは、メッセージ送信と同じくブロッキング境界として扱われます（`main` クラス宛てを除く）。ホストが autorelease してから送出したオブジェクトが溜まらないよう、境界を繰り返し呼ぶ処理は [`ObjC.pool`](#autorelease-poolobjcpool) でラップしてください。
- **効果・権限・ターゲット・バックエンド**: 境界の呼び出しの効果と権限は `Result` なしの同じ宣言と同じです（`extern` 効果、権限 `ffi`、`@trusted` がなければ `W1010`）。`ObjC.exc_name` / `ObjC.exc_reason` は `extern` と `alloc` の効果を持ち、権限 `ffi` の使用です。宣言はどのターゲットでも型検査を通り、到達した境界は WebAssembly では `E1008`（`abi_native_only`）、Apple 以外のネイティブターゲットでは `E1008`（`abi_apple_only`）です。`--backend fast` は境界を含むプログラムを `E2002`（`fast_backend_unsupported_construct`）で拒否します（`--backend llvm` に自動で切り替えることはありません）。
- **生成コード**: 境界は、呼び出しの形ごとに 1 つの `noinline` の補助関数（`tz.objc.boundary.<n>`）の中の `invoke` と、personality `__objc_personality_v0`、`catch ptr @OBJC_EHTYPE_id` の landing pad で実装されます。アンワインドテーブル（LSDA）を持つのはこの補助関数だけで、Tsuzuri の関数は従来どおりアンワインドテーブルを持ちません。境界を使わないプログラムの生成コードは変わりません。

## 型マッピングと `@c_layout` 構造体の値渡し

`objc_msgSend` の呼び出しシグネチャはメソッド宣言の型から厳密に生成されます。`extern def`（C 関数 ABI で狭幅整数や `bool` を 32 ビットに正規化する規約）とは異なり、Objective-C メッセージ送信では `BOOL` や狭幅整数がプラットフォームの Objective-C ABI どおりの幅で渡されます。

| Tsuzuri の型 | Objective-C 側の型 | ABI 上の受け渡し規約 |
| --- | --- | --- |
| `bool` | `BOOL` | Apple Silicon（Arm64）の 1 ビット真偽値として受け渡し。`ref mut bool` は 1 バイトの `BOOL *` |
| `i8` / `i8u` / `i16` / `i16u` | `char` / `unsigned char` / `short` / `unsigned short` | 符号拡張・ゼロ拡張付きの元幅スカラー |
| `i32` / `i32u` / `i64` / `i64u` | `int` / `unsigned int` / `NSInteger`（`long`） / `NSUInteger`（`unsigned long`） | 32 ビット / 64 ビット整数レジスタ |
| `f32` / `f64` | `float` / `double`（`CGFloat`） | 浮動小数点レジスタ |
| `ref C` / `Maybe<ref C>` | `C *`（オブジェクト引数） | `+0` 借用ポインタ（`None` は `nil`） |
| `C` / `Maybe<C>` / `Self` / `Maybe<Self>` | `C *` / `instancetype`（オブジェクト戻り値） | メソッドファミリまたは属性に従い強参照として所有 |
| `ObjC.Sel` / `ObjC.Class` | `SEL` / `Class` | ポインタ値（`Copy`、所有権なし） |
| `@c_layout` レコード `R` | C 構造体（`NSPoint`・`NSSize`・`NSRect`・`NSRange` 等） | AAPCS64 に準拠した構造体の値渡し・値返し（HFA は浮動小数点レジスタ、16 B 以下は整数レジスタ、超過時はポインタ / 間接結果レジスタ） |
| オペークハンドル、`ref R` / `ref mut R`、借用バッファ、コールバック、`FnPtr` | `extern def` と同一 | [ネイティブ連携と C ABI](./native-interop.md) の規約に準拠 |

`@c_layout` を持たない通常レコードの値渡し・値返し、および所有バッファの戻り値は `E1008`（`objc_member_type`）で拒否されます。Cocoa の幾何構造体などは `@c_layout` レコードとして宣言することで、ラッパーなしに値のまま受け渡しできます。

```tsuzuri
@c_layout
record NSPoint { x: f64, y: f64 }

@c_layout
record NSSize { width: f64, height: f64 }

@c_layout
record NSRect { origin: NSPoint, size: NSSize }

@trusted
extern class NSObject : ObjC.Object {
    class alloc :: unit -> Self
}

@trusted
extern class main NSWindow : NSObject {
    "initWithContentRect:styleMask:backing:defer:" init_with_content_rect :: NSRect -> i64u -> i64u -> bool -> Maybe<Self>
    frame :: unit -> NSRect
    "setReleasedWhenClosed:" set_released_when_closed :: bool -> unit
    close :: unit -> unit
}
```

## クラスを定義する（`extern class export` と `extern protocol`）

AppKit のカスタムビュー（`NSView` サブクラス）、デリゲート（`NSApplicationDelegate`・`NSWindowDelegate`）、target-action のレシーバなどは、`extern class export` と `extern protocol` により Tsuzuri の関数として型安全に定義できます。

```tsuzuri
@trusted
extern "TzCounting" protocol Counting {
    "countBy:" count_by :: i64 -> i64
    optional "resetCount" reset_count :: unit -> unit
}

@trusted
extern class NSObject : ObjC.Object {
    class "new" new_ :: unit -> Self
    "isEqual:" is_equal :: Maybe<ref ObjC.Object> -> bool
}

@trusted
extern "TzCounter" class export TzCounter : NSObject with Counting {
    override "isEqual:" is_equal :: Maybe<ref ObjC.Object> -> bool = on_is_equal
    "countBy:" count_by :: i64 -> i64 = on_count_by
}

def on_is_equal :: ref TzCounter -> i64 -> Maybe<ref ObjC.Object> -> bool = \self _token other ->
    TzCounter.Super.is_equal self other

def on_count_by :: ref TzCounter -> i64 -> i64 -> i64 = \_self token delta ->
    match token |> Anchor.update (\(n: i64) -> n + delta) with
    | Result.Ok () ->
        match token |> Anchor.read (\(n: ref i64) -> deref n) with
        | Result.Ok n -> n
        | Result.Error _ -> -1
    | Result.Error _ -> -1

def run_counter :: unit -> i64 = \() ->
    let total = Anchor.create 0
    let counter = TzCounter.new_ ()
    ObjC.set_state (Anchor.token (ref total)) (ref counter)
    let _ = Counting.count_by (ObjC.upcast (ref counter)) 5
    Counting.count_by (ObjC.upcast (ref counter)) 37
```

- **宣言と登録**: `extern ["RuntimeName"] class export [main | sync] Name : Base [with P, Q] { ... }`（`Base` は `NSObject` などの宣言済み `extern class` が必須であり、`ObjC.Object` 指定は `E1003` `objc_class_base_not_class`）はロード時のコンストラクタ（`@tz.objc.register_classes`）で `objc_allocateClassPair`・`class_addIvar`・`class_addMethod`・`class_addProtocol`・`objc_registerClassPair` を実行します。プロセス内に同一の実行時クラス名がすでに登録されている場合は診断メッセージを出力してトラップします（動的ロードした `.dylib` は実行時クラスがイメージから切り離せないため `dlclose` でアンロードしないでください）。
- **実装関数と状態（`ObjC.set_state`）**: 各メンバーは `[override] ["selector:"] name :: P1 -> ... -> Pn -> R = impl` と記述し、単相トップレベル関数 `impl :: ref Name -> i64 -> P1 -> ... -> Pn -> R`（無引数は `ref Name -> i64 -> R`、型不一致は `E1003` `objc_impl_type`）を結びます。第 2 引数の `i64` は最上位 `export` クラスの 8 バイト ivar `tz_state` から `monotonic` アトミック読み出しされたトークンです。生成直後は `0`（`Anchor` では `Stale`）であり、`ObjC.set_state key (ref obj)` で [`Anchor`](../stdlib/memory/anchor.md) のトークンを設定します（オブジェクト自身は状態を所有しません）。登録コンストラクタで ivar オフセットを 1 度だけ解決するため、IMP 呼び出しのオーバーヘッドは Clang の `.m` 実装と同等です（Apple Silicon `-O3` 実測で約 2.58 ns / 回）。
- **`override` と `Super` 送信**: 宣言された基底クラス連鎖に同一セレクタが存在する場合は先頭に文脈キーワード `override` が必須です（欠落は `E1008` `objc_missing_override`、基底不在の `override` は `E1008` `objc_override_without_base`、型不一致は `E1003` `objc_override_mismatch`）。なお、基底クラスの Tsuzuri 宣言に書かれていないセレクタを誤って同名定義すると実行時に上書きされるため、必要に応じて `method_getTypeEncoding` で基底と照合してください。クラスメソッド（`E1008` `objc_export_class_method_unsupported`）および `init`・`copy`・`mutableCopy`・`new` ファミリと `dealloc`（`E1008` `objc_export_family_unsupported`）は定義対象外です。`impl` の本体内では `Name.Super.m self a1 ... an` により `objc_msgSendSuper2` で基底実装を呼び出せます（外部での使用は `E1008` `objc_super_outside_export_class`）。
- **構造体の値渡し・値返し IMP**: `NSView` の `drawRect:`（`CGRect` 引数）や `intrinsicContentSize`（`CGSize` 戻り値）、`NSTextInputClient` の `selectedRange`（`NSRange` 戻り値）、32 バイト超の `sret` 構造体など、`@c_layout` レコードを値で受け渡しするメソッドを直接実装できます（`_objc_msgForward` と `forwardInvocation:` による回避策は不要です）。`@encode` の構造体タグにはレコードの短い型名が使用されます。
- **プロトコル（`extern protocol` と `with`）**: `extern ["RuntimeName"] protocol P [: Q, ...] { ... }` はプロトコル型（`local` 性質）を宣言します。`optional` を付けたメンバーは実装を省略できますが、未実装時の例外を防ぐため直接送信はできません（`E1008` `objc_optional_member_called`）。`with P`（通常の `extern class` にも指定可）を宣言したクラスは、`P` とその基底プロトコルの `optional` でない各メンバーを、そのクラスかスーパークラスで同じセレクター・同じ種類（インスタンスメソッドかクラスメソッドか）・同じ型で宣言している必要があります（`extern category` のメンバーは数えません。欠落は `E1008` `objc_protocol_member_missing`、型の不一致は `E1003` `objc_protocol_member_mismatch`）。型の比較では、例外の境界の `Result<R, ObjC.Exception>` を `R` と同じに扱い、Clang のオーバーライドと同じく、プロトコルの結果 `Maybe<T>` に対する `T` と、プロトコルの引数 `T` に対する `Maybe<T>` も受理します。`extern class export` では、宣言したメンバーに `= impl` で実装を結びます。適合を宣言したクラスからは `ObjC.upcast` / `ObjC.upcast_owned` で変換できます（非適合は `E1003` `objc_not_conforming`）。`ObjC.downcast` はプロトコル参照から具象クラスへの検査付き変換を受理し、プロトコル型自身への変換は拒否します（`E1005` `objc_target_not_class`）。また、実行時プロセス内に該当プロトコル実体が存在しない場合、`conformsToProtocol:` は `false` を返します。
- **`main` 終了前の解除手順**: AppKit の `delegate`（多くは weak 参照のため `main` 側で所有値を保持し続ける必要があります）や `NSTimer` が残ったまま `main` が戻ると、その後のメソッド呼び出しは W12 の寿命検査によりトラップします。`main` が終了する前に `[NSApp setDelegate:nil]` やタイマーの `invalidate` を実行してください（`[NSApp terminate:]` は `exit()` を呼ぶため `main` に戻らず `Drop` が走りません）。

## Block（`ObjC.Block<F>`）

Grand Central Dispatch（GCD）、Foundation の列挙メソッド（`enumerateObjectsUsingBlock:`）、AppKit・Network.framework の完了ハンドラーで使用される Apple C / Objective-C の Block（`R (^)(P1, ..., Pn)`）を生成・複製・受領・呼び出しできます。

```tsuzuri
@trusted
extern class NSObject : ObjC.Object

@trusted
extern class NSArray : NSObject {
    "enumerateObjectsUsingBlock:" enumerate :: ref ObjC.Block<(Maybe<ref ObjC.Object> -> i64u -> ref mut bool -> unit)> -> unit
}

def on_item :: i64 -> Maybe<ref ObjC.Object> -> i64u -> ref mut bool -> unit = \token _obj idx stop ->
    let _ = token |> Anchor.update (\(n: i64) -> n + 1)
    if idx == 1i64u then
        deref stop = true
    else
        ()

def count_first_two :: ref NSArray -> i64 = \items ->
    let visited = Anchor.create 0
    let blk = ObjC.block on_item (Anchor.token (ref visited))
    NSArray.enumerate items (ref blk)
    match Anchor.token (ref visited) |> Anchor.read (\(n: ref i64) -> deref n) with
    | Result.Ok n -> n
    | Result.Error _ -> -1
```

- **所有とスレッド特性**: `ObjC.Block<F>` はヒープ上の Block を 1 つ所有し、`Drop` で `libSystem` の `_Block_release` を呼び出します（非関数型 `F` は `E1005` `objc_block_not_function`）。`Send` かつ `Sync` であるため `tzroutine` や `Owned.function` へムーブしたり `Arc` で共有したりできますが、`Copy` ではなく再利用可能な関数値には捕捉できません（`E1005`）。複製には `ObjC.dup_block :: ref ObjC.Block<F> -> ObjC.Block<F>` を使用します。
- **構築と確保コスト**: `ObjC.block f token` は単相トップレベル関数 `f :: i64 -> P1 -> ... -> Pn -> R`（`f :: i64 -> R` は `ObjC.Block<(unit -> R)>`、先頭引数が `i64` 以外は `E1003` `objc_block_function_type`）と `i64` トークンから `@encode` シグネチャ付きスタックリテラルを生成し、`_Block_copy` でヒープへ昇格します。1 回の構築・呼び出し・解放のコストは Clang のヒープ Block と同等の約 35.1 ns（Apple Silicon `-O3` 実測）です。Block の構築・複製・呼び出し・解放および `+0` 借用引数や `@returns_retained` 戻り値の受領のみを使用するプログラムは `libSystem` のみで動作し `-lobjc` を必要としません（`+0` の Block 戻り値を `objc_retainBlock` で保持する場合のみ `libobjc` が自動リンクされます）。
- **`F` に指定可能な型**: 引数はスカラー・`bool`（`i1 zeroext`）・`ObjC.Sel`・`ObjC.Class`・非 ObjC 外部ハンドル・借用オブジェクト／プロトコル（`ref C`・`Maybe<ref C>`）・入れ子の借用 Block（`ref ObjC.Block<G>`・`Maybe<ref ObjC.Block<G>>`）・1 バイト `BOOL *` を含む可変スカラー借用（`ref mut bool`・`ref mut T`）、戻り値は `unit`・スカラー・`bool` です（範囲外は `E1008` `objc_block_type`）。
- **受領と直接呼び出し（`ObjC.call`）**: `extern def`・クラスメンバー・`extern class export` の IMP 引数では `+0` 借用 `ref ObjC.Block<F>`・`Maybe<ref ObjC.Block<F>>` として受け渡せます（IMP が受領する Block は呼び出し元のスタック Block でありうるため、呼び出し後に保持する場合は `Anchor.update (\_ -> Maybe.Some (ObjC.dup_block completion))` のように `ObjC.dup_block` でヒープ所有値に変換してください）。`extern def` とメンバーの戻り値では `ObjC.Block<F>`・`Maybe<ObjC.Block<F>>` を受領可能であり、Clang ARC の規約どおりメソッド名にかかわらず既定は `+0` として `objc_retainBlock` を呼び出します（`NS_RETURNS_RETAINED` に対応する `@returns_retained` 指定時は `+1` として省略）。任意の `ref ObjC.Block<F>` は `ObjC.call (ref blk) a1 ... an`（無引数は `ObjC.call (ref blk) ()`）で直接呼び出せます（部分適用・関数値化は `E1008` `objc_block_not_called`）。
- **GCD スレッドと `main` 終了前の取り消し**: GCD のワーカースレッドから呼ばれた Block 内で通常の `Anchor` を引くと `WrongThread` が返ります。メインスレッド上の状態を更新する場合は [`MainThread.post`](../stdlib/sync/mainthread.md) でメインスレッドへディスパッチするか、[`Anchor.Shared`](../stdlib/memory/anchor.md) を使用してください。また `main` 終了後に非同期 Block が呼ばれると W12 の検査でトラップするため、`main` が戻る前に `dispatch_source_cancel`・`nw_connection_cancel`・イベントモニター解除を実行してください。

## 組み込みモジュール `ObjC`

`ObjC` はコンパイラ組み込みの予約モジュールです（同名のユーザーファイル `ObjC.tz` は `E1011`）。型引数を持つ型 `ObjC.Weak` と `ObjC.Block` はオプトインの標準ライブラリファイル `std/ObjC.tz` に置かれ、`ObjC` を記述したプログラムが読み込みます（未使用のプログラムの生成コードは変わりません）。`ObjC.pool`・`ObjC.exc_name`・`ObjC.exc_reason` を除く関数は直接呼び出し専用であり、関数値として取り出すと `E1008`（`objc_builtin_not_called`、`ObjC.call` は `objc_block_not_called`）になります。

| 名前 | 種別 / 型シグネチャ | 説明 |
| --- | --- | --- |
| `ObjC.Object` / `ObjC.Class` / `ObjC.Sel` | 組み込み型 | Objective-C の汎用オブジェクト `id`、クラスオブジェクト `Class`、セレクタ `SEL` |
| `ObjC.retain` | `ref C -> C` | `objc_retain` を呼び出し、同じオブジェクトを指す新たな所有値 `C` を返す |
| `ObjC.upcast` | `ref C -> ref B` | 派生クラスの共有借用を基底クラス `B` の共有借用として扱う（実行時コストゼロ） |
| `ObjC.upcast_owned` | `C -> B` | 派生クラスの所有値を基底クラス `B` の所有値へ変換する（実行時コストゼロ） |
| `ObjC.downcast` | `ref C -> Maybe<D>` | `isKindOfClass:` 相当の実行時型検査し、`D` のインスタンスであれば retain して `Some`、そうでなければ `None` を返す |
| `ObjC.sel` | `string -> ObjC.Sel` | 文字列リテラルまたは `const` 文字列定数からセレクタ `ObjC.Sel` を取得する |
| `ObjC.literal` | `string -> NSString` | 補間を含まない文字列リテラルから静的定数 `NSString`（Objective-C の `@"..."` 相当）を生成する |
| `ObjC.pool` | `(unit -> 'a) -> 'a` | コールバックを autorelease pool の中で 1 回呼び出して戻り値を返す。`tzroutine` 上では実行中の OS スレッドへの固定を兼ねる（[Autorelease Pool](#autorelease-poolobjcpool)）。関数値としても渡せる |
| `ObjC.Weak<C>` | 型 | オブジェクトへの弱参照（[弱参照](#弱参照objcweakc)） |
| `ObjC.weak` | `ref C -> ObjC.Weak<C>` | オブジェクトへの弱参照を作る |
| `ObjC.load` | `ref ObjC.Weak<C> -> Maybe<C>` | 生きていれば retain して `Some`、解放済みなら `None` を返す |
| `ObjC.dup_weak` | `ref ObjC.Weak<C> -> ObjC.Weak<C>` | 同じオブジェクトへの弱参照をもう 1 つ作る |
| `ObjC.set_state` | `i64 -> ref C -> unit` | `extern class export`（またはその派生クラス）のインスタンス変数 `tz_state` へ `Anchor` トークンを書き込む |
| `ObjC.Block<F>` | 型 | 関数型 `F` の Apple C / Objective-C ヒープ Block 所有参照（`Send`・`Sync`、[Block](#blockobjcblockf)） |
| `ObjC.block` | `(i64 -> P1 -> ... -> Pn -> R) -> i64 -> ObjC.Block<(P1 -> ... -> Pn -> R)>` | トップレベル関数と `i64` トークンからヒープ Block を構築する（`i64 -> R` は `ObjC.Block<(unit -> R)>`） |
| `ObjC.dup_block` | `ref ObjC.Block<F> -> ObjC.Block<F>` | `_Block_copy` により同じ Block の所有参照をもう 1 つ返す |
| `ObjC.call` | `ref ObjC.Block<F> -> P1 -> ... -> Pn -> R` | 借用した Block を全引数で直接呼び出す |
| `ObjC.Exception` | 組み込み型 | 例外の境界が受け取った Objective-C オブジェクト（`sync`。[Objective-C 例外の境界](#objective-c-例外の境界resultr-objcexception)） |
| `ObjC.exc_name` | `ref ObjC.Exception -> string` | `NSException` なら `-name`、そうでなければ空文字列。関数値としても渡せる |
| `ObjC.exc_reason` | `ref ObjC.Exception -> string` | `NSException` なら `-reason`（`nil` は空文字列）、そうでなければ `-description`（応答しなければ空文字列）。関数値としても渡せる |

`ObjC.upcast`・`ObjC.upcast_owned`・`ObjC.downcast`・`ObjC.literal` の戻り値型と `ObjC.weak` の `C` は、引数や変数束縛・呼び出し先の型注釈（期待型）から決定されます（推論できない場合は `E1015`。基底クラスへの弱参照は `let w: ObjC.Weak<NSResponder> = ObjC.weak (ObjC.upcast (ref window))`）。`upcast` / `upcast_owned` の変換先 `B` は元の型 `C` 自身または宣言チェーン上の祖先クラス（`ObjC.Object` を含む）でなければなりません（違反時は `E1003` `objc_not_superclass`）。また、`ObjC.literal` の期待型は実行時クラス名が `"NSString"` であるクラス、その祖先クラス、または `ObjC.Object` に限られます（違反時は `E1003` `objc_literal_type`）。

### 引数の順序

`ObjC.set_state key (ref obj)` は書き込み対象のオブジェクトを最後の引数に置き、`ObjC.block f token` は対象を持たない構築関数、`ObjC.call (ref blk) a1 ... an` はリソースハンドルの例外（[`Owned.call`](../stdlib/memory/owned.md) と同じくハンドルが先頭）であり、その他の `ObjC` 関数はすべて単一引数です。また、`extern class`・`extern category`・`extern protocol` のメンバーは外部 FFI バインディングとして Objective-C のメッセージ構文に合わせ、レシーバを第 1 引数に置きます（[標準ライブラリの設計規約と引数順序](../stdlib/conventions.md)）。

## C 関数（`extern def`）との相互運用

CoreFoundation や Cocoa の C 関数に対しても、Objective-C クラス・プロトコル型、`ObjC.Block<F>`、および `ObjC.Class` / `ObjC.Sel` を受け渡すことができます。

| 宣言位置 | 使用可能な型 | 参照カウント規約 |
| --- | --- | --- |
| `extern def` の引数 | `ref C` / `Maybe<ref C>` / `ref ObjC.Block<F>` / `Maybe<ref ObjC.Block<F>>` | `+0`（呼び出し中のみの共有借用） |
| `extern def`・メンバーの出力引数 | `ref mut Maybe<C>`（`C * __autoreleasing *`） | 呼ぶ前は retain せずにコピー、戻った後に `objc_storeStrong` で書き戻し（[オブジェクト出力引数](#オブジェクト出力引数nserror-)） |
| `extern def` の戻り値 | `C` / `Maybe<C>` / `ObjC.Block<F>` / `Maybe<ObjC.Block<F>>` | 既定は `+0`（受領直後に自動 retain / `objc_retainBlock`）。`@returns_retained` 付与時は `+1`（retain せずそのまま所有） |
| C グローバルデータシンボルの読み取り（`extern "sym" view def :: unit -> C`） | `C` / `Maybe<C>` | 読み取り時に自動 retain（`@weak` 併用時は `Maybe<C>` が必須） |
| `extern def` の引数・戻り値、静的コールバックの引数 | `ObjC.Class` / `ObjC.Sel` | 非所有の `Copy` 値 |

上記以外の ABI 位置（`export def`、`@c_layout` レコードのフィールド、`FnPtr<F>`、コールバック関数のオブジェクト引数・戻り値、任意アドレスを読むメモリビュー `extern view`、出力引数以外の `ref mut`、配列・スライスの要素、`ObjC.Weak<C>`）に Objective-C オブジェクト型を置くことはできません（`E1008` `objc_object_position`。`ref mut C` だけは `E1008` `objc_inout_object`）。

## ターゲット制約・フレームワークリンク・信頼性監査

- **ターゲット検査**: `tsuzuri check` はホスト OS を問わず Objective-C 宣言と使用箇所の型検査を行えます。`tsuzuri build` でエントリーポイントや公開関数から到達した Objective-C 機能は、WebAssembly ターゲットでは `E1008`（`abi_native_only`）、Apple 以外のネイティブターゲットでは `E1008`（`abi_apple_only`）として拒否されます（未使用の宣言のみであれば他ターゲットのビルドを妨げません）。
- **リンク設定と `@weak` クラス**: Objective-C を使用するバイナリのリンク時にはコンパイラが自動的に `-lobjc` を付与します。Foundation や AppKit などのフレームワークを利用する場合は、CLI の `--framework Foundation --framework AppKit`、`Tsuzuri.toml` の `[native] frameworks`、またはシンボル単位の `@link(framework = "AppKit")` を指定します。`@link` は `extern class`（`export` でないもの）の前にも書け、クラスメソッドの送信や `ObjC.downcast` がクラスオブジェクト（`OBJC_CLASS_$_<実行時名>`）を読むときだけ、その framework をリンクします（クラスを型として使うだけではリンクしません）。`extern class export`・`extern category`・`extern protocol` はリンクするシンボルを持たないので、その前の `@link` は `E0002`（`misplaced_link_attribute`）です。カテゴリのメソッドだけを使うプログラムは、同じ framework のクラスの `@link` か `--framework` でリンクします。また、新しい macOS バージョンで追加されたクラスには `@weak` を `extern class` の前に付与することで Mach-O の weak import とし、旧 OS 上でクラスが存在しない場合は参照時点で明確な診断メッセージを出してトラップさせることができます。
- **効果・権限・`@trusted` 監査**: メッセージ送信、`ObjC.retain`、`ObjC.downcast`、`ObjC.pool`、`ObjC.weak`・`ObjC.load`・`ObjC.dup_weak`（`weak` と `dup_weak` は加えて `alloc` 効果）、`ObjC.exc_name`・`ObjC.exc_reason`（加えて `alloc` 効果）、およびオブジェクトと弱参照の `Drop` は `extern` 効果とパッケージ権限 `ffi` の対象です（出力引数の書き戻しは呼び出しの効果に含まれます）。`@trusted` を付与していない `extern class` や `extern category` を使用すると `--warn untrusted-extern`（`W1010`）の警告対象となり、`tsuzuri audit` ではクラス・カテゴリ単位（シンボル名 `OBJC_CLASS_$_<実行時名>`）で使用回数が集計されます。基底クラスのメソッドを派生クラス名で呼び出した場合（`Derived.m`）は、派生クラスと宣言元基底クラスの双方の使用として計上されるため、基底クラス側に `@trusted` がなければ `W1010` が報告されます。
- **`tzroutine` スケジューラと LSP 統合**: `tzroutine` を使用するプログラムでは、ワーカー上のメッセージ送信（`main` クラス宛てを除く）は `extern def` と同じくブロッキング境界として扱われ、待機中も他の `tzroutine` の実行を妨げません。また、`tsuzuri lsp` は `Owner.member` の呼び出しに対して定義ジャンプ、参照検索、ドキュメントコメントのホバー表示、およびレシーバを含むシグネチャヘルプを提供します。

## 運用上の注意点と現在の制限事項

- **Autorelease Pool の区切り方**: `+0` 戻り値自体は受領直後に自動 retain されますが、呼び出し先のフレームワーク内部で生成・autorelease された一時オブジェクトはスレッドの autorelease pool に積まれます。待機せずに大量のオブジェクトを生成するループ、および OS スレッドに固定した処理では、[`ObjC.pool`](#autorelease-poolobjcpool) で反復ごと（または一定回数ごと）に区切ってください。`objc_autoreleasePoolPush` / `objc_autoreleasePoolPop` を `extern def` で手書きする必要はありません。
- **`NSWindow` の二重解放防止（`releasedWhenClosed`）**: コードから生成した `NSWindow` は、Cocoa の既定動作では `close` 時に自身を一度 `release` します。Tsuzuri 側の所有権による `Drop` 時の `objc_release` と重なって二重解放になるのを防ぐため、`close` を呼ぶ前に必ず `setReleasedWhenClosed:` へ `false` を渡してください。
- **セレクタ文字列の省略条件**: セレクタ文字列を省略できるのは Tsuzuri メソッド名と Objective-C セレクタ名が完全に一致する無引数メソッドに限られます。たとえばセレクタ文字列を書かずに `double_value :: unit -> f64` と宣言すると、実行時に未定義セレクタ `double_value` が送信されて例外終了するため、`"doubleValue" double_value :: unit -> f64` のように明記してください。
- **借用バッファの長さ単位**: メソッドへ借用スライス `ref [T]` を渡した際に付随する長さ引数は、バイト数ではなく**要素数**です。バイト長を要求する `initWithBytes:length:` 等には `ref [ubyte]` を渡すか、バイト数を別途計算して渡してください。
- **未対応の Objective-C 機能**: 例外の境界（`Result<R, ObjC.Exception>`）でない呼び出しから Objective-C 例外が Tsuzuri フレームを越えて送出された場合は、プロセスが異常終了します。C++ の例外は受け取れず、`@finally` に当たる構文や、Tsuzuri から例外を送出する操作もありません。現時点では `extern class export` におけるクラスメソッドと `init`・`copy`・`mutableCopy`・`new` ファミリおよび `dealloc` のオーバーライド、プロトコル型を目的型とする `ObjC.downcast`、`optional` メンバーへの送信、オブジェクトや構造体を返す Block、呼ばれる側が書くオブジェクト出力引数（IMP や Block の `NSError **`）、`NULL` を渡す出力引数、弱参照の代入関数（`objc_storeWeak`）、および可変長引数メソッドには対応していません。

## 関連項目

- [ネイティブ連携と C ABI](./native-interop.md)
- [macOS アプリケーションバンドル（`--emit app`）](./macos-app-bundle.md)
- [MainThread](../stdlib/sync/mainthread.md)
- [対応プラットフォームとクロスコンパイル](./platforms.md)
- [コントラクトと属性](../expressions/contracts-and-attributes.md)
- [診断メッセージとエラーコード](./diagnostics.md)
- [標準ライブラリの設計規約と引数順序](../stdlib/conventions.md)
- [tzroutine による軽量並行処理](../concurrency/tzroutine.md)
