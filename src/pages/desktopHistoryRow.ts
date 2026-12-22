import type { Summary } from '../hooks/desktop/useDesktopHistorySummary';
import { t, tf, type Locale } from '../i18n';

type Row = Summary['rows'][number];
type People = NonNullable<Row['people']>;

function segmentLabel(locale: Locale, change: People) {
  const { segments, segmentCount } = change;
  if (!segmentCount) return '';
  if (segmentCount === 1 && !segments.length) return t(locale, 'app.history.oneSegment');
  if (segments.length !== segmentCount)
    return tf(locale, 'app.history.segmentCount', { count: segmentCount });
  if (segments.length === 1) return tf(locale, 'app.history.segment', { number: segments[0]! });
  const numbers = new Intl.ListFormat(locale).format(segments.map(String));
  return tf(locale, 'app.history.segments', { numbers });
}

function peopleLabel(locale: Locale, change: People) {
  const { identities, areas, action, proof } = change;
  const list = new Intl.ListFormat(locale);
  const names = list.format(
    identities.map(({ alias, code }) => (alias ? alias + ' ' + code : code)),
  );
  const segments = segmentLabel(locale, change);
  const fields = areas.length
    ? tf(locale, 'app.history.areas', {
        areas: list.format(areas.map((area) => t(locale, `app.history.area.${area}`))),
      })
    : '';
  const link = proof ? t(locale, `app.history.proof.${proof}`) : '';
  const detail =
    fields && link ? tf(locale, 'app.history.combined', { fields, proof: link }) : fields || link;
  const title = [t(locale, `app.history.person.${action}`), names || segments]
    .filter(Boolean)
    .join(' · ');
  return { title, detail: detail || (names ? segments : '') };
}

// While a write or receipt is unresolved, the previous exposure rules may no longer hold.
export function historyRowLabel(locale: Locale, row: Row | null, pending: boolean) {
  if (!row) return { title: t(locale, 'app.history.initial'), detail: '' };
  if (row.people) {
    if (!pending) return peopleLabel(locale, row.people);
    // Keep the action and positions recognizable without retaining identity or profile details.
    return peopleLabel(locale, {
      action: row.people.action,
      segments: row.people.segments,
      segmentCount: row.people.segmentCount,
      identities: [],
      areas: [],
    });
  }
  if (row.change) return { title: t(locale, `app.history.change.${row.change}`), detail: '' };
  const action = t(locale, row.renamed ? 'app.history.rename' : `app.history.kind.${row.kind}`);
  const title = [
    action,
    !pending && row.material,
    row.segment && tf(locale, 'app.history.segment', { number: row.segment }),
  ]
    .filter(Boolean)
    .join(' · ');
  return { title, detail: '' };
}
