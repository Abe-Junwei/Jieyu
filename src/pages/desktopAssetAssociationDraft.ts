import type {
  AssetSnapshot,
  AssetTarget,
  AssetLinkCreate,
  AssetLinkPatch,
  AssetLinkEdit,
  ProjectAssetLinkRow,
} from '../app/desktopProjectReadPageAccess';
export type AssociationSource = { kind: 'create' } | { kind: 'edit' | 'unlink'; linkId: string };
export type AssociationAttempt = { operationId: string } & (
  | { method: 'assets.link'; kind: 'assets.link'; payload: Omit<AssetLinkCreate, 'operationId'> }
  | {
      method: 'assets.linkPatch';
      kind: 'assets.link';
      payload: Omit<AssetLinkPatch, 'operationId'>;
    }
  | { method: 'assets.unlink'; kind: 'assets.unlink'; payload: Omit<AssetLinkEdit, 'operationId'> }
);
export function sameAssetTarget(link: ProjectAssetLinkRow, target: AssetTarget): boolean {
  return (
    {
      project: link.project_id,
      manuscript: link.manuscript_id,
      unit: link.unit_id,
      lexeme: link.lexeme_id,
    }[target.kind] === target.id
  );
}
export function associationAttempt(
  snapshot: AssetSnapshot,
  source: AssociationSource,
  target: AssetTarget | null,
  purposeNote: string,
  additionalRestriction: string,
): AssociationAttempt {
  const base = {
    assetId: snapshot.asset.id,
    assetExpectedRevision: snapshot.asset.metadata_revision,
  };
  const operationId = crypto.randomUUID();
  const information = {
    purposeNote: purposeNote.trim() ? purposeNote : null,
    additionalRestriction: additionalRestriction.trim() ? additionalRestriction : null,
  };
  if (source.kind === 'create') {
    if (!target) throw new Error('asset target is required');
    return {
      method: 'assets.link',
      kind: 'assets.link',
      operationId,
      payload: { ...base, target, information },
    };
  }
  const link = snapshot.links.find((row) => row.id === source.linkId);
  if (!link) throw new Error('asset link is missing');
  const edit = { ...base, linkId: link.id, linkExpectedRevision: link.revision };
  return source.kind === 'unlink'
    ? { method: 'assets.unlink', kind: 'assets.unlink', operationId, payload: edit }
    : {
        method: 'assets.linkPatch',
        kind: 'assets.link',
        operationId,
        payload: { ...edit, patch: information },
      };
}
