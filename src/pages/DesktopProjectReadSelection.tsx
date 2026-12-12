import { PanelButton } from '../components/ui/PanelButton';
import { formatMsSpan } from '../utils/timeMs';
import { useLocale } from '../i18n';
import type { useDesktopProjectReadController } from './useDesktopProjectReadController';

export function DesktopProjectReadSelection({
  model,
  selectedId,
  onManuscript,
  onUnit,
}: {
  model: NonNullable<ReturnType<typeof useDesktopProjectReadController>['model']>;
  selectedId: string | null;
  onManuscript: (id: string) => void;
  onUnit: (id: string) => void;
}) {
  const locale = useLocale();
  return (
    <>
      <div className="desktop-project-read-manuscripts">
        {model.manuscripts.map((manuscript) => (
          <PanelButton
            variant="choice"
            key={manuscript.id}
            type="button"
            aria-current={manuscript.id === model.manuscriptId ? 'true' : 'false'}
            onClick={() => {
              onManuscript(manuscript.id);
            }}
          >
            {manuscript.title[locale] ?? Object.values(manuscript.title)[0] ?? manuscript.id}
          </PanelButton>
        ))}
      </div>
      <div className="desktop-project-read-units">
        {model.units.map((unit) => (
          <PanelButton
            variant="choice"
            key={unit.id}
            type="button"
            aria-pressed={unit.id === selectedId}
            onClick={() => {
              onUnit(unit.id);
            }}
          >
            {unit.startMs === null || unit.endMs === null
              ? unit.text
              : `${formatMsSpan(unit.startMs, unit.endMs)} ${unit.text}`}
          </PanelButton>
        ))}
      </div>
    </>
  );
}
