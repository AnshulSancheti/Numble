import { describe, expect, it } from 'vitest';

import {
  appendDigit,
  normalizeRoomCode,
  scoreGuess,
  validateNumber,
} from '../lib/gameRules';

describe('scoreGuess', () => {
  it('returns counts without identifying matching digits', () => {
    expect(scoreGuess('1926', '1639')).toEqual({
      matchingDigits: 3,
      exactPositions: 1,
      misplacedDigits: 2,
    });
  });

  it('recognizes a winning guess', () => {
    expect(scoreGuess('1926', '1926')).toEqual({
      matchingDigits: 4,
      exactPositions: 4,
      misplacedDigits: 0,
    });
  });

  it('reports no match', () => {
    expect(scoreGuess('1234', '5678')).toEqual({
      matchingDigits: 0,
      exactPositions: 0,
      misplacedDigits: 0,
    });
  });
});

describe('number validation', () => {
  it('rejects zeroes, duplicate digits, and wrong lengths', () => {
    expect(validateNumber('1023')).toBe('Use digits from 1 to 9 only.');
    expect(validateNumber('1123')).toBe('Each digit can be used only once.');
    expect(validateNumber('123')).toBe('Choose exactly 4 digits.');
  });

  it('does not append duplicate digits', () => {
    expect(appendDigit('12', '2')).toBe('12');
    expect(appendDigit('12', '3')).toBe('123');
  });
});

describe('room codes', () => {
  it('normalizes pasted room codes', () => {
    expect(normalizeRoomCode(' ab-29$x ')).toBe('AB29X');
  });
});
