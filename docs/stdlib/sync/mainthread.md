# MainThread

`MainThread` は、`tzroutine` やホスト側のバックグラウンドスレッドで実行した処理の結果を、プロセスのメインスレッド（UI スレッド）へ安全にディスパッチするためのコンパイラ組み込みモジュールです。1 回呼び出し用の所有クロージャ [`Owned.Function<unit, unit>`](../memory/owned.md) をメインディスパッチキューへ投入し、メインスレッドがイベントループを駆動したタイミングで実行します。

`MainThread` は `std/` 配下にソースファイルを持たない常時可視の予約モジュールであり、同名のユーザーファイル `MainThread.tz` は `E1011` になります。`tsuzuri check` は全環境で利用できますが、実行コードのビルド対象は macOS（`aarch64-apple-darwin`）専用です。

## 要点

- `MainThread.post f` は所有クロージャ `Owned.Function<unit, unit>` をメインスレッド上で 1 回実行するよう非同期に予約して即座に戻り、実行完了後にクロージャを破棄します。
- `MainThread.after d f` は少なくとも `d` ナノ秒経過後にメインスレッド上で実行するよう予約します（`d <= 0` の場合は `post` と同等に即時予約されます）。
- `MainThread.is_current ()` は、呼び出し元の OS スレッドがプロセスのメインスレッドであるかどうかを `bool` で返します。
- 投入されたクロージャが実行されるのは、メインスレッドがメインディスパッチキュー（`[NSApp run]`・`CFRunLoopRun`・`dispatch_main`）を駆動している間に限られます。Tsuzuri ランタイムの待機操作（`Channel.recv`・`Time.sleep`・`WaitGroup.wait`・`main` 終了時のタスク待機）自体はキューを処理しません。ただし `MainThread.post` / `after` で実行待ちのクロージャが残っている間、デッドロック検出器は待機を偽のデッドロックとは判定しません。
- エントリーポイント（`main`・`test`・`bench`）の本体がリターンした時点で未実行のまま残っているクロージャは呼び出されずに順次破棄され、捕捉していた所有値の `Drop` も確実に 1 回実行されます。
- 全公開関数は `task` 効果を持つため、`pure def` 内からは呼び出せません（`E1029`）。

## メインスレッドへの処理ディスパッチ（`post` / `after`）

[`Routine.go`](./routine.md) と同様、引数には `Owned.function` で構築した所有クロージャを渡します。クロージャ環境へ捕捉できるのは `Send` を満たす所有値のみであり（`Rc` 等の非 `Send` 値を捕捉すると `E1013`）、`main`・`tzroutine`・ホスト側コールバック・`export def` を呼び出した外部スレッドのいずれからでもスレッド安全に投入できます。メインスレッド自身から `post` した場合もその場で同期実行はされず、次のキュー処理ターンへ積まれます。

次の例では、バックグラウンドの `tzroutine` から即時タスクと遅延タスクをメインスレッドへ投入し、メインスレッド側で CoreFoundation の Run Loop を駆動して処理した後に停止します（ビルド時は `--framework CoreFoundation` を指定します）。

```tsuzuri
@trusted
extern "CFRunLoopGetMain" def cf_run_loop_get_main :: unit -> i64

@trusted
extern "CFRunLoopRun" def cf_run_loop_run :: unit -> unit

@trusted
extern "CFRunLoopStop" def cf_run_loop_stop :: i64 -> unit

io def report :: string -> unit = \label ->
    IO.puts $"{label}: {MainThread.is_current ()}"

def main :: unit -> i32 = \() ->
    tzroutine {
        MainThread.post (Owned.function (\() -> report "posted on main"))
        MainThread.after (Time.millisecond() * 50) (Owned.function (\() -> {
            report "after on main";
            cf_run_loop_stop (cf_run_loop_get_main ())
        }))
    }
    cf_run_loop_run ()
    0
```

ビルドして実行すると、`posted on main: true` に続いて `after on main: true` が出力され、終了コード `0` で正常終了します。

### 実行順序とバッチ処理の規則

