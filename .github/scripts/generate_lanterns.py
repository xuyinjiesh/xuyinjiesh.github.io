"""Cut the five lantern cues from the local Sound foley reel."""

from pathlib import Path
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
RATE = 24000


def cut(start, end, release=.08):
    part = reel[round(start*RATE):round(end*RATE)].copy()
    time = np.arange(len(part)) / RATE
    part *= np.minimum(time / .003, 1) * np.minimum(time[::-1] / release, 1)
    return part / np.max(np.abs(part))


def render(name, seconds, *layers):
    track = np.zeros(round(seconds * RATE))
    # Each layer is (sample, gain, delay, speed). Soften the bright transients
    # and let the first reflections fall away before the next gesture.
    for sample, gain, delay, speed in layers:
        start = round(delay * RATE)
        pos = np.arange(len(track) - start) * speed
        track[start:] += gain * np.interp(pos, np.arange(len(sample)), sample, right=0)
    track = np.convolve(track, [.14, .72, .14], mode="same")
    dry = track.copy()
    for ms, gain in [(47, .12), (81, .08), (147, .045)]:
        offset = RATE * ms // 1000
        track[offset:] += dry[:-offset] * gain
    track[-4800:] *= np.linspace(1, 0, 4800)
    track = np.tanh(track * 1.6)
    track *= .78 / np.max(np.abs(track))
    path = ROOT / "assets/audio" / f"lantern-{name}.wav"
    with wave.open(str(path), "wb") as output:
        output.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        output.writeframes(np.round(track * 32767).astype("<i2").tobytes())
    print(f"{path.name}: {seconds}s, RMS {10*np.log10(np.mean(track**2)):.1f} dBFS")


if __name__ == "__main__":
    with wave.open(str(ROOT / ".github/audio-sources/lanterns.wav")) as src:
        assert (src.getframerate(), src.getnchannels(), src.getsampwidth()) == (RATE, 1, 2)
        reel = np.frombuffer(src.readframes(src.getnframes()), dtype="<i2") / 32768
    bell = cut(0, 2.38, .4)
    jade = cut(2.41, 2.94)
    drop = cut(4.815, 5.12)
    silver = cut(7.21, 8.32)
    paper = cut(9.72, 11.15, .3)

    render("fu", 2.05, (bell, 1, 0, .92), (paper, .16, 0, 1.35), (jade, .13, .22, .79))
    render("palace", 1.55, (jade, 1, 0, .84), (silver, .23, .19, 1.02), (bell, .33, .09, 1.24))
    render("carp", 1.04, (drop, 1, 0, .86), (drop, .54, .14, 1.15),
           (drop, .29, .35, 1.4), (paper, .28, 0, 1.67))
    render("lotus", 1.72, (silver, .92, .02, .83), (drop, .65, 0, 1.38), (bell, .27, .14, 1.51))
    render("sky", 2.14, (paper, 1, 0, .91), (jade, .28, .02, 1.18), (bell, .36, .46, .78))
