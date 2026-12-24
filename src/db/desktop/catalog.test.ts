import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createOrthography,
  ensureProjectLanguage,
  listBridges,
  listOrthographies,
  listProjectLanguages,
  updateBridge,
  updateOrthography,
  updateProjectLanguage,
} from './catalog';
import { createDefinition, listDefinitions, setFieldValue } from './customFields';
import { registrationSnapshot, replayCatalog } from './catalogHistory';
import { callDesktopSession } from './desktopCall';
import { openProject } from './openProject';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';

const roots: string[] = [];

function folder(): string {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-catalog-'));
  roots.push(root);
  writeFileSync(join(root, 'a.wav'), '');
  return root;
}

afterEach(() => {
  resetDesktopSessions();
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots.length = 0;
});

describe('project catalog', () => {
  it('requires a choice for normalized ISO, prefers exact Glottocode, and rejects a bad bridge', () => {
    const dir = folder();
    const session = openDesktopSession(dir, [dir]);
    const first = language(session.sessionId, {
      name: { zh: '示例', en: 'Example' },
      sourceType: 'built-in-reviewed',
      iso6393: 'eng',
      aliases: [{ alias: 'Example Language', aliasType: 'display' }],
    });
    expect(() =>
      language(session.sessionId, {
        name: { en: 'Other' },
        sourceType: 'built-in-reviewed',
        iso6393: 'ENG',
      }),
    ).toThrow('language choice required');
    expect(languageById(session.sessionId, first.id)).toMatchObject({
      name: { zh: '示例', en: 'Example' },
      history: ['create'],
    });

    const glottocodeOnly = language(session.sessionId, {
      name: { zh: '仅代码', en: 'Code only' },
      sourceType: 'user-custom',
      glottocode: 'demo1234',
    });
    expect(glottocodeOnly.iso6393).toBeNull();

    enroll(session.sessionId, first.id);
    const orthography = callDesktopSession(session.sessionId, 'orthographies.create', {
      languageId: first.id,
      name: { en: 'Latin' },
      scriptTag: 'Latn',
      sourceType: 'built-in-reviewed',
    }) as { id: string };
    const other = callDesktopSession(session.sessionId, 'orthographies.create', {
      languageId: first.id,
      name: { en: 'Other script' },
      scriptTag: 'Cyrl',
      sourceType: 'built-in-generated',
    }) as { id: string };
    const bridge = callDesktopSession(session.sessionId, 'bridges.create', {
      sourceOrthographyId: orthography.id,
      targetOrthographyId: other.id,
      engine: 'table-map',
      sourceRevision: 0,
      targetRevision: 0,
      status: 'draft',
      rules: { mappings: [{ from: 'a', to: 'b' }] },

      sampleCases: [{ input: 'a', expectedOutput: 'b' }],
    }) as { id: string; sampleCases: { input: string }[] };
    expect(bridge.sampleCases).toEqual([{ input: 'a', expectedOutput: 'b' }]);
    expect(() =>
      callDesktopSession(session.sessionId, 'bridges.create', {
        sourceOrthographyId: orthography.id,
        targetOrthographyId: other.id,
        engine: 'table-map',
        sourceRevision: 0,
        targetRevision: 0,
        status: 'draft',
        rules: [],
      }),
    ).toThrow('bridge rules must be an object');
    expect(() =>
      language(session.sessionId, {
        name: { en: 'Empty' },
        sourceType: 'user-custom',
        iso6393: '',
      }),
    ).toThrow('iso6393 is empty');
    expect(() =>
      language(session.sessionId, {
        name: { en: 'Bad' },
        sourceType: 'user-custom',
        iso6393: 'english',
      }),
    ).toThrow('iso6393 is invalid');
    expect(
      language(session.sessionId, {
        name: { en: 'Conflict' },
        sourceType: 'user-custom',
        iso6393: 'eng',
        glottocode: 'demo1234',
      }),
    ).toEqual(glottocodeOnly);

    const media = callDesktopSession(session.sessionId, 'media.create', {
      relpath: 'a.wav',
      sha256: 'aa',
      duration: 1,
    }) as { id: string };
    const manuscript = callDesktopSession(session.sessionId, 'manuscripts.create', {
      title: { und: 'Clip' },
      mediaId: media.id,
    }) as { id: string };
    expect(() =>
      callDesktopSession(session.sessionId, 'layers.create', {
        manuscriptId: manuscript.id,
        key: 'bad',
        name: { en: 'Bad' },
        tierType: 'time-aligned',
        contentType: 'transcription',
        languageId: 'missing',
      }),
    ).toThrow('language is missing');
    for (const role of ['object', 'working'] as const)
      requireDesktopSession(session.sessionId)
        .db.prepare(
          'INSERT OR IGNORE INTO project_languages(project_id,language_id,role,sort_order) SELECT id,?,?,1 FROM project',
        )
        .run(first.id, role);
    const layer = callDesktopSession(session.sessionId, 'layers.create', {
      manuscriptId: manuscript.id,
      key: 'tx',
      name: { en: 'Transcription' },
      tierType: 'time-aligned',
      contentType: 'transcription',
      languageId: first.id,
      orthographyId: orthography.id,
    }) as { languageId: string; orthographyId: string };

    resetDesktopSessions();
    const reopened = openDesktopSession(dir, [dir]);
    expect(languageById(reopened.sessionId, first.id)).toMatchObject({
      name: { zh: '示例', en: 'Example' },
      names: [
        { locale: 'zh', value: '示例', isPreferred: true },
        { locale: 'en', value: 'Example', isPreferred: false },
      ],
      aliases: [{ alias: 'Example Language', normalizedAlias: 'example language' }],
    });
    expect(languageById(reopened.sessionId, glottocodeOnly.id).glottocode).toBe('demo1234');
    const layers = callDesktopSession(reopened.sessionId, 'layers.list', {
      manuscriptId: manuscript.id,
    }) as { languageId: string; orthographyId: string }[];
    expect(layers).toEqual([
      expect.objectContaining({ languageId: layer.languageId, orthographyId: layer.orthographyId }),
    ]);
    expect(callDesktopSession(reopened.sessionId, 'bridges.get', { id: bridge.id })).toMatchObject({
      rules: { mappings: [{ from: 'a', to: 'b' }] },
      sampleInput: null,
      sampleOutput: null,
      sampleCases: [{ input: 'a', expectedOutput: 'b' }],
    });
  });

  it('does not keep a language when the following history write fails', () => {
    const dir = folder();
    const project = openProject(dir);
    expect(() => failHistory(project.db)).toThrow('history failed');
    const count = project.db.prepare('SELECT count(*) AS n FROM languages').get() as { n: number };
    expect(count.n).toBe(0);
    project.close();
  });
});

