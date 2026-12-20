import { useId, useLayoutEffect, useRef } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import type { ProjectCloseAction, ProjectCloseState } from '../desktop/projectClose';
import { type DictKey, t, tf, useLocale } from '../i18n';
import '../styles/pages/desktop-project-close.css';

type Phase = ProjectCloseState['phase'];
const actions: Record<Phase, ProjectCloseAction[]> = {
  pendingAction: ['cancel'],
  history: ['cancel', 'close'],
  drafts: ['cancel', 'discard', 'save'],
  saving: ['cancel', 'discard', 'save'],
  saveFailed: ['cancel', 'retrySave'],
  invalid: ['cancel', 'edit'],
  saveUnknown: ['cancel', 'verifySave'],
  conflict: ['cancel', 'review'],
  busy: ['cancel'],
  recording: ['cancel', 'recording'],
  changed: ['cancel'],
  checking: ['close'],
  closing: ['close'],
  closeFailed: ['cancel', 'retryClose'],
  releaseFailed: ['retryRelease'],
  closeUnknown: ['verifyClose'],
  refreshFailed: ['home', 'refresh'],
};

function actionLabel(action: ProjectCloseAction, phase: Phase): DictKey {
  if (action === 'cancel') {
    switch (phase) {
      case 'closeFailed':
      case 'pendingAction':
      case 'busy':
        return 'app.projectClose.return';
      case 'changed':
        return 'app.projectClose.dismiss';
      case 'history':
      case 'drafts':
      case 'saving':
        return 'app.dashboard.cancel';
      default:
        return 'app.projectClose.cancelClose';
    }
  }
  if (action === 'save' && phase === 'saving') return 'app.projectClose.saving';
  if (phase === 'checking') return 'app.projectClose.checking';
  if (phase === 'closing') return 'app.projectClose.closingTitle';
  if (action === 'home') return 'app.center.back';
  if (action === 'retrySave') return 'app.desktopRead.leaveRetry';
  if (action === 'verifySave') return 'app.history.check';
  return `app.projectClose.${action}`;
}

export function DesktopProjectCloseDialog({
  state,
  onAction,
}: {
  state: ProjectCloseState;
  onAction: (action: ProjectCloseAction) => void;
}) {
  const locale = useLocale();
  const { phase, draftAreas } = state;
  const areas = draftAreas?.length
    ? new Intl.ListFormat(locale).format(draftAreas)
    : t(locale, 'app.projectClose.unsaved');
  const options = actions[phase];
  const busy = phase === 'checking' || phase === 'closing' || phase === 'saving';
  const dismiss = busy
    ? undefined
    : options.find((action) => action === 'cancel' || action === 'home');
  const error = phase.endsWith('Failed') || phase === 'invalid';
  const warn =
    phase.endsWith('Unknown') || ['busy', 'changed', 'recording', 'conflict'].includes(phase);
  const heading = useId();
  const project = useId();
  const description = useId();
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // A busy state can disable the previous action. Never leave focus behind the overlay.
    const root = panel.current;
    if (!root) return;
    const target = root.querySelector<HTMLElement>('.project-close-footer button:enabled') ?? root;
    target.focus();
  }, [phase]);
  return (
    <ModalPanel
      isOpen
      hideCloseButton
      containerRef={panel}
      closeDisabled={!dismiss}
      onClose={() => {
        if (dismiss) onAction(dismiss);
      }}
      title={<span id={heading}>{t(locale, `app.projectClose.${phase}Title`)}</span>}
      ariaLabelledBy={`${heading} ${project}`}
      className="project-close-dialog"
      headerClassName="project-close-header"
      bodyClassName="project-close-body"
      footerClassName="project-close-footer"
      footer={
        <div
          className={`project-close-actions${locale === 'en-US' && options.length > 2 ? ' project-close-actions--long' : ''}`}
        >
          {options.map((action) => (
            <PanelButton
              key={action}
              aria-describedby={description}
              disabled={busy}
              variant={
                action === 'cancel' || action === 'home'
                  ? 'default'
                  : action === 'discard'
                    ? 'danger'
                    : 'primary'
              }
              onClick={() => onAction(action)}
            >
              {t(locale, actionLabel(action, phase))}
            </PanelButton>
          ))}
        </div>
      }
    >
      <strong id={project}>{state.title}</strong>
      <div
        id={description}
        className={error ? 'project-close-error' : warn ? 'project-close-warning' : undefined}
        role={error ? 'alert' : 'status'}
        aria-atomic="true"
      >
        {tf(locale, `app.projectClose.${phase}Body`, { areas })}
        {!!state.savedAreas?.length &&
          ['saveFailed', 'invalid', 'saveUnknown', 'conflict'].includes(phase) && (
            <div>
              {tf(locale, 'app.projectClose.savedAreas', {
                areas: new Intl.ListFormat(locale).format(state.savedAreas),
              })}
            </div>
          )}
      </div>
    </ModalPanel>
  );
}
