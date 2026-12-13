import { posix } from 'node:path';
import ts from 'typescript';

export const registry = 'src/ai/config/featureFlags.ts';

function parse(file, text) {
  if (!text) throw new Error('missing ' + file);
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  if (source.parseDiagnostics.length) throw new Error('cannot parse ' + file);
  return source;
}

// Compare syntax only. Never load or execute application code from either revision.
const printer = ts.createPrinter({ removeComments: true });
const print = (node) => printer.printNode(ts.EmitHint.Unspecified, node, node.getSourceFile());

function snapshot(read, notes) {
  const source = parse(registry, read(registry));
  const declarations = new Map();
  const imports = new Map();
  for (const node of source.statements) {
    if (ts.isVariableStatement(node)) {
      for (const decl of node.declarationList.declarations)
        declarations.set(decl.name.getText(), decl.initializer);
    } else if (ts.isFunctionDeclaration(node)) declarations.set(node.name?.text, node);
    else if (ts.isImportDeclaration(node) && node.moduleSpecifier.text.startsWith('.')) {
      const path =
        posix.join(posix.dirname(registry), node.moduleSpecifier.text).replace(/\.ts$/, '') + '.ts';
      const clause = node.importClause;
      if (clause?.name) imports.set(clause.name.text, path);
      const bindings = clause?.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings)) imports.set(bindings.name.text, path);
      for (const binding of bindings?.elements ?? []) imports.set(binding.name.text, path);
    }
  }
  let flags = declarations.get('featureFlags');
  if (flags && ts.isAsExpression(flags)) flags = flags.expression;
  if (!flags || !ts.isObjectLiteralExpression(flags))
    throw new Error('unknown featureFlags declaration');
  const values = new Map(),
    modules = new Map(),
    owners = new Map();
  for (const prop of flags.properties) {
    const key = prop.name?.text;
    if (!key) {
      notes.add('unsupported flag: ' + prop.getText());
      continue;
    }
    const seen = new Set(),
      parts = [print(prop)];
    function visit(node) {
      if (ts.isIdentifier(node) && !seen.has(node.text)) {
        seen.add(node.text);
        const decl = declarations.get(node.text);
        if (decl) {
          parts.push(print(decl));
          visit(decl);
        }
        const file = imports.get(node.text);
        if (file) {
          if (!modules.has(file)) {
            try {
              modules.set(file, print(parse(file, read(file))));
            } catch {
              modules.set(file, null);
            }
            owners.set(file, new Set());
          }
          if (modules.get(file) === null) notes.add('unresolved ' + file + ' → ' + key);
          owners.get(file).add(key);
          parts.push(file, modules.get(file));
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(prop.initializer ?? prop.name);
    values.set(key, JSON.stringify(parts));
  }
  return { values, modules, owners };
}

export function flagChanges(before, after) {
  const notes = new Set();
  const a = snapshot(before, notes),
    b = snapshot(after, notes);
  const modules = new Set([...a.modules.keys(), ...b.modules.keys()]);
  for (const file of modules) {
    const owners = new Set([...(a.owners.get(file) ?? []), ...(b.owners.get(file) ?? [])]);
    if (owners.size > 1 && a.modules.get(file) !== b.modules.get(file))
      notes.add('shared module ' + file + ' → ' + [...owners].join(', '));
  }
  const keys = [...new Set([...a.values.keys(), ...b.values.keys()])]
    .filter((key) => a.values.get(key) !== b.values.get(key))
    .sort();
  return { keys, known: b.values, notes, modules };
}
