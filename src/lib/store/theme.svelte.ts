type Theme = 'dark' | 'light';

class ThemeStore {
	current = $state<Theme>('dark');

	constructor() {
		if (typeof window !== 'undefined') {
			const stored = localStorage.getItem('theme');
			this.current = stored === 'light' ? 'light' : 'dark';
			this.apply();
		}
	}

	private apply() {
		if (typeof window === 'undefined') return;
		const el = document.documentElement;
		if (this.current === 'dark') el.classList.add('dark');
		else el.classList.remove('dark');
	}

	toggle() {
		this.current = this.current === 'dark' ? 'light' : 'dark';
		if (typeof window !== 'undefined') {
			localStorage.setItem('theme', this.current);
		}
		this.apply();
	}
}

export const theme = new ThemeStore();
