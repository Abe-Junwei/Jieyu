import { describe, expect, it } from 'vitest';
import {
  directoryLanguageIds,
  lowestLanguageIds,
  replanRole,
  mostSpecificRoleMembers,
  moveRolesOntoNewChildren,
  moveRolesToChild,
  parentMapFromNodes,
  roleMembers,
  rollbackRoleAfterRemoval,
} from './languageRoleNormalize';

const tree = parentMapFromNodes([
  { id: 'karang', parentId: null },
  { id: 'hegu', parentId: 'karang' },
  { id: 'shiqiao', parentId: 'hegu' },
  { id: 'gaodi', parentId: 'karang' },
  { id: 'shankou', parentId: 'gaodi' },
]);

const row = (languageId: string) => ({ languageId, orthographyId: null });

describe('languageRoleNormalize', () => {
  it('passes the object role to a child that replaces the only one in the same save', () => {
    const nodes = [{ id: 'karang' }, { id: 'hegu', parentId: 'karang' }];
    const added = [{ draftId: 'new', parentId: 'karang' }];
    expect(
      replanRole('object', [row('hegu')], new Set(['hegu']), nodes, added, row).map(
        (item) => item.languageId,
      ),
    ).toEqual(['new']);
    expect(lowestLanguageIds('karang', nodes)).toEqual(['hegu']);
  });

  it('keeps only the most specific node on a path and allows two branches', () => {
    expect(
      mostSpecificRoleMembers([row('karang'), row('hegu'), row('shiqiao')], tree).map(
        (item) => item.languageId,
      ),
    ).toEqual(['shiqiao']);
    expect(
      mostSpecificRoleMembers([row('shiqiao'), row('shankou')], tree).map(
        (item) => item.languageId,
      ),
    ).toEqual(['shiqiao', 'shankou']);
  });

  it('registers ancestors even when they hold no role', () => {
    expect([...directoryLanguageIds(['shiqiao'], tree)].sort()).toEqual([
      'hegu',
      'karang',
      'shiqiao',
    ]);
  });

  it('moves a parent role onto a newly added child', () => {
    expect(
      moveRolesToChild([row('karang')], 'karang', row('hegu')).map((item) => item.languageId),
    ).toEqual(['hegu']);
    expect(
      moveRolesToChild([row('hegu')], 'karang', row('gaodi')).map((item) => item.languageId),
    ).toEqual(['hegu']);
  });

  it('moves an ancestor role onto a grandchild and leaves a later sibling unassigned', () => {
    expect(
      moveRolesOntoNewChildren(
        [row('karang')],
        [{ draftId: 'shiqiao', parentId: 'hegu' }],
        tree,
        (child) => row(child.draftId),
      ).map((item) => item.languageId),
    ).toEqual(['shiqiao']);
    expect(
      moveRolesOntoNewChildren(
        [row('shiqiao')],
        [{ draftId: 'shankou', parentId: 'gaodi' }],
        tree,
        (child) => row(child.draftId),
      ).map((item) => item.languageId),
    ).toEqual(['shiqiao']);
    expect(
      moveRolesOntoNewChildren(
        [row('hegu')],
        [{ draftId: 'gaodi', parentId: 'karang' }],
        tree,
        (child) => row(child.draftId),
      ).map((item) => item.languageId),
    ).toEqual(['hegu']);
    expect(
      moveRolesOntoNewChildren(
        [row('karang')],
        [{ draftId: 'english', parentId: null }],
        parentMapFromNodes([
          { id: 'karang', parentId: null },
          { id: 'english', parentId: null },
        ]),
        (child) => row(child.draftId),
      ).map((item) => item.languageId),
    ).toEqual(['karang']);
    expect(
      moveRolesOntoNewChildren(
        [row('hegu'), row('gaodi')],
        [
          { draftId: 'shiqiao', parentId: 'hegu' },
          { draftId: 'shankou', parentId: 'gaodi' },
        ],
        tree,
        (child) => row(child.draftId),
      ).map((item) => item.languageId),
    ).toEqual(['shiqiao', 'shankou']);
  });

  it('rolls a role back to the nearest remaining ancestor unless another branch still holds it', () => {
    expect(
      rollbackRoleAfterRemoval('object', [row('shiqiao')], new Set(['shiqiao']), tree, row).map(
        (item) => item.languageId,
      ),
    ).toEqual(['hegu']);
    expect(
      rollbackRoleAfterRemoval(
        'object',
        [row('shiqiao'), row('shankou')],
        new Set(['shiqiao']),
        tree,
        row,
      ).map((item) => item.languageId),
    ).toEqual(['shankou', 'hegu']);
  });

  it('keeps an explicit working ancestor but never leaves object on a subdivided node', () => {
    const chosen = [row('karang'), row('shiqiao')];
    expect(roleMembers('working', chosen, tree)).toEqual(chosen);
    expect(roleMembers('object', chosen, tree)).toEqual([row('shiqiao')]);
    // karang still has gaodi, so removing hegu does not turn karang into an object language.
    expect(
      rollbackRoleAfterRemoval('object', [row('hegu')], new Set(['hegu', 'shiqiao']), tree, row),
    ).toEqual([]);
    expect(
      rollbackRoleAfterRemoval('working', [row('hegu')], new Set(['hegu', 'shiqiao']), tree, row),
    ).toEqual([row('karang')]);
  });
});
