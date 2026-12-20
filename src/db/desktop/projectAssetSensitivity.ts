import type Database from 'better-sqlite3';

export interface AssetSensitivity {
  consentPeople: number | null;
  linkedElsewhere: boolean;
  identity: boolean;
  confidentialAgreement: boolean;
}

// Export and purge protect the original across stores. Only the actual asset
// referenced by a proof gets a usage location. No person keys leave SQLite.
export function readAssetSensitivity(db: InstanceType<typeof Database>, assetId?: string) {
  const rows = db
    .prepare(
      `
    WITH originals AS (
      SELECT a.id, COALESCE(m.sha256,f.sha256,s.sha256) AS digest
      FROM project_assets a
      LEFT JOIN media m ON m.id=a.media_id
      LEFT JOIN attachment_files f ON f.id=a.file_id
      LEFT JOIN project_source_files s ON s.id=a.source_file_id
    ), proofs AS (
      SELECT asset_id, COUNT(DISTINCT speaker_id) AS people
      FROM speaker_consent_evidence GROUP BY asset_id
    ), labels AS (
      SELECT o.digest, MAX(c.category='identity') AS identity,
        MAX(c.category='confidential-agreement') AS agreement,
        MAX(c.category='consent') AS consent,
        SUM(CASE WHEN c.category='consent' AND p.people>0 THEN 1 ELSE 0 END) AS active
      FROM asset_sensitivity c JOIN originals o ON o.id=c.asset_id
      LEFT JOIN proofs p ON p.asset_id=c.asset_id GROUP BY o.digest
    )
    SELECT o.id, l.identity, l.agreement, l.consent, l.active, COALESCE(p.people,0) AS people
    FROM originals o JOIN labels l ON l.digest=o.digest
    LEFT JOIN proofs p ON p.asset_id=o.id WHERE @id IS NULL OR o.id=@id
  `,
    )
    .all({ id: assetId ?? null }) as {
    id: string;
    identity: number;
    agreement: number;
    consent: number;
    active: number;
    people: number;
  }[];
  return new Map<string, AssetSensitivity>(
    rows.map((row) => [
      row.id,
      {
        consentPeople: row.consent === 1 ? row.people : null,
        linkedElsewhere: row.active > (row.people > 0 ? 1 : 0),
        identity: row.identity === 1,
        confidentialAgreement: row.agreement === 1,
      },
    ]),
  );
}
