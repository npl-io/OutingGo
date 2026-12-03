import { randomInt } from 'node:crypto';
import { INVITE_CODE_LENGTH } from '../config/constants';

// Unambiguous alphabet: 0/O and 1/I are missing, so a code can be read aloud
// or typed without guessing. Still matches the schema CHECK ^[A-Z0-9]{8}$.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a random invite code from the unambiguous alphabet.
 *
 * @returns An uppercase code of `INVITE_CODE_LENGTH` characters.
 */
export function generateInviteCode(): string {
  let code = '';
  for (let index = 0; index < INVITE_CODE_LENGTH; index += 1) {
    code += ALPHABET.charAt(randomInt(ALPHABET.length));
  }
  return code;
}
