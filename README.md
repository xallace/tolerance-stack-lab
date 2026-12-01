# Statistical Tolerance Stack-Up Lab

Interactive 1D statistical tolerance stack-up engineering lab built for the [xallace.github.io](https://xallace.github.io/#technical-design) portfolio (design freeze v1.0, `emerald` accent).

## Features

1. **Chain & Vector Loop (`1 · Chain & Vector Loop`)**
   - Compares **Worst-Case (Arithmetic)**, **RSS (`±3σ`)**, and **Bender `1.5×` Modified RSS** against live `[LSL, USL]` gates.
   - Draws both an assembly cross-section schematic and a color-coded signed vector-loop diagram (`A1 -> A2 -> ... -> Gap G`).
   - Horizontal **Pareto variance contribution (`% of σ²`)** chart pinpointing the #1 tolerance driver.
   - Editable multi-link chain with sign toggle, link add/remove, quick **ISO 286 code applier** (e.g. `40g8`, `42H7`, `6.6H13`), `1.5σ` mean drift toggle, and **ISO 128 black-on-white SVG export**.
2. **10,000-Trial Monte Carlo (`2 · Monte Carlo (10,000×)`)**
   - Deterministic `Mulberry32` PRNG with Box–Muller Normal, Uniform, and Symmetric Triangular distributions.
   - 40-bin high-DPI histogram overlaid with analytical Gaussian PDF, `LSL`/`USL` gates, `WC` brackets, and `Bender 1.5×` markers.
   - **ISO 2692 `Ⓜ` Fastener Radial Stack Mode** (`Ø6.60 H13` hole, `Ø6.00 h13` bolt, `⌖ Ø0.20`) with live `RFS` vs. `Ⓜ` bonus tolerance comparison and physical clearance verification.
3. **Cost & Inverse Tolerance Allocation (`3 · Cost & Allocation`)**
   - Compares **Equal**, **ISO `∛N`**, and closed-form **Lagrange Minimum-Cost** allocation (`t_i ∝ b_i^(1/4)` under RSS; `t_i ∝ b_i^(1/3)` under Worst-Case) for `C_i(t_i) = a_i + b_i / t_i²`.
   - Interactive feature cost weights `b_i` and one-click application of optimal tolerances back to the active chain.
4. **ISO 286-2 Fit Calculator & Theory (`4 · ISO 286 & Theory`)**
   - Full DIN EN ISO 286-1/2 table lookup across nominal bands `(3, 180] mm` and `IT5–IT13` for holes (`E..P`) and shafts (`e..p`).
   - Live zero-line tolerance-zone diagram (`Clearance`, `Transition`, `Interference`) with clickable Roloff/Matek Ch. 2 benchmarks (`40g8`, `140H7/k6`, `20H7/f7`, `16m6`, `40H7/p6`, `6.6H13/h13`).

## Verification & Local Preview

```bash
# Run all 21 pure-model unit checks (ISO 286 tables, erfc, RSS, Monte Carlo, MMR, Lagrange, SVG)
node tests/verify.mjs

# Run design freeze static compliance check (from xallace.github.io clone)
node ../xallace.github.io/design/check.mjs .

# Launch local preview server (serves /fonts/ and /design/ from sibling xallace.github.io)
node tests/serve.mjs
```

> Model checks test the app's own formulas, not conformity with the standard.
