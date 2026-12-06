import type { SegmentFormRange, UnitRecord } from '../app/desktopProjectReadPageAccess';
import type { ContextMenuItem } from '../components/ContextMenu';
import { formComparisonMenuLabel, formReviewMenuLabel } from '../components/TimelineSegmentForms';
import { t, type Locale } from '../i18n';

export function unitRecordMarkItems({
  locale,
  unit,
  onForm,
  onGrammar,
}: {
  locale: Locale;
  unit: { grammarMark?: 'suspect' | 'ungrammatical'; formRanges?: SegmentFormRange[] } | undefined;
  onForm: (id: string) => void;
  onGrammar: (value: UnitRecord['ungrammatical']) => void;
}): ContextMenuItem[] {
  const ranges = unit?.formRanges ?? [];
  const confirmed = ranges.filter((range) => !range.needsReview);
  const reviews = ranges.filter((range) => range.needsReview);
  const current = unit?.grammarMark === 'ungrammatical' ? true : (unit?.grammarMark ?? false);
  return [
    ...(confirmed.length > 0
      ? [
          {
            label: t(locale, 'app.desktopTranscription.formComparison'),
            children: confirmed.map((range) => ({
              id: range.id,
              label: formComparisonMenuLabel(locale, range),
              onClick: () => onForm(range.id),
            })),
          },
        ]
      : []),
    ...(reviews.length > 0
      ? [
          {
            label: t(locale, 'app.desktopTranscription.formReview'),
            children: reviews.map((range) => ({
              id: range.id,
              label: formReviewMenuLabel(locale, range),
              onClick: () => onForm(range.id),
            })),
          },
        ]
      : []),
    {
      label: t(locale, 'app.desktopTranscription.acceptability'),
      children: [
        ...(
          [
            ['suspect', 'app.desktopTranscription.recordSuspect'],
            [true, 'workspace.annotation.ungrammatical'],
          ] as const
        ).map(([value, key]) => ({
          label: t(locale, key),
          selectionState: value === current ? ('selected' as const) : ('unselected' as const),
          onClick: () => onGrammar(value),
        })),
        {
          label: t(locale, 'app.desktopTranscription.clearAcceptability'),
          separatorBefore: true,
          disabled: current === false,
          onClick: () => onGrammar(false),
        },
      ],
    },
  ];
}
