// Media IDs identify bytes, not a specific material. Do not project labels of
// protected originals through another alias or through a different file store.
export const visibleMedia = `media.deleted_at IS NULL AND media.sha256 NOT IN (
  SELECT COALESCE(m.sha256, f.sha256, s.sha256)
  FROM asset_sensitivity c JOIN project_assets p ON p.id=c.asset_id
  LEFT JOIN media m ON m.id=p.media_id
  LEFT JOIN attachment_files f ON f.id=p.file_id
  LEFT JOIN project_source_files s ON s.id=p.source_file_id
)`;

// Only for byte-level views without an asset ID. Bound the summary even when
// many independent records share one file. Never fall back to media.filename.
function mediaNames(filter: boolean) {
  return `CASE WHEN ${visibleMedia} THEN COALESCE((
  SELECT group_concat(display_name, ' · ') FROM (
    SELECT DISTINCT a.display_name FROM project_assets a
    WHERE a.media_id=media.id AND a.deleted_at IS NULL AND
      (a.media_qualification_status IS NULL OR a.media_qualification_status IN ('ready','ready-video-only'))
      ${filter ? "AND a.display_name LIKE @term ESCAPE '\\'" : ''}
    ORDER BY a.display_name LIMIT 3
  )
), '') ELSE '' END`;
}
export const mediaDisplayName = mediaNames(false);
// Match individual aliases before limiting the summary, including a fourth or later alias.
export const matchingMediaName = mediaNames(true);
