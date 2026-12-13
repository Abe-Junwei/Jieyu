import { FormField } from '../components/ui/FormField';
import type { DeletedLayer, LayerDefaultRestore } from '../app/desktopProjectReadPageAccess';
import { useEffect, useRef, useState } from 'react';
import {
  createDesktopClient,
  type DeletedMedia,
  type Manuscript,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { tf, t, useLocale } from '../i18n';

export function DesktopDeletedItemsPanel(props: {
  sessionId: string;
  desktopCall: DesktopReadHost['desktopCall'];
  onRestored: () => void;
  reloadToken?: number;
}) {
  const { sessionId, desktopCall, onRestored } = props;
  const locale = useLocale();
  const liveSession = useRef(sessionId);
  const restoringRef = useRef(false);
  liveSession.current = sessionId;
  const [manuscripts, setManuscripts] = useState<Manuscript[]>([]);
  const [recordings, setRecordings] = useState<DeletedMedia[]>([]);
  const [layers, setLayers] = useState<DeletedLayer[]>([]);
  const [choices, setChoices] = useState<Record<string, LayerDefaultRestore>>({});
  const [listFailed, setListFailed] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [restoredTitle, setRestoredTitle] = useState<string | null>(null);
  const [restoreFailed, setRestoreFailed] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    setRestoredTitle(null);
    setChoices({});
    setRestoreFailed(false);
  }, [sessionId]);

  useEffect(() => {
    let current = true;
    setListFailed(false);
    const client = createDesktopClient({ desktopCall });
    void Promise.all([
      client.listDeletedManuscripts(sessionId),
      client.listDeletedMedia(sessionId),
      client.listDeletedLayers(sessionId),
    ])
      .then(([nextManuscripts, nextRecordings, nextLayers]) => {
        if (!current) return;
        setManuscripts(nextManuscripts);
        setRecordings(nextRecordings);
        setLayers(nextLayers);
      })
      .catch(() => {
        if (current) setListFailed(true);
      });
    return () => {
      current = false;
    };
  }, [desktopCall, props.reloadToken, revision, sessionId]);

  const restoreLayer = (id: string, title: string) => {
    if (restoringRef.current) return;
    const seen = sessionId;
    restoringRef.current = true;
    setRestoringId(id);
    setRestoreFailed(false);
    void createDesktopClient({ desktopCall })
      .restoreLayer(sessionId, id, choices[id])
      .then(() => {
        if (liveSession.current !== seen) return;
        setRestoredTitle(title);
        setRevision((current) => current + 1);
        onRestored();
      })
      .catch(() => {
        if (liveSession.current !== seen) return;
        setRestoreFailed(true);
      })
      .finally(() => {
        restoringRef.current = false;
        if (liveSession.current === seen) setRestoringId(null);
      });
  };

  const restore = (id: string, title: string) => {
    if (restoringRef.current) return;
    const seen = sessionId;
    restoringRef.current = true;
    setRestoringId(id);
    setRestoreFailed(false);
    void createDesktopClient({ desktopCall })
      .restoreManuscript(sessionId, id)
      .then(() => {
        if (liveSession.current !== seen) return;
        setRestoredTitle(title);
        setRevision((current) => current + 1);
        onRestored();
      })
      .catch(() => {
        if (liveSession.current !== seen) return;
        setRestoreFailed(true);
      })
      .finally(() => {
        restoringRef.current = false;
        if (liveSession.current === seen) setRestoringId(null);
      });
  };

  return (
    <section id="desktop-recycle" aria-labelledby="desktop-deleted-items-title">
      <h2 id="desktop-deleted-items-title">{t(locale, 'app.desktopRead.deletedTitle')}</h2>
      {listFailed ? <p role="alert">{t(locale, 'app.desktopRead.deletedListFailed')}</p> : null}
      {!listFailed && manuscripts.length === 0 && recordings.length === 0 && layers.length === 0 ? (
        <p>{t(locale, 'app.desktopRead.deletedEmpty')}</p>
      ) : null}
      {restoredTitle === null ? null : (
        <p>{tf(locale, 'app.desktopRead.deletedRestored', { title: restoredTitle })}</p>
      )}
      {restoreFailed ? (
        <p role="alert">{t(locale, 'app.desktopRead.deletedRestoreFailed')}</p>
      ) : null}
      <ul>
        {manuscripts.map((manuscript) => {
          const title = deletedTitle(manuscript.title, manuscript.id);
          return (
            <li key={manuscript.id}>
              <span>
                {tf(locale, 'app.desktopRead.deletedManuscript', {
                  title,
                  until: manuscript.retainUntil ?? '',
                })}
              </span>
              <button
                type="button"
                disabled={restoringId !== null}
                onClick={() => restore(manuscript.id, title)}
              >
                {t(locale, 'app.desktopRead.deletedRestore')}
              </button>
            </li>
          );
        })}
        {layers.map((layer) => {
          const title = deletedTitle(layer.name, layer.id);
          return (
            <li key={layer.id}>
              <span>
                {tf(locale, 'app.desktopRead.deletedLayer', {
                  title,
                  until: layer.retainUntil,
                })}
              </span>
              {layer.defaultConflict ? (
                <FormField
                  label={tf(locale, 'app.center.layerDefaultConflict', {
                    name: deletedTitle(layer.defaultConflict.name, ''),
                  })}
                >
                  <select
                    className="input select-caret"
                    value={
                      choices[layer.id]?.expectedId === layer.defaultConflict.id
                        ? (choices[layer.id]?.choice ?? '')
                        : ''
                    }
                    onChange={(event) => {
                      const choice = event.target.value;
                      const expectedId = layer.defaultConflict?.id;
                      if (expectedId && (choice === 'keep' || choice === 'replace'))
                        setChoices((current) => ({
                          ...current,
                          [layer.id]: { expectedId, choice },
                        }));
                    }}
                  >
                    <option disabled value="">
                      {t(locale, 'app.desktopTranscription.recordChoose')}
                    </option>
                    <option value="keep">{t(locale, 'app.center.layerDefaultKeep')}</option>
                    <option value="replace">{t(locale, 'app.center.layerDefaultReplace')}</option>
                  </select>
                </FormField>
              ) : null}
              <button
                type="button"
                disabled={
                  restoringId !== null ||
                  (!!layer.defaultConflict &&
                    choices[layer.id]?.expectedId !== layer.defaultConflict.id)
                }
                onClick={() => restoreLayer(layer.id, title)}
              >
                {t(locale, 'app.desktopRead.deletedRestore')}
              </button>
            </li>
          );
        })}
        {recordings.map((recording) => (
          <li key={recording.id}>
            {tf(locale, 'app.desktopRead.deletedRecording', {
              path: recording.relpath,
              until: recording.retainUntil,
            })}
          </li>
        ))}
      </ul>
    </section>
  );
}

function deletedTitle(title: Record<string, string>, id: string): string {
  const candidates = [title.zh, title['zh-CN'], title.und, ...Object.values(title)];
  for (const value of candidates) {
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return id;
}
