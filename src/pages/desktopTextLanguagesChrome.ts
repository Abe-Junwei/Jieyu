import { featureFlags } from '../ai/config/featureFlags';
import type { TextLanguageRange } from '../app/desktopProjectReadPageAccess';
import type { ContextMenuItem } from '../components/ContextMenu';
import type { DisplayLanguageRange } from '../components/TimelineSegmentLanguages';
import { t, type Locale } from '../i18n';
import type { FormTextSelection } from '../utils/desktopFormTextSelection';

export function paintTextLanguages(
  locale: Locale,
  unitId: string,
  textLayerId: string | undefined,
  ranges: TextLanguageRange[] | undefined,
  shown: ReadonlyMap<string, string>,
  paths: ReadonlyMap<string, { path: string }>,
  open: (
    unitId: string,
    textLayerId: string,
    review: boolean,
    selection?: FormTextSelection,
    anchor?: HTMLElement,
  ) => Promise<void>,
  before: (ids: readonly string[], go: () => void) => void,
) {
  return {
    languageRanges: (ranges ?? []).map((range) => ({
      ...range,
      label: range.languageId
        ? (shown.get(range.languageId) ?? paths.get(range.languageId)?.path ?? range.languageId)
        : t(locale, 'app.desktopTranscription.languageReview'),
    })) as DisplayLanguageRange[],
    ...(textLayerId && (featureFlags.desktopTextLanguagesEnabled || ranges?.length)
      ? {
          onOpenLanguages: () =>
            before(
              [unitId],
              () =>
                void open(
                  unitId,
                  textLayerId,
                  ranges?.some((range) => range.state === 'pending') === true,
                ),
            ),
        }
      : {}),
  };
}

export function textLanguageMenuItems(
  locale: Locale,
  readOnly: boolean | undefined,
  unitId: string,
  textLayerId: string,
  ranges: TextLanguageRange[],
  selection: FormTextSelection | undefined,
  anchor: HTMLElement | undefined,
  open: (
    unitId: string,
    textLayerId: string,
    review: boolean,
    selection?: FormTextSelection,
    anchor?: HTMLElement,
  ) => Promise<void>,
  before: (go: () => void) => void,
): ContextMenuItem[] {
  const out: ContextMenuItem[] = [];
  if (featureFlags.desktopTextLanguagesEnabled && !readOnly)
    out.push({
      label: t(locale, 'app.desktopTranscription.languageMark'),
      disabled: !selection,
      onClick: () => before(() => void open(unitId, textLayerId, false, selection, anchor)),
    });
  if (ranges.length)
    out.push({
      label: t(
        locale,
        ranges.some((range) => range.state === 'pending')
          ? 'app.desktopTranscription.languageReview'
          : 'app.desktopTranscription.languageDetails',
      ),
      onClick: () =>
        before(
          () =>
            void open(
              unitId,
              textLayerId,
              ranges.some((range) => range.state === 'pending'),
              undefined,
              anchor,
            ),
        ),
    });
  return out;
}