describe('catalog list and edit', () => {
  it('lists languages and edits one name without dropping the other locale', () => {
    const dir = folder();
    const session = openDesktopSession(dir, [dir]);
    const created = language(session.sessionId, {
      name: { zh: '示例', en: 'Example' },
      sourceType: 'user-custom',
      iso6393: 'eng',
    });
    expect(callDesktopSession(session.sessionId, 'catalog.listLanguages', {})).toEqual([
      expect.objectContaining({ id: created.id, name: { zh: '示例', en: 'Example' } }),
    ]);
    const db = requireDesktopSession(session.sessionId).db;
    expect(() =>
      updateProjectLanguage(db, { id: created.id, locale: 'zh', value: '木雅' }, () => {
        throw new Error('injected');
      }),
    ).toThrow('injected');
    expect(languageById(session.sessionId, created.id).name).toEqual({ zh: '示例', en: 'Example' });
    expect(languageById(session.sessionId, created.id).history).toEqual(['create']);

    const updated = callDesktopSession(session.sessionId, 'catalog.updateLanguage', {
      id: created.id,
      locale: 'zh',
      value: '木雅',
    }) as { name: Record<string, string>; history: string[] };
    expect(updated.name).toEqual({ zh: '木雅', en: 'Example' });
    expect(updated.history).toContain('update');
    callDesktopSession(session.sessionId, 'reopen', {});
    expect(languageById(session.sessionId, created.id).name.zh).toBe('木雅');
    expect(() =>
      callDesktopSession(session.sessionId, 'catalog.updateLanguage', {
        id: 'missing',
        locale: 'zh',
        value: '木雅',
      }),
    ).toThrow('language is missing');
  });

  it.each(['one', 'many'] as const)(
    'protects %s orthography defaults after reopen',
    (cardinality) => {
      const dir = folder();
      const { sessionId } = openDesktopSession(dir, [dir]);
      const languageId = language(sessionId, {
        name: { en: 'Example' },
        sourceType: 'user-custom',
        iso6393: 'eng',
      }).id;
      const db = requireDesktopSession(sessionId).db;
      const create = (name: string) =>
        createOrthography(db, {
          languageId,
          name: { en: name },
          scriptTag: 'Latn',
          sourceType: 'user-custom',
        });
      const scheme = create('Default');
      const free = create('Unused');
      const registration = registrationSnapshot(db, 'orthography', scheme.id);
      const ref = { targetType: 'orthography', targetId: scheme.id };
      const defaultValue = cardinality === 'many' ? [ref] : ref;
      const field = createDefinition(db, {
        targetType: 'manuscript',
        fieldType: 'ref',
        targetTypes: ['orthography'],
        name: { en: 'Spelling' },
        cardinality,
        defaultValue,
      });
      callDesktopSession(sessionId, 'reopen', {});
      const reopened = requireDesktopSession(sessionId).db;
      const list = () => listOrthographies(reopened, languageId);
      const remove = (entry: typeof scheme) =>
        callDesktopSession(sessionId, 'orthographies.update', {
          id: entry.id,
          scriptTag: entry.scriptTag,
          expectedRevision: entry.revision,
          remove: true,
        });
      expect(list().find((entry) => entry.id === scheme.id)?.references).toEqual([
        'schemeReference',
      ]);
      expect(() => remove(scheme)).toThrow('scheme in use or stale');
      expect(() => replayCatalog(reopened, registration, false)).toThrow('scheme in use or stale');
      remove(free);
      callDesktopSession(sessionId, 'reopen', {});
      const stored = requireDesktopSession(sessionId).db;
      expect(listOrthographies(stored, languageId).map((entry) => entry.id)).toEqual([scheme.id]);
      expect(listDefinitions(stored).find((entry) => entry.id === field.id)?.defaultValue).toEqual(
        defaultValue,
      );
    },
  );

  it.each(['lexeme', 'lexeme-sense'] as const)(
    'protects %s inline orthography references',
    (targetType) => {
      const dir = folder();
      const { sessionId } = openDesktopSession(dir, [dir]);
      const languageId = language(sessionId, {
        name: { en: 'Example' },
        sourceType: 'user-custom',
        iso6393: 'eng',
      }).id;
      const db = requireDesktopSession(sessionId).db;
      const scheme = createOrthography(db, {
        languageId,
        name: { en: 'Spelling' },
        scriptTag: 'Latn',
        sourceType: 'user-custom',
      });
      db.exec(`INSERT INTO lexemes (id,kind,entry_json,created_at,updated_at)
      VALUES ('word','entry','{"senses":[{"id":"sense"}]}','t','t')`);
      const field = createDefinition(db, {
        targetType,
        name: { en: 'Scheme' },
        fieldType: 'ref',
        targetTypes: ['orthography'],
        cardinality: 'one',
      });
      setFieldValue(db, {
        definitionId: field.id,
        targetType,
        expectedRevision: field.revision,
        ...(targetType === 'lexeme'
          ? { targetId: 'word' }
          : { targetId: 'sense', lexemeId: 'word' }),
        value: { targetType: 'orthography', targetId: scheme.id },
      });
      callDesktopSession(sessionId, 'reopen', {});
      const stored = requireDesktopSession(sessionId).db;
      expect(listOrthographies(stored, languageId)[0]?.references).toEqual(['schemeReference']);
      expect(() =>
        updateOrthography(stored, {
          id: scheme.id,
          scriptTag: scheme.scriptTag,
          expectedRevision: scheme.revision!,
          remove: true,
        }),
      ).toThrow('scheme in use or stale');
    },
  );

  it('lists orthographies for one language and edits the script', () => {
    const dir = folder();
    const session = openDesktopSession(dir, [dir]);
    const created = language(session.sessionId, {
      name: { zh: '示例' },
      sourceType: 'user-custom',
      iso6393: 'eng',
    });
    enroll(session.sessionId, created.id);
    const orthography = callDesktopSession(session.sessionId, 'orthographies.create', {
      languageId: created.id,
      name: { en: 'Latin' },
      scriptTag: 'Latn',
      sourceType: 'user-custom',
    }) as { id: string };
    expect(
      callDesktopSession(session.sessionId, 'orthographies.list', { languageId: created.id }),
    ).toEqual([
      expect.objectContaining({ id: orthography.id, scriptTag: 'Latn', name: { en: 'Latin' } }),
    ]);
    const db = requireDesktopSession(session.sessionId).db;
    expect(() =>
      updateOrthography(db, { id: orthography.id, scriptTag: 'Cyrl' }, () => {
        throw new Error('injected');
      }),
    ).toThrow('injected');
    expect((listOrthographies(db, created.id)[0] ?? { scriptTag: '' }).scriptTag).toBe('Latn');
    expect(
      callDesktopSession(session.sessionId, 'orthographies.update', {
        id: orthography.id,
        scriptTag: 'Cyrl',
      }),
    ).toMatchObject({ scriptTag: 'Cyrl', name: { en: 'Latin' } });
    expect(() =>
      callDesktopSession(session.sessionId, 'orthographies.list', { languageId: 'missing' }),
    ).toThrow('language is missing');
  });

  it('creates orthographies only inside the project directory and reopens without a rejected row', () => {
    const dir = folder();
    const session = openDesktopSession(dir, [dir]);
    const root = language(session.sessionId, {
      name: { zh: '根' },
      sourceType: 'user-custom',
      iso6393: 'eng',
    });
    const dialect = language(session.sessionId, {
      name: { zh: '方言' },
      sourceType: 'user-custom',
      glottocode: 'dial1234',
    });
    const outside = language(session.sessionId, {
      name: { zh: '目录外' },
      sourceType: 'user-custom',
      iso6393: 'fra',
    });
    const db = requireDesktopSession(session.sessionId).db;
    db.prepare("UPDATE languages SET parent_id=?, variety_kind='dialect' WHERE id=?").run(
      root.id,
      dialect.id,
    );
    enroll(session.sessionId, root.id);
    const create = (languageId: string, name: string) =>
      callDesktopSession(session.sessionId, 'orthographies.create', {
        languageId,
        name: { en: name },
        scriptTag: 'Latn',
        sourceType: 'user-custom',
        operationId: 'create-' + name,
      }) as { id: string };
    expect(() => create(outside.id, 'Outside')).toThrow(
      'language is outside the project directory',
    );
    expect(() => create('missing', 'Missing')).toThrow('language is missing');
    const registered = create(dialect.id, 'Dialect');
    resetDesktopSessions();
    const reopened = openDesktopSession(dir, [dir]);
    const list = (languageId: string) =>
      (
        callDesktopSession(reopened.sessionId, 'orthographies.list', { languageId }) as {
          id: string;
        }[]
      ).map((row) => row.id);
    expect(list(outside.id)).toEqual([]);
    expect(list(dialect.id)).toEqual([registered.id]);
  });

  it('lists bridges and edits the rules', () => {
    const dir = folder();
    const session = openDesktopSession(dir, [dir]);
    const created = language(session.sessionId, {
      name: { zh: '示例' },
      sourceType: 'user-custom',
      iso6393: 'eng',
    });
    enroll(session.sessionId, created.id);
    const source = callDesktopSession(session.sessionId, 'orthographies.create', {
      languageId: created.id,
      name: { en: 'Latin' },
      scriptTag: 'Latn',
      sourceType: 'user-custom',
    }) as { id: string };
    const target = callDesktopSession(session.sessionId, 'orthographies.create', {
      languageId: created.id,
      name: { en: 'Cyrillic' },
      scriptTag: 'Cyrl',
      sourceType: 'user-custom',
    }) as { id: string };
    const bridge = callDesktopSession(session.sessionId, 'bridges.create', {
      sourceOrthographyId: source.id,
      targetOrthographyId: target.id,
      engine: 'table-map',
      sourceRevision: 0,
      targetRevision: 0,
      status: 'draft',
      rules: { mappings: [{ from: 'a', to: 'b' }] },
    }) as { id: string };
    expect(listBridges(requireDesktopSession(session.sessionId).db)).toEqual([
      expect.objectContaining({ id: bridge.id, rules: { mappings: [{ from: 'a', to: 'b' }] } }),
    ]);
    const db = requireDesktopSession(session.sessionId).db;
    expect(() =>
      updateBridge(
        db,
        {
          sourceOrthographyId: source.id,
          targetOrthographyId: target.id,
          expectedRevision: 0,
          engine: 'table-map',
          sourceRevision: 0,
          targetRevision: 0,
          status: 'draft',
          id: bridge.id,
          rules: { mappings: [{ from: 'a', to: 'c' }] },
        },
        () => {
          throw new Error('injected');
        },
      ),
    ).toThrow('injected');
    expect(listBridges(db)[0]?.rules).toEqual({ mappings: [{ from: 'a', to: 'b' }] });
    expect(
      callDesktopSession(session.sessionId, 'bridges.update', {
        sourceOrthographyId: source.id,
        targetOrthographyId: target.id,
        expectedRevision: 0,
        engine: 'table-map',
        sourceRevision: 0,
        targetRevision: 0,
        status: 'draft',
        id: bridge.id,
        rules: { mappings: [{ from: 'a', to: 'c' }] },
      }),
    ).toMatchObject({ rules: { mappings: [{ from: 'a', to: 'c' }] } });
    expect(listProjectLanguages(db)).toHaveLength(1);
    expect(() =>
      callDesktopSession(session.sessionId, 'bridges.update', { id: bridge.id, rules: [] }),
    ).toThrow('bridge rules must be an object');
  });
});

