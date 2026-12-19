// Keep the independent checks and synthetic header, exercise the actual candidate DDL.
import { ddl } from './project-people.probe';

// The P4 trial adds proof-source guards. Earlier trial files must not open under this schema.
export const trialVersion = 0x50524f34;
const fields = [
  'code',
  'name',
  'pseudonym',
  'gender',
  'birthYear',
  'birthDate',
  'dialect',
  'accent',
  'origin',
  'birthplace',
  'raisedIn',
  'residence',
  'residenceYears',
  'ethnicity',
  'occupation',
  'education',
  'educationOther',
  'schoolYears',
  'communityRole',
  'backgroundNote',
  'institution',
  'department',
  'position',
  'phone',
  'email',
  'otherContact',
  'address',
  'consentStatus',
  'consentDate',
  'consentMethod',
  'consentNote',
  'consentConditions',
  'accessRights',
  'notes',
];
export const invalidRevisions = (
  row: string,
) => `json_type(${row}.field_revisions_json)<>'object' OR EXISTS(
  SELECT 1 FROM json_each(${row}.field_revisions_json)
  GROUP BY key HAVING count(*)<>1 OR key NOT IN ('${fields.join("','")}')
    OR type<>'integer' OR value NOT BETWEEN 0 AND 9007199254740991)`;
export const validYears = (name: string) => `(${name} IS NULL OR
  (typeof(${name})='integer' AND ${name} BETWEEN 0 AND 9007199254740991))`;
export const counters = {
  project: ['roster_revision', 'person_high_water'],
  speakers: ['profile_revision', 'evidence_revision'],
  units: ['interlocutor_revision'],
  participant_terms: ['revision'],
};
export const validCounter = (name: string) =>
  `(typeof(${name})='integer' AND ${name} BETWEEN 0 AND 9007199254740991)`;
export const trialDdl = ddl;
