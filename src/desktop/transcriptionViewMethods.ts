export const VIEW_DIRECT_METHODS: ReadonlySet<string> = new Set([
  'units.setSkipProcessing',
  'units.setManySkipProcessing',
  'units.setCertainty',
  'units.updateText',
  'units.putTextDraft',
  'units.discardTextDraft',
  'units.putTimeDraft',
  'units.discardTimeDraft',
  'speakers.assign',
  'speakers.clear',
  'speakers.createAndAssign',
  'notes.editUnits',
]);
export const VIEW_TREE_METHODS: ReadonlySet<string> = new Set([
  'units.split',
  'units.merge',
  'units.delete',
  'units.deleteMany',
  'units.moveUnit',
]);
export const VIEW_BLOCKED_METHODS: ReadonlySet<string> = new Set([
  'units.create',
  'manuscripts.retime',
  'points.create',
  'points.updateLabel',
  'points.move',
  'points.delete',
]);
export const VIEW_EDIT_METHODS: ReadonlySet<string> = new Set([
  ...VIEW_DIRECT_METHODS,
  ...VIEW_TREE_METHODS,
  ...VIEW_BLOCKED_METHODS,
  'units.moveEdge',
  'units.moveSharedBoundary',
  'units.updateBoundary',
]);
