import assert from 'node:assert/strict';

// Read the reviewed base, never the PR's version of the old classifications.
export function checkDelivery(baseDesign, current) {
  const matrix = baseDesign.split('<!-- cli-audit:start -->')[1]?.split('### 领域汇总')[0];
  assert(matrix, 'missing CLI baseline');
  const previous = new Map();
  for (const [title, status] of [
    ['已验收', 'covered'],
    ['普通缺口', 'gap'],
    ['受限待验', 'restricted'],
  ]) {
    const section = matrix.split('#### ' + title + '\n')[1]?.split('\n#### ')[0];
    assert(section?.includes('|ID|'), 'missing CLI section ' + title);
    for (const line of section.split('\n')) {
      if (!line.startsWith('|') || line.startsWith('|ID|') || line.startsWith('|---')) continue;
      const id = line.split('|')[1];
      assert(id && !previous.has(id), 'invalid base task ' + id);
      previous.set(id, status);
    }
  }
  assert(previous.size, 'empty CLI baseline');
  const next = new Map(current.map(({ id, status }) => [id, status]));
  const errors = [];
  for (const [id, status] of previous) {
    const now = next.get(id);
    if (now !== status && now !== 'covered')
      errors.push(id + ' ' + status + ' → ' + (now ?? 'missing'));
  }
  for (const [id, status] of next) {
    if (status === 'gap' && !previous.has(id)) errors.push(id + ' new gap');
  }
  assert(
    !errors.length,
    'CLI delivery regression (review identity, approval and evidence): ' + errors.join(', '),
  );
}
