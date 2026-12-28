import { visibleMedia } from './mediaDisplayName';
import { readOverviewActivity } from './projectOverviewActivity';
import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { getProjectIdentity } from './projectIdentity';
import { listManuscripts } from './manuscripts';
import { mediaRelpath, playableRecording } from './media';
import { readStringMap } from './stringMap';
import { readLanguageDisplays } from './languageDisplay';
import type { LanguageDisplay } from '../../desktop/languageDisplay';
import {
  readOverviewProgress,
  sumOverviewProgress,
  type OverviewProgress,
} from './projectOverviewProgress';

type SqliteDatabase = InstanceType<typeof Database>;
interface OverviewLanguage {
  languageId: string;
  name: Record<string, string>;
  iso6393: string | null;
  orthographyId: string | null;
  orthographyName: Record<string, string> | null;
}
export interface LanguageLists {
  object: OverviewLanguage[];
  working: OverviewLanguage[];
}
interface RecordingRow {
  id: string;
  relpath: string;
  duration: number;
  deleted_at: string | null;
}
export interface OverviewRecording {
  id: string;
  filename: string | null;
  durationSeconds: number | null;
  availability: 'available' | 'missing' | 'unavailable' | 'deleted';
}
export interface OverviewManuscript {
  id: string;
  title: Record<string, string>;
  kind: 'recording-transcription' | 'text' | 'unknown';
  createdAt: string;
  lastActivityAt: string | null;
  metadataRevision: number | null;
  languages: LanguageLists | null;
  recording: OverviewRecording | null;
  hasAttachments: boolean;
  progress: OverviewProgress;
}
export interface ProjectOverview {
  /** Content comparison only, never a write/undo authority or a monotonic database generation. */
  revision: string;
  project: {
    id: string;
    title: Record<string, string>;
    createdAt: string;
    metadataRevision: number | null;
    languages: LanguageLists | null;
  };
  manuscripts: OverviewManuscript[];
  recordings: {
    count: number;
    missing: number;
    unavailable: number;
    knownDurationSeconds: number;
    unknownDurations: number;
    durationSeconds: number | null;
  };
  progress: ReturnType<typeof sumOverviewProgress>;
  attachmentCount: null;
  contentCounts?: {
    schemes: number;
    places: number;
    audio: number;
    image: number;
    document: number;
    other: number;
  };
  /** Registered tree and saved display settings; the renderer computes shown names per locale. */
  languageDirectory?: {
    nodes: {
      id: string;
      name: Record<string, string>;
      parentId: string | null;
      iso6393: string | null;
      glottocode: string | null;
    }[];
    displays: LanguageDisplay[];
  };
}

function languageDirectory(
  db: SqliteDatabase,
  projectId: string,
): NonNullable<ProjectOverview['languageDirectory']> {
  const rows = db
    .prepare(
      'SELECT id, name_json AS nameJson, parent_id AS parentId, iso6393, glottocode FROM languages ORDER BY id',
    )
    .all() as {
    id: string;
    nameJson: string;
    parentId: string | null;
    iso6393: string | null;
    glottocode: string | null;
  }[];
  return {
    nodes: rows.map(({ nameJson, ...row }) => ({ ...row, name: readStringMap(nameJson) })),
    displays: readLanguageDisplays(db, projectId),
  };
}

function languageLists(db: SqliteDatabase): Map<string, LanguageLists> {
  const rows = db
    .prepare(
      `
    WITH members AS (
      SELECT 'project:' || project_id AS owner, role, language_id, orthography_id, sort_order
      FROM project_languages
      UNION ALL
      SELECT 'manuscript:' || ml.manuscript_id, ml.role, ml.language_id, ml.orthography_id, ml.sort_order
      FROM manuscript_languages ml JOIN manuscripts m ON m.id = ml.manuscript_id
      WHERE m.deleted_at IS NULL
    )
    SELECT members.*, l.name_json AS nameJson, l.iso6393,
      o.name_json AS orthographyNameJson
    FROM members JOIN languages l ON l.id = members.language_id
    LEFT JOIN orthographies o ON o.id = members.orthography_id
    ORDER BY owner, role, sort_order
  `,
    )
    .all() as {
    owner: string;
    role: 'object' | 'working';
    language_id: string;
    orthography_id: string | null;
    nameJson: string;
    iso6393: string | null;
    orthographyNameJson: string | null;
  }[];
  const result = new Map<string, LanguageLists>();
  for (const row of rows) {
    const lists = result.get(row.owner) ?? { object: [], working: [] };
    lists[row.role].push({
      languageId: row.language_id,
      name: readStringMap(row.nameJson),
      iso6393: row.iso6393,
      orthographyId: row.orthography_id,
      orthographyName:
        row.orthographyNameJson === null ? null : readStringMap(row.orthographyNameJson),
    });
    result.set(row.owner, lists);
  }
  return result;
}

function recording(folder: string, row: RecordingRow): OverviewRecording {
  let availability: OverviewRecording['availability'] =
    row.deleted_at === null ? 'available' : 'deleted';
  if (availability === 'available') {
    try {
      mediaRelpath(folder, row.relpath);
    } catch (error) {
      availability =
        error instanceof Error && error.message === 'media file is missing'
          ? 'missing'
          : 'unavailable';
    }
  }
  return {
    id: row.id,
    filename: null,
    availability,
    durationSeconds: Number.isFinite(row.duration) && row.duration >= 0 ? row.duration : null,
  };
}

