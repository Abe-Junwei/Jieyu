import { useState, useRef, useEffect } from 'react';
import type {
  MaterialOptions,
  ParticipantRow,
  CustomFieldDefinition,
  createDesktopClient,
  MaterialTarget,
} from '../app/desktopProjectReadPageAccess';
import { previewBasis } from './materialDraft';
type Origin = 'source' | 'timeline';
type Data = { options: MaterialOptions; people: ParticipantRow[]; fields: CustomFieldDefinition[] };

export function useMaterialOptions(
  client: ReturnType<typeof createDesktopClient>,
  sessionId: string,
  target: MaterialTarget,
  revision: number,
  generation: number,
  refreshSource?: () => Promise<unknown>,
) {
  const [data, show] = useState<Data>();

  const [preview, setPreview] = useState<{ origin: Origin; options: MaterialOptions }>();
  const [busy, wait] = useState(false);
  const [failure, report] = useState<'stale' | 'failed'>();
  const request = useRef<symbol | null>(null);
  async function load(origin?: Origin): Promise<MaterialOptions | undefined> {
    const number = (request.current = Symbol());
    wait(true);
    report(undefined);
    try {
      const [options, people, definitions] = await Promise.all([
        client.materialOptions(sessionId, target),
        client.participantDirectory(sessionId),
        client.listCustomFieldDefinitions(sessionId),
      ]);
      if (number !== request.current) return;
      if (revision !== options.revision || generation !== options.generation) {
        if (revision === options.revision) await refreshSource?.();
        report('stale');
        setPreview(undefined);
        return;
      }
      show({
        options,
        people,
        fields: definitions.filter((field) => field.targetType === 'speaker' && field.required),
      });
      if (options.sourceError) {
        report('failed');
        if (origin === 'source') {
          setPreview(undefined);
          return;
        }
      }
      if (origin && !preview) setPreview({ origin, options });
      if (
        origin &&
        preview &&
        previewBasis(options, origin) !== previewBasis(preview.options, origin)
      ) {
        report('stale');
        setPreview(undefined);
        return;
      }
      return options;
    } catch {
      if (number === request.current) {
        report('failed');
        setPreview(undefined);
      }
      return undefined;
    } finally {
      if (number === request.current) wait(false);
    }
  }
  useEffect(() => {
    void load();
    return () => {
      request.current = null;
    };
    // The editor is keyed by session, target, revision and generation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { data, show, preview, setPreview, busy, failure, load };
}
