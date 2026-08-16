<script lang="ts">
	/**
	 * Decorative landing atmosphere — pure CSS, no JS/RAF:
	 *   1. a soft teal glow behind the hero
	 *   2. an edge vignette that focuses the spine
	 *   3. a fine grain that kills flat-band on large displays
	 * Colors derive from the `--ls-*` tokens (see globals.css), so both the
	 * dark and light landing themes render correctly. Nothing animates —
	 * inherently prefers-reduced-motion safe.
	 */
</script>

<div class="bg-atmo" aria-hidden="true">
	<div class="bg-atmo-glow"></div>
	<div class="bg-atmo-vignette"></div>
	<div class="bg-atmo-grain"></div>
</div>
