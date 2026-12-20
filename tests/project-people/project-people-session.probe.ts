import { randomUUID } from 'node:crypto';
import { editDigest, withEditReceipt, inspectEditReceipt } from '../../src/db/desktop/editReceipts';
import { withHistoryTransaction, afterHistoryCommit } from '../../src/db/desktop/sessionHistory';
import { validate, type Command, type Db, type Step } from './project-people-command.probe';
import { applyProfile } from './project-people-profile.probe';
import {
  applyAssignment,
  planAssignment,
  selectedRoots,
} from './project-people-interlocutors.probe';
import { checkCandidate } from './project-people-round2.probe';

import { selectionStamp } from './project-people-scope.probe';
import { transform } from './project-people-transform.probe';
import { applyImport } from './project-people-import.probe';
type Frame = { step: Step; ticket: string; generation: number };
type Move = { action: 'undo' | 'redo'; ticket: string; steps?: number };
type Intent = { command: Command; basis: string };
type Request = Intent | Move;

// Conservative whole-fixture comparison for small, synthetic projects only.
// No field contents or historical snapshots cross the session boundary.
function stamp(db: Db) {
  const rows = (sql: string) => db.prepare(sql).all();
  return editDigest('probe.state', {
    project: rows('SELECT id,roster_revision,person_serials_sha256 FROM project'),
    people: rows(
      'SELECT id,profile_revision,evidence_revision,field_revisions_json,updated_at FROM speakers ORDER BY id',
    ),
    terms: rows('SELECT id,revision FROM participant_terms ORDER BY id'),
    languages: rows('SELECT id,catalog_revision FROM languages ORDER BY id'),
    assets: rows(
      'SELECT id,metadata_revision,lifecycle_generation,deleted_at,media_id FROM project_assets ORDER BY id',
    ),
    media: rows('SELECT id,sha256,duration,deleted_at FROM media ORDER BY id'),
    manuscripts: rows('SELECT id,lifecycle_generation,deleted_at FROM manuscripts ORDER BY id'),
    layers: rows('SELECT id,manuscript_id,deleted_at FROM layers ORDER BY id'),
    units: rows(
      'SELECT id,layer_id,parent_unit_id,start_ms,end_ms,sort_order,speaker_id,audience,interlocutor_revision,updated_at FROM units ORDER BY id',
    ),
    recipients: rows('SELECT * FROM unit_recipients ORDER BY unit_id,person_id'),
  });
}

