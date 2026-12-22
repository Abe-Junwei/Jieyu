import { useState, type ReactNode } from 'react';
import { FormDisclosure, FormDisclosureState } from '../components/ui/FormDisclosure';

type Group = 'participants' | 'terms' | 'capture' | 'source' | 'access' | 'custom' | 'orthography';
type Props = {
  page: 'asset' | 'manuscript';
  group: Group;
  title: string;
  caption?: string;
  initial?: boolean;
  children: ReactNode;
};

export function MetadataDisclosure({ page, group, initial = false, ...props }: Props) {
  const key = 'jieyu-metadata-' + page + '-' + group;
  const [open] = useState(() => {
    try {
      const value = window.localStorage.getItem(key);
      if (value === '1' || value === '0') return value === '1';
    } catch {
      /* Preferences can be unavailable on this computer. */
    }
    return initial;
  });
  return (
    <FormDisclosureState.Provider value={null}>
      <FormDisclosure
        {...props}
        compact={group === 'orthography'}
        showCount={group === 'participants' || group === 'terms'}
        initial={open}
        onManualChange={(next) => {
          try {
            window.localStorage.setItem(key, next ? '1' : '0');
          } catch {
            /* The disclosure still works for this dialog. */
          }
        }}
      />
    </FormDisclosureState.Provider>
  );
}
