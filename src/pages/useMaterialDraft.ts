import { useState } from 'react';
import type { MaterialEdit } from '../app/desktopProjectReadPageAccess';

// Pending removals are a UI hint only. Never include them in the material patch.
export function useMaterialDraft() {
  const [pendingPeople, setPendingPeople] = useState(0);
  const [material, setMaterial] = useState<MaterialEdit>();
  function resetMaterial() {
    setPendingPeople(0);
    setMaterial(undefined);
  }
  return { material, setMaterial, pendingPeople, setPendingPeople, resetMaterial };
}
