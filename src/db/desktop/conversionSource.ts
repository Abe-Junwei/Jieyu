import type Database from 'better-sqlite3';
import { z } from 'zod';
import type { ConversionSource } from '../../types/conversionSource';

const id = z.string().refine((value) => value.length > 0 && value === value.trim());
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const revision = z.number().int().nonnegative();
const direction = z
  .strictObject({
    languageId: id,
    sourceId: id,
    sourceRevision: revision,
    targetId: id,
    targetRevision: revision,
    bridgeId: id,
    bridgeRevision: revision,
    rulesDigest: digest,
    configDigest: digest,
  })
  .refine((item) => item.sourceId !== item.targetId);
const source = z
  .strictObject({
    version: z.literal(1),
    inputLayerId: id,
    inputDigest: digest,
    generatedAt: z.iso.datetime({ precision: 3 }),
    directions: z.array(direction).min(1),
  })
  .refine(
    ({ directions }) =>
      new Set(directions.map((item) => item.languageId)).size === directions.length &&
      new Set(directions.map((item) => item.bridgeId)).size === directions.length,
  );

export function parseConversionSource(raw: string): ConversionSource {
  try {
    return source.parse(JSON.parse(raw));
  } catch {
    throw new Error('invalid layer conversion source');
  }
}

/** Validate only current ownership. Historical inputs can have been removed. */
export function assertConversionIntegrity(db: InstanceType<typeof Database>) {
  const rows = db
    .prepare(
      `SELECT l.id,l.conversion_source_json AS source FROM layers l
    WHERE l.conversion_source_json IS NOT NULL`,
    )
    .iterate() as Iterable<{ id: string; source: string }>;
  for (const row of rows) {
    if (parseConversionSource(row.source).inputLayerId === row.id)
      throw new Error('invalid layer conversion source');
  }
  if (
    db
      .prepare(
        `SELECT 1 FROM layers l WHERE l.conversion_source_json IS NOT NULL
    AND l.deleted_at IS NULL AND (
      l.tier_type<>'symbolic-association' OR l.content_type<>'transcription' OR l.modality<>'text'
      OR l.parent_id IS NOT NULL OR EXISTS (SELECT 1 FROM units WHERE layer_id=l.id)
      OR (SELECT COUNT(*) FROM layer_links WHERE layer_id=l.id)<>1
      OR NOT EXISTS (
        SELECT 1 FROM layer_links x JOIN layers h ON h.id=x.host_layer_id
        WHERE x.layer_id=l.id AND h.manuscript_id=l.manuscript_id AND h.deleted_at IS NULL
        AND h.parent_id IS NULL AND NOT EXISTS (SELECT 1 FROM layer_links WHERE layer_id=h.id)
        AND h.content_type='transcription' AND h.tier_type='time-aligned' AND h.modality='text'
        AND NOT EXISTS (SELECT 1 FROM unit_texts t JOIN units u ON u.id=t.unit_id
          WHERE t.layer_id IN (l.id,h.id) AND (u.layer_id<>h.id OR t.role<>'transcription'))
        AND NOT EXISTS (SELECT 1 FROM unit_text_drafts d JOIN units u ON u.id=d.unit_id
          WHERE d.layer_id=l.id AND u.layer_id<>h.id)
      )
    ) LIMIT 1`,
      )
      .get() !== undefined
  )
    throw new Error('invalid layer conversion host');
}
