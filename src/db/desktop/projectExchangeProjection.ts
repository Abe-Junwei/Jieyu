import { mediaStorageLabel } from './mediaStorageLabel';

// A video manuscript package carries its annotations and the catalog rows they need.
export const VIDEO_MANUSCRIPT_TABLES = new Set([
  'project',
  'project_languages',
  'project_language_display',
  'media',
  'project_assets',
  'fieldwork_metadata',
  'speakers',
  'asset_people',
  'asset_roles',
  'asset_terms',
  'manuscript_people',
  'manuscript_roles',
  'manuscript_terms',
  'participant_terms',
  'unit_recipients',
  'speaker_consent_evidence',
  'asset_sensitivity',
  'languages',
  'language_display_names',
  'language_aliases',
  'language_catalog_history',
  'language_distribution_places',
  'language_observations',
  'fieldwork_asset_languages',
  'orthographies',
  'orthography_bridges',
  'manuscripts',
  'manuscript_languages',
  'layers',
  'layer_languages',
  'layer_links',
  'units',
  'layer_lane_locks',
  'unit_texts',
  'unit_text_language_ranges',
  'unit_text_language_evidence',
  'points',
  'tokens',
  'morphemes',
  'notes',
  'custom_field_definitions',
  'custom_field_options',
  'custom_field_values',
]);

// Only these tables may contribute rows to ordinary packages. New tables keep
// their required empty array until their disclosure and scoping rules are reviewed.
// The narrower video projection runs after the cross-store sensitivity check.
export const EXCHANGE_TABLES: ReadonlySet<string> = new Set([
  ...VIDEO_MANUSCRIPT_TABLES,
  'analysis_candidates',
  'attachment_files',
  'bibliography',
  'conversations',
  'edit_receipts',
  'lexemes',
  'local_id_map',
  'manuscript_source_alignments',
  'media_cleanups',
  'messages',
  'model_runs',
  'person_languages',
  'person_serials',
  'project_asset_links',
  'project_members',
  'project_roles',
  'project_source_files',
  'reception_batches',
  'sources',
  'token_lexeme_links',
  'transcription_acceptances',
  'unit_span_maps',
  'unit_text_audios',
  'unit_text_drafts',
  'unit_time_drafts',
]);

export function projectMediaLabels(rows: Record<string, unknown>[]): void {
  // Earlier format-53 packages can still carry a source label. Keep the format
  // hint, not the name. Never derive an asset display name from the shared media.
  for (const row of rows) {
    if (typeof row.filename !== 'string' || typeof row.relpath !== 'string')
      throw Error('desktop package media label is invalid');
    row.filename = mediaStorageLabel(row.filename, row.relpath);
  }
}
