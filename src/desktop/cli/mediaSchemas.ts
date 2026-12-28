import { z } from 'zod';

export const mediaSchemas = {
  'media.list': {
    input: z.strictObject({}),
    item: z.strictObject({
      id: z.string().regex(/\S/),
      displayName: z
        .string()
        .regex(/\S/)
        .regex(/^(?!(?:[\s\S]* · )?\s*[fF][iI][lL][eE]:)[^\\/\x00]+$/),
      duration: z.number().nonnegative(),
      createdAt: z.string(),
    }),
  },
};
