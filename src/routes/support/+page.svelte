<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Textarea } from '$lib/components/ui/textarea';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';

	let { form } = $props();

	import { CONTACT_MAILTO } from '$lib/contact';

	const topics = [
		{ value: 'Billing', label: 'Billing' },
		{ value: 'Bug report', label: 'Bug report' },
		{ value: 'Feature request', label: 'Feature request' },
		{ value: 'Question', label: 'Question' },
	];

	const faqs = [
		{
			q: 'What are the plans?',
			a: 'Free — up to 5 positions, 3 watchlist items, up to 3 alert rules (one can be a LINE rule) and 5 AI chats/day. Premium ($10/month or $100/year) — 10 positions, 10 watchlist items, 5 alert rules, full daily digest, LINE + email alerts and AI insights. Investor ($50/month or $498/year) — unlimited positions and watchlist, 10 alert rules, fundamentals alerts, advanced analytics and priority support. The daily digest email arrives once per day after the US market close on every plan.',
		},
		{
			q: 'How do I get the Investor plan?',
			a: 'Subscribe instantly from the Pricing page — choose monthly ($50) or yearly ($498) and pay by card. Your tier activates immediately after checkout, and you can cancel anytime from Settings.',
		},
		{
			q: 'How do I link my LINE account for alerts?',
			a: 'Go to Settings in the app, open the LINE section, and follow the verification steps — you will receive a code on your LINE that links your account. After linking, you can enable LINE delivery per alert rule.',
		},
		{
			q: 'Why am I not receiving email alerts?',
			a: 'Check that your alert rule has the channel turned on. Email works on every plan; LINE is available on every plan too (one LINE rule on Free, more on Premium and Investor). Each rule also has a daily email cap that resets at midnight UTC: 1 per day on Free, 5 on Premium, 10 on Investor. Also check your spam folder — alerts are sent from no-reply@valphasignet.xyz.',
		},
		{
			q: 'Where does the market data come from?',
			a: 'Live quotes come from Finnhub through a Cloudflare Worker gateway with edge caching. Historical data and crypto use Yahoo. Sector and industry data comes from FMP. AI insights are generated via OpenRouter.',
		},
		{
			q: 'Can I cancel my subscription?',
			a: 'Yes — you can cancel anytime from Settings. Your plan stays active until the end of the paid period, then your account returns to the Free tier.',
		},
	];
</script>

<svelte:head>
	<title>Support — ValphaSignet</title>
	<link rel="canonical" href="https://www.valphasignet.xyz/support" />
	<meta name="description" content="Contact ValphaSignet support or browse the FAQ." />
</svelte:head>

<div class="bg-background min-h-screen">
	<div class="mx-auto max-w-3xl px-6 py-12 md:py-16">
		<header class="mb-10 text-center">
			<h1 class="text-3xl font-bold md:text-4xl">Support</h1>
			<p class="text-muted-foreground mt-3 text-sm md:text-base">
				Questions or issues — we reply by email.
			</p>
			<div class="mt-5 flex flex-wrap items-center justify-center gap-3">
				<a href={CONTACT_MAILTO} class="border-input inline-flex h-9 items-center rounded-lg border px-4 text-sm font-semibold hover:bg-muted">
					Contact us
				</a>
			</div>
		</header>

		<section id="investor" class="mb-8 scroll-mt-8">
			<Card>
				<CardHeader>
					<CardTitle>Investor plan</CardTitle>
					<CardDescription>
						Available to purchase instantly on the Pricing page — monthly or yearly,
						cancel anytime from Settings.
					</CardDescription>
				</CardHeader>
				<CardContent>
					<a href="/pricing" class="block sm:inline-block">
						<Button class="w-full sm:w-auto">Go to Pricing</Button>
					</a>
				</CardContent>
			</Card>
		</section>

		<section class="mb-8">
			<Card>
				<CardHeader>
					<CardTitle>Contact support</CardTitle>
					<CardDescription>
						Billing, bugs, feature ideas, or anything else — we read every message.
					</CardDescription>
				</CardHeader>
				<CardContent>
					{#if form?.success && form?.action === 'general'}
						<div class="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm">
							<p class="font-semibold text-emerald-600">Message sent!</p>
							<p class="text-muted-foreground mt-1">We will get back to you by email.</p>
						</div>
					{:else}
						<form method="POST" action="?/general" class="space-y-4">
							<input type="text" name="website" class="hidden" tabindex="-1" autocomplete="off" aria-hidden="true" />
							{#if form?.error && form?.action === 'general'}
								<p class="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{form.error}</p>
							{/if}
							<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
								<div class="space-y-1.5">
									<Label for="gen-name">Name</Label>
									<Input id="gen-name" name="name" placeholder="Your name" required maxlength={80} value={form?.values?.name ?? ''} />
								</div>
								<div class="space-y-1.5">
									<Label for="gen-email">Email</Label>
									<Input id="gen-email" name="email" type="email" placeholder="you@example.com" required value={form?.values?.email ?? ''} />
								</div>
							</div>
							<div class="space-y-1.5">
								<Label for="gen-topic">Topic</Label>
								<select id="gen-topic" name="topic" class="border-input bg-transparent flex h-9 w-full items-center rounded-lg border px-3 text-sm" required>
									{#each topics as t}
										<option value={t.value} selected={(form?.values as { topic?: string } | undefined)?.topic === t.value}>{t.label}</option>
									{/each}
								</select>
							</div>
							<div class="space-y-1.5">
								<Label for="gen-message">Message</Label>
								<Textarea id="gen-message" name="message" placeholder="Describe the issue or question…" maxlength={4000} required value={form?.values?.message ?? ''} />
							</div>
							<Button type="submit" class="w-full sm:w-auto">Send message</Button>
						</form>
					{/if}
				</CardContent>
			</Card>
		</section>

		<section>
			<h2 class="mb-4 text-xl font-semibold">Frequently asked questions</h2>
			<div class="divide-border divide-y rounded-xl border">
				{#each faqs as f}
					<details class="group px-5 py-4">
						<summary class="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold">
							{f.q}
							<span class="text-muted-foreground transition-transform group-open:rotate-45">+</span>
						</summary>
						<p class="text-muted-foreground mt-2 text-sm leading-relaxed">{f.a}</p>
					</details>
				{/each}
			</div>
		</section>
	</div>
</div>