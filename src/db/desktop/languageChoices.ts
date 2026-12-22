import type Database from 'better-sqlite3';
import { languagePaths } from '../../desktop/languagePaths';

export function languageChoiceRows(db: InstanceType<typeof Database>) {
  return db
    .prepare(
      'SELECT id,parent_id,name_json,catalog_revision,iso6393,glottocode FROM languages ORDER BY id',
    )
    .all() as {
    id: string;
    parent_id: string | null;
    name_json: string;
    catalog_revision: number;
    iso6393: string | null;
    glottocode: string | null;
  }[];
}

export function languageChoicePaths(
  rows: ReturnType<typeof languageChoiceRows>,
  display: (name: string) => string,
  separator?: string,
) {
  return languagePaths(
    rows.map(({ id, parent_id, name_json, iso6393, glottocode }) => ({
      id,
      parentId: parent_id,
      label: display(name_json),
      iso6393,
      glottocode,
    })),
    separator,
  );
}
