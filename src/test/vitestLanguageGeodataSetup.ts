import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ensureImportLanguageCatalog,
  setImportLanguageCatalogRoot,
} from '../desktop/importLanguageCatalog';

setImportLanguageCatalogRoot(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/data/language-support'),
);
ensureImportLanguageCatalog();
