import { createContext, useContext } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';
import type { participantMemory } from './participantMemory';

type Memory = ReturnType<typeof participantMemory>;
type Role = 'spoken' | 'addressed';
type Destination = {
  sessionId: string;
  manuscriptId: string;
  personId: string;
  role: Role;
  type: string;
  offset: number;
};
export const ProfileOrigin = createContext<Memory | null>(null);
export const ProfileNavigation = createContext<{
  sessionId: string;
  memory: Memory;
  leave: (go: () => void) => void;
} | null>(null);
export function ParticipantSegmentLink(props: {
  type: string;
  name: string;
  count: number;
  personId: string;
  role: Role;
  manuscriptId: string;
}) {
  const owner = useContext(ProfileNavigation);
  const navigate = useNavigate();
  const locale = useLocale();
  const { name, count, personId, role, manuscriptId } = props;
  if (!owner) return count;
  return (
    <PanelButton
      variant="ghost"
      size="compact"
      aria-label={tf(locale, `app.interlocutorFilter.${role}`, { name, count })}
      onClick={() =>
        owner.leave(() => {
          const destination: Destination = {
            sessionId: owner.sessionId,
            manuscriptId,
            personId,
            role,
            type: props.type,
            offset: owner.memory.offset.get(personId) ?? 0,
          };
          void navigate('/transcription', { state: { participantSegments: destination } });
        })
      }
    >
      {count}
    </PanelButton>
  );
}
export function useParticipantTarget(): Destination | undefined {
  const location = useLocation();
  return location.state?.participantSegments;
}
export function BackToParticipant() {
  const target = useParticipantTarget();
  const locale = useLocale();
  return target ? (
    <IconTipButton
      className="icon-btn"
      label={t(locale, 'app.interlocutorFilter.back')}
      onClick={() => window.dispatchEvent(new Event('jieyu:back-to-participant'))}
    >
      <JieyuIcon name="ArrowLeft" />
    </IconTipButton>
  ) : null;
}
