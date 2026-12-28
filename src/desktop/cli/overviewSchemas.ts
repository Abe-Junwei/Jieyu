import { z } from 'zod';

const text = z.string().regex(/^(?!\s*(?:[a-zA-Z]:[\\/]|[\\/]|[fF][iI][lL][eE]:))/);
const id = text.regex(/\S/);
const name = z.record(z.string(), text);
const count = z.int().nonnegative();
const seconds = z.number().nonnegative();
const language = z.strictObject({
  languageId: id,
  name,
  iso6393: text.nullable(),
  orthographyId: id.nullable(),
  orthographyName: name.nullable(),
});
const metadata = z.strictObject({
  id,
  title: name,
  createdAt: text,
  metadataRevision: count.nullable(),
  languages: z.strictObject({ object: z.array(language), working: z.array(language) }).nullable(),
});
const counts = z.strictObject({ filled: count, total: count, percent: count.max(100).nullable() });
const manuscript = metadata.extend({
  kind: z.enum(['recording-transcription', 'text', 'unknown']),
  lastActivityAt: text.nullable(),
  hasAttachments: z.boolean(),
  recordingAvailability: z.enum(['available', 'missing', 'unavailable', 'deleted']).nullable(),
  progress: z.discriminatedUnion('state', [
    counts.extend({ state: z.literal('known'), layerId: id }),
    z.strictObject({
      state: z.literal('unknown'),
      reason: z.enum(['no-transcription-layer', 'ambiguous-transcription-layer', 'no-valid-host']),
    }),
  ]),
});
export const overviewSchemas = {
  'project.overview': {
    input: z.strictObject({}),
    item: z.strictObject({
      project: metadata,
      manuscripts: z.array(manuscript),
      progress: z.strictObject({
        state: z.enum(['complete', 'partial', 'unavailable']),
        measuredManuscripts: count,
        totalManuscripts: count,
        counts: counts.nullable(),
      }),
      recordings: z.strictObject({
        count,
        missing: count,
        unavailable: count,
        knownDurationSeconds: seconds,
        unknownDurations: count,
        durationSeconds: seconds.nullable(),
      }),
      attachmentCount: z.null(),
      contentCounts: z.strictObject({
        schemes: count,
        places: count,
        audio: count,
        image: count,
        document: count,
        other: count,
      }),
      languageDirectory: z.strictObject({
        nodes: z.array(
          z.strictObject({
            id,
            name,
            parentId: id.nullable(),
            iso6393: text.nullable(),
            glottocode: text.nullable(),
          }),
        ),
        displays: z.array(
          z.strictObject({
            languageId: id,
            mode: z.enum(['root', 'path', 'custom']),
            customValue: text.nullable(),
          }),
        ),
      }),
    }),
  },
};
