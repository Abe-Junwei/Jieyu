import { featureFlags } from '../ai/config/featureFlags';
import { ProfileNavigation, ParticipantSegmentLink } from './ParticipantSegmentLink';
import { useContext, useRef, useState } from 'react';
import type { ParticipantDetail } from '../app/desktopProjectReadPageAccess';
import { DesktopTabs } from '../components/ui/DesktopTabs';
import { PanelButton } from '../components/ui/PanelButton';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { t, tf, useLocale } from '../i18n';
import { roleTitle } from './ParticipantRoles';

const types = ['audio', 'video', 'manuscript', 'image', 'document', 'other'] as const;
const duration = (ms: number) =>
  [ms / 3600000, (ms / 60000) % 60, (ms / 1000) % 60]
    .map((v) => String(Math.floor(v)).padStart(2, '0'))
    .join(':');
export function ParticipantMaterials({
  detail,
}: {
  detail: Pick<ParticipantDetail, 'id' | 'durationMs' | 'materials'>;
}) {
  const locale = useLocale();
  const mark = useContext(ProfileNavigation)?.memory.material;
  const origin = mark?.personId === detail.id ? mark : null;
  const rows = detail.materials;
  const filter = (kind: string) =>
    rows.filter((row) => kind === 'all' || kind === (types.find((k) => k === row.kind) ?? 'other'));
  const title = t(locale, 'app.participant.materials');
  const [requestedType, select] = useState(() =>
    origin && filter(origin.type).length ? origin.type : 'all',
  );
  const type = filter(requestedType).length ? requestedType : 'all';
  const group = filter(type);
  const [requestedPage, show] = useState(() =>
    Math.max(0, Math.floor(group.findIndex((item) => item.id === origin?.manuscriptId) / 5)),
  );
  const last = Math.max(0, Math.ceil(group.length / 5) - 1);
  const page = Math.min(requestedPage, last);
  if (requestedType !== type) select(type);
  if (page !== requestedPage) show(page);
  const table = useRef<HTMLDivElement>(null);
  const previous = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const changePage = (index: number) => {
    show(index);
    if (index === 0 || index === last) {
      const button = index === 0 ? next : previous;
      const origin = index === 0 ? previous.current : next.current;
      requestAnimationFrame(() => {
        if (document.activeElement === document.body || document.activeElement === origin)
          button.current?.focus();
      });
    }
  };
  const start = page * 5;
  const items = (['all', ...types] as const)
    .map((id) => ({ id, label: t(locale, `app.participant.${id}`) + ' ' + filter(id).length }))
    .filter((item) => filter(item.id).length);
  const count = (key: 'spoken' | 'addressed') => rows.reduce((n, row) => n + row[key], 0);
  return (
    <div className="participant-materials">
      <FormDisclosure
        initial={!!origin}
        title={title}
        caption={
          rows.length === 0 ? '' : tf(locale, 'app.participant.amount', { count: rows.length })
        }
      >
        {!rows.length ? (
          <p>{t(locale, 'app.participant.none')}</p>
        ) : (
          <>
            <div className="participant-line">
              <span>{tf(locale, 'app.participant.spoken', { count: count('spoken') })}</span>
              <span>{tf(locale, 'app.participant.addressed', { count: count('addressed') })}</span>
              <span>
                {tf(locale, 'app.participant.time', { duration: duration(detail.durationMs) })}
              </span>
            </div>
            <p>
              {t(locale, 'app.participant.interval')}{' '}
              {rows.some((row) => row.unknownTime) && t(locale, 'app.participant.unknownTime')}
            </p>
            <div
              key={page}
              ref={table}
              className="participant-table"
              role="region"
              aria-label={title}
              tabIndex={0}
            >
              <DesktopTabs
                prefix="participant-material"
                appearance="underline"
                label={title}
                items={items}
                value={type}
                onChange={(id) => {
                  select(id);
                  show(0);
                  // Resetting a later page remounts the scroll region, including the tab strip.
                  if (page !== 0)
                    requestAnimationFrame(() => {
                      if (document.activeElement === document.body)
                        table.current
                          ?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')
                          ?.focus();
                    });
                }}
              />
              <div
                role="tabpanel"
                id={'participant-material-' + type}
                aria-labelledby={'participant-material-' + type + '-tab'}
              >
                <table>
                  <thead>
                    <tr>
                      {(['material', 'work', 'date', 'says', 'hears', 'duration'] as const).map(
                        (key) => (
                          <th scope="col" key={key}>
                            {t(locale, `app.participant.${key}`)}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {group.slice(start, start + 5).map((row) => (
                      <tr key={row.kind + '/' + row.id}>
                        <td>{row.label}</td>
                        <td>
                          {row.roles.map((role) => roleTitle(locale, role)).join(' · ') || '—'}
                        </td>
                        <td>{row.collectedOn || '—'}</td>
                        {(['spoken', 'addressed'] as const).map((role) => (
                          <td key={role}>
                            {featureFlags.desktopInterlocutorsEnabled &&
                            row[role] > 0 &&
                            detail.id &&
                            row.kind === 'manuscript' ? (
                              <ParticipantSegmentLink
                                type={type}
                                name={row.label}
                                count={row[role]}
                                role={role}
                                manuscriptId={row.id}
                                personId={detail.id}
                              />
                            ) : (
                              row[role] || '—'
                            )}
                          </td>
                        ))}
                        <td>{row.durationMs ? duration(row.durationMs) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            {group.length > 5 && (
              <div className="participant-line">
                <PanelButton
                  variant="subtle"
                  size="compact"
                  ref={previous}
                  disabled={!page}
                  onClick={() => changePage(page - 1)}
                >
                  {t(locale, 'app.participant.prev')}
                </PanelButton>
                <span role="status">
                  {start + 1} – {Math.min(start + 5, group.length)} / {group.length}
                </span>
                <PanelButton
                  variant="subtle"
                  size="compact"
                  ref={next}
                  disabled={page === last}
                  onClick={() => changePage(page + 1)}
                >
                  {t(locale, 'app.participant.next')}
                </PanelButton>
              </div>
            )}
          </>
        )}
      </FormDisclosure>
    </div>
  );
}
