import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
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
      consentStatus: 'granted',
    };
    const languages = [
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
