import { ATTACK_LIST } from '../data/attacks.ts';
import type { Cell } from './formations.ts';

export type Attack = {
  level: number;
  name: string;
  gapMs: number;
  steps: Cell[][];
};

export function isValidAttack(a: Attack): boolean {
  return (
    Number.isInteger(a.level) &&
    a.level >= 1 &&
    a.name.length > 0 &&
    a.gapMs > 0 &&
    a.steps.length > 0 &&
    a.steps.every(
      (w) =>
        w.length >= 1 &&
        w.length <= 6 &&
        new Set(w).size === w.length &&
        w.every((c) => Number.isInteger(c) && c >= 0 && c <= 8)
    )
  );
}

ATTACK_LIST.forEach((a, i) => {
  if (!isValidAttack(a))
    throw new Error(
      `data/attacks.ts row ${i + 1} is invalid: ${JSON.stringify(a)}`
    );
});

export const ATTACKS: Attack[][] = Array.from(
  { length: Math.max(...ATTACK_LIST.map((a) => a.level)) },
  (_, i) => ATTACK_LIST.filter((a) => a.level === i + 1)
);
