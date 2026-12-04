/** A single portable directory component. Preserve the user's spelling; never silently sanitize it. */
export function projectCreationName(raw: string): string {
  const name = raw.trim().normalize('NFC');
  if (
    !name ||
    name === '.' ||
    name === '..' ||
    /[<>:"/\\|?*]|\p{Cc}/u.test(name) ||
    name.endsWith('.') ||
    new TextEncoder().encode(name).length > 255 ||
    /^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(name)
  )
    throw new Error('invalid creation folder name');
  return name;
}
