export const updateKindLabels = { new: '新增功能', improved: '功能改进', fixed: '重要修复', tutorial: '新增教程' }
/** Batches have independent sequence numbers; display versions are grouping labels. */
export function groupUpdateBatches(batches) {
  const groups = new Map()
  for (const batch of batches) {
    if (!groups.has(batch.version)) groups.set(batch.version, { ...batch, id: 'version-' + batch.version.replaceAll('.', '-'), changes: [] })
    groups.get(batch.version).changes.push(...batch.changes)
  }
  return [...groups.values()]
}
