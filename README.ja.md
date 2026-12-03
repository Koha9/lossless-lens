# LosslessLens

[English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | **日本語**

ローカルで動作する音声のスクリーニング・スペクトル比較ツールです。非可逆圧縮音源からの変換、アップサンプリング、ビット深度の水増しの兆候をまとめて調べ、2D / 3D グラフで詳しく比較できます。

**[Windows 向けダウンロード](#windows-向けダウンロードpython-不要)** · [ソースから実行](#ソースから実行) · [使い方ガイド（簡体字中国語）](docs/usage.md) · [CLI](#その他の使い方)

> スコアは疑わしい特徴の強さを示すもので、真偽の確率ではありません。録音帯域やマスタリング時のフィルターでも同様の兆候が現れます。異常が検出されなくても、ロスレス音源であることの証明にはなりません。

## 主な機能

- **一括スクリーニング**：サブフォルダーを含めて検索し、ファイルやフォルダー単位で選択。複数プロセスで解析し、曲ごとのスコアと根拠を表示します。
- **スペクトル比較**：2D は最大 4 曲、3D は最大 8 曲に対応。周波数・時間軸と色スケールを揃え、PNG に書き出せます。
- **ライブラリ全体の選択**：全選択・選択解除・反転をライブラリ全体（検索で非表示の曲を含む）に適用し、選択数／総数も全体の数を表示します。
- **解析の進捗詳細**：処理中の全曲を展開表示し、処理済み・成功・失敗・未開始の件数を確認できます。
- **曲の整理**：チェックした全曲、または親フォルダーごと（再帰）をコピー・移動でき、実行前に実際の範囲をプレビューします。スコアのしきい値は「Select suspicious」にのみ影響し、整理できる範囲は制限しません。フォルダー構造は既定で保持し、既存ファイルは上書きしません。
- **複数形式に対応**：FLAC、WAV、AIFF、MP3、M4A、AAC、OGG、Opus など。一部の形式には FFmpeg が必要です。
- **ローカル処理**：サーバーは既定で `127.0.0.1` のみで待ち受け（`--host` で LAN アクセスも可能）、グラフのリソースもローカルから読み込みます。音声をクラウドへ送信せず、セッション内のキャッシュで再解析を減らします。

## スクリーンショット

**ライブラリのスクリーニングと 2D 比較**

![曲ごとの解析結果、重ね合わせたスペクトル、並列表示したスペクトログラム](docs/images/2d-comparison.png)

**3D のレイヤー表示**

![複数の曲の三次元スペクトルとレイヤー状のスペクトログラム](docs/images/3d-comparison.png)

画像には広帯域信号、16 kHz ローパス、16-bit ゼロ埋めを含む合成音声を使用しています。UI は英語と簡体字中国語に対応し、右上で切り替えられます。

## Windows 向けダウンロード（Python 不要）

1. [最新リリース](https://github.com/Koha9/lossless-lens/releases/latest)から **LosslessLens-windows-x64.zip** をダウンロードします。
2. zip を任意のフォルダーに**すべて展開**します。
3. **LosslessLens.exe** をダブルクリックすると、黒いウィンドウが開きブラウザーが自動で起動します。ページで音楽フォルダーを入力し、曲を選んで解析します。
4. 黒いウィンドウを閉じると終了します。

SmartScreen の警告が出た場合は「詳細情報 → 実行」を選択してください。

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

OS ごとの依存関係（Linux の `libsndfile`、各 OS の FFmpeg）、ヘッドレス環境・SSH・WSL2 での起動方法やトラブルシューティングは、**[macOS / Linux / Windows 向け詳細ガイド（簡体字中国語）](docs/usage.md#从源码运行)**を参照してください。

コンソールに表示されたアドレス（例：`http://127.0.0.1:<port>`、ポートは自動割り当て）を開き、曲を選択して **Analyze selected** または **Compare** をクリックします。最初のスキャンではファイルの一覧のみを取得し、自動解析は行いません。

- `~/Music` や `D:\Music` を音声フォルダーに置き換えてください（Windows では UNC パスも使用可）。主なオプション：`--folder`（既定は起動フォルダー）、`--port`（既定 `0` で自動割り当て）、`--host 0.0.0.0`（任意の LAN アクセス、認証なし）、`--no-browser`（ヘッドレス／SSH／WSL2 向け）。
- SoundFile がデコードできない形式には **FFmpeg / ffprobe** が必要です。[設定方法（簡体字中国語）](docs/usage.md#音频格式与-ffmpeg)をご覧ください。
- 停止するにはターミナルで **Ctrl+C** を押します。ブラウザーを閉じてもサーバーは終了しません。

## 基本的な使い方

1. **Settings** で解析プロセス数と選択用スコアのしきい値を設定し、保存します。
2. 曲を選択し（**Select entire library**・**Clear selection**・**Invert entire library** はライブラリ全体が対象で、検索で非表示の曲も含みます）、**Analyze selected** をクリックします。**Analysis progress details** を開くと、処理中の全曲と、処理済み／成功／失敗／未開始の件数を確認できます。
3. **Select suspicious** は、スコアがしきい値以上の解析済みの曲で現在の選択を置き換えます（検索で非表示の曲を含む）。しきい値はこのボタンにのみ影響し、移動・コピーの範囲は制限しません。
4. **Move / copy** を開きます。対象は**チェックしたすべての曲**で、事前の解析もしきい値も不要です。**Whole parent folder (all recursive contents)** をオンにすると、各曲の親フォルダー全体（カバー画像、その他のファイル、サブフォルダーを含む。スキャンのルートは拒否されます）が対象になります。**Preview actual scope** でコピー元→コピー先のパスと件数を確認し、**Confirm and execute** を押します。既存のコピー先はマージも上書きもされません。移動ではコピーが完了した後に元ファイルを削除するため、先に解析の根拠を確認してください。

解析自体は音声を書き換えません。グラフは曲ごとのピークで正規化するため、周波数分布の比較に適していますが、**絶対的なラウドネスは比較できません**。ファイル整理、キャッシュ、スコアの詳細は[使い方ガイド（簡体字中国語）](docs/usage.md)を参照してください。

## その他の使い方

```sh
# FLAC を一括解析し、CSV を出力
conda run -n lossless-lens python flac_forensics.py "D:\Music\album" --csv report.csv

# 単一ファイルのレポートとグラフを保存
conda run -n lossless-lens python flac_forensics.py "track.flac" --json report.json --spectrum spectrum.png --spectrogram spectrogram.png
```

- **Windows 配布用ビルド**：Python 不要の Web 版を作成できます。[ビルド手順（簡体字中国語）](docs/usage.md#windows-打包)をご覧ください。
- **開発とテスト**：[開発ガイド（簡体字中国語）](docs/usage.md#开发与测试)を参照してください。

## このプロジェクトについて

コードの多くは AI の支援を受けて作成されており、包括的なレビューは完了していません。個人でのスクリーニングや比較に利用し、音源の真偽を判断する唯一の根拠にはしないでください。

## バージョンとライセンス

- バージョンは `python web_app.py --version` または `LosslessLens.exe --version`（`LosslessLens 0.4.0` と表示）で確認できます。画面のフッターにも `v0.4.0` が表示されます。変更履歴は [CHANGELOG.md](CHANGELOG.md) を参照してください。
- 本プロジェクトは [MIT ライセンス](LICENSE)で公開されています。
