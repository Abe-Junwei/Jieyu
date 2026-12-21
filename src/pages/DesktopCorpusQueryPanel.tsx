import { QingEmpty, useQingEmpty } from '../components/QingEmpty';
import { FormField } from '../components/ui/FormField';
import { PanelButton } from '../components/ui/PanelButton';
import type { CorpusQueryHit, CorpusTextSpan } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { formatMsSpan } from '../utils/timeMs';
import { t, tf, useLocale } from '../i18n';
import { useDesktopCorpusQuery } from './useDesktopCorpusQuery';

export function DesktopCorpusQueryPanel(props: {
  host: DesktopReadHost;
  sessionId: string;
  onLocate: (manuscriptId: string, layerId: string, unitId: string) => void;
}) {
  const locale = useLocale();
  const qing = useQingEmpty();
  const query = useDesktopCorpusQuery(props.host, props.sessionId);
  return (
    <div className="desktop-project-read-query">
      <FormField label={t(locale, 'app.desktopRead.queryText')}>
        <input value={query.text} onChange={(event) => query.setText(event.currentTarget.value)} />
      </FormField>
      <FormField label={t(locale, 'app.desktopRead.queryForm')}>
        <input value={query.form} onChange={(event) => query.setForm(event.currentTarget.value)} />
      </FormField>
      <FormField label={t(locale, 'app.desktopRead.queryGloss')}>
        <input
          value={query.gloss}
          onChange={(event) => query.setGloss(event.currentTarget.value)}
        />
      </FormField>
      <FormField label={t(locale, 'app.desktopRead.queryPos')}>
        <input value={query.pos} onChange={(event) => query.setPos(event.currentTarget.value)} />
      </FormField>
      <FormField label={t(locale, 'app.desktopRead.queryLexeme')}>
        <input
          value={query.lexemeId}
          onChange={(event) => query.setLexemeId(event.currentTarget.value)}
        />
      </FormField>
      <FormField label={t(locale, 'app.desktopRead.querySense')}>
        <input
          value={query.senseId}
          onChange={(event) => query.setSenseId(event.currentTarget.value)}
        />
      </FormField>
      <PanelButton onClick={query.search}>{t(locale, 'app.desktopRead.querySearch')}</PanelButton>
      {query.error.length > 0 ? <p role="alert">{query.error}</p> : null}
      {query.searched && query.items.length === 0 && query.error.length === 0 ? (
        qing ? (
          !query.pending ? (
            <QingEmpty scene="search" variant="generic" copy />
          ) : null
        ) : (
          <p>{t(locale, 'app.desktopRead.queryEmpty')}</p>
        )
      ) : null}
      <div className="desktop-project-read-units">
        {query.items.map((item) => (
          <div key={item.unitId}>
            <PanelButton
              onClick={() => props.onLocate(item.manuscriptId, item.layerId, item.unitId)}
            >
              <LocatedText
                label={tf(locale, 'app.desktopRead.queryLocate', {
                  time: querySpan(item.startTime, item.endTime),
                  text: '\u0000',
                })}
                text={item.text}
                spans={item.textSpans}
              />
            </PanelButton>
            {item.hits.map((hit) => (
              <span key={`${hit.kind}:${hit.id}`}>{hitLabel(hit)}</span>
            ))}
          </div>
        ))}
      </div>
      {query.hasMore ? (
        <PanelButton variant="subtle" onClick={query.more}>
          {t(locale, 'app.desktopRead.queryMore')}
        </PanelButton>
      ) : null}
    </div>
  );
}

function LocatedText(props: { label: string; text: string; spans: readonly CorpusTextSpan[] }) {
  const [before, after] = props.label.split('\u0000');
  return (
    <>
      {before}
      <Highlighted text={props.text} spans={props.spans} />
      {after}
    </>
  );
}

function Highlighted(props: { text: string; spans: readonly CorpusTextSpan[] }) {
  if (props.spans.length === 0) return props.text;
  const parts: (string | { start: number; end: number })[] = [];
  let cursor = 0;
  for (const span of props.spans) {
    if (span.start > cursor) parts.push(props.text.slice(cursor, span.start));
    parts.push(span);
    cursor = span.end;
  }
  if (cursor < props.text.length) parts.push(props.text.slice(cursor));
  return parts.map((part) =>
    typeof part === 'string' ? (
      part
    ) : (
      <mark key={part.start}>{props.text.slice(part.start, part.end)}</mark>
    ),
  );
}

function querySpan(start: number | null, end: number | null): string {
  if (start === null || end === null) return '—';
  return formatMsSpan(start, end);
}

function hitLabel(hit: CorpusQueryHit): string {
  const form = hit.form.default ?? Object.values(hit.form)[0] ?? '';
  const gloss = Object.values(hit.gloss).join(' ');
  const sense =
    hit.lexemeId !== undefined && hit.senseId !== undefined ? `${hit.lexemeId}/${hit.senseId}` : '';
  return [form, gloss, hit.pos ?? '', sense].filter((part) => part.length > 0).join(' ');
}
