// Disposable candidate only. Reuse the a1/a2a isolation suite's in-memory transforms.
import { readFileSync } from 'node:fs';
import base from './probe-1d6a2a.vitest.mjs';
import { candidate } from './probe-1d6a2a-language.mjs';
if (process.env.JIEYU_PROBE_CONTROL) throw Error('unset JIEYU_PROBE_CONTROL for a2b');
const plan = readFileSync(
  new URL(
    '../docs/execution/plans/desktop-fieldwork-metadata-constraints-and-probes-2026-12-11.md',
    import.meta.url,
  ),
  'utf8',
);
function section(start, end) {
  const a = plan.indexOf(start),
    b = plan.indexOf(end, a);
  if (a < 0 || b <= a) throw Error('missing SQL ' + start);
  return plan.slice(a, b);
}
const cloud =
  "TEXT NOT NULL DEFAULT 'unknown' CHECK(cloud_processing IN ('unknown','allow','deny'))";
const revision =
  "INTEGER NOT NULL DEFAULT 0 CHECK(typeof(evidence_revision)='integer' AND evidence_revision BETWEEN 0 AND 9007199254740991)";
const sql =
  candidate
    .replace("'granted', 'restricted', 'anonymous'", "'granted', 'refused', 'withdrawn'")
    .replace(
      'CREATE TABLE speakers (',
      `CREATE TABLE speakers (
 anonymous_code TEXT NOT NULL UNIQUE CHECK(length(trim(anonymous_code))>0),consent_date TEXT, consent_method TEXT, consent_note TEXT,evidence_revision ${revision},`,
    )
    .replace(
      'CREATE TABLE manuscripts (',
      `CREATE TABLE manuscripts (
 direct_text INTEGER NOT NULL DEFAULT 0 CHECK(direct_text IN(0,1)), cloud_processing ${cloud}
 CHECK((direct_text=0 AND cloud_processing='unknown') OR (direct_text=1 AND asset_id IS NULL)),`,
    )
    .replace(
      'CREATE TABLE project_assets (',
      `CREATE TABLE project_assets (cloud_processing ${cloud},`,
    )
    .replace(
      'CREATE TABLE fieldwork_metadata (',
      `CREATE TABLE fieldwork_metadata (
 sensitive_categories_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(sensitive_categories_json)),`,
    )
    .replace(
      'NEW.longitude IS NOT OLD.longitude',
      'NEW.longitude IS NOT OLD.longitude OR NEW.sensitive_categories_json IS NOT OLD.sensitive_categories_json',
    ) +
  section('CREATE TABLE fieldwork_terms (', 'CREATE TRIGGER fieldwork_owner_immutable') +
  section(
    'CREATE TRIGGER fieldwork_term_identity_immutable',
    'DROP TRIGGER project_title_nonempty_insert',
  ).replaceAll(
    "SELECT RAISE(ABORT,'fieldwork category is invalid')",
    `SELECT RAISE(ABORT,'asset only') WHERE NEW.manuscript_id IS NOT NULL AND json_array_length(NEW.sensitive_categories_json)>0;
 SELECT RAISE(ABORT,'fieldwork category is invalid')`,
  ) +
  `
 CREATE TABLE fieldwork_project_members(speaker_id TEXT PRIMARY KEY NOT NULL REFERENCES speakers(id));
 CREATE TABLE fieldwork_project_roles(
 speaker_id TEXT NOT NULL REFERENCES fieldwork_project_members(speaker_id),
 role_id TEXT NOT NULL,kind TEXT NOT NULL DEFAULT 'role' CHECK(kind='role'),
 PRIMARY KEY(speaker_id,role_id),FOREIGN KEY(role_id,kind) REFERENCES fieldwork_terms(id,kind));
 CREATE INDEX project_roles_reverse ON fieldwork_project_roles(role_id,speaker_id);
 CREATE TABLE speaker_consent_evidence(
 speaker_id TEXT NOT NULL REFERENCES speakers(id),asset_id TEXT NOT NULL REFERENCES project_assets(id),
 original_sha256 TEXT NOT NULL CHECK(length(original_sha256)=64 AND original_sha256 NOT GLOB '*[^0-9a-f]*'),
 start_ms INTEGER,end_ms INTEGER,PRIMARY KEY(speaker_id,asset_id),
 CHECK((start_ms IS NULL AND end_ms IS NULL) OR (typeof(start_ms)='integer' AND typeof(end_ms)='integer' AND start_ms>=0 AND start_ms<end_ms AND end_ms<=9007199254740991)));
 CREATE INDEX evidence_asset ON speaker_consent_evidence(asset_id);
 CREATE INDEX evidence_original ON speaker_consent_evidence(original_sha256);
 CREATE TRIGGER keep_proof BEFORE UPDATE OF deleted_at ON project_assets WHEN NEW.deleted_at IS NOT NULL
 AND EXISTS(SELECT 1 FROM speaker_consent_evidence WHERE asset_id=OLD.id)
 BEGIN SELECT RAISE(ABORT,'proof in use'); END;
 CREATE TRIGGER keep_code BEFORE UPDATE OF anonymous_code ON speakers WHEN OLD.anonymous_code IS NOT NEW.anonymous_code
 BEGIN SELECT RAISE(ABORT,'immutable code'); END;
 `;
