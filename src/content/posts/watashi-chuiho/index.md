---
title: 'わたし注意報(前編)' 
published: 2026-12-12
description: 'Claudeを用いてclap動画を作成'
image: ''
tags: [≒JOY, music]
category: 'tech'
draft: false
series: 'watashi-chuiho'
seriesOrder: 1
lang: 'ja'
---

# はじめに

<iframe width="100%" height="468" src="https://www.youtube.com/embed/RUEnyZLCtW4?start=216" title="≒JOY（ニアリーイコールジョイ）/ 5th Single c/w『わたし注意報』【MV full】" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>

可愛いね。

上記の動画は
≒JOY[^1]の「わたし注意報」という楽曲のMVなのですが、
3:46位からクラップが入るのが分かるかと思います。

[^1]:指原莉乃さんがプロデュースする第三のアイドルグループ。
通称ニアジョイ。=LOVE, ≠MEの系譜。

これに関してセンターを務める山田杏佳さんが
クラップを推奨するような意図の発言を残しています。


<details>
<summary>出典</summary>
<iframe width="100%" height="468" src="https://www.youtube.com/embed/dhys8ycR5Iw?start=340" title="山田杏佳による『わたし注意報』MVやコール・衣装の話など【ニアジョイ】" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>

可愛いね。
</details>


12/25のツアーファイナルに参戦予定なので、備えておきましょうかという気持ちになりました。

ということで覚えようとしたんですが、ももかわいいさん[^2]の言う通り結構複雑で覚えられぬ。
一旦楽譜っぽく書き出そうとしたが、専門ではないので怪しい。

そこでClaudeに頼んで動画にしてもらおう というのが本記事の趣旨になっています。

[^2]:山田杏佳さんの愛称。非公式かも。

# 成果物

出来上がったのがこちらになります。

<style>.bluesky-embed { margin-inline: auto; }</style>
<blockquote class="bluesky-embed" data-bluesky-uri="at://did:plc:agtkcjio6b4rbnvg4cpifqxf/app.bsky.feed.post/3n3wmyio5ac2i" data-bluesky-cid="bafyreiebb4k3eroixc2ee7f4eddrvvlgv3utykdfgidn7xw42fipq7i6kq" data-bluesky-embed-color-mode="system"><p lang="ja">#わたし注意報<br>クラップ確認用動画</p>&mdash; イーロン・アンチ (<a href="https://bsky.app/profile/did:plc:agtkcjio6b4rbnvg4cpifqxf?ref_src=embed">@sifi-border.net</a>) <a href="https://bsky.app/profile/did:plc:agtkcjio6b4rbnvg4cpifqxf/post/3n3wmyio5ac2i?ref_src=embed">2026年12月6日 0:35</a></blockquote><script async src="https://embed.bsky.app/static/embed.js" charset="utf-8"></script>

権利の都合上貼れませんがこのリプに本家の音源版もあり、
クラップをきれいに検出できているのが分かるかと思います。

---

# 手順

## 音源の入手

:::warning
DLした動画や音声は個人利用にとどめてください。
蛇足とは思いますが…
:::

yt-dlpを用いると楽です。

::github{repo="yt-dlp/yt-dlp"}

ローカルのPython環境を汚したくないので、
uvの機能であるuvxで毎回一時的にインストールして実行しています。

```bash
uvx yt-dlp -x --audio-format mp3 --audio-quality 0 -o "%(title)s.%(ext)s" "URL"
```

## BPMの計算

:::note
ここからは基本的にClaudeに投げて、詰まったら補助する形で進めています。

なお、本記事のコードは基本的にClaudeが書いたもので、
それを成形したりコメントを追加したりして掲載しています。
:::

人間側から情報を渡さずとも勝手にBPMなど特定していて震えた。

