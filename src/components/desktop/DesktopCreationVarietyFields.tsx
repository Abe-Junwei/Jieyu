import { languagePaths } from '../../desktop/languagePaths';
import { useState } from 'react';
import { t, tf, useLocale } from '../../i18n';
import type { CreationVariety } from '../../pages/desktopProjectCreationDraft';
import { FormField } from '../ui/FormField';
import { IconTipButton } from '../ui/IconTip';
import { JieyuIcon } from '../ui/JieyuIcon';
import { ModalPanel } from '../ui/ModalPanel';
import { PanelButton } from '../ui/PanelButton';
import { VarietyRow, AddLocalVariety } from './VarietyRow';
import { CreationInputTag } from './CreationInputTag';
import type { useCreationVarietyInput } from './useCreationVarietyInput';

export function DesktopCreationVarietyFields({
  id,
  language,
  entries,
  disabled,
  shared,
  input,
  onAdd,
  onRemove,
  members = [],
  role,
}: {
  id: string;
  language: string;
  entries: CreationVariety[];
  disabled: boolean;
  shared: boolean;
  input: ReturnType<typeof useCreationVarietyInput>;
  onAdd: (item: Omit<CreationVariety, 'draftId'>) => void;
  onRemove: (draftId: string) => void;
  members?: string[];
  role?: 'object' | 'working';
}) {
  const locale = useLocale();
  const [confirm, setConfirm] = useState<CreationVariety | null>(null);
  const paths = languagePaths([
    { id, label: language },
    ...entries.map((item) => ({
      id: item.draftId,
      label: item.name,
      parentId: item.dialectId ?? id,
    })),
  ]);
  const display = (item: CreationVariety) => {
    const node = paths.get(item.draftId)!;
    return entries.some(
      (other) =>
        other.draftId !== item.draftId &&
        other.name === item.name &&
        other.dialectId !== item.dialectId,
    )
      ? node.path
      : node.label;
  };
  const dialects = entries.filter((item) => !item.dialectId);
  const children = (dialectId: string) => entries.filter((item) => item.dialectId === dialectId);
  const affected = confirm ? children(confirm.draftId) : [];
  const dialectButton = id + '-dialect';
  function removeDialect(item: CreationVariety) {
    setConfirm(null);
    onRemove(item.draftId);
    input.focus(dialectButton);
  }
  function group(parent?: CreationVariety) {
    const isDialect = !parent;
    const target = parent ? id + '-' + parent.draftId : dialectButton;
    const items = parent ? children(parent.draftId) : dialects;
    const owner = parent ? display(parent) : language;
    const label = tf(locale, parent ? 'app.creation.localFor' : 'app.creation.dialectFor', {
      name: owner,
    });
    const current = input.entry?.id === target ? input.entry : null;
    const field = target + '-input';
    const duplicate = items.filter((item) => item.name === current?.value.trim().normalize());
    function add() {
      const name = current?.value.trim().normalize('NFC');
      if (!name) return;
      onAdd({ name, ...(parent ? { dialectId: parent.draftId } : {}) });
      input.close();
    }
    const trigger = { id: target, disabled, onClick: () => input.start(target) };
    if (isDialect && !current) return null;
    return (
      <div className={isDialect ? 'creation-dialect-input' : 'creation-child-list'}>
        {!isDialect && items.length > 0 && (
          <span className="creation-kind">{t(locale, 'app.creation.local')}</span>
        )}
        {!isDialect &&
          items.map((item) => (
            <CreationInputTag
              key={item.draftId}
              name={
                role && members.includes(item.draftId)
                  ? `${display(item)} · ${t(locale, `app.workspace.${role}Languages`)}`
                  : display(item)
              }
              id={id + item.draftId}
              disabled={disabled}
              removeLabel={t(locale, 'app.creation.removeLocal')}
              onRemove={() => {
                onRemove(item.draftId);
                input.focus(current ? field : target);
              }}
            />
          ))}
        {!current ? (
          <AddLocalVariety {...trigger} label={label} compact={!!items.length} />
        ) : (
          <FormField
            className="creation-variety-edit"
            label={isDialect ? undefined : label}
            htmlFor={field}
            error={
              current.error ? (
                <span role="alert" id={field + '-error'}>
                  {current.error}
                </span>
              ) : undefined
            }
          >
            <div className="creation-entry">
              <input
                id={field}
                aria-label={isDialect ? label : undefined}
                autoFocus
                disabled={disabled}
                value={current.value}
                aria-invalid={!!current.error}
                aria-describedby={current.error ? field + '-error' : undefined}
                onChange={(event) => input.change(event.target.value)}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === 'Escape' || event.key === 'Enter') {
                    event.preventDefault();
                    event.stopPropagation();
                    if (event.key === 'Escape') input.close();
                    else add();
                  }
                  if (event.key === 'Backspace' && !isDialect && !current.value && items.length) {
                    event.preventDefault();
                    if (!event.repeat)
                      event.currentTarget
                        .closest('.creation-variety-edit')
                        ?.previousElementSibling?.querySelector('button')
                        ?.focus();
                  }
                }}
              />
              <PanelButton variant="ghost" disabled={disabled} onClick={input.close}>
                {t(locale, 'app.dashboard.cancel')}
              </PanelButton>
              <PanelButton
                variant="primary"
                disabled={disabled || !current.value.trim()}
                onClick={add}
              >
                {t(
                  locale,
                  duplicate.length ? 'app.creation.newIdentity' : 'app.directory.addVariety',
                )}
              </PanelButton>
            </div>
            {!!duplicate.length && (
              <div>
                <p className="creation-hint" role="status">
                  {tf(locale, 'app.creation.duplicateVariety', {
                    name: duplicate[0]!.name,
                    parent: owner,
                  })}
                </p>
                {duplicate.map((item) => (
                  <PanelButton
                    key={item.draftId}
                    size="compact"
                    variant="subtle"
                    onClick={() => {
                      input.close();
                      input.focus(id + item.draftId);
                    }}
                  >
                    {tf(locale, 'app.creation.reuseIdentity', {
                      name: paths.get(item.draftId)!.path,
                    })}
                  </PanelButton>
                ))}
              </div>
            )}
          </FormField>
        )}
      </div>
    );
  }
  return (
    <div id={id} className="creation-variety-fields">
      {dialects.map((dialect) => (
        <VarietyRow
          key={dialect.draftId}
          name={
            <>
              <strong tabIndex={-1} id={id + dialect.draftId}>
                {display(dialect)}
              </strong>
              {role && members.includes(dialect.draftId) ? (
                <small className="creation-role-mark">
                  {t(locale, `app.workspace.${role}Languages`)}
                </small>
              ) : null}
            </>
          }
          action={
            <IconTipButton
              label={tf(locale, 'app.creation.removeDialect', { name: display(dialect) })}
              disabled={disabled}
              className="icon-btn creation-row-remove"
              onClick={() => {
                if (!input.finish()) return;
                if (children(dialect.draftId).length) setConfirm(dialect);
                else removeDialect(dialect);
              }}
            >
              <JieyuIcon name="Trash" />
            </IconTipButton>
          }
        >
          {group(dialect)}
        </VarietyRow>
      ))}
      {group()}
      {confirm && (
        <ModalPanel
          isOpen
          hideCloseButton
          topmost
          onClose={() => setConfirm(null)}
          title={tf(locale, 'app.creation.removeTitle', { name: paths.get(confirm.draftId)!.path })}
          footer={
            <>
              <PanelButton autoFocus variant="ghost" onClick={() => setConfirm(null)}>
                {t(locale, 'app.dashboard.cancel')}
              </PanelButton>
              <PanelButton variant="danger" onClick={() => removeDialect(confirm)}>
                {t(locale, 'app.creation.removeAll')}
              </PanelButton>
            </>
          }
        >
          <p>
            {tf(locale, 'app.creation.removeChildren', {
              count: affected.length,
              names: new Intl.ListFormat(locale).format(affected.map(display)),
            })}
            {shared && t(locale, 'app.creation.removeShared')}
          </p>
        </ModalPanel>
      )}
    </div>
  );
}
