import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { DesktopReadHost } from '../../desktop/projectReadHost';
import {
  createDesktopClient,
  type CustomFieldDefinition,
} from '../../app/desktopProjectReadPageAccess';
import { desktopReferenceDraft, desktopReferenceKey } from '../../pages/desktopCustomFieldDraft';
import { dashboardTitle } from '../../pages/desktopDashboardDisplay';
import { desktopQueryKeys } from '../../desktop/desktopQueryKeys';
import { t, useLocale } from '../../i18n';

export function DesktopSingleReference({
  host,
  sessionId,
  definition,
  value,
  onChange,
  onBrowse,
  control,
}: {
  host: Pick<DesktopReadHost, 'desktopCall'>;
  sessionId: string;
  definition: CustomFieldDefinition;
  value: unknown;
  onChange: (next: unknown) => void;
  onBrowse: () => void;
  control: {
    id: string;
    disabled: boolean;
    'aria-invalid': boolean;
    'aria-required': boolean;
    'aria-describedby': string | undefined;
  };
}) {
  const locale = useLocale(),
    instance = useId(),
    selected = desktopReferenceDraft(value);
  const query = useQuery({
    gcTime: 0,
    queryKey: [
      ...desktopQueryKeys.session(sessionId),
      'custom-reference',
      instance,
      definition.id,
      definition.revision,
      selected,
    ],
    retry: false,
    queryFn: () =>
      createDesktopClient({ desktopCall: host.desktopCall }).searchCustomReferences(sessionId, {
        definitionId: definition.id,
        query: '',
        offset: 0,
        selected,
      }),
  });
  const choices = new Map(
    [...(query.data?.entries ?? []), ...(query.data?.selected ?? [])].map((item) => [
      desktopReferenceKey(item.ref),
      item,
    ]),
  );
  const key = selected.length ? desktopReferenceKey(selected[0]!) : '';
  return (
    <select
      className="panel-input"
      {...control}
      value={key}
      onChange={(e) => {
        if (e.target.value === 'browse') onBrowse();
        else onChange(choices.get(e.target.value)?.ref);
      }}
    >
      <option value="">{t(locale, 'app.conversion.choose')}</option>
      {key && !choices.has(key) && (
        <option value={key} disabled>
          {t(locale, query.data ? 'app.metadata.fieldInvalid' : 'app.conversion.loading')}
        </option>
      )}
      {[...choices].map(([id, item]) => (
        <option value={id} key={id}>
          {dashboardTitle(item.label, locale)}
        </option>
      ))}
      {(query.isError || query.data?.next != null) && (
        <option value="browse">{t(locale, 'app.customFields.chooseReferences')}</option>
      )}
    </select>
  );
}
