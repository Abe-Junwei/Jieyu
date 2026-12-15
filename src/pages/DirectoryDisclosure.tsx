import type { ComponentProps } from 'react';
import { FormDisclosure } from '../components/ui/FormDisclosure';
export { FormDisclosureState as DirectoryDisclosureState } from '../components/ui/FormDisclosure';

export function DirectoryDisclosure(props: Omit<ComponentProps<typeof FormDisclosure>, 'compact'>) {
  return <FormDisclosure {...props} compact />;
}
