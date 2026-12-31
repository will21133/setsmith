// Connect an AI assistant (MCP), logo, saved-file toast, copy block.
import { useEffect, useState } from 'react';
import { Copy } from 'lucide-react';
import { api, type Info, type Saved } from './api.ts';
import { t, errText } from './i18n.ts';
import { Modal, toast } from './ui.tsx';
import { ONLINE } from './online.tsx';

export function Logo({ small }: { small?: boolean }) {
  return (
    <span className={`logo${small ? ' small' : ''}`}>
      <svg width={small ? 18 : 22} height={small ? 18 : 22} viewBox="0 0 32 32" aria-hidden>
        <rect x="1" y="1" width="30" height="30" rx="7" fill="#1b5e78" />
        <circle cx="12.4" cy="16" r="6.6" fill="#f4f8fa" />
        <circle cx="19.6" cy="16" r="6.6" fill="none" stroke="#f0b45a" strokeWidth="2.4" />
      </svg>
      {!small && <span className="logo-text">Setsmith</span>}
    </span>
  );
}

export function savedToast(r: Saved) {
  toast(t('savedTo', { name: r.name }), 'info', ONLINE ? undefined : { label: t('showInFolder'), run: () => void api.reveal(r.path) });
}

export function CopyBlock({ text }: { text: string }) {
  const copy = () => {
    const done = () => toast(t('copied'));
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, () => toast(t('copyFailed'), 'error'));
    else toast(t('copyFailed'), 'error');
  };
  return (
    <div className="code">
      <pre>{text}</pre>
      <button type="button" className="icon-btn" title={t('copy')} aria-label={t('copy')} onClick={copy}>
        <Copy size={13} />
      </button>
    </div>
  );
}

export function AIDialog({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<Info | null>(null);
  useEffect(() => {
    api.info().then(setInfo, (e) => toast(errText(e), 'error'));
  }, []);
  const json = info ? JSON.stringify({ mcpServers: { setsmith: { command: info.mcp.command, args: info.mcp.args, env: info.mcp.env } } }, null, 2) : '';
  const q = (s: string) => (/[\s"'\\]/.test(s) ? `"${s.replace(/(["\\])/g, '\\$1')}"` : s);
  const cli = info ? `claude mcp add setsmith ${Object.entries(info.mcp.env).map(([k, v]) => `-e ${k}=${q(v)}`).join(' ')} -- ${[info.mcp.command, ...info.mcp.args].map(q).join(' ')}` : '';
  return (
    <Modal title={t('aiTitle')} onClose={onClose} width={660}>
      <p>{t('aiIntro')}</p>
      <p className="muted small">{t('aiPrivacy')}</p>
      {info && (
        <>
          <h3>{t('claudeDesktop')}</h3>
          <p className="muted small">{t('claudeDesktopHint')}</p>
          <CopyBlock text={json} />
          <h3>{t('claudeCode')}</h3>
          <CopyBlock text={cli} />
          <h3>{t('tryAsking')}</h3>
          <p className="quote">{t('aiExample1')}</p>
          <p className="quote">{t('aiExample2')}</p>
        </>
      )}
    </Modal>
  );
}

