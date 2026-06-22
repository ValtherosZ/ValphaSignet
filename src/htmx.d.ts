declare namespace svelteHTML {
	interface HTMLAttributes<T = HTMLElement> {
		'hx-get'?: string
		'hx-post'?: string
		'hx-put'?: string
		'hx-delete'?: string
		'hx-patch'?: string
		'hx-trigger'?: string
		'hx-target'?: string
		'hx-swap'?: string
		'hx-include'?: string
		'hx-vals'?: string
		'hx-headers'?: string
		'hx-ext'?: string
		'hx-indicator'?: string
		'hx-params'?: string
		'hx-prompt'?: string
		'hx-push-url'?: string | boolean
		'hx-replace-url'?: string | boolean
		'hx-select'?: string
		'hx-sync'?: string
		'hx-validate'?: boolean
		'hx-ws'?: string
		'hx-encoding'?: string
		'hx-disabled-elt'?: string
		'hx-disinherit'?: string
		'hx-history'?: string
		'hx-preserve'?: boolean
	}
}
