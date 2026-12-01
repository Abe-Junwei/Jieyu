import type { CSSProperties, MouseEventHandler, ReactNode } from 'react';

interface NoteDocumentIconProps {
  className?: string;
  title?: string;
  ariaLabel?: string;
  style?: CSSProperties;
  onClick?: MouseEventHandler<HTMLElement>;
}

function NoteGlyph({ title }: { title?: string }): ReactNode {
  return (
    <>
      {title ? <title>{title}</title> : null}
      <path
        d="M3 1.5h5.8l3.2 3.2v7.8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1z"
        stroke="currentColor"
        strokeWidth="1.28"
        strokeLinejoin="round"
      />
      <path
        d="M5.5 6.8h4M5.5 9.4h4"
        stroke="currentColor"
        strokeWidth="1.02"
        strokeLinecap="round"
      />
    </>
  );
}

export function NoteDocumentIcon({
  className,
  title,
  ariaLabel,
  style,
  onClick,
}: NoteDocumentIconProps) {
  const noteIconStyleProps = style !== undefined ? { style } : {};
  if (!onClick) {
    return (
      <svg
        className={className}
        viewBox="0 0 16 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={ariaLabel}
        {...noteIconStyleProps}
      >
        <NoteGlyph {...(title ? { title } : {})} />
      </svg>
    );
  }

  // Interactive notes use an HTML host so 1.5px --focus-color outlines keep their
  // used value on Chromium/Linux (SVG roots can snap outline-width to 1px).
  return (
    <span
      className={className}
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      title={title}
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.currentTarget.click();
      }}
      {...noteIconStyleProps}
    >
      <svg
        viewBox="0 0 16 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ display: 'block', width: '100%', height: '100%' }}
      >
        <NoteGlyph />
      </svg>
    </span>
  );
}
