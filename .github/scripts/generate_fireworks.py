#!/usr/bin/env python3
"""Render the river fireworks from local mono PCM sources with NumPy."""

from pathlib import Path
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
RATE = 24000


def read(name):
    with wave.open(str(ROOT / ".github/audio-sources" / name), "rb") as src:
        assert src.getnchannels() == 1 and src.getsampwidth() == 2
        data = np.frombuffer(src.readframes(src.getnframes()), dtype="<i2") / 32768
        if src.getframerate() == RATE:
            return data
        return stretch(data, src.getframerate() / RATE)


def stretch(data, speed):
    return np.interp(np.arange(0, len(data), speed), np.arange(len(data)), data)


def clip(start, end, release=.04):
    data = river[round(start * RATE):round(end * RATE)].copy()
    t = np.arange(len(data)) / RATE
    data *= np.minimum(t / .002, 1) * np.minimum(t[::-1] / release, 1)
    return data / max(np.max(np.abs(data)), 1e-6)


def mix(track, data, gain, delay=0, speed=1):
    if speed != 1:
        data = stretch(data, speed)
    start = round(delay * RATE)
    count = min(len(track) - start, len(data))
    track[start:start + count] += data[:count] * gain


def export(name, track):
    # Round the very short pressure spikes, keep headroom for overlapping shells.
    track = np.tanh(track * 1.8)
    track *= .79 / np.max(np.abs(track))
    track[-2400:] *= np.linspace(1, 0, 2400)
    pcm = np.round(track * 32767).astype("<i2")
    path = ROOT / "assets/audio" / f"fireworks-{name}.wav"
    with wave.open(str(path), "wb") as dest:
        dest.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        dest.writeframes(pcm.tobytes())
    rms = 10 * np.log10(np.mean(track ** 2))
    print(f"{path.name}  {len(track) / RATE:.2f}s  RMS {rms:.1f} dBFS")


if __name__ == "__main__":
    river = read("river.wav")
    # Air rush, large and small reports, a breaking shell, and a soft distant echo.
    lift = clip(.11, 1.52, .4)
    boom = clip(1.864, 4.12)
    pop = clip(4.356, 6.06)
    crack = clip(6.523, 7.82)
    distant = clip(9.655, 10.45, .3)
    mix(lift, distant, .58, speed=1.26)
    export("lift", stretch(lift, len(lift) / (RATE * .75)))

    # Each entry sets its own attack, legacy low end and length of the decay.
    for index, (attack, speed, body, weight, length) in enumerate([
        (boom, 1.04, 1, .29, 1.91),      # 牡丹
        (distant, .94, 2, .37, 2.50),    # 金柳
        (pop, 1.02, 3, .19, 1.62),       # 星环
        (pop, 1.32, 3, .18, 1.72),       # 心愿
        (crack, .89, 1, .25, 2.12),      # 花雨
    ], 1):
        track = np.zeros(round(RATE * length))
        base = read(f"fireworks-{body}.wav")
        # A short moving average lets the new transient cut through.
        base = np.convolve(base, np.ones(9) / 9, mode="same")
        mix(track, base, weight, .009, speed)
        mix(track, attack, 1, speed=speed)
        mix(track, distant, .16, .14, speed * .88)
        if index == 2:
            mix(track, boom, .48, .04, .79)
        elif index == 3:
            mix(track, pop, .38, .127, .79)
        elif index == 4:
            mix(track, boom, .54, .17, 1.12)
        # Fine golden rain vs. the distinct delayed breaks of a bouquet.
        rng = np.random.default_rng(73 + index)
        grain = clip(6.535, 6.57, .014)
        count = [32, 180, 18, 14, 54][index - 1]
        for when in rng.uniform(.18, length - .14, count):
            gain = rng.uniform(.018, .108) * (1 - when / length)
            mix(track, grain, gain, when, rng.uniform(.92, 1.8))
        if index == 5:
            for when in [.32, .41, .48, .53, .62]:
                mix(track, crack, rng.uniform(.18, .31), when, rng.uniform(1, 1.35))
        export(index, track)
