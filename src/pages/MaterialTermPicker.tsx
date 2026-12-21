import { useState } from 'react';
import type { MaterialTerm } from '../app/desktopProjectReadPageAccess';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';
import { termLabel } from './materialDraft';
import { codeKey } from '../desktop/personCodeKey';
import { roleNames } from '../i18n/dictionaries/participantRoles';
export function MaterialTermPicker({
  terms,
  kind,
  ids,
  change,
  disabled,
}: {
  terms: MaterialTerm[];
  kind: MaterialTerm['kind'];
  ids: string[];
  change: (ids: string[], created?: MaterialTerm) => void;
  disabled: boolean;
}) {
  const locale = useLocale();
  const [label, setLabel] = useState<string | null>(null);
  const choices = terms.filter((term) => term.kind === kind);
  const available = choices.filter((term) => !ids.includes(term.id));
  const normalized = label?.normalize('NFKC').trim();
  const match =
    normalized && !normalized.includes('\0')
      ? choices.find((term) => {
          const labels = term.builtin
            ? [
                term.id,
                ...Object.values(roleNames).flatMap((group) =>
                  Object.entries(group)
                    .filter(([id]) => id === term.id)
                    .map(([, value]) => value),
                ),
              ]
            : [term.label];
          return labels.some((text) => codeKey(text) === codeKey(normalized));
        })
      : undefined;
  const title = t(locale, `app.material.new.${kind}`);
  return (
    <>
      <div className="metadata-source">
        <select
          className="input"
          disabled={disabled || !available.length}
          aria-label={t(locale, `app.material.${kind}`)}
          value=""
          onChange={(e) => change([...ids, e.target.value])}
        >
          <option value="" disabled>
            {t(locale, `app.material.${kind}`)}
          </option>
          {available.map((term) => (
            <option value={term.id} key={term.id}>
              {termLabel(locale, term)}
            </option>
          ))}
        </select>
        <PanelButton
          variant="subtle"
          size="compact"
          icon="Plus"
          disabled={disabled}
          onClick={() => setLabel('')}
        >
          {title}
        </PanelButton>
      </div>
      {ids.length > 0 && (
        <div className="participant-line">
          {ids.map((id) => {
            const term = choices.find((row) => row.id === id);
            const name = term ? termLabel(locale, term) : t(locale, 'app.material.unavailable');
            return (
              <PanelButton
                size="compact"
                disabled={disabled}
                key={id}
                aria-label={tf(locale, 'app.material.remove', { name })}
                onClick={() => change(ids.filter((other) => other !== id))}
              >
                {name} ×
              </PanelButton>
            );
          })}
        </div>
      )}
      {label !== null && (
        <ModalPanel
          isOpen
          hideCloseButton
          title={title}
          onClose={() => setLabel(null)}
          closeLabel={t(locale, 'app.dashboard.close')}
          footer={
            <>
              <PanelButton onClick={() => setLabel(null)}>
                {t(locale, 'app.dashboard.cancel')}
              </PanelButton>
              <PanelButton
                variant="primary"
                disabled={disabled || !label.trim() || !!(match && ids.includes(match.id))}
                onClick={() => {
                  if (match) change([...ids, match.id]);
                  else {
                    const id = crypto.randomUUID();
                    change([...ids, id], {
                      id,
                      kind,
                      label: label.trim(),
                      builtin: false,
                      revision: 0,
                    });
                  }
                  setLabel(null);
                }}
              >
                {t(locale, match ? 'app.material.reuse' : 'app.participant.toDraft')}
              </PanelButton>
            </>
          }
        >
          <label className="dialog-field">
            {title}
            <input
              className="input"
              autoFocus
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          {match && (
            <p role="status">
              {t(locale, ids.includes(match.id) ? 'app.material.selected' : 'app.material.exists')}
            </p>
          )}
        </ModalPanel>
      )}
    </>
  );
}
