import { createHash } from 'node:crypto';
import ts from 'typescript';

export function productHistoryPath(file) {
  return (
    /^(electron|src\/desktop|src\/db\/desktop)\/.*\.tsx?$/.test(file) &&
    !/(?:\.(?:test|spec|fixture)\.|\.d\.ts$|\/historyCoverage[.\/])/.test(file)
  );
}

function unwrap(node) {
  while (
    node &&
    (ts.isSatisfiesExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isParenthesizedExpression(node))
  )
    node = node.expression;
  return node;
}

export function operationPolicies(text) {
  const source = ts.createSourceFile('operationContract.ts', text, ts.ScriptTarget.Latest, true);
  const policies = {};
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'desktopOperations') {
      const object = unwrap(node.initializer);
      if (!object || !ts.isObjectLiteralExpression(object))
        throw new Error('unresolved desktopOperations');
      for (const item of object.properties) {
        if (
          !ts.isPropertyAssignment(item) ||
          !ts.isStringLiteralLike(item.name) ||
          !ts.isCallExpression(item.initializer) ||
          !ts.isStringLiteralLike(item.initializer.arguments[0])
        )
          throw new Error('unresolved desktop operation policy');
        if (item.name.text in policies) throw new Error(`duplicate method ${item.name.text}`);
        policies[item.name.text] = item.initializer.arguments[0].text;
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  if (!Object.keys(policies).length) throw new Error('missing desktopOperations');
  return policies;
}

/** Syntax inventory, not a proof of reachability or of a SQL statement's business meaning. */
export function historyWritePoints(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const aliases = new Map();
  const projectCalls = new Set();
  const points = {};
  const fileWrites = new Set([
    'writeFile',
    'writeFileSync',
    'appendFile',
    'appendFileSync',
    'copyFile',
    'copyFileSync',
    'rename',
    'renameSync',
    'unlink',
    'unlinkSync',
    'rm',
    'rmSync',
    'mkdir',
    'mkdirSync',
    'link',
    'linkSync',
    'symlink',
    'symlinkSync',
    'cp',
    'cpSync',
    'truncate',
    'truncateSync',
    'createWriteStream',
    'publishManagedBytes',
    'saveDesktopPackage',
  ]);
  const boundaries = new Set([
    'openProject',
    'openDesktopSession',
    'openPreparedDesktopSession',
    'withHistoryTransaction',
    'callDesktopSession',
    'purgeProjectAsset',
    'sweepExpiredProjectAssets',
  ]);
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteralLike(statement.moduleSpecifier))
      continue;
    const clause = statement.importClause;
    if (statement.moduleSpecifier.text === 'better-sqlite3' && clause?.name)
      aliases.set(clause.name.text, 'Database');
    const bindings = clause?.namedBindings;
    if (bindings && ts.isNamedImports(bindings))
      for (const item of bindings.elements) {
        aliases.set(item.name.text, item.propertyName?.text ?? item.name.text);
        if (
          statement.moduleSpecifier.text.startsWith('.') &&
          !clause.isTypeOnly &&
          !item.isTypeOnly
        )
          projectCalls.add(item.name.text);
      }
  }
  function visit(node, owner = []) {
    if (ts.isFunctionDeclaration(node) && node.name) owner = [...owner, node.name.text];
    else if (
      (ts.isVariableDeclaration(node) ||
        ts.isPropertyAssignment(node) ||
        ts.isMethodDeclaration(node)) &&
      node.name
    )
      owner = [...owner, node.name.getText(source).replace(/^['"]|['"]$/g, '')];
    let action;
    if (ts.isNewExpression(node)) {
      if (
        (aliases.get(node.expression.getText(source)) ?? node.expression.getText(source)) ===
        'Database'
      )
        action = 'connection:Database';
    } else if (ts.isCallExpression(node)) {
      const expression = node.expression;
      const name = ts.isPropertyAccessExpression(expression)
        ? expression.name.text
        : ts.isElementAccessExpression(expression) &&
            expression.argumentExpression &&
            ts.isStringLiteralLike(expression.argumentExpression)
          ? expression.argumentExpression.text
          : expression.getText(source);
      const canonical = aliases.get(name) ?? name;
      const receiver =
        ts.isPropertyAccessExpression(expression) || ts.isElementAccessExpression(expression)
          ? expression.expression.getText(source)
          : '';
      if (['prepare', 'exec', 'pragma'].includes(canonical)) {
        const sql = node.arguments[0];
        if (
          !sql ||
          !ts.isStringLiteralLike(sql) ||
          (canonical === 'pragma' &&
            /[=]|wal_checkpoint|optimize|incremental_vacuum/i.test(sql.text)) ||
          /\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER|VACUUM|ATTACH)\b/i.test(sql.text) ||
          /\bPRAGMA\b.*=/is.test(sql.text)
        ) {
          const hash = createHash('sha256')
            .update(sql?.getText(source).replace(/\s+/g, ' ') ?? '')
            .digest('hex')
            .slice(0, 12);
          action = `sql:${canonical}:${hash}`;
        }
      } else if (canonical === 'transaction' || canonical === 'run') action = `commit:${canonical}`;
      else if (fileWrites.has(canonical)) action = `file:${canonical}`;
      else if (boundaries.has(canonical)) action = `boundary:${canonical}`;
      else if (ts.isIdentifier(expression) && projectCalls.has(expression.text))
        action = `domain-call:${canonical}`;
      else if (
        (['handle', 'handleOnce', 'on', 'once'].includes(canonical) &&
          (expression.getText(source).includes('ipcMain') ||
            aliases.get(receiver) === 'ipcMain')) ||
        (['handle', 'register'].includes(canonical) && ts.isIdentifier(expression))
      )
        action = `ipc:${node.arguments[0]?.getText(source).replace(/\s+/g, ' ') ?? '<dynamic>'}`;
    }
    if (action) {
      const key = `${file}#${owner.join('.') || '<module>'}|${action}`;
      points[key] = (points[key] ?? 0) + 1;
    }
    ts.forEachChild(node, (child) => visit(child, owner));
  }
  visit(source);
  return points;
}

/** Preserve assertions even when a case moves to another function in the same test file. */
export function historyTestProtection(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const assertions = {};
  const skipped = [];
  function visit(node) {
    if (ts.isCallExpression(node)) {
      const expression = node.expression.getText(source);
      let root = node.expression;
      let conditional = false;
      while (ts.isPropertyAccessExpression(root) || ts.isCallExpression(root)) {
        if (
          ts.isPropertyAccessExpression(root) &&
          ['skip', 'skipIf', 'runIf', 'todo', 'only'].includes(root.name.text)
        )
          conditional = true;
        root = root.expression;
      }
      if (conditional && ts.isIdentifier(root) && ['it', 'test', 'describe'].includes(root.text))
        skipped.push(expression);
      if (ts.isPropertyAccessExpression(node.expression) && /^expect\(/.test(expression)) {
        const key = node.getText(source).replace(/\s+/g, ' ');
        assertions[key] = (assertions[key] ?? 0) + 1;
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return { assertions, skipped };
}
