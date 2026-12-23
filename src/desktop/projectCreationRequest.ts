import path from 'node:path';
import { projectCreationName } from './projectCreationName';
import { assertFreshCreationLanguages } from '../db/desktop/projectLanguages';
import { checkConfiguredProject } from '../db/desktop/operationContract';
import type { ConfiguredProjectInput } from '../db/desktop/projectCreation';

export function projectCreationRequest(
  raw: unknown,
  grant: { operationId: string; projectId: string; parent: string },
): ConfiguredProjectInput {
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    Object.keys(raw).some(
      (key) =>
        ![
          'title',
          'objectLanguages',
          'workingLanguages',
          'newLanguages',
          'newOrthographies',
          'languageDisplays',
          'fieldValues',
        ].includes(key),
    )
  )
    throw new Error('invalid creation fields');
  const input = checkConfiguredProject({
    ...raw,
    encodingVersion: 1,
    operationId: grant.operationId,
    projectId: grant.projectId,
    authorizedTarget: grant.parent,
  });
  const name = projectCreationName(input.title.und ?? Object.values(input.title)[0]!);
  const request = structuredClone({ ...input, authorizedTarget: path.join(grant.parent, name) });
  assertFreshCreationLanguages(request);
  return request;
}