function language(
  sessionId: string,
  input: unknown,
): {
  id: string;
  name: Record<string, string>;
  iso6393: string | null;
  glottocode: string | null;
  history: string[];
  names: { locale: string; value: string; isPreferred: boolean }[];
  aliases: { alias: string; normalizedAlias: string }[];
} {
  return callDesktopSession(sessionId, 'catalog.ensureProjectDefinition', input) as never;
}

/** ADR-0204: `orthographies.create` only accepts project-directory languages. */
function enroll(sessionId: string, languageId: string): void {
  requireDesktopSession(sessionId)
    .db.prepare(
      "INSERT INTO project_languages (project_id,role,language_id,sort_order) SELECT id,'working',?,(SELECT COUNT(*) FROM project_languages WHERE role='working') FROM project",
    )
    .run(languageId);
}

function languageById(sessionId: string, id: string): ReturnType<typeof language> {
  return callDesktopSession(sessionId, 'catalog.getLanguage', { id }) as never;
}

function failHistory(db: ReturnType<typeof openProject>['db']): void {
  db.prepare(
    `CREATE TRIGGER fail_history BEFORE INSERT ON language_catalog_history
     BEGIN SELECT RAISE(ABORT, 'history failed'); END`,
  ).run();
  ensureProjectLanguage(db, {
    name: { en: 'Example' },
    sourceType: 'user-custom',
    iso6393: 'eng',
  });
}

