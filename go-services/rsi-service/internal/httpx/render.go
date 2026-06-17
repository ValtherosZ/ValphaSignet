package httpx

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/valtherosz-ui/rsi-service/internal/domain"
)

// writeHTML sends an HTML response.
func writeHTML(w http.ResponseWriter, status int, html string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = w.Write([]byte(html))
}

// errorHTML renders a small, on-brand error fragment for HTMX swap.
func errorHTML(msg string) string {
	return fmt.Sprintf(
		`<div style="border:1px solid var(--border);border-radius:0.75rem;padding:1.25rem;background:var(--card);color:var(--muted-foreground);font-size:14px">%s</div>`,
		msg,
	)
}

// renderRSICard writes a self-contained RSI card fragment (inline-styled so it
// renders correctly regardless of the host page's Tailwind purge). Colors use
// CSS variables so it follows the host light/dark theme.
func renderRSICard(w http.ResponseWriter, resp domain.RSIResponse) {
	valueColor, badgeStyle := stylesForSignal(resp.Signal)
	sparkline := buildSparklineSVG(resp.Series, valueColor)

	writeHTML(w, http.StatusOK, fmt.Sprintf(
		`<div style="border:1px solid var(--border);border-radius:0.75rem;padding:1.25rem;background:var(--card);color:var(--card-foreground);font-size:14px;line-height:1.25;font-family:inherit">
  <div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;margin-bottom:0.75rem">
    <div>
      <div style="font-weight:600;font-size:14px">RSI (%d)</div>
      <div style="font-size:12px;color:var(--muted-foreground)">%s</div>
    </div>
    <div style="display:flex;align-items:center;gap:0.5rem">
      <span style="font-size:24px;font-weight:700;color:%s">%s</span>
      <span style="font-size:12px;font-weight:500;padding:2px 8px;border-radius:6px;%s">%s</span>
    </div>
  </div>
  %s
</div>`,
		resp.Period,
		resp.Symbol,
		valueColor,
		fmt.Sprintf("%.1f", resp.Value),
		badgeStyle,
		strings.ToUpper(resp.Signal[:1])+resp.Signal[1:],
		sparkline,
	))
}

// stylesForSignal returns the value color + badge inline-style for a given signal.
func stylesForSignal(signal string) (valueColor, badgeStyle string) {
	switch signal {
	case "overbought":
		return "#ef4444", "background:#fee2e2;color:#b91c1c"
	case "oversold":
		return "#10b981", "background:#d1fae5;color:#047857"
	default:
		return "var(--foreground)", "background:var(--muted);color:var(--muted-foreground)"
	}
}

// buildSparklineSVG renders the RSI series as a lightweight inline SVG with
// 70/30 guide lines and a gradient area fill.
func buildSparklineSVG(series []domain.RSIPoint, color string) string {
	const (
		w = 320.0
		h = 80.0
	)
	if len(series) < 2 {
		return ""
	}

	n := len(series)
	xStep := w / float64(n-1)

	points := make([]string, 0, n)
	var area strings.Builder
	area.WriteString(fmt.Sprintf("M0,%.2f ", h))
	for i, p := range series {
		x := float64(i) * xStep
		y := h - (p.RSI/100.0)*h
		points = append(points, fmt.Sprintf("%.2f,%.2f", x, y))
		if i == 0 {
			area.WriteString(fmt.Sprintf("L%.2f,%.2f ", x, y))
		} else {
			area.WriteString(fmt.Sprintf("L%.2f,%.2f ", x, y))
		}
	}
	area.WriteString(fmt.Sprintf("L%.2f,%.2f Z", w, h))

	y70 := h - 0.70*h // RSI 70 line
	y30 := h - 0.30*h // RSI 30 line

	return fmt.Sprintf(
		`<svg viewBox="0 0 %.2f %.2f" preserveAspectRatio="none" style="width:100%%;height:80px;display:block" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="rsiFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%%" stop-color="%s" stop-opacity="0.28"/>
      <stop offset="100%%" stop-color="%s" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <line x1="0" y1="%.2f" x2="%.2f" y1="%.2f" stroke="var(--border)" stroke-width="1" stroke-dasharray="3 3"/>
  <line x1="0" y1="%.2f" x2="%.2f" y1="%.2f" stroke="var(--border)" stroke-width="1" stroke-dasharray="3 3"/>
  <path d="%s" fill="url(#rsiFill)"/>
  <polyline points="%s" fill="none" stroke="%s" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
</svg>`,
		w, h,
		color, color,
		y70, w, y70,
		y30, w, y30,
		area.String(),
		strings.Join(points, " "),
		color,
	)
}
