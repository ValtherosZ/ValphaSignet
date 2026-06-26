import { test } from "node:test"
import assert from "node:assert/strict"
import {
  conditionMet,
  selectTriggeredAlerts,
  type RuleLike,
  type SelectInput,
} from "./smart-alerts-core.ts"

// --- helpers -------------------------------------------------------------
const rule = (over: Partial<RuleLike> = {}): RuleLike => ({
  id: "r1",
  user_id: "user_premium",
  symbol: "AAPL",
  operator: "gt",
  threshold: 190,
  ...over,
})

const baseInput = (over: Partial<SelectInput> = {}): SelectInput => ({
  rules: [rule()],
  premiumEmail: new Map([["user_premium", "prem@example.com"]]),
  cooledRuleIds: new Set<string>(),
  prices: new Map([["AAPL", 192.5]]),
  ...over,
})

// --- conditionMet --------------------------------------------------------
test("conditionMet: gt/gte fire when price >= threshold", () => {
  assert.equal(conditionMet("gt", 192.5, 190), true)
  assert.equal(conditionMet("gte", 190, 190), true)
  assert.equal(conditionMet("gt", 189.9, 190), false)
})

test("conditionMet: lt/lte fire when price <= threshold", () => {
  assert.equal(conditionMet("lt", 180, 190), true)
  assert.equal(conditionMet("lte", 190, 190), true)
  assert.equal(conditionMet("lt", 191, 190), false)
})

test("conditionMet: unknown operator never fires", () => {
  assert.equal(conditionMet("change_percent", 999, 1), false)
})

// --- selectTriggeredAlerts gates ----------------------------------------
test("premium user above threshold → triggered", () => {
  const out = selectTriggeredAlerts(baseInput())
  assert.equal(out.length, 1)
  assert.deepEqual(out[0], {
    userId: "user_premium",
    userEmail: "prem@example.com",
    alertRuleId: "r1",
    assetSymbol: "AAPL",
    triggeredPrice: 192.5,
  })
})

test("free user (not in premium map) → NOT triggered", () => {
  const out = selectTriggeredAlerts(
    baseInput({ premiumEmail: new Map() }), // nobody premium
  )
  assert.equal(out.length, 0)
})

test("rule in 6h cooldown → NOT triggered", () => {
  const out = selectTriggeredAlerts(baseInput({ cooledRuleIds: new Set(["r1"]) }))
  assert.equal(out.length, 0)
})

test("below-condition met (lt) → triggered", () => {
  const out = selectTriggeredAlerts(
    baseInput({
      rules: [rule({ operator: "lt", threshold: 200 })],
      prices: new Map([["AAPL", 192.5]]),
    }),
  )
  assert.equal(out.length, 1)
})

test("missing price (null) → NOT triggered", () => {
  const out = selectTriggeredAlerts(baseInput({ prices: new Map([["AAPL", null]]) }))
  assert.equal(out.length, 0)
})

test("condition not met → NOT triggered", () => {
  const out = selectTriggeredAlerts(
    baseInput({ rules: [rule({ threshold: 999 })] }), // price 192.5 not > 999
  )
  assert.equal(out.length, 0)
})

test("symbol matching is case-insensitive", () => {
  const out = selectTriggeredAlerts(
    baseInput({
      rules: [rule({ symbol: "aapl" })], // lowercase rule
      prices: new Map([["AAPL", 192.5]]), // uppercase price key
    }),
  )
  assert.equal(out.length, 1)
})

test("mixed batch: only premium + in-window + condition-met survive", () => {
  const out = selectTriggeredAlerts({
    rules: [
      rule({ id: "a", user_id: "user_premium", threshold: 190 }), // fires
      rule({ id: "b", user_id: "user_free", threshold: 190 }), // free → drop
      rule({ id: "c", user_id: "user_premium", threshold: 999 }), // cond fail → drop
      rule({ id: "d", user_id: "user_premium", threshold: 190 }), // cooldown → drop
    ],
    premiumEmail: new Map([["user_premium", "prem@example.com"]]),
    cooledRuleIds: new Set(["d"]),
    prices: new Map([["AAPL", 192.5]]),
  })
  assert.deepEqual(
    out.map((t) => t.alertRuleId),
    ["a"],
  )
})
