import { useEffect, useRef } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import { DesktopLanguageRegistration } from './DesktopLanguageRegistration';
import { DirectoryDisclosure } from './DirectoryDisclosure';
import type { DirectoryContext } from './DesktopLanguageDirectory';

export function DesktopLanguageChildren({ context }: { context: DirectoryContext }) {
  const { language, model, editing, edit } = context;
  const locale = useLocale();
  const children = model.nodes.filter((child) => child.parentId === language.id);
  const adding = editing === 'child';
  const start = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  useEffect(() => {
    if (adding) {
      started.current = true;
      form.current?.querySelector<HTMLInputElement>('input[role="combobox"]')?.focus();
    } else if (started.current) {
      start.current?.focus();
    }
  }, [adding]);
  return (
    <DirectoryDisclosure
      title={t(locale, 'app.directory.varieties')}
      {...(children.length
        ? { caption: tf(locale, 'app.directory.childrenCount', { count: children.length }) }
        : {})}
    >
      {(!adding || !children.length) && (
        <div className="directory-tools directory-children-tools">
          {!children.length && <p>{t(locale, 'app.directory.noChildren')}</p>}
          {!adding && (
            <PanelButton
              ref={start}
              variant="ghost"
              disabled={model.recordOpen}
              onClick={() => edit('child')}
            >
              {t(locale, 'app.directory.addChild')}
            </PanelButton>
          )}
        </div>
      )}
      {children.length > 0 && (
        <ul className="directory-children">
          {children.map((child) => (
            <li key={child.id} className="directory-row">
              <span>
                {dashboardTitle(child.name, locale)}
                {child.iso6393 && ` · ${child.iso6393}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <div ref={form} className="directory-child-editor">
          <DesktopLanguageRegistration context={context} options={[]} asChild />
        </div>
      )}
    </DirectoryDisclosure>
  );
}
