# Com

`Com` は、Windows 環境における COM インターフェース（`extern interface`）の参照カウント管理、型安全な `QueryInterface` キャスト、クラスインスタンス生成、型付き IID（`Com.Iid<'i>`）、および Tsuzuri 実装の COM オブジェクト生成（`Com.object`）を提供する標準モジュールです。

`extern interface` の宣言構文や Windows ABI 連携の詳細は、[ネイティブ連携と C ABI](../../compiler/native-interop.md)および[プラットフォーム対応](../../compiler/platforms.md)を参照してください。

## 要点

- `Com.Iid<'i>` はインターフェース `'i` に対応する 16 バイトの `REFIID` を型安全に表すレコード型であり、`Com.iid` で取得します。
- `Com.clone` は `IUnknown::AddRef` による参照カウント加算、`Com.cast` は `IUnknown::QueryInterface` による別インターフェースへの型安全キャストを行います。
- `Com.create` は指定した CLSID から COM クラスオブジェクトを生成し、`Com.object` は Tsuzuri 側の状態と実装メソッド表からホストへ渡せる COM オブジェクトを構築します。
- `Com.anchor_error` は COM コールバック内で発生したアンカー操作エラーを HRESULT へ対応づけます。
- Windows ネイティブターゲット専用であり、非 Windows 環境や WebAssembly で到達すると `E2000` が報告されます。

## 引数の順序

[標準ライブラリの設計規約](../conventions.md)に従い、`Com.clone` や `Com.cast` など既存インターフェース参照を対象とする操作は対象の参照を末尾引数に取ります。

## 公開型・関数一覧

| 名前 | 役割 |
| --- | --- |
| `Com.Iid<'i>` | COM インターフェース `'i` の `REFIID` を表す型付き識別子レコード |
| `Com.iid` | インターフェース型 `'i` に対応する `Com.Iid<'i>` を取得 |
| `Com.clone` | COM インターフェース参照の参照カウントを増やし、新しい所有ハンドルを取得 |
| `Com.cast` | `QueryInterface` により別インターフェース型へのキャストを試行し `Result<'to, i32>` を返す |
| `Com.create` | CLSID とコンテキストを指定して COM クラスインスタンスを生成 |
| `Com.object` | Tsuzuri 側の状態から COM インターフェース実装オブジェクトを生成 |
| `Com.anchor_error` | COM コールバック内でのアンカー関連エラーを HRESULT 値へ変換 |

## 関連項目

- [Anchor](anchor.md)
- [FnPtr](fnptr.md)
- [ZString](../text/zstring.md)
- [ネイティブ連携と C ABI](../../compiler/native-interop.md)
- [標準ライブラリの設計規約](../conventions.md)
