// @vitest-environment node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { expect, it } from 'vitest';
import { unzipSync, strFromU8, strToU8, zipSync } from 'fflate';
import { videoProxyPrefix, targetOf } from '../../src/db/desktop/videoProxyFiles';
import { hash, time } from './project-people.probe';
import { create, checkCandidate } from './project-people-round2.probe';
import { folder, sample, reopen, exchange, anonymousJyt } from './project-people-fixture.probe';

it('projects scoped rosters, references and languages for ordinary JYT but blocks unreviewed complex references on anonymous output', () => {
  const dir = folder(),
    dest = folder();
  sample(dir, (db, mid, p) => {
    const second = p.manuscripts.create({ title: { und: 'Out of scope' } });
    for (const [id, code] of [
      ['a', 'P100'],
      ['b', 'P200'],
      ['c', 'P300'],
      ['d', 'P400'],
      ['outside', 'P999'],
    ] as const)
      create(db, id, id, code);
    db.exec(`UPDATE speakers SET name='Same',phone='private-phone';
    UPDATE speakers SET name='DO-NOT-SHARE' WHERE id='outside';
    INSERT INTO participant_terms(id,kind,label,name_key) VALUES ('r','role','Guide','GUIDE'),('x','role','Unrelated','UNRELATED');
    INSERT INTO project_members VALUES ('outside'),('a');
    INSERT INTO project_roles(person_id,role) VALUES ('a','r'),('outside','x');
    INSERT INTO unit_recipients VALUES ('u','a');
    INSERT INTO asset_people SELECT id,'b' FROM project_assets;
    INSERT INTO asset_roles(owner_id,person_id,role) SELECT id,'b','r' FROM project_assets;
    INSERT INTO languages(id,name_json,source_type,created_at,updated_at) VALUES ('other','{"und":"Other"}','user-custom','${time}','${time}');
    INSERT INTO person_languages(person_id,id,language_id) VALUES ('d','dialect','other');
    INSERT INTO custom_field_definitions(id,target_type,name_json,field_type,target_types_json,cardinality,sort_order,created_at,updated_at)
    VALUES('ref','speaker','{"und":"Ref"}','ref','["speaker"]','one',0,'${time}','${time}');
    INSERT INTO custom_field_values VALUES('ref','speaker','c','{"targetType":"speaker","targetId":"d"}','${time}');
    INSERT INTO custom_field_values VALUES('ref','speaker','outside','{"targetType":"speaker","targetId":"outside"}','${time}')`);
    db.prepare("INSERT INTO manuscript_people VALUES(?,'c'),(?,'outside')").run(mid, second.id);
    const pack = exchange.exportDesktopManuscriptJyt(db, [mid]);
    const json = strFromU8(unzipSync(pack)['data/project.json']!);
    expect(json).not.toMatch(/DO-NOT-SHARE|P999|UNRELATED|Out of scope/);
    expect(() => anonymousJyt(db, [mid])).toThrow('unreviewed custom content');
    exchange.importDesktopJyt(dest, pack);
  });
  reopen(dest, (db) => {
    expect(db.prepare('SELECT id,phone FROM speakers ORDER BY id').all()).toEqual(
      ['a', 'b', 'c', 'd'].map((id) => ({ id, phone: 'private-phone' })),
    );
    expect(db.prepare('SELECT person_id FROM asset_people').all()).toEqual([{ person_id: 'b' }]);
    expect(db.prepare('SELECT person_id FROM manuscript_people').all()).toEqual([
      { person_id: 'c' },
    ]);
    expect(db.prepare('SELECT person_id FROM unit_recipients').all()).toEqual([{ person_id: 'a' }]);
    expect(db.prepare('SELECT language_id FROM person_languages').all()).toEqual([
      { language_id: 'other' },
    ]);
    expect(db.prepare('SELECT value_json FROM custom_field_values').all()).toEqual([
      { value_json: '{"targetType":"speaker","targetId":"d"}' },
    ]);
    expect(db.prepare('SELECT role FROM project_roles').all()).toEqual([{ role: 'r' }]);
  });
  reopen(dir, (db) =>
    expect(db.prepare('SELECT name FROM speakers WHERE id=?').get('outside')).toEqual({
      name: 'DO-NOT-SHARE',
    }),
  );
});

