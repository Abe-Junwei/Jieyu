import { useState } from 'react';
import { type ParticipantRole, type ParticipantData } from '../app/desktopProjectReadPageAccess';
import { PanelButton } from '../components/ui/PanelButton';
import { ModalPanel } from '../components/ui/ModalPanel';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, useLocale, type Locale } from '../i18n';
import { roleNames } from '../i18n/dictionaries/participantRoles';

export function roleTitle(locale: Locale, role: ParticipantRole) {
  const labels: Record<string, string> = roleNames[locale];
  return role.builtin && Object.hasOwn(labels, role.id) ? labels[role.id]! : role.label;
}
const order = [
  'speaker',
  'interviewee',
  'consultant',
  'researcher',
  'recordist',
  'camera',
  'transcriber',
  'translator',
  'annotator',
  'proofreader',
  'principal',
  'assistant',
];
type Props = {
  roles: ParticipantRole[];
  data: ParticipantData;
  onChange: (next: ParticipantData) => void;
};
const key = (s: string) => s.trim().normalize('NFKC').toLowerCase();
export function ParticipantRoles({ roles, data, onChange }: Props) {
  const locale = useLocale();
  const [label, setLabel] = useState<string | null>(null);
  const duplicate =
    !!label &&
    [
      ...order,
      ...Object.values(roleNames).flatMap((group) => Object.values(group)),
      ...roles.map((r) => r.label),
      ...data.newRoles,
    ].some((v) => key(v) === key(label));
  const ids = data.projectRoles ?? [];
  const sorted = [...roles].sort(
    (a, b) => b.builtin - a.builtin || order.indexOf(a.id) - order.indexOf(b.id),
  );
  return (
    <>
      <div className="participant-roles">
        {sorted.map((role) => (
          <label className="panel-checkbox" key={role.id}>
            <input
              type="checkbox"
              checked={ids.includes(role.id)}
              onChange={(e) =>
                onChange({
                  ...data,
                  projectRoles: e.target.checked
                    ? [...ids, role.id]
                    : ids.filter((id) => id !== role.id),
                })
              }
            />
            {roleTitle(locale, role)}
          </label>
        ))}
        {data.newRoles.map((name) => (
          <label className="panel-checkbox" key={'new/' + name}>
            <input
              type="checkbox"
              checked
              onChange={() =>
                onChange({ ...data, newRoles: data.newRoles.filter((n) => n !== name) })
              }
            />
            {name}
          </label>
        ))}
      </div>
      <div>
        <PanelButton variant="subtle" onClick={() => setLabel('')}>
          <JieyuIcon name="Plus" />
          {t(locale, 'app.participant.custom')}
        </PanelButton>
      </div>
      {label !== null && (
        <ModalPanel
          isOpen
          hideCloseButton
          title={t(locale, 'app.participant.custom')}
          closeLabel={t(locale, 'app.dashboard.close')}
          onClose={() => setLabel(null)}
          footer={
            <>
              <PanelButton onClick={() => setLabel(null)}>
                {t(locale, 'app.dashboard.cancel')}
              </PanelButton>
              <PanelButton
                variant="primary"
                disabled={!label.trim() || duplicate}
                onClick={() => {
                  onChange({
                    ...data,
                    projectRoles: ids,
                    newRoles: [...data.newRoles, label.trim()],
                  });
                  setLabel(null);
                }}
              >
                {t(locale, 'app.participant.add')}
              </PanelButton>
            </>
          }
        >
          <label className="dialog-field">
            {t(locale, 'app.participant.roleName')}
            <input
              className="input"
              value={label}
              aria-invalid={duplicate}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          {duplicate && <p role="alert">{t(locale, 'app.participant.duplicate')}</p>}
        </ModalPanel>
      )}
    </>
  );
}
export function ManageParticipantRoles({
  title,
  close,
  ...props
}: Props & { title: string; close: () => void }) {
  const locale = useLocale();
  const [draft, setDraft] = useState(props.data);
  return (
    <ModalPanel
      isOpen
      hideCloseButton
      className="participant-role-dialog"
      title={t(locale, 'app.participant.manageTitle')}
      closeLabel={t(locale, 'app.dashboard.close')}
      onClose={close}
      footer={
        <>
          <PanelButton variant="ghost" onClick={close}>
            {t(locale, 'app.dashboard.cancel')}
          </PanelButton>
          <PanelButton
            variant="primary"
            onClick={() => {
              const empty = !draft.newRoles.length && !draft.projectRoles?.length;
              props.onChange(
                empty && props.data.projectRoles === null
                  ? { ...draft, projectRoles: null }
                  : draft,
              );
              close();
            }}
          >
            {t(locale, 'app.participant.toDraft')}
          </PanelButton>
        </>
      }
    >
      <p>{title}</p>
      <ParticipantRoles roles={props.roles} data={draft} onChange={setDraft} />
      <p>{t(locale, 'app.participant.reminder')}</p>
    </ModalPanel>
  );
}
