import { realpathSync } from 'node:fs';
import { readAssetSensitivity } from '../../db/desktop/projectAssetSensitivity';
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { z } from 'zod';
import type { DeviceQuery } from '../../db/desktop/operationContract';
import { ProjectBusy, withReadOnlyProject } from '../../db/desktop/readOnlyProject';
import { getProjectIdentity } from '../../db/desktop/projectIdentity';
import { projectCenterSnapshot } from '../../db/desktop/projectCenterAccess';
import { RecentProjectsStore, type RecentProject } from '../skeleton/recentProjects';
import { centerBackups } from '../projectCenterBackups';
import type { desktopCliEn } from '../../i18n/dictionaries/desktopCli';
import type { CliEnvironment } from './commands';

const id = z.string().regex(/^[a-zA-Z0-9_-]+$/);
const grant = z.strictObject({ project: z.string().regex(/\S/), projectId: id });
const timestamp = z.string().regex(/^\d{4}-\d\d-\d\d(?:T[\d:.+-]+Z?)?$/);
const retainUntil = timestamp.nullable();
const deleted = z.union([
  z.strictObject({ kind: z.literal('recording'), retainUntil }),
  z.strictObject({
    kind: z.literal('manuscript'),
    id,
    retainUntil,
    importRetracted: z.literal(true).optional(),
  }),
  z.strictObject({
    kind: z.literal('asset'),
    id,
    retainUntil,
    cleanupUnknown: z.boolean().optional(),
  }),
]);
const backup = z.strictObject({
  id,
  backupType: z.enum(['daily', 'source-alignment']),
  createdAt: timestamp.nullable(),
});
const ready = { index: z.int().nonnegative(), projectId: id, status: z.literal('ready') };
const unavailable = z.strictObject({ index: ready.index, status: z.enum(['busy', 'unavailable']) });
function schemas(spec: DeviceQuery) {
  const command = z.literal(spec.command);
  const input =
    spec.scope === 'device'
      ? z.strictObject({ command, device: z.literal(true) })
      : z.strictObject({ command, projects: z.array(grant).min(1).max(20) });
  const item =
    spec.command === 'center.backups'
      ? z.strictObject({ ...ready, backups: z.array(backup), partial: z.boolean() })
      : spec.command === 'center.recycle'
        ? z.strictObject({ ...ready, deleted: z.array(deleted) })
        : z.strictObject({ ...ready, lastOpenedAt: timestamp });
  const provider =
    spec.command === 'map.providerSummary'
      ? z.enum(['locationiq', 'nominatim'])
      : z.enum(['xyz', 'osm']);
  const output = z.strictObject({
    schemaVersion: z.literal(1),
    command,
    items:
      spec.scope === 'device'
        ? z.array(z.strictObject({ provider: provider.nullable() })).length(1)
        : z.array(z.union([item, unavailable])).max(20),
  });
  return { input, output };
}
export function deviceSummary(spec: DeviceQuery, dict: typeof desktopCliEn) {
  const device = spec.scope === 'device';
  return {
    ...spec,
    revision: 1,
    purpose: dict[`cli.purpose.${spec.id}`],
    effect: 'read',
    availability: device ? 'requiresDevice' : 'requiresProjects',
    conditions: device
      ? ['explicitDevice', 'savedPreferencesOnly']
      : ['registeredProjects', 'explicitPathsAndIds', 'exclusiveAccess'],
  };
}
export function deviceDetail(spec: DeviceQuery, dict: typeof desktopCliEn) {
  const { input, output } = schemas(spec);
  const device = spec.scope === 'device',
    command = spec.command;
  const valid = device
    ? { command, device: true }
    : { command, projects: [{ project: 'sample-project', projectId: 'project-id' }] };
  return {
    ...deviceSummary(spec, dict),
    projectWrite: false,
    network: false,
    undo: 'none',
    receipt: 'none',
    preview: null,
    protocol: 'json',
    authorization: device ? 'explicitDevice' : 'explicitProjectPathsAndIds',
    options: device
      ? { device: '--device' }
      : { projects: ['--project', '--project-id'], repeatPairs: true, maxProjects: 20 },
    exitCodes: { success: 0, usageOrDenied: 2, failed: 1 },
    inputSchema: z.toJSONSchema(input, { target: 'draft-7' }),
    outputSchema: z.toJSONSchema(output, { target: 'draft-7' }),
    examples: {
      valid,
      invalid: { command },
      argv: [
        command,
        ...(device ? ['--device'] : ['--project', 'sample-project', '--project-id', 'project-id']),
        '--json',
      ],
    },
  };
}

