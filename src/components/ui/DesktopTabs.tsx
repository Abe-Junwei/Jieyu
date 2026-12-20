import { useTabIndicator } from '../../hooks/ui/useTabIndicator';
import '../../styles/foundation/desktop-tabs.css';
import { PanelButton } from './PanelButton';

export function DesktopTabs<T extends string>({
  prefix,
  label,
  items,
  value,
  onChange,
  appearance,
}: {
  prefix: string;
  label: string;
  items: readonly { id: T; label: string; disabled?: boolean }[];
  value: T;
  onChange: (id: T) => void;
  appearance: 'underline' | 'segmented';
}) {
  const root = useTabIndicator(value);
  const enabled = items.filter((item) => !item.disabled);
  const underline = appearance === 'underline';
  const Button = underline ? PanelButton : 'button';
  return (
    <div
      className={underline ? 'desktop-tabs-underline' : 'dashboard-tabs'}
      ref={root}
      role="tablist"
      aria-label={label}
    >
      {items.map((item) => (
        <Button
          key={item.id}
          type="button"
          className={underline ? undefined : 'dashboard-tab'}
          id={`${prefix}-${item.id}-tab`}
          role="tab"
          aria-selected={value === item.id}
          aria-controls={`${prefix}-${item.id}`}
          tabIndex={value === item.id ? 0 : -1}
          disabled={item.disabled}
          onClick={() => onChange(item.id)}
          onKeyDown={(event) => {
            const index = enabled.indexOf(item);
            const count = enabled.length;
            if (!count) return;
            let next;
            switch (event.key) {
              case 'Home':
                next = 0;
                break;
              case 'End':
                next = count - 1;
                break;
              case 'ArrowRight':
                next = (index + 1) % count;
                break;
              case 'ArrowLeft':
                next = (index + count - 1) % count;
                break;
              default:
                return;
            }
            event.preventDefault();
            const target = enabled[next];
            if (target) {
              document.getElementById(`${prefix}-${target.id}-tab`)?.focus();
              onChange(target.id);
            }
          }}
        >
          <span>{item.label}</span>
        </Button>
      ))}
    </div>
  );
}
