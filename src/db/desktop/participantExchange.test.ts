import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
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
      const speaker = { birth_year: null, school_years: 0, residence_years: 0, [key]: value };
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
