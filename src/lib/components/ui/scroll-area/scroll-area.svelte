<script lang="ts">
	import { ScrollArea as ScrollAreaPrimitive } from "bits-ui";
	import { cn } from "$lib/utils.js";

	let {
		ref = $bindable(null),
		class: className,
		viewportClass,
		scrollbarClass,
		thumbClass,
		orientation = "vertical",
		type = "hover",
		children,
		...restProps
	}: ScrollAreaPrimitive.RootProps & {
		type?: ScrollAreaPrimitive.RootProps["type"];
		orientation?: ScrollAreaPrimitive.ScrollbarProps["orientation"];
		viewportClass?: string;
		scrollbarClass?: string;
		thumbClass?: string;
	} = $props();
</script>

<ScrollAreaPrimitive.Root
	bind:ref
	data-slot="scroll-area"
	{type}
	class={cn("relative overflow-hidden", className)}
	{...restProps}
>
	<ScrollAreaPrimitive.Viewport
		data-slot="scroll-area-viewport"
		class={cn("size-full rounded-[inherit] outline-none", viewportClass)}
	>
		{@render children?.()}
	</ScrollAreaPrimitive.Viewport>
	<ScrollAreaPrimitive.Scrollbar
		data-slot="scroll-area-scrollbar"
		{orientation}
		class={cn(
			"flex touch-none select-none p-px text-muted-foreground transition-colors data-[orientation=horizontal]:h-2.5 data-[orientation=horizontal]:flex-col data-[orientation=vertical]:h-full data-[orientation=vertical]:w-2.5",
			scrollbarClass
		)}
	>
		<ScrollAreaPrimitive.Thumb
			data-slot="scroll-area-thumb"
			class={cn("relative flex-1 rounded-full bg-border", thumbClass)}
		/>
	</ScrollAreaPrimitive.Scrollbar>
	<ScrollAreaPrimitive.Corner data-slot="scroll-area-corner" />
</ScrollAreaPrimitive.Root>
