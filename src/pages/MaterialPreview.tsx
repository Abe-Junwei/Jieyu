import { useState } from 'react';
import type { MaterialEdit, MaterialPerson } from '../app/desktopProjectReadPageAccess';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { changes } from './materialDraft';
import { t, useLocale } from '../i18n';

export function MaterialPreview({
  draft,
  candidates,
  origin,
  person,
  role,
  close,
  apply,
  busy,
}: {
  draft: MaterialEdit;
  candidates: MaterialPerson[];
  origin: 'source' | 'timeline';
  person: (id: string) => string;
  role: (id: string) => string;
  close: () => void;
  apply: (rows: MaterialPerson[]) => void;
  busy: boolean;
}) {
  const locale = useLocale();
  const rows = changes(draft, candidates);
  const [selected, set] = useState<MaterialPerson[]>([]);
  return (
    <ModalPanel
      isOpen
      hideCloseButton
      title={t(locale, `app.material.${origin}`)}
      closeDisabled={busy}
      onClose={close}
      closeLabel={t(locale, 'app.dashboard.close')}
      footer={
        <>
          <PanelButton disabled={busy} onClick={close}>
            {t(locale, 'app.dashboard.cancel')}
          </PanelButton>
          <PanelButton
            variant="primary"
            disabled={busy || !selected.length}
            onClick={() => apply(selected)}
          >
            {t(locale, 'app.material.join')}
          </PanelButton>
        </>
      }
    >
      {rows.length === 0 && <p role="status">{t(locale, 'app.material.noChanges')}</p>}
      {candidates
        .filter((c) => !rows.some((change) => change.personId === c.personId))
        .map((row) => (
          <p key={row.personId}>
            {person(row.personId)} · {t(locale, 'app.material.existing')}
          </p>
        ))}
      {rows.map((row) => {
        const found = selected.find((p) => p.personId === row.personId);
        const rest = selected.filter((p) => p.personId !== row.personId);
        const adding = !draft.people.some((p) => p.personId === row.personId);
        return (
          <section key={row.personId} className="metadata-capture">
            <label className="panel-checkbox metadata-range">
              <input
                type="checkbox"
                disabled={busy}
                checked={!!found}
                onChange={() => set(found ? rest : [...rest, row])}
              />
              {person(row.personId)} ·{' '}
              {t(locale, adding ? 'app.material.addPerson' : 'app.material.addRole')}
            </label>
            <div className="participant-line">
              {row.roles.map((id) => (
                <label key={id} className="panel-checkbox metadata-range">
                  <input
                    type="checkbox"
                    disabled={busy || !found}
                    checked={!!found?.roles.includes(id)}
                    onChange={(e) => {
                      if (!found) return;
                      const roles = e.target.checked
                        ? [...found.roles, id]
                        : found.roles.filter((item) => item !== id);
                      set(adding || roles.length ? [...rest, { ...found, roles }] : rest);
                    }}
                  />
                  {role(id)}
                </label>
              ))}
            </div>
          </section>
        );
      })}
    </ModalPanel>
  );
}
