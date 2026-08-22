<script lang="ts">
	import { motionReveal } from '$lib/actions/motion-reveal';
	import { t } from '$lib/i18n';
	import Check from '@lucide/svelte/icons/check';
	import Minus from '@lucide/svelte/icons/minus';

	type Period = 'monthly' | 'yearly';
	let period = $state<Period>('monthly');

	const plans = [
		{
			name: 'Free',
			monthly: '$0',
			yearly: '$0',
			monthlyNote: 'landing.pricing.free.note',
			yearlyNote: 'landing.pricing.free.note',
			blurb: 'landing.pricing.free.blurb',
			cta: 'landing.pricing.free.cta',
			href: '/signup',
			primary: false,
			popular: false
		},
		{
			name: 'Premium',
			monthly: '$10',
			yearly: '$100',
			monthlyNote: 'landing.pricing.premium.note',
			yearlyNote: 'landing.pricing.yearlyNote',
			blurb: 'landing.pricing.premium.blurb',
			cta: 'landing.pricing.premium.cta',
			href: '/pricing',
			primary: true,
			popular: true
		},
		{
			name: 'Investor',
			monthly: '$50',
			yearly: '$498',
			monthlyNote: 'landing.pricing.investor.note',
			yearlyNote: 'landing.pricing.yearlyNote',
			blurb: 'landing.pricing.investor.blurb',
			cta: 'landing.pricing.investor.cta',
			href: '/support#investor',
			primary: false,
			popular: false
		}
	];

	type Cell = string | boolean;

	const rows: { label: string; values: [Cell, Cell, Cell] }[] = [
		{ label: 'Positions tracked', values: ['5', '10', 'Unlimited'] },
		{ label: 'Watchlist items', values: ['3', '10', 'Unlimited'] },
		{ label: 'Alert rules', values: ['3', '5', 'Unlimited'] },
		{ label: 'Daily briefing', values: ['Top 3 movers', 'Full', 'Full'] },
		{ label: 'In-app alerts', values: [true, true, true] },
		{ label: 'Email alerts', values: [true, true, true] },
		{ label: 'LINE alerts', values: [false, true, true] },
		{ label: 'AI insights', values: [false, true, true] },
		{ label: 'Export CSV & PDF', values: [false, true, true] },
		{ label: 'Advanced analytics', values: [false, false, true] },
		{ label: 'Fundamentals alerts (RSI, P/E)', values: [false, false, true] },
		{ label: 'Priority support', values: [false, false, true] }
	];

	const price = (plan: (typeof plans)[number]) =>
		period === 'yearly' ? plan.yearly : plan.monthly;
	const note = (plan: (typeof plans)[number]) =>
		period === 'yearly' ? plan.yearlyNote : plan.monthlyNote;
</script>

<section id="pricing" class="scroll-mt-16">
	<div class="mx-auto max-w-[86rem] px-5 sm:px-8">
		<div class="py-20 lg:py-32">
			<div class="flex flex-wrap items-end justify-between gap-x-10 gap-y-6 pb-10" use:motionReveal>
				<h2 class="max-w-[36rem] text-[2rem] font-semibold leading-[1.1] text-ink sm:text-[2.5rem]">
					{$t('landing.pricing.title')}
				</h2>

				<div
					class="flex items-center gap-1 rounded-[3px] border border-line p-1"
					role="group"
					aria-label="Billing period"
				>
					<button
						type="button"
						aria-pressed={period === 'monthly'}
						onclick={() => (period = 'monthly')}
						class="rounded-[2px] px-3 py-1.5 text-[0.8125rem] transition-colors aria-pressed:bg-ink aria-pressed:text-surface"
					>
						{$t('landing.pricing.monthly')}
					</button>
					<button
						type="button"
						aria-pressed={period === 'yearly'}
						onclick={() => (period = 'yearly')}
						class="rounded-[2px] px-3 py-1.5 text-[0.8125rem] transition-colors aria-pressed:bg-ink aria-pressed:text-surface"
					>
						{$t('landing.pricing.yearly')}
						<span class="num text-[0.6875rem]" style="color: var(--ls-emphasis-strong)">−17%</span>
					</button>
				</div>
			</div>

			<div class="plan-compare" use:motionReveal={{ delay: 120 }}>
				<div class="ruled plan-table">
					<table class="w-full table-fixed border-collapse text-left">
						<caption class="sr-only">ValphaSignet plan comparison. Prices in USD.</caption>
						<thead>
							<tr>
								<th
									scope="col"
									class="w-[44%] border-b border-r border-hairline p-4 align-top sm:w-[31%] sm:p-6"
								>
									<span class="sr-only">Capability</span>
								</th>
								{#each plans as plan, i (plan.name)}
									<th
										scope="col"
										data-plan={String(i)}
										class="border-b border-r border-hairline p-4 align-top sm:p-6"
									>
										<span class="flex flex-wrap items-center gap-2">
											<span class="font-display text-[1.0625rem] font-semibold text-ink">
												{plan.name}
											</span>
											{#if plan.popular}
												<span
													class="num rounded-[2px] px-1.5 py-0.5 text-[0.5625rem] uppercase tracking-widest"
													style="background: color-mix(in srgb, var(--ls-emphasis) 16%, transparent); color: var(--ls-emphasis-strong)"
												>
													{$t('landing.pricing.popular')}
												</span>
											{/if}
										</span>

										<span class="figure mt-3 block text-[1.75rem] leading-none text-ink">
											{price(plan)}
										</span>
										<span class="mt-1.5 block text-[0.75rem] font-normal text-ink-3">
											{$t(note(plan))}
										</span>

										<span
											class="mt-3 block text-[0.8125rem] font-normal leading-relaxed text-ink-2"
										>
											{$t(plan.blurb)}
										</span>

										<a
											href={plan.href}
											class="btn btn-sm btn-wrap mt-4 w-full {plan.primary ? 'btn-primary' : 'btn-quiet'}"
										>
											{$t(plan.cta)}
										</a>
									</th>
								{/each}
							</tr>
						</thead>

						<tbody>
							{#each rows as row (row.label)}
								<tr>
									<th
										scope="row"
										class="border-b border-r border-hairline p-4 text-[0.8125rem] font-normal text-ink-2 sm:px-6 sm:py-3"
									>
										{row.label}
									</th>
									{#each row.values as value, i (row.label + i)}
										<td
											data-plan={String(i)}
											data-label={plans[i].name}
											class="border-b border-r border-hairline p-4 sm:px-6 sm:py-3"
										>
											{#if typeof value === 'string'}
												<span class="num text-[0.8125rem] text-ink">{value}</span>
											{:else if value}
												<Check size={14} class="text-action" />
											{:else}
												<Minus size={14} class="text-ink-3" />
											{/if}
										</td>
									{/each}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</div>

			<p class="mt-5 max-w-[46rem] text-[0.8125rem] leading-relaxed text-ink-3">
				{$t('landing.pricing.footnote')}
			</p>
		</div>
	</div>
</section>
