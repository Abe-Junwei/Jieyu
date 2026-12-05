---
name: 解语 Jieyu Studio
description: 濒危语言田野工作台 — 纸本田野笔记，白纸墨色，克制三档靛青主题色
category: Productivity & SaaS
colors:
  action-solid: "#111111"
  action-hover: "#000000"
  action-active: "#000000"
  action-solid-dark: "#F4F2EC"
  text-on-action: "#FFFFFF"
  text-on-action-dark: "#0C0C09"
  theme-accent-solid: "#111111"
  theme-accent-hover: "#3A3A3A"
  theme-accent-active: "#000000"
  theme-accent-tint: "#F5F5F5"
  theme-accent-text: "#111111"
  theme-accent-solid-dark: "#F4F2EC"
  focus-color: "#5C5C5C"
  focus-color-dark: "#9E998F"
  brand-solid: "#4338CA"
  brand-solid-dark: "#5B5BD6"
  brand-on: "#FFFFFF"
  brand-tint: "#EEEDFB"
  brand-tint-dark: "#222038"
  mark-secondary: "#3B359E"
  mark-secondary-dark: "#B6B2F2"
  chrome-rail-bg: "#FFFFFF"
  chrome-rail-active: "#F5F5F5"
  chrome-rail-bg-dark: "#0C0C09"
  chrome-context-bg: "#F5F5F5"
  chrome-context-bg-dark: "#121210"
  context-pane-bg: "#F5F5F5"
  context-pane-bg-dark: "#161614"
  toast-bg: "#111111"
  toast-bg-dark: "#2C2B28"
  toast-fg: "#FFFFFF"
  toast-fg-dark: "#F4F2EC"
  toast-border-dark: "#3A3832"
  surface-canvas: "#FAFAFA"
  surface-panel: "#FFFFFF"
  surface-header: "#FFFFFF"
  surface-elevated: "#FFFFFF"
  surface-canvas-dark: "#0C0C09"
  surface-panel-dark: "#161614"
  surface-header-dark: "#161614"
  text-primary: "#111111"
  text-secondary: "#3A3A3A"
  text-tertiary: "#5C5C5C"
  text-on-accent: "#FFFFFF"
  text-on-chrome: "#111111"
  border-subtle: "#EEEEEE"
  border-soft: "#E2E2E2"
  border-strong: "#C8C8C8"
  border-control: "#949494"
  border-control-dark: "#6A675F"
  state-success-solid: "#16A34A"
  state-success-text: "#166534"
  state-warning-solid: "#D97706"
  state-warning-text: "#92400E"
  state-danger-solid: "#DC2626"
  state-danger-text: "#B91C1C"
typography:
  main-h:
    fontFamily: "Noto Sans, Noto Sans SC, PingFang SC, Noto Sans Arabic, Noto Sans Devanagari, Noto Sans Thai, Noto Sans Tibetan, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: "28px"
  sub-h:
    fontFamily: "Noto Sans, Noto Sans SC, PingFang SC, Noto Sans Arabic, Noto Sans Devanagari, Noto Sans Thai, Noto Sans Tibetan, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: "24px"
  body-reg:
    fontFamily: "Noto Sans, Noto Sans SC, PingFang SC, Noto Sans Arabic, Noto Sans Devanagari, Noto Sans Thai, Noto Sans Tibetan, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "22px"
  meta-tool:
    fontFamily: "Noto Sans, Noto Sans Mono, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "20px"
  ipa-display:
    fontFamily: "Noto Sans, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "24px"
  code-time:
    fontFamily: "Noto Sans Mono, ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "18px"
rounded:
  none: "0px"
  control: "4px"
  menu: "8px"
  dialog: "8px"
spacing:
  micro: "4px"
  tight: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  page-sm: "40px"
  page-md: "48px"
  page-lg: "64px"
  rail: "52px"
components:
  button-primary:
    backgroundColor: "{colors.action-solid}"
    textColor: "{colors.text-on-action}"
    rounded: "{rounded.control}"
    height: "32px"
    padding: "0 16px"
  button-primary-compact:
    backgroundColor: "{colors.action-solid}"
    textColor: "{colors.text-on-action}"
    rounded: "{rounded.control}"
    height: "28px"
  input-default:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.control}"
    height: "32px"
  chrome-rail:
    backgroundColor: "{colors.chrome-rail-bg}"
    textColor: "{colors.text-on-chrome}"
    width: "52px"
  chrome-context:
    backgroundColor: "{colors.context-pane-bg}"
    textColor: "{colors.text-on-chrome}"
  toast:
    backgroundColor: "{colors.toast-bg}"
    textColor: "{colors.toast-fg}"
    rounded: "{rounded.menu}"
    padding: "12px 12px 12px 16px"
---

# 解语 UI 规范

<!-- impeccable:design-map -->
Name: 解语 Jieyu Studio
Colors: action-solid #111111, action-hover #000000, action-active #000000, action-solid-dark #F4F2EC, text-on-action #FFFFFF, text-on-action-dark #0C0C09, theme-accent-solid #111111, theme-accent-hover #3A3A3A, theme-accent-active #000000 (+47 more in the frontmatter)
Fonts: Noto Sans (main-h, sub-h, body-reg, meta-tool, ipa-display); Noto Sans Mono (code-time)
Spacing: micro 4px, tight 8px, sm 12px, md 16px, lg 24px, xl 32px, page-sm 40px, page-md 48px, page-lg 64px, rail 52px
Radius: none 0px, control 4px, menu 8px, dialog 8px
Map: design/jieyu-paper/
Map: DESIGN.md
Map: src/styles/tokens.css
Map: src/styles/foundation/context-menu.css
Map: src/styles/foundation/global-toast.css
Map: src/components/ToastStack.tsx
Map: src/contexts/ToastContext.tsx
Map: src/hooks/useToastQueue.ts
Full: .impeccable/design-full.md (read a section when you need its detail)
