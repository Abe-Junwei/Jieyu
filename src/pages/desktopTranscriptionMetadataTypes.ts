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
    addressee?: string;
    grammarMark?: 'suspect' | 'ungrammatical';
    onOpenRecord?: () => void;
    onSetAddressee?: (value: string | null) => void;
    formRanges?: SegmentFormRange[];
    onOpenForm?: (id: string) => void;
  };
}
