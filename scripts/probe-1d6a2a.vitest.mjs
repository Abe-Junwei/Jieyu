// Node 24: npx vitest run --config scripts/probe-1d6a2a.vitest.mjs --configLoader native
// Only this explicit test suite sees the proposed schema and adapters, in memory.
import { candidate } from './probe-1d6a2a-language.mjs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const helper = '/scripts/probe-1d6a2a-adapter.mjs';
export default {
  test: {
    include: ['scripts/probe-1d6a2a-roundtrip.mjs'],
    environment: 'node',
    testTimeout: 30000,
  },
  resolve: {
    alias: process.env.JIEYU_PROBE_SQLITE
      ? { 'better-sqlite3': require.resolve(process.env.JIEYU_PROBE_SQLITE) }
      : {},
  },
  plugins: [
    {
      name: 'isolated-fieldwork',
      enforce: 'pre',
      transform(code, id) {
        if (!id.includes('/src/db/desktop/')) return;
        const change = (pattern, replacement) => {
          const updated = code.replace(pattern, () => replacement);
          if (updated === code) throw Error('probe baseline changed: ' + id);
          code = updated;
        };
        if (id.endsWith('/schema.ts')) {
          change(
            /export const DESKTOP_PROJECT_SCHEMA_SQL = [\s\S]+$/,
            'export const DESKTOP_PROJECT_SCHEMA_SQL = ' + JSON.stringify(candidate) + ';',
          );
        } else if (id.endsWith('/projectIntegrity.ts')) {
          change(
            /  if \(\s+db\s+\.prepare\(\s+`\s+SELECT 1 FROM project_languages, json_each[\s\S]+?assertLayerVarietyReferences\(db\);/,
            '  validate(db);',
          );
          code = "import { validate } from '/scripts/probe-1d6a2a-contract.mjs';\n" + code;
        } else if (id.endsWith('/projectExchangePayload.ts')) {
          if (process.env.JIEYU_PROBE_CONTROL === 'revision') return;
          code = "import {checkStored} from '/scripts/probe-1d6a2a-capture.mjs';\n" + code;
          change(
            'const storing = { ...row };',
            `const storing = { ...row };
 if(name==='fieldwork_metadata')checkStored(row.capture_period_json);
 if(name==='manuscripts'||name==='project_assets') {
 if(!Number.isSafeInteger(row.metadata_revision)||row.metadata_revision<0)throw Error('bad revision');
 storing.metadata_revision=0;
 }`,
          );
          change(
            'for (const item of deferred) {',
            `for(const name of ['manuscripts','project_assets']){
 const restore=db.prepare('UPDATE '+name+' SET metadata_revision=? WHERE id=?');
 for(const row of tables[name])restore.run(row.metadata_revision,row.id);
 }
 for (const item of deferred) {`,
          );
        } else if (id.endsWith('/projectExchange.ts')) {
          if (process.env.JIEYU_PROBE_CONTROL === 'video') return;
          change(
            'const VIDEO_MANUSCRIPT_TABLES = new Set([',
            "const VIDEO_MANUSCRIPT_TABLES = new Set(['fieldwork_metadata','fieldwork_asset_languages','unit_text_language_ranges','unit_text_language_evidence',",
          );
          change(
            "['manuscript', 'layer', 'unit', 'media'].includes",
            "['manuscript', 'layer', 'unit', 'media','orthography','orthography-bridge'].includes",
          );
          change('return filtered;', 'return restrict(filtered,scope);');
          code = "import {restrict} from '" + helper + "';\n" + code;
        } else if (id.endsWith('/sessionEdit.ts')) {
          change(
            'export function applyUndo(db: SqliteDatabase, edit: SessionEdit): SessionEditResult {',
            `export function applyUndo(db: SqliteDatabase, edit: SessionEdit): SessionEditResult {
 if(edit.kind==='probeNode')return replayNode(db,edit,false);`,
          );
          change(
            '): { value: SessionEditResult; edit: SessionEdit } {',
            `): { value: SessionEditResult; edit: SessionEdit } {
 if(edit.kind==='probeNode')return {value:replayNode(db,edit,true),edit};`,
          );
          code = "import {replayNode} from '" + helper + "';\n" + code;
        } else return;
        return { code, map: null };
      },
    },
  ],
};
