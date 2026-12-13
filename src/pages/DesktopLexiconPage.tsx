import { PanelButton } from '../components/ui/PanelButton';
import { DesktopPageHeader } from '../components/ui/DesktopPageHeader';
import { DesktopObjectAssets } from './DesktopObjectAssets';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, useLocale } from '../i18n';
import { filterDesktopLexemes } from './lexicon/desktopLexemeDraft';
import { DesktopLexiconAttachments } from './DesktopLexiconAttachments';
import { useDesktopLexiconController } from './useDesktopLexiconController';
import '../styles/pages/desktop-project-read.css';

export function DesktopLexiconPage({ host }: { host: DesktopReadHost }) {
  const locale = useLocale();
  const lexicon = useDesktopLexiconController(host);
  const [query, setQuery] = useState('');
  const shown = filterDesktopLexemes(lexicon.entries, query);
  const editing = lexicon.creating || lexicon.selectedId.length > 0;

  return (
    <section className="desktop-project-read">
      <DesktopPageHeader title={t(locale, 'workspace.lexicon.title')} />
      {lexicon.sessionId === null ? (
        <Link to="/desktop-project">{t(locale, 'app.desktopRead.openFolder')}</Link>
      ) : null}
      {lexicon.error.length > 0 ? <p role="alert">{lexicon.error}</p> : null}
      <input
        className="input"
        aria-label={t(locale, 'workspace.lexicon.searchPlaceholder')}
        value={query}
        onChange={(event) => {
          setQuery(event.currentTarget.value);
        }}
      />
      {shown.length === 0 ? <p>{t(locale, 'workspace.lexicon.emptyList')}</p> : null}
      <ul className="desktop-project-read-entries">
        {shown.map((entry) => (
          <li key={entry.id}>
            <PanelButton
              variant="choice"
              aria-pressed={lexicon.selectedId === entry.id}
              onClick={() => lexicon.select(entry.id)}
            >
              {entry.headword}
            </PanelButton>
          </li>
        ))}
      </ul>
      <PanelButton type="button" onClick={lexicon.beginCreate}>
        {t(locale, 'workspace.annotation.lexemeCreate')}
      </PanelButton>
      {editing ? (
        <>
          <input
            className="input"
            aria-label={t(locale, 'workspace.annotation.lexemeCreateHeadword')}
            value={lexicon.headword}
            disabled={!lexicon.ready}
            onChange={(event) => {
              lexicon.setHeadword(event.currentTarget.value);
            }}
          />
          <input
            className="input"
            aria-label={t(locale, 'workspace.annotation.lexemeCreateTranslation')}
            value={lexicon.translation}
            disabled={!lexicon.ready}
            onChange={(event) => {
              lexicon.setTranslation(event.currentTarget.value);
            }}
          />
          <PanelButton type="button" disabled={!lexicon.ready} onClick={lexicon.save}>
            {lexicon.creating
              ? t(locale, 'workspace.annotation.lexemeCreateSubmit')
              : t(locale, 'workspace.lexicon.edit.save')}
          </PanelButton>
          {lexicon.sessionId !== null && !lexicon.creating && lexicon.selectedId.length > 0 ? (
            <>
              <DesktopObjectAssets
                host={host}
                sessionId={lexicon.sessionId}
                key={lexicon.selectedId}
                target={{
                  target: { kind: 'lexeme', id: lexicon.selectedId },
                  label: { und: lexicon.headword },
                  context: {},
                  available: true,
                  manuscriptId: null,
                  layerId: null,
                  startMs: null,
                  endMs: null,
                }}
              />
              <DesktopLexiconAttachments
                sessionId={lexicon.sessionId}
                lexemeId={lexicon.selectedId}
                desktopCall={host.desktopCall}
              />
            </>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
