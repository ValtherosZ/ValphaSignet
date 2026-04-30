import { t as Badge } from "./badge-KG4lyNb8.js";
import { a as SelectValue, c as DialogDescription, d as DialogTitle, f as DialogTrigger, i as SelectTrigger, l as DialogFooter, m as Button, n as SelectContent, o as Dialog, p as Input, r as SelectItem, s as DialogContent, t as Select, u as DialogHeader } from "./select-ukz4v5Oe.js";
import { t as Skeleton } from "./skeleton-tMMGbBOd.js";
import { a as CardTitle, i as CardHeader, n as CardContent, r as CardDescription, t as Card } from "./card-B7WwV1ru.js";
import { useCallback, useEffect, useState } from "react";
import { jsx, jsxs } from "react/jsx-runtime";
import { Activity, BarChart3, Bell, BellOff, Plus, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { Line, LineChart, ResponsiveContainer, YAxis } from "recharts";
//#region src/components/monitoring/health-badge.tsx
var config = {
	healthy: {
		bg: "bg-green-100 dark:bg-green-900/30",
		text: "text-green-700 dark:text-green-400",
		label: "Healthy"
	},
	warning: {
		bg: "bg-yellow-100 dark:bg-yellow-900/30",
		text: "text-yellow-700 dark:text-yellow-400",
		label: "Warning"
	},
	danger: {
		bg: "bg-red-100 dark:bg-red-900/30",
		text: "text-red-700 dark:text-red-400",
		label: "Danger"
	}
};
function statusForScore(score) {
	if (score === null) return "warning";
	if (score >= 70) return "healthy";
	if (score >= 40) return "warning";
	return "danger";
}
function HealthBadge({ score }) {
	const status = statusForScore(score);
	const c = config[status];
	return /* @__PURE__ */ jsxs("span", {
		className: `inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${c.bg} ${c.text}`,
		children: [/* @__PURE__ */ jsx("span", { className: `h-1.5 w-1.5 rounded-full ${status === "healthy" ? "bg-green-500" : status === "warning" ? "bg-yellow-500" : "bg-red-500"}` }), score !== null ? score : "--"]
	});
}
//#endregion
//#region src/components/monitoring/sparkline-chart.tsx
function SparklineChart({ data, color, height = 40 }) {
	if (data.length < 2) return /* @__PURE__ */ jsx("div", {
		className: "flex items-center justify-center text-xs text-muted-foreground",
		style: { height },
		children: "No data"
	});
	return /* @__PURE__ */ jsx(ResponsiveContainer, {
		width: "100%",
		height,
		children: /* @__PURE__ */ jsxs(LineChart, {
			data: data.map((price, i) => ({
				i,
				price
			})),
			children: [/* @__PURE__ */ jsx(YAxis, {
				domain: ["dataMin", "dataMax"],
				hide: true
			}), /* @__PURE__ */ jsx(Line, {
				type: "monotone",
				dataKey: "price",
				stroke: color || (data[data.length - 1] >= data[0] ? "#22c55e" : "#ef4444"),
				strokeWidth: 1.5,
				dot: false,
				isAnimationActive: false
			})]
		})
	});
}
//#endregion
//#region src/components/monitoring/asset-card.tsx
function AssetCard({ symbol, name, price, entryPrice, quantity, healthScore, peRatio, rsi, marketCap, dividendYield, sparklineData, strategy }) {
	const pnl = entryPrice && quantity ? (price - entryPrice) * quantity : null;
	const pnlPct = entryPrice ? (price - entryPrice) / entryPrice * 100 : null;
	const status = statusForScore(healthScore);
	return /* @__PURE__ */ jsxs(Card, {
		className: "overflow-hidden",
		children: [/* @__PURE__ */ jsx("div", { className: `h-1 ${status === "healthy" ? "bg-green-500" : status === "warning" ? "bg-yellow-500" : "bg-red-500"}` }), /* @__PURE__ */ jsxs(CardContent, {
			className: "p-4 space-y-3",
			children: [
				/* @__PURE__ */ jsxs("div", {
					className: "flex items-start justify-between",
					children: [/* @__PURE__ */ jsxs("div", { children: [
						/* @__PURE__ */ jsxs("div", {
							className: "flex items-center gap-2",
							children: [/* @__PURE__ */ jsx("span", {
								className: "font-bold text-lg",
								children: symbol
							}), /* @__PURE__ */ jsx(HealthBadge, { score: healthScore })]
						}),
						name && /* @__PURE__ */ jsx("p", {
							className: "text-xs text-muted-foreground",
							children: name
						}),
						strategy && /* @__PURE__ */ jsxs(Badge, {
							variant: "outline",
							className: "mt-1 text-xs gap-1",
							children: [/* @__PURE__ */ jsx("span", { className: `h-2 w-2 rounded-full ${strategy.color}` }), strategy.name]
						})
					] }), /* @__PURE__ */ jsxs("div", {
						className: "text-right",
						children: [/* @__PURE__ */ jsxs("div", {
							className: "font-bold",
							children: ["$", price.toFixed(2)]
						}), pnl !== null && pnlPct !== null && /* @__PURE__ */ jsxs("div", {
							className: `text-xs flex items-center justify-end ${pnl >= 0 ? "text-green-600" : "text-red-600"}`,
							children: [
								pnl >= 0 ? /* @__PURE__ */ jsx(TrendingUp, { className: "h-3 w-3 mr-0.5" }) : /* @__PURE__ */ jsx(TrendingDown, { className: "h-3 w-3 mr-0.5" }),
								"$",
								Math.abs(pnl).toFixed(2),
								" (",
								pnlPct >= 0 ? "+" : "",
								pnlPct.toFixed(1),
								"%)"
							]
						})]
					})]
				}),
				/* @__PURE__ */ jsx(SparklineChart, { data: sparklineData }),
				/* @__PURE__ */ jsxs("div", {
					className: "grid grid-cols-2 gap-x-4 gap-y-1 text-xs",
					children: [
						peRatio !== null && /* @__PURE__ */ jsxs("div", {
							className: "flex items-center gap-1 text-muted-foreground",
							children: [
								/* @__PURE__ */ jsx(BarChart3, { className: "h-3 w-3" }),
								"P/E: ",
								/* @__PURE__ */ jsx("span", {
									className: "text-foreground font-medium",
									children: peRatio.toFixed(1)
								})
							]
						}),
						rsi !== null && /* @__PURE__ */ jsxs("div", {
							className: "flex items-center gap-1 text-muted-foreground",
							children: [
								/* @__PURE__ */ jsx(Activity, { className: "h-3 w-3" }),
								"RSI: ",
								/* @__PURE__ */ jsx("span", {
									className: `font-medium ${rsi < 30 ? "text-green-600" : rsi > 70 ? "text-red-600" : ""}`,
									children: rsi.toFixed(0)
								})
							]
						}),
						marketCap !== null && /* @__PURE__ */ jsxs("div", {
							className: "text-muted-foreground",
							children: ["MCap: ", /* @__PURE__ */ jsxs("span", {
								className: "text-foreground font-medium",
								children: ["$", formatLargeNumber(marketCap)]
							})]
						}),
						dividendYield !== null && dividendYield > 0 && /* @__PURE__ */ jsxs("div", {
							className: "text-muted-foreground",
							children: ["Div: ", /* @__PURE__ */ jsxs("span", {
								className: "text-foreground font-medium",
								children: [(dividendYield * 100).toFixed(2), "%"]
							})]
						})
					]
				})
			]
		})]
	});
}
function formatLargeNumber(n) {
	if (n >= 0xe8d4a51000) return (n / 0xe8d4a51000).toFixed(1) + "T";
	if (n >= 1e9) return (n / 1e9).toFixed(1) + "B";
	if (n >= 1e6) return (n / 1e6).toFixed(1) + "M";
	return n.toLocaleString();
}
//#endregion
//#region src/components/monitoring/monitoring-wall.tsx
function MonitoringWall() {
	const [assets, setAssets] = useState([]);
	const [fundamentals, setFundamentals] = useState(/* @__PURE__ */ new Map());
	const [sparklines, setSparklines] = useState(/* @__PURE__ */ new Map());
	const [strategies, setStrategies] = useState({});
	const [loading, setLoading] = useState(true);
	const [healthBreakdown, setHealthBreakdown] = useState(null);
	const loadData = useCallback(async () => {
		try {
			const [assetsRes, healthRes] = await Promise.all([fetch("/api/assets"), fetch("/api/health-score").catch(() => null)]);
			const assetsData = await assetsRes.json();
			setAssets(assetsData.positions || []);
			const stratMap = {};
			for (const s of assetsData.strategies || []) stratMap[s.id] = {
				name: s.name,
				color: s.color
			};
			setStrategies(stratMap);
			if (healthRes?.ok) {
				const health = await healthRes.json();
				setHealthBreakdown({
					total: health.total,
					volatility: typeof health.volatility === "object" ? health.volatility.score : health.volatility,
					valuation: typeof health.valuation === "object" ? health.valuation.score : health.valuation,
					momentum: typeof health.momentum === "object" ? health.momentum.score : health.momentum
				});
			}
			const symbols = (assetsData.positions || []).map((a) => a.symbol);
			if (symbols.length > 0) {
				const [fundRes, sparkRes] = await Promise.all([fetch(`/api/fundamentals?symbols=${symbols.join(",")}`), fetch(`/api/price-history?symbols=${symbols.join(",")}&hours=72`).catch(() => null)]);
				const fundData = await fundRes.json();
				const fundMap = /* @__PURE__ */ new Map();
				for (const [sym, data] of Object.entries(fundData || {})) fundMap.set(sym, data);
				setFundamentals(fundMap);
				if (sparkRes?.ok) {
					const sparkData = await sparkRes.json();
					const sparkMap = /* @__PURE__ */ new Map();
					for (const [sym, prices] of Object.entries(sparkData || {})) sparkMap.set(sym, prices.map((p) => Number(p.price)));
					setSparklines(sparkMap);
				}
			}
		} catch (err) {
			console.error("Failed to load monitoring data:", err);
		} finally {
			setLoading(false);
		}
	}, []);
	useEffect(() => {
		loadData();
		const interval = setInterval(loadData, 3e4);
		return () => clearInterval(interval);
	}, [loadData]);
	if (loading) return /* @__PURE__ */ jsx("div", {
		className: "space-y-4",
		children: /* @__PURE__ */ jsx("div", {
			className: "grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
			children: Array.from({ length: 4 }).map((_, i) => /* @__PURE__ */ jsx(Card, { children: /* @__PURE__ */ jsx(CardContent, {
				className: "p-4",
				children: /* @__PURE__ */ jsx(Skeleton, { className: "h-32 w-full" })
			}) }, i))
		})
	});
	return /* @__PURE__ */ jsxs("div", {
		className: "space-y-6",
		children: [healthBreakdown && /* @__PURE__ */ jsxs(Card, { children: [/* @__PURE__ */ jsx(CardHeader, {
			className: "pb-3",
			children: /* @__PURE__ */ jsxs("div", {
				className: "flex items-center justify-between",
				children: [/* @__PURE__ */ jsxs("div", { children: [/* @__PURE__ */ jsx(CardTitle, {
					className: "text-base",
					children: "Portfolio Health"
				}), /* @__PURE__ */ jsx(CardDescription, { children: "Composite score based on volatility, valuation, and momentum" })] }), /* @__PURE__ */ jsx("div", {
					className: "text-3xl font-bold",
					children: healthBreakdown.total
				})]
			})
		}), /* @__PURE__ */ jsx(CardContent, { children: /* @__PURE__ */ jsxs("div", {
			className: "grid grid-cols-3 gap-4",
			children: [
				/* @__PURE__ */ jsx(HealthBar, {
					label: "Volatility",
					score: healthBreakdown.volatility,
					weight: "30%"
				}),
				/* @__PURE__ */ jsx(HealthBar, {
					label: "Valuation",
					score: healthBreakdown.valuation,
					weight: "35%"
				}),
				/* @__PURE__ */ jsx(HealthBar, {
					label: "Momentum",
					score: healthBreakdown.momentum,
					weight: "35%"
				})
			]
		}) })] }), assets.length === 0 ? /* @__PURE__ */ jsxs("div", {
			className: "text-center py-12 text-muted-foreground",
			children: [/* @__PURE__ */ jsx("p", { children: "No active positions to monitor." }), /* @__PURE__ */ jsx("p", {
				className: "text-sm mt-1",
				children: "Add positions on the Wallet page to start monitoring."
			})]
		}) : /* @__PURE__ */ jsx("div", {
			className: "grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
			children: assets.map((asset) => {
				const fund = fundamentals.get(asset.symbol);
				const strategy = asset.strategy_id ? strategies[asset.strategy_id] : null;
				return /* @__PURE__ */ jsx(AssetCard, {
					symbol: asset.symbol,
					name: asset.name,
					price: fund?.price ?? asset.average_cost,
					entryPrice: asset.average_cost,
					quantity: asset.quantity,
					healthScore: fund?.health_score ?? null,
					peRatio: fund?.pe_ratio ?? null,
					rsi: fund?.rsi_14 ?? null,
					marketCap: fund?.market_cap ?? null,
					dividendYield: fund?.dividend_yield ?? null,
					sparklineData: sparklines.get(asset.symbol) || [fund?.price ?? asset.average_cost],
					strategy
				}, asset.symbol);
			})
		})]
	});
}
function HealthBar({ label, score, weight }) {
	const status = statusForScore(score);
	return /* @__PURE__ */ jsxs("div", {
		className: "space-y-1",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "flex items-center justify-between text-sm",
				children: [/* @__PURE__ */ jsx("span", {
					className: "text-muted-foreground",
					children: label
				}), /* @__PURE__ */ jsxs("span", {
					className: "font-medium",
					children: [score, "/100"]
				})]
			}),
			/* @__PURE__ */ jsx("div", {
				className: "h-2 bg-muted rounded-full overflow-hidden",
				children: /* @__PURE__ */ jsx("div", {
					className: `h-full rounded-full transition-all ${status === "healthy" ? "bg-green-500" : status === "warning" ? "bg-yellow-500" : "bg-red-500"}`,
					style: { width: `${score}%` }
				})
			}),
			/* @__PURE__ */ jsxs("p", {
				className: "text-xs text-muted-foreground",
				children: [weight, " weight"]
			})
		]
	});
}
//#endregion
//#region src/components/monitoring/alert-config.tsx
var METRICS = [
	{
		value: "price",
		label: "Price"
	},
	{
		value: "rsi",
		label: "RSI (14)"
	},
	{
		value: "pe_ratio",
		label: "P/E Ratio"
	},
	{
		value: "market_cap",
		label: "Market Cap"
	},
	{
		value: "dividend_yield",
		label: "Dividend Yield"
	},
	{
		value: "change_percent",
		label: "Change %"
	},
	{
		value: "macd_signal",
		label: "MACD Signal"
	}
];
var OPERATORS = [
	{
		value: "gt",
		label: "Greater than (>)"
	},
	{
		value: "lt",
		label: "Less than (<)"
	},
	{
		value: "gte",
		label: "Greater or equal (>=)"
	},
	{
		value: "lte",
		label: "Less or equal (<=)"
	}
];
var CHANNELS = [
	{
		value: "in_app",
		label: "In-App"
	},
	{
		value: "discord",
		label: "Discord"
	},
	{
		value: "line",
		label: "Line Notify"
	}
];
function AlertConfigModal({ open, onOpenChange, symbols }) {
	const [symbol, setSymbol] = useState(symbols[0] || "");
	const [metric, setMetric] = useState("price");
	const [operator, setOperator] = useState("gt");
	const [threshold, setThreshold] = useState("");
	const [channels, setChannels] = useState(["in_app"]);
	const [saving, setSaving] = useState(false);
	const handleCreate = async () => {
		if (!threshold || !symbol) return;
		setSaving(true);
		try {
			await fetch("/api/alert-rules", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					symbol,
					metric,
					operator,
					threshold: parseFloat(threshold),
					channels
				})
			});
			setThreshold("");
			onOpenChange(false);
		} finally {
			setSaving(false);
		}
	};
	const toggleChannel = (ch) => {
		setChannels((prev) => prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]);
	};
	return /* @__PURE__ */ jsx(Dialog, {
		open,
		onOpenChange,
		children: /* @__PURE__ */ jsxs(DialogContent, { children: [
			/* @__PURE__ */ jsxs(DialogHeader, { children: [/* @__PURE__ */ jsx(DialogTitle, { children: "Create Alert Rule" }), /* @__PURE__ */ jsx(DialogDescription, { children: "Get notified when a condition is met" })] }),
			/* @__PURE__ */ jsxs("div", {
				className: "space-y-4 py-4",
				children: [/* @__PURE__ */ jsxs("div", {
					className: "grid grid-cols-2 gap-4",
					children: [
						/* @__PURE__ */ jsxs("div", {
							className: "space-y-2",
							children: [/* @__PURE__ */ jsx("label", {
								className: "text-sm font-medium",
								children: "Symbol"
							}), /* @__PURE__ */ jsxs(Select, {
								value: symbol,
								onValueChange: setSymbol,
								children: [/* @__PURE__ */ jsx(SelectTrigger, { children: /* @__PURE__ */ jsx(SelectValue, {}) }), /* @__PURE__ */ jsx(SelectContent, { children: symbols.map((s) => /* @__PURE__ */ jsx(SelectItem, {
									value: s,
									children: s
								}, s)) })]
							})]
						}),
						/* @__PURE__ */ jsxs("div", {
							className: "space-y-2",
							children: [/* @__PURE__ */ jsx("label", {
								className: "text-sm font-medium",
								children: "Metric"
							}), /* @__PURE__ */ jsxs(Select, {
								value: metric,
								onValueChange: (v) => setMetric(v),
								children: [/* @__PURE__ */ jsx(SelectTrigger, { children: /* @__PURE__ */ jsx(SelectValue, {}) }), /* @__PURE__ */ jsx(SelectContent, { children: METRICS.map((m) => /* @__PURE__ */ jsx(SelectItem, {
									value: m.value,
									children: m.label
								}, m.value)) })]
							})]
						}),
						/* @__PURE__ */ jsxs("div", {
							className: "space-y-2",
							children: [/* @__PURE__ */ jsx("label", {
								className: "text-sm font-medium",
								children: "Condition"
							}), /* @__PURE__ */ jsxs(Select, {
								value: operator,
								onValueChange: (v) => setOperator(v),
								children: [/* @__PURE__ */ jsx(SelectTrigger, { children: /* @__PURE__ */ jsx(SelectValue, {}) }), /* @__PURE__ */ jsx(SelectContent, { children: OPERATORS.map((o) => /* @__PURE__ */ jsx(SelectItem, {
									value: o.value,
									children: o.label
								}, o.value)) })]
							})]
						}),
						/* @__PURE__ */ jsxs("div", {
							className: "space-y-2",
							children: [/* @__PURE__ */ jsx("label", {
								className: "text-sm font-medium",
								children: "Threshold"
							}), /* @__PURE__ */ jsx(Input, {
								type: "number",
								step: "any",
								placeholder: "e.g. 300",
								value: threshold,
								onChange: (e) => setThreshold(e.target.value)
							})]
						})
					]
				}), /* @__PURE__ */ jsxs("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ jsx("label", {
						className: "text-sm font-medium",
						children: "Notify via"
					}), /* @__PURE__ */ jsx("div", {
						className: "flex gap-2",
						children: CHANNELS.map((ch) => /* @__PURE__ */ jsx(Badge, {
							variant: channels.includes(ch.value) ? "default" : "outline",
							className: "cursor-pointer",
							onClick: () => toggleChannel(ch.value),
							children: ch.label
						}, ch.value))
					})]
				})]
			}),
			/* @__PURE__ */ jsxs(DialogFooter, { children: [/* @__PURE__ */ jsx(Button, {
				variant: "outline",
				onClick: () => onOpenChange(false),
				children: "Cancel"
			}), /* @__PURE__ */ jsxs(Button, {
				onClick: handleCreate,
				disabled: !threshold || !symbol || saving,
				children: [/* @__PURE__ */ jsx(Plus, { className: "h-4 w-4 mr-2" }), "Create Alert"]
			})] })
		] })
	});
}
function AlertRulesList() {
	const [rules, setRules] = useState([]);
	const [loading, setLoading] = useState(true);
	const loadRules = async () => {
		try {
			setRules(await (await fetch("/api/alert-rules")).json());
		} catch {} finally {
			setLoading(false);
		}
	};
	useState(() => {
		loadRules();
	});
	const toggleActive = async (id, isActive) => {
		await fetch("/api/alert-rules", {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				id,
				updates: { is_active: !isActive }
			})
		});
		setRules((prev) => prev.map((r) => r.id === id ? {
			...r,
			is_active: !isActive
		} : r));
	};
	const deleteRule = async (id) => {
		await fetch(`/api/alert-rules?id=${id}`, { method: "DELETE" });
		setRules((prev) => prev.filter((r) => r.id !== id));
	};
	if (loading) return /* @__PURE__ */ jsx(Skeleton, { className: "h-20 w-full" });
	if (rules.length === 0) return /* @__PURE__ */ jsx("p", {
		className: "text-sm text-muted-foreground py-4",
		children: "No alert rules configured yet."
	});
	return /* @__PURE__ */ jsx("div", {
		className: "space-y-2",
		children: rules.map((rule) => /* @__PURE__ */ jsxs("div", {
			className: "flex items-center justify-between p-3 border rounded-lg",
			children: [/* @__PURE__ */ jsxs("div", {
				className: "flex items-center gap-3",
				children: [
					/* @__PURE__ */ jsx(Badge, {
						variant: rule.is_active ? "default" : "secondary",
						children: rule.symbol
					}),
					/* @__PURE__ */ jsxs("span", {
						className: "text-sm",
						children: [
							METRICS.find((m) => m.value === rule.metric)?.label,
							" ",
							OPERATORS.find((o) => o.value === rule.operator)?.label.replace(/\s*\(.*\)/, ""),
							" ",
							rule.threshold
						]
					}),
					rule.trigger_count > 0 && /* @__PURE__ */ jsxs(Badge, {
						variant: "outline",
						className: "text-xs",
						children: [rule.trigger_count, " triggered"]
					})
				]
			}), /* @__PURE__ */ jsxs("div", {
				className: "flex items-center gap-1",
				children: [/* @__PURE__ */ jsx(Button, {
					variant: "ghost",
					size: "icon",
					onClick: () => toggleActive(rule.id, rule.is_active),
					children: rule.is_active ? /* @__PURE__ */ jsx(Bell, { className: "h-4 w-4" }) : /* @__PURE__ */ jsx(BellOff, { className: "h-4 w-4" })
				}), /* @__PURE__ */ jsx(Button, {
					variant: "ghost",
					size: "icon",
					onClick: () => deleteRule(rule.id),
					children: /* @__PURE__ */ jsx(Trash2, { className: "h-4 w-4" })
				})]
			})]
		}, rule.id))
	});
}
//#endregion
//#region src/routes/_dashboard/monitor.tsx?tsr-split=component
function MonitorPage() {
	const [alertOpen, setAlertOpen] = useState(false);
	const [symbols, setSymbols] = useState([]);
	const loadSymbols = useCallback(async () => {
		try {
			setSymbols(((await (await fetch("/api/assets")).json()).positions || []).map((a) => a.symbol));
		} catch {}
	}, []);
	useEffect(() => {
		loadSymbols();
	}, [loadSymbols]);
	return /* @__PURE__ */ jsxs("div", {
		className: "space-y-6",
		children: [/* @__PURE__ */ jsx(MonitoringWall, {}), /* @__PURE__ */ jsxs(Card, { children: [/* @__PURE__ */ jsxs(CardHeader, {
			className: "flex flex-row items-center justify-between",
			children: [/* @__PURE__ */ jsxs("div", { children: [/* @__PURE__ */ jsxs(CardTitle, {
				className: "flex items-center gap-2",
				children: [/* @__PURE__ */ jsx(Bell, { className: "h-5 w-5" }), "Alert Rules"]
			}), /* @__PURE__ */ jsx(CardDescription, { children: "Configure conditions to get notified" })] }), /* @__PURE__ */ jsxs(Dialog, {
				open: alertOpen,
				onOpenChange: setAlertOpen,
				children: [/* @__PURE__ */ jsx(DialogTrigger, {
					asChild: true,
					children: /* @__PURE__ */ jsxs(Button, {
						size: "sm",
						variant: "outline",
						children: [/* @__PURE__ */ jsx(Plus, { className: "h-4 w-4 mr-2" }), "New Alert"]
					})
				}), /* @__PURE__ */ jsx(AlertConfigModal, {
					open: alertOpen,
					onOpenChange: setAlertOpen,
					symbols
				})]
			})]
		}), /* @__PURE__ */ jsx(CardContent, { children: /* @__PURE__ */ jsx(AlertRulesList, {}) })] })]
	});
}
//#endregion
export { MonitorPage as component };
