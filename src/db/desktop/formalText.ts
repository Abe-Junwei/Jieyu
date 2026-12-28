// Shared by the SQLite projections and published draft-7 schemas. JSON Schema
// carries the source, not RegExp flags. Keep file names separate from research text.
// JSON Schema validators use Unicode mode for patterns. Keep literal values
// intact (including supplementary symbols) and reject path and control syntax.
export const publicIdentifier = /^(?!\.{1,2}$)[\p{L}\p{N}\p{M}\p{So}_.-]+$/u;
const fileScheme = /[fF][iI][lL][eE]:/;
const directory = /(?:[a-zA-Z]:|~|\.{1,2})[\\/]/;
// A closed transcription followed by punctuation, whitespace or end of text
// is a label. Do not interpret the next path component as a title suffix.
const phoneme =
  /\/(?!(?:tmp|private|Users|home|var|etc|root|opt|usr|\.\.?)\/)[^\\/\s]+\/(?=$|[\s,;:，。；：、（(→)\]）】》」』"'”’]|[.!?](?=$|\s))/;
// A separator on its own (as in "A / B") is ordinary text.
const absolute = '(?!' + phoneme.source + ')[\\\\/](?=\\S)';
const pathToken = [directory.source, fileScheme.source, absolute].join('|');
const boundary = /(?:^|[\s\p{P}\p{S}])/u;
export const publicLabel = new RegExp(
  '^(?![\\s\\S]*' + boundary.source + '(?:' + pathToken + '))',
  'u',
);

// A media summary can join aliases. No alias may be a URI or contain a
// directory separator, even if the name would be a valid linguistic label.
export const publicFileName = new RegExp(
  '^(?=.*\\S)(?![\\s\\S]*' + boundary.source + fileScheme.source + ')[^\\\\/\\x00]+$',
  'u',
);

// Desktop searches can match either column. When redaction removes a value,
// require a visible match before the row contributes to CLI counts or cursors.
// Preserve native alias searches when no value was removed.
export function publicSearchMatch(
  { label, context }: { label: Record<string, string>; context: Record<string, string> },
  query: string,
) {
  const values = [...Object.values(label), ...Object.values(context)];
  if (values.every((value) => publicLabel.test(value))) return true;
  const term = query.trim().toLowerCase();
  return values.some((value) => publicLabel.test(value) && value.toLowerCase().includes(term));
}
