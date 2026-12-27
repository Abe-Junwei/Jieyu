import { PanelFeedback } from '../components/ui/PanelFeedback';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { DesktopPageHeader } from '../components/ui/DesktopPageHeader';
import { useState } from 'react';
import { DesktopClosedProject, DesktopNoUnits } from './DesktopReadEmpty';
import type { ContentNoteCategory } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { DesktopProjectReadSelection } from './DesktopProjectReadSelection';
import { t, tf, useLocale } from '../i18n';
import { useDesktopAnnotationLexemeLinks } from './useDesktopAnnotationLexemeLinks';
import { useDesktopAnnotationWords } from './useDesktopAnnotationWords';
import { DesktopAnchoredNoteField } from './DesktopAnchoredNoteField';
import { useDesktopProjectReadController } from './useDesktopProjectReadController';
import '../styles/pages/desktop-project-read.css';

const CATEGORIES = [
  'comment',
  'question',
  'todo',
  'linguistic',
  'fieldwork',
  'correction',
  'topic',
] as const satisfies readonly ContentNoteCategory[];

export function DesktopAnnotationPage({ host }: { host: DesktopReadHost }) {
  const locale = useLocale();
  const read = useDesktopProjectReadController(host, false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const words = useDesktopAnnotationWords(host, read.sessionId, selectedId);
  const links = useDesktopAnnotationLexemeLinks(host, read.sessionId, selectedId);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState<ContentNoteCategory>('comment');
  const [body, setBody] = useState('');
  const selected = read.model?.units.find((unit) => unit.id === selectedId);
  const lexemeLinkFields = (id: string, form: string, gloss: string) => (
    <>
      {links.links
        .filter((link) => link.tokenId === id)
        .map((link) => (
          <span key={link.senseId}>
            {link.headword === null
              ? t(locale, 'workspace.annotation.lexemeBroken')
              : tf(locale, 'workspace.annotation.lexemeLinked', { lemma: link.headword })}
          </span>
        ))}
      <input
        className="input"
        aria-label={`${t(locale, 'workspace.annotation.lexemeLinkLabel')}: ${form}`}
        value={links.drafts[id] ?? ''}
        onChange={(event) => {
          const value = event.currentTarget.value;
          links.setDrafts((current) => ({ ...current, [id]: value }));
        }}
      />
      <PanelButton
        variant="subtle"
        size="compact"
        type="button"
        aria-label={`${t(locale, 'workspace.annotation.lexemeLink')}: ${form}`}
        onClick={() => links.submit(id)}
      >
        {t(locale, 'workspace.annotation.lexemeLink')}
      </PanelButton>
      <PanelButton
        variant="subtle"
        size="compact"
        type="button"
        aria-label={`${t(locale, 'workspace.annotation.lexemeUnlink')}: ${form}`}
        onClick={() => links.clear(id)}
      >
        {t(locale, 'workspace.annotation.lexemeUnlink')}
      </PanelButton>
      {links.choices?.tokenId === id
        ? links.choices.senses.map((sense) => (
            <PanelButton key={sense.id} type="button" onClick={() => links.choose(id, sense.id)}>
              {tf(locale, 'workspace.annotation.chooseSense', { label: sense.label })}
            </PanelButton>
          ))
        : null}
      <PanelButton
        variant="subtle"
        size="compact"
        type="button"
        aria-label={`${t(locale, 'workspace.annotation.lexemeCreate')}: ${form}`}
        onClick={() => links.beginCreate(id, form, gloss)}
      >
        {t(locale, 'workspace.annotation.lexemeCreate')}
      </PanelButton>
      {links.creating?.targetId === id ? (
        <>
          <input
            className="input"
            aria-label={`${t(locale, 'workspace.annotation.lexemeCreateHeadword')}: ${form}`}
            value={links.creating.headword}
            onChange={(event) => {
              const value = event.currentTarget.value;
              links.setCreating((current) =>
                current?.targetId === id ? { ...current, headword: value } : current,
              );
            }}
          />
          <input
            className="input"
            aria-label={`${t(locale, 'workspace.annotation.lexemeCreateTranslation')}: ${form}`}
            value={links.creating.translation}
            onChange={(event) => {
              const value = event.currentTarget.value;
              links.setCreating((current) =>
                current?.targetId === id ? { ...current, translation: value } : current,
              );
            }}
          />
          <PanelButton
            type="button"
            aria-label={`${t(locale, 'workspace.annotation.lexemeCreateSubmit')}: ${form}`}
            onClick={() => links.create()}
          >
            {t(locale, 'workspace.annotation.lexemeCreateSubmit')}
          </PanelButton>
        </>
      ) : null}
    </>
  );

  return (
    <section className="desktop-project-read">
      <DesktopPageHeader title={t(locale, 'workspace.annotation.title')} />
      {read.sessionId === null ? <DesktopClosedProject /> : null}
      {read.error || words.error || links.error ? (
        <PanelFeedback level="error" role="alert">
          {read.error || words.error || links.error}
        </PanelFeedback>
      ) : null}
      {read.model === null && read.sessionId !== null && !read.error ? (
        <p>{t(locale, 'workspace.annotation.loading')}</p>
      ) : null}
      {read.model === null ? null : (
        <>
          <DesktopProjectReadSelection
            model={read.model}
            selectedId={selectedId}
            onManuscript={(id) => {
              setSelectedId(null);
              setEditingId(null);
              setBody('');
              read.selectManuscript(id);
            }}
            onUnit={(id) => {
              setSelectedId(id);
              setEditingId(null);
              setBody('');
            }}
          />
          {read.model.units.length === 0 ? (
            <DesktopNoUnits
              hasManuscripts={read.model.manuscripts.length > 0}
              pendingOrFailed={
                read.selectionPending || Boolean(read.error || words.error || links.error)
              }
            />
          ) : null}
          {selected === undefined ? null : (
            <div className="desktop-project-read-units desktop-project-read-details">
              <p>{selected.text}</p>
              <ul>
                {words.words.map((word) => (
                  <li key={word.id}>
                    <span>{word.form}</span>
                    <input
                      className="input"
                      aria-label={`${t(locale, 'workspace.annotation.glossLabel')}: ${word.form}`}
                      defaultValue={word.gloss[words.glossKey] ?? ''}
                      onBlur={(event) => {
                        words.setGloss(word.id, event.currentTarget.value.trim());
                      }}
                    />
                    <input
                      className="input"
                      aria-label={`${t(locale, 'workspace.annotation.posLabel')}: ${word.form}`}
                      defaultValue={word.pos}
                      onBlur={(event) => {
                        words.setPos(word.id, event.currentTarget.value.trim());
                      }}
                    />
                    {lexemeLinkFields(word.id, word.form, word.gloss[words.glossKey] ?? '')}
                    {read.sessionId === null ? null : (
                      <DesktopAnchoredNoteField
                        sessionId={read.sessionId}
                        unitId={selected.id}
                        targetId={word.id}
                        kind="token"
                        form={word.form}
                        desktopCall={host.desktopCall}
                      />
                    )}
                  </li>
                ))}
              </ul>
              <PanelButton
                variant="subtle"
                type="button"
                disabled={words.words.length > 0}
                onClick={() => words.segment()}
              >
                {t(locale, 'workspace.annotation.segmentWords')}
              </PanelButton>
              <ul>
                {words.morphemes.map((morpheme) => (
                  <li key={morpheme.id}>
                    <span>{morpheme.form}</span>
                    <input
                      className="input"
                      aria-label={`${t(locale, 'workspace.annotation.morphemeGlossLabel')}: ${morpheme.form}`}
                      defaultValue={morpheme.gloss[words.glossKey] ?? ''}
                      onBlur={(event) => {
                        words.setMorphemeGloss(morpheme.id, event.currentTarget.value.trim());
                      }}
                    />
                    {lexemeLinkFields(
                      morpheme.id,
                      morpheme.form,
                      morpheme.gloss[words.glossKey] ?? '',
                    )}
                    {read.sessionId === null ? null : (
                      <DesktopAnchoredNoteField
                        sessionId={read.sessionId}
                        unitId={selected.id}
                        targetId={morpheme.id}
                        kind="morpheme"
                        form={morpheme.form}
                        desktopCall={host.desktopCall}
                      />
                    )}
                  </li>
                ))}
              </ul>
              <PanelButton
                variant="subtle"
                type="button"
                disabled={words.words.length === 0 || words.morphemes.length > 0}
                onClick={() => words.segmentMorphemes()}
              >
                {t(locale, 'workspace.annotation.morphemeSeed')}
              </PanelButton>
              <ul>
                {read.notes
                  .filter((note) => note.unitId === selected.id && note.view === null)
                  .map((note) => (
                    <li key={note.id}>
                      <span>
                        {note.category === null
                          ? null
                          : `${t(locale, `workspace.annotation.noteCategory.${note.category}`)}: `}
                        {note.text}
                      </span>
                      <PanelButton
                        variant="subtle"
                        size="compact"
                        type="button"
                        aria-label={`${t(locale, 'msg.notePanel.editNote')}: ${note.text}`}
                        onClick={() => {
                          setEditingId(note.id);
                          setBody(note.text);
                          setCategory(note.category ?? 'comment');
                        }}
                      >
                        {t(locale, 'msg.notePanel.editNote')}
                      </PanelButton>
                      <PanelButton
                        variant="danger-subtle"
                        size="compact"
                        type="button"
                        aria-label={`${t(locale, 'msg.notePanel.deleteNote')}: ${note.text}`}
                        onClick={() => {
                          void read.deleteUnitNote(note.id).then((deleted) => {
                            if (!deleted || editingId !== note.id) return;
                            setEditingId(null);
                            setBody('');
                          });
                        }}
                      >
                        {t(locale, 'msg.notePanel.deleteNote')}
                      </PanelButton>
                    </li>
                  ))}
              </ul>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const saving =
                    editingId === null
                      ? read.saveCategorizedUnitNote(selected.id, body, category)
                      : read.updateCategorizedUnitNote(editingId, body, category);
                  void saving.then((saved) => {
                    if (!saved) return;
                    setBody('');
                    setEditingId(null);
                  });
                }}
              >
                <FormField label={t(locale, 'workspace.annotation.tagLabel')}>
                  <select
                    value={category}
                    onChange={(event) => setCategory(event.target.value as ContentNoteCategory)}
                  >
                    {CATEGORIES.map((value) => (
                      <option key={value} value={value}>
                        {t(locale, `workspace.annotation.noteCategory.${value}`)}
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField label={t(locale, 'app.desktopRead.note')}>
                  <textarea value={body} onChange={(event) => setBody(event.target.value)} />
                </FormField>
                <PanelButton type="submit" disabled={body.trim().length === 0}>
                  {t(locale, 'app.desktopRead.saveNote')}
                </PanelButton>
                {editingId === null ? null : (
                  <PanelButton
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setBody('');
                    }}
                  >
                    {t(locale, 'msg.notePanel.cancel')}
                  </PanelButton>
                )}
              </form>
            </div>
          )}
        </>
      )}
    </section>
  );
}
