<script lang="ts">
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
</script>

<div class="space-y-4">
	<h1 class="text-2xl font-semibold">Notifications</h1>
	<Card>
		<CardHeader>
			<CardTitle>Recent activity</CardTitle>
		</CardHeader>
		<CardContent>
			<div
				hx-get="/fragments/notifications"
				hx-trigger="load, every 30s"
				hx-swap="innerHTML"
			>
				<p class="text-sm text-muted-foreground">Loading notifications…</p>
			</div>
		</CardContent>
	</Card>
</div>
