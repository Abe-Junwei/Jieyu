import { expect } from 'vitest';
import { join } from 'node:path';
import { fixture } from './historyCoverage.fixture';
import { createBibliographyEntry } from './bibliography';
import { createSpeaker } from './speakers';
import { useDiagnosticStore as setDiagnosticStore } from './diagnosticDelivery';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';
function delivery(f: ReturnType<typeof fixture>, method: string, run: VerifyCoverageEffect) {
  const input = { operationId: 'pending' };
  const read = () =>
    f.db
      .prepare('SELECT status FROM diagnostic_deliveries WHERE operation_id=?')
      .get(input.operationId);
  expect(read()).toEqual({ status: 'pending' });
  setDiagnosticStore(join(f.folder, 'test-diagnostic.sqlite'));
  try {
    const result = run({
      db: f.db,
      sessionId: f.sessionId,
      input,
      capture: () =>
        captureCoverage(f.db, (read() as { status: string }).status === 'confirmed', f.histories()),
      expected: f.expected,
    });
    const histories = f.histories();
    expect(f.call(method, input)).toEqual(result);
    expect(() => f.call(method, { operationId: 'missing' })).toThrow(
      'diagnostic delivery is missing',
    );
    expect(f.histories()).toEqual(histories);
    f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-patch'));
    f.call('history.redo', f.request(f.projectScope, 'redo', 'redo-patch'));
    f.reopen();
    expect(read()).toEqual({ status: 'confirmed' });
    return result;
  } finally {
    setDiagnosticStore(null);
  }
}
export const coverageScenarios = {
  'sources.redeliver|pending|desktop:call': (verify) => {
    const f = fixture(),
      { id } = f.call<{ id: string }>('sources.create', { label: 'A', externalId: 'A' });
    f.call('sources.patch', {
      id,
      operationId: 'pending',
      label: { expectedRevision: 0, value: 'B' },
    });
    expect(delivery(f, 'sources.redeliver', (effect) => verify(effect))).toMatchObject({
      id,
      label: 'B',
      delivery: 'confirmed',
    });
  },
  'speakers.redeliver|pending|desktop:call': (verify) => {
    const f = fixture(),
      { id } = createSpeaker(f.db, { name: 'A' });
    f.call('speakers.patch', {
      id,
      operationId: 'pending',
      name: { expectedRevision: 0, value: 'B' },
    });
    expect(delivery(f, 'speakers.redeliver', (effect) => verify(effect))).toMatchObject({
      id,
      name: 'B',
      delivery: 'confirmed',
    });
  },
  'conversations.redeliver|pending|desktop:call': (verify) => {
    const f = fixture(),
      { id } = f.call<{ id: string }>('conversations.create', { title: 'A' });
    f.call('conversations.patch', {
      id,
      operationId: 'pending',
      title: { expectedRevision: 0, value: 'B' },
    });
    expect(delivery(f, 'conversations.redeliver', (effect) => verify(effect))).toMatchObject({
      id,
      title: 'B',
      delivery: 'confirmed',
    });
  },
  'bibliography.redeliver|pending|desktop:call': (verify) => {
    const f = fixture(),
      { id } = createBibliographyEntry(f.db, 'A');
    f.call('bibliography.patch', {
      id,
      operationId: 'pending',
      title: { expectedRevision: 0, value: 'B' },
    });
    expect(delivery(f, 'bibliography.redeliver', (effect) => verify(effect))).toMatchObject({
      id,
      title: 'B',
      delivery: 'confirmed',
    });
  },
} satisfies Record<string, (run: VerifyCoverageEffect) => void>;
