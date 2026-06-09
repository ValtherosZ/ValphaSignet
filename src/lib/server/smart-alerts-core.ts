// Pure, side-effect-free Smart Alerts decision logic.
// No DB / network / clock here so it is trivially unit-testable.
// The I/O wrapper (smart-alerts.ts) loads data, then calls selectTriggeredAlerts().

export const EMAIL_COOLDOWN_MS = 6 * 60 * 60 * 1000 // 6 hours

export interface TriggeredAlert {
  userId: string
  userEmail: string
  alertRuleId: string
  assetSymbol: string
  triggeredPrice: number
}

/** Minimal structural shape we need from a row of `alert_rules`. */
export interface RuleLike {
  id: string
  user_id: string
  symbol: string
  operator: string // 'gt' | 'gte' | 'lt' | 'lte' | ...
  threshold: number
}

export interface SelectInput {
  /** Active rules across all users. */
  rules: RuleLike[]
  /** user_id -> email, ONLY for currently-premium (non-expired) users. */
  premiumEmail: Map<string, string>
  /** Rule ids that already emailed within the cooldown window. */
  cooledRuleIds: Set<string>
  /** SYMBOL(uppercase) -> current price (null when unavailable). */
  prices: Map<string, number | null>
}

/** Does the current price satisfy the rule's operator vs its threshold? */
export function conditionMet(operator: string, price: number, threshold: number): boolean {
  switch (operator) {
    case "gt":
    case "gte":
      return price >= threshold
    case "lt":
    case "lte":
      return price <= threshold
    default:
      return false
  }
}

/**
 * Decide which alerts should fire. Pure: same inputs → same output.
 * Order of gates: premium → cooldown → price available → condition met.
 */
export function selectTriggeredAlerts(input: SelectInput): TriggeredAlert[] {
  const { rules, premiumEmail, cooledRuleIds, prices } = input
  const triggered: TriggeredAlert[] = []

  for (const rule of rules) {
    const email = premiumEmail.get(rule.user_id)
    if (!email) continue // not premium (or premium expired)
    if (cooledRuleIds.has(rule.id)) continue // emailed within 6h

    const price = prices.get(rule.symbol.toUpperCase())
    if (price == null) continue // no price → can't evaluate

    if (!conditionMet(rule.operator, price, rule.threshold)) continue

    triggered.push({
      userId: rule.user_id,
      userEmail: email,
      alertRuleId: rule.id,
      assetSymbol: rule.symbol,
      triggeredPrice: price,
    })
  }
  return triggered
}
