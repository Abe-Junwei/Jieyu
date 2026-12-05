import { useEffect, useId, useRef, useState } from 'react';
import type { DesktopReadHost } from '../../desktop/projectReadHost';
import type { CreationCatalogLanguage } from '../../desktop/creationCatalogTypes';
import type { CreationLanguageLists, CreationRole } from '../../pages/desktopProjectCreationDraft';
import { useDesktopCreationCatalogController } from '../../pages/useDesktopCreationCatalogController';
import { DesktopCreationLanguageRegistration } from './DesktopCreationLanguageRegistration';
import { ModalPanel } from '../ui/ModalPanel';
import { PanelButton } from '../ui/PanelButton';
import { t, tf, useLocale } from '../../i18n';

export function DesktopManuscriptLanguages({
  host,
  initial,
  catalog,
  onApply,
  onClose,
}: {
  host: DesktopReadHost;
  initial: CreationLanguageLists;
  catalog: CreationCatalogLanguage[];
  onApply: (lists: CreationLanguageLists) => void;
  onClose: () => void;
}) {
  const locale = useLocale();
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [lists, setLists] = useState(initial);
  const [role, setRole] = useState<CreationRole>('object');
  const [registering, setRegistering] = useState(false);
  const local = [
    ...new Map(
      [
        ...catalog,
        ...lists.object.map((row) => row.language),
        ...lists.working.map((row) => row.language),
      ].map((entry) => [entry.draftId, entry]),
    ).values(),
  ];
  const search = useDesktopCreationCatalogController(host, locale, lists[role], local);
  const { setOpen } = search;
  useEffect(() => {
    setOpen(true);
  }, [setOpen]);
  const toggle = (language: CreationCatalogLanguage) => {
    requestAnimationFrame(() => {
      const row = Array.from(
        list.current?.querySelectorAll<HTMLInputElement>('input[data-language-id]') ?? [],
      ).find((element) => element.dataset.languageId === language.draftId);
      (row ?? input.current)?.focus();
    });
    setLists((previous) => ({
      ...previous,
      [role]: previous[role].some((row) => row.language.draftId === language.draftId)
        ? previous[role].filter((row) => row.language.draftId !== language.draftId)
        : [...previous[role], { language, orthographyId: null }],
    }));
  };
  return (
    <>
      <ModalPanel
        isOpen={!registering}
        onClose={onClose}
        title={t(locale, 'app.metadata.languages')}
        closeLabel={t(locale, 'app.dashboard.close')}
        className="desktop-creation-dialog"
        titleClassName="creation-dialog-title"
        headerClassName="creation-dialog-header"
        bodyClassName="creation-dialog-body"
        footerClassName="creation-dialog-footer"
        footer={
          <>
            <PanelButton variant="ghost" onClick={onClose}>
              {t(locale, 'app.dashboard.cancel')}
            </PanelButton>
            <PanelButton
              variant="primary"
              disabled={lists.object.length === 0 || lists.working.length === 0}
              onClick={() => onApply(lists)}
            >
              {t(locale, 'app.metadata.apply')}
            </PanelButton>
          </>
        }
      >
        <div
          className="dashboard-tabs"
          role="tablist"
          aria-label={t(locale, 'app.metadata.languages')}
        >
          {(['object', 'working'] as const).map((value) => (
            <button
              key={value}
              role="tab"
              id={`${id}-${value}`}
              data-language-role={value}
              tabIndex={role === value ? 0 : -1}
              aria-controls={`${id}-panel`}
              onKeyDown={(event) => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const next =
                  event.key === 'Home'
                    ? 'object'
                    : event.key === 'End'
                      ? 'working'
                      : role === 'object'
                        ? 'working'
                        : 'object';
                setRole(next);
                search.setQuery('');
                event.currentTarget.parentElement
                  ?.querySelector<HTMLButtonElement>(`[data-language-role="${next}"]`)
                  ?.focus();
              }}
              aria-selected={role === value}
              onClick={() => {
                setRole(value);
                search.setQuery('');
              }}
            >
              <span>
                {t(
                  locale,
                  value === 'object'
                    ? 'app.workspace.objectLanguages'
                    : 'app.workspace.workingLanguages',
                )}
              </span>
            </button>
          ))}
        </div>
        <div
          role="tabpanel"
          id={`${id}-panel`}
          aria-labelledby={`${id}-${role}`}
          className="creation-languages"
        >
          <label className="creation-languages">
            <span className="creation-label">{t(locale, 'app.creation.search')}</span>
            <input
              ref={input}
              autoFocus
              value={search.query}
              onChange={(event) => search.setQuery(event.target.value)}
            />
          </label>
          <p className="creation-hint">
            {tf(locale, 'app.metadata.selected', { count: lists[role].length })}
          </p>
          <div className="metadata-language-list" ref={list}>
            {lists[role].map((row) => (
              <div className="metadata-language-selected" key={row.language.draftId}>
                <label>
                  <input
                    type="checkbox"
                    data-language-id={row.language.draftId}
                    aria-label={row.language.label}
                    checked
                    onChange={() => toggle(row.language)}
                  />
                  <span>
                    <strong>{row.language.label}</strong>
                    <small>{row.language.english}</small>
                  </span>
                  <small>{row.language.iso6393 ?? t(locale, 'app.creation.noIso')}</small>
                </label>
                <label className="metadata-orthography">
                  {t(locale, 'app.creation.orthography')}
                  <select
                    aria-label={`${row.language.label} ${t(locale, 'app.creation.orthography')}`}
                    value={row.orthographyId ?? ''}
                    onChange={(event) =>
                      setLists((previous) => ({
                        ...previous,
                        [role]: previous[role].map((entry) =>
                          entry.language.draftId === row.language.draftId
                            ? { ...entry, orthographyId: event.target.value || null }
                            : entry,
                        ),
                      }))
                    }
                  >
                    <option value="">{t(locale, 'app.creation.noOrthography')}</option>
                    {row.language.orthographies.map((item) => (
                      <option key={item.draftId} value={item.draftId}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ))}
            {search.entries.map((entry) => (
              <label className="metadata-language-candidate" key={entry.draftId}>
                <input
                  type="checkbox"
                  data-language-id={entry.draftId}
                  aria-label={entry.label}
                  checked={false}
                  onChange={() => toggle(entry)}
                />
                <span>
                  <strong>{entry.label}</strong>
                  <small>{entry.english}</small>
                </span>
                <small>{entry.iso6393 ?? t(locale, 'app.creation.noIso')}</small>
              </label>
            ))}
          </div>
          {search.busy && <p role="status">{t(locale, 'app.creation.loading')}</p>}
          {search.failed && (
            <>
              <p role="status">{t(locale, 'app.creation.catalogFailed')}</p>
              <PanelButton onClick={search.retry}>{t(locale, 'app.dashboard.retry')}</PanelButton>
            </>
          )}
          {!search.busy && !search.failed && search.entries.length === 0 && (
            <p className="creation-hint">{t(locale, 'app.creation.empty')}</p>
          )}
          <div className="creation-candidate-actions">
            <PanelButton
              disabled={search.busy || search.failed}
              onClick={() => setRegistering(true)}
            >
              {t(locale, 'app.creation.register')}
            </PanelButton>
            {!search.busy && !search.failed && search.next !== null && (
              <PanelButton variant="primary" onClick={() => void search.more()}>
                {t(locale, 'app.creation.more')}
              </PanelButton>
            )}
          </div>
          <p className="creation-hint">{t(locale, 'app.metadata.languageHint')}</p>
        </div>
      </ModalPanel>
      {registering && (
        <DesktopCreationLanguageRegistration
          onClose={() => setRegistering(false)}
          onSave={(language) => {
            const known =
              local.find(
                (entry) =>
                  entry.draftId === language.draftId ||
                  (entry.iso6393 !== null && entry.iso6393 === language.iso6393),
              ) ?? language;
            if (!lists[role].some((row) => row.language.draftId === known.draftId)) toggle(known);
            setRegistering(false);
          }}
        />
      )}
    </>
  );
}
