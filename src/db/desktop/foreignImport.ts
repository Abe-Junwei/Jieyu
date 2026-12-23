import { recordImportedObject } from './importResultIds';
import { captureManuscriptCreation } from './manuscriptCreationHistory';
import { rememberHistoryFrame, manuscriptScope } from './sessionHistory';
import { rememberAssetChange } from './projectAssetHistory';
import { rememberLiftImport } from './liftHistory';
import { registerMediaAsset, registerSourceAsset } from './projectAssets';
import { assertAssetFileReady } from './projectAssetReferences';
import {
  prepareAnnotationImport,
  type AnnotationImportFields,
  type PreparedAnnotationImport,
} from './annotationImportConfiguration';
import { insertManuscriptLanguages } from './projectLanguages';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { ensureImportLanguageCatalog } from '../../desktop/importLanguageCatalog';
import { importFromEaf } from '../../services/eaf/eafImport';
import { importFromFlextext } from '../../services/FlexService';
import { importFromTextGrid } from '../../services/TextGridService';
import { importFromToolbox } from '../../services/ToolboxService';
import { ensureDomParser } from '../../utils/ensureDomParser';
import { parseLiftXml } from '../../utils/lexiconLiftParse';
import { readAnalysisMaterial } from './analysisCandidates';
import { writeGraph } from './analysisRestore';
import { publishAttachment } from './attachments';
import { managedAssetPath, publishManagedBytes } from './projectAssetFiles';
import { listDefinitions } from './customFields';
import { createLayer } from './layers';
import { saveLexemeEntry } from './lexicon';
import { createMedia } from './media';
import { createManuscript } from './manuscripts';
import { openProject } from './openProject';
import {
  bindPeople,
  previewPeople,
  sourcePeople,
  type ImportPeople,
} from './annotationParticipants';
import { createUnit } from './units';
import { secToMs } from './timeMs';

const ROLE_WORD = {
  转写: 'transcription',
  译文: 'translation',
  备注: 'note',
  排除: 'exclude',
} as const;

type Role = (typeof ROLE_WORD)[keyof typeof ROLE_WORD];
type ProjectedRole = 'transcription' | 'translation' | 'note';

export type Word = {
  form: string;
  gloss?: Record<string, string>;
  pos?: string;
  morphemes?: Word[];
};

type Interval = {
  start: number;
  end: number;
  text: string;
  speaker?: string;
  participant?: string;
  words?: Word[];
};

type Tier = {
  name: string;
  fileRole?: Role | undefined;
  intervals: Interval[];
};

type SourceFile = { relpath: string; sha256: string; format: string };

export interface ImportNotice {
  name: string;
  reason: string;
}

export interface ImportResult {
  written: number;
  unprojected: ImportNotice[];
}

type Sqlite = ReturnType<typeof openProject>['db'];

const EXTENSIONS = new Set(['.eaf', '.flextext', '.textgrid', '.toolbox', '.lift']);
type FileInput = { file: string; roles?: string; grantId?: string };
function decodeFile(input: FileInput) {
  const extension = path.extname(input.file).toLowerCase();
  if (!EXTENSIONS.has(extension)) throw new Error('import extension is unsupported');
  // XML formats need DOMParser; TextGrid/Toolbox must not be blocked by it (#452).
  if (extension === '.eaf' || extension === '.flextext' || extension === '.lift') {
    ensureDomParser();
  }
  const bytes = readFileSync(input.file);
  const beside = path.join(path.dirname(input.file), 'roles.txt');
  const rolesFile = input.roles ?? (existsSync(beside) ? beside : undefined);
  const roles = rolesFile === undefined ? undefined : readRoleList(readFileSync(rolesFile, 'utf8'));
  const text = bytes.toString('utf8');
  if (extension === '.lift') return { bytes, text, parsed: null, roles };
  const parsed =
    extension === '.eaf'
      ? eafTiers(text, input.file)
      : extension === '.flextext'
        ? flexTiers(text, input.file)
        : extension === '.textgrid'
          ? textGridTiers(text, input.file)
          : toolboxTiers(text, input.file);
  assertRoleConflicts(parsed.tiers, roles);
  return { bytes, text, parsed, roles };
}
export function previewForeignFile(input: FileInput & { db: Sqlite }) {
  const { bytes, parsed, roles } = decodeFile(input);
  if (!parsed) throw Error('annotation file required');
  const chosen = chooseIntervals(parsed.tiers, roles, []);
  const sources = sourcePeople(chosen);
  const audio =
    chosen.length > 0 ? digestOf(findAudio(path.dirname(input.file), parsed.audio).bytes) : '';
  return previewPeople(input.db, sources, {
    file: digestOf(bytes),
    audio,
    roles: [...(roles ?? [])],
    ...(input.grantId !== undefined ? { grantId: input.grantId } : {}),
  });
}
// Stable input identity for a read-only ticket. The grant remains mandatory at commit.
// Include sidecars actually selected by the same decoder as the import itself.
export function foreignImportSnapshot(input: FileInput) {
  const decoded = decodeFile(input);
  const { bytes, text, parsed, roles } = decoded;
  const dir = path.dirname(input.file);
  const audio =
    parsed && chooseIntervals(parsed.tiers, roles, []).length > 0
      ? tryFindAudio(dir, parsed.audio)
      : undefined;
  const images = new Map<string, string>();
  if (!parsed)
    for (const entries of liftImages(dir, text).values()) {
      for (const image of entries)
        if (!images.has(image.absolute))
          images.set(image.absolute, digestOf(readFileSync(image.absolute)));
    }
  return {
    decoded,
    audio,
    images,
    evidence: {
      file: digestOf(bytes),
      format: path.extname(input.file).toLowerCase(),
      roles: [...(roles ?? [])],
      related: audio ? [digestOf(audio.bytes)] : [...images.values()],
    },
  };
}
type ForeignSnapshot = ReturnType<typeof foreignImportSnapshot>;

