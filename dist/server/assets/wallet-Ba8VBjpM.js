import { t as Badge } from "./badge-KG4lyNb8.js";
import { a as SelectValue, c as DialogDescription, d as DialogTitle, f as DialogTrigger, i as SelectTrigger, l as DialogFooter, m as Button, n as SelectContent, o as Dialog, p as Input, r as SelectItem, t as Select, u as DialogHeader } from "./select-ukz4v5Oe.js";
import { n as useLivePrices, t as useWalletData } from "./use-wallet-data-mK-cDN4q.js";
import { a as CardTitle, i as CardHeader, n as CardContent, r as CardDescription, t as Card } from "./card-B7WwV1ru.js";
import { a as TableHeader, i as TableHead, n as TableBody, o as TableRow, r as TableCell, t as Table } from "./table-BUMsvkKG.js";
import { useState } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import { ArrowDownRight, ArrowUpRight, DollarSign, PiggyBank, Plus, TrendingUp, Trophy, Wallet, X } from "lucide-react";
//#region src/components/wallet/balance-overview.tsx
function BalanceOverview() {
	const { positions, cash, closedTrades, livePrices } = useWalletData();
	const invested = positions.reduce((sum, p) => {
		return sum + (livePrices[p.symbol] ?? p.average_cost) * p.quantity;
	}, 0);
	const totalBalance = cash + invested;
	const unrealizedPnL = positions.reduce((sum, p) => {
		return sum + ((livePrices[p.symbol] ?? p.average_cost) - p.average_cost) * p.quantity;
	}, 0);
	const totalPnL = unrealizedPnL + closedTrades.reduce((sum, t) => sum + t.pnl, 0);
	return /* @__PURE__ */ jsx("div", {
		className: "grid gap-4 md:grid-cols-2 lg:grid-cols-4",
		children: [
			{
				title: "Total Balance",
				value: `$${totalBalance.toLocaleString(void 0, {
					minimumFractionDigits: 2,
					maximumFractionDigits: 2
				})}`,
				sub: `${totalPnL >= 0 ? "+" : ""}$${totalPnL.toFixed(2)} total P&L`,
				color: totalPnL >= 0 ? "text-green-600" : "text-red-600",
				icon: DollarSign
			},
			{
				title: "Available Cash",
				value: `$${cash.toLocaleString(void 0, {
					minimumFractionDigits: 2,
					maximumFractionDigits: 2
				})}`,
				sub: "Ready to deploy",
				color: "text-muted-foreground",
				icon: Wallet
			},
			{
				title: "Invested",
				value: `$${invested.toLocaleString(void 0, {
					minimumFractionDigits: 2,
					maximumFractionDigits: 2
				})}`,
				sub: `${positions.length} open position${positions.length !== 1 ? "s" : ""}`,
				color: "text-muted-foreground",
				icon: PiggyBank
			},
			{
				title: "Unrealized P&L",
				value: `${unrealizedPnL >= 0 ? "+" : ""}$${unrealizedPnL.toFixed(2)}`,
				sub: "Based on live prices",
				color: unrealizedPnL >= 0 ? "text-green-600" : "text-red-600",
				icon: TrendingUp
			}
		].map((card) => /* @__PURE__ */ jsxs(Card, { children: [/* @__PURE__ */ jsxs(CardHeader, {
			className: "flex flex-row items-center justify-between space-y-0 pb-2",
			children: [/* @__PURE__ */ jsx(CardTitle, {
				className: "text-sm font-medium",
				children: card.title
			}), /* @__PURE__ */ jsx(card.icon, { className: "h-4 w-4 text-muted-foreground" })]
		}), /* @__PURE__ */ jsxs(CardContent, { children: [/* @__PURE__ */ jsx("div", {
			className: `text-2xl font-bold ${card.color}`,
			children: card.value
		}), /* @__PURE__ */ jsx("p", {
			className: "text-xs text-muted-foreground",
			children: card.sub
		})] })] }, card.title))
	});
}
//#endregion
//#region src/components/wallet/position-table.tsx
function PositionTable() {
	const { positions, strategies, livePrices, reload } = useWalletData();
	const [addOpen, setAddOpen] = useState(false);
	const [closeTarget, setCloseTarget] = useState(null);
	const [editTarget, setEditTarget] = useState(null);
	return /* @__PURE__ */ jsxs(Fragment, { children: [
		/* @__PURE__ */ jsxs(Card, { children: [/* @__PURE__ */ jsxs(CardHeader, {
			className: "flex flex-row items-center justify-between",
			children: [/* @__PURE__ */ jsxs("div", { children: [/* @__PURE__ */ jsx(CardTitle, { children: "Open Positions" }), /* @__PURE__ */ jsx(CardDescription, { children: "Manage your active trades with stop-loss and take-profit" })] }), /* @__PURE__ */ jsxs(Dialog, {
				open: addOpen,
				onOpenChange: setAddOpen,
				children: [/* @__PURE__ */ jsx(DialogTrigger, {
					asChild: true,
					children: /* @__PURE__ */ jsxs(Button, {
						size: "sm",
						children: [/* @__PURE__ */ jsx(Plus, { className: "h-4 w-4 mr-2" }), "Add Position"]
					})
				}), /* @__PURE__ */ jsx(AddPositionDialog, {
					strategies,
					onClose: () => {
						setAddOpen(false);
						reload();
					}
				})]
			})]
		}), /* @__PURE__ */ jsx(CardContent, { children: positions.length === 0 ? /* @__PURE__ */ jsxs("div", {
			className: "text-center py-12 text-muted-foreground",
			children: [/* @__PURE__ */ jsx("p", { children: "No open positions yet." }), /* @__PURE__ */ jsx("p", {
				className: "text-sm mt-1",
				children: "Click \"Add Position\" to start tracking a trade."
			})]
		}) : /* @__PURE__ */ jsxs(Table, { children: [/* @__PURE__ */ jsx(TableHeader, { children: /* @__PURE__ */ jsxs(TableRow, { children: [
			/* @__PURE__ */ jsx(TableHead, { children: "Symbol" }),
			/* @__PURE__ */ jsx(TableHead, { children: "Strategy" }),
			/* @__PURE__ */ jsx(TableHead, { children: "Entry" }),
			/* @__PURE__ */ jsx(TableHead, { children: "Current" }),
			/* @__PURE__ */ jsx(TableHead, { children: "Shares" }),
			/* @__PURE__ */ jsx(TableHead, { children: "Stop Loss" }),
			/* @__PURE__ */ jsx(TableHead, { children: "Take Profit" }),
			/* @__PURE__ */ jsx(TableHead, { children: "R:R" }),
			/* @__PURE__ */ jsx(TableHead, { children: "P&L" }),
			/* @__PURE__ */ jsx(TableHead, {})
		] }) }), /* @__PURE__ */ jsx(TableBody, { children: positions.map((pos) => {
			const currentPrice = livePrices[pos.symbol] ?? pos.average_cost;
			const pnl = (currentPrice - pos.average_cost) * pos.quantity;
			const pnlPct = (currentPrice - pos.average_cost) / pos.average_cost * 100;
			const strategy = strategies.find((s) => s.id === pos.strategy_id);
			const rr = calcRR(pos.average_cost, pos.stop_loss, pos.take_profit);
			return /* @__PURE__ */ jsxs(TableRow, { children: [
				/* @__PURE__ */ jsx(TableCell, {
					className: "font-medium",
					children: pos.symbol
				}),
				/* @__PURE__ */ jsx(TableCell, { children: strategy && /* @__PURE__ */ jsxs(Badge, {
					variant: "outline",
					className: "gap-1",
					children: [/* @__PURE__ */ jsx("span", { className: `h-2 w-2 rounded-full ${strategy.color}` }), strategy.name]
				}) }),
				/* @__PURE__ */ jsxs(TableCell, { children: ["$", pos.average_cost.toFixed(2)] }),
				/* @__PURE__ */ jsxs(TableCell, {
					className: "font-medium",
					children: ["$", currentPrice.toFixed(2)]
				}),
				/* @__PURE__ */ jsx(TableCell, { children: pos.quantity }),
				/* @__PURE__ */ jsx(TableCell, { children: pos.stop_loss ? /* @__PURE__ */ jsxs("button", {
					onClick: () => setEditTarget(pos),
					className: "text-red-500 hover:underline cursor-pointer",
					children: ["$", pos.stop_loss.toFixed(2)]
				}) : /* @__PURE__ */ jsx("button", {
					onClick: () => setEditTarget(pos),
					className: "text-muted-foreground hover:underline cursor-pointer text-xs",
					children: "Set SL"
				}) }),
				/* @__PURE__ */ jsx(TableCell, { children: pos.take_profit ? /* @__PURE__ */ jsxs("button", {
					onClick: () => setEditTarget(pos),
					className: "text-green-500 hover:underline cursor-pointer",
					children: ["$", pos.take_profit.toFixed(2)]
				}) : /* @__PURE__ */ jsx("button", {
					onClick: () => setEditTarget(pos),
					className: "text-muted-foreground hover:underline cursor-pointer text-xs",
					children: "Set TP"
				}) }),
				/* @__PURE__ */ jsx(TableCell, { children: rr ? /* @__PURE__ */ jsxs(Badge, {
					variant: rr >= 2 ? "default" : rr >= 1 ? "secondary" : "destructive",
					children: [rr.toFixed(1), ":1"]
				}) : /* @__PURE__ */ jsx("span", {
					className: "text-muted-foreground text-xs",
					children: "--"
				}) }),
				/* @__PURE__ */ jsx(TableCell, { children: /* @__PURE__ */ jsxs("div", {
					className: `flex items-center ${pnl >= 0 ? "text-green-600" : "text-red-600"}`,
					children: [
						pnl >= 0 ? /* @__PURE__ */ jsx(ArrowUpRight, { className: "h-3 w-3 mr-1" }) : /* @__PURE__ */ jsx(ArrowDownRight, { className: "h-3 w-3 mr-1" }),
						"$",
						Math.abs(pnl).toFixed(2),
						" (",
						pnlPct >= 0 ? "+" : "",
						pnlPct.toFixed(1),
						"%)"
					]
				}) }),
				/* @__PURE__ */ jsx(TableCell, { children: /* @__PURE__ */ jsx(Button, {
					variant: "ghost",
					size: "icon",
					onClick: () => setCloseTarget(pos),
					children: /* @__PURE__ */ jsx(X, { className: "h-4 w-4" })
				}) })
			] }, pos.id);
		}) })] }) })] }),
		/* @__PURE__ */ jsx(Dialog, {
			open: !!closeTarget,
			onOpenChange: (open) => {
				if (!open) setCloseTarget(null);
			},
			children: closeTarget && /* @__PURE__ */ jsx(ClosePositionDialog, {
				position: closeTarget,
				livePrice: livePrices[closeTarget.symbol] ?? closeTarget.average_cost,
				onClose: () => {
					setCloseTarget(null);
					reload();
				}
			})
		}),
		/* @__PURE__ */ jsx(Dialog, {
			open: !!editTarget,
			onOpenChange: (open) => {
				if (!open) setEditTarget(null);
			},
			children: editTarget && /* @__PURE__ */ jsx(EditSLTPDialog, {
				position: editTarget,
				onClose: () => {
					setEditTarget(null);
					reload();
				}
			})
		})
	] });
}
function calcRR(entry, sl, tp) {
	if (!sl || !tp) return null;
	const risk = Math.abs(entry - sl);
	const reward = Math.abs(tp - entry);
	if (risk === 0) return null;
	return reward / risk;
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
			await fetch("/api/assets", {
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
			});
			onClose();
		} finally {
			setSaving(false);
		}
	};
	return /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsxs(DialogHeader, { children: [/* @__PURE__ */ jsx(DialogTitle, { children: "Add Position" }), /* @__PURE__ */ jsx(DialogDescription, { children: "Open a new trading position" })] }), /* @__PURE__ */ jsxs("form", {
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
		}), /* @__PURE__ */ jsx(DialogFooter, { children: /* @__PURE__ */ jsx(Button, {
			type: "submit",
			disabled: saving,
			children: "Open Position"
		}) })]
	})] });
}
function ClosePositionDialog({ position, livePrice, onClose }) {
	const pnl = (livePrice - position.average_cost) * position.quantity;
	const pnlPct = (livePrice - position.average_cost) / position.average_cost * 100;
	const [closing, setClosing] = useState(false);
	const handleClose = async () => {
		setClosing(true);
		try {
			await fetch("/api/assets", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "close",
					id: position.id,
					exitPrice: livePrice
				})
			});
			onClose();
		} finally {
			setClosing(false);
		}
	};
	return /* @__PURE__ */ jsxs(Fragment, { children: [
		/* @__PURE__ */ jsxs(DialogHeader, { children: [/* @__PURE__ */ jsx(DialogTitle, { children: "Close Position" }), /* @__PURE__ */ jsxs(DialogDescription, { children: [
			"Confirm closing your ",
			position.symbol,
			" position"
		] })] }),
		/* @__PURE__ */ jsxs("div", {
			className: "space-y-3 py-4",
			children: [
				/* @__PURE__ */ jsxs("div", {
					className: "flex justify-between",
					children: [/* @__PURE__ */ jsx("span", {
						className: "text-muted-foreground",
						children: "Symbol"
					}), /* @__PURE__ */ jsx("span", {
						className: "font-medium",
						children: position.symbol
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "flex justify-between",
					children: [/* @__PURE__ */ jsx("span", {
						className: "text-muted-foreground",
						children: "Entry Price"
					}), /* @__PURE__ */ jsxs("span", { children: ["$", position.average_cost.toFixed(2)] })]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "flex justify-between",
					children: [/* @__PURE__ */ jsx("span", {
						className: "text-muted-foreground",
						children: "Exit Price"
					}), /* @__PURE__ */ jsxs("span", { children: ["$", livePrice.toFixed(2)] })]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "flex justify-between",
					children: [/* @__PURE__ */ jsx("span", {
						className: "text-muted-foreground",
						children: "Shares"
					}), /* @__PURE__ */ jsx("span", { children: position.quantity })]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "flex justify-between border-t pt-3",
					children: [/* @__PURE__ */ jsx("span", {
						className: "font-medium",
						children: "P&L"
					}), /* @__PURE__ */ jsxs("span", {
						className: `font-bold ${pnl >= 0 ? "text-green-600" : "text-red-600"}`,
						children: [
							pnl >= 0 ? "+" : "",
							"$",
							pnl.toFixed(2),
							" (",
							pnlPct >= 0 ? "+" : "",
							pnlPct.toFixed(1),
							"%)"
						]
					})]
				})
			]
		}),
		/* @__PURE__ */ jsxs(DialogFooter, { children: [/* @__PURE__ */ jsx(Button, {
			variant: "outline",
			onClick: onClose,
			children: "Cancel"
		}), /* @__PURE__ */ jsx(Button, {
			variant: pnl >= 0 ? "default" : "destructive",
			onClick: handleClose,
			disabled: closing,
			children: "Close Position"
		})] })
	] });
}
function EditSLTPDialog({ position, onClose }) {
	const [sl, setSl] = useState(position.stop_loss?.toString() ?? "");
	const [tp, setTp] = useState(position.take_profit?.toString() ?? "");
	const handleSave = async () => {
		await fetch("/api/assets", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				action: "update",
				id: position.id,
				updates: {
					stop_loss: sl ? parseFloat(sl) : null,
					take_profit: tp ? parseFloat(tp) : null
				}
			})
		});
		onClose();
	};
	return /* @__PURE__ */ jsxs(Fragment, { children: [
		/* @__PURE__ */ jsxs(DialogHeader, { children: [/* @__PURE__ */ jsx(DialogTitle, { children: "Edit Stop-Loss / Take-Profit" }), /* @__PURE__ */ jsxs(DialogDescription, { children: [
			position.symbol,
			" — Entry: $",
			position.average_cost.toFixed(2)
		] })] }),
		/* @__PURE__ */ jsxs("div", {
			className: "space-y-4 py-4",
			children: [/* @__PURE__ */ jsxs("div", {
				className: "space-y-2",
				children: [/* @__PURE__ */ jsx("label", {
					className: "text-sm font-medium",
					children: "Stop Loss"
				}), /* @__PURE__ */ jsx(Input, {
					type: "number",
					step: "0.01",
					placeholder: "Optional",
					value: sl,
					onChange: (e) => setSl(e.target.value)
				})]
			}), /* @__PURE__ */ jsxs("div", {
				className: "space-y-2",
				children: [/* @__PURE__ */ jsx("label", {
					className: "text-sm font-medium",
					children: "Take Profit"
				}), /* @__PURE__ */ jsx(Input, {
					type: "number",
					step: "0.01",
					placeholder: "Optional",
					value: tp,
					onChange: (e) => setTp(e.target.value)
				})]
			})]
		}),
		/* @__PURE__ */ jsxs(DialogFooter, { children: [/* @__PURE__ */ jsx(Button, {
			variant: "outline",
			onClick: onClose,
			children: "Cancel"
		}), /* @__PURE__ */ jsx(Button, {
			onClick: handleSave,
			children: "Save"
		})] })
	] });
}
//#endregion
//#region src/components/wallet/strategy-tracker.tsx
var COLORS = [
	"bg-blue-500",
	"bg-green-500",
	"bg-orange-500",
	"bg-purple-500",
	"bg-pink-500",
	"bg-cyan-500",
	"bg-yellow-500",
	"bg-red-500"
];
function StrategyTracker() {
	const { strategies, positions, closedTrades, reload } = useWalletData();
	const [createOpen, setCreateOpen] = useState(false);
	return /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsxs("div", {
		className: "flex items-center justify-between",
		children: [/* @__PURE__ */ jsxs("div", { children: [/* @__PURE__ */ jsx("h3", {
			className: "text-lg font-semibold",
			children: "Strategies"
		}), /* @__PURE__ */ jsx("p", {
			className: "text-sm text-muted-foreground",
			children: "Track performance by trading strategy"
		})] }), /* @__PURE__ */ jsxs(Dialog, {
			open: createOpen,
			onOpenChange: setCreateOpen,
			children: [/* @__PURE__ */ jsx(DialogTrigger, {
				asChild: true,
				children: /* @__PURE__ */ jsxs(Button, {
					size: "sm",
					variant: "outline",
					children: [/* @__PURE__ */ jsx(Plus, { className: "h-4 w-4 mr-2" }), "New Strategy"]
				})
			}), /* @__PURE__ */ jsx(CreateStrategyDialog, { onClose: () => {
				setCreateOpen(false);
				reload();
			} })]
		})]
	}), strategies.length === 0 ? /* @__PURE__ */ jsx("div", {
		className: "text-center py-8 text-muted-foreground",
		children: /* @__PURE__ */ jsx("p", { children: "No strategies defined." })
	}) : /* @__PURE__ */ jsx("div", {
		className: "grid gap-4 md:grid-cols-2 lg:grid-cols-3",
		children: strategies.map((strategy) => /* @__PURE__ */ jsx(StrategyCard, {
			strategy,
			positions,
			closedTrades
		}, strategy.id))
	})] });
}
function StrategyCard({ strategy, positions, closedTrades }) {
	const stratPositions = positions.filter((p) => p.strategy_id === strategy.id);
	const stratTrades = closedTrades.filter((t) => t.strategy_id === strategy.id);
	const wins = stratTrades.filter((t) => t.pnl > 0).length;
	const total = stratTrades.length;
	const winRate = total > 0 ? wins / total * 100 : 0;
	const avgReturn = total > 0 ? stratTrades.reduce((s, t) => s + t.pnl_percent, 0) / total : 0;
	const realizedPnL = stratTrades.reduce((s, t) => s + t.pnl, 0);
	const livePrices = useLivePrices(stratPositions.map((p) => p.symbol));
	const unrealizedPnL = stratPositions.reduce((s, p) => {
		return s + ((livePrices[p.symbol] ?? p.average_cost) - p.average_cost) * p.quantity;
	}, 0);
	const winRateColor = winRate >= 60 ? "text-green-600" : winRate >= 40 ? "text-yellow-600" : "text-red-600";
	return /* @__PURE__ */ jsxs(Card, { children: [/* @__PURE__ */ jsxs(CardHeader, {
		className: "pb-3",
		children: [/* @__PURE__ */ jsxs("div", {
			className: "flex items-center gap-2",
			children: [/* @__PURE__ */ jsx("span", { className: `h-3 w-3 rounded-full ${strategy.color}` }), /* @__PURE__ */ jsx(CardTitle, {
				className: "text-base",
				children: strategy.name
			})]
		}), strategy.description && /* @__PURE__ */ jsx(CardDescription, { children: strategy.description })]
	}), /* @__PURE__ */ jsxs(CardContent, {
		className: "space-y-3",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "grid grid-cols-2 gap-2 text-sm",
				children: [
					/* @__PURE__ */ jsx("div", {
						className: "text-muted-foreground",
						children: "Open Positions"
					}),
					/* @__PURE__ */ jsx("div", {
						className: "font-medium text-right",
						children: stratPositions.length
					}),
					/* @__PURE__ */ jsx("div", {
						className: "text-muted-foreground",
						children: "Closed Trades"
					}),
					/* @__PURE__ */ jsx("div", {
						className: "font-medium text-right",
						children: total
					}),
					/* @__PURE__ */ jsxs("div", {
						className: "text-muted-foreground flex items-center gap-1",
						children: [/* @__PURE__ */ jsx(Trophy, { className: "h-3 w-3" }), "Win Rate"]
					}),
					/* @__PURE__ */ jsx("div", {
						className: `font-medium text-right ${winRateColor}`,
						children: total > 0 ? `${winRate.toFixed(0)}%` : "--"
					}),
					/* @__PURE__ */ jsx("div", {
						className: "text-muted-foreground",
						children: "Avg Return"
					}),
					/* @__PURE__ */ jsx("div", {
						className: `font-medium text-right ${avgReturn >= 0 ? "text-green-600" : "text-red-600"}`,
						children: total > 0 ? `${avgReturn >= 0 ? "+" : ""}${avgReturn.toFixed(1)}%` : "--"
					})
				]
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "flex items-center justify-between border-t pt-3",
				children: [/* @__PURE__ */ jsx("span", {
					className: "text-sm text-muted-foreground",
					children: "Total P&L"
				}), /* @__PURE__ */ jsxs("span", {
					className: `font-bold ${realizedPnL + unrealizedPnL >= 0 ? "text-green-600" : "text-red-600"}`,
					children: [
						realizedPnL + unrealizedPnL >= 0 ? "+" : "",
						"$",
						(realizedPnL + unrealizedPnL).toFixed(2)
					]
				})]
			}),
			stratPositions.length > 0 && /* @__PURE__ */ jsx("div", {
				className: "flex flex-wrap gap-1 pt-1",
				children: stratPositions.map((p) => /* @__PURE__ */ jsx(Badge, {
					variant: "outline",
					className: "text-xs",
					children: p.symbol
				}, p.id))
			})
		]
	})] });
}
function CreateStrategyDialog({ onClose }) {
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [color, setColor] = useState(COLORS[0]);
	return /* @__PURE__ */ jsxs(Fragment, { children: [
		/* @__PURE__ */ jsxs(DialogHeader, { children: [/* @__PURE__ */ jsx(DialogTitle, { children: "Create Strategy" }), /* @__PURE__ */ jsx(DialogDescription, { children: "Define a new trading strategy to tag your positions" })] }),
		/* @__PURE__ */ jsxs("div", {
			className: "space-y-4 py-4",
			children: [
				/* @__PURE__ */ jsxs("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ jsx("label", {
						className: "text-sm font-medium",
						children: "Name"
					}), /* @__PURE__ */ jsx(Input, {
						placeholder: "e.g. Momentum Scalp",
						value: name,
						onChange: (e) => setName(e.target.value)
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ jsx("label", {
						className: "text-sm font-medium",
						children: "Description"
					}), /* @__PURE__ */ jsx(Input, {
						placeholder: "Optional description",
						value: description,
						onChange: (e) => setDescription(e.target.value)
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ jsx("label", {
						className: "text-sm font-medium",
						children: "Color"
					}), /* @__PURE__ */ jsx("div", {
						className: "flex gap-2",
						children: COLORS.map((c) => /* @__PURE__ */ jsx("button", {
							onClick: () => setColor(c),
							className: `h-6 w-6 rounded-full ${c} ${color === c ? "ring-2 ring-offset-2 ring-primary" : ""} cursor-pointer`
						}, c))
					})]
				})
			]
		}),
		/* @__PURE__ */ jsxs(DialogFooter, { children: [/* @__PURE__ */ jsx(Button, {
			variant: "outline",
			onClick: onClose,
			children: "Cancel"
		}), /* @__PURE__ */ jsx(Button, {
			onClick: async () => {
				if (!name.trim()) return;
				await fetch("/api/assets", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						action: "createStrategy",
						name: name.trim(),
						description,
						color
					})
				});
				onClose();
			},
			children: "Create"
		})] })
	] });
}
//#endregion
//#region src/routes/_dashboard/wallet.tsx?tsr-split=component
function WalletPage() {
	return /* @__PURE__ */ jsxs("div", {
		className: "space-y-8",
		children: [
			/* @__PURE__ */ jsx(BalanceOverview, {}),
			/* @__PURE__ */ jsx(PositionTable, {}),
			/* @__PURE__ */ jsx(StrategyTracker, {})
		]
	});
}
//#endregion
export { WalletPage as component };
