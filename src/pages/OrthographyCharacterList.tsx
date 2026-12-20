import { comparableForm } from './annotation/annotationCharacterVariants';
import { useState } from 'react';
import { t, useLocale } from '../i18n';
export function CharacterList({
  characters,
  order,
  variants,
}: {
  characters: string;
  order: string;
  variants: string;
}) {
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const groups = variants
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter((g): g is [string, ...string[]] => g.length > 1);
  const rank = new Map(order.split(/\s+/).map((ch, i) => [ch.normalize('NFC'), i]));
  const position = (ch: string) => rank.get(ch.normalize('NFC')) ?? rank.size;
  const term = comparableForm(query.trim(), groups);
  const values = characters
    .split(/\s+/)
    .filter((ch) => comparableForm(ch, groups).includes(term))
    .sort((a, b) => position(a) - position(b));
  return (
    <>
      <input
        className="panel-input"
        type="search"
        aria-label={t(locale, 'app.directory.findCharacter')}
        placeholder={t(locale, 'app.directory.findCharacter')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <p className="scheme-preview" aria-live="polite">
        {values.join(' ') || t(locale, 'app.directory.empty')}
      </p>
    </>
  );
}