export function importForeignFile(
  input: {
    folder: string;
    grantId?: string;
    participants?: ImportPeople;
    file: string;
    roles?: string;
    configuration?: AnnotationImportFields;
    sessionId?: string;
    db?: Sqlite;
  },
  snapshot?: ForeignSnapshot,
): ImportResult {
  if (!EXTENSIONS.has(path.extname(input.file).toLowerCase()))
    throw Error('import extension is unsupported');
  if (!existsSync(path.join(input.folder, 'project.sqlite'))) {
    throw new Error('project library is missing');
  }
  const { bytes, text, parsed, roles } = snapshot?.decoded ?? decodeFile(input);
  if (!parsed) {
    if (input.participants) throw Error('unexpected import participants');
    return importLift(
      input.folder,
      input.file,
      bytes,
      text,
      input.db,
      input.sessionId,
      snapshot?.images,
    );
  }
  return writeAnnotation(
    input.folder,
    path.dirname(input.file),
    input.file,
    bytes,
    parsed,
    roles,
    input.db,
    input.configuration,
    input.sessionId,
    input.grantId,
    input.participants,
    snapshot?.audio,
  );
}

function readRoleList(text: string): Map<string, Role> {
  const roles = new Map<string, Role>();
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    const match = /^(.+?)\s+(转写|译文|备注|排除)$/.exec(trimmed);
    if (match === null) throw new Error('tier role is invalid');
    const name = match[1] ?? '';
    const role = ROLE_WORD[match[2] as keyof typeof ROLE_WORD];
    const previous = roles.get(name);
    if (previous !== undefined && previous !== role) throw new Error('tier role conflicts');
    roles.set(name, role);
  }
  return roles;
}

function assertRoleConflicts(tiers: Tier[], roles: Map<string, Role> | undefined): void {
  for (const tier of tiers) {
    const listed = roles?.get(tier.name);
    if (tier.fileRole !== undefined && listed !== undefined && listed !== tier.fileRole) {
      throw new Error('tier role conflicts');
    }
  }
}

function resolvedRole(tier: Tier, roles: Map<string, Role> | undefined): Role | undefined {
  return tier.fileRole ?? roles?.get(tier.name);
}

function openOrReuse(folder: string, db: Sqlite | undefined): { db: Sqlite; release: () => void } {
  if (db !== undefined) return { db, release: () => undefined };
  const opened = openProject(folder);
  return { db: opened.db, release: () => opened.close('temporary') };
}

function writeAnnotation(
  folder: string,
  sourceDir: string,
  file: string,
  bytes: Buffer,
  parsed: { tiers: Tier[]; audio: string[]; unprojected: ImportNotice[] },
  roles: Map<string, Role> | undefined,
  db?: Sqlite,
  configuration?: AnnotationImportFields,
  sessionId?: string,
  grantId?: string,
  participants?: ImportPeople,
  selectedAudio?: ForeignSnapshot['audio'],
): ImportResult {
  const unprojected = [...parsed.unprojected];
  let release = (): void => undefined;
  try {
    const held = openOrReuse(folder, db);
    release = held.release;
    const configurationFields = prepareAnnotationImport(held.db, configuration);
    const chosen = chooseIntervals(parsed.tiers, roles, unprojected);
    const sources = sourcePeople(chosen);
    if (!participants && sources.length > 0) throw Error('import participants required');
    if (chosen.length === 0 && participants)
      bindPeople(
        held.db,
        previewPeople(held.db, [], {
          file: digestOf(bytes),
          audio: '',
          roles: [...(roles ?? [])],
          ...(grantId !== undefined ? { grantId } : {}),
        }),
        participants,
      );
    // Source-only imports retain their original even when accompanying media is missing.
    // A previewed participant selection must be revalidated before publishing new bytes.
    const fileHash = digestOf(bytes);
    const publish = () =>
      remember(folder, `sources/${fileHash}${path.extname(file).toLowerCase()}`, bytes);
    const published = !participants || chosen.length === 0 ? publish() : undefined;
    let written = 0;
    const registerSource = (source: SourceFile) =>
      registerSourceAsset(held.db, source, path.basename(file), bytes.byteLength);
    const rememberSource = (assetId: string | undefined) => {
      if (sessionId !== undefined && assetId !== undefined)
        rememberAssetChange(held.db, sessionId, null, assetId);
    };
    if (chosen.length > 0) {
      // The established source-only failure records the annotation bytes first.
      // A missing sidecar at snapshot time cannot be substituted afterwards.
      if (selectedAudio === null) throw Error('media file is missing');
      const audio = selectedAudio ?? findAudio(sourceDir, parsed.audio);
      const audioDigest = digestOf(audio.bytes);
      const audioExt = extensionOf(audio.name);
      const relpath = `media/${audioDigest}${audioExt}`;
      const duration = Math.max(
        0,
        ...chosen.flatMap((tier) => tier.intervals.map((row) => row.end)),
      );
      written = held.db.transaction(() => {
        const preview = previewPeople(held.db, sources, {
          file: fileHash,
          audio: audioDigest,
          roles: [...(roles ?? [])],
          ...(grantId !== undefined ? { grantId } : {}),
        });
        if (sources.length > 0 && blocked(held.db, 'unit'))
          throw Error('unit is missing a required field');
        const people = bindPeople(held.db, preview, participants);
        const source = published ?? publish();
        const sourceAsset = registerSource(source);
        const mediaId = readyMedia(
          held.db,
          folder,
          relpath,
          audio.bytes,
          audioDigest,
          duration,
          audio.name,
        );
        if (mediaId === undefined) {
          if (sources.length > 0) throw Error('media is missing a required field');
          for (const tier of chosen) {
            unprojected.push({ name: tier.name, reason: 'media is missing a required field' });
          }
          rememberSource(sourceAsset);
          return 0;
        }
        return writeTiers(
          held.db,
          mediaId,
          source,
          chosen,
          unprojected,
          configurationFields,
          people,
          sessionId,
        );
      })();
    } else {
      held.db.transaction(() => rememberSource(registerSource(published ?? publish())))();
    }
    release();
    release = () => undefined;
    return { written, unprojected };
  } catch (error) {
    release();
    throw error;
  }
}

