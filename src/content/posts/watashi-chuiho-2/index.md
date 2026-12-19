---
title: 'わたし注意報(後編)' 
published: 2026-12-24
description: 'claudeを用いて わたし注意報 のclap動画を作成'
image: ''
tags: [≒JOY, music]
category: 'tech'
draft: false
series: 'watashi-chuiho'
seriesOrder: 2
lang: 'ja'
---

# はじめに

<iframe width="325" height="578" src="https://www.youtube.com/embed/ukD3qfc-NwM" title="YouTube video player" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>

ももかわいい。

[前編](/posts/watashi-chuiho/)ではBPMの計算からボーカルの分離、スペクトルのプロットまでやりました。

いよいよクラップを検出して動画のベースを作ります。

# 手順

前回得られたものがこちらです。

![補正後のスペクトル](spectrum_corrected.png)

横軸が時間、縦軸が周波数であり、色が明るいほどその周波数の音が強い、つまりそこで音が鳴っていることを表している。

## クラップの検出

以下の小節番号は、後述の[小節の補正](#小節の補正)で半小節ずらした後のもの。

人間がプロットを見れば明らかに太い線（Claudeは「柱」と表現していた）が存在すると直観的に判別できるが、プログラムに拾わせるには数値にする必要がある。

実際、最初に素直に「音の立ち上がり（onset）」を拾わせたときは、バスドラやシンセの和音にも反応して、8分音符ごとにほぼ全部が検出されてしまった。そこでClaudeは、柱を1本の数値にしたうえで、立ち上がりと持続（sustain）の2つの条件で絞り込み、クラップを定量的に特定した。

### 柱を数値にする

各時刻の4〜10.5kHzの帯域[^1]で周波数ビンごとにパワーを取り、その幾何平均（geometric mean）をdBで計算[^2]。

$$
10\log_{10}\left(\prod_{i=1}^{N} P_i\right)^{1/N} = \frac{1}{N}\sum_{i=1}^{N} 10\log_{10} P_i
$$

ここで $P_i$ はビン $i$ のパワー、$N$ はビンの本数。$10\log_{10}$ はパワーをdBにする式。

幾何平均を使うのは、シンセの和音のように一部の周波数だけが強い音には反応しにくく、帯域全体が一斉に持ち上がるノイズ（柱）に強く反応するためらしい。

小節4の2拍目（クラップ）とその裏（クラップなし）で、鳴り始めから30msのスペクトルを比べたのが次の図。

![帯域のスペクトル](band_spectrum_real.png)

前の図と違い、横軸が周波数、縦軸がパワーであることに注意。

クラップのある方は帯域全体が持ち上がり、幾何平均（横線）で約9dBの差がついている。この幾何平均を時刻ごとに並べたものを、以降「柱の値」（band level）と呼ぶ。

<details>
<summary>Pythonコード</summary>

```python
# step6a: 4〜10.5kHz の強さを時刻ごとの1本の値（nz）にして、上の帯域のスペクトルを描く
import json
import numpy as np
import librosa
import matplotlib.pyplot as plt

SR = 22050
SEG_START = 206.0
SECTION_START = 227.2
N_BARS = 6

# 補正後の拍の格子（拍の長さ a、ずれ b）と、区間の先頭の拍番号 sec_k。beat_time(k) は k 拍目の時刻
g = json.load(open("grid_corrected.json"))
a, b = g["a"], g["b"]
sec_k = round((SECTION_START - b) / a)
beat_time = lambda k: a * k + b

# 細かい時間刻み（32サンプル≒1.5ms ごと）でパワースペクトルを求める
y, _ = librosa.load("inst.wav", sr=SR)
P = np.abs(librosa.stft(y, n_fft=512, hop_length=32)) ** 2
f = librosa.fft_frequencies(sr=SR, n_fft=512)
t = librosa.frames_to_time(np.arange(P.shape[1]), sr=SR, hop_length=32) + SEG_START

# 4〜10.5kHz のパワーの幾何平均（dB）
fb = (f >= 4000) & (f < 10500)
band = P[fb]
nz = 10 * np.log10(np.exp(np.mean(np.log(band + 1e-12), axis=0)))
in_sec = (t > beat_time(sec_k)) & (t < beat_time(sec_k + N_BARS * 4))
ref = np.percentile(nz[in_sec], 98)
nz -= ref                                 # 区間内の上位2%を0dBに

# 図：小節4の2拍目（クラップ）とその裏の、頭から0〜30msの帯域スペクトル
fig, ax = plt.subplots(figsize=(10, 3.8))
for beats, c, lab in [(1.5, "tab:blue", "no clap (bar 4, beat 2&)"), (1, "tab:red", "clap (bar 4, beat 2)")]:
    # 小節4の2拍目（beats=1）とその裏（beats=1.5）の時刻
    tt = beat_time(sec_k + 3 * 4 + beats)
    w = (t >= tt) & (t < tt + 0.03)
    spec = 10 * np.log10(band[:, w].mean(axis=1) + 1e-12) - ref
    ge = spec.mean()                      # dB の平均＝幾何平均
    ax.step(f[fb] / 1000, spec, where="mid", c=c, lw=1.2, label=lab)
    ax.axhline(ge, c=c, lw=2.5, alpha=.5)
    ax.text(10.55, ge, f"geometric mean {ge:+.1f} dB", c=c, va="center", fontsize=9)
ax.set_xlim(4, 10.5)
ax.set_xlabel("frequency (kHz)"); ax.set_ylabel("power (dB)")
ax.legend(loc="lower left", fontsize=9)
plt.savefig("band_spectrum_real.png", dpi=110, bbox_inches="tight")
```

</details>

### 検出のための特徴量

小節4の1拍目（バスドラ）と2拍目（クラップ）で、柱の値が8分音符の頭の前後でどう動くかをプロットしたものが以下。

![立ち上がりと持続](rise_sustain_real.png)

黄色の帯が立ち上がりを見る区間（頭から0〜30ms）、緑の帯が持続を見る区間（45〜80ms）。

どちらも立ち上がりの区間（onset window）で一気に上がるが、バスドラは30msほどで落ちて持続の区間（sustain window）では−26.5dB、クラップは残響があるので−4.9dB程度で鳴り続けている。

<details>
<summary>Pythonコード</summary>

```python
# step6a の続き：上の図
fig, ax = plt.subplots(figsize=(10, 3.8))
# 立ち上がりを見る区間（直前と頭から0〜30ms）と、持続を見る区間（45〜80ms）を塗る
for lo, hi, c, lab in [(-30, -5, "0.6", "before"), (0, 30, "#f5c242", "onset window"), (45, 80, "#7cc576", "sustain window")]:
    ax.axvspan(lo, hi, color=c, alpha=.3)
    ax.text((lo + hi) / 2, -30.5, lab, ha="center", fontsize=9)
# 小節4の1拍目（バスドラ）と2拍目（クラップ）で、8分音符の境目の前後の nz を描く
for beats, c, lab in [(0, "tab:blue", "bass drum (beat 1)"), (1, "tab:red", "clap (beat 2)")]:
    tt = beat_time(sec_k + 3 * 4 + beats)   # 小節4
    m = (t >= tt - 0.06) & (t < tt + 0.12)
    ax.plot((t[m] - tt) * 1000, nz[m], c=c, lw=2, label=lab)
# 持続のしきい値と、8分音符の境目（0ms）の線
ax.hlines(-12, 45, 80, colors="k", linestyles="--")
ax.text(81, -12, "sustain threshold -12 dB", va="center", fontsize=9)
ax.axvline(0, c="k", lw=.8)
ax.text(2, 9, "eighth-note boundary", va="top", fontsize=9)
ax.set_xlim(-60, 120); ax.set_ylim(-32, 11)
ax.set_xlabel("time relative to eighth-note boundary (ms)"); ax.set_ylabel("band level (dB)")
ax.legend(loc="upper right")
plt.savefig("rise_sustain_real.png", dpi=110, bbox_inches="tight")
```

</details>

そこで、柱の値が急に大きくなる度合い（立ち上がり）と、その後も鳴り続けているか（持続）の2つで検出を試みる。

- 立ち上がり：8分音符の頭から0〜30msの平均と、直前30〜5msの平均の差
- 持続：8分音符の頭から45〜80ms後の平均（区間内の上位2%を0dBとする）

判定のルールは次のとおり。

| 音 | 立ち上がり | 持続 | 判定 |
| --- | --- | --- | --- |
| クラップ | +10dB以上 | −12dBより大きい | 👏 |
| バスドラ | +10dB以上 | −12dB以下（すぐ消える） | ・ |

小節4の8分音符すべてで、立ち上がりと持続の値を並べてプロットしたものが以下。

右上の薄い赤の領域に入るとクラップと判定する。点のラベルは拍の番号で、「&」は裏。

![小節4の立ち上がりと持続](bar4_rise_sustain.png)

片方の軸のみでも判別自体はギリギリ可能そうだが、2つの軸を用意することでよりうまく分離できていそう。

<details>
<summary>Pythonコード</summary>

```python
# step6a の続き：小節4の8分音符ごとの立ち上がりと持続を散布図にする。step6a の nz, t, beat_time, sec_k を使う
import matplotlib.pyplot as plt

# しきい値（立ち上がり10dB以上、持続-12dBより大きい）と、区間 [t0, t1) の nz の平均を返す W
RISE_TH, SUS_TH = 10, -12
W = lambda t0, t1: nz[(t >= t0) & (t < t1)].mean()
labels = ["1 (bass drum)", "1&", "2", "2&", "3", "3&", "4", "4&"]

fig, ax = plt.subplots(figsize=(6.4, 3.6))
ax.fill_between([RISE_TH, 30], SUS_TH, 0, color="tab:red", alpha=0.08)   # クラップと判定する領域
# しきい値の線
ax.axvline(RISE_TH, color="gray", ls="--", lw=1)
ax.axhline(SUS_TH, color="gray", ls="--", lw=1)
# 8分音符ごとに、立ち上がり（頭から0〜30msの平均 − 直前の平均）と持続（45〜80msの平均）を点で打つ
for slot, label in enumerate(labels):
    tt = beat_time(sec_k + (4 - 1) * 4 + slot / 2)   # 小節4
    rise = W(tt, tt + 0.03) - W(tt - 0.03, tt - 0.005)
    sus = W(tt + 0.045, tt + 0.08)
    clap = rise >= RISE_TH and sus > SUS_TH
    ax.scatter(rise, sus, s=70, color="tab:red" if clap else "tab:blue", zorder=3, label="clap" if clap else "other")
    ax.annotate(label, (rise, sus), xytext=(6, 4), textcoords="offset points")
h, l = ax.get_legend_handles_labels()
u = dict(zip(l, h))   # 同じラベルの凡例を1つにまとめる
order = ["clap", "other"]
ax.legend([u[k] for k in order], order, loc="lower right", fontsize=9)
ax.set_xlim(0, 30); ax.set_ylim(-30, 0)
ax.set_xlabel("onset (dB)"); ax.set_ylabel("sustain (dB)")
fig.tight_layout()
fig.savefig("bar4_rise_sustain.png", dpi=150)
```

</details>

### 検出結果

立ち上がりと持続の2つの条件で、ほぼクラップだけを拾えるようになった。

小節を8分音符で区切った格子に、検出結果を並べたものが以下。👏がクラップ。

| 小節 | 1拍 | 裏 | 2拍 | 裏 | 3拍 | 裏 | 4拍 | 裏 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | ・ | ・ | ・ | ・ | 👏 | ・ | ・ | ・ |
| 2 | 👏 | ・ | 👏 | 👏 | ・ | 👏 | 👏 | ・ |
| 3 | 👏 | ・ | 👏 | ・ | 👏 | ・ | 👏 | 👏 |
| 4 | ・ | 👏 | 👏 | ・ | 👏 | ・ | 👏 | ・ |
| 5 | 👏 | ・ | 👏 | ・ | 👏 | 👏 | 👏 | ・ |
| 6 | 👏 | ・ | 👏 | 👏 | ・ | 👏 | 👏 | ・ |

<details>
<summary>Pythonコード</summary>

```python
# step6: 破裂音（立ち上がり＋持続）を8分ごとに判定して claps.csv に保存。step6a の nz, t, beat_time, sec_k を使う
import pandas as pd

RISE_TH, SUS_TH = 10, -12                 # 立ち上がり(dB)以上 かつ 持続(dB)より大きい → クラップ
# 区間 [t0, t1) の nz の平均
W = lambda t0, t1: nz[(t >= t0) & (t < t1)].mean()

# 6小節の8分音符ごとに、立ち上がり（頭から0〜30ms − 直前）と持続（45〜80ms）を求めて判定する
rows = []
for bar in range(1, N_BARS + 1):
    for slot in range(8):                 # 8分音符ごと
        tt = beat_time(sec_k + (bar - 1) * 4 + slot / 2)
        rise = W(tt, tt + 0.03) - W(tt - 0.03, tt - 0.005)
        sus = W(tt + 0.045, tt + 0.08)
        rows.append(dict(bar=bar, slot=slot + 1, time=round(tt, 3), rise=round(rise, 1), sustain=round(sus, 1), clap=bool(rise >= RISE_TH and sus > SUS_TH)))
df = pd.DataFrame(rows)
df.to_csv("claps.csv", index=False)

# 小節×8分音符の表にして、クラップを 👏 で表示
tab = df.pivot(index="bar", columns="slot", values="clap").replace({True: "👏", False: "・"})
tab.columns = ["1拍", "裏", "2拍", "裏", "3拍", "裏", "4拍", "裏"]
print(tab.to_string())
```

</details>

これをスペクトルに重ねたものが以下。ピンクの●が検出したクラップ。

![スペクトル（クラップ検出）](spectrum_with_clap.png)

●のある位置では柱がしばらく続き、●のない小節4の頭は細い線がすっと立つのみになっている。

<details>
<summary>Pythonコード</summary>

```python
# step6b: 検出したクラップを、補正後の格子のスペクトログラムに重ねて描く（小節3〜4）
import json
import numpy as np
import pandas as pd
import librosa
import librosa.display
import matplotlib.pyplot as plt

SR = 22050
SEG_START = 206.0
SECTION_START = 227.2
BAR_FROM, BAR_TO = 3, 4

# 補正後の拍の格子と、step6 で保存したクラップの判定結果
g = json.load(open("grid_corrected.json"))
a, b = g["a"], g["b"]
sec_k = round((SECTION_START - b) / a)
beat_time = lambda k: a * k + b
claps = pd.read_csv("claps.csv")

# 小節3の頭〜小節4の終わり（前後に30msの余白）を切り出してスペクトログラムにする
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
# クラップと判定した8分音符の位置にピンクの点を打つ
hit = claps[claps.clap & claps.bar.between(BAR_FROM, BAR_TO)]
ax.plot(hit.time - SEG_START - t0 + 0.03, np.full(len(hit), 10400), "o", c="#ff78aa", ms=12)
ax.set_title("detected claps (pink) on the corrected grid: bars 3-4")
ax.set_xlabel("time (s)"); ax.set_ylabel("frequency (Hz)")
plt.savefig("spectrum_with_clap.png", dpi=110, bbox_inches="tight")
```

</details>

## 耳での検証

検出した位置にクリック音を重ねてMVと聴き比べたところ、ほぼ合っていたが、以下の2点のみ指摘して修正した。

- 小節1：ボーカルの残りで数値では拾いきれなかったので、耳で確定した。
- 小節6より後：続く破裂音はキメのドラムなので、クラップから外した。

## 小節の補正

再生して判明したこととして、実はここまでの小節の区切りは半小節分ずれていた。

動画の伴奏用に[ChordTube](https://chordtube.net/videos/RUEnyZLCtW4)にて原曲のコード進行を調べたところ、和音の切り替わりがすべて補正前の小節の3拍目に来ていた。
小節線を2拍（つまり半小節）ずらすと、歌い出しの「愛して」が1拍目に来て、クラップの区間もちょうど6小節に収まった。

### コードの推定

拍ごとのコードは、ChordTubeのコードとの照合で推定した。

- 伴奏から打楽器の成分を除き（[`librosa.effects.harmonic`](https://librosa.org/doc/latest/api/generated/librosa.effects.harmonic.html)）、時刻ごとに12音（C〜B）がそれぞれどれだけ鳴っているかを求める（[`librosa.feature.chroma_cqt`](https://librosa.org/doc/latest/api/generated/librosa.feature.chroma_cqt.html)）。低い音はバスドラに引っ張られるので、C3（約131Hz）より上だけを見る。
- 拍ごとに、拍の頭から30ms後〜次の拍までの12音の強さを平均する。
- 候補の7コード（DbM7・Eb・Cm7・Fm7・Bbm7・Ab・F7）について構成音（例えばDbM7であれば`Db F Ab C`）だけを1にした12次元のベクトルを作り、平均した12音の強さとのコサイン類似度がいちばん高いものをその拍のコードとする[^3]。

[^3]: さらっと書いてるけど相当賢いなと思いました（小並感）。

![拍ごとの12音の強さとコードとの類似度](chord_match.png)

上記の図では、小節1が DbM7（1〜2拍）→ Eb（3〜4拍）、小節2が Cm7（1拍）→ Fm7（2〜4拍）と推定された（枠で囲んだもの）。
これはChordTubeの進行とも一致している（同じアルゴリズムで検出してるだけかもですが…）。

<details>
<summary>Pythonコード</summary>

```python
# step7a: 拍ごとの12音の強さと、候補コードとの類似度を図にする（小節1〜2）
import json
import numpy as np
import librosa
import matplotlib.pyplot as plt

SR = 22050
SEG_START = 206.0
SECTION_START = 227.2
BAR_FROM, BAR_TO = 1, 2

# 補正後の拍の格子（拍の長さ a、ずれ b）と、区間の先頭の拍番号 sec_k
g = json.load(open("grid_corrected.json"))
a, b = g["a"], g["b"]
sec_k = round((SECTION_START - b) / a)

# 候補コードごとに、構成音だけを1にした12次元ベクトル（長さ1にそろえる）
names = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
chords = {"DbM7": "Db F Ab C", "Eb": "Eb G Bb", "Cm7": "C Eb G Bb", "Fm7": "F Ab C Eb", "Bbm7": "Bb Db F Ab", "Ab": "Ab C Eb", "F7": "F A C Eb"}
tpl = {}
for name, notes in chords.items():
    v = np.zeros(12); v[[names.index(n) for n in notes.split()]] = 1
    tpl[name] = v / np.linalg.norm(v)

# 打楽器の成分を除いた伴奏から、C3より上の12音の強さを時刻ごとに求める
y, _ = librosa.load("inst.wav", sr=SR)
yh = librosa.effects.harmonic(y, margin=3)
C = librosa.feature.chroma_cqt(y=yh, sr=SR, hop_length=256, fmin=librosa.note_to_hz("C3"), n_octaves=4)
t = librosa.frames_to_time(np.arange(C.shape[1]), sr=SR, hop_length=256) + SEG_START

# 拍ごとに、拍の頭から30ms後〜次の拍までの12音の強さを平均する
beats, labels = [], []
for bar in range(BAR_FROM, BAR_TO + 1):
    for beat in range(4):
        tt = a * (sec_k + (bar - 1) * 4 + beat) + b
        beats.append(C[:, (t >= tt + 0.03) & (t < tt + a)].mean(1))
        labels.append(f"{bar}-{beat + 1}")
B = np.array(beats).T                                     # 12 x 拍
B = B / np.linalg.norm(B, axis=0, keepdims=True)          # 拍ごとに長さ1にそろえる
# どちらも長さ1なので、内積がそのままコサイン類似度になる
S = np.array([[tpl[n] @ B[:, j] for j in range(B.shape[1])] for n in chords])  # コード x 拍

# 上段: 拍ごとの12音の強さ、下段: 各コードとの類似度（いちばん高いものを枠で囲む）
fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(9, 7.5), sharex=True, gridspec_kw={"height_ratios": [12, 7]})
ax1.imshow(B, aspect="auto", origin="lower", cmap="magma")
ax1.set_yticks(range(12), names)
ax1.set_ylabel("pitch class")
ax1.set_title("12-tone strength per beat (above C3)")
# 小節の境目に白い線を引く
for x in np.arange(3.5, B.shape[1] - 1, 4):
    ax1.axvline(x, c="w", lw=2)

ax2.imshow(S, aspect="auto", cmap="viridis", vmin=0, vmax=1)
ax2.set_yticks(range(len(chords)), list(chords))
ax2.set_ylabel("candidate chord")
ax2.set_title("cosine similarity with each chord (box = best)")
for j in range(S.shape[1]):
    i = S[:, j].argmax()
    ax2.add_patch(plt.Rectangle((j - .5, i - .5), 1, 1, fill=False, ec="#ff78aa", lw=3))
    for k in range(S.shape[0]):
        ax2.text(j, k, f"{S[k, j]:.2f}", ha="center", va="center", fontsize=8, c="k" if S[k, j] > .6 else "w")
for x in np.arange(3.5, S.shape[1] - 1, 4):
    ax2.axvline(x, c="w", lw=2)
ax2.set_xticks(range(len(labels)), labels)
ax2.set_xlabel("bar-beat")
plt.tight_layout()
plt.savefig("chord_match.png", dpi=110, bbox_inches="tight")
```

</details>

推定したコードを並べて、切り替わりが1拍目に来るかを確かめたのが以下。

| 小節 | 1拍 | 2拍 | 3拍 | 4拍 |
| --- | --- | --- | --- | --- |
| 1 | DbM7 | DbM7 | Eb | Eb |
| 2 | Cm7 | Fm7 | Fm7 | Fm7 |
| 3 | Bbm7 | Bbm7 | Eb | Ab |
| 4 | Ab | Bbm7 | Ab | Ab |
| 5 | DbM7 | DbM7 | Eb | Cm7 |
| 6 | Cm7 | F7 | F7 | DbM7 |

厳密には小節の途中でコードが変わる箇所もあることに注意。

:::note
前編のコードの `SECTION_START = 227.2` は、このずれを直した後の値です。
:::

<details>
<summary>Pythonコード</summary>

```python
# step7: 拍ごとにコードを推定し、和音の切り替わりが1拍目に揃うかを確認
import json
import numpy as np
import pandas as pd
import librosa

SR = 22050
SEG_START = 206.0
SECTION_START = 227.2
N_BARS = 6

# 補正後の拍の格子（拍の長さ a、ずれ b）と、区間の先頭の拍番号 sec_k
g = json.load(open("grid_corrected.json"))
a, b = g["a"], g["b"]
sec_k = round((SECTION_START - b) / a)

# 候補コードごとに、構成音だけを1にした12次元ベクトル（長さ1にそろえる）
names = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
chords = {"DbM7": "Db F Ab C", "Eb": "Eb G Bb", "Cm7": "C Eb G Bb", "Fm7": "F Ab C Eb", "Bbm7": "Bb Db F Ab", "Ab": "Ab C Eb", "F7": "F A C Eb"}
tpl = {}
for name, notes in chords.items():
    v = np.zeros(12); v[[names.index(n) for n in notes.split()]] = 1
    tpl[name] = v / np.linalg.norm(v)

# 打楽器の成分を除いた伴奏から、C3より上の12音の強さを時刻ごとに求める
y, _ = librosa.load("inst.wav", sr=SR)
yh = librosa.effects.harmonic(y, margin=3)          # 打楽器成分を除く
C = librosa.feature.chroma_cqt(y=yh, sr=SR, hop_length=256, fmin=librosa.note_to_hz("C3"), n_octaves=4)  # キックの低音を避ける
t = librosa.frames_to_time(np.arange(C.shape[1]), sr=SR, hop_length=256) + SEG_START

# 拍ごとに、拍の頭から30ms後〜次の拍までの12音の強さを平均し、候補コードとの内積がいちばん大きいものを選ぶ
# （コード側は長さ1にそろえてあるので、コサイン類似度がいちばん高いものと同じ）
table = []
for bar in range(1, N_BARS + 1):
    row = []
    for beat in range(4):
        tt = a * (sec_k + (bar - 1) * 4 + beat) + b
        c = C[:, (t >= tt + 0.03) & (t < tt + a)].mean(1)
        row.append(max(tpl, key=lambda n: c @ tpl[n]))
    table.append(row)
# 小節×拍の表にして表示
print(pd.DataFrame(table, index=range(1, N_BARS + 1), columns=["1拍", "2拍", "3拍", "4拍"]).to_string())
```

</details>

## 完成

最終的なクラップのタイミングは以下（記号1つ＝8分音符）。

| 小節 | 開始（MV） | 1拍 | 裏 | 2拍 | 裏 | 3拍 | 裏 | 4拍 | 裏 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 3:47.21 | 👏 | ・ | 👏 | ・ | 👏 | 👏 | 👏 | ・ |
| 2 | 3:48.57 | 👏 | ・ | 👏 | 👏 | ・ | 👏 | 👏 | ・ |
| 3 | 3:49.94 | 👏 | ・ | 👏 | ・ | 👏 | ・ | 👏 | 👏 |
| 4 | 3:51.30 | ・ | 👏 | 👏 | ・ | 👏 | ・ | 👏 | ・ |
| 5 | 3:52.66 | 👏 | ・ | 👏 | ・ | 👏 | 👏 | 👏 | ・ |
| 6 | 3:54.03 | 👏 | ・ | 👏 | 👏 | ・ | 👏 | 👏 | ・ |

これをベースにClaudeに動画を作ってもらうと以下のようになる（前編から再掲）。

<style>.bluesky-embed { margin-inline: auto; }</style>
<blockquote class="bluesky-embed" data-bluesky-uri="at://did:plc:agtkcjio6b4rbnvg4cpifqxf/app.bsky.feed.post/3n3wmyio5ac2i" data-bluesky-cid="bafyreiebb4k3eroixc2ee7f4eddrvvlgv3utykdfgidn7xw42fipq7i6kq" data-bluesky-embed-color-mode="system"><p lang="ja">#わたし注意報<br>クラップ確認用動画</p>&mdash; イーロン・アンチ (<a href="https://bsky.app/profile/did:plc:agtkcjio6b4rbnvg4cpifqxf?ref_src=embed">@sifi-border.net</a>) <a href="https://bsky.app/profile/did:plc:agtkcjio6b4rbnvg4cpifqxf/post/3n3wmyio5ac2i?ref_src=embed">2026年12月6日 0:35</a></blockquote><script async src="https://embed.bsky.app/static/embed.js" charset="utf-8"></script>

諸々の権利に配慮し、原曲のコード進行をなぞったClaude作の伴奏（BPM 176、バスドラ・ハイハット・コード）と合成の手拍子を鳴らしている。メロディーは入れていない。

:::warning
検出で用いたしきい値（立ち上がり+10dB、持続−12dB）はこの曲のこの区間に合わせたアドホックなもので、他の曲にそのまま使える保証はない。
また時刻はMVのものであることに注意。
:::

---

# おわりに

30分くらいでできた動画のプロセスを追って記事にしていたら10000時間溶けてしまった（誇張）。

スペクトルに落とし込むことで波形の違いが可視化されてClaudeにも判別可能になるのが興味深かった。
あたかも人間が音色の違いを聴き分けるように。

最近は仕事でも趣味でも Claude Opus にタスクを投げてるんですが、モデルの「よしなにやってくれる力」がどんどん上がっている実感があります。

本記事を書くにあたって「いい感じに図示して」みたいな雑な指示でも、爆速できちんと仕上げてくれるので大変助かりました。レポートなどでmatplotlibを手で書いていた時代が懐かしいです。

それでは、よいクリスマスを～

<style>.instagram-media { margin-inline: auto !important; }</style>
<blockquote class="instagram-media" data-instgrm-captioned data-instgrm-permalink="https://www.instagram.com/reel/DhAf2eRBtj_/?utm_source=ig_embed&amp;utm_campaign=loading" data-instgrm-version="14" style=" background:#FFF; border:0; border-radius:3px; box-shadow:0 0 1px 0 rgba(0,0,0,0.5),0 1px 10px 0 rgba(0,0,0,0.15); margin: 1px; max-width:540px; min-width:326px; padding:0; width:99.375%; width:-webkit-calc(100% - 2px); width:calc(100% - 2px);"><div style="padding:16px;"> <a href="https://www.instagram.com/reel/DhAf2eRBtj_/?utm_source=ig_embed&amp;utm_campaign=loading" style=" background:#FFFFFF; line-height:0; padding:0 0; text-align:center; text-decoration:none; width:100%;" target="_blank"> <div style=" display: flex; flex-direction: row; align-items: center;"> <div style="background-color: #F4F4F4; border-radius: 50%; flex-grow: 0; height: 40px; margin-right: 14px; width: 40px;"></div> <div style="display: flex; flex-direction: column; flex-grow: 1; justify-content: center;"> <div style=" background-color: #F4F4F4; border-radius: 4px; flex-grow: 0; height: 14px; margin-bottom: 6px; width: 100px;"></div> <div style=" background-color: #F4F4F4; border-radius: 4px; flex-grow: 0; height: 14px; width: 60px;"></div></div></div><div style="padding: 19% 0;"></div> <div style="display:block; height:50px; margin:0 auto 12px; width:50px;"><svg width="50px" height="50px" viewBox="0 0 60 60" version="1.1" xmlns="https://www.w3.org/2000/svg" xmlns:xlink="https://www.w3.org/1999/xlink"><g stroke="none" stroke-width="1" fill="none" fill-rule="evenodd"><g transform="translate(-511.000000, -20.000000)" fill="#000000"><g><path d="M556.869,30.41 C554.814,30.41 553.148,32.076 553.148,34.131 C553.148,36.186 554.814,37.852 556.869,37.852 C558.924,37.852 560.59,36.186 560.59,34.131 C560.59,32.076 558.924,30.41 556.869,30.41 M541,60.657 C535.114,60.657 530.342,55.887 530.342,50 C530.342,44.114 535.114,39.342 541,39.342 C546.887,39.342 551.658,44.114 551.658,50 C551.658,55.887 546.887,60.657 541,60.657 M541,33.886 C532.1,33.886 524.886,41.1 524.886,50 C524.886,58.899 532.1,66.113 541,66.113 C549.9,66.113 557.115,58.899 557.115,50 C557.115,41.1 549.9,33.886 541,33.886 M565.378,62.101 C565.244,65.022 564.756,66.606 564.346,67.663 C563.803,69.06 563.154,70.057 562.106,71.106 C561.058,72.155 560.06,72.803 558.662,73.347 C557.607,73.757 556.021,74.244 553.102,74.378 C549.944,74.521 548.997,74.552 541,74.552 C533.003,74.552 532.056,74.521 528.898,74.378 C525.979,74.244 524.393,73.757 523.338,73.347 C521.94,72.803 520.942,72.155 519.894,71.106 C518.846,70.057 518.197,69.06 517.654,67.663 C517.244,66.606 516.755,65.022 516.623,62.101 C516.479,58.943 516.448,57.996 516.448,50 C516.448,42.003 516.479,41.056 516.623,37.899 C516.755,34.978 517.244,33.391 517.654,32.338 C518.197,30.938 518.846,29.942 519.894,28.894 C520.942,27.846 521.94,27.196 523.338,26.654 C524.393,26.244 525.979,25.756 528.898,25.623 C532.057,25.479 533.004,25.448 541,25.448 C548.997,25.448 549.943,25.479 553.102,25.623 C556.021,25.756 557.607,26.244 558.662,26.654 C560.06,27.196 561.058,27.846 562.106,28.894 C563.154,29.942 563.803,30.938 564.346,32.338 C564.756,33.391 565.244,34.978 565.378,37.899 C565.522,41.056 565.552,42.003 565.552,50 C565.552,57.996 565.522,58.943 565.378,62.101 M570.82,37.631 C570.674,34.438 570.167,32.258 569.425,30.349 C568.659,28.377 567.633,26.702 565.965,25.035 C564.297,23.368 562.623,22.342 560.652,21.575 C558.743,20.834 556.562,20.326 553.369,20.18 C550.169,20.033 549.148,20 541,20 C532.853,20 531.831,20.033 528.631,20.18 C525.438,20.326 523.257,20.834 521.349,21.575 C519.376,22.342 517.703,23.368 516.035,25.035 C514.368,26.702 513.342,28.377 512.574,30.349 C511.834,32.258 511.326,34.438 511.181,37.631 C511.035,40.831 511,41.851 511,50 C511,58.147 511.035,59.17 511.181,62.369 C511.326,65.562 511.834,67.743 512.574,69.651 C513.342,71.625 514.368,73.296 516.035,74.965 C517.703,76.634 519.376,77.658 521.349,78.425 C523.257,79.167 525.438,79.673 528.631,79.82 C531.831,79.965 532.853,80.001 541,80.001 C549.148,80.001 550.169,79.965 553.369,79.82 C556.562,79.673 558.743,79.167 560.652,78.425 C562.623,77.658 564.297,76.634 565.965,74.965 C567.633,73.296 568.659,71.625 569.425,69.651 C570.167,67.743 570.674,65.562 570.82,62.369 C570.966,59.17 571,58.147 571,50 C571,41.851 570.966,40.831 570.82,37.631"></path></g></g></g></svg></div><div style="padding-top: 8px;"> <div style=" color:#3897f0; font-family:Arial,sans-serif; font-size:14px; font-style:normal; font-weight:550; line-height:18px;">この投稿をInstagramで見る</div></div><div style="padding: 12.5% 0;"></div> <div style="display: flex; flex-direction: row; margin-bottom: 14px; align-items: center;"><div> <div style="background-color: #F4F4F4; border-radius: 50%; height: 12.5px; width: 12.5px; transform: translateX(0px) translateY(7px);"></div> <div style="background-color: #F4F4F4; height: 12.5px; transform: rotate(-45deg) translateX(3px) translateY(1px); width: 12.5px; flex-grow: 0; margin-right: 14px; margin-left: 2px;"></div> <div style="background-color: #F4F4F4; border-radius: 50%; height: 12.5px; width: 12.5px; transform: translateX(9px) translateY(-18px);"></div></div><div style="margin-left: 8px;"> <div style=" background-color: #F4F4F4; border-radius: 50%; flex-grow: 0; height: 20px; width: 20px;"></div> <div style=" width: 0; height: 0; border-top: 2px solid transparent; border-left: 6px solid #f4f4f4; border-bottom: 2px solid transparent; transform: translateX(16px) translateY(-4px) rotate(30deg)"></div></div><div style="margin-left: auto;"> <div style=" width: 0px; border-top: 8px solid #F4F4F4; border-right: 8px solid transparent; transform: translateY(16px);"></div> <div style=" background-color: #F4F4F4; flex-grow: 0; height: 12px; width: 16px; transform: translateY(-4px);"></div> <div style=" width: 0; height: 0; border-top: 8px solid #F4F4F4; border-left: 8px solid transparent; transform: translateY(-4px) translateX(8px);"></div></div></div> <div style="display: flex; flex-direction: column; flex-grow: 1; justify-content: center; margin-bottom: 24px;"> <div style=" background-color: #F4F4F4; border-radius: 4px; flex-grow: 0; height: 14px; margin-bottom: 6px; width: 224px;"></div> <div style=" background-color: #F4F4F4; border-radius: 4px; flex-grow: 0; height: 14px; width: 144px;"></div></div></a><p style=" color:#c9c8cd; font-family:Arial,sans-serif; font-size:14px; line-height:17px; margin-bottom:0; margin-top:8px; overflow:hidden; padding:8px 0 7px; text-align:center; text-overflow:ellipsis; white-space:nowrap;"><a href="https://www.instagram.com/reel/DhAf2eRBtj_/?utm_source=ig_embed&amp;utm_campaign=loading" style=" color:#c9c8cd; font-family:Arial,sans-serif; font-size:14px; font-style:normal; font-weight:normal; line-height:17px; text-decoration:none;" target="_blank">≒JOY(ニアジョイ)(@nearlyequal_joy)がシェアした投稿</a></p></div></blockquote>
<script async src="//www.instagram.com/embed.js"></script>

[^1]: 4〜10.5kHzはスペクトルを見て決めた経験的な範囲。作業中に伴奏を低域（30〜400Hz）・中域（400Hz〜4kHz）・高域（4〜11kHz）の3段に分けて見たところ、柱がはっきり出たのが高域だった。ボーカルの残りやコードの倍音、バスドラの成分は主に4kHzより下にある。上限は、サンプリング周波数22050Hzで扱える上限の11025Hzより手前で止めている。

[^2]: 幾何平均はdB値の平均と同じ（本文の式の右辺）。この帯域にはビンが約150本あり、1本だけ+30dB上がってもdB平均は+0.2dBしか動かない（パワーの算術平均なら約+9dB）。全ビンが+10dB上がれば、どちらも+10dB上がる。
