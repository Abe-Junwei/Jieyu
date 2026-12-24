import { FormField } from '../components/ui/FormField';
import { PanelButton } from '../components/ui/PanelButton';
import { t, useLocale } from '../i18n';
import type { useManuscriptName } from './useManuscriptName';

export function ManuscriptNameField({
  naming,
  disabled,
  nameProblem,
}: {
  naming: ReturnType<typeof useManuscriptName>;
  disabled: boolean;
  nameProblem: string | null;
}) {
  const locale = useLocale();
  return (
    <>
      <FormField
        label={t(locale, 'app.manuscript.name')}
        htmlFor="manuscript-name"
        error={
          nameProblem ? (
            <span role="alert" id="manuscript-name-error">
              {nameProblem}
            </span>
          ) : undefined
        }
      >
        <input
          aria-invalid={!!nameProblem}
          aria-busy={naming.pending}
          aria-describedby={nameProblem ? 'manuscript-name-error' : undefined}
          id="manuscript-name"
          autoFocus
          value={naming.name}
          disabled={disabled}
          onChange={(event) => naming.setName(event.target.value)}
        />
      </FormField>
      {naming.retry && (
        <PanelButton
          variant="subtle"
          size="compact"
          disabled={disabled}
          onClick={() => naming.refresh()}
        >
          {t(locale, 'app.dashboard.retry')}
        </PanelButton>
      )}
      {naming.changed && (
        <span className="dialog-field-hint" role="status">
          {t(locale, 'app.manuscript.naming.changed')}
        </span>
      )}
    </>
  );
}
