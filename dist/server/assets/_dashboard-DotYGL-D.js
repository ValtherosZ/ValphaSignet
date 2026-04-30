import { n as cn, t as Badge } from "./badge-KG4lyNb8.js";
import { a as SelectValue, c as DialogDescription, d as DialogTitle, i as SelectTrigger, l as DialogFooter, m as Button, n as SelectContent, o as Dialog, p as Input, r as SelectItem, s as DialogContent, t as Select, u as DialogHeader } from "./select-ukz4v5Oe.js";
import "./skeleton-tMMGbBOd.js";
import { n as useRealTimeUpdates, r as unifiedMarketDataAPI, t as usePortfolioData } from "./use-market-data-ffBtppuJ.js";
import { t as useWalletData } from "./use-wallet-data-mK-cDN4q.js";
import * as React from "react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { jsx, jsxs } from "react/jsx-runtime";
import { Activity, AlertCircle, ArrowDownRight, ArrowUpRight, BarChart3, Bell, CheckCircle, Clock, Loader2, PanelLeftIcon, PieChart, Plus, Radar, Search, Settings, TrendingUp, Wallet, Wifi, WifiOff, XIcon } from "lucide-react";
import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
import * as SheetPrimitive from "@radix-ui/react-dialog";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { Toaster, toast } from "sonner";
//#region src/hooks/use-mobile.ts
var MOBILE_BREAKPOINT = 768;
function useIsMobile() {
	const [isMobile, setIsMobile] = React.useState(void 0);
	React.useEffect(() => {
		const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
		const onChange = () => {
			setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
		};
		mql.addEventListener("change", onChange);
		setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
		return () => mql.removeEventListener("change", onChange);
	}, []);
	return !!isMobile;
}
//#endregion
//#region src/components/ui/sheet.tsx
function Sheet({ ...props }) {
	return /* @__PURE__ */ jsx(SheetPrimitive.Root, {
		"data-slot": "sheet",
		...props
	});
}
function SheetPortal({ ...props }) {
	return /* @__PURE__ */ jsx(SheetPrimitive.Portal, {
		"data-slot": "sheet-portal",
		...props
	});
}
function SheetOverlay({ className, ...props }) {
	return /* @__PURE__ */ jsx(SheetPrimitive.Overlay, {
		"data-slot": "sheet-overlay",
		className: cn("data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50", className),
		...props
	});
}
function SheetContent({ className, children, side = "right", ...props }) {
	return /* @__PURE__ */ jsxs(SheetPortal, { children: [/* @__PURE__ */ jsx(SheetOverlay, {}), /* @__PURE__ */ jsxs(SheetPrimitive.Content, {
		"data-slot": "sheet-content",
		className: cn("bg-background data-[state=open]:animate-in data-[state=closed]:animate-out fixed z-50 flex flex-col gap-4 shadow-lg transition ease-in-out data-[state=closed]:duration-300 data-[state=open]:duration-500", side === "right" && "data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right inset-y-0 right-0 h-full w-3/4 border-l sm:max-w-sm", side === "left" && "data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left inset-y-0 left-0 h-full w-3/4 border-r sm:max-w-sm", side === "top" && "data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top inset-x-0 top-0 h-auto border-b", side === "bottom" && "data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom inset-x-0 bottom-0 h-auto border-t", className),
		...props,
		children: [children, /* @__PURE__ */ jsxs(SheetPrimitive.Close, {
			className: "ring-offset-background focus:ring-ring data-[state=open]:bg-secondary absolute top-4 right-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none",
			children: [/* @__PURE__ */ jsx(XIcon, { className: "size-4" }), /* @__PURE__ */ jsx("span", {
				className: "sr-only",
				children: "Close"
			})]
		})]
	})] });
}
function SheetHeader({ className, ...props }) {
	return /* @__PURE__ */ jsx("div", {
		"data-slot": "sheet-header",
		className: cn("flex flex-col gap-1.5 p-4", className),
		...props
	});
}
function SheetTitle({ className, ...props }) {
	return /* @__PURE__ */ jsx(SheetPrimitive.Title, {
		"data-slot": "sheet-title",
		className: cn("text-foreground font-semibold", className),
		...props
	});
}
function SheetDescription({ className, ...props }) {
	return /* @__PURE__ */ jsx(SheetPrimitive.Description, {
		"data-slot": "sheet-description",
		className: cn("text-muted-foreground text-sm", className),
		...props
	});
}
//#endregion
//#region src/components/ui/tooltip.tsx
function TooltipProvider({ delayDuration = 0, ...props }) {
	return /* @__PURE__ */ jsx(TooltipPrimitive.Provider, {
		"data-slot": "tooltip-provider",
		delayDuration,
		...props
	});
}
function Tooltip({ ...props }) {
	return /* @__PURE__ */ jsx(TooltipProvider, { children: /* @__PURE__ */ jsx(TooltipPrimitive.Root, {
		"data-slot": "tooltip",
		...props
	}) });
}
function TooltipTrigger({ ...props }) {
	return /* @__PURE__ */ jsx(TooltipPrimitive.Trigger, {
		"data-slot": "tooltip-trigger",
		...props
	});
}
function TooltipContent({ className, sideOffset = 0, children, ...props }) {
	return /* @__PURE__ */ jsx(TooltipPrimitive.Portal, { children: /* @__PURE__ */ jsxs(TooltipPrimitive.Content, {
		"data-slot": "tooltip-content",
		sideOffset,
		className: cn("bg-primary text-primary-foreground animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-50 w-fit origin-(--radix-tooltip-content-transform-origin) rounded-md px-3 py-1.5 text-xs text-balance", className),
		...props,
		children: [children, /* @__PURE__ */ jsx(TooltipPrimitive.Arrow, { className: "bg-primary fill-primary z-50 size-2.5 translate-y-[calc(-50%_-_2px)] rotate-45 rounded-[2px]" })]
	}) });
}
//#endregion
//#region src/components/ui/sidebar.tsx
var SIDEBAR_COOKIE_NAME = "sidebar_state";
var SIDEBAR_COOKIE_MAX_AGE = 3600 * 24 * 7;
var SIDEBAR_WIDTH = "16rem";
var SIDEBAR_WIDTH_MOBILE = "18rem";
var SIDEBAR_WIDTH_ICON = "3rem";
var SIDEBAR_KEYBOARD_SHORTCUT = "b";
var SidebarContext = React.createContext(null);
function useSidebar() {
	const context = React.useContext(SidebarContext);
	if (!context) throw new Error("useSidebar must be used within a SidebarProvider.");
	return context;
}
function SidebarProvider({ defaultOpen = true, open: openProp, onOpenChange: setOpenProp, className, style, children, ...props }) {
	const isMobile = useIsMobile();
	const [openMobile, setOpenMobile] = React.useState(false);
	const [_open, _setOpen] = React.useState(defaultOpen);
	const open = openProp ?? _open;
	const setOpen = React.useCallback((value) => {
		const openState = typeof value === "function" ? value(open) : value;
		if (setOpenProp) setOpenProp(openState);
		else _setOpen(openState);
		document.cookie = `${SIDEBAR_COOKIE_NAME}=${openState}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`;
	}, [setOpenProp, open]);
	const toggleSidebar = React.useCallback(() => {
		return isMobile ? setOpenMobile((open) => !open) : setOpen((open) => !open);
	}, [
		isMobile,
		setOpen,
		setOpenMobile
	]);
	React.useEffect(() => {
		const handleKeyDown = (event) => {
			if (event.key === SIDEBAR_KEYBOARD_SHORTCUT && (event.metaKey || event.ctrlKey)) {
				event.preventDefault();
				toggleSidebar();
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [toggleSidebar]);
	const state = open ? "expanded" : "collapsed";
	const contextValue = React.useMemo(() => ({
		state,
		open,
		setOpen,
		isMobile,
		openMobile,
		setOpenMobile,
		toggleSidebar
	}), [
		state,
		open,
		setOpen,
		isMobile,
		openMobile,
		setOpenMobile,
		toggleSidebar
	]);
	return /* @__PURE__ */ jsx(SidebarContext.Provider, {
		value: contextValue,
		children: /* @__PURE__ */ jsx(TooltipProvider, {
			delayDuration: 0,
			children: /* @__PURE__ */ jsx("div", {
				"data-slot": "sidebar-wrapper",
				style: {
					"--sidebar-width": SIDEBAR_WIDTH,
					"--sidebar-width-icon": SIDEBAR_WIDTH_ICON,
					...style
				},
				className: cn("group/sidebar-wrapper has-data-[variant=inset]:bg-sidebar flex min-h-svh w-full", className),
				...props,
				children
			})
		})
	});
}
function Sidebar({ side = "left", variant = "sidebar", collapsible = "offcanvas", className, children, ...props }) {
	const { isMobile, state, openMobile, setOpenMobile } = useSidebar();
	if (collapsible === "none") return /* @__PURE__ */ jsx("div", {
		"data-slot": "sidebar",
		className: cn("bg-sidebar text-sidebar-foreground flex h-full w-(--sidebar-width) flex-col", className),
		...props,
		children
	});
	if (isMobile) return /* @__PURE__ */ jsx(Sheet, {
		open: openMobile,
		onOpenChange: setOpenMobile,
		...props,
		children: /* @__PURE__ */ jsxs(SheetContent, {
			"data-sidebar": "sidebar",
			"data-slot": "sidebar",
			"data-mobile": "true",
			className: "bg-sidebar text-sidebar-foreground w-(--sidebar-width) p-0 [&>button]:hidden",
			style: { "--sidebar-width": SIDEBAR_WIDTH_MOBILE },
			side,
			children: [/* @__PURE__ */ jsxs(SheetHeader, {
				className: "sr-only",
				children: [/* @__PURE__ */ jsx(SheetTitle, { children: "Sidebar" }), /* @__PURE__ */ jsx(SheetDescription, { children: "Displays the mobile sidebar." })]
			}), /* @__PURE__ */ jsx("div", {
				className: "flex h-full w-full flex-col",
				children
			})]
		})
	});
	return /* @__PURE__ */ jsxs("div", {
		className: "group peer text-sidebar-foreground hidden md:block",
		"data-state": state,
		"data-collapsible": state === "collapsed" ? collapsible : "",
		"data-variant": variant,
		"data-side": side,
		"data-slot": "sidebar",
		children: [/* @__PURE__ */ jsx("div", {
			"data-slot": "sidebar-gap",
			className: cn("relative w-(--sidebar-width) bg-transparent transition-[width] duration-200 ease-linear", "group-data-[collapsible=offcanvas]:w-0", "group-data-[side=right]:rotate-180", variant === "floating" || variant === "inset" ? "group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4)))]" : "group-data-[collapsible=icon]:w-(--sidebar-width-icon)")
		}), /* @__PURE__ */ jsx("div", {
			"data-slot": "sidebar-container",
			className: cn("fixed inset-y-0 z-10 hidden h-svh w-(--sidebar-width) transition-[left,right,width] duration-200 ease-linear md:flex", side === "left" ? "left-0 group-data-[collapsible=offcanvas]:left-[calc(var(--sidebar-width)*-1)]" : "right-0 group-data-[collapsible=offcanvas]:right-[calc(var(--sidebar-width)*-1)]", variant === "floating" || variant === "inset" ? "p-2 group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4))+2px)]" : "group-data-[collapsible=icon]:w-(--sidebar-width-icon) group-data-[side=left]:border-r group-data-[side=right]:border-l", className),
			...props,
			children: /* @__PURE__ */ jsx("div", {
				"data-sidebar": "sidebar",
				"data-slot": "sidebar-inner",
				className: "bg-sidebar group-data-[variant=floating]:border-sidebar-border flex h-full w-full flex-col group-data-[variant=floating]:rounded-lg group-data-[variant=floating]:border group-data-[variant=floating]:shadow-sm",
				children
			})
		})]
	});
}
function SidebarTrigger({ className, onClick, ...props }) {
	const { toggleSidebar } = useSidebar();
	return /* @__PURE__ */ jsxs(Button, {
		"data-sidebar": "trigger",
		"data-slot": "sidebar-trigger",
		variant: "ghost",
		size: "icon",
		className: cn("size-7", className),
		onClick: (event) => {
			onClick?.(event);
			toggleSidebar();
		},
		...props,
		children: [/* @__PURE__ */ jsx(PanelLeftIcon, {}), /* @__PURE__ */ jsx("span", {
			className: "sr-only",
			children: "Toggle Sidebar"
		})]
	});
}
function SidebarHeader({ className, ...props }) {
	return /* @__PURE__ */ jsx("div", {
		"data-slot": "sidebar-header",
		"data-sidebar": "header",
		className: cn("flex flex-col gap-2 p-2", className),
		...props
	});
}
function SidebarFooter({ className, ...props }) {
	return /* @__PURE__ */ jsx("div", {
		"data-slot": "sidebar-footer",
		"data-sidebar": "footer",
		className: cn("flex flex-col gap-2 p-2", className),
		...props
	});
}
function SidebarContent({ className, ...props }) {
	return /* @__PURE__ */ jsx("div", {
		"data-slot": "sidebar-content",
		"data-sidebar": "content",
		className: cn("flex min-h-0 flex-1 flex-col gap-2 overflow-auto group-data-[collapsible=icon]:overflow-hidden", className),
		...props
	});
}
function SidebarGroup({ className, ...props }) {
	return /* @__PURE__ */ jsx("div", {
		"data-slot": "sidebar-group",
		"data-sidebar": "group",
		className: cn("relative flex w-full min-w-0 flex-col p-2", className),
		...props
	});
}
function SidebarGroupLabel({ className, asChild = false, ...props }) {
	return /* @__PURE__ */ jsx(asChild ? Slot : "div", {
		"data-slot": "sidebar-group-label",
		"data-sidebar": "group-label",
		className: cn("text-sidebar-foreground/70 ring-sidebar-ring flex h-8 shrink-0 items-center rounded-md px-2 text-xs font-medium outline-hidden transition-[margin,opacity] duration-200 ease-linear focus-visible:ring-2 [&>svg]:size-4 [&>svg]:shrink-0", "group-data-[collapsible=icon]:-mt-8 group-data-[collapsible=icon]:opacity-0", className),
		...props
	});
}
function SidebarGroupContent({ className, ...props }) {
	return /* @__PURE__ */ jsx("div", {
		"data-slot": "sidebar-group-content",
		"data-sidebar": "group-content",
		className: cn("w-full text-sm", className),
		...props
	});
}
function SidebarMenu({ className, ...props }) {
	return /* @__PURE__ */ jsx("ul", {
		"data-slot": "sidebar-menu",
		"data-sidebar": "menu",
		className: cn("flex w-full min-w-0 flex-col gap-1", className),
		...props
	});
}
function SidebarMenuItem({ className, ...props }) {
	return /* @__PURE__ */ jsx("li", {
		"data-slot": "sidebar-menu-item",
		"data-sidebar": "menu-item",
		className: cn("group/menu-item relative", className),
		...props
	});
}
var sidebarMenuButtonVariants = cva("peer/menu-button flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm outline-hidden ring-sidebar-ring transition-[width,height,padding] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-50 group-has-data-[sidebar=menu-action]/menu-item:pr-8 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-[active=true]:bg-sidebar-accent data-[active=true]:font-medium data-[active=true]:text-sidebar-accent-foreground data-[state=open]:hover:bg-sidebar-accent data-[state=open]:hover:text-sidebar-accent-foreground group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-2! [&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0", {
	variants: {
		variant: {
			default: "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
			outline: "bg-background shadow-[0_0_0_1px_hsl(var(--sidebar-border))] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground hover:shadow-[0_0_0_1px_hsl(var(--sidebar-accent))]"
		},
		size: {
			default: "h-8 text-sm",
			sm: "h-7 text-xs",
			lg: "h-12 text-sm group-data-[collapsible=icon]:p-0!"
		}
	},
	defaultVariants: {
		variant: "default",
		size: "default"
	}
});
function SidebarMenuButton({ asChild = false, isActive = false, variant = "default", size = "default", tooltip, className, ...props }) {
	const Comp = asChild ? Slot : "button";
	const { isMobile, state } = useSidebar();
	const button = /* @__PURE__ */ jsx(Comp, {
		"data-slot": "sidebar-menu-button",
		"data-sidebar": "menu-button",
		"data-size": size,
		"data-active": isActive,
		className: cn(sidebarMenuButtonVariants({
			variant,
			size
		}), className),
		...props
	});
	if (!tooltip) return button;
	if (typeof tooltip === "string") tooltip = { children: tooltip };
	return /* @__PURE__ */ jsxs(Tooltip, { children: [/* @__PURE__ */ jsx(TooltipTrigger, {
		asChild: true,
		children: button
	}), /* @__PURE__ */ jsx(TooltipContent, {
		side: "right",
		align: "center",
		hidden: state !== "collapsed" || isMobile,
		...tooltip
	})] });
}
//#endregion
//#region src/components/app-sidebar.tsx
var navItems = [
	{
		title: "Dashboard",
		icon: BarChart3,
		to: "/"
	},
	{
		title: "Portfolio",
		icon: PieChart,
		to: "/"
	},
	{
		title: "Trading",
		icon: Activity,
		to: "/"
	},
	{
		title: "Wallet",
		icon: Wallet,
		to: "/wallet"
	},
	{
		title: "Monitor",
		icon: Radar,
		to: "/monitor"
	},
	{
		title: "Settings",
		icon: Settings,
		to: "/"
	}
];
function AppSidebar() {
	const pathname = useRouterState().location.pathname;
	return /* @__PURE__ */ jsxs(Sidebar, { children: [
		/* @__PURE__ */ jsx(SidebarHeader, { children: /* @__PURE__ */ jsxs("div", {
			className: "flex items-center gap-2 px-4 py-2",
			children: [/* @__PURE__ */ jsx("div", {
				className: "flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground",
				children: /* @__PURE__ */ jsx(TrendingUp, { className: "h-4 w-4" })
			}), /* @__PURE__ */ jsxs("div", {
				className: "flex flex-col",
				children: [/* @__PURE__ */ jsx("span", {
					className: "text-sm font-semibold",
					children: "TradeHub"
				}), /* @__PURE__ */ jsx("span", {
					className: "text-xs text-muted-foreground",
					children: "Pro Trading"
				})]
			})]
		}) }),
		/* @__PURE__ */ jsx(SidebarContent, { children: /* @__PURE__ */ jsxs(SidebarGroup, { children: [/* @__PURE__ */ jsx(SidebarGroupLabel, { children: "Navigation" }), /* @__PURE__ */ jsx(SidebarGroupContent, { children: /* @__PURE__ */ jsx(SidebarMenu, { children: navItems.map((item) => /* @__PURE__ */ jsx(SidebarMenuItem, { children: /* @__PURE__ */ jsx(SidebarMenuButton, {
			asChild: true,
			isActive: item.to === "/" && pathname === "/" || item.to === "/wallet" && pathname === "/wallet" || item.to === "/monitor" && pathname === "/monitor",
			children: /* @__PURE__ */ jsxs(Link, {
				to: item.to,
				children: [/* @__PURE__ */ jsx(item.icon, { className: "h-4 w-4" }), /* @__PURE__ */ jsx("span", { children: item.title })]
			})
		}) }, item.title)) }) })] }) }),
		/* @__PURE__ */ jsx(SidebarFooter, { children: /* @__PURE__ */ jsx("div", {
			className: "p-4",
			children: /* @__PURE__ */ jsxs("div", {
				className: "flex items-center gap-3",
				children: [/* @__PURE__ */ jsx("div", { className: "h-8 w-8 rounded-full bg-gradient-to-r from-blue-500 to-purple-600" }), /* @__PURE__ */ jsxs("div", {
					className: "flex-1",
					children: [/* @__PURE__ */ jsx("p", {
						className: "text-sm font-medium",
						children: "John Trader"
					}), /* @__PURE__ */ jsx("p", {
						className: "text-xs text-muted-foreground",
						children: "Premium Account"
					})]
				})]
			})
		}) })
	] });
}
//#endregion
//#region src/components/real-time-ticker.tsx
function RealTimeTicker({ symbols }) {
	const [tickerData, setTickerData] = useState([]);
	const { prices, connected, error: wsError } = useRealTimeUpdates(symbols);
	const initializedRef = useRef(false);
	useEffect(() => {
		if (initializedRef.current) return;
		initializedRef.current = true;
		setTickerData(symbols.map((symbol) => {
			const demoQuote = unifiedMarketDataAPI.getDemoQuote(symbol);
			return {
				symbol,
				price: demoQuote.price,
				change: demoQuote.change,
				changePercent: demoQuote.changePercent,
				previousPrice: demoQuote.price
			};
		}));
		unifiedMarketDataAPI.getMultipleQuotes(symbols).then((quotes) => {
			if (quotes.length > 0) setTickerData((prev) => prev.map((item) => {
				const q = quotes.find((q) => q.symbol === item.symbol);
				return q ? {
					...item,
					price: q.price,
					change: q.change,
					changePercent: q.changePercent
				} : item;
			}));
		});
	}, []);
	useEffect(() => {
		if (Object.keys(prices).length === 0) return;
		setTickerData((prev) => prev.map((item) => {
			const update = prices[item.symbol];
			if (!update) return item;
			return {
				...item,
				previousPrice: item.price,
				price: update.price,
				change: update.price - (item.previousPrice || item.price),
				changePercent: item.previousPrice ? (update.price - item.previousPrice) / item.previousPrice * 100 : item.changePercent
			};
		}));
	}, [prices]);
	const isReconnecting = wsError === "Reconnecting...";
	return /* @__PURE__ */ jsx("div", {
		className: "bg-muted/50 border-y py-2",
		children: /* @__PURE__ */ jsxs("div", {
			className: "flex items-center gap-4 px-4",
			children: [/* @__PURE__ */ jsxs("div", {
				className: "flex items-center gap-2",
				children: [
					connected ? /* @__PURE__ */ jsx(Wifi, { className: "h-4 w-4 text-green-500" }) : isReconnecting ? /* @__PURE__ */ jsx(Loader2, { className: "h-4 w-4 text-yellow-500 animate-spin" }) : /* @__PURE__ */ jsx(WifiOff, { className: "h-4 w-4 text-yellow-500" }),
					/* @__PURE__ */ jsx("span", {
						className: "text-sm font-medium",
						children: connected ? "Live" : isReconnecting ? "Connecting..." : "Demo"
					}),
					connected && /* @__PURE__ */ jsx("span", { className: "h-2 w-2 rounded-full bg-green-500 animate-pulse" })
				]
			}), /* @__PURE__ */ jsx("div", {
				className: "flex gap-6 overflow-x-auto",
				children: tickerData.map((item) => /* @__PURE__ */ jsxs("div", {
					className: "flex items-center gap-2 whitespace-nowrap",
					children: [
						/* @__PURE__ */ jsx("span", {
							className: "font-medium",
							children: item.symbol
						}),
						/* @__PURE__ */ jsxs("span", {
							className: "text-sm",
							children: ["$", item.price.toFixed(2)]
						}),
						/* @__PURE__ */ jsxs(Badge, {
							variant: item.changePercent >= 0 ? "default" : "destructive",
							className: "text-xs",
							children: [
								item.changePercent >= 0 ? /* @__PURE__ */ jsx(ArrowUpRight, { className: "h-3 w-3 mr-1" }) : /* @__PURE__ */ jsx(ArrowDownRight, { className: "h-3 w-3 mr-1" }),
								Math.abs(item.changePercent).toFixed(2),
								"%"
							]
						})
					]
				}, item.symbol))
			})]
		})
	});
}
//#endregion
//#region src/components/api-status-indicator.tsx
function APIStatusIndicator({ isDemo, error, loading }) {
	if (loading) return /* @__PURE__ */ jsxs(Badge, {
		variant: "outline",
		className: "gap-1",
		children: [/* @__PURE__ */ jsx(Clock, { className: "h-3 w-3" }), "Loading..."]
	});
	if (error) return /* @__PURE__ */ jsxs(Badge, {
		variant: "destructive",
		className: "gap-1",
		title: error,
		children: [/* @__PURE__ */ jsx(AlertCircle, { className: "h-3 w-3" }), "API Error"]
	});
	if (isDemo) return /* @__PURE__ */ jsxs(Badge, {
		variant: "secondary",
		className: "gap-1",
		children: [/* @__PURE__ */ jsx(AlertCircle, { className: "h-3 w-3" }), "Demo Data"]
	});
	return /* @__PURE__ */ jsxs(Badge, {
		variant: "default",
		className: "gap-1",
		children: [/* @__PURE__ */ jsx(CheckCircle, { className: "h-3 w-3" }), "Live Data"]
	});
}
//#endregion
//#region src/lib/store/trade-dialog-store.ts
var _isOpen = false;
var _listeners = /* @__PURE__ */ new Set();
function emit() {
	for (const l of Array.from(_listeners)) l();
}
function openTradeDialog() {
	_isOpen = true;
	emit();
}
function closeTradeDialog() {
	_isOpen = false;
	emit();
}
function subscribe(cb) {
	_listeners.add(cb);
	return () => {
		_listeners.delete(cb);
	};
}
function getSnapshot() {
	return _isOpen;
}
function getServerSnapshot() {
	return false;
}
//#endregion
//#region src/routes/_dashboard.tsx?tsr-split=component
var tickerSymbols = [
	"AAPL",
	"GOOGL",
	"MSFT",
	"TSLA",
	"NVDA",
	"AMD",
	"INTC"
];
function useTradeDialogOpen() {
	return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
function DashboardLayout() {
	const [searchQuery, setSearchQuery] = useState("");
	const [unreadCount, setUnreadCount] = useState(0);
	const dialogOpen = useTradeDialogOpen();
	const { strategies, reload } = useWalletData();
	const { isDemo, error: portfolioError, loading: portfolioLoading } = usePortfolioData();
	const loadUnread = useCallback(async () => {
		try {
			const res = await fetch("/api/notifications?unread=true");
			if (res.ok) setUnreadCount((await res.json()).length);
		} catch {}
	}, []);
	useEffect(() => {
		loadUnread();
		const interval = setInterval(loadUnread, 3e4);
		return () => clearInterval(interval);
	}, [loadUnread]);
	const markAllRead = async () => {
		await fetch("/api/notifications", {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ markAllRead: true })
		});
		setUnreadCount(0);
		toast("All notifications marked as read");
	};
	const handleDialogClose = () => {
		closeTradeDialog();
		reload();
	};
	return /* @__PURE__ */ jsxs(SidebarProvider, { children: [
		/* @__PURE__ */ jsx(Toaster, {
			richColors: true,
			position: "top-right"
		}),
		/* @__PURE__ */ jsx(AppSidebar, {}),
		/* @__PURE__ */ jsxs("div", {
			className: "flex flex-1 flex-col",
			children: [
				/* @__PURE__ */ jsxs("header", {
					className: "flex h-16 items-center gap-4 border-b bg-background px-6",
					children: [/* @__PURE__ */ jsx(SidebarTrigger, {}), /* @__PURE__ */ jsxs("div", {
						className: "flex flex-1 items-center gap-4",
						children: [/* @__PURE__ */ jsxs("div", {
							className: "relative flex-1 max-w-md",
							children: [/* @__PURE__ */ jsx(Search, { className: "absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" }), /* @__PURE__ */ jsx(Input, {
								placeholder: "Search stocks, crypto, forex...",
								value: searchQuery,
								onChange: (e) => setSearchQuery(e.target.value),
								className: "pl-10"
							})]
						}), /* @__PURE__ */ jsxs("div", {
							className: "ml-auto flex items-center gap-2",
							children: [
								/* @__PURE__ */ jsx(APIStatusIndicator, {
									isDemo,
									error: portfolioError,
									loading: portfolioLoading
								}),
								/* @__PURE__ */ jsxs(Button, {
									variant: "outline",
									size: "icon",
									className: "relative",
									onClick: markAllRead,
									children: [/* @__PURE__ */ jsx(Bell, { className: "h-4 w-4" }), unreadCount > 0 && /* @__PURE__ */ jsx(Badge, {
										className: "absolute -top-1 -right-1 h-5 w-5 rounded-full p-0 flex items-center justify-center text-[10px]",
										children: unreadCount > 9 ? "9+" : unreadCount
									})]
								}),
								/* @__PURE__ */ jsxs(Button, {
									onClick: () => openTradeDialog(),
									children: [/* @__PURE__ */ jsx(Plus, { className: "h-4 w-4 mr-2" }), "New Trade"]
								})
							]
						})]
					})]
				}),
				/* @__PURE__ */ jsx(RealTimeTicker, { symbols: tickerSymbols }),
				/* @__PURE__ */ jsx("main", {
					className: "flex-1 overflow-auto p-6",
					children: /* @__PURE__ */ jsx(Outlet, {})
				})
			]
		}),
		/* @__PURE__ */ jsx(Dialog, {
			open: dialogOpen,
			onOpenChange: (open) => {
				if (!open) closeTradeDialog();
			},
			children: /* @__PURE__ */ jsx(AddPositionDialog, {
				strategies,
				onClose: handleDialogClose
			})
		})
	] });
}
function AddPositionDialog({ strategies, onClose }) {
	const [symbol, setSymbol] = useState("");
	const [entryPrice, setEntryPrice] = useState("");
	const [shares, setShares] = useState("");
	const [stopLoss, setStopLoss] = useState("");
	const [takeProfit, setTakeProfit] = useState("");
	const [strategyId, setStrategyId] = useState(strategies[0]?.id ?? "");
	const [saving, setSaving] = useState(false);
	const handleSubmit = async (e) => {
		e.preventDefault();
		if (!symbol || !entryPrice || !shares) return;
		setSaving(true);
		try {
			if ((await fetch("/api/assets", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					symbol: symbol.toUpperCase(),
					average_cost: parseFloat(entryPrice),
					quantity: parseInt(shares),
					stop_loss: stopLoss ? parseFloat(stopLoss) : null,
					take_profit: takeProfit ? parseFloat(takeProfit) : null,
					strategy_id: strategyId || null
				})
			})).ok) {
				toast.success(`Opened ${symbol.toUpperCase()} position`);
				onClose();
			} else toast.error("Failed to open position");
		} catch {
			toast.error("Failed to open position");
		} finally {
			setSaving(false);
		}
	};
	return /* @__PURE__ */ jsxs(DialogContent, { children: [/* @__PURE__ */ jsxs(DialogHeader, { children: [/* @__PURE__ */ jsx(DialogTitle, { children: "New Trade" }), /* @__PURE__ */ jsx(DialogDescription, { children: "Open a new trading position" })] }), /* @__PURE__ */ jsxs("form", {
		onSubmit: handleSubmit,
		className: "space-y-4",
		children: [/* @__PURE__ */ jsxs("div", {
			className: "grid grid-cols-2 gap-4",
			children: [
				/* @__PURE__ */ jsxs("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ jsx("label", {
						className: "text-sm font-medium",
						children: "Symbol"
					}), /* @__PURE__ */ jsx(Input, {
						placeholder: "AAPL",
						value: symbol,
						onChange: (e) => setSymbol(e.target.value)
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ jsx("label", {
						className: "text-sm font-medium",
						children: "Strategy"
					}), /* @__PURE__ */ jsxs(Select, {
						value: strategyId,
						onValueChange: setStrategyId,
						children: [/* @__PURE__ */ jsx(SelectTrigger, { children: /* @__PURE__ */ jsx(SelectValue, {}) }), /* @__PURE__ */ jsx(SelectContent, { children: strategies.map((s) => /* @__PURE__ */ jsx(SelectItem, {
							value: s.id,
							children: s.name
						}, s.id)) })]
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ jsx("label", {
						className: "text-sm font-medium",
						children: "Entry Price"
					}), /* @__PURE__ */ jsx(Input, {
						type: "number",
						step: "0.01",
						placeholder: "150.00",
						value: entryPrice,
						onChange: (e) => setEntryPrice(e.target.value)
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ jsx("label", {
						className: "text-sm font-medium",
						children: "Shares"
					}), /* @__PURE__ */ jsx(Input, {
						type: "number",
						placeholder: "100",
						value: shares,
						onChange: (e) => setShares(e.target.value)
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ jsx("label", {
						className: "text-sm font-medium",
						children: "Stop Loss"
					}), /* @__PURE__ */ jsx(Input, {
						type: "number",
						step: "0.01",
						placeholder: "Optional",
						value: stopLoss,
						onChange: (e) => setStopLoss(e.target.value)
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ jsx("label", {
						className: "text-sm font-medium",
						children: "Take Profit"
					}), /* @__PURE__ */ jsx(Input, {
						type: "number",
						step: "0.01",
						placeholder: "Optional",
						value: takeProfit,
						onChange: (e) => setTakeProfit(e.target.value)
					})]
				})
			]
		}), /* @__PURE__ */ jsxs(DialogFooter, { children: [/* @__PURE__ */ jsx(Button, {
			type: "button",
			variant: "outline",
			onClick: onClose,
			children: "Cancel"
		}), /* @__PURE__ */ jsx(Button, {
			type: "submit",
			disabled: saving,
			children: "Open Position"
		})] })]
	})] });
}
//#endregion
export { DashboardLayout as component };
