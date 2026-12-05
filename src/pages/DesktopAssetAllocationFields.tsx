import type { AssetAllocation, UnitAssetUse } from '../app/desktopProjectReadPageAccess';
import { t, type Locale } from '../i18n';
export function initialAssetAllocations(uses: UnitAssetUse[], split: boolean): AssetAllocation[] {
  return uses.map((use) => ({
    linkId: use.linkId,
    assetExpectedRevision: use.assetExpectedRevision,
    linkExpectedRevision: use.linkExpectedRevision,
    choice: split ? 'left' : 'merged',
    ...(split
      ? {}
      : {
          information: {
            purposeNote: uses.find((row) => row.assetId === use.assetId)!.purposeNote,
            additionalRestriction: uses.find((row) => row.assetId === use.assetId)!
              .additionalRestriction,
          },
        }),
  }));
}
export function DesktopAssetAllocationFields({
  locale,
  uses,
  plan,
  onChange,
  disabled,
}: {
  locale: Locale;
  uses: UnitAssetUse[];
  plan: AssetAllocation[];
  onChange: (plan: AssetAllocation[]) => void;
  disabled?: boolean | undefined;
}) {
  if (!uses.length) return null;
  const split = plan[0]?.choice !== 'merged';
  const groups = split
    ? uses
    : uses.filter((row, index) => uses.findIndex((item) => item.assetId === row.assetId) === index);
  return (
    <section className="desktop-asset-allocation">
      <h3>{t(locale, split ? 'app.assets.splitAllocation' : 'app.assets.mergeAllocation')}</h3>
      <p>{t(locale, 'app.assets.allocationHint')}</p>
      {groups.map((use) => (
        <fieldset key={use.linkId} disabled={disabled}>
          <legend>{use.displayName}</legend>
          {split ? (
            (['left', 'right', 'both'] as const).map((choice) => (
              <label key={choice} className="desktop-asset-allocation__choice">
                <input
                  type="radio"
                  name={`asset-allocation-${use.linkId}`}
                  checked={plan.find((row) => row.linkId === use.linkId)?.choice === choice}
                  onChange={() =>
                    onChange(
                      plan.map((row) => (row.linkId === use.linkId ? { ...row, choice } : row)),
                    )
                  }
                />
                {t(locale, `app.assets.allocate.${choice}`)}
              </label>
            ))
          ) : (
            <>
              <ul>
                {uses
                  .filter((row) => row.assetId === use.assetId)
                  .map((row) => (
                    <li key={row.linkId}>
                      {row.purposeNote ?? t(locale, 'app.assets.notDeclared')} ·{' '}
                      {row.additionalRestriction ?? t(locale, 'app.assets.notDeclared')}
                    </li>
                  ))}
              </ul>
              {(['purposeNote', 'additionalRestriction'] as const).map((field) => (
                <label key={field}>
                  {t(locale, `app.assets.${field}`)}
                  <input
                    value={
                      plan.find((row) => row.linkId === use.linkId)?.information?.[field] ?? ''
                    }
                    onChange={(event) =>
                      onChange(
                        plan.map((row) =>
                          uses.some(
                            (item) => item.assetId === use.assetId && item.linkId === row.linkId,
                          )
                            ? {
                                ...row,
                                information: {
                                  purposeNote: row.information?.purposeNote ?? null,
                                  additionalRestriction:
                                    row.information?.additionalRestriction ?? null,
                                  [field]: event.target.value || null,
                                },
                              }
                            : row,
                        ),
                      )
                    }
                  />
                </label>
              ))}
            </>
          )}
        </fieldset>
      ))}
    </section>
  );
}
