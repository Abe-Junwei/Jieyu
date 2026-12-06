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
  ranges,
  locale,
  onOpen,
  embedded = false,
}: {
  text: string;
  ranges: readonly SegmentFormRange[];
  locale: Locale;
  onOpen: (id: string) => void;
  embedded?: boolean;
}) {
  let end = 0;
  const confirmed = ranges.filter(
    (range) => !range.needsReview && text.slice(range.start, range.end) === range.selected,
  );
  const marks = confirmed.map((range) => {
    const prefix = text.slice(end, range.start);
    end = range.end;
    const label = comparisonLabel(locale, range);
    return (
      <Fragment key={range.id}>
        {prefix}
        <IconTipTrigger label={label}>
          <mark
            className="timeline-segment-form-mark"
            data-form-side={range.side}
            aria-label={embedded ? undefined : `${range.selected} · ${label}`}
            tabIndex={embedded ? undefined : 0}
            role={embedded ? undefined : 'button'}
            onClick={(event) => {
              event.stopPropagation();
              if (event.currentTarget.ownerDocument.getSelection()?.isCollapsed !== false)
                onOpen(range.id);
            }}
            onKeyDown={(event) => {
              if (!embedded && (event.key === 'Enter' || event.key === ' ')) {
                event.preventDefault();
                event.stopPropagation();
                onOpen(range.id);
              }
            }}
          >
            {text.slice(range.start, range.end)}
          </mark>
        </IconTipTrigger>
      </Fragment>
    );
  });
  return (
    <>
      {marks}
      {text.slice(end)}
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
