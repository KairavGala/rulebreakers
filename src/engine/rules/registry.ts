import type { RuleCardId } from '../types.ts';
import { NULLIFY_CARD_HANDLER } from './nullify.ts';
import { PORTAL_CARD_HANDLER } from './portal.ts';
import { SHIFT_CARD_HANDLER } from './shift.ts';
import { SWAP_CARD_HANDLER } from './swap.ts';
import type { RuleCardHandler } from './types.ts';

export type RuleRegistry = {
  readonly [K in RuleCardId]: RuleCardHandler<K>;
};

export const RULE_REGISTRY: RuleRegistry = {
  swap: SWAP_CARD_HANDLER,
  portal: PORTAL_CARD_HANDLER,
  nullify: NULLIFY_CARD_HANDLER,
  shift: SHIFT_CARD_HANDLER,
};

export function getRuleCardHandler<K extends RuleCardId>(cardId: K): RuleCardHandler<K> {
  return RULE_REGISTRY[cardId];
}
