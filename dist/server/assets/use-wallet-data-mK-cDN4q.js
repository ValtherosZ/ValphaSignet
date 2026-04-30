import { n as useRealTimeUpdates } from "./use-market-data-ffBtppuJ.js";
import { useCallback, useEffect, useMemo, useState } from "react";
//#region src/hooks/use-live-price.ts
function useLivePrices(symbols) {
	const memoized = useMemo(() => symbols.filter(Boolean), [symbols.join(",")]);
	const { prices } = useRealTimeUpdates(memoized);
	const result = {};
	for (const sym of memoized) if (prices[sym]?.price) result[sym] = prices[sym].price;
	return result;
}
//#endregion
//#region src/hooks/use-wallet-data.ts
function useWalletData() {
	const [positions, setPositions] = useState([]);
	const [strategies, setStrategies] = useState([]);
	const [closedTrades, setClosedTrades] = useState([]);
	const [cash, setCash] = useState(5e4);
	const [loading, setLoading] = useState(true);
	const load = useCallback(async () => {
		try {
			const res = await fetch("/api/assets");
			if (!res.ok) return;
			const data = await res.json();
			setPositions(data.positions || []);
			setStrategies(data.strategies || []);
			setClosedTrades(data.closedTrades || []);
			setCash(data.cash ?? 5e4);
		} catch (err) {
			console.error("Failed to load wallet:", err);
		} finally {
			setLoading(false);
		}
	}, []);
	useEffect(() => {
		load();
		const interval = setInterval(load, 3e4);
		return () => clearInterval(interval);
	}, [load]);
	return {
		positions,
		strategies,
		closedTrades,
		cash,
		loading,
		reload: load,
		livePrices: useLivePrices(positions.map((p) => p.symbol))
	};
}
//#endregion
export { useLivePrices as n, useWalletData as t };
