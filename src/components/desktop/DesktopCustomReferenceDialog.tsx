import { desktopQueryKeys } from '../../desktop/desktopQueryKeys';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  createDesktopClient,
  type CustomFieldDefinition,
  type CustomReferenceCandidate,
} from '../../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../../desktop/projectReadHost';
import {
  DESKTOP_FIELD_TARGET_LABEL,
  desktopReferenceDraft,
  desktopReferenceKey,
  validDesktopField,
} from '../../pages/desktopCustomFieldDraft';
import { dashboardTitle } from '../../pages/desktopDashboardDisplay';
import { ModalPanel } from '../ui/ModalPanel';
import { FormField } from '../ui/FormField';
import { PanelButton } from '../ui/PanelButton';
import { t, tf, useLocale } from '../../i18n';

export function DesktopCustomReferenceDialog({
  host,
  sessionId,
  definition,
  value,
  onChange,
  onClose,
}: {
  host: Pick<DesktopReadHost, 'desktopCall'>;
  sessionId: string;
  definition: CustomFieldDefinition;
  value: unknown;
  onChange: (value: unknown) => void;
  onClose: () => void;
}) {
  const locale = useLocale();
  const [draft, setDraft] = useState(() => desktopReferenceDraft(value));
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const focused = useRef<string | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const paging = useRef(false);
  // The trigger can disappear or become disabled before the response arrives.
  // Keep focus inside the dialog so the focus trap won't reset it to search.
  const beginPaging = () => {
    paging.current = true;
    root.current?.focus({ preventScroll: true });
  };
  // A new picker must never render names cached before consent was withdrawn.
  const pickerId = useId();
  const page = useQuery({
    gcTime: 0,
    queryKey: [
      ...desktopQueryKeys.session(sessionId),
      'custom-reference',
      pickerId,
      definition.id,
      query,
      offset,
      draft,
    ],
    retry: false,
    placeholderData: keepPreviousData,
    queryFn: () =>
      createDesktopClient({ desktopCall: host.desktopCall }).searchCustomReferences(sessionId, {
        definitionId: definition.id,
        query,
        offset,
        selected: draft,
      }),
  });
  const available = new Map(
    (page.data?.entries ?? [])
      .concat(page.data?.selected ?? [])
      .map((item) => [desktopReferenceKey(item.ref), item]),
  );
  const checked = new Set(draft.map(desktopReferenceKey));
  const rows = new Map<string, CustomReferenceCandidate>();
  for (const ref of draft) {
    const key = desktopReferenceKey(ref);
    rows.set(key, available.get(key) ?? { ref, label: {}, context: {} });
  }
  for (const row of page.data?.entries ?? []) rows.set(desktopReferenceKey(row.ref), row);
  useLayoutEffect(() => {
    const key = focused.current;
    if (key === null || page.isFetching) return;
    focused.current = null;
    const target = Array.from(
      root.current?.querySelectorAll<HTMLInputElement>('[data-reference-key]') ?? [],
    ).find((element) => element.dataset.referenceKey === key);
    if (document.activeElement === document.body || document.activeElement === target)
      (retry.current ?? target ?? search.current)?.focus();
  }, [draft, page.isFetching]);
  // A paging or retry button can become disabled or disappear while the request runs.
  // Follow that action into the results unless the user has already moved elsewhere.
  useLayoutEffect(() => {
    if (!paging.current || page.isFetching) return;
    paging.current = false;
    if (document.activeElement !== root.current) return;
    const candidate = root.current?.querySelector<HTMLInputElement>(
      '[data-reference-key]:enabled:not(:checked)',
    );
    (retry.current ?? candidate ?? search.current)?.focus();
  }, [offset, page.isFetching, page.data, page.isError]);
  const nextValue =
    definition.cardinality === 'many' ? (draft.length ? draft : undefined) : draft[0];
  const stale = page.data !== undefined && page.data.definitionRevision !== definition.revision;
  return (
    <ModalPanel
      hideCloseButton
      isOpen
      containerRef={root}
      onClose={onClose}
      title={t(locale, 'app.customFields.referenceTitle')}
      closeLabel={t(locale, 'app.dashboard.close')}
      className="desktop-creation-dialog"
      titleClassName="creation-dialog-title"
      headerClassName="creation-dialog-header"
      bodyClassName="creation-dialog-body"
      footerClassName="creation-dialog-footer"
      footer={
        <>
          <PanelButton onClick={onClose}>{t(locale, 'app.dashboard.cancel')}</PanelButton>
          <PanelButton
            variant="primary"
            disabled={
              page.isFetching || page.isError || stale || !validDesktopField(definition, nextValue)
            }
            onClick={() => {
              onChange(nextValue);
              onClose();
            }}
          >
            {t(locale, 'app.customFields.apply')}
          </PanelButton>
        </>
      }
    >
      <FormField label={t(locale, 'app.customFields.search')} htmlFor="custom-reference-search">
        <input
          ref={search}
          id="custom-reference-search"
          autoFocus
          value={query}
          maxLength={256}
          onChange={(event) => {
            setQuery(event.target.value);
            setOffset(0);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === 'Enter') {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
        />
      </FormField>
      <p className="creation-hint" role="status">
        {tf(locale, 'app.customFields.selected', { count: draft.length })}
      </p>
      {page.isError || stale ? (
        <>
          <p role="alert">
            {t(locale, stale ? 'app.customFields.definitionChanged' : 'app.workspace.loadFailed')}
          </p>
          {!stale && (
            <div className="creation-history-actions">
              <PanelButton
                ref={retry}
                variant="subtle"
                icon="RotateCcw"
                onClick={() => {
                  beginPaging();
                  void page.refetch();
                }}
              >
                {t(locale, 'app.dashboard.retry')}
              </PanelButton>
            </div>
          )}
        </>
      ) : null}
      {page.isFetching && (
        <p role="status" className="creation-hint">
          {t(locale, 'app.workspace.loading')}
        </p>
      )}
      <ul className="creation-reference-list">
        {!page.isError &&
          [...rows].map(([key, row]) => (
            <li key={key}>
              <label
                className={
                  definition.cardinality === 'many'
                    ? 'creation-reference-choice panel-checkbox'
                    : 'creation-reference-choice panel-radio'
                }
              >
                <input
                  type={definition.cardinality === 'many' ? 'checkbox' : 'radio'}
                  name="custom-reference"
                  data-reference-key={key}
                  checked={checked.has(key)}
                  disabled={stale || (page.isFetching && !checked.has(key))}
                  onChange={() => {
                    focused.current = key;
                    setDraft((previous) =>
                      definition.cardinality === 'many'
                        ? checked.has(key)
                          ? previous.filter((ref) => desktopReferenceKey(ref) !== key)
                          : [...previous, row.ref]
                        : [row.ref],
                    );
                  }}
                />
                <span>
                  {dashboardTitle(row.label, locale) ||
                    t(locale, 'app.customFields.unnamedReference')}
                </span>
              </label>
              <p className="creation-hint">
                {t(locale, DESKTOP_FIELD_TARGET_LABEL[row.ref.targetType])}
                {Object.keys(row.context).length ? ` · ${dashboardTitle(row.context, locale)}` : ''}
              </p>
            </li>
          ))}
      </ul>
      {!page.isFetching && !page.isError && rows.size === 0 && (
        <p>{t(locale, 'app.customFields.noReferences')}</p>
      )}
      <div className="creation-history-actions">
        <PanelButton
          variant="subtle"
          size="compact"
          disabled={draft.length === 0}
          onClick={() => {
            setDraft([]);
            search.current?.focus();
          }}
        >
          {t(locale, 'app.customFields.clearReferences')}
        </PanelButton>
        <PanelButton
          variant="subtle"
          size="compact"
          disabled={offset === 0 || page.isFetching}
          onClick={() => {
            beginPaging();
            setOffset(Math.max(0, offset - 50));
          }}
        >
          {t(locale, 'app.customFields.previous')}
        </PanelButton>
        <PanelButton
          variant="subtle"
          size="compact"
          disabled={page.data?.next == null || page.isFetching}
          onClick={() => {
            beginPaging();
            setOffset(page.data?.next ?? offset);
          }}
        >
          {t(locale, 'app.customFields.next')}
        </PanelButton>
      </div>
    </ModalPanel>
  );
}
