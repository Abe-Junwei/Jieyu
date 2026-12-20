import { useEffect, useState } from 'react';
import { createDesktopClient, type LanguageRemoval } from '../app/desktopProjectReadPageAccess';
import type { DirectoryContext } from './DesktopLanguageDirectory';

export function useLanguageRemoval(
  { host, sessionId, failure }: DirectoryContext,
  ids: readonly string[],
) {
  const key = JSON.stringify(ids);
  const [confirming, setConfirming] = useState<LanguageRemoval[]>();
  const [retry, refresh] = useState(0);
  const [preview, setPreview] = useState<{
    key: string;
    retry: number;
    failure: string;
    items: LanguageRemoval[] | null;
  }>();
  useEffect(() => {
    let active = true;
    const targets = JSON.parse(key) as string[];
    if (!targets.length) {
      setPreview(undefined);
      return;
    }
    const client = createDesktopClient({ desktopCall: host.desktopCall });
    const finish = (items: LanguageRemoval[] | null) => {
      if (active) setPreview({ key, retry, failure, items });
    };
    void client.getLanguageRemoval(sessionId, targets).then(finish, () => finish(null));
    return () => {
      active = false;
    };
  }, [key, retry, host.desktopCall, sessionId, failure]);
  const items =
    preview?.key === key && preview.retry === retry && preview.failure === failure
      ? preview.items
      : undefined;
  const blocked = items?.some((item) => item.uses.some((use) => use.blocked)) ?? false;
  const referenced = items?.some((item) => item.uses.length) ?? false;
  return {
    items,
    confirming: confirming === items ? confirming : undefined,
    cancel: () => setConfirming(undefined),
    canSubmit(submitter: HTMLElement | null, formId: string) {
      if (ids.length && (!items || blocked)) return false;
      if (referenced && (confirming !== items || submitter?.id !== formId + '-confirm')) {
        setConfirming(items ?? undefined);
        return false;
      }
      setConfirming(undefined);
      return true;
    },
    blocked,
    referenced,
    disabled: !!ids.length && (!items || blocked),
    reload: () => refresh((value) => value + 1),
    confirmation(id: string) {
      const item = items?.find((entry) => entry.id === id);
      return item?.uses.length ? { confirmation: item.token } : {};
    },
  };
}
