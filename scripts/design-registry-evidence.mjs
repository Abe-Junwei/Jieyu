export const validId = (id) => typeof id === 'string' && /^\d+:\d+$/.test(id);
export const keyOf = (ref) => String(ref?.fileKey) + '/' + String(ref?.nodeId);

export function checkReferences(sources, { files, obsolete, expected, pages }, failures) {
  // Legacy prose may omit the file only while the registry has a single file.
  const single = files.size === 1 ? files.keys().next().value : undefined;
  for (const { path, text, linksOnly } of sources) {
    function check(fileKey, nodeId) {
      const key = keyOf({ fileKey, nodeId });
      if (!files.has(fileKey) || files.get(fileKey).roles.includes('history') || !validId(nodeId))
        failures.push(path + '：设计引用缺少明确的工作文件或节点 ' + key);
      else if (obsolete.has(key)) failures.push(path + '：设计依据仍引用已清退或迁址节点 ' + key);
    }
    for (const paragraph of text.split(/\n\s*\n/)) {
      const markers = [...paragraph.matchAll(/<!--\s*pixso-file:\s*([\w-]+)\s*-->/g)];
      const fileKey = markers.length === 1 ? markers[0][1] : single;
      if (markers.length > 1 || (markers.length && !files.has(fileKey)))
        failures.push(path + '：段落文件声明冲突或未知');
      const prose = paragraph.replace(
        /https?:\/\/(?:www\.)?pixso\.cn\/app\/(?:design|editor)\/([\w-]+)[^\s)<>\x60\]"]*/g,
        (link, key) => {
          const url = new URL(link);
          if (!files.has(key) || files.get(key).roles.includes('history'))
            failures.push(path + '：未知或历史文件链接 ' + key);
          const page = url.searchParams.get('page-id');
          for (const field of ['page-id', 'node-id', 'item-id']) {
            for (const id of url.searchParams.getAll(field)) {
              check(key, id);
              const location = keyOf({ fileKey: key, nodeId: id });
              expected.add(location);
              if (page && field !== 'page-id') {
                if (pages.has(location) && pages.get(location) !== page)
                  failures.push(path + '：节点父页冲突 ' + location);
                pages.set(location, page);
              }
            }
          }
          return '';
        },
      );
      if (linksOnly) continue;
      for (const match of prose.matchAll(/(?<![\d:])\d+:\d+(?![\d:])/g)) check(fileKey, match[0]);
    }
  }
}

export function checkCanvas(snapshot, { files, expected, obsolete, pages }, failures) {
  if (
    !Array.isArray(snapshot?.files) ||
    ['nodeIds', 'scopeNodeIds', 'fileKey', 'links', 'capturedAt'].some((k) => k in snapshot)
  ) {
    failures.push('MCP 快照须按 files 分组，不能混用单文件字段');
    return;
  }
  const seen = new Set(),
    live = new Set(),
    covered = new Set(),
    links = [];
  const actualPages = new Map();
  for (const part of snapshot.files) {
    const { fileKey, capturedAt, nodeIds, scopeNodeIds, links: edges } = part ?? {};
    if (!files.has(fileKey) || seen.has(fileKey)) {
      failures.push('MCP 快照 fileKey 未登记或重复：' + fileKey);
      continue;
    }
    seen.add(fileKey);
    const age = Date.now() - Date.parse(capturedAt);
    if (
      typeof capturedAt !== 'string' ||
      !Number.isFinite(age) ||
      age < -60000 ||
      age > 24 * 60 * 60_000
    )
      failures.push('MCP 快照须为本次盘点（24小时内）：' + fileKey);
    if (
      !Array.isArray(edges) ||
      ![nodeIds, scopeNodeIds].every((ids) => Array.isArray(ids) && ids.every(validId))
    ) {
      failures.push('MCP 快照缺少有效 nodeIds、scopeNodeIds 或 links：' + fileKey);
      continue;
    }
    for (const nodeId of nodeIds) {
      const id = keyOf({ fileKey, nodeId });
      live.add(id);
      if (pages.has(id)) actualPages.set(id, part.pageByNode?.[nodeId]);
    }
    for (const nodeId of scopeNodeIds) covered.add(keyOf({ fileKey, nodeId }));
    for (const link of edges) {
      if (
        link?.from?.fileKey !== fileKey ||
        !validId(link?.from?.nodeId) ||
        !validId(link?.to?.nodeId) ||
        !files.has(link.to.fileKey)
      )
        failures.push('MCP 入链两端必须带正确文件与节点：' + fileKey);
      else links.push(link);
    }
  }
  for (const [key, file] of files)
    if (!file.roles.includes('history') && !seen.has(key))
      failures.push('MCP 快照遗漏工作文件：' + key);
  for (const id of [...expected, ...obsolete])
    if (!covered.has(id)) failures.push('MCP 盘点范围遗漏台账节点：' + id);
  for (const id of expected) if (!live.has(id)) failures.push('台账节点不在本次画布：' + id);
  for (const id of obsolete) if (live.has(id)) failures.push('已清退或迁址节点仍在工作文件：' + id);
  for (const [id, page] of actualPages)
    if (page !== pages.get(id)) failures.push('MCP 节点父页与链接或迁址记录不符：' + id);
  for (const { from, to } of links) {
    if (!live.has(keyOf(from)) || obsolete.has(keyOf(from)))
      failures.push('画布入链来源失效：' + keyOf(from));
    if (
      !live.has(keyOf(to)) ||
      obsolete.has(keyOf(to)) ||
      files.get(to.fileKey).roles.includes('history')
    )
      failures.push('画布入链目标失效：' + keyOf(from) + ' → ' + keyOf(to));
  }
}
