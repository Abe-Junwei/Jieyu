import { createElement, useId, useRef } from 'react';
import { languagePathSeparator } from '../../desktop/languagePaths';
import { t, tf, useLocale } from '../../i18n';
import type {
  CreationRole,
  CreationVarieties,
  CreationVariety,
  SelectedCreationLanguage,
} from '../../pages/desktopProjectCreationDraft';
import type { useDesktopProjectCreationController } from '../../pages/useDesktopProjectCreationController';
import { useDismissDetails } from '../../pages/DesktopTranscriptionWorkspaceControls';
import { FormField } from '../ui/FormField';
import { JieyuIcon } from '../ui/JieyuIcon';
import { PanelButton } from '../ui/PanelButton';
import type { useCreationVarietyInput } from './useCreationVarietyInput';

type Display = NonNullable<ReturnType<typeof useDesktopProjectCreationController>['display']>;

type CardProps = {
  role: CreationRole;
  display: Display;
  varieties: CreationVarieties;
  input: ReturnType<typeof useCreationVarietyInput>;
  disabled: boolean;
  onNewScheme: (language: SelectedCreationLanguage['language']) => void;
};

const displayNameId = (role: CreationRole, languageId: string) =>
  `creation-display-${role}-${languageId}`;

/** One card per language of a role: registered path, display name and orthography. */
export function CreationDisplayCards(props: CardProps) {
  return (
    <div className="creation-display-cards">
      {props.display.rows[props.role].map((row) => (
        <CreationDisplayCard key={row.language.draftId} {...props} row={row} />
      ))}
    </div>
  );
}

function CreationDisplayCard({
  row,
  role,
  display,
  varieties,
  input,
  disabled,
  onNewScheme,
}: CardProps & { row: SelectedCreationLanguage }) {
  const locale = useLocale();
  const id = useId();
  const menu = useRef<HTMLDetailsElement>(null);
  useDismissDetails(menu);
  const languageId = row.language.draftId;
  const node = display.paths.get(languageId)!;
  const depth = node.parts.length;
  const path = node.parts.join(languagePathSeparator);
  const name = node.parts[depth - 1]!;
  const rootId = node.root;
  const trigger = `${id}-more`;
  const nameId = displayNameId(role, languageId);
  const invalid = display.invalid.has(languageId);
  const parentDialect = depth > 2 ? (row.language.parentId ?? undefined) : undefined;
  const adds = [
    ...(depth > 1
      ? [
          {
            label: t(locale, 'app.directory.addVernacular'),
            dialectId: depth === 2 ? languageId : parentDialect,
          },
        ]
      : []),
    { label: t(locale, 'app.directory.addDialect'), dialectId: undefined },
  ];
  const run = (action: () => void) => {
    if (menu.current) menu.current.open = false;
    action();
  };
  return (
    <div className="creation-display-card" role="group" aria-label={path}>
      <div className="creation-display-head">
        <span className="creation-language-name">
          <span>{path}</span>
          {depth === 1 && <small>{row.language.iso6393 ?? t(locale, 'app.creation.noIso')}</small>}
        </span>
        <details
          ref={menu}
          className="creation-display-menu"
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || !menu.current?.open) return;
            event.preventDefault();
            event.stopPropagation();
            menu.current.open = false;
            menu.current.querySelector('summary')?.focus();
          }}
        >
          <summary
            id={trigger}
            className="icon-btn"
            aria-label={`${t(locale, 'app.projectInfo.more')} · ${path}`}
            aria-disabled={disabled}
            onClick={(event) => {
              if (disabled) event.preventDefault();
            }}
          >
            <JieyuIcon name="EllipsisVertical" />
          </summary>
          <div className="desktop-action-menu" role="menu">
            {adds.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                disabled={disabled}
                onClick={() => run(() => input.start(trigger, item.dialectId ?? undefined))}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              role="menuitem"
              className="is-danger"
              disabled={disabled}
              onClick={() =>
                run(() => {
                  if (input.finish()) display.remove(role, languageId);
                })
              }
            >
              {tf(locale, 'app.creation.removeNamed', { name })}
            </button>
          </div>
        </details>
      </div>
      <div className="creation-display-fields">
        <FormField
          label={t(locale, 'app.directory.displayName')}
          htmlFor={nameId}
          error={
            invalid ? (
              <span id={`${nameId}-error`} role="alert">
                {t(locale, 'app.directory.displayNameRequired')}
              </span>
            ) : undefined
          }
        >
          <input
            id={nameId}
            value={display.values.get(languageId) ?? display.defaults.get(languageId) ?? ''}
            disabled={disabled}
            aria-invalid={invalid}
            aria-describedby={invalid ? `${nameId}-error` : undefined}
            onChange={(event) => display.change(languageId, event.target.value)}
          />
        </FormField>
        <FormField label={t(locale, 'app.creation.orthography')} htmlFor={`${id}-orthography`}>
          <select
            id={`${id}-orthography`}
            className="select-caret"
            data-language-id={languageId}
            aria-label={`${path} ${t(locale, 'app.creation.orthography')}`}
            value={row.orthographyId ?? ''}
            disabled={disabled}
            onChange={(event) => {
              if (event.target.value === 'new-scheme') onNewScheme(row.language);
              else display.scheme(role, row.language, event.target.value || null);
            }}
          >
            <button type="button">{createElement('selectedcontent')}</button>
            <option value="">{t(locale, 'app.creation.chooseOrthography')}</option>
            {row.language.orthographies.map((item) => (
              <option key={item.draftId} value={item.draftId}>
                {item.label}
              </option>
            ))}
            <option value="new-scheme">{t(locale, 'app.directory.newScheme')}…</option>
          </select>
        </FormField>
      </div>
      {input.entry?.id === trigger && (
        <CreationChildInput
          id={trigger}
          role={role}
          rootId={rootId}
          owner={input.entry.dialectId}
          entries={varieties[rootId] ?? []}
          rootLabel={display.paths.get(rootId)!.label}
          input={input}
          disabled={disabled}
          choose={display.choose}
        />
      )}
    </div>
  );
}

