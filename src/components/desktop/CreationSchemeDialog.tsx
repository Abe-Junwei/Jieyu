import { useRef, useState } from 'react';
import type { CreationCatalogLanguage } from '../../desktop/creationCatalogTypes';
import type { CreationLanguageLists } from '../../pages/desktopProjectCreationDraft';
import { t, useLocale } from '../../i18n';
import { ModalPanel } from '../ui/ModalPanel';
import { DesktopProjectInfoPage } from '../../pages/DesktopProjectInfoPage';
import { ProjectColumns } from '../../pages/ProjectColumns';
import { LanguageDirectoryNavigation } from '../../pages/LanguageDirectoryNavigation';
import { SchemeEditor, type SchemeInput } from '../../pages/SchemeEditor';
import '../../styles/pages/desktop-language-directory.css';

export function CreationSchemeDialog({
  language,
  lists,
  onSave,
  onClose,
}: {
  language: CreationCatalogLanguage;
  lists: CreationLanguageLists;
  onSave: (input: SchemeInput) => void;
  onClose: () => void;
}) {
  const locale = useLocale();
  const root = useRef<HTMLDivElement>(null);
  const directoryRef = useRef<HTMLElement>(null);
  const [width, setWidth] = useState<number>();
  const { draftId: id, label, orthographies } = language;
  const schemes = orthographies.map(({ draftId, definition }) => ({ ...definition, id: draftId }));
  // No session exists yet. Keep navigation locked just like an open record in Project details.
  const locked = () => {};
  const editor = (
    <ProjectColumns catalog narrowDetail width={width} setWidth={setWidth}>
      <LanguageDirectoryNavigation
        tab="orthographies"
        directoryRef={directoryRef}
        options={[{ id, label, path: label, parent: null }]}
        selected={id}
        locked
        model={{ schemes, lists, snapshot: null }}
        roles={null}
        schemeId=""
        edit={locked}
        choose={locked}
        selectScheme={locked}
        openScheme={locked}
      />
      <fieldset className="directory-content" data-editing="true">
        <SchemeEditor
          label={label}
          existing={orthographies}
          cancel={onClose}
          save={(input) => {
            onSave(input);
            onClose();
          }}
        />
      </fieldset>
    </ProjectColumns>
  );
  return (
    <ModalPanel
      isOpen
      renderShell={false}
      opaqueOverlay
      onClose={onClose}
      ariaLabel={t(locale, 'app.workspace.info')}
      layoutStyle={{ width: '100%', height: '100%', maxHeight: '100%' }}
    >
      <DesktopProjectInfoPage
        root={root}
        tab="orthographies"
        setTab={locked}
        editing
        directory
        loaded
        hasCustom={false}
        actions={null}
        feedback={null}
        sections={{
          basic: null,
          languages: null,
          orthographies: editor,
          distribution: null,
          usage: null,
          custom: null,
        }}
      />
    </ModalPanel>
  );
}