export function peopleSession(db: Db) {
  const undo: Frame[] = [],
    redo: Frame[] = [];
  let generation = 0,
    latest = '';
  let grant = randomUUID(),
    view = randomUUID(),
    writable = true;
  let visible: ReadonlySet<string> | null = null;
  const top = (stack: Frame[]) => stack[stack.length - 1];
  function authorize() {
    if (!writable) throw Error('forbidden');
    if (db.inTransaction) throw Error('requires outermost transaction');
  }
  function digest(command: Command) {
    return editDigest('probe.selection', {
      grant,
      state: selectionStamp(db, command, visible),
      view: 'manuscript' in command || command.action === 'importRows' ? view : null,
      command: command.action === 'assign' ? { ...command, confirm: false } : command,
    });
  }
  function preview(command: Command) {
    authorize();
    validate(command);
    return db.transaction(() => {
      if (command.action === 'createAndAssign') selectedRoots(db, command, visible);
      const collisions =
        command.action === 'assign' ? planAssignment(db, command, visible).collisions : [];
      return { collisions, basis: digest(command) };
    })();
  }

  function apply(intent: Intent): Step | null {
    const { command, basis } = intent;
    if (basis !== digest(command)) throw Error('stale selection');
    if (
      command.action === 'delete' &&
      [...undo, ...redo].some((frame) => frame.step.holds.includes(command.id))
    )
      throw Error('held by history');
    if (command.action === 'importRows') return applyImport(db, command);
    if (command.action === 'transform') return transform(db, command, visible);
    if (command.action === 'createAndAssign') {
      const created = applyProfile(db, { action: 'create', fields: command.fields });
      const person = created?.ids[0];
      if (!person) throw Error('missing creation');
      const assigned = applyAssignment(
        db,
        {
          action: 'assign',
          manuscript: command.manuscript,
          roots: command.roots,
          change: { kind: 'speaker', person },
          confirm: false,
        },
        visible,
      );
      if (!assigned) throw Error('missing assignment');
      // The directory entry survives undo. Only the unit edit is reversible here.
      return { ...assigned, ids: [person, ...assigned.ids] };
    }
    return command.action === 'assign'
      ? applyAssignment(db, command, visible)
      : applyProfile(db, command);
  }

  function replay(move: Move, state: string) {
    const stack = move.action === 'undo' ? undo : redo;
    const steps = move.steps ?? 1;
    if (
      !Number.isSafeInteger(steps) ||
      steps < 1 ||
      steps > stack.length ||
      top(stack)?.ticket !== move.ticket ||
      latest !== state
    )
      throw Error('stale history');
    const frames = stack.slice(-steps).reverse();
    for (const { generation: epoch, step } of frames) {
      if (epoch !== generation) throw Error('stale history');
      if (visible && step.fullLayer) throw Error('filtered transform');
      if (visible && step.units?.some((id) => !visible!.has(id))) throw Error('hidden unit');
    }
    return frames.map((frame) => frame.step.reverse());
  }

  function publish(request: Request, step: Step, before: string, after: string) {
    if (latest !== before) generation++;
    latest = after;
    const frame = { step, generation, ticket: randomUUID() };
    if ('command' in request) {
      redo.length = 0;
      undo.push(frame);
    } else if (request.action === 'undo') {
      undo.pop();
      redo.push(frame);
    } else {
      redo.pop();
      undo.push(frame);
    }
  }

  function execute(operationId: string, request: Request) {
    authorize();
    if (typeof operationId !== 'string' || !operationId.trim()) throw Error('missing operation');
    if ('command' in request) {
      if (Object.keys(request).length !== 2 || typeof request.basis !== 'string')
        throw Error('missing basis');
      validate(request.command);
    } else if (
      Object.keys(request).some((k) => !['action', 'ticket', 'steps'].includes(k)) ||
      ('steps' in request && !Number.isSafeInteger(request.steps)) ||
      !['undo', 'redo'].includes(request.action) ||
      typeof request.ticket !== 'string'
    )
      throw Error('invalid history request');
    const command = 'command' in request ? request.command : null;
    return withHistoryTransaction(db, () => {
      const receipt = { operationId, kind: 'probe.people', payload: { request } };
      const result = withEditReceipt(
        db,
        {
          ...receipt,
          manuscriptId: () => (command && 'manuscript' in command ? command.manuscript : null),
        },
        () => {
          checkCandidate(db);
          const before = stamp(db);
          const steps =
            'command' in request
              ? [apply(request)].filter((s): s is Step => s !== null)
              : replay(request, before);
          if (!steps.length) return { ids: [] as string[] };
          checkCandidate(db);
          const after = stamp(db);
          if (steps.length === 1 && after === before) throw Error('missing change');
          afterHistoryCommit(() =>
            steps.forEach((step, i) => publish(request, step, i ? after : before, after)),
          );
          return { ids: [...new Set(steps.flatMap((s) => s.ids))] };
        },
      );
      const stored = inspectEditReceipt(db, receipt);
      if (stored.status !== 'committed' || JSON.stringify(stored.result) !== JSON.stringify(result))
        throw Error('receipt readback failed');
      return result;
    });
  }
  return {
    preview,
    execute,
    history: () => ({
      undo: top(undo)?.ticket,
      redo: top(redo)?.ticket,
      undoCount: undo.length,
      redoCount: redo.length,
    }),
    setVisible(ids: readonly string[] | null) {
      visible = ids === null ? null : new Set(ids);
      view = randomUUID();
    },
    setWritable(value: boolean) {
      if (value === writable) return;
      writable = value;
      grant = randomUUID();
      undo.length = 0;
      redo.length = 0;
    },
  };
}
