import { useState } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';

export function ProjectLanguagePicker({
  title,
  options,
  selected,
  disabled,
  error,
  apply,
}: {
  title: string;
  options: { id: string; label: string }[];
  selected?: string[];
  disabled: boolean;
  error?: string | undefined;
  apply: (ids: string[]) => void;
}) {
  const locale = useLocale();
  const [draft, setDraft] = useState<string[] | null>(null);
  const checked = options.filter((item) => draft?.includes(item.id)).map((item) => item.id);
  const close = () => setDraft(null);
  return (
    <>
      <div>
        <PanelButton
          variant="subtle"
          disabled={disabled || !options.length}
          aria-haspopup="dialog"
          aria-invalid={!!error}
          onClick={() => setDraft(selected ?? [])}
        >
          {title}
        </PanelButton>
      </div>
      {error && (
        <span role="alert" className="dialog-field-error">
          {error}
        </span>
      )}
      {draft && (
        <ModalPanel
          isOpen
          hideCloseButton
          title={title}
          onClose={close}
          closeLabel={t(locale, 'app.dashboard.close')}
          footer={
            <>
              <PanelButton variant="ghost" onClick={close}>
                {t(locale, 'app.dashboard.cancel')}
              </PanelButton>
              <PanelButton
                variant="primary"
                disabled={disabled || !checked.length}
                onClick={() => {
                  apply(checked);
                  close();
                }}
              >
                {selected
                  ? t(locale, 'app.creation.confirmLanguages')
                  : tf(locale, 'app.directory.addSelected', { count: checked.length })}
              </PanelButton>
            </>
          }
        >
          <div className="project-language-choices" role="group" aria-label={title}>
            {options.map(({ id, label }) => (
              <label key={id} className="panel-checkbox metadata-range">
                <input
                  type="checkbox"
                  value={id}
                  checked={draft.includes(id)}
                  onChange={(e) =>
                    setDraft(e.target.checked ? [...draft, id] : draft.filter((k) => k !== id))
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </ModalPanel>
      )}
    </>
  );
}
