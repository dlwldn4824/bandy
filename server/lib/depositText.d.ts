export interface DepositWant {
  id: string
  name: string
  amount: number
}

export function matchableName(name: string): string

export function matchPaste(
  text: string,
  wants: DepositWant[],
): {
  matches: { id: string; line: string }[]
  differs: { id: string; seen: number; line: string }[]
  unclear: { id: string; line: string }[]
}

export function looksLikeDeposit(text: string): boolean

export function matchNote(
  text: string,
  wants: DepositWant[],
):
  | { kind: 'not_deposit' }
  | { kind: 'no_match' }
  | { kind: 'match'; id: string }
  | { kind: 'ambiguous'; ids: string[] }
  | { kind: 'amount_differs'; id: string; seen: number }
