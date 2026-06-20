<script lang="ts">
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Button } from '$lib/components/ui/button';
</script>

<div class="space-y-6">
	<h1 class="text-2xl font-semibold">Wallet</h1>

	<Card>
		<CardHeader>
			<CardTitle>Add position</CardTitle>
		</CardHeader>
		<CardContent>
			<form
				hx-post="/fragments/positions"
				hx-target="#positions"
				hx-swap="innerHTML"
				class="flex flex-wrap items-end gap-3"
			>
				<div class="flex flex-col gap-1.5">
					<Label for="symbol">Symbol</Label>
					<Input id="symbol" name="symbol" required placeholder="AAPL" class="w-28" />
				</div>
				<div class="flex flex-col gap-1.5">
					<Label for="quantity">Quantity</Label>
					<Input id="quantity" name="quantity" type="number" step="any" min="0" required class="w-28" />
				</div>
				<div class="flex flex-col gap-1.5">
					<Label for="average_cost">Avg Cost</Label>
					<Input
						id="average_cost"
						name="average_cost"
						type="number"
						step="any"
						min="0"
						required
						class="w-28"
					/>
				</div>
				<Button type="submit">Add Position</Button>
			</form>
		</CardContent>
	</Card>

	<div>
		<h2 class="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Open Positions</h2>
		<Card>
			<CardContent class="p-0">
				<div id="positions" hx-get="/fragments/positions" hx-trigger="load" hx-swap="innerHTML">
					<p class="p-4 text-sm text-muted-foreground">Loading positions…</p>
				</div>
			</CardContent>
		</Card>
	</div>
</div>