- **投入順序の保持**: 同一スレッドから連続して呼び出した `MainThread.post` は投入順に実行されます。`MainThread.after` は満了時刻の早い順に実行されます（同一時刻に満了するタスク間の順序は未規定です）。
- **ターン単位のバッチ実行と飢餓防止**: メインスレッドに処理機会が回ってくると、その時点で待機状態にある投入済みタスクがまとめて順番に実行されます。実行中のコールバック内から新たに `post` されたタスクは**次回のターン**へ回されるため、自己再投入を繰り返すタスクがイベントループの他の処理（再描画やユーザー入力）を永久にブロックすることはありません。なお、ホスト側が `dispatch_async(dispatch_get_main_queue(), ...)` で直接積んだブロックとの前後関係は規定されません。
- **イベントループ駆動の必要性**: メインスレッドが Run Loop を回さずに `Channel.recv` 等でブロックすると、投入済みクロージャは実行されません（その完了を別の `tzroutine` が待機している場合はデッドロックとして検出されます）。また、実行中のクロージャ内で発生したトラップは通常の実行時トラップと同様にプロセスを終了させます。

### 実行境界と終了時のクリーンアップ

投入されたクロージャは、C 静的コールバック（[ネイティブ連携と C ABI](../../compiler/native-interop.md)）と同一の実行境界規則のもとで動作します。

- `main` の実行中に呼び出されたクロージャは `main` の実行境界に属し、その内部で新たに起動された `tzroutine` も `main` 終了時の完了待機対象に含まれます。
- `main`・`test`・`bench` の本体がリターンした時点で未実行のタスクは、呼び出されることなく投入順に破棄されます。この破棄処理は境界終了時の `tzroutine` 完了待機より**前**に行われるため、捕捉値の `Drop` 実装内で起動された `tzroutine` も漏れなく待機されます。境界終了後に呼ばれた `post` / `after` はその場で即座に破棄されます。
- `i64` の上限に飽和するような到達不能な遅延時刻を持つ `after` は OS タイマーを消費せず、境界終了時の破棄まで保持されます。
- ライブラリ出力（`--emit object`・`shared`・`llvm`・`bitcode`）では Tsuzuri 側のエントリーポイント境界が存在しないため、投入されたタスクはホストプロセスの Run Loop によって実行されます。

## メインスレッド判定（`MainThread.is_current`）

`MainThread.is_current ()` は、呼び出し元の OS スレッドがプロセスのメインスレッドである場合に `true` を返します。`tzroutine` 本体や `Routine.with_locked_thread` のコールバックはスケジューラのワーカースレッド上で走るため `false` を返します（`Routine.with_locked_thread` は実行中のワーカースレッドへ固定する機能であり、メインスレッドへ移動させるものではありません）。

## スレッド拘束ハンドル（`extern type main` / `extern class main`）との連携

`MainThread.post` や `MainThread.after` の引数位置に `Owned.function (\() -> ...)` リテラルを**直接**記述した場合、そのクロージャ本体は OS スレッド拘束ハンドル（`extern type local`）やメインスレッド専用ハンドル（`extern type main` および AppKit の `extern class main`）を安全に操作できます。投入先が単一のメインスレッドに確定しているため、この呼び出し位置では `pinned` 効果および `main_thread` 効果が外側へ伝播せず、バックグラウンドの `tzroutine` から UI 更新処理を型安全にスケジュールできます。

```tsuzuri
extern type main Window

@trusted
extern "make_window" def make_window :: unit -> Window

@trusted
extern "close_window" def close_window :: own Window -> unit

def refresh :: unit -> unit = \() ->
    let window = make_window ()
    close_window window

def main :: unit -> i32 = \() ->
    tzroutine {
        // refresh は main_thread 効果を持つが、MainThread.post への直接投入のため受理される
        MainThread.post (Owned.function (\() -> refresh ()))
    }
    0
```

