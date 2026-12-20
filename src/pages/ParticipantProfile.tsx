import { useRef, useState, type ReactNode } from 'react';
import type { ParticipantDetail } from '../app/desktopProjectReadPageAccess';
import { ContextMenu } from '../components/ContextMenu';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { PanelButton, PanelMoreButton } from '../components/ui/PanelButton';
import { ModalPanel } from '../components/ui/ModalPanel';
import { FormActionBar } from '../components/ui/FormLayout';
import { t, tf, useLocale } from '../i18n';
import { InfoSummary } from './ProjectInfoDetails';
import { ParticipantFields } from './ParticipantFields';
import {
  choiceLabel,
  consentChoices,
  participantAge,
  participantGender,
} from './ParticipantFieldsModel';
import { ParticipantRoles, ManageParticipantRoles, roleTitle } from './ParticipantRoles';
import { ParticipantMaterials } from './ParticipantMaterials';
import { useParticipantEditor, type ParticipantContext } from './useParticipantEditor';
import '../styles/participantFields.css';

type Props = ParticipantContext & {
  back: ReactNode;
  detail: ParticipantDetail;
  initialRole: string;
  finish: (id: string | null) => void;
  reset: () => void;
};
export function ParticipantProfile(props: Props) {
  const { detail, initialRole, finish, reset, host, sessionId } = props;
  const locale = useLocale();
  const edit = useParticipantEditor(props, detail, initialRole, finish, reset);
  const { data, error, onChange, locked, dirty, status, unknown } = edit;
  const [dialog, show] = useState<'roles' | 'delete' | 'remove' | 'access' | null>(null);
  const [point, open] = useState<{ x: number; y: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const finishEdit = dirty ? t(locale, 'app.participant.finishEdit') : undefined;
  const saved = detail.data;
  const fields = saved.fields;
  const fresh = detail.id === null;
  const name = fresh
    ? t(locale, 'app.participant.create')
    : fields.pseudonym ||
      (!fields.consentStatus || fields.consentStatus === 'granted' ? fields.name : null) ||
      fields.code;
  const title = [name, fields.code !== name ? fields.code : null].filter(Boolean).join(' / ');
  const blocked = dialog === 'delete' && detail.referenced;
  const roles = { roles: detail.roles, data, onChange };
  const main = { host, sessionId, detail, data, error, onChange };
  const motherTongues = saved.languages
    .filter((item) => item.relationship === 'native')
    .map(
      (item) => item.externalLabel || detail.languages.find((l) => l.id === item.languageId)?.label,
    )
    .join(' · ');
  const roleList = detail.roles
    .filter((role) => data.projectRoles?.includes(role.id))
    .map((role) => roleTitle(locale, role))
    .concat(data.newRoles);
  const savedRoles = detail.roles
    .filter((role) => saved.projectRoles?.includes(role.id))
    .map((role) => roleTitle(locale, role));
  const added = roleList.filter((role) => !savedRoles.includes(role));
  const membershipChanged = (data.projectRoles === null) !== (saved.projectRoles === null);
  const roleChange =
    !fresh && (membershipChanged || added.length > 0 || roleList.length !== savedRoles.length);
  const pendingRole = roleChange
    ? added.length === 1 && roleList.length === savedRoles.length + 1
      ? tf(locale, data.newRoles.length ? 'app.participant.createRole' : 'app.participant.assign', {
          name: name ?? '',
          role: added[0]!,
        })
      : t(locale, 'app.participant.rolePending')
    : null;
  const roleText =
    saved.projectRoles === null
      ? t(locale, detail.materials.length ? 'app.participant.only' : 'app.participant.outside')
      : savedRoles.join(' · ') || t(locale, 'app.projectInfo.unassigned');
  const consent =
    fields.consentStatus === 'granted'
      ? t(locale, 'app.participant.consent')
      : choiceLabel(locale, consentChoices, fields.consentStatus) ||
        t(locale, 'app.participant.unspecified');
  function materials() {
    const target = trigger.current
      ?.closest('.directory-content')
      ?.querySelector(' .participant-materials details');
    if (target instanceof HTMLDetailsElement) {
      target.open = true;
      requestAnimationFrame(() => {
        target.querySelector('summary')?.focus();
        target.scrollIntoView({ block: 'start' });
      });
    }
  }
  return (
    <>
      <div className="info-title">
        <div className="participant-line">
          {props.back}
          <h2>{name}</h2>
          {fields.code !== name && <span>{fields.code}</span>}
          {!fresh && !detail.restricted && (
            <>
              <PanelButton variant="subtle" disabled={locked} onClick={() => show('roles')}>
                {t(locale, 'app.participant.manage')}
              </PanelButton>
              <PanelMoreButton
                ref={trigger}
                disabled={locked}
                aria-label={t(locale, 'app.participant.more')}
                aria-expanded={!!point}
                onClick={(e) => {
                  const box = e.currentTarget.getBoundingClientRect();
                  open({ x: box.left, y: box.bottom });
                }}
              >
                {t(locale, 'app.projectInfo.more')}
              </PanelMoreButton>
              {point && (
                <ContextMenu
                  {...point}
                  onClose={() => {
                    open(null);
                    trigger.current?.focus();
                  }}
                  items={[
                    { label: t(locale, 'app.participant.view'), onClick: materials },
                    {
                      label: t(locale, 'app.participant.remove'),
                      disabledReason:
                        saved.projectRoles === null
                          ? t(locale, 'app.participant.outside')
                          : finishEdit,
                      onClick: () => show('remove'),
                    },
                    {
                      label: t(locale, 'app.participant.delete'),
                      danger: true,
                      disabledReason: finishEdit,
                      onClick: () => show('delete'),
                    },
                  ]}
                />
              )}
            </>
          )}
        </div>
        {!fresh && !detail.restricted && (
          <>
            <div className="participant-line participant-sub">
              <span>{roleText}</span>
              <span>{consent}</span>
            </div>
            <InfoSummary
              rows={[
                [t(locale, 'app.projectInfo.gender'), participantGender(locale, fields)],
                [t(locale, 'app.participantField.age'), participantAge(locale, fields)],
                [t(locale, 'app.participantField.ethnicity'), fields.ethnicity ?? ''],
                [t(locale, 'app.participant.native'), motherTongues],
                [t(locale, 'app.participantField.raisedIn'), fields.raisedIn ?? ''],
                [
                  t(locale, 'app.participant.materials'),
                  tf(locale, 'app.participant.amount', { count: detail.materials.length }),
                ],
              ]}
            />
          </>
        )}
      </div>
      {detail.restricted ? (
        <div>
          <p>{t(locale, 'app.participant.limited')}</p>
          <PanelButton onClick={() => show('access')}>
            {t(locale, 'app.participant.permission')}
          </PanelButton>
          {dialog === 'access' && (
            <ModalPanel
              isOpen
              title={t(locale, 'app.participantField.reveal')}
              closeLabel={t(locale, 'app.dashboard.close')}
              onClose={() => show(null)}
            >
              <p>{title}</p>
              <p>{t(locale, 'app.participant.limited')}</p>
            </ModalPanel>
          )}
        </div>
      ) : (
        <>
          <fieldset className="participant-body" disabled={locked} inert={locked}>
            <ParticipantFields {...main} section="main">
              {fresh && (
                <FormDisclosure
                  initial
                  title={t(locale, 'app.participant.roles')}
                  caption={roleList.join(' · ')}
                >
                  <p>{t(locale, 'app.participant.roleNote')}</p>
                  <ParticipantRoles {...roles} />
                </FormDisclosure>
              )}
            </ParticipantFields>
            {!fresh && <ParticipantMaterials detail={detail} />}
            <ParticipantFields {...main} section="extra" />
          </fieldset>
          {dialog === 'roles' && (
            <ManageParticipantRoles {...roles} title={title} close={() => show(null)} />
          )}
          {(dialog === 'delete' || dialog === 'remove') && (
            <ModalPanel
              isOpen
              hideCloseButton
              title={t(locale, `app.participant.${dialog}`)}
              closeLabel={t(locale, 'app.dashboard.close')}
              onClose={() => show(null)}
              footer={
                <>
                  <PanelButton onClick={() => show(null)}>
                    {t(locale, 'app.dashboard.cancel')}
                  </PanelButton>
                  {!blocked && (
                    <PanelButton
                      variant={dialog === 'delete' ? 'danger-subtle' : 'subtle'}
                      onClick={() => {
                        show(null);
                        void edit.submit(dialog);
                      }}
                    >
                      {t(locale, `app.participant.${dialog}`)}
                    </PanelButton>
                  )}
                </>
              }
            >
              <p>{title}</p>
              <p>
                {t(
                  locale,
                  blocked
                    ? 'app.participant.blocked'
                    : dialog === 'delete'
                      ? 'app.participant.deleteNote'
                      : 'app.participant.removeNote',
                )}
              </p>
            </ModalPanel>
          )}
          {status && !dirty && !unknown && (
            <p role="alert">
              {status}
              <PanelButton variant="subtle" icon="RotateCcw" onClick={reset}>
                {t(locale, 'app.directory.retry')}
              </PanelButton>
            </p>
          )}
          <FormActionBar
            dirty={dirty || locked}
            disabled={edit.busy}
            cancelDisabled={locked}
            cancel={edit.cancel}
            onSave={() => void edit.submit()}
            title={t(
              locale,
              unknown
                ? 'app.metadata.check'
                : fresh
                  ? 'app.participant.submit'
                  : 'app.metadata.saveChanges',
            )}
            status={status ?? pendingRole}
          />
        </>
      )}
    </>
  );
}
