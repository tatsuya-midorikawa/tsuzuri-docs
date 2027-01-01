# 安定性と互換性ポリシー

本章では、コンパイラのバージョンアップに際して利用者の既存コードや外部連携ツールが破損しないよう、Tsuzuri が**安定として保証する対象**と**保証しない対象**、ビルド日に基づく日付バージョン（CalVer: `YYYY.MM.DD+stable.N`）による**単一言語仕様管理**、宣言の非推奨化（`@deprecated`）の手順、および `tsuzuri api-diff` を用いた公開 API 差分検査の基準を定義します。

## 要点

- Tsuzuri はビルド当日の日付に基づく**日付バージョン（`YYYY.MM.DD+stable.N`、例: `2026.12.14+stable.1`）**で単一の言語仕様を管理します。同日に複数回リリースする場合は末尾の連番を `+stable.2`、`+stable.3` … とインクリメントします。
- 公開 C / WebAssembly ABI、診断コードと原因識別子 `kind`、CLI の `--json` スキーマ、知識グラフスキーマ（`tz-kg/1` / `tz-facts/1`）、MCP ツールスキーマ、および適合性規則 ID（`AREA-NNN`）は破壊的変更から保護されます。
- 一方、内部の LLVM IR 構造、ビルドキャッシュ形式、人間向けの診断メッセージ文言やヒント文言、新規警告の追加有無は改善のため変更されることがあります。

## 安定性保証の範囲

### 安定として保証する項目

| 対象領域 | 保証される不変条件 |
| --- | --- |
| 構文と意味論 | 言語仕様が定める型付け、評価順序、所有権・借用規則、数値のオーバーフロー・丸め・NaN・トラップ条件（コンパイラのバグ修正を除く） |
| 標準ライブラリの公開 API | 公開済みモジュール・型・関数の削除や破壊的なシグネチャ変更を行わない（後述の「既知の例外」を除く） |
| 公開 C / WebAssembly ABI | ルートパッケージの `export def` の `tz_<name>` シンボル、`--emit header` の C 型レイアウトと多重インクルード保護、`tsuzuri_*` ランタイム境界シンボル、`extern` のリンク名・import 名、`.trap.json` および `.overflow.json` の既存 JSON キー |
| 診断コード・重要度・`kind`・JSON キー | 診断コード（`E1012` 等）や `kind`（`use_after_move` 等）の削除・改名・別条件への再利用を行わない（1 つの `kind` をより細かい `kind` へ分割する拡張のみ可）。`--json` の既存フィールド名・順序・`role`・`applicability` 語彙を維持する |
| 適合性規則 ID | `_specs/rules/` の規則 ID（`OWN-012` 等）を再利用しない。意味が変わる場合は `retired` とし新番号を付与する（[仕様規則体系と適合性テスト](./conformance.md) 参照） |
| 知識グラフスキーマと `tsuzuri kg` | `target/tz/kg/` のファイル構成、`manifest.json`（`tz-kg/1`）および `nodes.jsonl`・`edges.jsonl`・`tests.jsonl`・`facts/`（`tz-facts/1`）・`layout/` の既存キー名と意味、終了コード規約（フィールドや列挙値の追加は互換拡張として行われる） |
| 各種 CLI / MCP 構造化出力 | `tsuzuri guide --json`（`tz-guide/1`）、`tsuzuri fix --json`、`tsuzuri explain --json`、`tsuzuri api-diff --json`、`tsuzuri audit --json`（`tz-audit/1` と 9 種の権限語彙）、`tsuzuri find --json`、`tsuzuri kg impact --json`、`tsuzuri kg diagram --json`、`tsuzuri test --doc --json`、および `tsuzuri mcp` のツール名・入力引数・`structuredContent` の既存キー |

### 保証の対象外となる項目

