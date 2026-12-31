import { randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { checkPeoplePayload } from './peopleIntegrity';
import { fixture, tempFolder } from './historyCoverage.fixture';
import {
  exportDesktopJyt,
  exportDesktopJym,
  importDesktopJyt,
  importDesktopJym,
} from './projectExchange';
import { openDesktopSession, closeDesktopSession } from './projectSession';
import { callDesktopSession } from './desktopCall';
import type { ParticipantDetail } from './participantTypes';

it.each(['jyt', 'jym', 'backup'])(
  'keeps the current profile in a complete %s after installing and reopening',
  (format) => {
    const f = fixture();
    const { basis, data } = f.call<ParticipantDetail>('participants.detail', { id: null });
    const fields = {
      code: ' Ｒ０７ ',
      name: 'Private',
      birthDate: '1987-06',
      consentDate: '2026',
      pseudonym: 'Local',
      phone: '555-0100',
      residenceYears: 0.5,
      schoolYears: 12.5,
      consentStatus: 'granted',
    };
    const languages: ParticipantDetail['data']['languages'] = [
      {
        id: 'lo',
        externalLabel: 'Regional',
        languageId: null,
        relationship: 'native',
        fromChildhood: true,
        acquiredAge: null,
        contexts: null,
        frequency: null,
        proficiency: 'noProficiency',
        listening: 'unknown',
        speaking: 'noProficiency',
        reading: 'inapplicable',
        writing: null,
      },
    ];
    languages.push({
      ...languages[0]!,
      id: 'xx',
      externalLabel: 'Other',
      fromChildhood: false,
      acquiredAge: 1.5,
    });
    const { id } = f.call<{ id: string }>('participants.save', {
      id: null,
      operationId: randomUUID(),
      basis,
      action: 'save',
      data: { ...data, fields, languages, projectRoles: ['consultant', 'translator'] },
    });
    const destination = tempFolder('participant-exchange-');
    if (format === 'jyt') importDesktopJyt(destination, exportDesktopJyt(f.db));
    else
      importDesktopJym(
        destination,
        exportDesktopJym(f.db, f.folder, format === 'backup' ? 'backup' : 'exchange'),
      );
    const open = () => openDesktopSession(destination, [destination]).sessionId;
    closeDesktopSession(open());
    const session = open();
    expect(callDesktopSession(session, 'participants.detail', { id })).toMatchObject({
      data: { fields, languages, projectRoles: ['consultant', 'translator'] },
    });
    expect(callDesktopSession(session, 'participants.directory', {})).toMatchObject([
      { id, name: null, pseudonym: 'Local' },
    ]);
    closeDesktopSession(session);
  },
);

it('rejects non-numeric years before SQLite coercion and inconsistent childhood flags', () => {
  for (const value of ['1.5', true, NaN, Infinity, -0.5, Number.MAX_SAFE_INTEGER + 1]) {
    for (const key of ['residence_years', 'school_years']) {
      const speaker = { school_years: 0, residence_years: 0, [key]: value };
      expect(() => checkPeoplePayload({ speakers: [speaker] })).toThrow('invalid profile years');
    }
    expect(() =>
      checkPeoplePayload({ person_languages: [{ acquired_age: value, from_childhood: 0 }] }),
    ).toThrow('invalid person language');
  }
  expect(() =>
    checkPeoplePayload({ person_languages: [{ acquired_age: 0, from_childhood: 1 }] }),
  ).toThrow('invalid person language');
});

it('restores a birthday across a local date boundary without accepting a new future birthday', () => {
  const f = fixture();
  const today = new Date(2025, 5, 2, 1);
  vi.setSystemTime(today);
  const { basis, data } = f.call<ParticipantDetail>('participants.detail', { id: null });
  const { id } = f.call<{ id: string }>('participants.save', {
    id: null,
    basis,
    action: 'save',
    operationId: randomUUID(),
    data: { ...data, fields: { name: 'Local', birthDate: '2025-06-02' } },
  });
  vi.setSystemTime(new Date(2025, 5, 1, 23));
  const folder = tempFolder('participant-clock-');
  importDesktopJym(folder, exportDesktopJym(f.db, f.folder, 'backup'));
  const session = openDesktopSession(folder, [folder]).sessionId;
  try {
    const read = () =>
      callDesktopSession(session, 'participants.detail', { id }) as ParticipantDetail;
    const restored = read();
    expect(restored.data.fields.birthDate).toBe('2025-06-02');
    const edit = (birthDate: string) =>
      callDesktopSession(session, 'participants.save', {
        id,
        action: 'save',
        basis: restored.basis,
        operationId: randomUUID(),
        data: { ...restored.data, fields: { ...restored.data.fields, birthDate, name: 'Updated' } },
      });
    expect(() => edit('2025-06-03')).toThrow();
    edit('2025-06-02');
    expect(read().data.fields).toMatchObject({ birthDate: '2025-06-02', name: 'Updated' });
  } finally {
    closeDesktopSession(session);
  }
});