同じ `refresh` を `tzroutine { refresh () }` や `Routine.go`・`Time.after_func` で起動しようとすると `E1013`（`main_thread_code_spawned`）で静的に拒否されます。また、一度ローカル変数等へ束縛した `Owned.Function` 値を後から `post` に渡す書き方は一般の関数値生成とみなされ、`E1013`（`main_thread_function_value`）となります（詳細は [ネイティブ連携と C ABI](../../compiler/native-interop.md#メインスレッド専用ハンドルextern-type-main) を参照）。

## UI アプリケーション設計上の原則

- **メインスレッドをブロックしない**: `main` や UI コールバックの内部で `Channel.recv`・`Time.sleep`・`WaitGroup.wait` を呼ぶと Run Loop が停止し、ウィンドウ応答が凍結します。I/O や計算負荷の高い処理は `tzroutine` へ逃がし、完了後の画面反映のみを `MainThread.post` で戻します。
- **クリーンな終了処理**: AppKit の `[NSApp terminate:]` は内部で `exit()` を直接呼ぶため、`main` 関数へのリターンが行われず、実行中 `tzroutine` の待機やローカル変数の `Drop` が走りません。リソース解放を確実に行うには、`applicationShouldTerminate:` デリゲート等で終了をキャンセルしたうえで Run Loop を停止して `main` から通常リターンし、継続中のバックグラウンド処理には [`Context`](./context.md) でキャンセルを通知してください。
- **周期タイマーの使い分け**: UI 上の定期更新には `MainThread.after` の再スケジュールまたはホストフレームワークのタイマーを使用します。[`Time.after_func`](../sys/time.md) や [`Timer` / `Ticker`](./timer.md) はワーカースレッド上の `tzroutine` で発火します。
- **ホスト側スレッドからの通知**: GCD の完了ハンドラーなど Tsuzuri ランタイム管理外のホストスレッドから `tzroutine` へ値を送る場合は、[`Anchor.create_shared`](../memory/anchor.md) に `Channel` を格納し、コールバック内で `Anchor.read_shared` を介して送信します。

## 対応ターゲットと診断

| ビルド条件 | 挙動・診断コード |
| --- | --- |
| `tsuzuri check` | 全ホスト・全ターゲットで型検査可能 |
| macOS（`aarch64-apple-darwin`）での `build`・`run`・`test`・`bench` | 利用可能（`libSystem` 内の `libdispatch` を使用するため追加リンク指定は不要） |
| macOS 以外のネイティブターゲット | `E2002`（`platform_unsupported_api`）。`--emit llvm` のみ出力可能 |
| WebAssembly（`wasm32` / `wasm64`） | `E2000`（`wasm_main_thread_unsupported`） |
| `--trap-mode return` または `--freestanding` との併用 | `E2000`（`option_conflict`） |

## 他言語との対応

| 言語 | 対応する機構 |
| --- | --- |
| Swift | `DispatchQueue.main.async` / `asyncAfter`、`Thread.isMainThread`（`@MainActor` による静的隔離は `extern type main` / `extern class main` に対応） |
| Kotlin | `withContext(Dispatchers.Main)`、`Handler(Looper.getMainLooper()).post` |
| C# | `SynchronizationContext.Post`、`Dispatcher.BeginInvoke` |

なお、メインスレッド自身から呼んだ際に自己デッドロックを引き起こす同期呼び出し API（`dispatch_sync` 相当）は意図的に提供していません。結果を受け取る必要があるワーカー処理では `Channel` を併用してください。

## 引数の順序

`MainThread.post` および `MainThread.is_current` は単一引数関数です。`MainThread.after d f` は [`Time.after_func d f`](../sys/time.md) と同じく、遅延ナノ秒 `d` を第 1 引数、実行する所有クロージャ `f` を第 2 引数に取ります（[標準ライブラリの設計規約と引数順序](../conventions.md)）。

## 公開 API

`MainThread` モジュールの全 3 公開関数の一覧です。

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `MainThread.post` | `own Owned.Function<unit, unit> -> unit` | 所有クロージャをメインスレッドのキューへ予約して即座に戻り、実行後に破棄する |
| `MainThread.after` | `i64 -> own Owned.Function<unit, unit> -> unit` | 指定ナノ秒以上の経過後にメインスレッドで 1 回実行するよう予約する（`d <= 0` は即時予約） |
| `MainThread.is_current` | `unit -> bool` | 呼び出し元の OS スレッドがプロセスのメインスレッドであれば `true` を返す |

## 関連項目

- [Routine](./routine.md)
- [Owned](../memory/owned.md)
- [Anchor](../memory/anchor.md)
- [Time](../sys/time.md)
- [ネイティブ連携と C ABI](../../compiler/native-interop.md)
- [Objective-C 連携（`extern class` と `ObjC`）](../../compiler/objective-c.md)
- [macOS アプリケーションバンドル（`--emit app`）](../../compiler/macos-app-bundle.md)
- [対応プラットフォームとクロスコンパイル](../../compiler/platforms.md)
- [標準ライブラリの設計規約と引数順序](../conventions.md)
