import type { AnalysisGraphPayload } from '../../annotation/analysisGraphDomain';

type Fields = Record<string, unknown>;

// These fields live inside their owner, outside custom_field_values. Ignore unrelated JSON
// (for example, analysis residue can contain arbitrary data that resembles a reference).
export function* inlineCustomFields(row: Record<string, unknown>): Generator<Fields> {
  if (typeof row.analysis_graph_json === 'string') {
    const graph = JSON.parse(row.analysis_graph_json) as AnalysisGraphPayload;
    for (const node of graph.nodes) if (node.customFields) yield node.customFields;
    for (const relation of graph.relations) if (relation.customFields) yield relation.customFields;
  }
  if (typeof row.jieyu_json === 'string') {
    const lexeme = JSON.parse(row.jieyu_json) as {
      customFields?: Fields;
      senseCustomFields?: Record<string, Fields>;
    };
    if (lexeme.customFields) yield lexeme.customFields;
    yield* Object.values(lexeme.senseCustomFields ?? {});
  }
}
