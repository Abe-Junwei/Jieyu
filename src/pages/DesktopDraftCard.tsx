import { type ComponentProps } from 'react';
import { TimelineAnnotationItem } from '../components/TimelineAnnotationItem';
import { useDraftSelector, type DraftTextSource } from '../desktop/useDesktopDraftChannel';

// Keep the same card and controlled input mounted when the first edit starts.
export function DesktopDraftCard({
  source,
  draftKey,
  ...props
}: ComponentProps<typeof TimelineAnnotationItem> & {
  draftKey: string;
  source?: DraftTextSource | undefined;
}) {
  const text = useDraftSelector(source, (draft) =>
    draft?.unitId === draftKey ? draft.text : null,
  );
  return <TimelineAnnotationItem {...props} draft={text ?? props.draft} />;
}
