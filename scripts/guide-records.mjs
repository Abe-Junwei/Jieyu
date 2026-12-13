// Squash messages retain earlier records in the body, outside Git's final trailer paragraph.
function outsideFences(text, callback) {
  let fence;
  const lines = text.split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = undefined;
    } else if (marker) fence = marker[1];
    else callback(line, index);
  }
  if (fence) throw new Error('unclosed code fence');
  return lines;
}

export function records(message) {
  const result = [];
  outsideFences(message, (line, index) => {
    if (line.startsWith('Guide-Impact:') && !/^Guide-Impact:\s/.test(line))
      throw new Error('malformed Guide-Impact line ' + (index + 1));
    if (line.startsWith('Guide-Impact:'))
      result.push({ line: index + 1, value: line.slice('Guide-Impact:'.length).trim() });
  });
  return result;
}

export function sectionBody(text, anchor) {
  const headings = [];
  const lines = outsideFences(
    text.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '').replace(/<!--[\s\S]*?-->/g, ''),
    (line, index) => {
      const match = /^ {0,3}(#{1,6})\s+/.exec(line);
      if (match)
        headings.push({ index, depth: match[1].length, id: /\{#([^}]+)\}\s*$/.exec(line)?.[1] });
    },
  );
  if (anchor) {
    const matches = headings.filter((h) => h.id === anchor);
    if (matches.length > 1) throw new Error('ambiguous #' + anchor);
    if (!matches.length) return null;
    const start = matches[0];
    const end = headings.find((h) => h.index > start.index && h.depth <= start.depth);
    lines.length = end?.index ?? lines.length;
    lines.fill('', 0, start.index + 1);
  }
  for (const h of headings) if (h.index < lines.length) lines[h.index] = '';
  return lines
    .filter(
      (line) =>
        !/^\s*(?:更新日期|最后更新|维护日期|last_reviewed)\s*[:：]\s*\d{4}-\d\d-\d\d\s*$/i.test(
          line,
        ),
    )
    .join('')
    .replace(/\s+/g, '');
}

function articleBody(side, id, anchor) {
  const article = side.manifest.articles.find((a) => a.id === id);
  if (!article) return null;
  const source = side.read('user-guide/src/' + article.source);
  if (source == null) throw new Error('missing article file: ' + id);
  return sectionBody(source, anchor);
}

export function validateRecord(value, before, after) {
  const [, action, ...args] = value.split(/\s+/);
  const target = action === 'none' ? null : args.shift();
  if (!args.length || /^(?:n\/?a|todo|待定|无|[-.…]+)$/i.test(args.join(' ')))
    return 'missing reason';
  if (action === 'none') return;
  if (action === 'plan') {
    if (
      target !== '-' &&
      (!/^[\w-]+$/.test(target) ||
        !after.read('docs/execution/specs/' + target + '/requirements.md'))
    )
      return 'unknown spec ' + target;
    return;
  }
  if (action !== 'update') return 'unknown action';
  for (const ref of target.split(',')) {
    const [id, anchor] = ref.split('#');
    if (!/^[\w-]+(?:#[\w-]+)?$/.test(ref)) return 'invalid target ' + ref;
    const a = articleBody(before, id, anchor),
      b = articleBody(after, id, anchor);
    if (anchor && (a === null || b === null)) {
      const oldPage = articleBody(before, id),
        newPage = articleBody(after, id);
      if (oldPage === newPage) return 'missing anchor or title-only change ' + ref;
      if (oldPage === null || newPage === null) return 'use whole article ID ' + ref;
    }
    if (!anchor && a !== null && b !== null) return 'specify section ' + ref;
    if (a === b || !(a || b)) return 'no content change ' + ref;
    if (!anchor) {
      const removed = a === null ? before : after;
      const kept = a === null ? after : before;
      const file = kept.manifest.articles.find((article) => article.id === id).source;
      if (removed.read('user-guide/src/' + file) != null) return 'manifest only ' + ref;
    }
  }
}

export function classifications(files, before, after) {
  const objects = new Map();
  for (const file of files) {
    const adr = /^docs\/adr\/(?!README\.md$)([^/]+)\.md$/.exec(file);
    if (adr) objects.set('adr/' + adr[1], true);
    const spec =
      /^docs\/execution\/specs\/(?!_template\/)([^/]+)\/(requirements|design|tasks)\.md$/.exec(
        file,
      );
    if (!spec || objects.has('spec/' + spec[1])) continue;
    const states = [before, after]
      .map((side) => side.read('docs/execution/specs/' + spec[1] + '/requirements.md'))
      .filter((text) => text != null)
      .map((text) => /^status:\s*([\w-]+)/m.exec(text)?.[1]);
    const required = states.some((state) => ['active', 'accepted'].includes(state));
    objects.set(
      'spec/' + spec[1],
      required
        ? true
        : states.length && states.every((s) => s === 'draft')
          ? 'draft'
          : 'unknown status',
    );
  }
  return objects;
}
