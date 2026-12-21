import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { t, tf, useLocale } from '../i18n';
import type { Draft } from './useLanguageDraft';
import { IconTipTrigger } from '../components/ui/IconTip';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

// Measure only vertical geometry. Horizontal lines flex with the visible actions.
// Work from leaves inward so asymmetric subtrees meet at the first/last child midpoint.
function alignBranch(branch: HTMLElement): number {
  const label = branch.firstElementChild as HTMLElement;
  const list = branch.querySelector<HTMLElement>(':scope > ul');
  let center = branch.offsetHeight / 2;
  const input = label.querySelector('input');
  if (input) center = label.offsetTop + input.offsetTop + input.offsetHeight / 2;
  if (list && list.children.length) {
    const centers = Array.from(list.children, (child) => {
      const item = child as HTMLElement;
      return item.offsetTop + alignBranch(item);
    });
    const first = centers[0]!;
    const last = centers[centers.length - 1]!;
    center = list.offsetTop + (first + last) / 2;
    list.style.setProperty('--fork-top', first + 'px');
    list.style.setProperty('--fork-height', last - first + 1 + 'px');
  }
  center = Math.round(center);
  branch.style.setProperty('--branch-center', center + 'px');
  return center;
}

export function useBranchLayout() {
  const tree = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const root = tree.current?.firstElementChild as HTMLElement | null;
    if (!root) return;
    const align = () => alignBranch(root);
    align();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(align);
    root.querySelectorAll('li, input, .variety-label').forEach((el) => observer.observe(el));
    observer.observe(root);
    return () => observer.disconnect();
  });
  return tree;
}

export function LanguageBranch({
  label,
  children,
  editing,
  group,
  active,
}: {
  label: ReactNode;
  children?: ReactNode;
  editing?: boolean;
  group?: string;
  active?: boolean;
}) {
  return (
    <li className="variety-branch" data-active={active} data-input={editing}>
      <div className="variety-label">{label}</div>
      {children && <ul aria-label={group}>{children}</ul>}
    </li>
  );
}

export function navigateBranches(event: React.KeyboardEvent<HTMLUListElement>) {
  if (
    !(event.target instanceof HTMLButtonElement) ||
    event.altKey ||
    event.metaKey ||
    event.ctrlKey
  )
    return;
  const branch = event.target.closest('li');
  if (!branch) return;
  const target = {
    ArrowUp: branch.previousElementSibling,
    ArrowDown: branch.nextElementSibling,
    ArrowLeft: branch.parentElement?.closest('li'),
    ArrowRight: branch.querySelector(':scope > ul > li'),
  }[event.key];
  const control = target?.querySelector<HTMLElement>(
    ':scope > .variety-label :is(button, input):enabled',
  );
  if (control) {
    event.preventDefault();
    control.focus();
  }
}

export function BranchRemove({
  label,
  reason,
  onRemove,
  children,
}: {
  label: string;
  reason: string | undefined;
  onRemove: () => void;
  children: ReactNode;
}) {
  const remove = (
    <button
      type="button"
      className="icon-btn"
      aria-label={label}
      onKeyDown={(event) => {
        if (
          !reason &&
          !event.repeat &&
          !event.nativeEvent.isComposing &&
          ['Delete', 'Backspace'].includes(event.key)
        ) {
          event.preventDefault();
          onRemove();
        }
      }}
      aria-disabled={!!reason}
      aria-description={reason}
      onClick={() => {
        if (!reason) onRemove();
      }}
    >
      {children}
    </button>
  );
  return reason ? <IconTipTrigger label={reason}>{remove}</IconTipTrigger> : remove;
}

export function useBranchFocus(drafts: readonly unknown[]) {
  const form = useRef<HTMLDivElement>(null);
  const focus = useRef<string | null>(null);
  const findControl = (id: string) =>
    form.current?.querySelector<HTMLElement>(
      '[name="' + CSS.escape(id) + '"],[data-draft="' + CSS.escape(id) + '"]',
    );
  useLayoutEffect(() => {
    if (!focus.current) return;
    const target =
      findControl(focus.current) ??
      form.current?.querySelector<HTMLElement>('[data-child="' + CSS.escape(focus.current) + '"]');
    target?.focus();
    target
      ?.closest('.directory-local-entry')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    focus.current = null;
  }, [drafts]);
  return { form, focus, findControl };
}

export function DraftBranch({
  draft,
  removeLabel,
  onAdd,
  onDiscard,
  children,
}: {
  draft: Draft;
  removeLabel: string;
  onAdd: () => void;
  onDiscard: () => void;
  children: ReactNode;
}) {
  const locale = useLocale();
  return (
    <LanguageBranch
      group={draft.name}
      active={draft.kind === 'dialect'}
      label={
        <>
          <span tabIndex={-1} data-draft={draft.id}>
            {draft.name}
          </span>
          <div className="variety-tools">
            {draft.kind === 'dialect' && (
              <IconTipButton
                className="icon-btn"
                label={tf(locale, 'app.creation.localFor', { name: draft.name })}
                name={'local-' + draft.id}
                onClick={onAdd}
              >
                <JieyuIcon name="Plus" className={JIEYU_ICON_INLINE} />
              </IconTipButton>
            )}
            <BranchRemove
              label={removeLabel}
              reason={children ? t(locale, 'app.directory.hasChildren') : undefined}
              onRemove={onDiscard}
            >
              <JieyuIcon name="Trash2" className={JIEYU_ICON_INLINE} />
            </BranchRemove>
          </div>
        </>
      }
    >
      {children}
    </LanguageBranch>
  );
}
