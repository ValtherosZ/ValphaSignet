import { useEffect, useState } from '@lynx-js/react';
import type { GatewayStatus } from './lib/gateway';
import { checkGateway, GATEWAY_URL } from './lib/gateway';
import './app.css';

const STATUS_LABEL: Record<GatewayStatus, string> = {
  checking: 'Checking gateway…',
  online: 'Gateway online',
  offline: 'Gateway unreachable',
};

const STATUS_COLOR: Record<GatewayStatus, string> = {
  checking: '#eab308',
  online: '#22c55e',
  offline: '#ef4444',
};

export function App() {
  const [status, setStatus] = useState<GatewayStatus>('checking');

  useEffect(() => {
    let cancelled = false;
    checkGateway().then((ok) => {
      if (!cancelled) setStatus(ok ? 'online' : 'offline');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <view class="page">
      <view class="header">
        <text class="logo">ValphaSignet</text>
        <text class="tagline">Market intelligence, native in your hands</text>
      </view>

      <view class="card">
        <view class="dot" style={{ backgroundColor: STATUS_COLOR[status] }} />
        <view class="card-text">
          <text class="card-title">{STATUS_LABEL[status]}</text>
          <text class="card-sub">{GATEWAY_URL.replace('https://', '')}</text>
        </view>
      </view>

      <view class="section">
        <text class="section-title">COMING NEXT</text>
        <text class="section-item">• Live quotes & watchlist</text>
        <text class="section-item">• Portfolio & P&L</text>
        <text class="section-item">• Price alerts & LINE delivery</text>
      </view>

      <view class="footer">
        <text class="footer-text">Phase M1 · skeleton</text>
      </view>
    </view>
  );
}
