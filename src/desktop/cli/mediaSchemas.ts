import { queryFileName } from './queryText';
import { z } from 'zod';

export const mediaSchemas = {
  'media.list': {
    input: z.strictObject({}),
    item: z.strictObject({
      id: z.string().regex(/\S/),
      displayName: queryFileName,
      duration: z.number().nonnegative(),
      createdAt: z.string(),
    }),
  },
};
