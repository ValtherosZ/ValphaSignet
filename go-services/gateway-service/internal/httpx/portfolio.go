package httpx

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/valtherosz-ui/gateway-service/internal/domain"
)

// GET /api/portfolio-stats  (Clerk-verified) -> HTML fragment for HTMX swap.
func (a *App) getPortfolioStats(w http.ResponseWriter, r *http.Request) {
	userID, ok := userIDFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthenticated")
		return
	}
	stats, err := a.Store.PortfolioStats(r.Context(), userID)
	if err != nil {
		a.logf("portfolio-stats %s: %v", userID, err)
		writeHTML(w, http.StatusOK, errorHTML("Portfolio stats unavailable"))
		return
	}
	writeHTML(w, http.StatusOK, renderPortfolioStats(stats))
}

func errorHTML(msg string) string {
	return fmt.Sprintf(
		`<span style="color:var(--muted-foreground);font-size:13px">%s</span>`,
		msg,
	)
}

// renderPortfolioStats emits two self-contained stat blocks (Total Balance,
// Daily Return) with inline styles so they render correctly regardless of the
// host page's Tailwind purge. Colors follow the host theme via CSS variables,
// with green/red accents for P&L direction.
func renderPortfolioStats(s *domain.PortfolioStats) string {
	up := s.DailyChange >= 0
	accent := "#10b981"
	arrow := "▲"
	if !up {
		accent = "#ef4444"
		arrow = "▼"
	}
	return fmt.Sprintf(
		`<span data-htmx="portfolio-stats" style="display:contents">
  <span style="display:flex;flex-direction:column;line-height:1.1">
    <span style="font-size:11px;color:var(--muted-foreground)">Total Balance</span>
    <span style="font-size:15px;font-weight:700;color:var(--foreground);font-variant-numeric:tabular-nums">%s</span>
  </span>
  <span style="display:flex;flex-direction:column;line-height:1.1">
    <span style="font-size:11px;color:var(--muted-foreground)">Daily Return</span>
    <span style="font-size:15px;font-weight:700;color:%s;font-variant-numeric:tabular-nums">%s %s</span>
  </span>
</span>`,
		formatUSD(s.TotalValue),
		accent,
		arrow+" "+formatUSD(abs(s.DailyChange)),
		fmt.Sprintf("(%s%%)", formatPct(s.DailyReturn)),
	)
}

func abs(v float64) float64 {
	if v < 0 {
		return -v
	}
	return v
}

func formatUSD(v float64) string {
	sign := ""
	if v < 0 {
		sign = "-"
	}
	return sign + "$" + humanize(abs(v))
}

func formatPct(v float64) string {
	return strings.TrimSuffix(strings.TrimRight(fmt.Sprintf("%.2f", v*100), "0"), ".")
}

// humanize renders a number with thousands separators and 2 decimals.
func humanize(v float64) string {
	whole := int64(v)
	frac := v - float64(whole)
	s := fmt.Sprintf("%d", whole)
	negative := strings.HasPrefix(s, "-")
	s = strings.TrimPrefix(s, "-")
	var b strings.Builder
	for i, c := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteByte(',')
		}
		b.WriteRune(c)
	}
	out := b.String()
	if negative {
		out = "-" + out
	}
	return fmt.Sprintf("%s.%02d", out, int(frac*100+0.5))
}
