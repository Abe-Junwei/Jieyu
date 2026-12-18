import { IconTipTrigger } from '../components/ui/IconTip';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { useId, useState } from 'react';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { t, useLocale } from '../i18n';
import { DirectoryInput } from './DirectoryInput';
import { getCountryOptions } from './languageMetadataWorkspace.country';
import type { Place } from '../app/desktopProjectReadPageAccess';
import { RemoveRecord } from './ObservationEditor';
import { parts, directions, parseDms, type Dms, type Axis } from './placeCoordinates';
export type Inputs = Partial<Record<Axis, Dms>>;
export function PlaceFields({
  draft,
  origin,
  raw,
  update,
  remove,
}: {
  draft: Place;
  origin: Place;
  raw: Inputs;
  update: (values: Partial<Place>, inputs?: Inputs) => void;
  remove: () => void;
}) {
  const locale = useLocale(),
    id = useId();
  const [more, setMore] = useState(false);
  const hasPoint = draft.latitude !== null || draft.longitude !== null;
  return (
    <>
      <div className="place-heading">
        <h3>{t(locale, draft.id ? 'app.directory.editPlace' : 'app.directory.addPlace')}</h3>
        <PanelButton
          variant="ghost"
          size="compact"
          disabled={!hasPoint && !Object.keys(raw).length}
          onClick={() => update({ latitude: null, longitude: null }, {})}
        >
          {t(locale, 'app.directory.clear')}
        </PanelButton>
        {draft.id && (
          <IconTipTrigger label={t(locale, 'app.info.moreRecordActions')}>
            <PanelButton
              className="place-icon"
              variant="ghost"
              aria-expanded={more}
              aria-label={t(locale, 'app.info.moreRecordActions')}
              onClick={() => setMore(!more)}
            >
              <JieyuIcon name="EllipsisVertical" className={JIEYU_ICON_INLINE} />
            </PanelButton>
          </IconTipTrigger>
        )}
      </div>
      {more && (
        <div className="place-remove">
          <RemoveRecord remove={remove} />
        </div>
      )}
      <div className="place-fields">
        <FormField label={t(locale, 'app.directory.placeName')}>
          <DirectoryInput
            required={!draft.country_code && !hasPoint}
            pattern={!draft.country_code && !hasPoint ? '.*\\S.*' : undefined}
            value={draft.description ?? ''}
            onChange={(e) => update({ description: e.target.value })}
          />
        </FormField>
        <FormField label={t(locale, 'app.directory.country')}>
          <select
            name="country"
            value={draft.country_code ?? ''}
            onChange={(e) => update({ country_code: e.target.value || null })}
          >
            <option value="">—</option>
            {getCountryOptions(locale).map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </FormField>
        <div className="place-axes">
          {(['latitude', 'longitude'] as const).map((axis) => {
            const label = t(locale, `app.directory.${axis}`);
            const fields = raw[axis] ?? parts(draft[axis], axis);
            const value = parseDms(fields, axis);
            const error =
              value === undefined
                ? t(
                    locale,
                    axis === 'latitude' ? 'app.directory.latError' : 'app.directory.lonError',
                  )
                : value === null && hasPoint
                  ? t(locale, 'app.directory.pairError')
                  : '';
            function change(index: number, text: string) {
              const next: Dms = [...fields];
              next[index] = text;
              const parsed = parseDms(next, axis, origin[axis]);
              update({ [axis]: parsed ?? null }, { ...raw, [axis]: next });
            }
            return (
              <div key={axis}>
                <label className="dialog-field-label" htmlFor={id + axis + 0}>
                  {label}
                </label>
                <div
                  className="place-dms"
                  onBlur={(event) => {
                    if (
                      !event.currentTarget.contains(event.relatedTarget) &&
                      value != null &&
                      raw[axis]
                    ) {
                      const rest = { ...raw };
                      delete rest[axis];
                      update({}, rest);
                    }
                  }}
                  role="group"
                  aria-label={label}
                  aria-invalid={!!error}
                >
                  {(['degrees', 'minutes', 'seconds'] as const).map((part, i) => (
                    <span key={part}>
                      <input
                        id={id + axis + i}
                        aria-label={label + ' ' + t(locale, `app.directory.${part}`)}
                        inputMode={i === 2 ? 'decimal' : 'numeric'}
                        value={fields[i]}
                        placeholder="—"
                        className="place-number"
                        onChange={(e) => change(i, e.target.value)}
                      />
                      {['°', '′', '″'][i]}
                    </span>
                  ))}
                  <select
                    className="place-direction"
                    aria-label={label + ' ' + t(locale, 'app.directory.hemisphere')}
                    value={fields[3]}
                    onChange={(e) => change(3, e.target.value)}
                  >
                    {directions[axis].map((h) => (
                      <option key={h}>{h}</option>
                    ))}
                  </select>
                </div>
                {error && (
                  <span className="dialog-field-error" role="alert">
                    {error}
                  </span>
                )}
              </div>
            );
          })}
          <small>{t(locale, 'app.directory.dms')}</small>
        </div>
      </div>
    </>
  );
}
