import type { AssetAllocation, UnitAssetUse } from '../app/desktopProjectReadPageAccess';
import { t, type Locale } from '../i18n';
export function conflictingAssetIds(uses: UnitAssetUse[]): Set<string> {
  return new Set(
    uses
      .filter((use) =>
        uses.some(
          (other) =>
            other.assetId === use.assetId &&
            (other.purposeNote !== use.purposeNote ||
              other.additionalRestriction !== use.additionalRestriction),
        ),
      )
      .map((use) => use.assetId),
  );
}

export function initialAssetAllocations(uses: UnitAssetUse[], split: boolean): AssetAllocation[] {
  return uses.map((use) => {
    const sameAsset = uses.filter((row) => row.assetId === use.assetId);
    const initial = (field: 'purposeNote' | 'additionalRestriction') => {
      const values = new Set(sameAsset.map((row) => row[field]).filter((value) => value !== null));
      return values.size === 1 ? [...values][0]! : null;
    };
    return {
      linkId: use.linkId,
      assetExpectedRevision: use.assetExpectedRevision,
      linkExpectedRevision: use.linkExpectedRevision,
      choice: split ? 'left' : 'merged',
      ...(split
        ? {}
        : {
            information: {
              purposeNote: initial('purposeNote'),
              additionalRestriction: initial('additionalRestriction'),
            },
          }),
    };
  });
}
export function DesktopAssetAllocationFields({
  locale,
  uses,
  plan,
  onChange,
  disabled,
  mergeReview,
}: {
  locale: Locale;
  uses: UnitAssetUse[];
  plan: AssetAllocation[];
  onChange: (plan: AssetAllocation[]) => void;
  disabled?: boolean | undefined;
  mergeReview?: {
    conflicts: ReadonlySet<string>;
    confirmed: ReadonlySet<string>;
    confirm: (assetId: string, checked: boolean) => void;
  };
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
                    onChange={(event) => {
                      mergeReview?.confirm(use.assetId, false);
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
                      );
                    }}
                  />
                </label>
              ))}
              {mergeReview?.conflicts.has(use.assetId) && (
                <label className="desktop-asset-allocation__choice">
                  <input
                    type="checkbox"
                    checked={mergeReview.confirmed.has(use.assetId)}
                    onChange={(event) => mergeReview.confirm(use.assetId, event.target.checked)}
                  />
                  {t(locale, 'app.assets.confirmMergeAssociation')}
                </label>
              )}
            </>
          )}
        </fieldset>
      ))}
    </section>
  );
}
