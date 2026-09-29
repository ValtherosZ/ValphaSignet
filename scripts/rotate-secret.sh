#!/usr/bin/env bash
# rotate-secret.sh — rotate a ValphaSignet secret across ALL surfaces in one shot.
#
# Surfaces updated per key type:
#   Vercel (Production+Preview env var, then --prod redeploy so it takes effect)
#   Cloudflare Worker (wrangler secret put + implicit new version on next deploy)
#   GitHub (gh secret set, for CI jobs)
#
# Usage:
#   ./scripts/rotate-secret.sh <key-name>          # prompts for the value (hidden)
#   echo "<value>" | ./scripts/rotate-secret.sh <key-name>
#
# Supported key names (add new ones to the case block):
#   CLERK_SECRET_KEY            -> Vercel + Worker + GitHub
#   STRIPE_SECRET_KEY           -> Vercel + Worker + GitHub
#   STRIPE_WEBHOOK_SECRET       -> Vercel + Worker + GitHub
#   SUPABASE_SERVICE_KEY        -> Vercel + Worker
#   OPENROUTER_API_KEY          -> Worker only
#   RESEND_API_KEY              -> Vercel + Worker
#   INTERNAL_API_SECRET         -> Vercel + Worker + GitHub  (⚠ kills all vat_ tokens)
#   SUPABASE_ACCESS_TOKEN       -> GitHub only (sbp_ personal token, NOT a project key)
#
# Never commit the value anywhere. After rotation, revoke the OLD key in the
# provider dashboard — most providers keep old keys active until revoked.
set -euo pipefail

cd "$(dirname "$0")/.."

NAME="${1:-}"
if [[ -z "$NAME" ]]; then
	sed -n '2,24p' "$0" >&2
	exit 1
fi

# Read value: argument-less prompt (hidden) or stdin for piping.
if [[ -t 0 ]]; then
	read -rs -p "New value for ${NAME}: " VALUE; echo >&2
else
	VALUE="$(cat)"
fi
if [[ -z "$VALUE" ]]; then echo "empty value — aborting" >&2; exit 1; fi

VERCEL_TARGETS=""; WORKER=false; GITHUB=false
case "$NAME" in
	CLERK_SECRET_KEY|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|INTERNAL_API_SECRET)
		VERCEL_TARGETS="production preview"; WORKER=true; GITHUB=true ;;
	SUPABASE_SERVICE_KEY|RESEND_API_KEY)
		VERCEL_TARGETS="production preview"; WORKER=true ;;
	CRON_SECRET)
		# Vercel Cron header secret — the Worker's 10-min evaluate-alerts ping
		# must carry the SAME value (lib/schedule.ts tickEvaluateAlerts).
		VERCEL_TARGETS="production preview"; WORKER=true ;;
	OPENROUTER_API_KEY|LINE_CHANNEL_ACCESS_TOKEN|FINNHUB_API_KEY)
		WORKER=true ;;
	SUPABASE_ACCESS_TOKEN)
		GITHUB=true ;;
	*)
		echo "Unknown key name: $NAME — add it to the case block first" >&2; exit 1 ;;
esac
[[ "$NAME" == "INTERNAL_API_SECRET" ]] && echo "⚠ NOTE: rotating INTERNAL_API_SECRET invalidates ALL vat_ tokens (15-min + 90-day device). Users must re-auth." >&2

# --- 1. Vercel ---------------------------------------------------------------
if [[ -n "$VERCEL_TARGETS" ]]; then
	echo "→ Vercel: updating $NAME for: $VERCEL_TARGETS"
	# Delete existing (all scopes) then recreate — simplest way to update a
	# Sensitive var via CLI without type conflicts.
	for SCOPE in production preview development; do
		npx vercel env rm "$NAME" "$SCOPE" -y >/dev/null 2>&1 || true
	done
	printf '%s' "$VALUE" | npx vercel env add "$NAME" production -y >/dev/null
	printf '%s' "$VALUE" | npx vercel env add "$NAME" preview -y >/dev/null
	echo "→ Vercel: redeploying production so the new value takes effect"
	npx vercel deploy --prod --yes >/dev/null
fi

# --- 2. Cloudflare Worker ------------------------------------------------------
if [[ "$WORKER" == true ]]; then
	echo "→ Worker: wrangler secret put $NAME"
	printf '%s' "$VALUE" | npx wrangler secret put "$NAME" >/dev/null
	echo "→ Worker: deploying new version"
	npx wrangler deploy >/dev/null
fi

# --- 3. GitHub (CI) ------------------------------------------------------------
if [[ "$GITHUB" == true ]]; then
	echo "→ GitHub: gh secret set $NAME"
	printf '%s' "$VALUE" | gh secret set "$NAME"
fi

echo
echo "✅ $NAME rotated on: ${VERCEL_TARGETS:+Vercel($VERCEL_TARGETS) }${WORKER:+Worker }${GITHUB:+GitHub}"
echo "⏳ REMAINING MANUAL STEP: revoke the OLD $NAME in the provider dashboard."
