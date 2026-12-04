import { useRef, useState } from 'react';
import { DesktopAnnotationImportDialog } from './DesktopAnnotationImportDialog';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, useLocale } from '../i18n';

type ExportKind = 'jyt' | 'jym' | 'manuscript';

function exportName(kind: ExportKind): string {
  switch (kind) {
    case 'jyt':
      return 'project.jyt';
    case 'jym':
      return 'project.jym';
    case 'manuscript':
      return 'manuscript.jyt';
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}

export function DesktopExchangePanel(props: {
  sessionId: string;
  manuscriptId: string | null;
  host: DesktopReadHost;
  desktopCall: DesktopReadHost['desktopCall'];
  chooseImportFile: NonNullable<DesktopReadHost['chooseImportFile']>;
  chooseExportFile: NonNullable<DesktopReadHost['chooseExportFile']>;
  onImported: () => Promise<unknown>;
}) {
  const locale = useLocale();
  const [picked, setPicked] = useState<Exclude<
    Awaited<ReturnType<typeof props.chooseImportFile>>,
    { cancelled: true }
  > | null>(null);
  const flight = useRef(false);
  const [status, setStatus] = useState<'failed' | 'saved' | null>(null);
  const client = createDesktopClient({ desktopCall: props.desktopCall });

  const importFile = async () => {
    if (flight.current || picked) return;
    flight.current = true;
    setStatus(null);
    try {
      const selection = await props.chooseImportFile(props.sessionId);
      if (!('cancelled' in selection)) setPicked(selection);
    } catch {
      setStatus('failed');
    } finally {
      flight.current = false;
    }
  };

  const exportPackage = (kind: ExportKind) => {
    if (kind === 'manuscript' && props.manuscriptId === null) return;
    setStatus(null);
    void props
      .chooseExportFile(props.sessionId, exportName(kind))
      .then(async (picked) => {
        if ('cancelled' in picked) return;
        switch (kind) {
          case 'jyt':
            await client.exportJyt(props.sessionId, { grantId: picked.grantId });
            break;
          case 'jym':
            await client.exportJym(props.sessionId, { grantId: picked.grantId });
            break;
          case 'manuscript':
            if (props.manuscriptId === null) return;
            await client.exportManuscript(props.sessionId, {
              grantId: picked.grantId,
              manuscriptId: props.manuscriptId,
            });
            break;
          default: {
            const unreachable: never = kind;
            return unreachable;
          }
        }
        setStatus('saved');
      })
      .catch(() => setStatus('failed'));
  };

  return (
    <div className="desktop-project-read-units">
      {picked && (
        <DesktopAnnotationImportDialog
          key={picked.grantId}
          host={props.host}
          sessionId={props.sessionId}
          picked={picked}
          onImported={props.onImported}
          onClose={() => setPicked(null)}
        />
      )}
      <button type="button" onClick={() => void importFile()}>
        {t(locale, 'app.desktopRead.importFile')}
      </button>
      <button type="button" onClick={() => exportPackage('jyt')}>
        {t(locale, 'app.desktopRead.exportJyt')}
      </button>
      <button type="button" onClick={() => exportPackage('jym')}>
        {t(locale, 'app.desktopRead.exportJym')}
      </button>
      <button
        type="button"
        disabled={props.manuscriptId === null}
        onClick={() => exportPackage('manuscript')}
      >
        {t(locale, 'app.desktopRead.exportManuscript')}
      </button>
      {status === 'failed' ? (
        <p role="alert">{t(locale, 'app.desktopRead.exchangeFailed')}</p>
      ) : null}
      {status === 'saved' ? <p role="status">{t(locale, 'app.desktopRead.exportSaved')}</p> : null}
    </div>
  );
}
