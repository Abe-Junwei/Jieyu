// Only the creation form requests a suggestion. User edits (including an empty string)
// are authoritative until the form explicitly requests a fresh suggestion.
export async function suggestProjectShortCode(title: string, manual?: string): Promise<string> {
  if (manual !== undefined) return manual;
  const tokens =
    title
      .normalize('NFC')
      .match(/\p{Script=Han}+|[A-Za-z]+(?:['’][A-Za-z]+)*|[0-9]+|[^\p{P}\p{Z}\s]/gu) ?? [];
  let suggestion = '';
  for (const token of tokens) {
    if (/^\p{Script=Han}/u.test(token)) {
      if ([...token].length + suggestion.length > 16) return '';
      try {
        const { pinyin } = await import('pinyin-pro');
        const letters = pinyin(token, { pattern: 'first', toneType: 'none', type: 'array' });
        if (
          letters.length !== [...token].length ||
          letters.some((letter) => !/^[a-z]$/i.test(letter))
        )
          return '';
        suggestion += letters.join('');
      } catch {
        return '';
      }
    } else if (/^[a-z]/i.test(token)) suggestion += token[0];
    else if (!/^[0-9]+$/.test(token)) return '';
    if (suggestion.length > 16) return '';
  }
  return suggestion.toUpperCase();
}