function chooseIntervals(
  tiers: Tier[],
  roles: Map<string, Role> | undefined,
  unprojected: ImportNotice[],
): Array<Tier & { role: ProjectedRole }> {
  const chosen: Array<Tier & { role: ProjectedRole }> = [];
  for (const tier of tiers) {
    const role = resolvedRole(tier, roles);
    if (role === undefined) {
      unprojected.push({ name: tier.name, reason: 'tier role is missing' });
      continue;
    }
    if (role === 'exclude') {
      unprojected.push({ name: tier.name, reason: 'exclude' });
      continue;
    }
    const intervals: Interval[] = [];
    for (const row of tier.intervals) {
      if (!Number.isFinite(row.start) || !Number.isFinite(row.end) || row.end < row.start) {
        unprojected.push({ name: named(row.text, tier.name), reason: 'import field does not fit' });
        continue;
      }
      intervals.push(row);
    }
    if (intervals.length > 0) chosen.push({ ...tier, role, intervals });
  }
  return chosen;
}

function writeTiers(
  db: Sqlite,
  mediaId: string,
  source: SourceFile,
  tiers: Array<Tier & { role: ProjectedRole }>,
  unprojected: ImportNotice[],
  configuration: PreparedAnnotationImport,
  people: ReturnType<typeof bindPeople>,
  sessionId?: string,
): number {
  const manuscript = createManuscript(db, {
    title: configuration.title,
    mediaId,
    fieldValues: configuration.fieldValues,
  });
  insertManuscriptLanguages(db, manuscript.id, configuration);
  const speakers = people.bindings;
  let written = 0;
  tiers.forEach((tier, index) => {
    const spans = tier.intervals.filter((row) => secToMs(row.start) !== secToMs(row.end));
    const marks = tier.intervals.filter((row) => secToMs(row.start) === secToMs(row.end));
    if (spans.length > 0) {
      written += writeIntervals(db, {
        configuration,
        manuscriptId: manuscript.id,
        key: `tier-${index}`,
        name: tier.name,
        role: tier.role,
        sortOrder: index,
        rows: spans,
        speakers,
        source,
        unprojected,
      });
    }
    if (marks.length > 0) {
      written += writePoints(db, {
        configuration,
        manuscriptId: manuscript.id,
        key: spans.length > 0 ? `tier-${index}-point` : `tier-${index}`,
        name: tier.name,
        role: tier.role,
        sortOrder: spans.length > 0 ? index + 1 : index,
        rows: marks,
        unprojected,
      });
    }
  });
  if (sessionId !== undefined) {
    const project = db.prepare('SELECT id FROM project').get() as { id: string };
    rememberHistoryFrame(
      sessionId,
      {
        kind: 'manuscriptCreate',
        undo: captureManuscriptCreation(db, manuscript.id, true, {
          sessionId,
          ids: people.created,
        }),
      },
      [`project/${project.id}`, manuscriptScope(manuscript.id)],
    );
  }
  return written;
}

