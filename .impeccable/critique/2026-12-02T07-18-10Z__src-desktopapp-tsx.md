---
target: src/DesktopApp.tsx
total_score: 23
max_score: 40
na_heuristics:
p0_count: 0
p1_count: 3
timestamp: 2026-12-02T07-18-10Z
slug: src-desktopapp-tsx
---
# Critique: src/DesktopApp.tsx (Jieyu desktop) — scoped to transcription workspace
Method: dual-agent (A: 6fa390a2-3a78-4848-b54e-ed644a526642 · B: 8daa4b38-26cd-412b-bbe2-89d7ce7269dc)
Revised per user: unfinished pages (home/annotation/lexicon/corpus/analysis) excluded; bottom status bar exists (.desktop-tx-status, DesktopTranscriptionEdgeChrome) but only renders when a segment is selected or in text-axis mode.
Score 23/40. P1: status bar is contextual-only, no persistent project telemetry (backup, zoom, progress, speaker); waveform/tier lacks fieldwork instrumentation (fidelity, speaker color, IGT rows); hidden keyboard affordances.
P2: single-tone surfaces, no depth; truncated layer label; empty lower area. Detector: 2 real findings (LanguageMapEmbed.tsx #888, #4f46e5).
