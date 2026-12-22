export type RiskMode = 'percent' | 'fixed';
export type Direction = 'long' | 'short';

function isFinitePositive(n: unknown): n is number {
	return typeof n === 'number' && Number.isFinite(n) && n > 0;
}
function isFiniteNum(n: unknown): n is number {
	return typeof n === 'number' && Number.isFinite(n);
}

export interface PositionSizeInput {
	equity: number;
	riskMode: RiskMode;
	riskValue: number;
	entry: number;
	stop: number;
}
export interface PositionSizeResult {
	riskAmount: number;
	shares: number;
	positionValue: number;
	equityAtRiskPct: number;
	perShareRisk: number;
}
export function positionSize(input: PositionSizeInput): PositionSizeResult | null {
	const { equity, riskMode, riskValue, entry, stop } = input;
	if (!isFinitePositive(equity)) return null;
	if (!isFinitePositive(riskValue)) return null;
	if (!isFinitePositive(entry)) return null;
	if (!isFinitePositive(stop)) return null;
	if (entry === stop) return null;
	const riskAmount = riskMode === 'percent' ? (equity * riskValue) / 100 : riskValue;
	if (!(riskAmount > 0)) return null;
	const perShareRisk = Math.abs(entry - stop);
	const shares = riskAmount / perShareRisk;
	const positionValue = shares * entry;
	const equityAtRiskPct = (riskAmount / equity) * 100;
	return { riskAmount, shares, positionValue, equityAtRiskPct, perShareRisk };
}

export interface PnlInput {
	direction: Direction;
	entry: number;
	exit: number;
	shares: number;
	fees?: number;
}
export interface PnlResult {
	gross: number;
	grossPct: number;
	net: number;
	/** Net return on the money invested: `net / (entry × shares)` as %. */
	netPct: number;
}
export function pnl(input: PnlInput): PnlResult | null {
	const { direction, entry, exit, shares, fees = 0 } = input;
	if (!isFinitePositive(entry)) return null;
	if (!isFinitePositive(shares)) return null;
	if (!isFiniteNum(exit)) return null;
	if (!isFiniteNum(fees) || fees < 0) return null;
	const diff = direction === 'long' ? exit - entry : entry - exit;
	const gross = diff * shares;
	const grossPct = (diff / entry) * 100;
	const net = gross - fees;
	const netPct = (net / (entry * shares)) * 100;
	return { gross, grossPct, net, netPct };
}

export interface RiskRewardInput {
	entry: number;
	target: number;
	stop: number;
}
export interface RiskRewardResult {
	risk: number;
	reward: number;
	ratio: number;
	toTargetPct: number;
	toStopPct: number;
}
export function riskReward(input: RiskRewardInput): RiskRewardResult | null {
	const { entry, target, stop } = input;
	if (!isFinitePositive(entry)) return null;
	if (!isFiniteNum(target)) return null;
	if (!isFiniteNum(stop)) return null;
	if (target === entry || stop === entry) return null;
	const reward = target - entry;
	const risk = entry - stop;
	if (reward === 0 || risk === 0) return null;
	if (reward * risk <= 0) return null;
	return {
		risk,
		reward,
		ratio: Math.abs(reward / risk),
		toTargetPct: ((target - entry) / entry) * 100,
		toStopPct: ((stop - entry) / entry) * 100
	};
}