function bumps(table, keys) {
  const proof = table === 'speaker_consent_evidence';
  return ['INSERT', 'DELETE', 'UPDATE']
    .map((op) => {
      const ids = (op === 'INSERT' ? ['NEW'] : op === 'DELETE' ? ['OLD'] : ['OLD', 'NEW'])
        .map((r) => r + (proof ? '.speaker_id' : '.metadata_id'))
        .join(',');
      const when =
        op === 'UPDATE'
          ? 'WHEN ' +
            keys
              .split(' ')
              .map((k) => 'NEW.' + k + ' IS NOT OLD.' + k)
              .join(' OR ')
          : '';
      const body = table.startsWith('fieldwork_project_')
        ? 'UPDATE project SET metadata_revision=metadata_revision+1;'
        : proof
          ? `UPDATE speakers SET evidence_revision=evidence_revision+1 WHERE id IN (${ids});`
          : [
              ['manuscripts', 'manuscript_id'],
              ['project_assets', 'asset_id'],
            ]
              .map(
                ([t, k]) =>
                  `UPDATE ${t} SET metadata_revision=metadata_revision+1 WHERE id IN (SELECT ${k} FROM fieldwork_metadata WHERE id IN (${ids}));`,
              )
              .join('\n');
      return `CREATE TRIGGER bump_${table}_${op} AFTER ${op} ON ${table} ${when} BEGIN ${body} END;`;
    })
    .join('\n');
}
export const schema =
  sql +
  bumps('fieldwork_project_members', 'speaker_id') +
  bumps('fieldwork_project_roles', 'speaker_id role_id') +
  bumps('fieldwork_term_links', 'metadata_id term_id kind') +
  bumps('fieldwork_participants', 'metadata_id speaker_id') +
  bumps('fieldwork_participant_roles', 'metadata_id speaker_id role_id') +
  bumps('speaker_consent_evidence', 'speaker_id asset_id original_sha256 start_ms end_ms');
