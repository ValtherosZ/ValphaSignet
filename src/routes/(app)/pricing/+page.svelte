<script lang="ts">
	import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import { useSubscription } from '$lib/queries/subscription.svelte';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import Check from '@lucide/svelte/icons/check';
	import X from '@lucide/svelte/icons/x';
	import Crown from '@lucide/svelte/icons/crown';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Mail from '@lucide/svelte/icons/mail';
	import { lang } from '$lib/i18n';

	const subscription = useSubscription();
	let yearly = $state(false);

	const tiers = [
		{
			name: 'Free',
			price: { monthly: 0, yearly: 0 },
			description: 'Get started tracking your portfolio.',
			features: [
				{ label: 'Track 5 positions', included: true },
				{ label: 'Watchlist (3 items)', included: true },
				{ label: '3 alert rules', included: true },
				{ label: 'Daily digest (3 movers)', included: true },
				{ label: 'In-app + email alerts', included: true },
				{ label: 'LINE alerts', included: false },
				{ label: 'AI insights', included: false },
				{ label: 'Export', included: false },
				{ label: 'Advanced analytics', included: false },
			],
		},
		{
			name: 'Premium',
			price: { monthly: 10, yearly: 100 },
			description: 'For active traders who want more.',
			popular: true,
			features: [
				{ label: 'Track 10 positions', included: true },
				{ label: 'Watchlist (10 items)', included: true },
				{ label: '5 alert rules', included: true },
				{ label: 'Full daily digest', included: true },
				{ label: 'LINE + email alerts', included: true },
				{ label: 'AI insights', included: true },
				{ label: 'Export CSV/PDF', included: true },
				{ label: 'Advanced analytics', included: false },
			],
		},
		{
			name: 'Investor',
			price: { monthly: 20, yearly: 200 },
			description: 'Unlock everything. Contact us.',
			features: [
				{ label: 'Unlimited positions', included: true },
				{ label: 'Unlimited watchlist', included: true },
				{ label: 'Unlimited alert rules', included: true },
				{ label: 'Full daily digest', included: true },
				{ label: 'LINE + email alerts', included: true },
				{ label: 'AI insights', included: true },
				{ label: 'Export CSV/PDF', included: true },
				{ label: 'Advanced analytics', included: true },
				{ label: 'Fundamentals alerts (RSI/PE)', included: true },
				{ label: 'Priority support', included: true },
			],
		},
	];

	const contactEmail = 'napath8899@gmail.com';
	const contactLine = 'https://line.me/ti/p/~napath8899';

	async function upgrade(plan: string, cadence: string): Promise<void> {
		const res = await fetch('/api/stripe/checkout', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ plan, cadence }),
		});
		if (!res.ok) {
			const j = (await res.json().catch(() => ({}))) as { error?: string };
			console.error('[pricing] checkout failed:', j.error);
			return;
		}
		const data = (await res.json()) as { url?: string };
		if (data.url) window.location.href = data.url;
	}

	let checkoutLoading = $state(false);
</script>

<svelte:head>
	<title>Pricing — ValphaSignet</title>
</svelte:head>

<div class="pricing-page mx-auto max-w-5xl space-y-8 p-4 md:p-6">
	<!-- Header -->
	<div class="text-center">
		<h1 class="text-3xl font-bold">Pricing</h1>
		<p class="mt-2 text-sm text-muted-foreground">
			Choose the plan that fits your trading style.
		</p>
		<!-- Monthly / Yearly toggle -->
		<div class="mt-4 inline-flex items-center gap-1 rounded-lg border p-1">
			<button
				type="button"
				class="rounded-md px-4 py-1.5 text-sm font-medium transition-colors
					{!yearly ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'}"
				onclick={() => (yearly = false)}
			>
				Monthly
			</button>
			<button
				type="button"
				class="rounded-md px-4 py-1.5 text-sm font-medium transition-colors
					{yearly ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'}"
				onclick={() => (yearly = true)}
			>
				Yearly
				<span class="ml-1 text-[10px] text-emerald-500">save 17%</span>
			</button>
		</div>
	</div>

	<!-- Tier cards -->
	<div class="grid gap-6 md:grid-cols-3">
		{#each tiers as tier, i (tier.name)}
			<div use:motionReveal={{ delay: i * 100 }}>
			<Card
				class="relative flex h-full flex-col {tier.popular ? 'border-primary ring-2 ring-primary/20' : ''}"
			>
				{#if tier.popular}
					<Badge class="absolute -top-3 left-1/2 -translate-x-1/2 gap-1">
						<Sparkles class="size-3" />
						Most Popular
					</Badge>
				{/if}

				<CardHeader>
					<div class="flex items-center gap-2">
						{#if tier.name === 'Investor'}
							<Crown class="size-4 text-amber-500" />
						{/if}
						<CardTitle>{tier.name}</CardTitle>
						{#if (subscription.data?.status ?? 'free') === tier.name.toLowerCase()}
							<Badge variant="secondary" class="text-[10px]">Current</Badge>
						{/if}
					</div>
					<CardDescription>{tier.description}</CardDescription>
					<div class="mt-2">
						<span class="text-3xl font-bold">
							${yearly ? tier.price.yearly : tier.price.monthly}
						</span>
						<span class="text-sm text-muted-foreground">
							{tier.price.monthly === 0 ? 'forever' : yearly ? '/year' : '/month'}
						</span>
					</div>
				</CardHeader>

				<CardContent class="flex flex-1 flex-col gap-4">
					<!-- Features -->
					<ul class="space-y-2 text-sm">
						{#each tier.features as f (f.label)}
							<li class="flex items-center gap-2">
								{#if f.included}
									<Check class="size-4 shrink-0 text-emerald-500" />
									<span>{f.label}</span>
								{:else}
									<X class="size-4 shrink-0 text-muted-foreground/40" />
									<span class="text-muted-foreground/60">{f.label}</span>
								{/if}
							</li>
						{/each}
					</ul>

					<!-- CTA button -->
					<div class="mt-auto pt-2">
						{#if (subscription.data?.status ?? 'free') === tier.name.toLowerCase()}
							<Button class="w-full" variant="outline" disabled>
								Current Plan
							</Button>
						{:else if tier.name === 'Free'}
							<a href="/dashboard" class="block">
								<Button class="w-full" variant="outline">Get Started</Button>
							</a>
					{:else if tier.name === 'Investor'}
						<div class="flex flex-col gap-2">
							<a href={contactLine} target="_blank" rel="noopener">
								<Button class="w-full gap-1.5">
									<MessageCircle class="size-4" />
									DM on LINE
								</Button>
							</a>
							<a href={`mailto:${contactEmail}?subject=Investor Plan`} class="block">
								<Button class="w-full gap-1.5" variant="outline">
									<Mail class="size-4" />
									Email Us
								</Button>
							</a>
						</div>
						{:else}
							<Button
								class="w-full"
								variant="default"
								disabled={checkoutLoading}
								onclick={async () => {
									checkoutLoading = true;
									await upgrade('premium', yearly ? 'yearly' : 'monthly');
									checkoutLoading = false;
								}}
							>
								{checkoutLoading ? 'Redirecting…' : `Upgrade to ${tier.name}`}
							</Button>
						{/if}
					</div>
				</CardContent>
			</Card>
			</div>
		{/each}
	</div>

	<!-- Note -->
	<p class="text-center text-xs text-muted-foreground">
		Prices in USD. Cancel anytime from Settings. Investor plan requires manual activation — contact us.
	</p>
</div>
