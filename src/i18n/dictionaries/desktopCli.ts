export const desktopCliZh = {
  'cli.install': '安装 jieyu 命令',
  'cli.uninstall': '卸载 jieyu 命令',
  'cli.installed': '已安装 jieyu 命令。如果终端找不到命令，请将 ~/.local/bin 加入 PATH。',
  'cli.removed': '已卸载 jieyu 命令。',
  'cli.installFailed': '无法更改 jieyu 命令。请检查目录权限或已有同名文件。',
  'cli.usage':
    '用法：jieyu inspect|doctor|diagnose <项目目录> [--json]；jieyu export <项目目录> --out <文件.jyt 或 文件.jym>。诊断加 --out <文件.json> 可保存报告。',
  'cli.busy': '项目正在使用，请先在解语中关闭项目。',
  'cli.invalid': '不是解语项目库或格式版本不符。',
  'cli.failed': '命令执行失败。',
  'cli.tooLarge': '交换包压缩前或压缩后超过 32 MiB，未导出。',
  'cli.inconsistent': '项目或交换包未通过一致性检查，未导出。',
  'cli.output': '无法写出，请选择项目目录之外尚不存在的文件。',
  'cli.saved': '已写出文件。',
  'cli.inspect': '格式版本 {version}，文稿 {manuscripts}，录音 {recordings}。',
  'cli.doctor':
    '格式版本 {version}，完整性错误 {integrityErrors}，外键错误 {foreignKeyErrors}，孤立备注 {orphanNoteCount}。',
  'cli.unavailable': '损坏，无法检查',
  'cli.preview': '诊断预览',
};
export const desktopCliEn: Record<keyof typeof desktopCliZh, string> = {
  'cli.install': 'Install jieyu Command',
  'cli.uninstall': 'Uninstall jieyu Command',
  'cli.installed': 'Installed jieyu. If the command is unavailable, add ~/.local/bin to PATH.',
  'cli.removed': 'Uninstalled jieyu.',
  'cli.installFailed': 'Cannot change the command. Check permissions and existing files.',
  'cli.usage':
    'Usage: jieyu inspect|doctor|diagnose <project> [--json] or jieyu export <project> --out <file.jyt or file.jym>. Add --out <file.json> to save diagnostics.',
  'cli.busy': 'Close this project in Jieyu first.',
  'cli.invalid': 'Not a Jieyu project or incompatible format.',
  'cli.failed': 'Command failed.',
  'cli.tooLarge': 'The package exceeds 32 MiB before or after compression. No file was exported.',
  'cli.inconsistent': 'The project or package failed validation. No file was exported.',
  'cli.output': 'Choose a new file outside the project directory.',
  'cli.saved': 'File saved.',
  'cli.inspect': 'Format {version}, manuscripts {manuscripts}, recordings {recordings}.',
  'cli.doctor':
    'Format {version}, integrity errors {integrityErrors}, foreign key errors {foreignKeyErrors}, orphan notes {orphanNoteCount}.',
  'cli.unavailable': 'unreadable due to corruption',
  'cli.preview': 'Diagnostic preview',
};
