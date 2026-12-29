import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { ruleTable, type RuleSample } from '../../utils/orthographyTable';
import {
  missingFields,
  fillBridgeRequirements,
  writeRequiredFieldValues,
  listDefinitions,
  assertDefinitionValue,
  requireDefinition,
} from './customFields';
type Db = InstanceType<typeof Database>;
export interface BridgeCreate {
  sourceOrthographyId: string;
  targetOrthographyId: string;
  engine: 'table-map';
  sourceRevision: number;
  targetRevision: number;
  status: 'active' | 'draft';
  rules: Record<string, unknown>;
  sampleCases?: RuleSample[];
  fieldValues?: Record<string, unknown>;
  definitionRevisions?: { definitionId: string; revision: number }[];
}
export type BridgeUpdate = BridgeCreate & {
  id: string;
  expectedRevision: number;
};
export interface ProjectBridge {
  id: string;
  sourceOrthographyId: string;
  targetOrthographyId: string;
  engine: string;
  revision: number;
  status: string | null;
  referenced: boolean;
  missingRequired: string[];
  rules: Record<string, unknown>;
  sampleInput: string | null;
  sampleOutput: string | null;
  sampleCases: { input: string; expectedOutput?: string }[];
}
function endpoint(db: Db, id: string) {
  const row = db
    .prepare('SELECT language_id,revision,normalization_json FROM orthographies WHERE id=?')
    .get(id) as { language_id: string; revision: number; normalization_json: string } | undefined;
  if (!row || !Number.isSafeInteger(row.revision) || row.revision < 0)
    throw Error('missing or invalid scheme');
  return row;
}
function validate(
  db: Db,
  bridge: Pick<
    ProjectBridge,
    'sourceOrthographyId' | 'targetOrthographyId' | 'engine' | 'status' | 'rules' | 'sampleCases'
  >,
  basis?: BridgeCreate,
) {
  const a = endpoint(db, bridge.sourceOrthographyId),
    b = endpoint(db, bridge.targetOrthographyId);
  if (a.language_id !== b.language_id || bridge.sourceOrthographyId === bridge.targetOrthographyId)
    throw Error('bridge endpoints must be distinct schemes for one language');
  if (basis && (basis.sourceRevision !== a.revision || basis.targetRevision !== b.revision))
    throw Error('scheme revision conflict');
  if (bridge.engine !== 'table-map' || !['active', 'draft'].includes(bridge.status ?? ''))
    throw Error('invalid bridge status or engine');
  const table = ruleTable(bridge.rules, bridge.sampleCases, JSON.parse(b.normalization_json).form);
  if (bridge.status === 'active' && !table.valid)
    throw Error('active bridge requires valid rules and samples');
  return { rules: table.rules, sampleCases: table.sampleCases };
}