| 対象領域 | 保証外とする理由 |
| --- | --- |
| 生成される LLVM IR・内部シンボル・内部メモリ配置 | 最適化の改善やレコードフィールドの詰め替え最適化等のために変更される（`@c_layout` や公開 ABI 境界を除く） |
| ビルドキャッシュ・構文解析キャッシュの内部形式 | コンパイラバイナリが更新されれば自動的に無効化・再生成される |
| 人間向けメッセージ・ガイド・要約カードの文言 | 診断の `message`・`help`・修正案 `title`、`tsuzuri explain` や `tsuzuri guide` の英語本文、知識グラフ `brief` カードの行順序や表現、MCP の説明文、生成図表の細部レイアウト（Mermaid 構文としての妥当性は維持） |
| 新規警告の発行と `--deny-warnings` の合否 | 解析精度の向上や依存パッケージの `@deprecated` 追加により新たな警告が報告される場合がある（`tsuzuri test` の整数折り返し検出箇所の増減を含む） |
| 標準ライブラリ関数が内部で要する権限 | 内部実装の改善に伴い `[capabilities]` が算出する所要権限が変化する可能性がある（発生時はリリースノートで告知） |
| 実験的と明記された機能 | GPU カーネル出力（`wgsl` / `spirv` 系および `Gpu` モジュール）などは仕様確定まで変更される場合がある |

## 言語バージョン管理（CalVer）

Tsuzuri はビルド日に基づく `YYYY.MM.DD+stable.N`（先頭ゼロなし 10 進数、`N` は 1 始まりの整数、現行バージョンは Tsuzuri 2027.1.1+stable.4）の単一バージョン番号で言語仕様とコンパイラを一元管理します（同一日に追加リリースを行う場合は `2026.12.14+stable.2` のように末尾をインクリメントします。また Visual Studio Marketplace で配布する VS Code 拡張機能は Marketplace の 3 セグメント数値バージョン制約に合わせて `YYYY.MMDD.N`、すなわち第 2 セグメント `M * 100 + DD` の `2026.1214.1` 等で採番します）。拡張の公開時には同梱コンパイラも同じ日付と連番へ更新し、各 VSIX で `--version` の出力を検証します。例えば拡張 `2026.1214.2` にはコンパイラ `2026.12.14+stable.2` が同梱されます。マニフェスト（`Tsuzuri.toml`）のあるパッケージ、単一ファイル、`tsuzuri script`、`tsuzuri repl`、および標準ライブラリのすべてが同一の単一言語規則で解析・型検査されます（`Tsuzuri.toml` の `[package]` が受理するキーは `name`・`version`・`namespace` の 3 つのみであり、それ以外の未知のキーを指定した場合は `E0002` となります）。

## 非推奨化（`@deprecated`）と互換性の例外

### 宣言を非推奨にする手順

1. **タグの付与**: 対象宣言（`def`・`record`・`union`）の `///` ドキュメントコメント内に `/// @deprecated use Module.new_name instead` の行を追加します。`tsuzuri doc` と LSP ホバーに非推奨案内が表示されます。
2. **呼び出し側での警告（`W1005`）**: 別パッケージから参照された際に既定で警告 `W1005` が発生します（同一パッケージ内の参照には警告を出さないため、段階的な内部移行中も自身の `--deny-warnings` ビルドを妨げません）。代替関数が同一シグネチャで明記されていれば `tsuzuri fix --applicability likely` で自動置換できます。
3. **削除とバージョニング**: 標準ライブラリの公開宣言は削除されません。ユーザーパッケージで公開宣言を削除する場合は破壊的変更となるため、`tsuzuri api-diff` で確認のうえ、セマンティックバージョニングに従い互換範囲が変わるバージョン（バージョン 1.0.0 以降は MAJOR、0.x 台では MINOR）を引き上げます。

### 標準ライブラリ拡張に伴う既知の例外

標準ライブラリの公開 API は削除しませんが、以下の拡張・変更は既存コードへ影響し得るため、実施時にはリリースノートで告知されます。

