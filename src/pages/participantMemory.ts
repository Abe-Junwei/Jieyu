export type Selection = { group: string; id: string };
export function participantMemory() {
  return {
    selection: { group: 'all', id: '' },
    material: null as {
      personId: string;
      manuscriptId: string;
      type: string;
      role: 'spoken' | 'addressed';
    } | null,
    query: '',
    beforeSearch: null as { selection: Selection; top: number } | null,
    filteredGroups: new Map<string, boolean>(),
    groups: new Map<string, boolean>(),
    sections: new Map<string, Map<string, boolean>>(),
    offset: new Map<string, number>(),
  };
}
