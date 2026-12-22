import type { ReactNode } from 'react';
import { PanelButton } from '../ui/PanelButton';
import { IconTipTrigger } from '../ui/IconTip';
import { JieyuIcon } from '../ui/JieyuIcon';

export function CreationInputTag({
  name,
  id,
  removeLabel,
  disabled,
  onRemove,
  pending = false,
  children,
  disabledReason,
  undo,
}: {
  name: string;
  id?: string;
  removeLabel: string;
  disabled: boolean;
  onRemove: () => void;
  pending?: boolean;
  children?: ReactNode;
  disabledReason?: string | undefined;
  undo?: string | undefined;
}) {
  const button = undo ? (
    <PanelButton
      variant="subtle"
      size="compact"
      aria-label={removeLabel}
      disabled={disabled}
      onClick={onRemove}
    >
      {undo}
    </PanelButton>
  ) : (
    <button
      type="button"
      className="icon-btn"
      disabled={disabled}
      aria-disabled={disabled || !!disabledReason}
      aria-description={disabledReason}
      aria-label={children ? removeLabel : removeLabel + ' ' + name}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || disabledReason) return;
        if (event.key === 'Backspace' || event.key === 'Delete') {
          event.preventDefault();
          if (!event.repeat) onRemove();
        }
      }}
      onClick={() => {
        if (!disabledReason) onRemove();
      }}
    >
      <JieyuIcon name="X" />
    </button>
  );
  return (
    <span
      id={id}
      tabIndex={id ? -1 : undefined}
      className={pending ? 'creation-pending-language' : 'creation-variety-tag'}
      data-removed={!!undo}
    >
      {children ?? <span>{name}</span>}
      {disabledReason ? <IconTipTrigger label={disabledReason}>{button}</IconTipTrigger> : button}
    </span>
  );
}
