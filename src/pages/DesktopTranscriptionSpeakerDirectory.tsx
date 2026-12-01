import { useEffect, useMemo, useState } from 'react';
import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, type Locale } from '../i18n';
import type { SpeakerFilterIds } from './desktopTranscriptionSpeakerFilter';
export interface SpeakerDirectoryProps {
  locale: Locale;
  scopeKey: string;
  speakers: readonly { id: string; name: string }[];
  units: readonly { id: string; speakerId: string | null }[];
  ids: SpeakerFilterIds;
  onToggle: (id: string | null) => void;
  onClear: () => void;
  onCreate?: (() => void) | undefined;
}
export function DesktopTranscriptionSpeakerDirectory(props: SpeakerDirectoryProps) {
  const [query, setQuery] = useState('');
  useEffect(() => setQuery(''), [props.scopeKey]);
  const needle = query.normalize('NFKC').toLocaleLowerCase(props.locale).trim();
  const counts = useMemo(() => {
    const result = new Map<string | null, number>();
    for (const unit of new Map(props.units.map((unit) => [unit.id, unit])).values())
      result.set(unit.speakerId, (result.get(unit.speakerId) ?? 0) + 1);
    return result;
  }, [props.units]);
  const rows = [...props.speakers]
    .sort((a, b) => a.name.localeCompare(b.name, props.locale))
    .concat({ id: '', name: t(props.locale, 'transcription.speaker.common.unassigned') })
    .filter((row) => row.name.normalize('NFKC').toLocaleLowerCase(props.locale).includes(needle));
  return (
    <div
      className="desktop-tx-speakers panel-design-match-content"
      data-testid="desktop-speaker-directory"
    >
      <div className="desktop-tx-speakers__search">
        <input
          type="search"
          className="panel-input"
          aria-label={t(props.locale, 'app.desktopTranscription.speakerDirectorySearch')}
          placeholder={t(props.locale, 'app.desktopTranscription.speakerDirectorySearch')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div
        className="desktop-tx-context__rows"
        role="group"
        aria-label={t(props.locale, 'app.desktopTranscription.contextSpeakers')}
      >
        {rows.map((row) => (
          <label
            key={row.id}
            className="desktop-tx-context__row desktop-tx-speakers__row"
            title={row.name}
          >
            <input
              type="checkbox"
              checked={props.ids?.includes(row.id || null) ?? false}
              onChange={() => props.onToggle(row.id || null)}
            />
            <span className="desktop-tx-context__name">{row.name}</span>
            <span className="desktop-tx-context__aside">{counts.get(row.id || null) ?? 0}</span>
          </label>
        ))}
        {rows.length === 0 ? (
          <p className="desktop-tx-context__empty">
            {t(props.locale, 'app.desktopTranscription.speakerDirectoryEmpty')}
          </p>
        ) : null}
      </div>
      <div className="desktop-tx-speakers__actions">
        <IconTipButton
          className="desktop-tx-icon"
          disabled={props.ids === null}
          label={t(props.locale, 'app.desktopTranscription.speakerFilterAll')}
          onClick={props.onClear}
        >
          <JieyuIcon name="X" />
        </IconTipButton>
        <IconTipButton
          className="desktop-tx-icon"
          disabled={!props.onCreate}
          label={t(
            props.locale,
            props.onCreate
              ? 'app.desktopTranscription.createAndAssign'
              : 'app.desktopTranscription.speakerCreateNeedsSelection',
          )}
          onClick={props.onCreate}
        >
          <JieyuIcon name="Plus" />
        </IconTipButton>
      </div>
    </div>
  );
}
