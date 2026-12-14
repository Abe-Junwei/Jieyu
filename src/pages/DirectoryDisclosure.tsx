import { useState, type ReactNode } from 'react';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';

export function DirectoryDisclosure({
  title,
  caption,
  initial = false,
  children,
}: {
  title: string;
  caption?: string;
  initial?: boolean;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(initial);
  return (
    <details
      className="directory-disclosure"
      open={initial}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary>
        <span>{title}</span>
        {!expanded && caption && <span className="directory-caption">{caption}</span>}
        <JieyuIcon name="ChevronRight" className={JIEYU_ICON_INLINE} />
      </summary>
      <div className="directory-disclosure-body">{children}</div>
    </details>
  );
}
