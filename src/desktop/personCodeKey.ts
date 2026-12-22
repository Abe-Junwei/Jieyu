export function codeKey(value: string) {
  const code = value.trim().normalize('NFKC').trim();
  if (code === '' || code.includes('\0')) throw Error('invalid code');
  return Array.from(code, (c) => (c === 'ı' ? c : c.toLowerCase().toUpperCase()))
    .join('')
    .normalize('NFKC');
}
