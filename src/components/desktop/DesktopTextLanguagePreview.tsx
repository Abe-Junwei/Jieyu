import { mapTextLanguages, type TextLanguageRange } from '../../app/desktopProjectReadPageAccess';
import { mapFormRanges, type SegmentFormRange } from '../../app/desktopProjectReadPageAccess';
import { TimelineSegmentForms } from '../TimelineSegmentForms';
import { t, type Locale } from '../../i18n';
export function DesktopTextLanguagePreview(props: {
  original: string;
  body: string;
  ranges: TextLanguageRange[];
  forms?: readonly SegmentFormRange[] | undefined;
  names: Record<string, Record<string, string>>;
  defaultId: string;
  locale: Locale;
  from?: number;
  to?: number;
  label: string;
}) {
  let serial = 0;
  const mapped = mapTextLanguages(
    props.original,
    props.body,
    props.ranges,
    props.defaultId,
    () => `preview-${serial++}`,
  );
  const from = props.from ?? 0,
    to = props.to ?? props.body.length;
  const ranges = mapped
    .filter((r) => r.start < to && r.end > from)
    .map((r) => ({
      ...r,
      start: Math.max(from, r.start) - from,
      end: Math.min(to, r.end) - from,
      label: r.languageId
        ? (props.names[r.languageId]?.[props.locale === 'zh-CN' ? 'zh' : 'en'] ??
          props.names[r.languageId]?.und ??
          Object.values(props.names[r.languageId] ?? {})[0] ??
          r.languageId)
        : t(props.locale, 'app.desktopTranscription.languageReview'),
    }));
  return (
    <output className="desktop-tx-language-preview" aria-label={props.label}>
      <TimelineSegmentForms
        text={props.body.slice(from, to)}
        ranges={mapFormRanges(props.forms ?? [], props.original, props.body)
          .filter((r) => r.start < to && r.end > from)
          .map((r) => ({
            ...r,
            start: Math.max(from, r.start) - from,
            end: Math.min(to, r.end) - from,
            selected: props.body.slice(Math.max(from, r.start), Math.min(to, r.end)),
          }))}
        languageRanges={ranges}
        locale={props.locale}
      />
    </output>
  );
}