function CreationChildInput({
  id,
  role,
  rootId,
  owner,
  entries,
  rootLabel,
  input,
  disabled,
  choose,
}: {
  id: string;
  role: CreationRole;
  rootId: string;
  owner: string | undefined;
  entries: CreationVariety[];
  rootLabel: string;
  input: ReturnType<typeof useCreationVarietyInput>;
  disabled: boolean;
  choose: Display['choose'];
}) {
  const locale = useLocale();
  const current = input.entry!;
  const field = `${id}-input`;
  const dialect = entries.find((item) => item.draftId === owner);
  const parent = dialect?.name ?? rootLabel;
  const label = tf(locale, dialect ? 'app.creation.localFor' : 'app.creation.dialectFor', {
    name: parent,
  });
  const value = current.value.trim().normalize('NFC');
  const duplicates = entries.filter(
    (item) => item.dialectId === dialect?.draftId && item.name === value,
  );
  function add(reuse?: CreationVariety) {
    const name = reuse?.name ?? value;
    if (!name) return;
    const added = choose(
      role,
      rootId,
      { name, ...(dialect ? { dialectId: dialect.draftId } : {}) },
      reuse?.draftId,
    );
    input.close();
    input.focus(displayNameId(role, added));
  }
  return (
    <FormField
      className="creation-variety-edit"
      label={label}
      htmlFor={field}
      error={
        current.error ? (
          <span role="alert" id={`${field}-error`}>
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
          aria-describedby={current.error ? `${field}-error` : undefined}
          onChange={(event) => input.change(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key !== 'Escape' && event.key !== 'Enter') return;
            event.preventDefault();
            event.stopPropagation();
            if (event.key === 'Escape') input.close();
            else add();
          }}
        />
        <PanelButton variant="ghost" disabled={disabled} onClick={input.close}>
          {t(locale, 'app.dashboard.cancel')}
        </PanelButton>
        <PanelButton variant="primary" disabled={disabled || !value} onClick={() => add()}>
          {t(locale, duplicates.length ? 'app.creation.newIdentity' : 'app.directory.addVariety')}
        </PanelButton>
      </div>
      {!!duplicates.length && (
        <div>
          <p className="creation-hint" role="status">
            {tf(locale, 'app.creation.duplicateVariety', { name: value, parent })}
          </p>
          {duplicates.map((item) => (
            <PanelButton
              key={item.draftId}
              size="compact"
              variant="subtle"
              onClick={() => add(item)}
            >
              {tf(locale, 'app.creation.reuseIdentity', {
                name: [rootLabel, ...(dialect ? [dialect.name] : []), item.name].join(
                  languagePathSeparator,
                ),
              })}
            </PanelButton>
          ))}
        </div>
      )}
    </FormField>
  );
}
