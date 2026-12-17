import { PanelButton } from './PanelButton';
import '../../styles/foundation/form-switch.css';

/** Project information Switch, Pixso 11:29719 and 11:29702. */
export function FormSwitch({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <PanelButton
      variant="ghost"
      role="switch"
      className="form-switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span aria-hidden="true" />
      {label}
    </PanelButton>
  );
}
