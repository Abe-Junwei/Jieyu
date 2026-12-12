import type { DisplayLanguageRange } from './TimelineSegmentLanguages';
import { Fragment } from 'react';
import { IconTipTrigger } from './ui/IconTip';
import type { SegmentFormRange } from '../app/desktopProjectReadPageAccess';
import { t, type Locale } from '../i18n';

function comparisonLabel(locale: Locale, range: SegmentFormRange): string {
  if (range.needsReview) return t(locale, 'app.desktopTranscription.formReview');
  const other = range.side === 'actual' ? 'target' : 'actual';
  if (range.counterpart === null)
    return t(
      locale,
      other === 'actual'
        ? 'app.desktopTranscription.formMissingActual'
        : 'app.desktopTranscription.formMissingTarget',
    );
  const side = t(
    locale,
    other === 'actual' ? 'workspace.annotation.actualForm' : 'workspace.annotation.targetForm',
  );
  return `${side} · ${range.counterpart}`;
}

export function TimelineSegmentForms({
  text,
  ranges = [],
  languageRanges = [],
  locale,
  onOpen,
  embedded = false,
}: {
  text: string;
  ranges?: readonly SegmentFormRange[];
  languageRanges?: readonly DisplayLanguageRange[] | undefined;
  locale: Locale;
  onOpen?: ((id: string) => void) | undefined;
  embedded?: boolean;
}) {
  const forms = ranges.filter((r) => !r.needsReview && text.slice(r.start, r.end) === r.selected);
  const languages = languageRanges
    .filter((r) => r.start >= 0 && r.end <= text.length)
    .sort((a, b) => a.start - b.start);
  const cuts = [
    ...new Set([
      0,
      text.length,
      ...forms.flatMap((r) => [r.start, r.end]),
      ...languages.flatMap((r) => [r.start, r.end]),
    ]),
  ].sort((a, b) => a - b);
  let formIndex = 0,
    languageIndex = 0;
  return (
    <>
      {cuts.slice(0, -1).map((start, index) => {
        const end = cuts[index + 1]!;
        while (forms[formIndex] && forms[formIndex]!.end <= start) formIndex++;
        while (languages[languageIndex] && languages[languageIndex]!.end <= start) languageIndex++;
        const form =
          forms[formIndex]?.start !== undefined && forms[formIndex]!.start <= start
            ? forms[formIndex]
            : undefined;
        const language =
          languages[languageIndex]?.start !== undefined && languages[languageIndex]!.start <= start
            ? languages[languageIndex]
            : undefined;
        const label = [form ? comparisonLabel(locale, form) : null, language?.label]
          .filter(Boolean)
          .join(' · ');
        const content = language ? (
          <span className="timeline-segment-language-mark" data-language-state={language.state}>
            {text.slice(start, end)}
          </span>
        ) : (
          text.slice(start, end)
        );
        const marked = form ? (
          <mark
            className="timeline-segment-form-mark"
            data-form-side={form.side}
            aria-label={embedded ? undefined : `${form.selected} · ${label}`}
            tabIndex={embedded || !onOpen ? undefined : 0}
            role={embedded || !onOpen ? undefined : 'button'}
            onClick={(event) => {
              if (!onOpen) return;
              event.stopPropagation();
              if (event.currentTarget.ownerDocument.getSelection()?.isCollapsed !== false)
                onOpen(form.id);
            }}
            onKeyDown={(event) => {
              if (onOpen && !embedded && (event.key === 'Enter' || event.key === ' ')) {
                event.preventDefault();
                event.stopPropagation();
                onOpen(form.id);
              }
            }}
          >
            {content}
          </mark>
        ) : (
          <span>{content}</span>
        );
        return label ? (
          <IconTipTrigger key={`${start}:${end}`} label={label}>
            {marked}
          </IconTipTrigger>
        ) : (
          <Fragment key={`${start}:${end}`}>{content}</Fragment>
        );
      })}
    </>
  );
}

export function formComparisonMenuLabel(locale: Locale, range: SegmentFormRange) {
  return `${range.selected} · ${comparisonLabel(locale, range)}`;
}

export function formReviewMenuLabel(locale: Locale, range: SegmentFormRange) {
  return `${t(locale, 'app.desktopTranscription.formReview')} · ${range.selected}`;
}

export function TimelineSegmentFormReviews({
  ranges,
  locale,
  onOpen,
}: {
  ranges: readonly SegmentFormRange[] | undefined;
  locale: Locale;
  onOpen: ((id: string) => void) | undefined;
}) {
  return onOpen
    ? ranges
        ?.filter((range) => range.needsReview)
        .map((range) => (
          <button
            key={range.id}
            type="button"
            className="timeline-segment-review"
            aria-label={formReviewMenuLabel(locale, range)}
            title={formReviewMenuLabel(locale, range)}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onOpen(range.id);
            }}
          >
            <span aria-hidden>!</span>
          </button>
        ))
    : null;
}
