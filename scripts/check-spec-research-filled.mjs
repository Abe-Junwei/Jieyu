#!/usr/bin/env node
// scripts/check-spec-research-filled.mjs
//
// Guard (L3, 产物层): SDD spec 的 Research/成熟方案扫描必须真正填写，
// 不能留模板占位符。把工作流 §5.1.5 Research 阶段对"SDD 触发子集"的完成度
// 从纯提示词升级为可机器拦截。
//
// 判定（零误伤存量 spec 的最小规则）：
//   仅当 design.md 同时满足 ↓ 才校验，否则跳过：
//     1) frontmatter status 存在且 ≠ 'draft'（draft 允许半成品）
//     2) 存在 "## 1. …成熟方案…/…Research…" 章节（即采用了新模板）
//   命中校验后，若该章节正文仍含模板占位符（行尾 "：…" / ": …"）或正文为空 → FAIL。
//
// 设计取舍：用"占位符特征"而非"必须含某关键词"判完成度，避免对自由书写的
// 真实调研产生误报；存量/异形 design.md（无成熟方案 §1 段）自动豁免。
//
// Exit code 1 on any failure.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve, relative, join } from 'node:path';

const RESEARCH_HEADING_RE = /^##\s*1\..*(成熟方案|Research)/im;
const PLACEHOLDER_LINE_RE = /[:：]\s*…\s*$/m;

function statExists(p) {
  try {
    statSync(p);
    return true;
  } catch {
    return false;
  }
}

function parseStatus(text) {
  const fm = text.match(/^---\n([\s\S]*?)\n---/);
  if (!fm) return undefined;
  const m = fm[1].match(/^status:\s*(.*)$/m);
  return m ? m[1].trim() : undefined;
}

/** 提取 "## 1. …" 到下一个 "## " 之间的章节正文（不含标题行）。 */
function extractResearchSection(text) {
  const lines = text.split('\n');
  const startIdx = lines.findIndex((l) => RESEARCH_HEADING_RE.test(l));
  if (startIdx === -1) return null;
  const body = [];
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    if (/^##\s/.test(lines[i])) break;
    body.push(lines[i]);
  }
  return body.join('\n');
}

/**
 * 返回违规说明数组（空数组 = 通过）。
 * @param {string} specsDir specs 根目录
 */
export function checkSpecResearchFilled(specsDir, rootForRel = process.cwd()) {
  const failures = [];
  if (!statExists(specsDir)) return failures;

  const slugs = readdirSync(specsDir).filter((name) => {
    if (name === '_template') return false;
    return statExists(join(specsDir, name)) && statSync(join(specsDir, name)).isDirectory();
  });

  for (const slug of slugs) {
    const designPath = join(specsDir, slug, 'design.md');
    if (!statExists(designPath)) continue;
    const text = readFileSync(designPath, 'utf8');
    const status = parseStatus(text);
    if (!status || status === 'draft') continue; // draft 允许半成品

    const rel = relative(rootForRel, designPath);
    const uiFailure = uiDraftSectionFailure(text, rel, status);
    if (uiFailure) failures.push(uiFailure);

    const section = extractResearchSection(text);
    if (section === null) continue; // 无成熟方案/Research §1 段 → 豁免（存量/异形）
    if (section.trim().length === 0) {
      failures.push(`${rel}: §1 成熟方案/Research 段为空（status=${status} 不应留空）`);
      continue;
    }
    if (PLACEHOLDER_LINE_RE.test(section)) {
      failures.push(
        `${rel}: §1 成熟方案/Research 段仍含模板占位符（行尾 "：…"）；status=${status} 需填实调研结论`,
      );
    }
  }

  return failures;
}

/** 非 draft 的 design.md 必须有写实的「UI 精稿对照」。 */
export function uiDraftSectionFailure(text, rel, status, requireEvidence = false) {
  if (!status || status === 'draft') return null;
  const section = extractNamedSection(text, /^##\s+(?:\d+(?:\.\d+)*\.?\s+)?UI 精稿对照\s*$/);
  if (section === null) {
    return `${rel}: status=${status} 缺少「## UI 精稿对照」（桌面界面切片必填，不改界面写不适用）`;
  }
  if (section.trim().length === 0) {
    return `${rel}: 「UI 精稿对照」为空（status=${status}）`;
  }
  if (PLACEHOLDER_LINE_RE.test(section)) {
    return `${rel}: 「UI 精稿对照」仍含模板占位符（行尾 "：…"）；status=${status}`;
  }
  if (!/不适用\s*[:：]\s*\S+|DESIGN\.md[^\n]*(?:§\s*\d|第\s*\d|章节)|(?:Pixso|pixso\.cn)[\s\S]*(?:\d+:\d+|\d+%3[Aa]\d+)/.test(section)) {
    return `${rel}: 「UI 精稿对照」须写不适用、DESIGN.md 章节或 Pixso 画板（status=${status}）`;
  }
  if (requireEvidence || /^- 设计状态[:：]/m.test(section)) {
    const fields = ['设计状态', '设计依据', '运行证据', '变更与授权', '组件与变量', '清退与引用', '结案'];
    for (const field of fields) {
      const value = section.match(new RegExp(`^- ${field}[:：]\\s*(.*)$`, 'm'))?.[1].trim();
      if (!value || /^(?:…|待补|TODO|已核对|N\/A|不适用)$/i.test(value)) {
        return `${rel}: UI 精稿对照须填实「${field}」（依据与实际结果，不是勾选）`;
      }
    }
    const state = section.match(/^- 设计状态[:：]\s*(.*)$/m)?.[1].trim();
    if (state !== '现行') return `${rel}: 设计状态=${state}；候选／延期不能作为实施依据`;
    const runtime = section.match(/^- 运行证据[:：]\s*(.*)$/m)?.[1] ?? '';
    if (!/(?:revision|版本|基线)/i.test(runtime) || !/(?:入口|命令|操作)/.test(runtime)) {
      return `${rel}: 运行证据须含版本与实际入口／命令／操作，新功能另记已确认行为及待验收范围`;
    }
  }
  return null;
}

function extractNamedSection(text, heading) {
  const lines = text.split('\n');
  const startIdx = lines.findIndex((line) => heading.test(line));
  if (startIdx === -1) return null;
  const body = [];
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    if (/^##\s/.test(lines[i])) break;
    body.push(lines[i]);
  }
  return body.join('\n');
}

function isMainModule() {
  const entry = process.argv[1] ? resolve(process.argv[1]) : '';
  return entry.endsWith('check-spec-research-filled.mjs');
}

if (isMainModule()) {
  const specsDir = resolve(process.cwd(), 'docs/execution/specs');
  const failures = checkSpecResearchFilled(specsDir);
  if (failures.length > 0) {
    console.error(`[check-spec-research-filled] FAILED: ${failures.length} issue(s).`);
    for (const f of failures) console.error(`- ${f}`);
    process.exit(1);
  }
  console.log('[check-spec-research-filled] OK: spec Research sections filled (non-draft).');
}
