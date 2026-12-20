import { PanelButton } from '../components/ui/PanelButton';
import { useQuery } from '@tanstack/react-query';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { useEffect, useRef, useState } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { tf, t, useLocale } from '../i18n';

type AttachmentRow = {
  assetExpectedRevision: number;
  linkExpectedRevision: number;
  id: string;
  displayName: string;
  mimeType: string;
};

type AttachmentProps = {
  sessionId: string;
  lexemeId: string;
  desktopCall: DesktopReadHost['desktopCall'];
};

export function DesktopLexiconAttachments(props: AttachmentProps) {
  return <EntryAttachments key={JSON.stringify([props.sessionId, props.lexemeId])} {...props} />;
}

function EntryAttachments(props: AttachmentProps) {
  const locale = useLocale();
  const [error, setError] = useState(false);
  const [opened, setOpened] = useState<{ url: string; mime: string; name: string } | null>(null);
  const openRequest = useRef(0);
  const [openFailed, setOpenFailed] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removal, setRemoval] = useState<'unknown' | 'removed' | null>(null);
  const removingRef = useRef(false);
  const { sessionId, lexemeId, desktopCall } = props;

  useEffect(() => {
    setPendingId(null);
    setRemoval(null);
  }, [lexemeId, sessionId]);

  const listed = useQuery({
    queryKey: [...desktopQueryKeys.assets(sessionId), 'lexemeAttachments', lexemeId],
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    queryFn: () => createDesktopClient({ desktopCall }).listAttachments(sessionId, lexemeId),
  });
  const rows: AttachmentRow[] = listed.data ?? [];
  useEffect(() => {
    openRequest.current += 1;
    setOpened(null);
    setOpenFailed(false);
  }, [listed.dataUpdatedAt]);

  useEffect(
    () => () => {
      openRequest.current += 1;
    },
    [],
  );
  useEffect(
    () => () => {
      if (opened !== null) URL.revokeObjectURL(opened.url);
    },
    [opened],
  );

  const open = (row: AttachmentRow) => {
    const request = ++openRequest.current;
    setError(false);
    setOpenFailed(false);
    setOpened(null);
    void createDesktopClient({ desktopCall })
      .readAttachment(sessionId, row.id)
      .then((read) => {
        if (request !== openRequest.current) return;
        const url = URL.createObjectURL(
          new Blob([Uint8Array.from(read.bytes)], { type: read.mimeType }),
        );
        setOpened({ url, mime: read.mimeType, name: row.displayName });
      })
      .catch(() => {
        if (request !== openRequest.current) return;
        setOpened(null);
        setOpenFailed(true);
      });
  };

  const confirmRemove = () => {
    if (pendingId === null || removingRef.current) return;
    const linkId = pendingId;
    const expected = rows.find((row) => row.id === linkId);
    if (!expected) return;
    removingRef.current = true;
    setRemoving(true);
    setError(false);
    const client = createDesktopClient({ desktopCall });
    void client
      .removeAttachmentLink(sessionId, linkId, {
        assetExpectedRevision: expected.assetExpectedRevision,
        linkExpectedRevision: expected.linkExpectedRevision,
      })
      .then(async () => {
        setPendingId(null);
        setRemoval('removed');
        await emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId });
      })
      .catch(() => {
        setPendingId(null);
        setRemoval(null);
        setError(true);
        void listed.refetch();
      })
      .finally(() => {
        removingRef.current = false;
        setRemoving(false);
      });
  };

  const publish = (file: File | undefined) => {
    if (file === undefined || file.size === 0) return;
    setError(false);
    void file
      .arrayBuffer()
      .then((buffer) =>
        createDesktopClient({ desktopCall }).publishAttachment(sessionId, {
          lexemeId,
          displayName: file.name,
          kind: attachmentKind(file.type),
          mimeType: file.type.length > 0 ? file.type : 'application/octet-stream',
          bytes: new Uint8Array(buffer),
          operationId: crypto.randomUUID(),
        }),
      )
      .then(() => emitDesktopDomainEvent({ type: 'project.metadataSaved', sessionId }))
      .catch(() => setError(true));
  };

  return (
    <section aria-label={t(locale, 'workspace.lexicon.attachments.title')}>
      <h2>{t(locale, 'workspace.lexicon.attachments.title')}</h2>
      {error || listed.isError ? (
        <p role="alert">{t(locale, 'workspace.lexicon.attachments.error.generic')}</p>
      ) : null}
      {openFailed ? (
        <p role="alert">{t(locale, 'workspace.lexicon.attachments.openFailed')}</p>
      ) : null}
      {opened === null ? null : (
        <div>
          <p>{tf(locale, 'workspace.lexicon.attachments.opened', { mime: opened.mime })}</p>
          {opened.mime.startsWith('image/') ? (
            <img
              src={opened.url}
              alt={opened.name}
              onError={() => {
                setOpened(null);
                setOpenFailed(true);
              }}
            />
          ) : null}
          {opened.mime.startsWith('audio/') ? (
            <audio
              src={opened.url}
              controls
              aria-label={opened.name}
              onError={() => {
                setOpened(null);
                setOpenFailed(true);
              }}
            />
          ) : null}
          <a href={opened.url} download={opened.name}>
            {opened.name}
          </a>
        </div>
      )}
      {removal === 'unknown' ? (
        <p role="alert">{t(locale, 'workspace.lexicon.attachments.removeUnknown')}</p>
      ) : null}
      {removal === 'removed' ? (
        <p>{t(locale, 'workspace.lexicon.attachments.removeRemoved')}</p>
      ) : null}
      {rows.length === 0 ? <p>{t(locale, 'workspace.lexicon.attachments.empty')}</p> : null}
      <ul className="panel-section__body">
        {rows.map((row, index) => (
          <li className="action-button-group" key={row.id}>
            <span>{row.displayName}</span>
            <PanelButton
              variant="subtle"
              size="compact"
              aria-label={
                rows.length > 1
                  ? `${t(locale, 'workspace.lexicon.attachments.open')} · ${t(locale, 'workspace.lexicon.attachments.title')} ${index + 1}`
                  : undefined
              }
              onClick={() => open(row)}
            >
              {t(locale, 'workspace.lexicon.attachments.open')}
            </PanelButton>
            <PanelButton
              variant="subtle"
              size="compact"
              aria-label={
                rows.length > 1
                  ? `${t(locale, 'workspace.lexicon.attachments.remove')} · ${t(locale, 'workspace.lexicon.attachments.title')} ${index + 1}`
                  : undefined
              }
              disabled={pendingId !== null || removing}
              onClick={() => {
                setError(false);
                setPendingId(row.id);
              }}
            >
              {t(locale, 'workspace.lexicon.attachments.remove')}
            </PanelButton>
          </li>
        ))}
      </ul>
      <input
        aria-label={t(locale, 'workspace.lexicon.attachments.fileLabel')}
        type="file"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          publish(file);
          event.currentTarget.value = '';
        }}
      />
      {pendingId === null ? null : (
        <div role="dialog" aria-labelledby="desktop-attachment-remove-confirm">
          <h2 id="desktop-attachment-remove-confirm">
            {t(locale, 'workspace.lexicon.attachments.removeConfirmTitle')}
          </h2>
          <button
            type="button"
            disabled={removing}
            onClick={() => {
              setPendingId(null);
            }}
          >
            {t(locale, 'workspace.lexicon.attachments.removeCancel')}
          </button>
          <button type="button" disabled={removing} onClick={confirmRemove}>
            {t(locale, 'workspace.lexicon.attachments.removeConfirm')}
          </button>
        </div>
      )}
    </section>
  );
}

function attachmentKind(mime: string): 'image' | 'audio' | 'document' {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  return 'document';
}
