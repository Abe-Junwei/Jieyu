function enabled(value: string | undefined, fallback: boolean) {
  if (/^(1|true)$/i.test(value?.trim() ?? '')) return true;
  if (/^(0|false)$/i.test(value?.trim() ?? '')) return false;
  return fallback;
}

export const assetNamingEnabled = enabled(process.env.VITE_DESKTOP_ASSET_NAMING_ENABLED, true);
export const assetImportFieldsFlag = enabled(
  process.env.VITE_DESKTOP_ASSET_IMPORT_FIELDS_ENABLED,
  true,
);
export const assetImportFieldsEnabled = assetNamingEnabled || assetImportFieldsFlag;
export const languageDisplayEnabled = enabled(
  process.env.VITE_DESKTOP_LANGUAGE_DISPLAY_ENABLED,
  true,
);

const importFieldsSubmit = /^(Save as project asset|保存为项目资料)$/;
const plainImportSubmit = /^(Import asset|导入资料)$/;

/** Project materials panel: naming presets apply. */
export const assetImportSubmit = assetNamingEnabled
  ? /^(Import|导入)$/
  : assetImportFieldsFlag
    ? importFieldsSubmit
    : plainImportSubmit;

/** Embedded pickers, proof, and temporary registration do not apply naming presets. */
export const assetEmbeddedImportSubmit = assetImportFieldsFlag
  ? importFieldsSubmit
  : plainImportSubmit;

export const assetReuseSubmit = assetNamingEnabled
  ? /^(Reuse asset|复用资料)$/
  : assetImportSubmit;

export const assetReusedNotice = assetNamingEnabled
  ? /^(Reused the existing asset without using another number\.|已复用已有资料，未占用新序号。)$/
  : /^(Reused the existing asset and kept its information\.|已复用已有资料，保留原有信息。)$/;

export const assetImportNameField = assetNamingEnabled
  ? /^(File name|文件名)$/
  : /^(File name \(required\)|文件名（必填）)$/;

export function assetImportedName(stem: string, extension: string) {
  return assetNamingEnabled ? stem + extension : stem;
}
