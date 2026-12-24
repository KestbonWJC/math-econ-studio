# MathEcon Studio — 数学与经济学互动教学模型平台

Zero-build modular Web App / PWA for interactive Mathematics & Economics teaching models, Apple Pencil / mouse handwriting, algebraic scratchpad, lesson snapshots, and configurable screen recording (720p–4K, 24/30/60fps, 16:9 / 9:16, MP4/WebM).

## Quick Start (Local)

```bash
python3 start.py
```

- **Mac / PC**: Opens `http://localhost:8765/` automatically.
- **iPad (same Wi-Fi)**: Open the printed LAN URL (`http://<your-ip>:8765/`) in Safari and tap **Share → Add to Home Screen** to use as a full-screen PWA with native Apple Pencil pressure support.

## Publish to GitHub Pages (Free Public Hosting)

```bash
cd ~/math-econ-studio
git remote add origin https://github.com/KestbonWJC/math-econ-studio.git
git push -u origin main
```

Then in GitHub repo **Settings → Pages → Build and deployment**:
- Source: `Deploy from a branch`
- Branch: `main` / `/ (root)`
- Your live URL will be: `https://kestbonwjc.github.io/math-econ-studio/`

## Included Seed Models

1. **Transformations of Functions** (`models/function-transformations/model.js`)
   - 6 Edexcel IAL P1 core transformations (`f(x)+a`, `f(x+a)`, `af(x)`, `f(ax)`, `-f(x)`, `f(-x)`) with invariant points & Mark Scheme phrasing
   - Combined `y = a·f(bx + p) + d` lab with step-by-step order comparison (`Shift → Stretch` vs `Stretch → Shift`)
   - 7 built-in functions (including reciprocal `2/(x-1)` with moving asymptotes) + safe custom `f(x)` parser + direct canvas drag
2. **Braess's Paradox & Price of Anarchy Lab** (`models/braess-paradox/model.js`)
   - Animated diamond traffic network with clickable center bridge, live traffic particles, Nash Equilibrium / Social Optimum / Manual Sandbox modes, traffic volume $N$, narrow bridge slope, highway constant time, and Pigouvian toll $\tau$ cure

## Keyboard Shortcuts

- `M` — Toggle Model Library Drawer
- `V` / `D` / `G` / `E` / `L` — Interact / Pen / Highlighter / Eraser / Laser
- `S` — Toggle Right-Side Blank Scratchpad
- `H` — Clean Full-Screen Stage (ideal for recording)
- `Cmd/Ctrl + Z` / `Cmd/Ctrl + Shift + Z` — Undo / Redo ink strokes
- `Space` / `R` / `1–6` — Model-specific playback, reset & mode switching
