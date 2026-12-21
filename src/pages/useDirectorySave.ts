import { useDesktopFormToast } from '../hooks/desktop/useDesktopFormToast';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { EDIT_OUTCOME_UNKNOWN } from '../app/desktopProjectReadPageAccess';
import type { useEditorFocus } from '../hooks/ui/useEditorFocus';
import { useLocale, t, tf } from '../i18n';
import { projectLanguagePaths } from './projectLanguagePaths';
import type { DirectoryContext, DirectoryResult } from './DesktopLanguageDirectory';

export function useDirectorySave(
  model: DirectoryContext['model'],
  editing: string,
  focus: ReturnType<typeof useEditorFocus>,
  detailRef: RefObject<HTMLElement | null>,
  saved: (result: DirectoryResult) => void,
) {
  const locale = useLocale();
  const { showToast, clearToast } = useDesktopFormToast();
  useEffect(() => {
    clearToast();
  }, [editing, clearToast]);
  const { snapshot, nodes } = model;
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [retrySave, setRetrySave] = useState<(() => void) | null>(null);
  const [failure, setFailure] = useState('');
  const submitted = useRef<Promise<import('../desktop/projectClose').DraftResult> | null>(null);
  const run: DirectoryContext['run'] = (write) => {
    submitted.current = perform(write, crypto.randomUUID());
  };
  const perform = async (
    write: Parameters<DirectoryContext['run']>[0],
    operationId: string,
  ): Promise<import('../desktop/projectClose').DraftResult> => {
    if (lock.current || !snapshot) return 'saveFailed';
    lock.current = true;
    clearToast();
    setBusy(true);
    model.setRecordOpen(true);
    setFailure('');
    try {
      const result = await write(operationId);
      setRetrySave(null);
      await model.refreshDirectory(result?.revision ?? snapshot.revision);
      if (result?.switched) {
        model.setRecordOpen(false);
        focus(detailRef, '[role=switch]');
        return 'saved';
      }
      if (result?.rulesSaved) showToast(t(locale, `app.rules.${result.rulesSaved}`), 'success');
      saved(result);
      return 'saved';
    } catch (error) {
      if (error instanceof Error && error.message === EDIT_OUTCOME_UNKNOWN) {
        focus(detailRef, '.directory-recovery button');
        setRetrySave(() => () => {
          submitted.current = perform(write, operationId);
        });
        return 'saveUnknown';
      }
      setRetrySave(null);
      const message = error instanceof Error ? error.message : '';
      if (editing === 'removeScheme') {
        showToast(
          t(
            locale,
            message.includes('scheme history is in use')
              ? 'app.directory.schemeHeld'
              : 'app.directory.failed',
          ),
          'error',
        );
        focus(detailRef, '.form-delete-actions button');
        return 'saveFailed';
      }
      const code = detailRef.current?.querySelector<HTMLInputElement>('input[name=glottocode]');
      if (code?.value.trim()) {
        const occupied = await model
          .occupiedLanguage([code.value.trim().toLowerCase()], code.dataset.owner)
          .catch(() => undefined);
        if (occupied) {
          if (editing !== 'register')
            setFailure(tf(locale, 'app.directory.duplicateGlotto', { name: occupied }));
          focus(detailRef, '[name=glottocode]');
          return 'saveFailed';
        }
      }
      const blocked = nodes.find((node) => message.endsWith('language is in use: ' + node.id));
      setFailure(
        blocked
          ? tf(locale, 'app.directory.blockedName', {
              name: projectLanguagePaths(nodes, locale).get(blocked.id)!.path,
            })
          : t(
              locale,
              editing.startsWith('rules') && /revision conflict|UNIQUE constraint/.test(message)
                ? 'app.rules.stale'
                : message.includes('language is in use')
                  ? 'app.directory.referenceBlocked'
                  : 'app.directory.failed',
            ),
      );
      focus(detailRef, '[role=alert]');
      model.setRecordOpen(!!editing || model.recordOpen);
      return 'saveFailed';
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const submitForClose = async (submitter: HTMLButtonElement) => {
    submitted.current = null;
    if (retrySave) retrySave();
    else if (
      submitter.form?.dataset.projectCloseDraft === 'true' &&
      !submitter.matches(':disabled')
    )
      submitter.form.requestSubmit(submitter);
    return submitted.current ?? ('invalid' as const);
  };
  return { busy, retrySave, failure, setFailure, run, submitForClose };
}
