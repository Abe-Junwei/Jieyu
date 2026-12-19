import { useEffect, useRef, useState } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { useToast } from '../contexts/ToastContext';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, useLocale } from '../i18n';
import { useNavigate } from 'react-router-dom';
import { ProfileOrigin, useParticipantTarget } from './ParticipantSegmentLink';
import { participantMemory } from './participantMemory';
import type { useDesktopProjectReadController } from './useDesktopProjectReadController';
import type { useDesktopSegmentFilterController } from './useDesktopSegmentFilterController';
import { DesktopMetadataDialog } from './DesktopMetadataDialog';

export function TranscriptionParticipants(props: {
  sessionId: string;
  host: DesktopReadHost;
  leave: (go: () => void) => void;
  refresh: () => void;
  read: ReturnType<typeof useDesktopProjectReadController>;
  filter: ReturnType<typeof useDesktopSegmentFilterController>;
}) {
  const [projectId, setProjectId] = useState<string | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const navigate = useNavigate();
  const target = useParticipantTarget();
  const applied = useRef<typeof target>(undefined);
  const requested = useRef<typeof target>(undefined);
  const memory = useRef(participantMemory());
  const current = props.read.model?.manuscriptId;
  useEffect(() => {
    if (!target) return;
    if (
      target.sessionId !== props.sessionId ||
      (applied.current === target && current && current !== target.manuscriptId)
    ) {
      void navigate('/transcription', { replace: true, state: null });
      return;
    }
    if (applied.current === target || !props.read.model) return;
    if (current !== target.manuscriptId) {
      if (requested.current !== target) {
        requested.current = target;
        props.read.selectManuscript(target.manuscriptId);
      }
      return;
    }
    applied.current = target;
    if (memory.current.selection.id !== target.personId) {
      memory.current = participantMemory();
      memory.current.selection.id = target.personId;
    }
    memory.current.material = target;
    memory.current.offset.set(target.personId, target.offset);
    props.filter.fromParticipant(target.personId, target.role === 'spoken');
    window.dispatchEvent(new Event('jieyu:show-conflicts'));
  }, [target, props, current, navigate]);
  const toast = useToast();
  const locale = useLocale();
  useEffect(() => {
    if (projectId) return;
    let live = true;
    let pending = false;
    const open = () =>
      latest.current.leave(() => {
        if (!live || pending) return;
        pending = true;
        const { host, sessionId } = latest.current;
        void createDesktopClient({ desktopCall: host.desktopCall })
          .getProject(sessionId)
          .then((project) => {
            if (!project) throw Error('project unavailable');
            if (live) setProjectId(project.id);
          })
          .catch(() => {
            pending = false;
            if (live)
              toast.showToast(t(locale, 'app.desktopTranscription.layerActionFailed'), 'error');
          });
      });
    const back = () => {
      if (target?.sessionId !== latest.current.sessionId) return;
      memory.current.selection.id = target.personId;
      open();
    };
    window.addEventListener('jieyu:back-to-participant', back);
    window.addEventListener('jieyu:manage-participants', open);
    return () => {
      live = false;
      window.removeEventListener('jieyu:back-to-participant', back);
      window.removeEventListener('jieyu:manage-participants', open);
    };
  }, [projectId, locale, toast, target]);
  return projectId ? (
    <ProfileOrigin.Provider value={memory.current}>
      <DesktopMetadataDialog
        host={props.host}
        sessionId={props.sessionId}
        kind="project"
        initialTab="people"
        id={projectId}
        onClose={() => {
          setProjectId(null);
          props.refresh();
        }}
      />
    </ProfileOrigin.Provider>
  ) : null;
}
