# LosslessLens

[English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | **日本語**

ローカルで動作する音声のスクリーニング・スペクトル比較ツールです。非可逆圧縮音源からの変換、アップサンプリング、ビット深度の水増しの兆候をまとめて調べ、2D / 3D ワークスペースでスペクトルとスペクトログラムを詳しく比較できます。

**[Windows 向けダウンロード](#windows-向けダウンロードpython-不要)** · [ソースから実行](#ソースから実行) · [スクリーンショット](#スクリーンショット) · [使い方ガイド（簡体字中国語）](docs/usage.md) · [CLI](#その他の使い方)

> スコアは疑わしい特徴の強さを示すもので、真偽の確率ではありません。録音帯域やマスタリング時のフィルターでも同様の兆候が現れます。異常が検出されなくても、ロスレス音源であることの証明にはなりません。

## 主な機能

- **一括スクリーニング**：サブフォルダーを含めて検索し、ファイルやフォルダー単位で選択。複数プロセスで解析し、曲ごとのスコア・根拠とフォーカス曲の技術情報バーを表示します。「Analysis progress details」を展開すると処理中の全曲と件数を確認できます。
- **2D / 3D スペクトル比較**：2D と 3D で共通の比較上限を採用（**既定 10 曲**、Settings で **1〜20 曲**に調整可能）。周波数・時間軸と色スケールを揃え、PNG に書き出せます。
- **凡例の表示切替スイッチ**：凡例から曲ごとの目のアイコンで表示／非表示を直接切り替え、2D / 3D のスペクトルとスペクトログラムの両方を同期制御できます。「Show all」での一括復元や、クリックによるライブラリ連携フォーカスにも対応します。
- **3D インタラクティブ周波数断面**：3D スペクトル上にカーソルを合わせると、淡色の半透明断面プレーン・角の `kHz` バッジ・ハイライト曲（基準）に対する各曲の `Δ dB` 読み取り値を表示します。断面プレーン・差分・基準の色と不透明度は控えめな既定値になっており、Settings でリアルタイムに調整できます。
- **リサイズ可能なワークスペースと 4 グループ設定**：左ペイン境界と各グラフ下端の計 3 本の境界をドラッグで調整でき、2D / 3D ごとの高さをリロード後も保持します（ダブルクリックで個別リセット）。Settings ダイアログは*Analysis & screening*・*Chart comparison*・*3D spectrum colors*・*Workspace layout* の 4 枚のカードに整理されています。
- **ライブラリ全体の選択と整理**：全選択・選択解除・反転・「Select suspicious」はライブラリ全体（検索で非表示の曲を含む）に適用されます。チェックした全曲または親フォルダーごと（再帰）をコピー・移動でき、実行前に実際の範囲をプレビューし、既存ファイルは上書きしません。
- **複数形式対応とローカル完結**：FLAC、WAV、AIFF、MP3、M4A、AAC、OGG、Opus などに対応（一部形式は FFmpeg が必要）。既定では `127.0.0.1` のみで待ち受け（`--host` で任意の LAN アクセスも可能）、グラフリソースを同梱して音声をクラウドへ送信せず、セッションキャッシュで再解析を減らします。

## スクリーンショット

**ライブラリのスクリーニングと 2D 比較**

![解析結果、コンパクトなツールバー、凡例の表示切替スイッチ、2D 重ね合わせスペクトルと 2×2 スペクトログラム](docs/images/2d-comparison.png)

**3D のレイヤー表示と周波数断面**

![3D 積み上げスペクトル、淡色の周波数断面プレーン、角の kHz バッジ、基準差分表示と 3D レイヤー状スペクトログラム](docs/images/3d-comparison.png)

**4 グループ構成の Settings ダイアログ**

![Analysis & screening・Chart comparison・3D spectrum colors・Workspace layout の 4 カード構成 Settings ダイアログ](docs/images/settings-dialog.png)

画像には 48 kHz / 24-bit の合成デモ音声（広帯域、16 kHz ローパス、16-bit ゼロ埋め、穏やかなロールオフ）を使用しています。UI は英語と簡体字中国語に対応し、右上で切り替えられます。

## Windows 向けダウンロード（Python 不要）

1. [最新リリース](https://github.com/Koha9/lossless-lens/releases/latest)から **LosslessLens-windows-x64.zip** をダウンロードします。
2. zip を任意のフォルダーに**すべて展開**します（圧縮フォルダー内から直接実行しないでください）。
3. **LosslessLens.exe** をダブルクリックすると、コンソールウィンドウが開きブラウザーが自動で起動します。ページで音楽フォルダーを入力し、曲を選んで **Analyze selected** をクリックします。
4. コンソールウィンドウを閉じると終了します。

SmartScreen の警告が出た場合は「詳細情報 → 実行」を選択してください。MP3/M4A/AAC/OGG などの形式では [FFmpeg](docs/usage.md#音频格式与-ffmpeg) を `PATH` に通す必要がある場合があります。開発者は `.\build_onedir.ps1 -Zip` でビルドでき、`v*` タグのプッシュで GitHub Actions から自動公開できます。

## ソースから実行

パッケージ版を使わず **macOS・Linux・Windows** で直接実行できます。**Python 3.10+**（Python 3.12 推奨）が必要です。

**方法 1：`venv + pip`（Conda 未導入の場合に推奨）**

```sh
git clone https://github.com/Koha9/lossless-lens.git
cd lossless-lens

# macOS / Linux（Linux では先に libsndfile を導入。例 Ubuntu/Debian: sudo apt install -y python3-venv libsndfile1 ffmpeg）
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -U pip
python -m pip install -r requirements-web.txt
python web_app.py --folder ~/Music
```

```powershell
# Windows (PowerShell：Activate.ps1 の実行ポリシー制限を避けるため .venv 内の python.exe を直接指定)
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -U pip
.\.venv\Scripts\python.exe -m pip install -r requirements-web.txt
.\.venv\Scripts\python.exe web_app.py --folder "D:\Music"
```

**方法 2：Conda / Miniforge**

```sh
conda env create -f environment.yml
conda run -n lossless-lens python -m pip install -r requirements-web.txt
conda run --no-capture-output -n lossless-lens python web_app.py --folder ~/Music
```

OS ごとの依存関係（Linux の `libsndfile`、各 OS の FFmpeg）、ヘッドレス環境・SSH・WSL2、LAN アクセス（`--host`）やトラブルシューティングは、**[macOS / Linux / Windows 向け詳細ガイド（簡体字中国語）](docs/usage.md#从源码运行)**を参照してください。

コンソールに表示されたアドレス（例：`http://127.0.0.1:<port>`、ポートは自動割り当て）を開き、曲を選択して **Analyze selected** または **Compare** をクリックします。最初のスキャンではファイルの一覧のみを取得し、自動解析は行いません。

- `~/Music` や `D:\Music` を音声フォルダーに置き換えてください（Windows では UNC パスも使用可）。主なオプション：`--folder`（既定は起動フォルダー）、`--port`（既定 `0` で自動割り当て）、`--host 0.0.0.0`（任意の LAN アクセス、認証なし。詳細は[LAN アクセス（簡体字中国語）](docs/usage.md#从局域网访问)）、`--no-browser`（ヘッドレス／SSH／WSL2 向け）。
- SoundFile がデコードできない形式には **FFmpeg / ffprobe** が必要です。[対応形式と FFmpeg（簡体字中国語）](docs/usage.md#音频格式与-ffmpeg)をご覧ください。
- 停止するにはターミナルで **Ctrl+C** を押します。ブラウザーを閉じてもサーバーは終了しません。

## 基本的な使い方

1. **Settings** で解析プロセス数、可疑選択しきい値、2D/3D 共通の比較上限（1〜20 曲）、3D 断面の配色・不透明度を設定するか、ワークスペースの分割サイズを既定に戻します。
2. 曲を選択し（**Select entire library**・**Clear selection**・**Invert entire library** は検索で非表示の曲を含むライブラリ全体が対象）、**Analyze selected** をクリックします。**Analysis progress details** で処理中の曲と件数を確認できます。
3. **Compare** をクリックして **2D comparison** または **3D stacked** で比較します。凡例の目のスイッチで両グラフの表示を切り替え、境界をドラッグして領域サイズを調整し、3D スペクトルにカーソルを合わせて周波数断面の `Δ dB` を確認できます。
4. **Select suspicious** でしきい値以上の解析済み曲を選択します（検索で非表示の曲を含む）。**Move / copy** は**チェックしたすべての曲**（事前の解析・しきい値不要）または **Whole parent folder (all recursive contents)** を対象にでき、実際の範囲をプレビューしたうえで実行します。既存ファイルは上書きされず、移動では完全なコピー後に元ファイルを削除します。

解析自体は音声を書き換えません。グラフは曲ごとのピークで正規化するため、周波数分布の比較に適していますが、**絶対的なラウドネスは比較できません**。ファイル整理、キャッシュ、スコアの詳細は[使い方ガイド（簡体字中国語）](docs/usage.md)を参照してください。

## その他の使い方

```sh
# FLAC を一括解析し、CSV を出力
conda run -n lossless-lens python flac_forensics.py "D:\Music\album" --csv report.csv

# 単一ファイルのレポートとグラフを保存
conda run -n lossless-lens python flac_forensics.py "track.flac" --json report.json --spectrum spectrum.png --spectrogram spectrogram.png
```

- **Windows 配布用ビルド**：Python 不要の Web 版を作成できます。[ビルド手順（簡体字中国語）](docs/usage.md#windows-打包)をご覧ください。
- **開発と CI**：[開発ガイド（簡体字中国語）](docs/usage.md#开发与测试)と [CI ガイド（簡体字中国語）](docs/ci.md)を参照してください。

## このプロジェクトについて

コードの多くは AI の支援を受けて作成されており、包括的なレビューは完了していません。個人でのスクリーニングや比較に利用し、音源の真偽を判断する唯一の根拠にはしないでください。

## バージョンとライセンス

- バージョンは `python web_app.py --version` または `LosslessLens.exe --version` で確認できます。画面のフッターにも現在のバージョンが表示されます。変更履歴は [CHANGELOG.md](CHANGELOG.md) を参照してください。
- 本プロジェクトは [MIT ライセンス](LICENSE)で公開されています。
