/**
 * Light-only theme. The app is single-theme (light), so there is nothing to
 * toggle. `current` is kept as a readable constant because the chart
 * components (theme-colors.svelte.ts, LightweightChart.svelte) read
 * `theme.current` to pick styling — they will always see 'light'.
 */
type Theme = 'dark' | 'light';

class ThemeStore {
	readonly current: Theme = 'light';
}

export const theme = new ThemeStore();