it('keeps media, attachment and source originals held by proof and reads all three back after backup restoration', () => {
  const dir = folder(),
    dest = folder();
  const paths = ['a.wav'];
  sample(dir, (db, mid) => {
    create(db, 'a', 'a');
    const attach = Buffer.from('attachment'),
      source = Buffer.from('source');
    const write = (path: string, bytes: Buffer) => {
      paths.push(path);
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), bytes);
      return path;
    };
    db.prepare(
      "INSERT INTO attachment_files VALUES('f',?,?,?,'document','text/plain','ready',?)",
    ).run(hash(attach), write('attachments/objects/' + hash(attach), attach), attach.length, time);
    db.prepare(
      "INSERT INTO project_source_files VALUES('s',?,'txt',?,?,'text/plain','ready',?)",
    ).run(hash(source), write('sources/' + hash(source) + '.txt', source), source.length, time);
    db.exec(`INSERT INTO project_assets(id,file_id,display_name,created_at,updated_at) VALUES('doc','f','Doc','${time}','${time}');
   INSERT INTO project_assets(id,source_file_id,display_name,created_at,updated_at) VALUES('src','s','Src','${time}','${time}');
   INSERT INTO asset_sensitivity SELECT id,'consent' FROM project_assets;
    INSERT INTO speaker_consent_evidence(speaker_id,asset_id,original_sha256)
   SELECT 'a',a.id,coalesce(m.sha256,f.sha256,s.sha256) FROM project_assets a LEFT JOIN media m ON a.media_id=m.id
   LEFT JOIN attachment_files f ON a.file_id=f.id LEFT JOIN project_source_files s ON a.source_file_id=s.id`);
    checkCandidate(db);
    for (const sql of [
      'UPDATE media SET duration=2',
      "INSERT INTO media_cleanups SELECT 'purge',id,relpath,sha256,'intent' FROM media",
      "UPDATE attachment_files SET state='cleanup_pending'",
      "UPDATE project_source_files SET state='cleanup_pending'",
      "UPDATE project_assets SET deleted_at='x'",
    ])
      expect(() => db.exec(sql)).toThrow(/in use/);
    expect(() => anonymousJyt(db, [mid])).toThrow('restricted original');
    expect(() => exchange.exportDesktopManuscriptJyt(db, [mid])).toThrow('restricted original');
    exchange.importDesktopJym(dest, exchange.exportDesktopJym(db, dir, 'backup'));
  });
  for (const path of [dir, dest])
    reopen(path, (db) => {
      expect(
        db.prepare("SELECT count(*) n FROM speaker_consent_evidence WHERE speaker_id='a'").get(),
      ).toEqual({ n: 3 });
      for (const name of paths)
        expect(readFileSync(join(path, name))).toEqual(readFileSync(join(dir, name)));
    });
});

it('blocks unresolved inline identities and refuses proof time coercion or proxy substitution', () => {
  const dir = folder();
  sample(dir, (db, mid) => {
    create(db, 'a', 'private-id');
    db.exec(
      `UPDATE languages SET custom_fields_json='{"missing":{"targetType":"speaker","targetId":"private-id"}}'`,
    );
    expect(() => anonymousJyt(db, [mid])).toThrow('unreviewed custom content');
    db.exec(`UPDATE languages SET custom_fields_json='{}';
    INSERT INTO asset_sensitivity SELECT id,'consent' FROM project_assets;
    INSERT INTO speaker_consent_evidence SELECT 'private-id',a.id,m.sha256,100,200 FROM project_assets a JOIN media m ON a.media_id=m.id`);
    const entries = unzipSync(exchange.exportDesktopJym(db, dir, 'backup'));
    const json = strFromU8(entries['data/project.json']!);
    for (const patch of [
      { start_ms: '100' },
      { end_ms: '200' },
      { start_ms: null },
      { end_ms: 100 },
    ]) {
      const data = JSON.parse(json);
      Object.assign(data.tables.speaker_consent_evidence[0], patch);
      entries['data/project.json'] = strToU8(JSON.stringify(data));
      const bad = zipSync(entries);
      expect(exchange.isCurrentDesktopBackup(bad)).toBe(false);
      expect(() => exchange.importDesktopJym(folder(), bad)).toThrow('invalid proof interval');
    }
    const prefix = videoProxyPrefix(mid, 'm', hash(readFileSync(join(dir, 'a.wav'))));
    mkdirSync(join(dir, 'media'), { recursive: true });
    const bytes = Buffer.from('trial proxy'),
      digest = hash(bytes);
    writeFileSync(join(dir, targetOf({ prefix }, digest)), bytes);
    writeFileSync(join(dir, prefix + '.json'), JSON.stringify({ digest, duration: 4 }));
    writeFileSync(join(dir, 'a.wav'), 'damaged media');
    expect(() => exchange.exportDesktopJym(db, dir, 'backup')).toThrow('missing proof original');
    db.exec('DELETE FROM speaker_consent_evidence');
    const proxy = unzipSync(exchange.exportDesktopJym(db, dir, 'backup'));
    proxy['data/project.json'] = strToU8(json);
    const bad = zipSync(proxy);
    expect(exchange.isCurrentDesktopBackup(bad)).toBe(false);
    expect(() => exchange.importDesktopJym(folder(), bad)).toThrow('missing proof original');
    expect(exchange.isCurrentDesktopBackup(exchange.exportDesktopJym(db, dir, 'backup'))).toBe(
      true,
    );
  });
});
