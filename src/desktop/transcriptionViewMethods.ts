export const VIEW_DIRECT_METHODS: ReadonlySet<string> = new Set([
  'units.setSkipProcessing',
  'units.setManySkipProcessing',
  'units.setCertainty',
  'units.updateText',
  'units.assignTime',
  'units.putTextDraft',
  'units.discardTextDraft',
  'units.putTimeDraft',
  'units.discardTimeDraft',
  'notes.editUnits',
]);
export const VIEW_TREE_METHODS: ReadonlySet<string> = new Set([
  'speakers.assign',
  'speakers.clear',
  'speakers.createAndAssign',
  'units.split',
  'units.clearAlignment',
  'units.reorder',
  'units.merge',
  'units.delete',
  'units.deleteMany',
  'units.moveUnit',
]);
export const VIEW_BLOCKED_METHODS: ReadonlySet<string> = new Set([
  'units.create',
  'units.createUntimed',
  'units.saveAndNext',
  'manuscripts.retime',
  'manuscripts.detachMedia',
  'manuscripts.attachMedia',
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
