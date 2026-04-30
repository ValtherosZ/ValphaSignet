import { t as Badge } from "./badge-KG4lyNb8.js";
import { t as Skeleton } from "./skeleton-tMMGbBOd.js";
import { t as usePortfolioData } from "./use-market-data-ffBtppuJ.js";
import { a as CardTitle, i as CardHeader, n as CardContent, r as CardDescription, t as Card } from "./card-B7WwV1ru.js";
import { a as TableHeader, i as TableHead, n as TableBody, o as TableRow, r as TableCell, t as Table } from "./table-BUMsvkKG.js";
import { useEffect, useRef } from "react";
import { jsx, jsxs } from "react/jsx-runtime";
import { Activity, ArrowDownRight, ArrowUpRight, DollarSign, TrendingUp, Wallet } from "lucide-react";
//#region src/components/trading-view-widget.tsx
function TradingViewWidget() {
	const containerRef = useRef(null);
	useEffect(() => {
		if (containerRef.current) {
			containerRef.current.innerHTML = "";
			const script = document.createElement("script");
			script.src = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
			script.type = "text/javascript";
			script.async = true;
			script.innerHTML = JSON.stringify({
				autosize: true,
				symbol: "NASDAQ:AAPL",
				interval: "D",
				timezone: "Etc/UTC",
				theme: "light",
				style: "1",
				locale: "en",
				enable_publishing: false,
				allow_symbol_change: true,
				calendar: false,
				support_host: "https://www.tradingview.com"
			});
			containerRef.current.appendChild(script);
		}
	}, []);
	return /* @__PURE__ */ jsxs("div", {
		className: "tradingview-widget-container",
		style: {
			height: "400px",
			width: "100%"
		},
		children: [/* @__PURE__ */ jsx("div", {
			ref: containerRef,
			style: {
				height: "calc(100% - 32px)",
				width: "100%"
			}
		}), /* @__PURE__ */ jsx("div", {
			className: "tradingview-widget-copyright",
			children: /* @__PURE__ */ jsx("a", {
				href: "https://www.tradingview.com/",
				rel: "noreferrer noopener nofollow",
				target: "_blank",
				children: /* @__PURE__ */ jsx("span", {
					className: "blue-text",
					children: "Track all markets on TradingView"
				})
			})
		})]
	});
}
//#endregion
//#region src/routes/_dashboard/index.tsx?tsr-split=component
var recentTrades = [
	{
		symbol: "NVDA",
		type: "BUY",
		shares: 10,
		price: 875.28,
		time: "10:30 AM",
		status: "Completed"
	},
	{
		symbol: "AMD",
		type: "SELL",
		shares: 25,
		price: 142.67,
		time: "09:45 AM",
		status: "Completed"
	},
	{
		symbol: "INTC",
		type: "BUY",
		shares: 50,
		price: 43.21,
		time: "09:15 AM",
		status: "Pending"
	}
];
function DashboardPage() {
	const { holdings, totalValue, totalChange, totalChangePercent, loading: portfolioLoading } = usePortfolioData();
	return /* @__PURE__ */ jsxs("div", {
		className: "space-y-6",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "grid gap-4 md:grid-cols-2 lg:grid-cols-4",
				children: [
					/* @__PURE__ */ jsxs(Card, { children: [/* @__PURE__ */ jsxs(CardHeader, {
						className: "flex flex-row items-center justify-between space-y-0 pb-2",
						children: [/* @__PURE__ */ jsx(CardTitle, {
							className: "text-sm font-medium",
							children: "Total Portfolio"
						}), /* @__PURE__ */ jsx(DollarSign, { className: "h-4 w-4 text-muted-foreground" })]
					}), /* @__PURE__ */ jsxs(CardContent, { children: [portfolioLoading ? /* @__PURE__ */ jsx(Skeleton, { className: "h-8 w-32" }) : /* @__PURE__ */ jsxs("div", {
						className: "text-2xl font-bold",
						children: ["$", totalValue.toLocaleString()]
					}), /* @__PURE__ */ jsx("p", {
						className: "text-xs text-muted-foreground",
						children: /* @__PURE__ */ jsxs("span", {
							className: `flex items-center ${totalChange >= 0 ? "text-green-600" : "text-red-600"}`,
							children: [
								totalChange >= 0 ? /* @__PURE__ */ jsx(ArrowUpRight, { className: "h-3 w-3 mr-1" }) : /* @__PURE__ */ jsx(ArrowDownRight, { className: "h-3 w-3 mr-1" }),
								totalChangePercent >= 0 ? "+" : "",
								totalChangePercent.toFixed(2),
								"% today"
							]
						})
					})] })] }),
					/* @__PURE__ */ jsxs(Card, { children: [/* @__PURE__ */ jsxs(CardHeader, {
						className: "flex flex-row items-center justify-between space-y-0 pb-2",
						children: [/* @__PURE__ */ jsx(CardTitle, {
							className: "text-sm font-medium",
							children: "Day's Gain/Loss"
						}), /* @__PURE__ */ jsx(TrendingUp, { className: "h-4 w-4 text-muted-foreground" })]
					}), /* @__PURE__ */ jsxs(CardContent, { children: [portfolioLoading ? /* @__PURE__ */ jsx(Skeleton, { className: "h-8 w-24" }) : /* @__PURE__ */ jsxs("div", {
						className: `text-2xl font-bold ${totalChange >= 0 ? "text-green-600" : "text-red-600"}`,
						children: [
							totalChange >= 0 ? "+" : "",
							"$",
							totalChange.toFixed(2)
						]
					}), /* @__PURE__ */ jsx("p", {
						className: "text-xs text-muted-foreground",
						children: /* @__PURE__ */ jsxs("span", {
							className: totalChange >= 0 ? "text-green-600" : "text-red-600",
							children: [
								totalChangePercent >= 0 ? "+" : "",
								totalChangePercent.toFixed(2),
								"%"
							]
						})
					})] })] }),
					/* @__PURE__ */ jsxs(Card, { children: [/* @__PURE__ */ jsxs(CardHeader, {
						className: "flex flex-row items-center justify-between space-y-0 pb-2",
						children: [/* @__PURE__ */ jsx(CardTitle, {
							className: "text-sm font-medium",
							children: "Buying Power"
						}), /* @__PURE__ */ jsx(Wallet, { className: "h-4 w-4 text-muted-foreground" })]
					}), /* @__PURE__ */ jsxs(CardContent, { children: [/* @__PURE__ */ jsx("div", {
						className: "text-2xl font-bold",
						children: "$12,450.00"
					}), /* @__PURE__ */ jsx("p", {
						className: "text-xs text-muted-foreground",
						children: "Available to trade"
					})] })] }),
					/* @__PURE__ */ jsxs(Card, { children: [/* @__PURE__ */ jsxs(CardHeader, {
						className: "flex flex-row items-center justify-between space-y-0 pb-2",
						children: [/* @__PURE__ */ jsx(CardTitle, {
							className: "text-sm font-medium",
							children: "Active Positions"
						}), /* @__PURE__ */ jsx(Activity, { className: "h-4 w-4 text-muted-foreground" })]
					}), /* @__PURE__ */ jsxs(CardContent, { children: [/* @__PURE__ */ jsx("div", {
						className: "text-2xl font-bold",
						children: holdings.length
					}), /* @__PURE__ */ jsxs("p", {
						className: "text-xs text-muted-foreground",
						children: [holdings.filter((h) => h.change > 0).length, " profitable positions"]
					})] })] })
				]
			}),
			/* @__PURE__ */ jsxs(Card, { children: [/* @__PURE__ */ jsxs(CardHeader, { children: [/* @__PURE__ */ jsx(CardTitle, { children: "Market Chart" }), /* @__PURE__ */ jsx(CardDescription, { children: "Real-time market data powered by TradingView" })] }), /* @__PURE__ */ jsx(CardContent, { children: /* @__PURE__ */ jsx(TradingViewWidget, {}) })] }),
			/* @__PURE__ */ jsxs("div", {
				className: "grid gap-6 lg:grid-cols-2",
				children: [/* @__PURE__ */ jsxs(Card, { children: [/* @__PURE__ */ jsxs(CardHeader, { children: [/* @__PURE__ */ jsx(CardTitle, { children: "Portfolio Holdings" }), /* @__PURE__ */ jsx(CardDescription, { children: "Your current stock positions" })] }), /* @__PURE__ */ jsx(CardContent, { children: /* @__PURE__ */ jsxs(Table, { children: [/* @__PURE__ */ jsx(TableHeader, { children: /* @__PURE__ */ jsxs(TableRow, { children: [
					/* @__PURE__ */ jsx(TableHead, { children: "Symbol" }),
					/* @__PURE__ */ jsx(TableHead, { children: "Shares" }),
					/* @__PURE__ */ jsx(TableHead, { children: "Price" }),
					/* @__PURE__ */ jsx(TableHead, { children: "Change" }),
					/* @__PURE__ */ jsx(TableHead, {
						className: "text-right",
						children: "Value"
					})
				] }) }), /* @__PURE__ */ jsx(TableBody, { children: portfolioLoading ? Array.from({ length: 4 }).map((_, i) => /* @__PURE__ */ jsx(TableRow, { children: Array.from({ length: 5 }).map((_, j) => /* @__PURE__ */ jsx(TableCell, { children: /* @__PURE__ */ jsx(Skeleton, { className: `h-4 w-${[
					20,
					12,
					16,
					20,
					24
				][j]}` }) }, j)) }, i)) : holdings.map((stock) => /* @__PURE__ */ jsxs(TableRow, { children: [
					/* @__PURE__ */ jsx(TableCell, { children: /* @__PURE__ */ jsxs("div", { children: [/* @__PURE__ */ jsx("div", {
						className: "font-medium",
						children: stock.symbol
					}), /* @__PURE__ */ jsx("div", {
						className: "text-sm text-muted-foreground",
						children: stock.name
					})] }) }),
					/* @__PURE__ */ jsx(TableCell, { children: stock.shares }),
					/* @__PURE__ */ jsxs(TableCell, { children: ["$", stock.price.toFixed(2)] }),
					/* @__PURE__ */ jsx(TableCell, { children: /* @__PURE__ */ jsxs("div", {
						className: `flex items-center ${stock.change >= 0 ? "text-green-600" : "text-red-600"}`,
						children: [
							stock.change >= 0 ? /* @__PURE__ */ jsx(ArrowUpRight, { className: "h-3 w-3 mr-1" }) : /* @__PURE__ */ jsx(ArrowDownRight, { className: "h-3 w-3 mr-1" }),
							"$",
							Math.abs(stock.change).toFixed(2),
							" (",
							stock.changePercent.toFixed(2),
							"%)"
						]
					}) }),
					/* @__PURE__ */ jsxs(TableCell, {
						className: "text-right font-medium",
						children: ["$", stock.value.toLocaleString()]
					})
				] }, stock.symbol)) })] }) })] }), /* @__PURE__ */ jsxs(Card, { children: [/* @__PURE__ */ jsxs(CardHeader, { children: [/* @__PURE__ */ jsx(CardTitle, { children: "Recent Trades" }), /* @__PURE__ */ jsx(CardDescription, { children: "Your latest trading activity" })] }), /* @__PURE__ */ jsx(CardContent, { children: /* @__PURE__ */ jsx("div", {
					className: "space-y-4",
					children: recentTrades.map((trade, index) => /* @__PURE__ */ jsxs("div", {
						className: "flex items-center justify-between p-3 border rounded-lg",
						children: [/* @__PURE__ */ jsxs("div", {
							className: "flex items-center gap-3",
							children: [/* @__PURE__ */ jsx(Badge, {
								variant: trade.type === "BUY" ? "default" : "secondary",
								children: trade.type
							}), /* @__PURE__ */ jsxs("div", { children: [/* @__PURE__ */ jsx("div", {
								className: "font-medium",
								children: trade.symbol
							}), /* @__PURE__ */ jsxs("div", {
								className: "text-sm text-muted-foreground",
								children: [
									trade.shares,
									" shares @ $",
									trade.price
								]
							})] })]
						}), /* @__PURE__ */ jsxs("div", {
							className: "text-right",
							children: [/* @__PURE__ */ jsx("div", {
								className: "text-sm font-medium",
								children: trade.time
							}), /* @__PURE__ */ jsx(Badge, {
								variant: trade.status === "Completed" ? "default" : "outline",
								children: trade.status
							})]
						})]
					}, index))
				}) })] })]
			})
		]
	});
}
//#endregion
export { DashboardPage as component };
