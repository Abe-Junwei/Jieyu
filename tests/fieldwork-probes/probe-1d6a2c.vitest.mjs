// Overlay only the new columns and the two replay branches on the earlier candidate.
import base, { schema } from './probe-1d6a2b.vitest.mjs';
const ddl = schema
  .replace(
    'CREATE TABLE orthography_bridges (',
    `CREATE TABLE orthography_bridges (
 revision INTEGER NOT NULL DEFAULT 0 CHECK(typeof(revision)='integer' AND revision BETWEEN 0 AND 9007199254740991),`,
  )
  .replace(
    'CREATE TABLE layers (',
    `CREATE TABLE layers (
 conversion_source_json TEXT CHECK(conversion_source_json IS NULL OR
 (json_valid(conversion_source_json) AND json_type(conversion_source_json)='object')),`,
  );
export default {
  ...base,
  test: { ...base.test, include: ['scripts/probe-1d6a2c-checks.mjs'] },
  plugins: [
    {
      name: 'a2c-only',
      enforce: 'pre',
      transform(code, id) {
        const result = base.plugins[0].transform(code, id);
        if (!result) return;
        const change = (key, to) => {
          if (!result.code.includes(key)) throw Error('missing a2c hook ' + id);
          result.code = result.code.replace(key, () => to);
        };
        if (id.endsWith('/schema.ts')) change(JSON.stringify(schema), JSON.stringify(ddl));
        if (id.endsWith('/sessionEdit.ts')) {
          result.code =
            "import {replay} from '/scripts/probe-1d6a2c-conversion.mjs';\n" + result.code;
          change(
            "if(edit.kind==='probeNode')return replayNode",
            "if(edit.kind==='convert')return replay(db,edit,false); if(edit.kind==='probeNode')return replayNode",
          );
          change(
            "if(edit.kind==='probeNode')return {value:",
            "if(edit.kind==='convert')return {value:replay(db,edit,true),edit}; if(edit.kind==='probeNode')return {value:",
          );
        }
        if (id.endsWith('/projectIntegrity.ts')) {
          result.code =
            "import {checkBridges} from '/scripts/probe-1d6a2c-conversion.mjs';\n" + result.code;
          change('verifyProof(db);', 'verifyProof(db);checkBridges(db);');
        }
        if (id.endsWith('/projectExchangePayload.ts')) {
          result.code =
            "import {validateSource} from '/scripts/probe-1d6a2c-conversion.mjs';\n" + result.code;
          change(
            'const storing = { ...row };',
            `const storing = { ...row };
 if(name==='layers'&&row.conversion_source_json!==null)validateSource(row.conversion_source_json);
 if(name==='orthography_bridges'&&(!Number.isSafeInteger(row.revision)||row.revision<0))throw Error('bridge revision');`,
          );
        }
        return result;
      },
    },
  ],
};
