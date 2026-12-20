import { useRef, useLayoutEffect, useImperativeHandle, type Ref } from 'react';
import type { CloseEditor, CloseDraft } from '../desktop/projectClose';
import { t, useLocale } from '../i18n';
import type { useDesktopMetadataController } from './useDesktopMetadataController';
import type { useProjectRecordLeave } from './useProjectRecordLeave';

// Expose only a version identity and an area label; field values never enter the close dialog.
export function useProjectCloseEditor(
  ref: Ref<CloseEditor> | undefined,
  model: ReturnType<typeof useDesktopMetadataController>,
  leave: ReturnType<typeof useProjectRecordLeave>,
  participant: boolean,
  reveal: Parameters<typeof model.save>[0],
  clearNavigation: () => void,
) {
  const locale = useLocale();
  const version = useRef({});
  useLayoutEffect(() => {
    version.current = {};
  }, [model.name, model.description, model.lists, model.fieldValues]);
  useImperativeHandle(ref, () => ({
    get pendingAction() {
      return !!leave.closeRecord.current?.pendingAction;
    },
    get busy() {
      const record = leave.closeRecord.current;
      return (
        model.busy ||
        model.leaving ||
        !!record?.busy ||
        ((participant || model.recordOpen) && !record?.drafts.length)
      );
    },
    get drafts() {
      const items: CloseDraft[] = [...(leave.closeRecord.current?.drafts ?? [])];
      if (model.dirty || model.unknown)
        items.push({
          area: t(locale, 'app.workspace.info'),
          version: version.current,
          unknown: model.unknown,
          conflict: !!model.conflict,
          save: async () =>
            model.unknown
              ? ((await model.check(true)) ?? 'saveUnknown')
              : ((await model.save(reveal, true)) ?? 'saveFailed'),
        });
      return items;
    },
    restore: leave.restoreField,
    clearNavigation,
  }));
}
