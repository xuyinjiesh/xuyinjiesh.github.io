# 烟花音效底稿

- `fireworks-1.wav` 至 `fireworks-3.wav` 是本站原有的程序合成音效，新混音保留了其中的低频。
- `river.wav` 是 OpenAI Sound 生成的 12 秒烟花音效，转为 24 kHz 单声道。依次为升空、低沉爆声、短促爆声、碎响和远处的回声。

安装 NumPy 后，在仓库根目录运行 `python3 .github/scripts/generate_fireworks.py`，生成一段升空声和五种开花声。部署仅使用 `assets/audio/` 下的成品。
