<script lang="ts">
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Separator } from '$lib/components/ui/separator';
	import { Button } from '$lib/components/ui/button';
	import LanguageSwitcher from '$lib/components/LanguageSwitcher.svelte';
	import NotificationPreferences from '$lib/components/NotificationPreferences.svelte';
	import { SignOutButton } from 'svelte-clerk';
	import { t } from '$lib/i18n';
	import Globe from '@lucide/svelte/icons/globe';
	import LogOut from '@lucide/svelte/icons/log-out';
	import { useHydrate } from '@tanstack/svelte-query';
	import { untrack } from 'svelte';

	let { data } = $props();
	untrack(() => useHydrate(data.queryClientState));
</script>

<div class="space-y-6">
	<div>
		<h1 class="text-2xl font-semibold">{$t('page.settings.title')}</h1>
		<p class="text-sm text-muted-foreground">{$t('page.settings.subtitle')}</p>
	</div>

	<!-- Notification preferences -->
	<NotificationPreferences />

	<!-- Language preference -->
	<Card>
		<CardHeader>
			<CardTitle class="flex items-center gap-2">
				<Globe class="size-4" />
				{$t('page.settings.language')}
			</CardTitle>
			<CardDescription>{$t('page.settings.language.subtitle')}</CardDescription>
		</CardHeader>
		<CardContent>
			<LanguageSwitcher />
		</CardContent>
	</Card>

	<!-- Account / session -->
	<Card>
		<CardHeader>
			<CardTitle>{$t('page.settings.account')}</CardTitle>
			<CardDescription>{$t('page.settings.account.subtitle')}</CardDescription>
		</CardHeader>
		<CardContent>
			<SignOutButton redirectUrl="/">
				{#snippet children({ signOut })}
					<Button variant="destructive" class="w-full" onclick={signOut}>
						<LogOut class="size-4" />
						{$t('nav.signOut')}
					</Button>
				{/snippet}
			</SignOutButton>
		</CardContent>
	</Card>

	<Separator />
</div>
