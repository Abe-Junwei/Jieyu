import type { TextLanguageRange } from '../app/desktopProjectReadPageAccess';
import type { SegmentPeople } from '../components/TimelineSegmentRecordMarks';
import type { Locale } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { DisplayLanguageRange } from '../components/TimelineSegmentLanguages';
import type { ContextMenuItem } from '../components/ContextMenu';
import type { UnitSelfCertainty } from '../utils/unitSelfCertainty';
import type { FormTextSelection } from '../utils/desktopFormTextSelection';
import type { SegmentFormRange } from '../app/desktopProjectReadPageAccess';

export interface TranscriptionMetadata {
  items: (
    unitId: string,
    textLayerId?: string,
    unitIds?: readonly string[],
    formSelection?: FormTextSelection,
    formMenuAnchor?: HTMLElement,
  ) => ContextMenuItem[];
  paint: (
    unitId: string,
    textLayerId?: string,
  ) => {
    selfCertainty?: UnitSelfCertainty;
    noteCount: number;
    onNoteClick: () => void;
    recipientLabel?: string;
    people?: SegmentPeople;
    grammarMark?: 'suspect' | 'ungrammatical';
    onOpenRecord?: (anchor?: HTMLElement) => void;
    languageRanges?: DisplayLanguageRange[];
    onOpenLanguages?: () => void;
    formRanges?: SegmentFormRange[];
    onOpenForm?: (id: string) => void;
  };
}

export interface TranscriptionMetadataInput {
  locale: Locale;
  sessionId: string | null;
  manuscriptId: string | null;
  desktopCall: DesktopReadHost['desktopCall'] | undefined;
  selectedUnitIds: readonly string[];
  layers: readonly {
    name?: Record<string, string>;
    id: string;
    contentType?: string;
    modality?: string;
    units: readonly {
      id: string;
      textId?: string | null;
      parentUnitId?: string | null;
      speakerId?: string | null;
      recipientIds?: string[];
      audience?: 'everyone' | 'unknown' | null;
      grammarMark?: 'suspect' | 'ungrammatical';
      languageRanges?: TextLanguageRange[];
      formRanges?: SegmentFormRange[];
      selfCertainty?: UnitSelfCertainty | null;
    }[];
  }[];
  refresh: () => Promise<unknown>;
  enabled: boolean;
  roster?: readonly {
    id: string;
    name: string;
    menuName?: string | undefined;
    code?: string | undefined;
  }[];
  showRolePicker?: (id: string, anchor?: HTMLElement, recipient?: boolean) => void;
  beforeMetadata?: ((unitIds: readonly string[], go: () => void) => void) | undefined;
}

export type TextLanguageControllerInput = Pick<
  TranscriptionMetadataInput,
  'sessionId' | 'manuscriptId' | 'desktopCall' | 'locale' | 'refresh'
> & { hasRanges?: boolean; readOnly?: boolean };