function writeIntervals(
  db: Sqlite,
  input: {
    configuration: PreparedAnnotationImport;
    manuscriptId: string;
    key: string;
    name: string;
    role: ProjectedRole;
    sortOrder: number;
    rows: Interval[];
    speakers: Map<string, string>;
    source: SourceFile;
    unprojected: ImportNotice[];
  },
): number {
  const layer = createLayer(db, {
    manuscriptId: input.manuscriptId,
    key: input.key,
    name: { und: input.name },
    tierType: 'time-aligned',
    contentType: input.role,
    sortOrder: input.sortOrder,
    languageId:
      input.role === 'transcription'
        ? input.configuration.objectLanguageId
        : input.configuration.workingLanguageId,
    languages:
      input.role === 'transcription'
        ? input.configuration.objectLanguages
        : input.configuration.workingLanguages,
    fieldValues: input.configuration.layerFieldValues,
  });
  let written = 0;
  for (const row of input.rows) {
    if (blocked(db, 'unit')) {
      input.unprojected.push({
        name: named(row.text, input.name),
        reason: 'unit is missing a required field',
      });
      continue;
    }
    const speakerId =
      row.participant === undefined ? undefined : input.speakers.get(row.participant);
    if (row.speaker !== undefined && row.speaker.length > 0 && speakerId === undefined)
      throw Error('missing import participant');
    const unit = createUnit(db, {
      layerId: layer.id,
      startMs: secToMs(row.start),
      endMs: secToMs(row.end),
      text: row.text,
      ...(speakerId === undefined ? {} : { speakerId }),
    });
    stampUnit(db, unit.id, input.source);
    const stored = db
      .prepare(
        "SELECT u.speaker_id,t.provenance_json,COALESCE(t.body,'') AS body FROM units u LEFT JOIN unit_texts t ON t.unit_id=u.id AND t.layer_id=u.layer_id WHERE u.id=?",
      )
      .get(unit.id) as
      { speaker_id: string | null; body: string; provenance_json: string | null } | undefined;
    if (
      !stored ||
      stored.speaker_id !== (speakerId ?? null) ||
      stored.body !== row.text ||
      (row.text.length > 0 && stored.provenance_json !== JSON.stringify(input.source))
    )
      throw Error('import unit readback failed');
    if (row.words !== undefined && row.words.length > 0) {
      projectWords(db, unit.id, row.text, row.words, input.unprojected);
    }
    written += 1;
  }
  return written;
}

