export const SECRET_LENGTH = 4;
export const ALLOWED_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export type GuessScore = {
  matchingDigits: number;
  exactPositions: number;
  misplacedDigits: number;
};

export function validateNumber(value: string): string | null {
  if (value.length !== SECRET_LENGTH) {
    return `Choose exactly ${SECRET_LENGTH} digits.`;
  }

  if (!/^[1-9]+$/.test(value)) {
    return 'Use digits from 1 to 9 only.';
  }

  if (new Set(value).size !== value.length) {
    return 'Each digit can be used only once.';
  }

  return null;
}

export function scoreGuess(secret: string, guess: string): GuessScore {
  const secretError = validateNumber(secret);
  const guessError = validateNumber(guess);

  if (secretError || guessError) {
    throw new Error(secretError ?? guessError ?? 'Invalid number.');
  }

  const exactPositions = [...guess].filter(
    (digit, index) => digit === secret[index],
  ).length;
  const matchingDigits = [...guess].filter((digit) => secret.includes(digit)).length;

  return {
    matchingDigits,
    exactPositions,
    misplacedDigits: matchingDigits - exactPositions,
  };
}

export function appendDigit(value: string, digit: string): string {
  if (!ALLOWED_DIGITS.includes(digit as (typeof ALLOWED_DIGITS)[number])) {
    return value;
  }

  if (value.length >= SECRET_LENGTH || value.includes(digit)) {
    return value;
  }

  return `${value}${digit}`;
}

export function removeLastDigit(value: string): string {
  return value.slice(0, -1);
}

export function normalizeRoomCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 6);
}

export function normalizeDisplayName(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, 20);
}
