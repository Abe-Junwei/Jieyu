import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';

// Discard the language fixtures installed by vitestLanguageGeodataSetup.
vi.resetModules();

function eaf(first: string, second: string, explicit: boolean) {
  const gloss = (name: string, id: string, text: string, ref: string) => `
    <TIER TIER_ID="gloss-${name}" LINGUISTIC_TYPE_REF="gloss-lt" PARENT_REF="words" ${explicit ? `LANG_REF="${ref}"` : ''}>
      <ANNOTATION><REF_ANNOTATION ANNOTATION_ID="${id}" ANNOTATION_REF="w1">
        <ANNOTATION_VALUE>${text}</ANNOTATION_VALUE>
      </REF_ANNOTATION></ANNOTATION>
    </TIER>`;
  return `<ANNOTATION_DOCUMENT>
    <HEADER MEDIA_FILE="" TIME_UNITS="milliseconds"/>
    <TIME_ORDER><TIME_SLOT TIME_SLOT_ID="ts1" TIME_VALUE="0"/><TIME_SLOT TIME_SLOT_ID="ts2" TIME_VALUE="1000"/></TIME_ORDER>
    <TIER TIER_ID="utt" LINGUISTIC_TYPE_REF="default-lt">
      <ANNOTATION><ALIGNABLE_ANNOTATION ANNOTATION_ID="a1" TIME_SLOT_REF1="ts1" TIME_SLOT_REF2="ts2">
        <ANNOTATION_VALUE>hello</ANNOTATION_VALUE>
      </ALIGNABLE_ANNOTATION></ANNOTATION>
    </TIER>
    <TIER TIER_ID="words" LINGUISTIC_TYPE_REF="word-lt" PARENT_REF="utt">
      <ANNOTATION><REF_ANNOTATION ANNOTATION_ID="w1" ANNOTATION_REF="a1">
        <ANNOTATION_VALUE>hello</ANNOTATION_VALUE>
      </REF_ANNOTATION></ANNOTATION>
    </TIER>
    ${gloss(first, 'g1', 'hello', 'en')}${gloss(second, 'g2', 'bonjour', 'fr')}
    <LINGUISTIC_TYPE LINGUISTIC_TYPE_ID="default-lt" TIME_ALIGNABLE="true"/>
    <LINGUISTIC_TYPE LINGUISTIC_TYPE_ID="word-lt" TIME_ALIGNABLE="false" CONSTRAINTS="Symbolic_Subdivision"/>
    <LINGUISTIC_TYPE LINGUISTIC_TYPE_ID="gloss-lt" TIME_ALIGNABLE="false" CONSTRAINTS="Symbolic_Association"/>
  </ANNOTATION_DOCUMENT>`;
}

it('imports word glosses from a cold desktop process and reports unresolved collisions', async () => {
  const { listIso639_3Seeds } = await import('../../data/iso6393Seed');
  const { getBaselineGeneratedLanguageIds } =
    await import('../../data/languageCatalogRuntimeCache');
  const { openConfiguredFixture } = await import('../../test/desktopConfiguredFixture');
  const { importAnnotationFixture } = await import('../../test/desktopAnnotationFixture');
  const { listUnitWords } = await import('./analysisRestore');
  expect(listIso639_3Seeds()).toHaveLength(0);
  expect(getBaselineGeneratedLanguageIds()).toHaveLength(0);
  const root = mkdtempSync(join(tmpdir(), 'jieyu-cold-eaf-'));
  try {
    writeFileSync(join(root, 'words.wav'), Buffer.from('synthetic'));
    const file = join(root, 'words.eaf');
    for (const [first, second, explicit] of [
      ['English', 'French', false],
      ['en', 'fr', false],
      ['French', 'English', true],
      ['unknownOne', 'unknownTwo', false],
    ] as const) {
      const folder = join(root, first);
      openConfiguredFixture(folder).close();
      writeFileSync(file, eaf(first, second, explicit));
      const result = importAnnotationFixture({ folder, file });
      expect(result.written).toBe(1);
      const reopened = openConfiguredFixture(folder);
      try {
        const unit = reopened.db.prepare('SELECT id FROM units').get() as { id: string };
        const gloss = listUnitWords(reopened.db, unit.id)[0]?.gloss;
        if (first === 'unknownOne') {
          expect(gloss).toEqual({ und: 'hello' });
          expect(result.unprojected).toContainEqual({
            name: 'gloss-unknownTwo',
            reason: 'unmapped-field',
          });
        } else {
          expect(gloss).toEqual({ eng: 'hello', fra: 'bonjour' });
          expect(result.unprojected).toEqual([]);
        }
      } finally {
        reopened.close();
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 15000);