function writePoints(
  db: Sqlite,
  input: {
    configuration: PreparedAnnotationImport;
    manuscriptId: string;
    key: string;
    name: string;
    role: ProjectedRole;
    sortOrder: number;
    rows: Interval[];
    unprojected: ImportNotice[];
  },
): number {
  const layer = createLayer(db, {
    manuscriptId: input.manuscriptId,
    key: input.key,
    name: { und: input.name },
    tierType: 'time-aligned',
    contentType: 'point',
    sortOrder: input.sortOrder,
    fieldValues: input.configuration.layerFieldValues,
  });
  let written = 0;
  const now = new Date().toISOString();
  for (const row of input.rows) {
    const id = randomUUID(),
      time = secToMs(row.start);
    db.prepare(
      `INSERT INTO points (id, layer_id, time_ms, label, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id, layer.id, time, row.text, now, now);
    if (
      db
        .prepare('SELECT 1 FROM points WHERE id=? AND layer_id=? AND time_ms=? AND label=?')
        .get(id, layer.id, time, row.text) === undefined
    )
      throw Error('import point readback failed');
    written += 1;
  }
  return written;
}

function readyMedia(
  db: Sqlite,
  folder: string,
  relpath: string,
  bytes: Buffer,
  digest: string,
  duration: number,
  filename: string,
): string | undefined {
  const absolute = managedAssetPath(folder, relpath, true);
  const row = db
    .prepare('SELECT id, sha256, deleted_at, filename FROM media WHERE relpath = ?')
    .get(relpath) as
    { id: string; sha256: string; deleted_at: string | null; filename: string } | undefined;
  if (row !== undefined) {
    if (!existsSync(absolute)) throw new Error('media file is missing');
    if (row.sha256 !== digest || digestOf(readFileSync(absolute)) !== digest) {
      throw new Error('media hash does not match');
    }
    if (row.deleted_at !== null) throw new Error('media file is missing');
    assertAssetFileReady(db, { kind: 'media', id: row.id });
    registerMediaAsset(db, row.id, row.filename);
    return row.id;
  }
  if (blocked(db, 'media')) return undefined;
  remember(folder, relpath, bytes);
  return createMedia(db, folder, { relpath, sha256: digest, duration, filename }).id;
}

function projectWords(
  db: Sqlite,
  unitId: string,
  text: string,
  words: Word[],
  unprojected: ImportNotice[],
): void {
  const now = new Date().toISOString();
  const nodes: Array<Record<string, unknown>> = [];
  const relations: Array<Record<string, unknown>> = [];
  let tokenIndex = 0;
  for (const word of words) {
    if (word.form.length === 0) {
      unprojected.push({ name: text, reason: 'import field does not fit' });
      continue;
    }
    const tokenId = randomUUID();
    nodes.push(wordNode(tokenId, 'token', word, tokenIndex, now));
    tokenIndex += 1;
    word.morphemes?.forEach((morpheme, index) => {
      if (morpheme.form.length === 0) {
        unprojected.push({ name: word.form, reason: 'import field does not fit' });
        return;
      }
      const morphemeId = randomUUID();
      nodes.push(wordNode(morphemeId, 'morpheme', morpheme, index, now));
      relations.push({
        id: randomUUID(),
        type: 'hasPart',
        sourceId: tokenId,
        targetId: morphemeId,
      });
    });
  }
  if (nodes.length === 0) return;
  const material = readAnalysisMaterial(db, unitId);
  try {
    db.transaction(() => {
      writeGraph(db, material, {
        payloadVersion: 1,
        id: randomUUID(),
        text,
        nodes,
        relations,
      });
    })();
  } catch (error) {
    unprojected.push({
      name: text,
      reason: error instanceof Error ? error.message : 'import field does not fit',
    });
  }
}

function wordNode(
  id: string,
  type: 'token' | 'morpheme',
  word: Word,
  index: number,
  now: string,
): Record<string, unknown> {
  const gloss = word.gloss === undefined ? undefined : stringMap(word.gloss);
  return {
    id,
    type,
    label: word.form.slice(0, 256),
    domain: {
      form: { default: word.form },
      index,
      createdAt: now,
      updatedAt: now,
      ...(gloss === undefined || Object.keys(gloss).length === 0 ? {} : { gloss }),
      ...(word.pos === undefined || word.pos.length === 0 ? {} : { pos: word.pos }),
      provenance: { actorType: 'importer', method: 'import', createdAt: now },
    },
  };
}

function stampUnit(db: Sqlite, unitId: string, source: SourceFile): void {
  db.prepare('UPDATE unit_texts SET provenance_json = ? WHERE unit_id = ?').run(
    JSON.stringify(source),
    unitId,
  );
}

function blocked(db: Sqlite, targetType: string): boolean {
  return listDefinitions(db).some(
    (definition) => definition.required && definition.targetType === targetType,
  );
}

function remember(folder: string, relpath: string, bytes: Buffer): SourceFile {
  const digest = digestOf(bytes);
  // Published content may already have another consumer; rollback only owns private temp files.
  publishManagedBytes(folder, relpath, bytes);
  return { relpath, sha256: digest, format: path.extname(relpath).slice(1) };
}

function named(text: string, fallback: string): string {
  return text.length > 0 ? text : fallback;
}

function extensionOf(name: string): string {
  const ext = path.extname(name).toLowerCase();
  return ext.length > 0 ? ext : '.wav';
}

function digestOf(bytes: Buffer | Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function findAudio(sourceDir: string, names: string[]) {
  const audio = tryFindAudio(sourceDir, names);
  if (!audio) throw Error('media file is missing');
  return audio;
}
function tryFindAudio(sourceDir: string, names: string[]): { name: string; bytes: Buffer } | null {
  for (const name of names) {
    const candidate = path.join(sourceDir, name);
    if (!existsSync(candidate)) continue;
    try {
      if (!statSync(candidate).isFile()) continue;
    } catch {
      continue;
    }
    return { name, bytes: readFileSync(candidate) };
  }
  return null;
}

function sameStemWav(file: string): string {
  return `${path.basename(file, path.extname(file))}.wav`;
}

function storedRole(value: string | undefined): Role | undefined {
  if (value === 'notes') return 'note';
  if (
    value === 'transcription' ||
    value === 'translation' ||
    value === 'note' ||
    value === 'exclude'
  ) {
    return value;
  }
  if (value === undefined) return undefined;
  throw new Error('tier role is invalid');
}

function lossNotices(losses: Array<{ code: string; name?: string }> | undefined): ImportNotice[] {
  return (losses ?? []).map((loss) => ({
    name: loss.name ?? loss.code,
    reason: loss.code,
  }));
}

function asWords(tokens: unknown): Word[] {
  if (!Array.isArray(tokens)) return [];
  return tokens.flatMap((token) => {
    const word = oneWord(token);
    return word === undefined ? [] : [word];
  });
}

function oneWord(token: unknown): Word | undefined {
  if (typeof token !== 'object' || token === null) return undefined;
  const row = token as {
    form?: Record<string, string> | string;
    gloss?: Record<string, string>;
    pos?: string;
    morphemes?: unknown;
  };
  const form = typeof row.form === 'string' ? row.form : row.form?.default;
  if (typeof form !== 'string' || form.length === 0) return undefined;
  const morphemes = asWords(row.morphemes);
  return {
    form,
    ...(row.gloss === undefined ? {} : { gloss: stringMap(row.gloss) }),
    ...(typeof row.pos === 'string' && row.pos.length > 0 ? { pos: row.pos } : {}),
    ...(morphemes.length > 0 ? { morphemes } : {}),
  };
}

function stringMap(value: Record<string, string>): Record<string, string> {
  const map: Record<string, string> = {};
  for (const [key, text] of Object.entries(value)) {
    if (key.length > 0 && typeof text === 'string') map[key] = text;
  }
  return map;
}

function eafTiers(
  xml: string,
  file: string,
): { tiers: Tier[]; audio: string[]; unprojected: ImportNotice[] } {
  ensureImportLanguageCatalog();
  const parsed = importFromEaf(xml);
  const unprojected = lossNotices(parsed.losses);
  for (const media of parsed.secondaryMedia ?? []) {
    unprojected.push({ name: media.filename, reason: 'import field does not fit' });
  }
  if (parsed.unrecognizedTimeUnit === true) {
    unprojected.push({ name: 'time', reason: 'unrecognized time unit' });
    return { tiers: [], audio: audioName(file, parsed.mediaFilename), unprojected };
  }
  const tiers: Tier[] = [];
  if (parsed.transcriptionTierName !== undefined) {
    tiers.push({
      name: parsed.transcriptionTierName,
      fileRole:
        storedRole(parsed.tierMetadata.get(parsed.transcriptionTierName)?.role) ?? 'transcription',
      intervals: parsed.units.map((unit) => ({
        start: unit.startTime,
        end: unit.endTime,
        text: unit.transcription,
        ...(unit.speakerId === undefined ? {} : { speaker: unit.speakerId }),
        ...(unit.tokens === undefined ? {} : { words: asWords(unit.tokens) }),
      })),
    });
  }
  for (const extra of parsed.extraTranscriptionTiers ?? []) {
    tiers.push({
      name: extra.tierName,
      fileRole: storedRole(parsed.tierMetadata.get(extra.tierName)?.role) ?? 'transcription',
      intervals: extra.units.map((unit) => ({
        start: unit.startTime,
        end: unit.endTime,
        text: unit.transcription,
        ...(unit.speakerId === undefined ? {} : { speaker: unit.speakerId }),
        ...(unit.tokens === undefined ? {} : { words: asWords(unit.tokens) }),
      })),
    });
  }
  for (const [name, rows] of parsed.translationTiers) {
    tiers.push({
      name,
      fileRole: storedRole(parsed.tierMetadata.get(name)?.role) ?? 'translation',
      intervals: rows.map((row) => ({ start: row.startTime, end: row.endTime, text: row.text })),
    });
  }
  if ((parsed.userNotes?.length ?? 0) > 0) {
    tiers.push({
      name: 'notes',
      fileRole: 'note',
      intervals: (parsed.userNotes ?? []).map((row) => ({
        start: row.startTime,
        end: row.endTime,
        text: row.text,
      })),
    });
  }
  return { tiers, audio: audioName(file, parsed.mediaFilename), unprojected };
}

function flexTiers(
  xml: string,
  file: string,
): { tiers: Tier[]; audio: string[]; unprojected: ImportNotice[] } {
  const missing = phrasesMissingEnd(xml);
  const parsed = importFromFlextext(xml);
  const unprojected = lossNotices(parsed.losses);
  const units = parsed.units.filter((unit) => {
    if (unit.phraseId !== undefined && missing.has(unit.phraseId)) {
      unprojected.push({
        name: named(unit.transcription, unit.phraseId),
        reason: 'import field does not fit',
      });
      return false;
    }
    return true;
  });
  const tiers: Tier[] = [];
  if (parsed.transcriptionTierName !== undefined) {
    tiers.push({
      name: parsed.transcriptionTierName,
      fileRole: 'transcription',
      intervals: units.map((unit) => ({
        start: unit.startTime,
        end: unit.endTime,
        text: unit.transcription,
        ...(unit.speakerId === undefined ? {} : { speaker: unit.speakerId }),
        ...(unit.tokens === undefined ? {} : { words: asWords(unit.tokens) }),
      })),
    });
  }
  if (parsed.phraseGlosses.size > 0) {
    tiers.push({
      name: 'FLEx Gloss',
      fileRole: 'translation',
      intervals: units.flatMap((unit) => {
        const text =
          unit.phraseId === undefined ? undefined : parsed.phraseGlosses.get(unit.phraseId);
        return text === undefined ? [] : [{ start: unit.startTime, end: unit.endTime, text }];
      }),
    });
  }
  for (const [name, rows] of parsed.translationTiers ?? []) {
    tiers.push({
      name,
      fileRole: 'translation',
      intervals: rows.map((row) => ({ start: row.startTime, end: row.endTime, text: row.text })),
    });
  }
  if ((parsed.userNotes?.length ?? 0) > 0) {
    tiers.push({
      name: 'FLEx Note',
      fileRole: 'note',
      intervals: (parsed.userNotes ?? []).map((row) => ({
        start: row.startTime,
        end: row.endTime,
        text: row.text,
      })),
    });
  }
  for (const [name, rows] of parsed.additionalTiers) {
    tiers.push({
      name,
      intervals: rows.map((row) => ({
        start: row.startTime,
        end: row.endTime,
        text: row.text,
        ...(row.tokens === undefined ? {} : { words: asWords(row.tokens) }),
      })),
    });
  }
  return { tiers, audio: audioName(file), unprojected };
}

function phrasesMissingEnd(xml: string): Set<string> {
  const missing = new Set<string>();
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const phrases = [...doc.getElementsByTagName('phrase')];
  phrases.forEach((phrase, index) => {
    if (phrase.getAttribute('end-time-offset') !== null) return;
    const guid = phrase.getAttribute('guid')?.trim() ?? '';
    missing.add(guid.length > 0 ? guid : `p${index + 1}`);
  });
  return missing;
}

function textGridTiers(
  text: string,
  file: string,
): { tiers: Tier[]; audio: string[]; unprojected: ImportNotice[] } {
  const parsed = importFromTextGrid(text);
  const tiers: Tier[] = [];
  if (parsed.transcriptionTierName !== undefined) {
    tiers.push({
      name: parsed.transcriptionTierName,
      fileRole:
        storedRole(parsed.tierMetadata.get(parsed.transcriptionTierName)?.role) ?? 'transcription',
      intervals: parsed.units.map((unit) => ({
        start: unit.startTime,
        end: unit.endTime,
        text: unit.transcription,
      })),
    });
  }
  for (const [name, rows] of parsed.additionalTiers) {
    tiers.push({
      name,
      fileRole: storedRole(parsed.tierMetadata.get(name)?.role),
      intervals: rows.map((row) => ({ start: row.startTime, end: row.endTime, text: row.text })),
    });
  }
  return { tiers, audio: audioName(file), unprojected: lossNotices(parsed.losses) };
}

function toolboxTiers(
  text: string,
  file: string,
): { tiers: Tier[]; audio: string[]; unprojected: ImportNotice[] } {
  const parsed = importFromToolbox(text);
  const unprojected = lossNotices(parsed.losses);
  if (parsed.timelineMetadata !== undefined) {
    unprojected.push({ name: 'timeline', reason: 'import field does not fit' });
  }
  const missing = toolboxMissingEnd(text);
  const aligned = missing.length === parsed.units.length;
  const intervals: Interval[] = [];
  if (!aligned && missing.some(Boolean)) {
    unprojected.push({ name: 'tx', reason: 'import field does not fit' });
  } else {
    parsed.units.forEach((unit, index) => {
      if (aligned && missing[index] === true) {
        unprojected.push({
          name: named(unit.transcription, 'tx'),
          reason: 'import field does not fit',
        });
        return;
      }
      intervals.push({
        start: unit.startTime,
        end: unit.endTime,
        text: unit.transcription,
        ...(unit.tokens === undefined ? {} : { words: asWords(unit.tokens) }),
      });
    });
  }
  const tiers: Tier[] = [{ name: 'tx', fileRole: 'transcription', intervals }];
  for (const [name, rows] of parsed.additionalTiers) {
    const tierName = name === 'Toolbox Free Translation' ? 'ft' : name;
    tiers.push({
      name: tierName,
      ...(tierName === 'ft' ? { fileRole: 'translation' as const } : {}),
      intervals: rows.map((row) => ({
        start: row.startTime,
        end: row.endTime,
        text: row.text,
        ...(row.tokens === undefined ? {} : { words: asWords(row.tokens) }),
      })),
    });
  }
  return { tiers, audio: audioName(file), unprojected };
}

function toolboxMissingEnd(text: string): boolean[] {
  const records: Array<{ tx: boolean; te: boolean }> = [];
  let current = { tx: false, te: false, used: false };
  const flush = (): void => {
    if (!current.used) return;
    records.push({ tx: current.tx, te: current.te });
    current = { tx: false, te: false, used: false };
  };
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const match = /^\\([^\s]+)/.exec(line.trim());
    if (match === null) continue;
    const marker = match[1]?.toLowerCase();
    if (marker === 'ref' && current.used) flush();
    if (marker === 'tx') {
      current.tx = true;
      current.used = true;
    }
    if (marker === 'te') {
      current.te = true;
      current.used = true;
    }
  }
  flush();
  return records.filter((record) => record.tx).map((record) => !record.te);
}

function audioName(file: string, named?: string): string[] {
  if (named !== undefined && named.length > 0 && named !== 'unknown.wav')
    return [path.basename(named)];
  return [sameStemWav(file)];
}

function importLift(
  folder: string,
  file: string,
  bytes: Buffer,
  xml: string,
  db?: Sqlite,
  sessionId?: string,
  imageHashes?: Map<string, string>,
): ImportResult {
  const parsed = parseLiftXml(xml, 'desktop');
  if (!parsed.ok) throw new Error('import field does not fit');
  const unprojected: ImportNotice[] = [
    ...parsed.diagnostics.map((row) => ({ name: row.entryId, reason: row.code })),
    ...lossNotices(parsed.losses),
  ];
  let release = (): void => undefined;
  try {
    const source = remember(folder, `sources/${digestOf(bytes)}.lift`, bytes);
    const images = liftImages(path.dirname(file), xml);
    const held = openOrReuse(folder, db);
    release = held.release;
    const entries: string[] = [],
      assets: string[] = [];
    const written = held.db.transaction(() => {
      const sourceAsset = registerSourceAsset(
        held.db,
        source,
        path.basename(file),
        bytes.byteLength,
      );
      if (sourceAsset !== undefined) assets.push(sourceAsset);
      if (blocked(held.db, 'lexeme') || blocked(held.db, 'lexeme-sense')) {
        for (const lexeme of parsed.lexemes) {
          unprojected.push({
            name: headwordOf(lexeme.entry),
            reason: blocked(held.db, 'lexeme')
              ? 'lexeme is missing a required field'
              : 'lexeme-sense is missing a required field',
          });
        }
        return 0;
      }
      let count = 0;
      const idMap = new Map<string, string>();
      for (const lexeme of parsed.lexemes) collectIds(lexeme.entry, idMap);
      for (const lexeme of parsed.lexemes) {
        const sourceEntryId = entryId(lexeme.entry);
        const rewritten = rewriteIds(lexeme.entry, idMap) as Record<string, unknown>;
        const saved = saveLexemeEntry(held.db, { id: String(rewritten.id), entry: rewritten });
        entries.push(saved.id);
        recordImportedObject(held.db, 'lexeme', saved.id);
        const senses = sensePairs(lexeme.entry, idMap);
        held.db
          .prepare('UPDATE lexemes SET provenance_json = ? WHERE id = ?')
          .run(JSON.stringify({ ...source, sourceEntryId, senses }), saved.id);
        for (const href of images.get(sourceEntryId) ?? []) {
          const image = readFileSync(href.absolute);
          const digest = digestOf(image);
          if (imageHashes && imageHashes.get(href.absolute) !== digest)
            throw Error('import source changed');
          publishAttachment(held.db, folder, {
            operationId: `img${digest.slice(0, 16)}${count}`,
            lexemeId: saved.id,
            bytes: image,
            kind: 'image',
            mimeType: href.mimeType,
            displayName: href.name,
          });
        }
        count += 1;
      }
      return count;
    })();
    if (sessionId !== undefined) rememberLiftImport(held.db, sessionId, entries, assets);
    release();
    release = () => undefined;
    return { written, unprojected };
  } catch (error) {
    release();
    throw error;
  }
}

function headwordOf(entry: unknown): string {
  if (typeof entry !== 'object' || entry === null) return 'entry';
  const headword = (entry as { headword?: unknown }).headword;
  return typeof headword === 'string' && headword.length > 0 ? headword : 'entry';
}

function entryId(entry: unknown): string {
  if (typeof entry !== 'object' || entry === null) return '';
  const id = (entry as { id?: unknown }).id;
  return typeof id === 'string' ? id : '';
}

function collectIds(value: unknown, ids: Map<string, string>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectIds(item, ids);
    return;
  }
  if (typeof value !== 'object' || value === null) return;
  const record = value as Record<string, unknown>;
  if (typeof record.id === 'string' && record.id.length > 0 && !ids.has(record.id)) {
    ids.set(record.id, randomUUID());
  }
  for (const child of Object.values(record)) collectIds(child, ids);
}

function rewriteIds(value: unknown, ids: Map<string, string>): unknown {
  if (Array.isArray(value)) return value.map((item) => rewriteIds(item, ids));
  if (typeof value !== 'object' || value === null) return value;
  const next: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if ((key === 'id' || key.endsWith('Id')) && typeof child === 'string' && ids.has(child)) {
      next[key] = ids.get(child);
      continue;
    }
    next[key] = rewriteIds(child, ids);
  }
  return next;
}

function sensePairs(
  entry: unknown,
  ids: Map<string, string>,
): Array<{ sourceId: string; id: string }> {
  if (typeof entry !== 'object' || entry === null) return [];
  const senses = (entry as { senses?: unknown }).senses;
  if (!Array.isArray(senses)) return [];
  return senses.flatMap((sense) => {
    if (typeof sense !== 'object' || sense === null) return [];
    const sourceId = (sense as { id?: unknown }).id;
    if (typeof sourceId !== 'string') return [];
    const id = ids.get(sourceId);
    return id === undefined ? [] : [{ sourceId, id }];
  });
}

function liftImages(
  sourceDir: string,
  xml: string,
): Map<string, Array<{ absolute: string; name: string; mimeType: string }>> {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const images = new Map<string, Array<{ absolute: string; name: string; mimeType: string }>>();
  for (const entry of doc.getElementsByTagName('entry')) {
    const id = entry.getAttribute('id') ?? '';
    if (id.length === 0) continue;
    const refs: Array<{ absolute: string; name: string; mimeType: string }> = [];
    for (const illustration of entry.getElementsByTagName('illustration')) {
      const href = illustration.getAttribute('href') ?? '';
      if (
        href.length === 0 ||
        path.isAbsolute(href) ||
        href.includes('..') ||
        href.includes('\0')
      ) {
        throw new Error('media file is missing');
      }
      const absolute = path.resolve(sourceDir, href);
      if (
        !absolute.startsWith(path.resolve(sourceDir) + path.sep) &&
        absolute !== path.resolve(sourceDir)
      ) {
        throw new Error('media file is missing');
      }
      if (!existsSync(absolute) || !statSync(absolute).isFile())
        throw new Error('media file is missing');
      refs.push({ absolute, name: path.basename(href), mimeType: imageMime(href) });
    }
    if (refs.length > 0) images.set(id, refs);
  }
  return images;
}

function imageMime(file: string): string {
  const extension = path.extname(file).toLowerCase();
  if (extension === '.png') return 'image/png';
  if (extension === '.jpg' || extension === '.jpeg') return 'image/jpeg';
  if (extension === '.gif') return 'image/gif';
  if (extension === '.webp') return 'image/webp';
  return 'application/octet-stream';
}
