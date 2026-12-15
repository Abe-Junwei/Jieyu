import { JieyuIcon } from '../ui/JieyuIcon';

export function CreationInputTag({
  name,
  removeLabel,
  disabled,
  onRemove,
  pending = false,
}: {
  name: string;
  removeLabel: string;
  disabled: boolean;
  onRemove: () => void;
  pending?: boolean;
}) {
  return (
    <span className={pending ? 'creation-pending-language' : 'creation-variety-tag'}>
      <span>{name}</span>
      <button
        type="button"
        className="icon-btn"
        disabled={disabled}
        aria-label={`${removeLabel} ${name}`}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Backspace' || event.key === 'Delete') {
            event.preventDefault();
            if (!event.repeat) onRemove();
          }
        }}
        onClick={onRemove}
      >
        <JieyuIcon name="X" />
      </button>
    </span>
  );
}
