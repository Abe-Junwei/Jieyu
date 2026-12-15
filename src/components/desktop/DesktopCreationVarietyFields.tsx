import { useState } from 'react';
import { t, tf, useLocale } from '../../i18n';
import type { CreationVariety } from '../../pages/desktopProjectCreationDraft';
import { FormField } from '../ui/FormField';
import { IconTipButton } from '../ui/IconTip';
import { JieyuIcon } from '../ui/JieyuIcon';
import { ModalPanel } from '../ui/ModalPanel';
import { PanelButton } from '../ui/PanelButton';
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
}: {
  id: string;
  language: string;
  entries: CreationVariety[];
  disabled: boolean;
  shared: boolean;
  input: ReturnType<typeof useCreationVarietyInput>;
  onAdd: (item: Omit<CreationVariety, 'draftId'>) => void;
  onRemove: (draftId: string) => void;
}) {
  const locale = useLocale();
  const [confirm, setConfirm] = useState<CreationVariety | null>(null);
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
    const owner = parent?.name ?? language;
    const label = tf(locale, parent ? 'app.creation.localFor' : 'app.creation.dialectFor', {
      name: owner,
    });
    const current = input.entry?.id === target ? input.entry : null;
    const field = target + '-input';
    function add() {
      const name = current?.value.trim().normalize('NFC');
      if (!name) return;
      if (items.some((item) => item.name === name)) {
        input.error(
          tf(locale, 'app.creation.duplicateVariety', {
            name,
            parent: owner,
          }),
        );
        return;
      }
      onAdd({ name, ...(parent ? { dialectId: parent.draftId } : {}) });
      if (isDialect) input.close();
      else {
        input.change('');
        document.getElementById(field)?.focus();
      }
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
              name={item.name}
              disabled={disabled}
              removeLabel={t(locale, 'app.creation.removeLocal')}
              onRemove={() => {
                onRemove(item.draftId);
                input.focus(current ? field : target);
              }}
            />
          ))}
        {!current ? (
          !isDialect && items.length ? (
            <IconTipButton {...trigger} label={label} className="icon-btn">
              <JieyuIcon name="Plus" />
            </IconTipButton>
          ) : (
            <PanelButton {...trigger} variant="ghost" size="compact" aria-label={label}>
              {t(locale, 'app.directory.addVernacular')}
            </PanelButton>
          )
        ) : (
          <FormField
            className="creation-variety-edit"
            label={label}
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
                {t(locale, 'app.directory.addVariety')}
              </PanelButton>
            </div>
          </FormField>
        )}
      </div>
    );
  }
  return (
    <div id={id} className="creation-variety-fields">
      {dialects.map((dialect) => (
        <div className="creation-dialect" key={dialect.draftId}>
          <div className="creation-dialect-row">
            <span className="creation-kind">{t(locale, 'app.creation.dialect')}</span>
            <strong>{dialect.name}</strong>
            <IconTipButton
              label={tf(locale, 'app.creation.removeDialect', { name: dialect.name })}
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
          </div>
          {group(dialect)}
        </div>
      ))}
      {group()}
      {confirm && (
        <ModalPanel
          isOpen
          hideCloseButton
          topmost
          onClose={() => setConfirm(null)}
          title={tf(locale, 'app.creation.removeTitle', { name: confirm.name })}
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
              names: new Intl.ListFormat(locale).format(affected.map((item) => item.name)),
            })}
            {shared && t(locale, 'app.creation.removeShared')}
          </p>
        </ModalPanel>
      )}
    </div>
  );
}
