import type Database from 'better-sqlite3';

type SqliteDatabase = InstanceType<typeof Database>;

export type OverviewProgress =
  | {
      state: 'known';
      layerId: string;
      filled: number;
      total: number;
      percent: number | null;
    }
  | {
      state: 'unknown';
      reason: 'no-transcription-layer' | 'ambiguous-transcription-layer' | 'no-valid-host';
    };

interface CountRow {
  manuscriptId: string;
  layerId: string;
  sourceCount: number;
  total: number;
  filled: number;
}

// ECMAScript trim whitespace: SQLite's default trim only removes ASCII spaces.
const TEXT_WHITESPACE =
  '\u0009\u000a\u000b\u000c\u000d\u0020\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';

/** One grouped query; no per-card bodies, drafts, or duplicated host projections cross IPC. */
export function readOverviewProgress(db: SqliteDatabase): Map<string, OverviewProgress> {
  const rows = db
    .prepare(
      `
    WITH targets AS (
      SELECT l.id, l.manuscript_id, l.tier_type FROM layers l
      JOIN manuscripts m ON m.id = l.manuscript_id
      WHERE m.deleted_at IS NULL AND l.deleted_at IS NULL
        AND l.content_type = 'transcription' AND l.modality <> 'audio'
        AND l.tier_type IN ('time-aligned', 'symbolic-association')
    ), sources AS (
      SELECT id AS target_id, id AS source_id FROM targets WHERE tier_type = 'time-aligned'
      UNION
      SELECT t.id, links.host_layer_id FROM targets t
      JOIN layer_links links ON links.layer_id = t.id
      JOIN layers host ON host.id = links.host_layer_id
      WHERE t.tier_type = 'symbolic-association' AND host.deleted_at IS NULL
        AND host.manuscript_id = t.manuscript_id
        AND host.content_type = 'transcription' AND host.tier_type = 'time-aligned'
    )
    SELECT t.manuscript_id AS manuscriptId, t.id AS layerId,
      COUNT(DISTINCT s.source_id) AS sourceCount, COUNT(u.id) AS total,
      COALESCE(SUM(CASE WHEN length(trim(text.body, ?)) > 0 THEN 1 ELSE 0 END), 0) AS filled
    FROM targets t LEFT JOIN sources s ON s.target_id = t.id
    LEFT JOIN units u ON u.layer_id = s.source_id AND u.parent_unit_id IS NULL
    LEFT JOIN unit_texts text ON text.unit_id = u.id AND text.layer_id = t.id
      AND text.role = 'transcription'
    GROUP BY t.manuscript_id, t.id ORDER BY t.manuscript_id, t.id
  `,
    )
    .all(TEXT_WHITESPACE) as CountRow[];
  const grouped = new Map<string, CountRow[]>();
  for (const row of rows) {
    const existing = grouped.get(row.manuscriptId);
    if (existing) existing.push(row);
    else grouped.set(row.manuscriptId, [row]);
  }
  return new Map(
    [...grouped].map(([id, candidates]) => {
      const row = candidates[0]!;
      const progress: OverviewProgress =
        candidates.length > 1
          ? { state: 'unknown', reason: 'ambiguous-transcription-layer' }
          : row.sourceCount === 0
            ? { state: 'unknown', reason: 'no-valid-host' }
            : {
                state: 'known',
                layerId: row.layerId,
                filled: row.filled,
                total: row.total,
                percent: row.total === 0 ? null : Math.floor((100 * row.filled) / row.total),
              };
      return [id, progress];
    }),
  );
}

export function sumOverviewProgress(rows: readonly OverviewProgress[]) {
  const known = rows.filter((row) => row.state === 'known');
  const filled = known.reduce((n, row) => n + row.filled, 0);
  const total = known.reduce((n, row) => n + row.total, 0);
  return {
    state:
      known.length === rows.length
        ? ('complete' as const)
        : known.length === 0
          ? ('unavailable' as const)
          : ('partial' as const),
    measuredManuscripts: known.length,
    totalManuscripts: rows.length,
    counts:
      known.length === 0 && rows.length > 0
        ? null
        : {
            filled,
            total,
            percent:
              known.length !== rows.length || total === 0
                ? null
                : Math.floor((100 * filled) / total),
          },
  };
}