- **新規標準モジュール名の追加**: 標準モジュール名は予約されるため、同名のユーザーモジュールが存在すると `E1011` となります。
- **標準共用体へのケース追加**: ワイルドカードなしで網羅的 `match` を行っていたコードが `E1021` となるため、原則として破壊的変更と同等の慎重な審査を経た場合のみ行われます。
- **組み込みモジュール `ObjC`・`MainThread` 等の予約**: [Objective-C 連携](./objective-c.md) や [`MainThread`](../stdlib/sync/mainthread.md) の導入に伴い、`ObjC` 等は予約モジュール名となりました（同名のルートファイル `ObjC.tz` は `E1011`）。
- **`objc_object_position` の分割（M23）**: Objective-C オブジェクトの出力引数 `ref mut Maybe<C>` を受け付けるようになり、`ref mut C` は `objc_object_position` から分けた新しい kind `objc_inout_object`（同じ `E1008`）で報告されます。元の kind は残りの位置に使い続けます。
- **型エイリアスまたは `std::Maybe` でオブジェクトを返すメソッドのファミリ判定（不具合修正）**: 戻り値のオブジェクト型を型エイリアス（`type Made = NSObject` の `Made`）や `std::Maybe<C>` で書いたメソッドには、以前はメソッドファミリが適用されず、`copy` などの `+1` の戻り値を重ねて retain して解放漏れとなり、`init` ファミリは消費するレシーバを借用として扱っていました。現在はエイリアスを解決した型でファミリを判定します。このため該当する `init` ファミリのメソッドはレシーバを所有値で受け取り、`(ref object)` で呼び出していたコードは `E1003` になります（レシーバをムーブして渡してください）。エイリアスも `std::Maybe` も使わないメソッドの動作は変わりません。
- **標準型クラスインスタンスの追加**: オーファン規則により通常の衝突は防がれますが、多相インスタンスや組み込みクラスの拡充によって候補が複数になり曖昧性エラー（`E1043`）が生じる場合があります。
- **標準ライブラリ関数名と無修飾組み込み関数のシンプル化・重複排除（KS03〜KS06）**: 標準ライブラリの公開関数名および無修飾組み込み関数を、C 標準ライブラリ風の簡潔な語彙かつモジュール名との意味重複がない名称へ改名しました（`Dir`・`File`・`Path`・`Env`・`Time`・`Char`・`Utf8Char` の 32 関数、`Maybe`・`Result`・`String`・`Utf8String`・`ZString`・`ZUtf8String`・`Bytes`・`SmallBytes`・`ByteWriter`・`BufIo`・`Json` の 112 旧関数名、コレクション・同期プリミティブ・`Fft`・`MatrixView`・`Tensor`・`TensorCodec`・`TensorIO`・`ObjC` の 22 モジュール 138 旧関数名、`IO` の公開入出力 10 関数（`print`・`puts`・`eprint`・`eputs`・`gets` と `try_` 版、旧 18 名からの直接移行）、および無修飾組み込み 4 関数（`strdup`・`str`・`int`・`flt`））。引数順序・型シグネチャ・エラー条件・権限分類・コンパクト文字列表現・`@soa` 自動実装・公開ホスト ABI（`tsuzuri_io.*`・`tsuzuri_os_*` 等）および組み込み `Time.sleep`・局所変数シャドウイング規則の意味論は不変です。旧関数名はすべて `E1040`（`renamed_std_function`・`renamed_io_function`・`renamed_builtin`）として診断され、`tsuzuri fix` 1 ラウンドで自動移行できます。
- **`TensorCodec`・`TensorIO` の形式サフィックス廃止とアーカイブ API 統合（GA20 D5）**: 関数名末尾の不要な形式サフィックス（`_npy`・`_st`・`_npz`・`_csv`）を廃止し、単一テンソル（`encode`・`decode`・`inspect`・`save`・`load`・`mmap`・`mmap_as`・`with_mmap` および `_raw` 版）、区切りテキスト（`encode_text`・`decode_text`・`save_text`・`load_text`）、単一エントリ検査・マップ（`inspect_entry`・`mmap_entry`）へ整理しました。複数テンソルアーカイブは `union TensorCodec.ArchiveFormat` を引数に取る `encode_archive`・`TensorIO.save_archive` と自動判別する `decode_archive`・`TensorIO.load_archive` へ統合しています（`TensorIO` の `fs` 権限関数は 16 → 12 関数）。1 対 1 でシグネチャが一致する旧関数名は `E1040`（`renamed_std_function`）と `tsuzuri fix` で自動移行できます。
- **書き出し専用 WebAssembly モジュールの `tsuzuri_alloc`・`tsuzuri_free` エクスポート除外（PM26）**: `--wasm-host` を指定しない `wasm32` / `wasm64` モジュール（`.wasm`）のうち、標準入出力で書き出し（`tsuzuri_io.write`）のみを使用し、`tsuzuri_io.read_line`・ホスト ABI・OS API・`--wasm-feature net`・`--allocator counting` のいずれも持たないモジュール（引数を受け取るものや JSPI で spawn するものを含む）からは、`tsuzuri_alloc`・`tsuzuri_free` のエクスポートを外し `memory` のみをエクスポートします（`--wasm-host wasi`・読み込み・ホスト ABI・OS API・`net`・`counting` および IR／`--emit object` の weak 定義は不変）。書き出し専用モジュールに対して独自のホストから `tsuzuri_alloc` を直接呼び出していた場合は、入力 ABI・ホスト ABI（文字列・配列・レコード等）を使う `export def` または `--allocator counting` を使用してください。
- **コレクション 8 モジュールの `iter` 関数の戻り値型変更（PR71 Phase 4 / 案 C）**: `Vec.iter`・`Map.iter`・`Set.iter`・`HashMap.iter`・`HashSet.iter`・`SmallVec.iter`・`Arena.iter`・`PriorityQueue.iter` の戻り値型を、遅延 `Seq<...>` から各モジュールが宣言する具体 `Iterator` レコード（`Vec.Iter<'a> { r }`・`Map.Iter<'key, 'value> { r }`・`Set.Iter<'key> { r }`・`HashMap.Iter<'key, 'value> { r }`・`HashSet.Iter<'key> { r }`・`SmallVec.Iter<'a, N> { r }`・`Arena.Iter<'a> { r }`・`PriorityQueue.Iter<'element, 'priority> { r }`）へ変更しました。`for ... in M.iter ...` の記述はそのまま動作し、ヒープ確保なしで走査できます。`Seq<...>` を期待する箇所や型注釈を書いているコードは、新設の `Seq.of_iter` で変換してください。`Array.to_seq`・`Array.to_seqr`・`List.to_seq`・`List.to_seqr`・`*.of_seq`・`Seq` モジュールの既存関数のシグネチャは変わりません。
- **コレクション反復子レコード 8 種のオペーク化（GE03 / D-76）**: `HashMap.Iter`・`HashSet.Iter`・`Map.Iter`・`Set.Iter`・`PriorityQueue.Iter`・`Vec.Iter`・`SmallVec.Iter`・`Arena.Iter` の 8 種をモジュールの外からオペーク（非公開内部表現）とし、レコード構築・フィールド参照・フィールド代入・パターン分解・レコード更新を `E1022`（`opaque_type_representation`）で拒否するようにしました。型注釈・引数・戻り値・フィールドの型としての利用と `Iterator` プロトコル／`for ... in` はそのまま動作します。先頭の `n` 個を飛ばすコードは `Iter.skip n (M.iter ...)`、番号を使うコードは `Iter.enumerate (M.iter ...)` へ書き換えてください。
- **単独の CR（`\r`）を含むソースの拒否（GE02 / D-76）**: 直後に LF（`\n`）が続かない単独の CR を含むソースファイルは、コメントや shebang 行の内部を含めて字句解析で `E0001`（`lone_carriage_return`）として拒否されます。単独の CR を含むファイルは LF または CRLF で保存し直してください。LF のみ・CRLF のみ・両者が混在したソースは従来どおり受理されます。
- **束縛の値を始める `if` に続く次行の `else`・`elif` の解釈（GD54 / D-75）**: `let`・`let mut`・`let!`・`use`・`where` の同じ行で始まる `if` の次の行にあり、`if` より左かつ束縛先頭と同じ列以上（波括弧内では列を問わない）に書かれた `else`・`elif` は、これまで `let ... else` として読まれていましたが、その `if` の `else`・`elif` として解釈されるようになりました。従来 `W1003`（到達不能な `let ... else`）を伴って受理されていた `let () = if c then ... \n else return -1` のようなコードでは、`else` 側が `if` の分岐として実行されるようになります（`W1003` も解消されます）。`if` にすでに `else` があり、その後にさらに `else` が続く形や、`if` が束縛行の先頭以外で入れ子になっている形の意味は変わりません。
- **定数や `const` パラメータを隠すローカル変数の `::<...>` への渡し（GD99 / D-76）**: 定数や `const` パラメータと同じ名前のローカル変数（`let`・仮引数・ラムダ引数・`for` 変数・パターン束縛）が見える位置で、その名前を `f::<K>` や `f::<(K + 1)>` の `const` 実引数に書いたプログラムは、以前は隠れた定数または `const` パラメータの値で特殊化されていましたが、実行時変数の渡しとして `E1005` で拒否されるようになりました。ローカル変数の名前を変えてください。型注釈の中の長さ・スケール名（`[i64; K]` 等）や、ローカル変数の宣言より前（束縛の右辺を含む）・スコープ外の `f::<K>` は従来どおり受理されます。
- **標準入出力・OS / ネットワーク API の直接実行 `io def` 統一と読み取り引数の共有借用化（A64 / E40）**: `IO`（`gets`・`print`・`puts`・`eprint`・`eputs` と `try_` 版）・`File`・`Dir`・`Env`・`Process`・`Time`・`Random`（OS 乱数 3 関数）・`Net`・`BufIo`・`TensorIO` の各 I/O 操作を、遅延 `IO<...>` 返却から直接実行の `io def` へ統一し、パス・環境変数名・プロセス引数・書き込みデータ・コンソール出力値などの読み取り専用引数を共有借用（`string`・`[ubyte]`・`[string]`・`Display<'a> => 'a`）へ改めました。未実行の遅延アクション `IO<'a>` と `IO { ... }` ビルダーはそのまま維持されます。移行後の `io def` 呼び出しに対する旧来の `do! IO.puts x` や非ビルダー文脈での `let! r = File.reads p` は `E1040`（`migrated_direct_io_call`）として診断され、`tsuzuri fix` 1 ラウンドで自動移行できます。

