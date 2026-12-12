import type { ReactNode, Ref } from 'react';
import '../../styles/pages/desktop-page-header.css';

export function DesktopPageHeader({
  title,
  headingRef,
  action,
  children,
  className,
}: {
  title: string;
  headingRef?: Ref<HTMLHeadingElement>;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header className={className}>
      <div className="desktop-page-title">
        <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
          {title}
        </h1>
        {action}
      </div>
      {children}
    </header>
  );
}
