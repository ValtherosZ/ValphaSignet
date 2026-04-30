//#region \0tanstack-start-manifest:v
var tsrStartManifest = () => ({
	routes: {
		__root__: {
			filePath: "/home/napat_singhanetnapat_singhanet/v0-trading-view-dashboard/src/routes/__root.tsx",
			children: [
				"/_dashboard",
				"/api/alert-rules",
				"/api/assets",
				"/api/fundamentals",
				"/api/health-score",
				"/api/notifications",
				"/api/price-history",
				"/api/quotes"
			],
			assets: [{
				tag: "link",
				attrs: {
					rel: "stylesheet",
					href: "/assets/index-C6_31yMM.css",
					type: "text/css"
				}
			}],
			preloads: ["/assets/index-BFubUsVQ.js", "/assets/jsx-runtime-m7G7yzlP.js"]
		},
		"/_dashboard": {
			filePath: "/home/napat_singhanetnapat_singhanet/v0-trading-view-dashboard/src/routes/_dashboard.tsx",
			children: [
				"/_dashboard/monitor",
				"/_dashboard/wallet",
				"/_dashboard/"
			],
			assets: [],
			preloads: [
				"/assets/_dashboard-PrwzimAP.js",
				"/assets/select-BH1o-U9T.js",
				"/assets/badge-r-cyqfnF.js",
				"/assets/skeleton-C3NAqhFn.js",
				"/assets/use-market-data-BQt4eHE-.js",
				"/assets/chart-column-CbSh6Vqa.js",
				"/assets/use-wallet-data-B8-TFr4t.js"
			]
		},
		"/_dashboard/monitor": {
			filePath: "/home/napat_singhanetnapat_singhanet/v0-trading-view-dashboard/src/routes/_dashboard/monitor.tsx",
			children: void 0,
			assets: [],
			preloads: ["/assets/monitor-Cu1YmqnM.js", "/assets/card-z42GMX1g.js"]
		},
		"/_dashboard/wallet": {
			filePath: "/home/napat_singhanetnapat_singhanet/v0-trading-view-dashboard/src/routes/_dashboard/wallet.tsx",
			children: void 0,
			assets: [],
			preloads: [
				"/assets/wallet-C-SQ-VNw.js",
				"/assets/table-DFGCdNfk.js",
				"/assets/card-z42GMX1g.js"
			]
		},
		"/_dashboard/": {
			filePath: "/home/napat_singhanetnapat_singhanet/v0-trading-view-dashboard/src/routes/_dashboard/index.tsx",
			children: void 0,
			assets: void 0,
			preloads: [
				"/assets/_dashboard-B1tEsBWG.js",
				"/assets/table-DFGCdNfk.js",
				"/assets/card-z42GMX1g.js"
			]
		}
	},
	clientEntry: "/assets/index-BFubUsVQ.js"
});
//#endregion
export { tsrStartManifest };
