import { useState } from '@lynx-js/react';
import { setToken, verifyToken } from './lib/auth';

export function ConnectScreen({ onError }: { onError: (msg: string) => void }) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const onChangeText = (e: { detail: { value: string } }) => {
    setDraft(e.detail.value);
  };

  const connect = async () => {
    const t = draft.trim();
    if (!t || busy) return;
    setBusy(true);
    const session = await verifyToken(t);
    setBusy(false);
    if (session) {
      setToken(t);
    } else {
      onError(
        'Token rejected — generate a fresh one in the web app (Settings → Mobile app).',
      );
    }
  };

  return (
    <view class="page">
      <view class="header">
        <text class="logo">ValphaSignet</text>
        <text class="tagline">Connect your account</text>
      </view>

      <view class="card">
        <text class="card-title">Paste your mobile token</text>
        <text class="card-sub">
          On the web app: Settings → Mobile app → Generate token, then paste it
          here.
        </text>
        <input
          class="token-input"
          bindinput={onChangeText}
          placeholder="vat_…"
          placeholder-color="#52525b"
        />
        <view
          class={`connect-btn ${busy || !draft ? 'disabled' : ''}`}
          bindtap={connect}
        >
          <text class="connect-btn-text">
            {busy ? 'Verifying…' : 'Connect'}
          </text>
        </view>
      </view>

      <view class="footer">
        <text class="footer-text">Token is valid 90 days · Phase M2</text>
      </view>
    </view>
  );
}
