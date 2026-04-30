import { HeadContent, Outlet, Scripts, createFileRoute, createRootRoute, createRouter, lazyRouteComponent } from "@tanstack/react-router";
import { jsx, jsxs } from "react/jsx-runtime";
//#region src/routes/globals.css?url
var globals_default = "/assets/globals-Ci851i7b.css";
//#endregion
//#region src/routes/__root.tsx
var Route$11 = createRootRoute({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1"
			},
			{ title: "TradeHub - Pro Trading Dashboard" },
			{
				name: "description",
				content: "Real-time trading dashboard"
			}
		],
		links: [{
			rel: "stylesheet",
			href: globals_default
		}]
	}),
	component: RootComponent
});
function RootComponent() {
	return /* @__PURE__ */ jsx(RootDocument, { children: /* @__PURE__ */ jsx(Outlet, {}) });
}
function RootDocument({ children }) {
	return /* @__PURE__ */ jsxs("html", {
		lang: "en",
		children: [/* @__PURE__ */ jsx("head", { children: /* @__PURE__ */ jsx(HeadContent, {}) }), /* @__PURE__ */ jsxs("body", {
			className: "font-sans",
			children: [children, /* @__PURE__ */ jsx(Scripts, {})]
		})]
	});
}
//#endregion
//#region src/routes/_dashboard.tsx
var $$splitComponentImporter$3 = () => import("./_dashboard-DotYGL-D.js");
var Route$10 = createFileRoute("/_dashboard")({ component: lazyRouteComponent($$splitComponentImporter$3, "component") });
//#endregion
//#region src/routes/_dashboard/index.tsx
var $$splitComponentImporter$2 = () => import("./_dashboard-Boca7aHa.js");
var Route$9 = createFileRoute("/_dashboard/")({ component: lazyRouteComponent($$splitComponentImporter$2, "component") });
//#endregion
//#region src/routes/api/quotes.ts
var Route$8 = createFileRoute("/api/quotes")({ server: { handlers: { GET: async ({ request }) => {
	const { searchParams } = new URL(request.url);
	const symbols = searchParams.get("symbols")?.split(",").filter(Boolean) || [];
	const FINNHUB_KEY = process.env.FINNHUB_API_KEY || "demo";
	if (FINNHUB_KEY === "demo" || symbols.length === 0) return Response.json({});
	const results = {};
	await Promise.allSettled(symbols.map(async (symbol) => {
		try {
			const res = await fetch(`https://finnhub.io/api/v1/quote?symbol=${symbol}&token=${FINNHUB_KEY}`);
			if (res.ok) {
				const d = await res.json();
				if (d.c) results[symbol] = {
					symbol,
					price: d.c,
					change: d.d,
					changePercent: d.dp,
					high: d.h,
					low: d.l,
					open: d.o,
					previousClose: d.pc
				};
			}
		} catch {}
	}));
	return Response.json(results);
} } } });
//#endregion
//#region src/routes/api/price-history.ts
var Route$7 = createFileRoute("/api/price-history")({ server: { handlers: { GET: async ({ request }) => {
	const { searchParams } = new URL(request.url);
	const symbol = searchParams.get("symbol");
	const hours = parseInt(searchParams.get("hours") || "24") || 24;
	const multi = searchParams.get("symbols")?.split(",").filter(Boolean) || [];
	if (multi.length > 0) {
		const { getMultiSparklines } = await import("./market-data-CDMxTrvg.js");
		const map = await getMultiSparklines(multi, hours);
		const result = {};
		map.forEach((v, k) => {
			result[k] = v;
		});
		return Response.json(result);
	}
	if (!symbol) return Response.json({ error: "symbol or symbols required" }, { status: 400 });
	const { getSparkline } = await import("./market-data-CDMxTrvg.js");
	const data = await getSparkline(symbol, hours);
	return Response.json(data);
} } } });
//#endregion
//#region src/routes/api/notifications.ts
var Route$6 = createFileRoute("/api/notifications")({ server: { handlers: {
	GET: async ({ request }) => {
		const { searchParams } = new URL(request.url);
		const unreadOnly = searchParams.get("unread") === "true";
		const { getUnreadNotifications, getAllNotifications } = await import("./alert-rules-C9pF6RW4.js");
		const data = unreadOnly ? await getUnreadNotifications() : await getAllNotifications();
		return Response.json(data);
	},
	PUT: async ({ request }) => {
		const body = await request.json();
		if (body.markAllRead) {
			const { markAllNotificationsRead } = await import("./alert-rules-C9pF6RW4.js");
			await markAllNotificationsRead();
			return Response.json({ ok: true });
		}
		if (body.id) {
			const { markNotificationRead } = await import("./alert-rules-C9pF6RW4.js");
			await markNotificationRead(body.id);
			return Response.json({ ok: true });
		}
		return Response.json({ error: "id or markAllRead required" }, { status: 400 });
	}
} } });
//#endregion
//#region src/routes/api/health-score.ts
var Route$5 = createFileRoute("/api/health-score")({ server: { handlers: { GET: async () => {
	const { getLatestFundamentals } = await import("./market-data-CDMxTrvg.js");
	const { getMultiSparklines } = await import("./market-data-CDMxTrvg.js");
	const { getActiveAssets } = await import("./assets-DCloIbWr.js");
	const { calculatePortfolioHealth } = await import("./health-score-C3LQF9Rc.js");
	const symbols = (await getActiveAssets()).map((a) => a.symbol);
	const [fundamentalsMap, priceHistoriesMap] = await Promise.all([getLatestFundamentals(symbols), getMultiSparklines(symbols, 72)]);
	const health = calculatePortfolioHealth(fundamentalsMap, priceHistoriesMap);
	return Response.json(health);
} } } });
//#endregion
//#region src/routes/api/fundamentals.ts
var Route$4 = createFileRoute("/api/fundamentals")({ server: { handlers: { GET: async ({ request }) => {
	const { searchParams } = new URL(request.url);
	const symbols = searchParams.get("symbols")?.split(",").filter(Boolean) || [];
	const { getLatestFundamentals } = await import("./market-data-CDMxTrvg.js");
	const map = await getLatestFundamentals(symbols);
	const result = {};
	map.forEach((v, k) => {
		result[k] = v;
	});
	return Response.json(result);
} } } });
//#endregion
//#region src/routes/api/assets.ts
var Route$3 = createFileRoute("/api/assets")({ server: { handlers: {
	GET: async () => {
		const { getActiveAssets, getClosedTrades, getStrategies, getWalletSettings } = await import("./assets-DCloIbWr.js");
		const [positions, closedTrades, strategies, wallet] = await Promise.all([
			getActiveAssets().catch(() => []),
			getClosedTrades().catch(() => []),
			getStrategies().catch(() => []),
			getWalletSettings().catch(() => null)
		]);
		return Response.json({
			positions,
			closedTrades,
			strategies,
			cash: wallet?.cash_balance ?? 5e4
		});
	},
	POST: async ({ request }) => {
		const body = await request.json();
		if (body.action === "close") {
			const { closeAsset } = await import("./assets-DCloIbWr.js");
			const trade = await closeAsset(body.id, body.exitPrice);
			return Response.json(trade);
		}
		if (body.action === "update") {
			const { updateAsset } = await import("./assets-DCloIbWr.js");
			const updated = await updateAsset(body.id, body.updates);
			return Response.json(updated);
		}
		if (body.action === "createStrategy") {
			const { addStrategy } = await import("./assets-DCloIbWr.js");
			const strategy = await addStrategy({
				name: body.name,
				description: body.description,
				color: body.color
			});
			return Response.json(strategy);
		}
		const { addAsset, updateCashBalance } = await import("./assets-DCloIbWr.js");
		await updateCashBalance(-(body.average_cost * body.quantity));
		const asset = await addAsset(body);
		return Response.json(asset);
	}
} } });
//#endregion
//#region src/routes/api/alert-rules.ts
var Route$2 = createFileRoute("/api/alert-rules")({ server: { handlers: {
	GET: async () => {
		const { getAllAlertRules } = await import("./alert-rules-C9pF6RW4.js");
		const rules = await getAllAlertRules();
		return Response.json(rules);
	},
	POST: async ({ request }) => {
		const body = await request.json();
		const { createAlertRule } = await import("./alert-rules-C9pF6RW4.js");
		const rule = await createAlertRule(body);
		return Response.json(rule);
	},
	PUT: async ({ request }) => {
		const body = await request.json();
		const { updateAlertRule } = await import("./alert-rules-C9pF6RW4.js");
		const rule = await updateAlertRule(body.id, body.updates);
		return Response.json(rule);
	},
	DELETE: async ({ request }) => {
		const { searchParams } = new URL(request.url);
		const id = searchParams.get("id");
		if (!id) return Response.json({ error: "id required" }, { status: 400 });
		const { deleteAlertRule } = await import("./alert-rules-C9pF6RW4.js");
		await deleteAlertRule(id);
		return Response.json({ ok: true });
	}
} } });
//#endregion
//#region src/routes/_dashboard/wallet.tsx
var $$splitComponentImporter$1 = () => import("./wallet-Ba8VBjpM.js");
var Route$1 = createFileRoute("/_dashboard/wallet")({ component: lazyRouteComponent($$splitComponentImporter$1, "component") });
//#endregion
//#region src/routes/_dashboard/monitor.tsx
var $$splitComponentImporter = () => import("./monitor-DSTluQAw.js");
var Route = createFileRoute("/_dashboard/monitor")({ component: lazyRouteComponent($$splitComponentImporter, "component") });
//#endregion
//#region src/routeTree.gen.ts
var DashboardRoute = Route$10.update({
	id: "/_dashboard",
	getParentRoute: () => Route$11
});
var DashboardIndexRoute = Route$9.update({
	id: "/",
	path: "/",
	getParentRoute: () => DashboardRoute
});
var ApiQuotesRoute = Route$8.update({
	id: "/api/quotes",
	path: "/api/quotes",
	getParentRoute: () => Route$11
});
var ApiPriceHistoryRoute = Route$7.update({
	id: "/api/price-history",
	path: "/api/price-history",
	getParentRoute: () => Route$11
});
var ApiNotificationsRoute = Route$6.update({
	id: "/api/notifications",
	path: "/api/notifications",
	getParentRoute: () => Route$11
});
var ApiHealthScoreRoute = Route$5.update({
	id: "/api/health-score",
	path: "/api/health-score",
	getParentRoute: () => Route$11
});
var ApiFundamentalsRoute = Route$4.update({
	id: "/api/fundamentals",
	path: "/api/fundamentals",
	getParentRoute: () => Route$11
});
var ApiAssetsRoute = Route$3.update({
	id: "/api/assets",
	path: "/api/assets",
	getParentRoute: () => Route$11
});
var ApiAlertRulesRoute = Route$2.update({
	id: "/api/alert-rules",
	path: "/api/alert-rules",
	getParentRoute: () => Route$11
});
var DashboardWalletRoute = Route$1.update({
	id: "/wallet",
	path: "/wallet",
	getParentRoute: () => DashboardRoute
});
var DashboardRouteChildren = {
	DashboardMonitorRoute: Route.update({
		id: "/monitor",
		path: "/monitor",
		getParentRoute: () => DashboardRoute
	}),
	DashboardWalletRoute,
	DashboardIndexRoute
};
var rootRouteChildren = {
	DashboardRoute: DashboardRoute._addFileChildren(DashboardRouteChildren),
	ApiAlertRulesRoute,
	ApiAssetsRoute,
	ApiFundamentalsRoute,
	ApiHealthScoreRoute,
	ApiNotificationsRoute,
	ApiPriceHistoryRoute,
	ApiQuotesRoute
};
var routeTree = Route$11._addFileChildren(rootRouteChildren)._addFileTypes();
//#endregion
//#region src/router.tsx
function getRouter() {
	return createRouter({
		routeTree,
		scrollRestoration: true
	});
}
//#endregion
export { getRouter };