export default {
  ...base,
  test: { ...base.test, include: ['scripts/probe-1d6a2b-checks.mjs'] },
  plugins: [
    {
      name: 'a2b-only',
      enforce: 'pre',
      transform(code, id) {
        if (id.endsWith('/probe-1d6a2a-adapter.mjs')) {
          const needle = '  t.speakers = t.speakers.filter';
          if (!code.includes(needle)) throw Error('missing speaker closure hook');
          return {
            code:
              "import {restrictRoster} from './probe-1d6a2b-policy.mjs';\n" +
              code.replace(needle, 'restrictRoster(t,people);' + needle),
            map: null,
          };
        }
        const result = base.plugins[0].transform(code, id);
        if (id.endsWith('/sessionHistory.ts')) {
          const needle = "if (edit.kind === 'detachMedia' && edit.undo.assetId === assetId)";
          if (!code.includes(needle)) throw Error('missing hold hook');
          return {
            code: code.replace(
              needle,
              "if(edit.kind==='proofUnlink' && edit.undo.asset_id===assetId)return true; " + needle,
            ),
            map: null,
          };
        }
        if (!result) return;
        const change = (needle, sub) => {
          if (!result.code.includes(needle)) throw Error('candidate hook missing: ' + needle);
          result.code = result.code.replace(needle, () => sub);
        };
        if (id.endsWith('/schema.ts')) change(JSON.stringify(candidate), JSON.stringify(schema));
        if (id.endsWith('/sessionEdit.ts')) {
          result.code =
            "import { replayProof } from '/scripts/probe-1d6a2b-policy.mjs';\n" + result.code;
          change(
            "if(edit.kind==='probeNode')return replayNode",
            "if(edit.kind==='proofUnlink')return replayProof(db,edit,false); if(edit.kind==='probeNode')return replayNode",
          );
          change(
            "if(edit.kind==='probeNode')return {value:",
            "if(edit.kind==='proofUnlink')return {value:replayProof(db,edit,true),edit}; if(edit.kind==='probeNode')return {value:",
          );
          change(
            "if (file.kind === 'media') {",
            "if(frame.edit.kind==='proofUnlink'&&file.kind==='media'&&frame.edit.undo.baseline.id===file.id)return true; if (file.kind === 'media') {",
          );
        }
        if (id.endsWith('/projectExchangePayload.ts')) {
          change(
            "if(name==='manuscripts'||name==='project_assets')",
            "if(name==='project'||name==='manuscripts'||name==='project_assets')",
          );
          change(
            "for(const name of ['manuscripts','project_assets'])",
            "for(const name of ['project','manuscripts','project_assets'])",
          );
          change(
            'const storing = { ...row };',
            `const storing = { ...row };
 if(name==='manuscripts'&&![0,1].includes(row.direct_text))throw Error('invalid direct flag');
 if(name==='project_assets'&&![0,1].includes(row.sharing_allowed))throw Error('invalid sharing flag');
 if(name==='speakers'&&(typeof row.anonymous_code!=='string'||!row.anonymous_code.trim()||row.anonymous_code.includes('\\0')))throw Error('invalid code');
 if(name==='speaker_consent_evidence'&&[row.start_ms,row.end_ms].some(x=>x!==null&&!Number.isSafeInteger(x)))throw Error('invalid raw bounds');
 if(name==='speakers'){if(!Number.isSafeInteger(row.evidence_revision)||row.evidence_revision<0)throw Error('invalid proof revision');storing.evidence_revision=0;}`,
          );
          change(
            'for (const item of deferred) {',
            `for(const row of tables.speakers) db.prepare('UPDATE speakers SET evidence_revision=? WHERE id=?').run(row.evidence_revision,row.id);
 for (const item of deferred) {`,
          );
        }
        if (id.endsWith('/projectIntegrity.ts')) {
          result.code =
            "import {verifyProof} from '/scripts/probe-1d6a2b-policy.mjs';\n" + result.code;
          change('validate(db);', 'validate(db);verifyProof(db);');
        }
        if (id.endsWith('/projectExchange.ts')) {
          result.code =
            "import {checkProofMedia} from '/scripts/probe-1d6a2b-policy.mjs';\n" + result.code;
          change(
            'if (parsed.kind !== expected)',
            'checkProofMedia(parsed); if (parsed.kind !== expected)',
          );
          change(
            "if (parsed.kind !== 'jym') return false;",
            "if (parsed.kind !== 'jym') return false; checkProofMedia(parsed);",
          );
          change(
            'const manifest = {',
            'if(media)checkProofMedia({kind,tables,media,attachments,sources}); const manifest = {',
          );
          change(
            "new Set(['fieldwork_metadata',",
            "new Set(['fieldwork_participants','fieldwork_participant_roles','fieldwork_terms','fieldwork_term_links','fieldwork_metadata',",
          );
          change(
            '...(tables.layer_lane_locks ?? [])',
            '...(tables.layer_lane_locks ?? []),...tables.fieldwork_participants,...tables.fieldwork_participant_roles',
          );
          // Export only to the probe so policy runs before compression and media reads.
          result.code += '\nexport {videoManuscriptTables,pack,readMediaFiles};';
          change(
            "name: 'S' + ids.size,",
            "name: 'S' + ids.size, anonymous_code:'S'+ids.size, consent_date:null, consent_method:null, consent_note:null, evidence_revision:0,",
          );
        }
        return result;
      },
    },
  ],
};
