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
  const unknown = t(locale, 'app.directory.unknown');
  return (
    <table
      className="observation-table metric-table"
      data-kind={kind}
      aria-label={t(locale, `app.directory.${kind}`)}
    >
      <thead>
        <tr>
          <th scope="col">{t(locale, 'app.info.yearSource')}</th>
          {kind === 'population' ? (
            <>
              <th scope="col">{t(locale, 'app.info.first')}</th>
              <th scope="col">{t(locale, 'app.info.second')}</th>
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
          <th scope="col">{t(locale, 'app.info.actions')}</th>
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
              <th scope="row">
                <span>
                  {r.year ?? unknown}　{r.source}
                </span>
                {r.is_preferred === 1 && (
                  <span className="observation-preferred">
                    {t(locale, 'app.directory.preferredLabel')}
                  </span>
                )}
              </th>
              {kind === 'population' ? (
                <>
                  <td>
                    {value('speaker_count_l1')}
                    <small>
                      {t(locale, 'app.info.trend')} · {value('speaker_trend')}
                    </small>
                  </td>
                  <td>{value('speaker_count_l2')}</td>
                </>
              ) : (
                metrics[kind].map((key) => (
                  <td key={key}>
                    {value(key)}
                    {kind === 'literacy' && r.values[key] != null && '%'}
                  </td>
                ))
              )}
              <td>
                <div className="observation-actions">
                  {r.is_preferred !== 1 && (
                    <PanelButton
                      size="compact"
                      variant="ghost"
                      className="observation-prefer"
                      id={'observation-prefer-' + r.id}
                      aria-label={t(locale, 'app.info.prefer') + ' · ' + identity}
                      onClick={() => open(r.id, r, 'prefer')}
                    >
                      {t(locale, 'app.info.prefer')}
                    </PanelButton>
                  )}
                  <PanelButton
                    aria-label={t(locale, 'app.directory.edit') + ' · ' + identity}
                    id={'observation-' + r.id}
                    size="compact"
                    variant="ghost"
                    onClick={() => open(r.id, r)}
                  >
                    {t(locale, 'app.directory.edit')}
                  </PanelButton>
                  <PanelButton
                    size="compact"
                    variant="ghost"
                    id={'observation-remove-' + r.id}
                    aria-label={t(locale, 'app.directory.delete') + ' · ' + identity}
                    onClick={() => open(r.id, r, 'remove')}
                  >
                    {t(locale, 'app.directory.delete')}
                  </PanelButton>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
