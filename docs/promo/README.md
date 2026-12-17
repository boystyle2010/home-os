# Home OS login promo video

`homeos-login-promo.mp4` is a 13 s vertical (720×1280) clip of the Home OS
mascot robot unlocking the PIN lock screen.

Re-render it:

```bash
node render.js ./frames 30 13          # scene.html -> JPEG frames (needs Playwright + Chromium)
python3 audio.py audio.wav             # synthesized soundtrack (needs numpy)
ffmpeg -framerate 30 -i frames/f_%04d.jpg -i audio.wav -c:v libx264 -crf 18 \
  -pix_fmt yuv420p -c:a aac -b:a 192k -shortest homeos-login-promo.mp4
```

Edit `scene.html` to change captions, colours, timing or the PIN sequence.
