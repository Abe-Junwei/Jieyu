import fs from 'node:fs';
import path from 'node:path';
import { retiredColorViolations } from './check-control-colors.mjs';

const ROOT = process.cwd();
const SOURCE_DIR = path.join(ROOT, 'src');
const BASELINE_PATH = path.join(ROOT, 'scripts', 'css-token-usage-baseline.json');

const args = new Set(process.argv.slice(2));
const writeBaseline = args.has('--write-baseline');
const strict = !args.has('--no-strict');

const LINE_PATTERNS = [/#([0-9a-fA-F]{3,8})\b/g, /rgba?\(/g, /hsla?\(/g];
const ALLOW_RAW_COLOR_FILES = new Set([
  'src/styles/tokens.css',
  'src/styles/panels/settings-modal.css',
]);

function countRawColorMatches(line) {
  if (line.includes('data:image/')) return 0;

  let count = 0;
  for (const pattern of LINE_PATTERNS) {
    pattern.lastIndex = 0;
    count += (line.match(pattern) ?? []).length;
  }
  return count;
}

function walkFiles(dirPath, matcher) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const nextPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(nextPath, matcher));
      continue;
    }
    if (entry.isFile() && matcher(nextPath)) files.push(nextPath);
  }
  return files.sort();
}

function readSectionBaseline(section) {
  return {
    total: typeof section?.total === 'number' ? section.total : 0,
    files: section && typeof section.files === 'object' && section.files ? section.files : {},
  };
}

function readBaseline() {
  if (!fs.existsSync(BASELINE_PATH)) return readSectionBaseline({});
  return readSectionBaseline(JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8')));
}

function writeBaselineFile(rawTotal, rawFiles) {
  const data = {
    generatedAt: new Date().toISOString(),
    total: rawTotal,
    files: Object.fromEntries(rawFiles),
  };
  fs.writeFileSync(BASELINE_PATH, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function compareAgainstBaseline(label, total, fileCounts, baselineSection, failures) {
  if (total > baselineSection.total) {
    failures.push(`${label} total increased: ${total} > baseline ${baselineSection.total}`);
  }
  for (const [file, count] of fileCounts.entries()) {
    const allowed =
      typeof baselineSection.files[file] === 'number' ? baselineSection.files[file] : 0;
    if (count > allowed) {
      failures.push(`${label} in ${file}: ${count} > baseline ${allowed}`);
    }
  }
}

function printSummary(label, total, fileCounts, baselineTotal) {
  const top = [...fileCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  console.log(
    `[check-css-token-usage] ${label}: ${total} (baseline=${baselineTotal}) across ${fileCounts.size} file(s)`,
  );
  for (const [file, count] of top) {
    console.log(`  - ${file}: ${count}`);
  }
}

function main() {
  const sourceFiles = walkFiles(SOURCE_DIR, (file) => /\.(?:css|[cm]?[jt]sx?|svg)$/.test(file));
  const rawFileCounts = new Map();
  let rawTotal = 0;
  const failures = [];
  for (const filePath of sourceFiles) {
    const relPath = path.relative(ROOT, filePath).replaceAll(path.sep, '/');
    const content = fs.readFileSync(filePath, 'utf8');

    failures.push(...retiredColorViolations(relPath, content));
    if (!relPath.startsWith('src/styles/') || !relPath.endsWith('.css')) continue;
    if (!ALLOW_RAW_COLOR_FILES.has(relPath)) {
      let count = 0;
      for (const line of content.split(/\r?\n/)) {
        count += countRawColorMatches(line);
      }
      if (count > 0) {
        rawFileCounts.set(relPath, count);
        rawTotal += count;
      }
    }
  }

  if (writeBaseline && !failures.length) {
    writeBaselineFile(rawTotal, rawFileCounts);
    console.log(`[check-css-token-usage] baseline written (raw=${rawTotal})`);
    return;
  }

  const baseline = readBaseline();
  compareAgainstBaseline('raw color usage', rawTotal, rawFileCounts, baseline, failures);
  printSummary('raw color matches (excluding tokens.css)', rawTotal, rawFileCounts, baseline.total);

  if (failures.length === 0) {
    console.log('[check-css-token-usage] no regressions vs baseline');
    return;
  }

  console.error(`[check-css-token-usage] ${failures.length} regression(s) detected`);
  for (const item of failures.slice(0, 80)) {
    console.error(`  - ${item}`);
  }
  if (strict) process.exit(1);
}

main();
