import { useState } from 'react';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, type Locale } from '../i18n';

type People = readonly { id: string; name: string; code?: string }[];

function speakerNameMatches(name: string, query: string): boolean {
  const needle = query.normalize('NFKC').toLowerCase().replaceAll('ς', 'σ').trim();
  if (needle === '') return true;
  return name.normalize('NFKC').toLowerCase().replaceAll('ς', 'σ').includes(needle);
}

export function personLabel(locale: Locale, people: People, id: string | null, recipient: boolean) {
  if (id === null)
    return t(
      locale,
      recipient ? 'app.interlocutorFilter.blank' : 'transcription.speaker.common.unassigned',
    );
  if (recipient && id === '@everyone')
    return t(locale, 'app.desktopTranscription.recipientEveryone');
  if (recipient && id === '@unknown') return t(locale, 'app.desktopTranscription.recipientUnknown');
  return people.find((person) => person.id === id)?.name ?? id;
}

export function SegmentPeopleChoices(props: {
  locale: Locale;
  people: People;
  recipient: boolean;
  checked: readonly (string | null)[] | null;
  counts: ReadonlyMap<string | null, number> | undefined;
  toggle: (id: string | null) => void;
}) {
  const [nameQuery, setNameQuery] = useState('');
  const { locale, people, recipient } = props;
  const heading = t(
    locale,
    recipient ? 'app.interlocutorFilter.recipient' : 'app.desktopTranscription.contextSpeakers',
  );
  const search = recipient ? heading : t(locale, 'app.desktopTranscription.speakerDirectorySearch');
  const special = recipient ? ['@everyone', '@unknown', null] : [null];
  const choices: { id: string | null; name: string; code?: string }[] = [
    ...people,
    ...special.map((id) => ({ id, name: personLabel(locale, people, id, recipient) })),
  ];
  return (
    <div role="group" aria-label={heading}>
      <p>{heading}</p>
      <div className="desktop-tx-segment__query">
        <JieyuIcon name="Search" />
        <input
          type="search"
          className="panel-input"
          aria-label={search}
          placeholder={search}
          value={nameQuery}
          onChange={(event) => setNameQuery(event.target.value)}
        />
      </div>
      {choices
        .filter(
          (person) =>
            speakerNameMatches(person.name, nameQuery) ||
            speakerNameMatches(person.code ?? '', nameQuery),
        )
        .map(({ id, name }) => (
          <label className="panel-checkbox" key={id ?? 'unassigned'}>
            <input
              type="checkbox"
              checked={props.checked?.includes(id) ?? false}
              onChange={() => props.toggle(id)}
            />
            <span>{name}</span>
            <span> {props.counts?.get(id) ?? 0}</span>
          </label>
        ))}
    </div>
  );
}