it('registers a code-less custom language with a stable draft id and reads it after reopening', () => {
  const dir = folder();
  const session = openDesktopSession(dir, [dir]);
  const input = {
    id: 'local-karang',
    name: { zh: '卡朗语' },
    sourceType: 'user-custom',
    aliases: [{ alias: 'Karang', aliasType: 'search' }],
  };
  const created = language(session.sessionId, input);
  expect(created).toMatchObject({
    id: input.id,
    iso6393: null,
    glottocode: null,
    sourceType: 'user-custom',
  });
  expect(language(session.sessionId, input)).toEqual(created);
  const separate = language(session.sessionId, { ...input, id: 'local-karang-variant' });
  expect(separate.id).not.toBe(created.id);
  resetDesktopSessions();
  const reopened = openDesktopSession(dir, [dir]);
  expect(languageById(reopened.sessionId, input.id)).toEqual(created);
  expect(callDesktopSession(reopened.sessionId, 'catalog.listLanguages', {})).toHaveLength(2);
});

it('rejects missing or forged code-less identities and malformed external codes without keeping rows', () => {
  const dir = folder();
  const session = openDesktopSession(dir, [dir]);
  const base = { name: { en: 'Local language' }, sourceType: 'user-custom' };
  for (const patch of [
    {},
    { id: '' },
    { id: 'local', sourceType: 'built-in-reviewed' },
    { id: 'local', iso6393: null },
    { id: 'local', iso6393: 'eng' },
    { id: 1 },
  ]) {
    expect(() =>
      callDesktopSession(session.sessionId, 'catalog.ensureProjectDefinition', {
        ...base,
        ...patch,
      }),
    ).toThrow();
  }
  expect(callDesktopSession(session.sessionId, 'catalog.listLanguages', {})).toEqual([]);
});

it('does not reinterpret an existing coded language id as a new code-less language', () => {
  const dir = folder();
  const session = openDesktopSession(dir, [dir]);
  const existing = language(session.sessionId, {
    name: { en: 'English' },
    sourceType: 'built-in-reviewed',
    iso6393: 'eng',
  });
  expect(() =>
    language(session.sessionId, {
      id: existing.id,
      name: { en: 'Local' },
      sourceType: 'user-custom',
    }),
  ).toThrow('language identity conflicts');
  expect(languageById(session.sessionId, existing.id)).toEqual(existing);
});
