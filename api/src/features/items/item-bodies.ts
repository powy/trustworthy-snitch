import { z } from 'zod';

export const ITEM_TEXT_MAX_LENGTH = 2000;
export const DUE_TEXT_MAX_LENGTH = 200;

// PostgreSQL cannot store a NUL character in a text column.
const hasNoNul = (text: string): boolean => !text.includes('\u0000');

export const itemTextSchema = z
  .string()
  .trim()
  .min(1)
  .max(ITEM_TEXT_MAX_LENGTH)
  .refine(hasNoNul);

// ITEM-R8: the deadline as said in the meeting; null clears it.
export const dueTextSchema = z
  .string()
  .trim()
  .min(1)
  .max(DUE_TEXT_MAX_LENGTH)
  .refine(hasNoNul)
  .nullable();

// ITEM-R8: a real calendar date, YYYY-MM-DD; null clears it.
export const dueDateSchema = z.iso.date().nullable();

// ITEM-R9
export const actionStatusSchema = z.enum(['open', 'done', 'dropped']);
