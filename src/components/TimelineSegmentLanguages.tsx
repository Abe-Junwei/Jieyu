import '../styles/components/timeline-segment-languages.css';
import { JieyuIcon } from './ui/JieyuIcon';
import { t, type Locale } from '../i18n';
import type { TextLanguageRange } from '../db/desktop/textLanguageRanges';
export type DisplayLanguageRange = TextLanguageRange & { label: string };
export function TimelineSegmentLanguageReviews({
  ranges,
  locale,
  onOpen,
}: {
  ranges: readonly DisplayLanguageRange[] | undefined;
  locale: Locale;
  onOpen: (() => void) | undefined;
}) {
  const count = ranges?.filter((r) => r.state === 'pending').length ?? 0;
  return count && onOpen ? (
    <button
      type="button"
      className="timeline-segment-language-review"
      title={t(locale, 'app.desktopTranscription.languageReview')}
      aria-label={`${t(locale, 'app.desktopTranscription.languageReview')} · ${count}`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
    >
      <JieyuIcon name="Languages" />
      <span>{count}</span>
    </button>
  ) : null;
}