librosaというライブラリの[`beat_track`](https://librosa.org/doc/latest/api/generated/librosa.beat.beat_track.html)という関数を用いていた。

::github{repo="librosa/librosa"}

BPMは beats per minute, つまり60秒あたりの拍数なので、
1拍の長さ(second per beat)は`60 / bpm`
で計算可能。

```text
BPM 176.00 / 1拍 340.9 ms / 残差std 4.5 ms (798/799拍) 
```

1拍の長さが分かると1小節(4拍)の長さが分かり、後々便利。

<details>
<summary>Pythonコード</summary>

```python
# step1: 拍グリッド（BPMと拍の位置）を求めて grid.json に保存
import json
import numpy as np
import librosa
import matplotlib.pyplot as plt

MP3 = "watashi_chuuihou_mv.mp3"
SR = 22050

y, _ = librosa.load(MP3, sr=SR)
oenv = librosa.onset.onset_strength(y=y, sr=SR, hop_length=128)

# まずはデフォルト設定のまま推定してみる
tempo0, _ = librosa.beat.beat_track(y=y, sr=SR)
tempo0 = float(np.atleast_1d(tempo0)[0])
print(f"初回の推定: {tempo0:.1f} BPM") # -> 初回の推定: 89.1 BPM

# 約89は実際の拍の半分を拾っている（倍・半分の取り違え）ので2倍を初期値にして推定し直す
bpm_guess = tempo0 * 2
_, beats = librosa.beat.beat_track(onset_envelope=oenv, sr=SR, hop_length=128, start_bpm=bpm_guess, tightness=800)
bt = librosa.frames_to_time(beats, sr=SR, hop_length=128)

# 拍番号 k → 時刻 t の直線 t = a*k + b を、外れ値（30ms超）を除きながら当てはめる
# 拍番号は隣どうしの間隔を1拍単位に丸めて積み上げる（初期値のずれが累積しないように）
P = 60 / bpm_guess
k = np.concatenate([[0], np.cumsum(np.round(np.diff(bt) / P))])
keep = np.ones(len(bt), bool)
for _ in range(5):
    a, b = np.polyfit(k[keep], bt[keep], 1)
    res = bt - (a * k + b)
    keep = np.abs(res) < 0.03

print(f"BPM {60/a:.2f} / 1拍 {a*1000:.1f} ms / 残差std {res[keep].std()*1000:.1f} ms "
      f"({keep.sum()}/{len(bt)}拍)")

json.dump({"a": a, "b": b}, open("grid.json", "w"))

# 各拍が直線からどれだけずれているか（残差）を描く
plt.figure(figsize=(14, 3.5))
plt.plot(bt[keep], res[keep] * 1000, ".", ms=3, label="used")
plt.plot(bt[~keep], res[~keep] * 1000, "x", c="r", label="outlier")
plt.axhline(0, c="k", lw=.5)
plt.ylim(-40, 40); plt.xlabel("sec"); plt.ylabel("residual (ms)"); plt.legend()
plt.savefig("residual.png", dpi=110, bbox_inches="tight")
```

![bpm.png](bpm.png)

コード中の`a`が1拍の長さ, `b`が初期のdelay(MV冒頭の無音)に相当。

</details>


## 落ちサビ区間の特定

続いてクラップが含まれる落ちサビの区間をタイムスタンプで伝えようと思ったが、
これに関しても勝手に特定しようとしており震えた。

周波数毎に曲を通しての相対的な強弱をプロットした図が以下になります。

![落ちサビ特定](stft.png)

220s(3:40)前後でベースやバスドラに対応する`low`が弱まっており、
ここから特定していた。

落ちサビの入りのタイミング(216s辺りの崖)は合っていたが、
実際には237s(3:57)まで続くので、完全な検出には至らず。

なのでここは人間から具体的な区間の情報を与えた。

<details>
<summary>Pythonコード</summary>

```python
# step2: 帯域別の音量を並べて、ベースが消える区間（落ちサビ）を探す
import numpy as np
import librosa
import matplotlib.pyplot as plt

MP3 = "watashi_chuuihou_mv.mp3"
SR = 22050 # サンプリングレート

y, _ = librosa.load(MP3, sr=SR)
S = np.abs(librosa.stft(y, n_fft=2048, hop_length=512))
f = librosa.fft_frequencies(sr=SR, n_fft=2048)
t = librosa.frames_to_time(np.arange(S.shape[1]), sr=SR, hop_length=512)

plt.figure(figsize=(14, 4))
for lo, hi, label in [(0, 120, "low <120Hz"), (300, 3000, "mid"), (5000, 11000, "high >5k")]:
    e = S[(f >= lo) & (f < hi)].sum(0)
    e = np.convolve(e, np.ones(43) / 43, "same")          # 約1秒の移動平均
    plt.plot(t, e / np.percentile(e, 95), label=label, lw=1)
plt.xlim(150, 280); plt.xlabel("sec")
plt.ylabel("relative level (1 = 95th percentile)")   # 帯域ごとに上位5%の値で割った相対値
plt.legend()
plt.savefig("section.png", dpi=110, bbox_inches="tight")
```
librosaに実装されている
[短時間フーリエ変換（STFT）](https://librosa.org/doc/latest/api/generated/librosa.stft.html#librosa.stft)で
一定時間ごとの周波数の強弱を検出可能。


曲を通してどの程度音が出てるかを比較するために
95%の値で割る(仮に100%, つまり最大値だと外れ値だった場合に他が低くなりすぎる)ことで
相対的な強弱が分かるという主張。賢すぎる。

</details>


## ボーカルの分離

クラップの検出に当たって、クラップの破裂音と歌声の子音の波形が似ているため、
一旦ボーカルを分離する必要がある。

ボーカル除去用の機械学習モデルが色々あるようで、
今回は UVR[^3]向けのMDX-Netモデル[^4] 
`Kim_Vocal_2.onnx` をonnxruntimeで動かしていた。



[^3]: 音源分離GUIアプリ。[github](https://github.com/Anjok07/ultimatevocalremovergui)

[^4]: 音源分離用のモデル。[arxiv](https://ar5iv.labs.arxiv.org/html/2111.12203)

<details>
<summary>Pythonコード</summary>

```python
# step3: Kim_Vocal_2（MDX-Net, ONNX）でボーカルを分離し、inst.wav / vocals.wav に保存
import os
import subprocess
import urllib.request
import numpy as np
import librosa
import soundfile as sf
import onnxruntime as ort

MP3 = "watashi_chuuihou_mv.mp3"
MODEL = "Kim_Vocal_2.onnx"
SEG_START, SEG_DUR = 206.0, 48.0          # 3:26〜4:14 だけ処理する

if not os.path.exists(MODEL):
    urllib.request.urlretrieve("https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/Kim_Vocal_2.onnx", MODEL)

subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", str(SEG_START), "-t", str(SEG_DUR), "-i", MP3, "-ac", "2", "-ar", "44100", "seg.wav"], check=True)
x, sr = sf.read("seg.wav")
x = x.T.astype(np.float32)                # (2, N)

n_fft, hop, dim_f, dim_t = 7680, 1024, 3072, 256   # モデルの入力仕様
chunk = hop * (dim_t - 1)
trim = n_fft // 2
gen = chunk - 2 * trim
N = x.shape[1]
xp = np.pad(x, ((0, 0), (trim, gen - N % gen + trim)))

sess = ort.InferenceSession(MODEL)
win = np.hanning(n_fft + 1)[:-1]
outs = []
for i in range(0, xp.shape[1] - 2 * trim, gen):
    c = xp[:, i:i + chunk]
    c = np.pad(c, ((0, 0), (0, chunk - c.shape[1])))
    Z = np.stack([librosa.stft(c[ch], n_fft=n_fft, hop_length=hop, window=win)
                  for ch in range(2)])[:, :dim_f, :dim_t]
    inp = np.stack([Z[0].real, Z[0].imag, Z[1].real, Z[1].imag])[None].astype(np.float32)
    o = sess.run(None, {"input": inp})[0][0]
    Zo = np.zeros((2, n_fft // 2 + 1, dim_t), np.complex64)
    Zo[0, :dim_f] = o[0] + 1j * o[1]
    Zo[1, :dim_f] = o[2] + 1j * o[3]
    v = np.stack([librosa.istft(Zo[ch], n_fft=n_fft, hop_length=hop, window=win, length=chunk)
                  for ch in range(2)])
    outs.append(v[:, trim:trim + gen])

vocals = np.concatenate(outs, 1)[:, :N] * 1.009
sf.write("vocals.wav", vocals.T, sr)
sf.write("inst.wav", (x - vocals).T, sr)   # 伴奏 = 原音 − ボーカル
print("inst.wav / vocals.wav を保存")
```

モデルはSTFT後の周波数情報を入力として受け取ります。
得られた出力を逆変換であるISTFTで戻して音声にしてます。

音源分離だとDemucsというのがデファクトらしいですが、
Claudeのクラウド環境にPyTorchがなかったため用いませんでした。

::github{repo="adefossez/demucs"}

</details>


## スペクトルのプロット

いよいよ本題である。

Claudeは音の立ち上がり、
つまり音が強まる瞬間を拾えばクラップが検出できると考えていたようだが、
シンセサイザーが常に8分音符を刻んでおり、
シンセとクラップとを判別できないようだった。

ここで「破裂音ぽいものを拾うと分かると思います」
という素人丸出しのアドバイスをすると、
スペクトル図をプロットするようになった。

![スペクトル](spectrum.png)

水色の太線が小節の頭、水色の細線が拍、白線が8分裏に相当する。

<details>
<summary>Pythonコード</summary>

```python
# step4: 伴奏のスペクトログラムに拍の線を重ねて目視（小節3〜4）
import json
import numpy as np
import librosa
import librosa.display
import matplotlib.pyplot as plt

SR = 22050
SEG_START = 206.0
SECTION_START = 227.2
BAR_FROM, BAR_TO = 3, 4

g = json.load(open("grid.json"))        # 補正前の格子で見る
a, b = g["a"], g["b"]
sec_k = round((SECTION_START - b) / a)   # 小節1の1拍目の拍番号
beat_time = lambda k: a * k + b

y, _ = librosa.load("inst.wav", sr=SR)
t0 = beat_time(sec_k + (BAR_FROM - 1) * 4) - SEG_START - 0.03
t1 = beat_time(sec_k + BAR_TO * 4) - SEG_START + 0.03
D = librosa.amplitude_to_db(np.abs(librosa.stft(y[int(t0*SR):int(t1*SR)], n_fft=512, hop_length=32)), ref=np.max)

fig, ax = plt.subplots(figsize=(14, 4.5))
librosa.display.specshow(D, sr=SR, hop_length=32, x_axis="time", y_axis="linear", ax=ax, cmap="magma", vmin=-55)
ax.set_ylim(800, 11000)
for j in range((BAR_TO - BAR_FROM + 1) * 8 + 1):          # 8分ごとの線
    x = beat_time(sec_k + (BAR_FROM - 1) * 4 + j / 2) - SEG_START - t0
    ax.axvline(x, c="cyan" if j % 2 == 0 else "w", alpha=.8, lw=3 if j % 8 == 0 else (1.2 if j % 2 == 0 else .4))
for bar in range(BAR_FROM, BAR_TO + 1):                   # 小節番号
    x = beat_time(sec_k + (bar - 1) * 4) - SEG_START - t0
    ax.text(x + 0.02, 1100, f"bar {bar}", c="cyan", fontsize=13, fontweight="bold")
plt.savefig("spectrogram.png", dpi=110, bbox_inches="tight")
```
</details>

### 小節の頭の補正

プロットして判明したこととして、拍の格子(間隔)が
実際の音の立ち上がりより約37ms遅れていた。

このままではクラップ検出の際に不都合が生じるため、
きちんと格子に収まるよう補正する。

:::note
遅れの原因としては、BPMの計算で用いた `beat_track` が、
音の出だしそのものではなく立ち上がりの強さ（オンセット強度）が最大になる位置を拾うためと思われる。
:::


<details>

<summary>Pythonコード</summary>

```python
# step5: 格子と実際の打撃音のずれを測り、補正した grid_corrected.json を保存
import json
import numpy as np
import librosa

SR = 22050
SEG_START = 206.0                         # step3 で切り出した開始時刻
SECTION_START = 227.2                     # クラップの始点（秒）

g = json.load(open("grid.json"))
a, b = g["a"], g["b"]
y, _ = librosa.load("inst.wav", sr=SR)

S = np.abs(librosa.stft(y, n_fft=512, hop_length=32))
f = librosa.fft_frequencies(sr=SR, n_fft=512)
t = librosa.frames_to_time(np.arange(S.shape[1]), sr=SR, hop_length=32) + SEG_START
e = np.log1p(1000 * S[(f >= 4000) & (f < 10000)].mean(0))
rise = np.maximum(0, np.diff(e, prepend=e[0]))   # 4〜10kHzのノイズの立ち上がり

k0 = int(np.ceil((SECTION_START - 2 - b) / a))
devs = []
for k in range(k0, k0 + 32):
    tk = a * k + b
    m = (t > tk - 0.06) & (t < tk + 0.04)
    devs.append(t[m][np.argmax(rise[m])] - tk)
shift = float(np.median(devs))
print(f"格子との差（中央値） {shift*1000:.0f} ms")
json.dump({"a": a, "b": b + shift}, open("grid_corrected.json", "w"))
```
</details>


```text
格子との差（中央値） -37 ms
```

補正したものが以下。

![補正後のスペクトル](spectrum_corrected.png)

---

# おわりに

時間と尺の都合上、前後編にしたいと思います。

書きあがらなかったらすみません；；