class Denied extends Error {}
function check(entry: RecentProject, requested: string, recycle = false) {
  function assertScope(folder: string) {
    if (folder !== entry.absolutePath || realpathSync.native(requested) !== folder)
      throw new Denied();
  }
  return withReadOnlyProject(
    entry.absolutePath,
    (db) => {
      if (getProjectIdentity(db)?.id !== entry.projectId) throw new Denied();
      if (!recycle) return [];
      const sensitive = readAssetSensitivity(db);
      return projectCenterSnapshot(db, 'recycle')
        .deleted.filter((row) => row.kind !== 'asset' || !sensitive.has(row.id))
        .map(({ id, kind, retainUntil, cleanupUnknown, importRetracted }) => {
          if (kind === 'recording') return { kind, retainUntil };
          return kind === 'asset'
            ? { kind, id, retainUntil, cleanupUnknown }
            : { kind, id, retainUntil, importRetracted };
        });
    },
    assertScope,
  );
}
async function projectRows(root: string, command: string, projects: z.infer<typeof grant>[]) {
  const store = new RecentProjectsStore(root);
  const recent = await store.list();
  // Never seed the registry or probe any unrequested project. Match the saved
  // locator and identity together, even when two copies share one project ID.
  const entries =
    command === 'recent.list' ? recent : [...(await store.registry().list()), ...recent];
  const allowed = projects.map(({ project, projectId }, index) => {
    // Saved paths are already canonical. Never follow a redirected registry entry.
    const direct = entries.find((row) => row.absolutePath === resolve(project));
    let canonical: string;
    try {
      canonical = realpathSync.native(project);
    } catch {
      if (!direct || direct.projectId !== projectId) throw new Denied();
      return { entry: direct, index, project, unavailable: true };
    }
    const entry = direct ?? entries.find((row) => row.absolutePath === canonical);
    if (!entry || entry.absolutePath !== canonical || entry.projectId !== projectId)
      throw new Denied();
    return { entry, index, project, unavailable: false };
  });
  if (new Set(allowed.map((a) => a.entry.absolutePath)).size !== projects.length)
    throw new Denied();
  if (command === 'recent.list')
    allowed.sort((a, b) => entries.indexOf(a.entry) - entries.indexOf(b.entry));
  const items = [];
  for (const { entry, index, project, unavailable } of allowed) {
    if (unavailable) {
      items.push({ index, status: 'unavailable' });
      continue;
    }
    try {
      const rows = check(entry, project, command === 'center.recycle');
      const common = { index, projectId: entry.projectId, status: 'ready' };
      if (command === 'recent.list') items.push({ ...common, lastOpenedAt: entry.lastOpenedAt });
      else if (command === 'center.recycle') items.push({ ...common, deleted: rows });
      else {
        const result = await centerBackups(root, entry);
        check(entry, project);
        items.push({
          ...common,
          partial: result.failed,
          backups: result.backups.map(({ item: { id, backupType, createdAt } }) => ({
            id,
            backupType,
            createdAt,
          })),
        });
      }
    } catch (error) {
      if (error instanceof Denied) throw error;
      items.push({ index, status: error instanceof ProjectBusy ? 'busy' : 'unavailable' });
    }
  }
  return items;
}
export async function deviceCommand(spec: DeviceQuery, argv: string[], env: CliEnvironment) {
  let exitCode = 2;
  try {
    const { values, tokens } = parseArgs({
      args: argv.slice(1),
      tokens: true,
      options: {
        json: { type: 'boolean' },
        device: { type: 'boolean' },
        project: { type: 'string', multiple: true },
        'project-id': { type: 'string', multiple: true },
      },
    });
    const names = tokens.filter((t) => t.kind === 'option').map((t) => t.name);
    if (names.filter((n) => n === 'json').length !== 1) throw new Denied();
    const keys = names.filter((n) => n !== 'json');
    const { command } = spec;
    const { input, output } = schemas(spec);
    let items;
    if (spec.scope === 'device') {
      if (keys.length !== 1 || keys[0] !== 'device') throw new Denied();
      input.parse({ command, device: values.device });
      exitCode = 1;
      if (!env.readMap) throw Error();
      const saved = await env.readMap(spec.command);
      items = [{ provider: saved?.provider ?? null }];
    } else {
      if (
        keys.length % 2 !== 0 ||
        keys.some((k, i) => k !== (i % 2 === 0 ? 'project' : 'project-id'))
      )
        throw new Denied();
      const projects = (values.project ?? []).map((project, i) =>
        grant.parse({ project, projectId: values['project-id']?.[i] }),
      );
      input.parse({ command, projects });
      exitCode = 1;
      items = await projectRows(env.userData, command, projects);
    }
    return {
      exitCode: 0,
      stdout: JSON.stringify(output.parse({ schemaVersion: 1, command, items })) + '\n',
      stderr: '',
    };
  } catch (error) {
    if (error instanceof Denied) exitCode = 2;
    return {
      exitCode,
      stdout:
        JSON.stringify({
          schemaVersion: 1,
          error: exitCode === 2 ? 'denied' : 'failed',
          recovery: 'jieyu schema ' + spec.id + ' --json',
        }) + '\n',
      stderr: '',
    };
  }
}
