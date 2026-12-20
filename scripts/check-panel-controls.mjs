import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate, parse, walk } from 'css-tree';
import ts from 'typescript';
import { collectImports } from './check-desktop-boundary.mjs';

const ledger = 'design/jieyu-paper/panel-acceptance.json';
const shared =
  /^(input|panel-input|select-caret|dialog-field|dialog-field-label|panel-button|icon-btn|panel-checkbox|panel-radio)$/;
const control = /^(input|select|textarea|button|label)$/;
const visual =
  /^(?:--(?:input|focus|panel-button|textarea)-|appearance|accent-color|background|border|box-shadow|color|font|line-height|outline|padding|(?:min-|max-)?height|gap|margin)/;
const digest = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);

function jsx(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const issues = [];
  let panel =
    /^src\/components\/ui\/Desktop(?:PageHeader|Tabs)\.tsx$/.test(file) ||
    file === 'src/pages/DesktopMediaQualification.tsx' ||
    file === 'src/DesktopApp.tsx' ||
    file === 'src/hooks/ui/useFocusTrap.ts' ||
    /(?:Dialog|Panel|Picker|Popover|Form|Modal|Overlay|Fields|Recorder)\w*\.tsx$/.test(file);
  function visit(node, field = false, inMenu = false) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(source);
      const attr = (name) =>
        node.attributes.properties.find((a) => a.name?.getText(source) === name)?.initializer;
      const cls = attr('className')?.getText(source) ?? '';
      const styled = cls.split(/[^\w-]+/).some((name) => shared.test(name));
      const native = control.test(tag);
      const role = attr('role')?.getText() ?? '';
      const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      const key = tag + ' ' + node.getText(source);
      const menu = /^["']menu["']$/.test(role);
      if (/^src\/pages\/Desktop/.test(file) && (tag === 'h1' || /^["']tablist["']$/.test(role))) {
        panel = true;
        issues.push({
          line,
          key,
          message: tag === 'h1' ? '页面标题未接 DesktopPageHeader' : '横向标签未接 DesktopTabs',
        });
      }
      const action =
        /^(DesktopPageHeader|DesktopTabs|DesktopMediaQualification|PanelButton|FormField|PanelFeedback|ModalPanel|DialogShell|ActionDialog|ConfirmDialog)$/.test(
          tag,
        );
      if (
        action ||
        (tag === 'button' && /(?:^|[^\w-])btn-(?:primary|secondary)\b/.test(cls)) ||
        menu ||
        /(?:Dialog|Panel|Picker|Popover|Overlay)$/.test(tag) ||
        (native && tag !== 'button') ||
        styled ||
        /["'](?:alert)?dialog["']/.test(attr('role')?.getText() ?? '')
      )
        panel = true;
      if (
        menu &&
        !cls.split(/[^\w-]+/).some((name) => ['desktop-action-menu', 'context-menu'].includes(name))
      ) {
        issues.push({ line, key, message: '操作菜单缺少公共菜单样式' });
      }
      if (
        native &&
        (!styled || (tag === 'button' && !cls.includes('icon-btn'))) &&
        !(field && /^(input|select|textarea)$/.test(tag)) &&
        !(inMenu && tag === 'button' && /^["']menuitem(?:radio|checkbox)?["']$/.test(role)) &&
        !/^["'](?:hidden|file)["']$/.test(attr('type')?.getText() ?? '') &&
        !(tag === 'button' && node.parent.parent?.openingElement?.tagName.getText() === 'select')
      ) {
        issues.push({ line, key, message: '原生 ' + tag + ' 未接公共组件或样式' });
      }
      const style = attr('style')?.expression;
      if (
        (native || action || styled) &&
        style &&
        (!ts.isObjectLiteralExpression(style) ||
          style.properties.some(
            (p) =>
              !p.name ||
              visual.test(
                p.name
                  .getText()
                  .replace(/['"]/g, '')
                  .replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()),
              ),
          ))
      ) {
        issues.push({ line, key: 'style ' + key, message: '控件内联样式覆盖' });
      }
    }
    const wrapped =
      field ||
      (ts.isJsxElement(node) &&
        (node.openingElement.tagName.getText() === 'FormField' ||
          (node.openingElement.tagName.getText() === 'label' &&
            /\bpanel-(?:radio|checkbox)\b/.test(node.openingElement.getText()))));
    const menuScope =
      inMenu ||
      (ts.isJsxElement(node) &&
        node.openingElement.attributes.properties.some(
          (attr) =>
            attr.name?.getText() === 'className' &&
            attr.initializer
              ?.getText()
              .split(/[^\w-]+/)
              .includes('desktop-action-menu'),
        ));
    ts.forEachChild(node, (child) => visit(child, wrapped, menuScope));
  }
  visit(source);
  return { panel, issues };
}

function css(file, text) {
  const foundation =
    /^src\/styles\/foundation\/(control-primitives|desktop-tabs|desktop-select|dialog-shell|panel-design-presets|panel-primitives)\.css$/.test(
      file,
    );
  let panel =
    foundation ||
    /desktop-(?:page-header|media-qualification)\.css$/.test(file) ||
    /(?:panel|dialog|modal|form|picker|popover)[-_]/i.test(text);
  const issues = [];
  walk(parse(text, { positions: true }), {
    visit: 'Rule',
    enter(rule) {
      const selector = generate(rule.prelude);
      if (
        !/(?:^|[\s>+~,(])(?:input|select|textarea|button|label)\b|\.(?:panel-button|panel-input|panel-radio|panel-checkbox|input|select-caret|dialog-field|icon-btn)\b/.test(
          selector,
        )
      )
        return;
      panel = true;
      if (foundation) return;
      const props = rule.block.children
        .toArray()
        .filter((d) => d.type === 'Declaration' && visual.test(d.property));
      if (!props.length) return;
      const key = selector + ' ' + props.map((d) => generate(d)).join(';');
      issues.push({ key, line: rule.loc.start.line, message: '局部样式覆盖 ' + selector });
    },
  });
  return { panel, issues };
}

export function inspect(file, before, after) {
  const parseFile = file.endsWith('.css') ? css : jsx;
  const old = parseFile(file, before);
  const next = parseFile(file, after);
  if (!old.panel && !next.panel) return;
  const seen = old.issues.map((i) => i.key);
  const issues = next.issues
    .filter((i) => {
      const index = seen.indexOf(i.key);
      if (index < 0) return true;
      seen.splice(index, 1);
      return false;
    })
    .map((i) => ({ ...i, id: digest(file + '\0' + i.key) }));

  return { hash: digest(after), issues };
}

function focusOffset(control) {
  if (control.type === 'button' && control.className?.split(/\s+/).includes('directory-tree-toggle')) {
    // The inset must equal the width of the reference ring at the captured scale.
    const width = /(?:^|\s)(\d+(?:\.\d+)?px)(?:\s|$)/.exec(control.expected)?.[1];
    if (!width || !control.expected.includes('solid') || parseFloat(width) <= 0)
      throw new Error('Invalid reference outline in focus check');
    return '-' + width;
  }
  return control.expectedOffset === '-4px' && control.type === 'button' ? '-4px' : '2px';
}

// Keep screenshots in Playwright output. Commit only their fingerprints and measured focus counts.
export function captureProof(prefix) {
  const proof = { capturedAt: statSync(prefix + '-dark.focus.json').mtime.toISOString() };
  for (const theme of ['light', 'dark']) {
    const base = prefix + '-' + theme;
    const png = readFileSync(base + '.png');
    const controls = JSON.parse(readFileSync(base + '.focus.json', 'utf8'));
    if (
      png.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
      !Array.isArray(controls) ||
      !controls.length ||
      controls.some(
        (c) =>
          !c.focused ||
          !c.visible ||
          (c.expected && (c.outline !== c.expected || c.offset !== focusOffset(c))) ||
          (c.outline.includes('none') && c.shadow === 'none'),
      )
    )
      throw new Error('Invalid screenshot or failed focus check: ' + base);
    proof[theme] = { image: digest(png), focused: controls.length };
  }
  return proof;
}

function hasCapture(file, scope) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
  function find(node) {
    if (
      ts.isCallExpression(node) &&
      node.expression.text === 'capturePanelThemes' &&
      node.arguments[1]?.text === scope &&
      ts.isStringLiteralLike(node.arguments[1])
    )
      return true;
    return ts.forEachChild(node, find);
  }
  return ts.forEachChild(source, find);
}

const explained = (value) =>
  typeof value === 'string' &&
  value.trim().length >= 6 &&
  !/TODO|FIXME|待补|待验|未验证|占位/i.test(value);
export function validate(file, result, record, root, desktop) {
  const errors = [];
  for (const i of result.issues) {
    if (!explained(record?.exceptions?.[i.id]))
      errors.push(`${file}:${i.line} ${i.message} [${i.id}]，优先复用公共控件，专用交互需说明依据`);
  }
  if (record?.files?.[file] !== result.hash)
    errors.push(file + ' 缺少当前版本验收记录，源码指纹 ' + result.hash);
  if (!record) return errors;
  if (record.inactive) {
    if (
      !explained(record.inactive) ||
      desktop.has(file) ||
      (file.endsWith('.css') &&
        !/^src\/styles\/panels\/(left-rail-project-hub|search-replace|voice-agent)\.css$/.test(
          file,
        ))
    )
      errors.push(file + ' 当前桌面入口不可免验');
    return errors;
  }
  const { spec, scope, light, dark, keyboard, error } = record;
  if (
    !/^tests\/e2e-desktop\/[\w-]+\.spec\.ts$/.test(spec) ||
    !existsSync(join(root, spec)) ||
    typeof scope !== 'string' ||
    !/^[\w-]+$/.test(scope) ||
    !hasCapture(join(root, spec), scope)
  )
    errors.push(file + ' 缺少可追踪的桌面用例及截图入口');
  if (
    ![light, dark].every(
      (p) => /^[a-f0-9]{16}$/.test(p?.image) && Number.isInteger(p?.focused) && p.focused > 0,
    ) ||
    light.image === dark.image ||
    !Number.isFinite(Date.parse(record.capturedAt)) ||
    !explained(keyboard) ||
    !explained(error)
  )
    errors.push(file + ' 缺少亮暗、键盘焦点或错误分支记录');
  return errors;
}

export function checkPanels(root, files, bases) {
  const path = join(root, ledger);
  const records = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : [];
  const receipts = new Map();
  for (const record of records)
    for (const file of Object.keys(record.files)) {
      if (receipts.has(file)) throw new Error('重复面板验收记录 ' + file);
      receipts.set(file, record);
    }
  const desktop = collectImports(root, ['src/main.desktop.tsx']);
  const errors = new Set();
  const checked = new Set();
  for (const base of new Set(bases)) {
    const git = (...args) =>
      execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    const prev = git('ls-tree', base, '--', ledger)
      ? JSON.parse(git('show', base + ':' + ledger))
      : [];
    for (const row of prev)
      for (const file of Object.keys(row.files)) {
        if (!existsSync(join(root, file))) continue;
        const current = receipts.get(file);
        if (!current) errors.add('仍存在的面板不可删除验收记录 ' + file);
        else if (
          !current.inactive &&
          current.files[file] !== row.files[file] &&
          current.capturedAt === row.capturedAt
        )
          errors.add(file + ' 源码变化后需要重新采集亮暗证据');
      }
    const tracked = new Set(git('ls-tree', '-rz', '--name-only', base, '--', 'src').split('\0'));
    for (const file of files) {
      if (
        !(file === 'src/hooks/ui/useFocusTrap.ts' || /^src\/.*\.(?:tsx|css)$/.test(file)) ||
        /\.(?:test|spec|stories)\.|\/__tests__\//.test(file) ||
        !existsSync(join(root, file))
      )
        continue;
      const before = tracked.has(file) ? git('show', base + ':' + file) : '';
      const after = readFileSync(join(root, file), 'utf8');
      if (before === after) continue;
      const result = inspect(file, before, after);
      if (!result) continue;
      checked.add(file);
      if (!tracked.has(file) && receipts.get(file)?.inactive)
        errors.add(file + ' 新增面板不能套用旧入口豁免');
      for (const e of validate(file, result, receipts.get(file), root, desktop)) errors.add(e);
    }
  }
  for (const [file, record] of receipts) {
    if (checked.has(file)) continue;
    if (!/^src\/[\w./-]+$/.test(file) || file.includes('..') || !existsSync(join(root, file))) {
      errors.add('面板源码已退出，请清理验收记录 ' + file);
      continue;
    }
    const hash = digest(readFileSync(join(root, file)));
    for (const e of validate(file, { hash, issues: [] }, record, root, desktop)) errors.add(e);
  }
  console.log('[panel-controls] ' + checked.size + ' files, ' + errors.size + ' issues. ' + ledger);
  errors.forEach((e) => console.error(e));
  return errors.size ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--proof') console.log(JSON.stringify(captureProof(args[1]), null, 2));
  else {
    const { changedPaths } = await import('./check-changed.mjs');
    const root = process.cwd();
    const bases = args.length ? args : ['HEAD'];
    const files = new Set(bases.flatMap((base) => changedPaths(root, { base })));
    process.exitCode = checkPanels(root, files, bases);
  }
}
