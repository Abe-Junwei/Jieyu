export const fieldwork = !/^(0|false)$/i.test(
  process.env.VITE_DESKTOP_FIELDWORK_PANELS_ENABLED?.trim() ?? '',
);
export const projectInfoLayout =
  fieldwork &&
  !/^(0|false)$/i.test(process.env.VITE_DESKTOP_PROJECT_INFO_LAYOUT_ENABLED?.trim() ?? '');
export const participantsEnabled =
  projectInfoLayout &&
  !/^(0|false)$/i.test(process.env.VITE_DESKTOP_PARTICIPANTS_ENABLED?.trim() ?? '');
export const tabbed =
  fieldwork || /^(1|true)$/i.test(process.env.VITE_DESKTOP_PROJECT_INFO_TABS_ENABLED?.trim() ?? '');
export const batchInterlocutorsEnabled =
  participantsEnabled &&
  !/^(0|false)$/i.test(process.env.VITE_DESKTOP_LAYER_RECORDS_ENABLED?.trim() ?? '') &&
  !/^(0|false)$/i.test(process.env.VITE_DESKTOP_INTERLOCUTORS_ENABLED?.trim() ?? '') &&
  !/^(0|false)$/i.test(process.env.VITE_DESKTOP_TRANSCRIPTION_BATCH_EDITING_ENABLED?.trim() ?? '');