export function getBridge(db: Db, id: string): ProjectBridge | null {
  const row = db
    .prepare(
      `SELECT *, EXISTS(SELECT 1 FROM layers WHERE bridge_id=b.id) AS linked FROM orthography_bridges b WHERE id=?`,
    )
    .get(id) as
    | {
        id: string;
        source_orthography_id: string;
        target_orthography_id: string;
        engine: string;
        status: string | null;
        revision: number;
        linked: number;
        rules_json: string;
        sample_cases_json: string;
        sample_input: string | null;
        sample_output: string | null;
        is_reversible: number;
      }
    | undefined;
  if (!row) return null;
  const bridge: ProjectBridge = {
    id: row.id,
    sourceOrthographyId: row.source_orthography_id,
    targetOrthographyId: row.target_orthography_id,
    engine: row.engine,
    status: row.status,
    revision: row.revision,
    referenced: row.linked !== 0,
    missingRequired: missingFields(db, 'orthography-bridge', id),
    rules: JSON.parse(row.rules_json),
    sampleInput: row.sample_input,
    sampleOutput: row.sample_output,
    sampleCases: JSON.parse(row.sample_cases_json),
  };
  if (bridge.status === 'active' || bridge.status === 'draft') {
    if (row.is_reversible !== 0 || row.sample_input !== null || row.sample_output !== null)
      throw Error('ambiguous bridge payload');
    Object.assign(bridge, validate(db, bridge));
  }
  return bridge;
}
export function listBridges(db: Db) {
  const rows = db.prepare('SELECT id FROM orthography_bridges ORDER BY id').all() as {
    id: string;
  }[];
  return rows.map(({ id }) => getBridge(db, id)!);
}
export function assertBridgeIntegrity(db: Db, target?: string) {
  if (target === undefined) {
    const fields = db
      .prepare(
        "SELECT definition_id,target_id,value_json FROM custom_field_values WHERE target_type='orthography-bridge'",
      )
      .all() as { definition_id: string; target_id: string; value_json: string }[];
    for (const field of fields) {
      const d = requireDefinition(db, field.definition_id);
      if (
        d.targetType !== 'orthography-bridge' ||
        db.prepare('SELECT 1 FROM orthography_bridges WHERE id=?').get(field.target_id) ===
          undefined
      )
        throw Error('invalid bridge field');
      assertDefinitionValue(
        db,
        d,
        d.options.map((o) => o.id),
        JSON.parse(field.value_json),
        'stored',
      );
    }
  }
  const rows = db
    .prepare('SELECT id FROM orthography_bridges WHERE (? IS NULL OR target_orthography_id=?)')
    .all(target ?? null, target ?? null) as { id: string }[];
  for (const { id } of rows) {
    const b = getBridge(db, id);
    if (
      !b ||
      id.trim().length === 0 ||
      id.includes('\0') ||
      !Number.isSafeInteger(b.revision) ||
      b.revision < 0
    )
      throw Error('invalid bridge revision');
    if (b.status === null || b.status === 'deprecated') {
      if (
        b.sourceOrthographyId === b.targetOrthographyId ||
        endpoint(db, b.sourceOrthographyId).language_id !==
          endpoint(db, b.targetOrthographyId).language_id
      )
        throw Error('invalid legacy bridge');
    }
  }
}
export function planBridge(db: Db, input: BridgeCreate, update?: BridgeUpdate) {
  const existing = update ? getBridge(db, update.id) : null;
  if (
    update &&
    (!existing ||
      existing.revision !== update.expectedRevision ||
      existing.sourceOrthographyId !== input.sourceOrthographyId ||
      existing.engine !== 'table-map' ||
      existing.status === null ||
      existing.status === 'deprecated')
  )
    throw Error('bridge revision conflict');
  const { rules, sampleCases } = validate(
    db,
    { ...input, sampleCases: input.sampleCases ?? [] },
    input,
  );

  return { existing, rules, sampleCases };
}
function persist(db: Db, input: BridgeCreate, update?: BridgeUpdate, afterWrite?: () => void) {
  return db.transaction(() => {
    const id = update?.id ?? randomUUID();
    const { existing, rules, sampleCases } = planBridge(db, input, update);
    const encoded = JSON.stringify(rules),
      samples = JSON.stringify(sampleCases),
      now = new Date().toISOString();
    if (existing) {
      const filled =
        (input.status === 'active' ||
          input.fieldValues !== undefined ||
          input.definitionRevisions !== undefined) &&
        fillBridgeRequirements(db, id, input.fieldValues ?? {}, input.definitionRevisions ?? []);
      if (
        !filled &&
        existing.targetOrthographyId === input.targetOrthographyId &&
        existing.status === input.status &&
        encoded === JSON.stringify(existing.rules) &&
        samples === JSON.stringify(existing.sampleCases)
      )
        return existing;
      db.prepare(
        'UPDATE orthography_bridges SET rules_json=?,sample_cases_json=?,target_orthography_id=?,status=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?',
      ).run(encoded, samples, input.targetOrthographyId, input.status, now, id, existing.revision);
    } else {
      const required = listDefinitions(db).filter(
        (d) => d.targetType === 'orthography-bridge' && d.required,
      );
      const basis = input.definitionRevisions ?? [];
      if (required.some((d) => !Object.hasOwn(input.fieldValues ?? {}, d.id)))
        throw Error('orthography-bridge is missing a required field');
      if (
        required.length !== Object.keys(input.fieldValues ?? {}).length ||
        required.length !== basis.length ||
        required.some(
          (d) => !basis.some((b) => b.definitionId === d.id && b.revision === d.revision),
        )
      )
        throw Error('bridge field revision conflict');
      db.prepare(
        `INSERT INTO orthography_bridges(id,source_orthography_id,target_orthography_id,engine,rules_json,sample_cases_json,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)`,
      ).run(
        id,
        input.sourceOrthographyId,
        input.targetOrthographyId,
        input.engine,
        encoded,
        samples,
        input.status,
        now,
        now,
      );
      writeRequiredFieldValues(db, 'orthography-bridge', id, input.fieldValues);
    }
    afterWrite?.();
    const stored = getBridge(db, id);
    if (
      !stored ||
      stored.revision !== (existing ? existing.revision + 1 : 0) ||
      stored.sourceOrthographyId !== input.sourceOrthographyId ||
      stored.targetOrthographyId !== input.targetOrthographyId ||
      stored.status !== input.status ||
      JSON.stringify(stored.rules) !== encoded ||
      JSON.stringify(stored.sampleCases) !== samples
    )
      throw Error('bridge update readback failed');
    return stored;
  })();
}
export function createBridge(db: Db, input: BridgeCreate) {
  return persist(db, input);
}
export function updateBridge(db: Db, input: BridgeUpdate, afterWrite?: () => void) {
  return persist(db, input, input, afterWrite);
}
