import { useCallback, useEffect, useRef, useState } from "react";
//#region src/lib/api/unified-market-data.ts
var UnifiedMarketDataAPI = class {
	finnhubKey = typeof process !== "undefined" ? process.env.FINNHUB_API_KEY || "demo" : "client";
	get isFinnhubDemo() {
		return this.finnhubKey === "demo";
	}
	async getQuotes(symbols) {
		const map = /* @__PURE__ */ new Map();
		try {
			const res = await fetch(`/api/quotes?symbols=${symbols.join(",")}`);
			if (!res.ok) return map;
			const data = await res.json();
			for (const [symbol, q] of Object.entries(data)) map.set(symbol, {
				symbol,
				price: q.price,
				change: q.change,
				changePercent: q.changePercent,
				volume: 0,
				high: q.high,
				low: q.low,
				open: q.open,
				previousClose: q.previousClose
			});
		} catch {}
		return map;
	}
	async getQuoteWithStatus(symbol) {
		const quote = (await this.getQuotes([symbol])).get(symbol);
		if (quote) return {
			data: quote,
			error: null,
			isDemo: false
		};
		return {
			data: this.getDemoQuote(symbol),
			error: "Failed to fetch",
			isDemo: true
		};
	}
	async getMultipleQuotesWithStatus(symbols) {
		const map = await this.getQuotes(symbols);
		if (map.size === symbols.length) return {
			data: symbols.map((s) => map.get(s)),
			error: null,
			isDemo: false
		};
		const results = symbols.map((s) => map.get(s) || this.getDemoQuote(s));
		const missing = symbols.filter((s) => !map.has(s));
		return {
			data: results,
			error: missing.length > 0 ? `Demo fallback for: ${missing.join(", ")}` : null,
			isDemo: map.size < symbols.length
		};
	}
	async getQuote(symbol) {
		return (await this.getQuoteWithStatus(symbol)).data || this.getDemoQuote(symbol);
	}
	async getMultipleQuotes(symbols) {
		return (await this.getMultipleQuotesWithStatus(symbols)).data || symbols.map((s) => this.getDemoQuote(s));
	}
	async getMarketIndices() {
		const indices = [
			"SPY",
			"QQQ",
			"DIA",
			"IWM"
		];
		try {
			return (await this.getMultipleQuotes(indices)).map((q, i) => ({
				name: this.getIndexName(indices[i]),
				symbol: q.symbol,
				price: q.price,
				change: q.change,
				changePercent: q.changePercent
			}));
		} catch {
			return this.getDemoMarketIndices();
		}
	}
	getIndexName(symbol) {
		return {
			SPY: "S&P 500",
			QQQ: "NASDAQ",
			DIA: "Dow Jones",
			IWM: "Russell 2000"
		}[symbol] || symbol;
	}
	getDemoQuote(symbol) {
		const hash = symbol.split("").reduce((h, c) => (h << 5) - h + c.charCodeAt(0) & 4294967295, 0);
		const r = Math.abs(hash) / 4294967295;
		const base = 50 + r * 150;
		const vol = .02 + r * .08;
		const pct = Math.sin(Date.now() / 1e5 + r * 10) * vol * 100;
		const chg = base * pct / 100;
		return {
			symbol,
			price: parseFloat(base.toFixed(2)),
			change: parseFloat(chg.toFixed(2)),
			changePercent: parseFloat(pct.toFixed(2)),
			volume: Math.floor(1e5 + r * 9e5),
			high: parseFloat((base + Math.abs(chg) * 1.2).toFixed(2)),
			low: parseFloat((base - Math.abs(chg) * 1.2).toFixed(2)),
			open: parseFloat((base - chg * .3).toFixed(2)),
			previousClose: parseFloat((base - chg).toFixed(2))
		};
	}
	getDemoMarketIndices() {
		return [
			{
				name: "S&P 500",
				symbol: "SPX",
				price: 4567.89,
				change: 23.45,
				changePercent: .52
			},
			{
				name: "NASDAQ",
				symbol: "IXIC",
				price: 14234.56,
				change: -45.67,
				changePercent: -.32
			},
			{
				name: "Dow Jones",
				symbol: "DJI",
				price: 34567.12,
				change: 156.78,
				changePercent: .45
			},
			{
				name: "Russell 2000",
				symbol: "RUT",
				price: 1987.65,
				change: -12.34,
				changePercent: -.62
			}
		];
	}
};
var unifiedMarketDataAPI = new UnifiedMarketDataAPI();
//#endregion
//#region src/lib/api/finnhub-ws.ts
var FinnhubWebSocket = class {
	ws = null;
	token = null;
	subscriptions = /* @__PURE__ */ new Set();
	tradeHandlers = /* @__PURE__ */ new Set();
	statusHandlers = /* @__PURE__ */ new Set();
	reconnectTimer = null;
	reconnectAttempts = 0;
	maxReconnectDelay = 6e4;
	maxReconnectAttempts = 3;
	status = "disconnected";
	intentionalClose = false;
	rateLimited = false;
	connect(token) {
		if (this.rateLimited) return;
		if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
		this.token = token;
		this.intentionalClose = false;
		this.setStatus("reconnecting");
		try {
			this.ws = new WebSocket(`wss://ws.finnhub.io?token=${token}`);
			this.ws.onopen = () => {
				this.reconnectAttempts = 0;
				this.rateLimited = false;
				this.setStatus("connected");
				this.subscriptions.forEach((symbol) => {
					this.ws?.send(JSON.stringify({
						type: "subscribe",
						symbol
					}));
				});
			};
			this.ws.onmessage = (event) => {
				try {
					const msg = JSON.parse(event.data);
					if (msg.type === "trade" && Array.isArray(msg.data)) for (const trade of msg.data) {
						const handlers = Array.from(this.tradeHandlers);
						for (const handler of handlers) handler({
							symbol: trade.s,
							price: trade.p,
							volume: trade.v,
							timestamp: trade.t
						});
					}
				} catch {}
			};
			this.ws.onclose = (event) => {
				if (event.code === 4290 || event.reason?.includes("429")) {
					this.rateLimited = true;
					this.setStatus("disconnected");
					return;
				}
				if (!this.intentionalClose) {
					this.setStatus("reconnecting");
					this.scheduleReconnect();
				} else this.setStatus("disconnected");
			};
			this.ws.onerror = () => {
				if (this.reconnectAttempts >= this.maxReconnectAttempts) {
					this.rateLimited = true;
					this.setStatus("disconnected");
					return;
				}
				this.ws?.close();
			};
		} catch {
			this.scheduleReconnect();
		}
	}
	subscribe(symbol) {
		if (this.subscriptions.has(symbol)) return;
		this.subscriptions.add(symbol);
		if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({
			type: "subscribe",
			symbol
		}));
	}
	unsubscribe(symbol) {
		if (!this.subscriptions.has(symbol)) return;
		this.subscriptions.delete(symbol);
		if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({
			type: "unsubscribe",
			symbol
		}));
	}
	onTrade(handler) {
		this.tradeHandlers.add(handler);
		return () => {
			this.tradeHandlers.delete(handler);
		};
	}
	onStatusChange(handler) {
		this.statusHandlers.add(handler);
		handler(this.status);
		return () => {
			this.statusHandlers.delete(handler);
		};
	}
	disconnect() {
		this.intentionalClose = true;
		if (this.reconnectTimer) {
			clearTimeout(this.reconnectTimer);
			this.reconnectTimer = null;
		}
		this.ws?.close();
		this.ws = null;
		this.subscriptions.clear();
		this.tradeHandlers.clear();
		this.statusHandlers.clear();
		this.setStatus("disconnected");
	}
	setStatus(status) {
		this.status = status;
		const handlers = Array.from(this.statusHandlers);
		for (const handler of handlers) handler(status);
	}
	scheduleReconnect() {
		if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
		if (this.reconnectAttempts >= this.maxReconnectAttempts) {
			this.rateLimited = true;
			this.setStatus("disconnected");
			return;
		}
		const delay = Math.min(5e3 * Math.pow(2, this.reconnectAttempts), this.maxReconnectDelay);
		this.reconnectAttempts++;
		this.reconnectTimer = setTimeout(() => {
			if (this.token && !this.intentionalClose) this.connect(this.token);
		}, delay);
	}
};
var finnhubWS = new FinnhubWebSocket();
//#endregion
//#region src/hooks/use-market-data.ts
var WS_FALLBACK_DELAY = 1e4;
var POLL_INTERVAL = 6e4;
function useMultipleQuotes(symbols) {
	const [quotes, setQuotes] = useState([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState(null);
	const [isDemo, setIsDemo] = useState(false);
	const symbolsRef = useRef([]);
	const symbolsString = symbols.join(",");
	const fetchQuotes = useCallback(async (symbolsToFetch) => {
		if (symbolsToFetch.length === 0) return;
		try {
			setLoading(true);
			const result = await unifiedMarketDataAPI.getMultipleQuotesWithStatus(symbolsToFetch);
			if (result.data) setQuotes(result.data);
			setError(result.isDemo ? result.error : null);
			setIsDemo(result.isDemo);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to fetch quotes");
			setQuotes(symbolsToFetch.map((symbol) => unifiedMarketDataAPI.getDemoQuote(symbol)));
			setIsDemo(true);
		} finally {
			setLoading(false);
		}
	}, []);
	useEffect(() => {
		const newSymbols = symbolsString.split(",").filter((s) => s.length > 0);
		const currentSymbols = symbolsRef.current.join(",");
		if (newSymbols.length > 0 && symbolsString !== currentSymbols) {
			symbolsRef.current = newSymbols;
			fetchQuotes(newSymbols);
			const interval = setInterval(() => fetchQuotes(newSymbols), POLL_INTERVAL);
			return () => clearInterval(interval);
		}
	}, [symbolsString, fetchQuotes]);
	return {
		quotes,
		loading,
		error,
		isDemo,
		refetch: useCallback(() => {
			if (symbolsRef.current.length > 0) fetchQuotes(symbolsRef.current);
		}, [fetchQuotes])
	};
}
function useRealTimeUpdates(symbols) {
	const [prices, setPrices] = useState({});
	const [connected, setConnected] = useState(false);
	const [error, setError] = useState(null);
	const fallbackTimerRef = useRef(null);
	const fallbackIntervalRef = useRef(null);
	const symbolsKey = symbols.join(",");
	const wsStartedRef = useRef(false);
	useEffect(() => {
		const key = "d7orr2pr01qmthudbhi0d7orr2pr01qmthudbhig";
		if (key === "demo") {
			setError("No Finnhub API key - using demo data");
			return;
		}
		if (!wsStartedRef.current) {
			wsStartedRef.current = true;
			finnhubWS.connect(key);
		}
		const currentSymbols = symbolsKey.split(",").filter(Boolean);
		currentSymbols.forEach((s) => finnhubWS.subscribe(s));
		const unsubTrade = finnhubWS.onTrade((trade) => {
			setPrices((prev) => ({
				...prev,
				[trade.symbol]: {
					price: trade.price,
					timestamp: trade.timestamp
				}
			}));
			setError(null);
		});
		const unsubStatus = finnhubWS.onStatusChange((status) => {
			setConnected(status === "connected");
			setError(status === "connected" ? null : status === "reconnecting" ? "Reconnecting..." : null);
		});
		fallbackTimerRef.current = setTimeout(() => {
			const poll = async () => {
				try {
					const map = await unifiedMarketDataAPI.getQuotes(currentSymbols);
					const updates = {};
					map.forEach((q, s) => {
						updates[s] = {
							price: q.price,
							timestamp: Date.now()
						};
					});
					if (Object.keys(updates).length > 0) {
						setPrices((prev) => ({
							...prev,
							...updates
						}));
						setError(null);
					}
				} catch {}
			};
			poll();
			fallbackIntervalRef.current = setInterval(poll, POLL_INTERVAL);
		}, WS_FALLBACK_DELAY);
		return () => {
			currentSymbols.forEach((s) => finnhubWS.unsubscribe(s));
			unsubTrade();
			unsubStatus();
			if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current);
			if (fallbackIntervalRef.current) clearInterval(fallbackIntervalRef.current);
		};
	}, [symbolsKey]);
	return {
		prices,
		connected,
		error
	};
}
function usePortfolioData() {
	const portfolioSymbols = [
		"AAPL",
		"GOOGL",
		"MSFT",
		"TSLA"
	];
	const { quotes, loading, error, isDemo } = useMultipleQuotes(portfolioSymbols);
	const { prices, connected } = useRealTimeUpdates(portfolioSymbols);
	const [holdings, setHoldings] = useState([]);
	const [totalValue, setTotalValue] = useState(0);
	const [totalChange, setTotalChange] = useState(0);
	const [totalChangePercent, setTotalChangePercent] = useState(0);
	useEffect(() => {
		if (quotes.length > 0) {
			const updatedHoldings = quotes.map((quote, index) => {
				const shares = [
					50,
					25,
					40,
					15
				][index];
				const currentPrice = prices[quote.symbol]?.price || quote.price;
				return {
					symbol: quote.symbol,
					name: getCompanyName(quote.symbol),
					shares,
					price: currentPrice,
					change: quote.change,
					changePercent: quote.changePercent,
					value: shares * currentPrice
				};
			});
			setHoldings(updatedHoldings);
			const newTotalValue = updatedHoldings.reduce((sum, h) => sum + h.value, 0);
			const newTotalChange = updatedHoldings.reduce((sum, h) => sum + h.change * h.shares, 0);
			const newTotalChangePercent = newTotalValue > 0 ? newTotalChange / (newTotalValue - newTotalChange) * 100 : 0;
			setTotalValue(newTotalValue);
			setTotalChange(newTotalChange);
			setTotalChangePercent(newTotalChangePercent);
		}
	}, [quotes, prices]);
	return {
		holdings,
		totalValue,
		totalChange,
		totalChangePercent,
		loading,
		error,
		connected,
		isDemo
	};
}
function getCompanyName(symbol) {
	return {
		AAPL: "Apple Inc.",
		GOOGL: "Alphabet Inc.",
		MSFT: "Microsoft Corp.",
		TSLA: "Tesla Inc."
	}[symbol] || symbol;
}
//#endregion
export { useRealTimeUpdates as n, unifiedMarketDataAPI as r, usePortfolioData as t };
