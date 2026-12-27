import { PanelFeedback } from '../components/ui/PanelFeedback';
import { QingEmpty } from '../components/QingEmpty';
import { PanelButton } from '../components/ui/PanelButton';
import { DesktopPageHeader } from '../components/ui/DesktopPageHeader';
import { DesktopObjectAssets } from './DesktopObjectAssets';
import { FormField } from '../components/ui/FormField';
import { useId, useRef, useState } from 'react';
import { DesktopClosedProject } from './DesktopReadEmpty';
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
  const fieldId = useId();
  const head = useRef<HTMLInputElement>(null);
  const sense = useRef<HTMLInputElement>(null);
  const editing = lexicon.creating || lexicon.selectedId.length > 0;

  const showEmpty = shown.length === 0 && lexicon.entriesLoaded && !editing && !lexicon.error;
  const createButton = (
    <PanelButton type="button" onClick={lexicon.beginCreate}>
      {t(locale, 'workspace.annotation.lexemeCreate')}
    </PanelButton>
  );
  if (lexicon.sessionId === null) {
    return (
      <section className="desktop-project-read">
        <DesktopPageHeader title={t(locale, 'workspace.lexicon.title')} />
        <DesktopClosedProject />
      </section>
    );
  }
  return (
    <section className="desktop-project-read">
      <DesktopPageHeader title={t(locale, 'workspace.lexicon.title')} />
      {lexicon.error.length > 0 ? (
        <PanelFeedback level="error" role="alert">
          {lexicon.error}
        </PanelFeedback>
      ) : null}
      <input
        className="input"
        aria-label={t(locale, 'workspace.lexicon.searchPlaceholder')}
        value={query}
        onChange={(event) => {
          setQuery(event.currentTarget.value);
        }}
      />
      {showEmpty ? (
        query.trim() ? (
          <QingEmpty scene="search" variant="generic" copy>
            {createButton}
          </QingEmpty>
        ) : (
          <QingEmpty scene="dictionary" copy>
            {createButton}
          </QingEmpty>
        )
      ) : null}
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
      {!showEmpty && (lexicon.entriesLoaded || lexicon.error || editing) && createButton}
      {editing ? (
        <>
          {(['headword', 'translation'] as const).map((field) => {
            const isHead = field === 'headword';
            const invalid = lexicon.attempted && !lexicon[field].trim();
            const id = fieldId + field;
            return (
              <FormField
                key={field}
                htmlFor={id}
                label={t(
                  locale,
                  isHead
                    ? 'workspace.annotation.lexemeCreateHeadword'
                    : 'workspace.annotation.lexemeCreateTranslation',
                )}
                error={
                  invalid ? (
                    <span role="alert" id={id + '-error'}>
                      {t(
                        locale,
                        isHead
                          ? 'workspace.lexicon.edit.headwordRequired'
                          : 'workspace.lexicon.edit.translationRequired',
                      )}
                    </span>
                  ) : undefined
                }
              >
                <input
                  id={id}
                  ref={isHead ? head : sense}
                  className="input"
                  aria-invalid={invalid}
                  aria-describedby={invalid ? id + '-error' : undefined}
                  value={lexicon[field]}
                  disabled={!lexicon.ready}
                  onChange={(event) =>
                    (isHead ? lexicon.setHeadword : lexicon.setTranslation)(
                      event.currentTarget.value,
                    )
                  }
                />
              </FormField>
            );
          })}
          {lexicon.saveError && (
            <PanelFeedback level="error" role="alert">
              {lexicon.saveError}
            </PanelFeedback>
          )}
          <PanelButton
            type="button"
            disabled={!lexicon.ready}
            onClick={() => {
              lexicon.save();
              if (!lexicon.headword.trim()) head.current?.focus();
              else if (!lexicon.translation.trim()) sense.current?.focus();
            }}
          >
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
