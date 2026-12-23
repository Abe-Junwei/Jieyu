export function namingKey(text: string): string {
  return text.normalize('NFC').toLowerCase();
}

export function normalizePresetName(text: string): string {
  const name = text.trim().normalize('NFC');
  if (name === '' || [...name].length > 40 || /[\p{Cc}\p{Cs}]/u.test(name))
    throw Error('naming preset name invalid');
  return name;
}

export function normalizePrefix(text: string): string {
  if (!/^[a-zA-Z0-9]{1,16}$/.test(text)) throw Error('naming prefix invalid');
  return text.toLowerCase();
}
