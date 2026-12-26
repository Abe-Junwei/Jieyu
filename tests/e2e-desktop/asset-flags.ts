/** Project materials panel: naming presets apply. */
export const assetImportSubmit = /^(Import|导入)$/;

/** Embedded pickers, proof, and temporary registration do not apply naming presets. */
export const assetEmbeddedImportSubmit = /^(Save as project asset|保存为项目资料)$/;

export const assetReuseSubmit = /^(Reuse asset|复用资料)$/;

export const assetReusedNotice =
  /^(Reused the existing asset without using another number\.|已复用已有资料，未占用新序号。)$/;

export const assetImportNameField = /^(File name|文件名)$/;

export function assetImportedName(stem: string, extension: string) {
  return stem + extension;
}
