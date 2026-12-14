import { z } from 'zod';
export type SavedRecipient = { id: string; recipient: string; recipientName: string };
const email = z.string().email().max(254);
export function parseRecipients(input: string) {
  if (input.length > 13000) throw Error('Legfeljebb 50 e-mail-címet adj meg.');
  const values = input
      .split(/[,;\r\n]+/)
      .map(s => s.trim())
      .filter(Boolean),
    seen = new Set<string>(),
    result: string[] = [];
  for (const value of values) {
    if (!email.safeParse(value).success) throw Error('Érvénytelen e-mail-cím: ' + value);
    const key = value.toLocaleLowerCase('en');
    if (!seen.has(key)) {
      seen.add(key);
      result.push(value);
    }
  }
  if (result.length > 50) throw Error('Legfeljebb 50 különböző címzett választható.');
  return result;
}
export const validRecipients = (input: string) => {
  try {
    parseRecipients(input);
    return true;
  } catch {
    return false;
  }
};
