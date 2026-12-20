import { ModalPanel } from '../components/ui/ModalPanel';
import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import type { LanguageRemoval } from '../app/desktopProjectReadPageAccess';
import { FormInlineRow, FormSectionHeading } from '../components/ui/FormLayout';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import type { useLanguageRemoval } from './useLanguageRemoval';

const LanguageReferenceTarget = lazy(async () => ({
  default: (await import('./LanguageReferenceTarget')).LanguageReferenceTarget,
}));

type Reference = LanguageRemoval['uses'][number];
type Preview = ReturnType<typeof useLanguageRemoval>;

function removalPath(context: DirectoryContext, id: string, locale: ReturnType<typeof useLocale>) {
  const node = context.model.nodes.find((node) => node.id === id)!;
  const parent = context.model.nodes.find((item) => item.id === node.parentId);
  return [parent && dashboardTitle(parent.name, locale), dashboardTitle(node.name, locale)]
    .filter(Boolean)
    .join(' / ');
}

function referenceKey(id: string, entry: Reference) {
  return JSON.stringify([id, entry.kind, entry.manuscriptId, entry.layerId, entry.role]);
}

function ReferenceRow({
  entry,
  open,
  link,
}: {
  entry: Reference;
  open?: () => void;
  link?: string;
}) {
  const locale = useLocale();
  const { kind, name, layerName, reason, role, replacement } = entry;
  const title = t(locale, `app.directory.use.${kind}` as const);
  const location = [
    name,
    layerName,
    role &&
      t(
        locale,
        role === 'object' ? 'app.workspace.objectLanguages' : 'app.workspace.workingLanguages',
      ),
  ]
    .filter(Boolean)
    .join(' / ');
  const canOpen =
    open &&
    entry.manuscriptId &&
    reason !== 'trash' &&
    (!entry.layerId || featureFlags.desktopLayerRecordsEnabled);
  return (
    <FormInlineRow
      title={title}
      actions={
        canOpen && (
          <PanelButton
            variant="subtle"
            size="compact"
            data-reference={link}
            onClick={open}
            aria-label={tf(locale, 'app.directory.openReference', { location })}
          >
            {t(locale, 'app.directory.viewReference')}
          </PanelButton>
        )
      }
    >
      {location}
      {reason && (
        <p>
          {t(
            locale,
            reason === 'required' && kind === 'layer' && !featureFlags.desktopTextLanguagesEnabled
              ? 'app.directory.layerRequired'
              : (`app.directory.use.${reason}` as const),
          )}
        </p>
      )}
      {replacement && <p>{tf(locale, 'app.directory.replaceDefault', { name: replacement })}</p>}
    </FormInlineRow>
  );
}

export function LanguageRemovalReferences({
  context,
  preview,
}: {
  context: DirectoryContext;
  preview: Preview;
}) {
  const locale = useLocale();
  const [target, setTarget] = useState<Reference>();
  const restore = useRef('');
  const list = useRef<HTMLElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const { items, blocked, referenced } = preview;
  useLayoutEffect(() => {
    if (items === undefined) return;
    if (restore.current) {
      const button = Array.from(
        list.current?.querySelectorAll<HTMLButtonElement>('[data-reference]') ?? [],
      ).find((b) => b.dataset.reference === restore.current);
      restore.current = '';
      if (button) {
        button.focus();
        return;
      }
      (list.current ?? alert.current)?.focus();
    }
    if (blocked || items === null) alert.current?.focus();
  }, [items, blocked]);
  if (items === undefined) return <p role="status">{t(locale, 'app.directory.checkingUses')}</p>;
  if (items === null)
    return (
      <>
        <p role="alert" ref={alert} tabIndex={-1}>
          {t(locale, 'app.directory.checkFailed')}
        </p>
        <PanelButton variant="subtle" icon="RotateCcw" onClick={preview.reload}>
          {t(locale, 'app.directory.retry')}
        </PanelButton>
      </>
    );
  if (!referenced)
    return (
      <p role="status" ref={alert} tabIndex={-1}>
        {t(locale, 'app.directory.noReferences')}
      </p>
    );
  return (
    <section ref={list} tabIndex={-1}>
      {blocked ? (
        <p role="alert" tabIndex={-1} ref={alert} className="dialog-field-error">
          {tf(locale, 'app.directory.blockedName', {
            name: items
              .filter((item) => item.uses.some((use) => use.blocked))
              .map((item) => removalPath(context, item.id, locale))
              .join(' · '),
          })}
        </p>
      ) : (
        <p>{t(locale, 'app.directory.detachWarning')}</p>
      )}
      {items.map(
        (item) =>
          item.uses.length > 0 && (
            <section key={item.id}>
              <FormSectionHeading>
                {tf(locale, 'app.directory.referencesFor', {
                  name: removalPath(context, item.id, locale),
                })}
              </FormSectionHeading>
              {item.uses.map((entry, index) => (
                <ReferenceRow
                  key={index}
                  entry={entry}
                  link={referenceKey(item.id, entry)}
                  open={() => {
                    restore.current = referenceKey(item.id, entry);
                    setTarget(entry);
                  }}
                />
              ))}
            </section>
          ),
      )}
      {target?.manuscriptId && (
        <Suspense fallback={<p role="status">{t(locale, 'app.directory.checkingUses')}</p>}>
          <LanguageReferenceTarget
            host={context.host}
            sessionId={context.sessionId}
            manuscriptId={target.manuscriptId}
            {...(target.layerId ? { layerId: target.layerId } : {})}
            onReturn={() => {
              setTarget(undefined);
              preview.reload();
            }}
          />
        </Suspense>
      )}
    </section>
  );
}

export function RemovalConfirmation({
  formId,
  context,
  items,
  cancel,
}: {
  formId: string;
  context: DirectoryContext;
  items: LanguageRemoval[];
  cancel: () => void;
}) {
  const locale = useLocale();
  const title = t(locale, 'app.directory.detach');
  return (
    <ModalPanel
      isOpen
      onClose={cancel}
      title={title}
      ariaLabel={title}
      footer={
        <>
          <PanelButton variant="ghost" onClick={cancel}>
            {t(locale, 'app.dashboard.cancel')}
          </PanelButton>
          <PanelButton variant="danger" form={formId} type="submit" id={formId + '-confirm'}>
            {title}
          </PanelButton>
        </>
      }
    >
      <p>{t(locale, 'app.directory.detachWarning')}</p>
      {items.map((item) => (
        <section key={item.id}>
          <FormSectionHeading>
            {tf(locale, 'app.directory.deleteLanguage', {
              name: removalPath(context, item.id, locale),
            })}
          </FormSectionHeading>
          {item.uses.map((entry, index) => (
            <ReferenceRow key={index} entry={entry} />
          ))}
        </section>
      ))}
    </ModalPanel>
  );
}
