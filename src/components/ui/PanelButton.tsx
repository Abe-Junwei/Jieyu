import { JieyuIcon } from './JieyuIcon';
import { JIEYU_ICON_INLINE } from '../../utils/jieyuIcon';
import type { ComponentPropsWithRef, ReactNode } from 'react';
import { joinClassNames } from './classNames';

/**
 * 面板按钮变体 | Panel button visual variant
 */
type PanelButtonVariant =
  'default' | 'primary' | 'ghost' | 'choice' | 'subtle' | 'danger-subtle' | 'danger' | 'success';

/**
 * 面板按钮尺寸 | Panel button size
 */
type PanelButtonSize = 'default' | 'sm' | 'compact';

interface PanelButtonProps extends ComponentPropsWithRef<'button'> {
  icon?: 'Plus' | 'ArrowUp' | 'ArrowDown' | 'Undo2' | 'RotateCcw';
  variant?: PanelButtonVariant;
  size?: PanelButtonSize;
  children: ReactNode;
  'data-testid'?: string;
}

/**
 * 面板按钮组件 | Panel button component
 *
 * 自动拼接 panel-button / panel-button--{variant} / panel-button--{size} 类名，
 * 替代手动字符串拼接。
 *
 * Automatically composes panel-button CSS classes from variant and size props,
 * replacing manual string concatenation in consumer files.
 */
export function PanelButton({
  variant = 'default',
  size = 'default',
  className,
  icon,
  children,
  'data-testid': dataTestId,
  ...rest
}: PanelButtonProps) {
  return (
    <button
      type="button"
      className={joinClassNames(
        'panel-button',
        variant !== 'default' && `panel-button--${variant}`,
        size !== 'default' && `panel-button--${size}`,
        className,
      )}
      {...(dataTestId ? { 'data-testid': dataTestId } : {})}
      {...rest}
    >
      {icon && <JieyuIcon name={icon} className={JIEYU_ICON_INLINE} />}
      {children}
    </button>
  );
}

/** Detail header overflow. Both layouts keep the same trigger and focus target. */
export function PanelMoreButton(props: Omit<PanelButtonProps, 'variant' | 'icon'>) {
  const { children, className, ...rest } = props;
  return (
    <PanelButton
      {...rest}
      aria-haspopup="menu"
      variant="subtle"
      className={joinClassNames('panel-more', className)}
    >
      <span>
        {children}
        <JieyuIcon name="ChevronDown" className={JIEYU_ICON_INLINE} />
      </span>
      <JieyuIcon name="EllipsisVertical" className={JIEYU_ICON_INLINE} />
    </PanelButton>
  );
}