/** SQLite metadata shares one read transaction; filesystem availability is a separate observation. */
export function readProjectOverview(db: SqliteDatabase, folder: string): ProjectOverview {
  return db.transaction(() => {
    const project = getProjectIdentity(db);
    if (project === null) throw new Error('project is missing');
    const languages = languageLists(db);
    const lists = (owner: string) => languages.get(owner) ?? { object: [], working: [] };
    const revisionRows = db
      .prepare(
        `SELECT 'project:' || id AS owner, metadata_revision AS revision FROM project
          UNION ALL SELECT 'manuscript:' || id, metadata_revision FROM manuscripts WHERE deleted_at IS NULL`,
      )
      .all() as { owner: string; revision: number }[];
    const revisions = new Map(revisionRows.map((row) => [row.owner, row.revision]));
    const progress = readOverviewProgress(db);
    const activity = readOverviewActivity(db);
    const media = db
      .prepare(
        `SELECT id, relpath, duration, deleted_at FROM media
      WHERE (deleted_at IS NULL AND ${playableRecording}) OR id IN (SELECT (SELECT media_id FROM project_assets WHERE id=manuscripts.asset_id) AS media_id FROM manuscripts WHERE deleted_at IS NULL)
      ORDER BY id`,
      )
      .all() as RecordingRow[];
    const recordings = new Map(media.map((row) => [row.id, recording(folder, row)]));
    const active = media
      .filter((row) => row.deleted_at === null)
      .map((row) => recordings.get(row.id)!);
    const unknownDurations = active.filter((row) => row.durationSeconds === null).length;
    const knownDurationSeconds = active.reduce(
      (total, row) => total + (row.durationSeconds ?? 0),
      0,
    );
    const manuscriptsWithAttachments = new Set(
      (
        db
          .prepare(
            `SELECT DISTINCT link.manuscript_id AS id
           FROM project_asset_links link
           JOIN project_assets asset ON asset.id=link.asset_id
           WHERE link.manuscript_id IS NOT NULL AND asset.deleted_at IS NULL`,
          )
          .all() as { id: string }[]
      ).map(({ id }) => id),
    );
    const names = new Map(
      (
        db
          .prepare(
            `SELECT a.id, a.display_name AS name FROM project_assets a
        JOIN media ON media.id=a.media_id WHERE a.deleted_at IS NULL AND ${visibleMedia}`,
          )
          .all() as { id: string; name: string }[]
      ).map(({ id, name }) => [id, name]),
    );
    const manuscripts: OverviewManuscript[] = listManuscripts(db).map((item) => ({
      id: item.id,
      title: item.title,
      hasAttachments: manuscriptsWithAttachments.has(item.id),
      createdAt: item.createdAt,
      lastActivityAt: activity.get(item.id) ?? null,
      kind:
        item.mediaId !== null
          ? 'recording-transcription'
          : item.textOrigin === true
            ? 'text'
            : 'unknown',
      metadataRevision: revisions.get(`manuscript:${item.id}`) ?? null,
      languages: lists(`manuscript:${item.id}`),
      recording:
        item.mediaId === null
          ? null
          : {
              id: item.mediaId,
              durationSeconds: null,
              availability: 'unavailable',
              ...recordings.get(item.mediaId),
              filename: item.assetId !== null ? (names.get(item.assetId) ?? null) : null,
            },
      progress: progress.get(item.id) ?? { state: 'unknown', reason: 'no-transcription-layer' },
    }));
    const contentCounts = db
      .prepare(
        `
      SELECT (SELECT count(*) FROM orthographies) AS schemes,
             (SELECT count(*) FROM language_distribution_places) AS places,
             count(*) FILTER (WHERE a.media_id IS NOT NULL OR f.kind='audio') AS audio,
             count(*) FILTER (WHERE f.kind='image') AS image,
             count(*) FILTER (WHERE a.source_file_id IS NOT NULL OR f.kind='document') AS document,
             count(*) FILTER (WHERE f.kind='other') AS other
      FROM project_assets a LEFT JOIN attachment_files f ON f.id=a.file_id
      WHERE a.deleted_at IS NULL
    `,
      )
      .get() as NonNullable<ProjectOverview['contentCounts']>;
    const snapshot = {
      contentCounts,
      languageDirectory: languageDirectory(db, project.id),
      project: {
        id: project.id,
        title: project.title,
        createdAt: project.createdAt,
        metadataRevision: revisions.get(`project:${project.id}`) ?? null,
        languages: lists(`project:${project.id}`),
      },
      manuscripts,
      recordings: {
        count: active.length,
        missing: active.filter((row) => row.availability === 'missing').length,
        unavailable: active.filter((row) => row.availability === 'unavailable').length,
        knownDurationSeconds,
        unknownDurations,
        durationSeconds: unknownDurations > 0 ? null : knownDurationSeconds,
      },
      progress: sumOverviewProgress(manuscripts.map((row) => row.progress)),
      attachmentCount: null,
    };
    return {
      ...snapshot,
      revision: createHash('sha256').update(JSON.stringify(snapshot)).digest('hex'),
    };
  })();
}
