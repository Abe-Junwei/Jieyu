import { useState } from 'react';
import { ContextMenu } from '../components/ContextMenu';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import type { Metric, Observation } from '../app/desktopProjectReadPageAccess';
import { PanelButton } from '../components/ui/PanelButton';
import { metrics } from '../desktop/languageMetrics';
import { t, useLocale } from '../i18n';
import { fieldLabel, profileDisplayValue } from './LanguageProfileField';

export function ObservationTable({
  kind,
  rows,
  open,
}: {
  kind: Metric;
  rows: Observation[];
  open: (key: string, row: Observation, action?: 'prefer' | 'remove') => void;
}) {
  const locale = useLocale();
  const [menu, setMenu] = useState<{
    row: Observation;
    button: HTMLButtonElement;
    x: number;
    y: number;
  } | null>(null);
  const unknown = t(locale, 'app.directory.unknown');
  return (
    <>
      <div className="metric-scroll">
        <table
          className="observation-table metric-table"
          data-kind={kind}
          aria-label={t(locale, `app.directory.${kind}`)}
        >
          <thead>
            <tr>
              <th scope="col">{t(locale, 'app.info.year')}</th>
              <th scope="col">{t(locale, 'app.info.source')}</th>
              {kind === 'population' ? (
                <>
                  <th scope="col">{t(locale, 'app.info.first')}</th>
                  <th scope="col">{t(locale, 'app.info.second')}</th>
                  <th scope="col">{fieldLabel(locale, 'speaker_trend')}</th>
                </>
              ) : kind === 'vitality' ? (
                metrics[kind].map((key) => (
                  <th scope="col" key={key}>
                    {fieldLabel(locale, key)}
                  </th>
                ))
              ) : (
                <th scope="col">{t(locale, `app.directory.${kind}`)}</th>
              )}
              <th scope="col" aria-label={t(locale, 'app.info.actions')} />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const value = (key: string) =>
                r.values[key] == null
                  ? unknown
                  : profileDisplayValue(locale, key, String(r.values[key]));
              const identity = [r.year ?? unknown, r.source].filter(Boolean).join(' · ');
              return (
                <tr key={r.id}>
                  <th scope="row">{r.year ?? unknown}</th>
                  <td>
                    <span>{r.source || unknown}</span>
                    {r.is_preferred === 1 && (
                      <span className="observation-preferred">
                        {t(locale, 'app.directory.preferredLabel')}
                      </span>
                    )}
                  </td>
                  {metrics[kind].map((key) => (
                    <td key={key}>
                      {value(key)}
                      {kind === 'literacy' && r.values[key] != null && '%'}
                    </td>
                  ))}
                  <td>
                    <div className="observation-actions">
                      <PanelButton
                        aria-label={t(locale, 'app.directory.edit') + ' · ' + identity}
                        id={'observation-' + r.id}
                        size="compact"
                        variant="subtle"
                        onClick={() => open(r.id, r)}
                      >
                        {t(locale, 'app.directory.edit')}
                      </PanelButton>
                      {r.is_preferred === 1 ? (
                        <PanelButton
                          variant="subtle"
                          size="compact"
                          id={'observation-more-' + r.id}
                          aria-label={t(locale, 'app.directory.delete') + ' · ' + identity}
                          onClick={() => open(r.id, r, 'remove')}
                        >
                          {t(locale, 'app.directory.delete')}
                        </PanelButton>
                      ) : (
                        <button
                          type="button"
                          className="icon-btn"
                          id={'observation-more-' + r.id}
                          aria-label={t(locale, 'app.info.moreRecordActions') + ' · ' + identity}
                          aria-haspopup="menu"
                          aria-expanded={menu?.row.id === r.id}
                          onClick={({ currentTarget: button }) => {
                            const box = button.getBoundingClientRect();
                            setMenu({ row: r, button, x: box.left, y: box.bottom });
                          }}
                        >
                          <JieyuIcon name="EllipsisVertical" className={JIEYU_ICON_INLINE} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => {
            setMenu(null);
            menu.button.focus();
          }}
          items={[
            {
              label: t(locale, 'app.info.prefer'),
              onClick: () => open(menu.row.id, menu.row, 'prefer'),
            },
            {
              label: t(locale, 'app.directory.delete'),
              danger: true,
              separatorBefore: true,
              onClick: () => open(menu.row.id, menu.row, 'remove'),
            },
          ]}
        />
      )}
    </>
  );
}
