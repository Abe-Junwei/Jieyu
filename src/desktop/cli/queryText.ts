import { z } from 'zod';
import { publicFileName, publicLabel } from '../../db/desktop/formalText';

export const queryLabel = z.string().regex(publicLabel);
export const queryFileName = z.string().regex(publicFileName);
