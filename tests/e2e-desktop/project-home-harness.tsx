import { useSearchParams } from 'react-router-dom';
import { DesktopHomePage as ProductHome } from '../../src/pages/DesktopHomePage';
import { DesktopProjectReadPage } from '../../src/test/LegacyProjectReadHarness';

/** Native integration coverage for retired dialogs, never imported by production. */
export function DesktopHomePage() {
  const [search] = useSearchParams();
  return search.get('legacy-test-tools') === '1' ? <DesktopProjectReadPage /> : <ProductHome />;
}