### C ABI の既知の変更

- **`@c_layout` レコードの `extern def` における値渡し・値返し化**: `extern def` の引数・戻り値に `ref` なしで指定した `@c_layout` レコードの呼び出し規約が変更されました。旧仕様では入力を `const T *`、戻り値を先頭 out ポインタで受け渡していましたが、現在は C 構造体の値渡し・値返し（`struct T` そのもの）として扱われます。ソースコード自体はコンパイルエラーにならずそのまま通過するため、ポインタを受け取る C 関数を `ref` なしで宣言していた既存コードは、入力引数を `ref R`、出力引数を `ref mut R` に書き換えてください。なお、`@c_layout` を持たないレコード、`ref R` / `ref mut R`、`export def` に変更はありません（またネイティブターゲットでは静的コールバックおよび `FnPtr<F>` でも `@c_layout` レコードと借用バッファを指定可能になりました。[ネイティブ連携と C ABI](./native-interop.md#構造体の値渡しと値返し)）。また、高速バックエンド（`--backend fast`）は単一スカラーに下がらない構造体の値渡しを `E2002` で拒否するため、該当するプログラムでは既定の `--backend llvm` を使用します。
- **内部ランタイムヘルパーの `tsuzuri_` 接頭辞化（GD57）**: 埋め込まれるランタイムの内部シンボルを `tz_` 接頭辞から `tsuzuri_` 接頭辞へ統一しました（例: `tz_soft_*` → `tsuzuri_soft_*`、`tz_small_*` → `tsuzuri_small_*`、`tz_small_stats` → `tsuzuri_small_stats`）。これにより `tz_` 接頭辞はユーザーの `export def` 専用となります。既存の `--emit object --allocator small` オブジェクトを新しいオブジェクトと混在リンクする場合は、同一バージョンのコンパイラで再ビルドしてください。

### パッケージと名前解決の既知の変更

マニフェスト（`Tsuzuri.toml`）を持つパッケージについて、次の 3 点が変わりました（E30）。マニフェストのないプログラムには、どれも当たりません。移行の方法は [パッケージ管理の「以前との違い」](../modules/packages.md#以前との違い) にあります。

- **直接依存だけを名指しできる**: パッケージのコードが名前で参照できるのは、自身のモジュール、`[dependencies]` に書いた直接依存、標準ライブラリだけになりました。間接依存や、自分に依存しているパッケージの名前を書いていたコードは、存在しない名前と同じ診断（`E1002`・`E1004`、`using` では `E1011`）になります。間接依存は、自分の `[dependencies]` に足して名指しします。
- **依存パッケージの `export def` はホストのシンボルにならない**: `tz_<name>` のシンボル、ヘッダー、バインディングに現れるのは、ルートパッケージの `export def` だけになりました。依存パッケージの `export def` をホストから呼んでいた場合は、ルートパッケージに `export def` を書いて、そこから依存パッケージの関数を呼びます。
- **依存パッケージのインスタンスのオーファン規則**: 依存パッケージが宣言する `instance` は、型クラスの種類によらず、そのパッケージが型クラスかディスパッチ位置の先頭の型コンストラクタを宣言している必要があります（違反は `E1016` `orphan_instance`）。ルートパッケージの規則は変わりません。

このほか、`tsuzuri check` と `tsuzuri audit` は、以前は `E2000` だった `--target` を受け付け、指定したターゲットのソースを検査するようになりました（E31。[対応プラットフォームとクロスコンパイル](./platforms.md#開発機と違うターゲットの検査)）。

## `tsuzuri api-diff` による公開 API 互換性検査

パッケージのリリース前には、旧バージョンのワークツリー等と比較して意図しない破壊的変更が混入していないかを `tsuzuri api-diff` で検証します。比較対象にはパッケージディレクトリ、ルートファイル、`.tzlib`、および `.tzapi` を自由に組み合わせて指定できます。`[sources]` や `@cfg` を使用するパッケージでは `--target` 省略時に全 7 ターゲットプロファイルが比較され、`--target` を指定すると単一ターゲットに絞り込んで比較できます。

```sh
git worktree add ../mylib-prev v0.2.0
tsuzuri api-diff ../mylib-prev . --effective
```

### 変更の判定基準サマリー

| 変更内容 | 判定 | 理由 |
| --- | --- | --- |
| 公開宣言の削除・`private` 化・モジュールや名前空間の改名 | `breaking` | 既存の参照元がリンク・名前解決できなくなるため |
| 関数・定数・型エイリアスのシグネチャ変更、`export` や `const def` の `const` 削除 | `breaking` | 呼び出し側や他モジュールの定数初期化式が破損するため |
| 公開 `record` へのフィールド追加・削除・型変更・順序変更 | `breaking` | 全フィールド指定のリテラル構築式や C ABI 配置が壊れるため |
| 公開 `union` へのケース追加・削除・ペイロード変更・順序変更 | `breaking` | 網羅的 `match` が `E1021` になるため |
| `extern class` の実行時クラス名・基底クラス・スレッド修飾子（`sync` / `main`）の変更、メンバーの削除やセレクタ・型・所有権属性の変更 | `breaking` | クラス階層・スレッド安全性・メッセージ送信の C ABI および参照カウント規約が変化するため（新規メンバーの追加は `non-breaking`） |
| 既定実装を持たない `class` メソッドの追加、既存既定実装の削除 | `breaking` | 既存の外部 `instance` 実装がコンパイル不能になるため |
| `deriving` や公開 `instance` の削除、`@requires`・`@refines` の追加、`@ensures`・`@returns` や効果属性（`@no_alloc` 等）の削除、公開型への `@must_consume` の追加、公開型への `@opaque` の追加、公開関数からの `@inlinable` の削除、`extern def` の `@consumes` 対象の変更 | `breaking` | 満たしていた型クラス制約・事前/事後条件・効果保証やパッケージ外への内部表現・本体公開が失われるか、呼び出し側に新たな消費義務が課されるため |
| 公開関数のエフェクト水準拡大（`pure def` → 通常 `def` / `io def`、通常 `def` → `io def`）、コールバック引数の厳格化（`io (A -> B)` → `(A -> B)` → `pure (A -> B)`）、戻り値関数型の拡大（`pure (A -> B)` → `(A -> B)` → `io (A -> B)`）、`pure def` / `io def` の呼び出し段階境界変更、`class` メソッドのエフェクト水準変更 | `breaking` | 既存の呼び出し元やコールバック受け渡し先が `E1029` または型不一致になるため |
| 公開関数のエフェクト水準縮小（`io def` → 通常 `def` / `pure def`、通常 `def` → `pure def`※）、コールバック引数の緩和（`pure (A -> B)` → `(A -> B)` → `io (A -> B)`）、戻り値関数型の厳格化（`io (A -> B)` → `(A -> B)` → `pure (A -> B)`） | `non-breaking` | 既存の呼び出し元および関数値受け渡し先でそのまま動作するため（※通常 `def` → `pure def` は共有借用補完によるシグネチャ変化・ジェネリック関数の純粋性証明義務増加・呼び出し段階変更を伴わない場合） |
| 公開関数の実効所有権コントラクト 4 項目の厳格化（`--effective`） | `breaking` | `closed_return` の喪失、`retained_params`・`store_facts`（`drop_environments` 含む）・暗黙 `Copy` 型パラメータの増加により呼び出し側の借用・所有権検査が失敗し得るため |
| 公開シグネチャに現れる型の依存パッケージを、互換の範囲が違う版に変える（`--effective`） | `breaking` | 型の名前が同じでも、利用者には別の型になるため |
| 新規公開宣言の追加、`export` の追加、既定実装付き `class` メソッドの追加、公開型からの `@must_consume` の削除、公開型からの `@opaque` の削除（同時に公開されるフィールド・バリアントを含む）、公開関数への `@inlinable` の追加、実効所有権コントラクトの緩和（`--effective`） | `non-breaking` | 既存の呼び出し・実装を壊さない純粋な拡張または制約の緩和であるため（なお、`@opaque` を維持したままの内部フィールド・バリアント変更は公開 API の差分として報告されない） |
| `///` ドキュメントコメントや `@complexity` / `@since` / `@see` タグの変更、`@deprecated` の追加 | `non-breaking` | 型・ABI コントラクトは不変であるため |

### 公開関数のエフェクト水準互換性マトリクス（`pure def` / `def` / `io def`）

公開関数のエフェクト水準は `pure def <: 通常 def <: io def` の 3 段階で比較されます。

| 変更前の宣言 | 変更後の宣言 | 互換性 | 理由 |
| --- | --- | --- | --- |
| `io def` | 通常 `def`・`pure def` | `non-breaking` | 既存の呼び出し元および関数値の受け渡し先がそのまま動作するため |
| 通常 `def` | `pure def` | `non-breaking` | 呼び出し制約を狭める変更であり既存の呼び出し元がそのまま動作するため（ただし共有借用補完でシグネチャが変わる場合・ジェネリック関数の純粋性証明義務が増える場合・保証する呼び出し段階が変わる場合を除く） |
| `pure def` | 通常 `def`・`io def` | `breaking` | 従来 `pure def` から呼べていた呼び出し元が `E1029` となるため |
| 通常 `def` | `io def` | `breaking` | 従来通常の `def` から呼べていた呼び出し元が `E1029` となるため |

高階関数の関数型は出現位置に応じて変性を判定します。コールバック引数（反変位置）では `pure (A -> B)` → `(A -> B)` → `io (A -> B)` の緩和が互換、逆向きの厳格化が非互換です。戻り値の関数型（共変位置）では `io (A -> B)` → `(A -> B)` → `pure (A -> B)` の厳格化が互換、逆向きの緩和が非互換です。`pure def` や `io def` のまま呼び出し段階の境界を変える変更、および `class` メソッドのエフェクト水準変更は非互換です。

`--effective` フラグを指定すると、型エイリアス展開後の実効型や実効引数渡し規約、`pure` / `io` の呼び出し段階やジェネリックテンプレートの純粋性義務に加えて、公開関数本体から算出される実効所有権コントラクト 4 項目（`closed_return`・`retained_params`・`store_facts`・`inferred_copy_params`）まで含めた精密なコントラクト比較が行われます。仮引数名や型変数名の改名だけでは差分になりません。依存パッケージの型はパッケージ名と版の互換の範囲で区別するので、同じ互換の範囲の新しい版への更新と、使わない 2 つ目の版の追加は変更として報告されません（[互換の範囲が違う版の共存](../modules/packages.md#互換の範囲が違う版の共存)）。ただし、`api-diff` は公開宣言のコントラクトを比較するツールであり、関数本体アルゴリズムの実行結果の変化やパフォーマンス特性の変化までは証明しないため、必ず単体テスト（`tsuzuri test`）と併用してください。

## 関連項目

- [CLI とサブコマンド](./cli.md)
- [診断メッセージとエラーコード](./diagnostics.md)
- [知識グラフ](./knowledge-graph.md)
- [知識グラフのデータ形式](./knowledge-graph-format.md)
- [MCP サーバー](./mcp.md)
- [図表の自動生成](./diagrams.md)
- [仕様規則体系と適合性テスト](./conformance.md)
- [パッケージ管理](../modules/packages.md)
- [ドキュメントコメント](../modules/doc-comments.md)
