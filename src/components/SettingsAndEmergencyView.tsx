import React, { useState } from 'react';
import { AlertOctagon, ShieldAlert, Trash2, Volume2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { clearAllBrowserCaches } from '../lib/indexedDb';
import { soundEngine } from '../lib/sound';
import { formatBytes } from '../lib/format';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  username: string;
  onlyEmergency?: boolean;
  onEmergencyComplete: (summaryMessage: string) => void;
}

export const SettingsAndEmergencyView: React.FC<SettingsViewProps> = ({
  username,
  onlyEmergency = false,
  onEmergencyComplete,
}) => {
  const [defaultVol, setDefaultVol] = useState(soundEngine.getVolume());
  const [step, setStep] = useState<'idle' | 'confirm' | 'wiping'>('idle');
  const [password, setPassword] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [progressMsg, setProgressMsg] = useState('');

  const handleEmergencyDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (confirmText !== 'DELETE ALL') {
      setError('You must type DELETE ALL exactly in uppercase.');
      return;
    }
    if (!password) {
      setError('Enter your login password to authorize deletion.');
      return;
    }

    setStep('wiping');
    setProgressMsg('Verifying credentials and wiping local managed files and SQLite database...');
    try {
      const res = await apiFetch<{
        ok: boolean;
        deletedFiles: number;
        freedBytes: number;
        message: string;
      }>('/api/emergency-delete', {
        method: 'POST',
        body: JSON.stringify({ password, confirmationText: confirmText }),
      });

      setProgressMsg('Clearing IndexedDB, offline caches, and Service Worker storage...');
      await clearAllBrowserCaches();

      setPassword('');
      setConfirmText('');
      onEmergencyComplete(
        `Emergency wipe complete. Removed ${res.deletedFiles} files and freed ${formatBytes(res.freedBytes)} from managed storage.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Emergency deletion failed.');
      setStep('confirm');
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold text-white">
          {onlyEmergency ? 'Emergency — Delete All Data' : 'Settings'}
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          {onlyEmergency
            ? 'Permanently wipe all application-managed files, media, code projects, and local database records.'
            : 'Manage offline installation, audio preferences, and private hub security.'}
        </p>
      </div>

      {!onlyEmergency && (
        <>
          <div className="surface-panel rounded-2xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-white">Account & Security</h2>
            <div className="flex items-center justify-between text-sm py-2 border-b border-white/5">
              <span className="text-zinc-400">Owner Account</span>
              <span className="font-mono text-white">{username}</span>
            </div>
            <div className="flex items-center justify-between text-sm py-2 border-b border-white/5">
              <span className="text-zinc-400">Password Storage</span>
              <span className="text-emerald-400 text-xs">Salted scrypt hash (server-side)</span>
            </div>
            <div className="flex items-center justify-between text-sm py-2">
              <span className="text-zinc-400">Multi-account / Guest Login</span>
              <span className="text-zinc-300 text-xs">Disabled</span>
            </div>
          </div>

          <div className="surface-panel rounded-2xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-white">Offline Audio & Installation</h2>
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-sm text-zinc-300">
                <Volume2 className="w-4 h-4 text-zinc-400" />
                <span>Game Sound Volume</span>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={defaultVol}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setDefaultVol(v);
                    soundEngine.setVolume(v);
                    soundEngine.setMuted(v === 0);
                  }}
                  className="w-36 accent-rose-600"
                />
                <span className="font-mono text-xs text-zinc-400 w-10 text-right tabular-nums">
                  {Math.round(defaultVol * 100)}%
                </span>
              </div>
            </div>
            <div className="pt-2 flex items-center justify-between gap-4 border-t border-white/5">
              <div>
                <div className="text-sm text-zinc-200">Desktop & Offline App</div>
                <div className="text-xs text-zinc-500">Install to launch without browser chrome and cache assets offline.</div>
              </div>
              <PWAInstallButton />
            </div>
          </div>
        </>
      )}

      {/* Emergency Delete All Zone */}
      <div className="rounded-2xl bg-rose-950/25 border border-rose-500/35 p-6 space-y-4">
        <div className="flex items-start gap-3">
          <AlertOctagon className="w-6 h-6 text-rose-500 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-lg font-semibold text-rose-200">EMERGENCY — DELETE ALL DATA</h2>
            <p className="text-xs text-rose-200/80 mt-1 leading-relaxed">
              This permanently removes all application-managed data inside the hub’s dedicated storage folder only. Files elsewhere on your computer are never touched.
            </p>
          </div>
        </div>

        <ul className="text-xs text-zinc-300 grid sm:grid-cols-2 gap-1.5 pl-9 list-disc">
          <li>Imported HTML5 games & game projects</li>
          <li>Game progress, scores, favorites & history</li>
          <li>Saved source code projects</li>
          <li>Imported videos, lectures & thumbnails</li>
          <li>Imported music & audio files</li>
          <li>Playlists, settings & SQLite database</li>
        </ul>

        {step === 'idle' && (
          <button
            onClick={() => { setError(null); setStep('confirm'); }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            Start Emergency Wipe
          </button>
        )}

        {step === 'confirm' && (
          <form onSubmit={handleEmergencyDelete} className="space-y-4 pt-3 border-t border-rose-500/25">
            <div className="flex items-start gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>This action cannot be undone. Confirm with your owner password and type DELETE ALL below.</span>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-rose-500/20 border border-rose-500/40 text-xs text-rose-200">
                {error}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-300 mb-1">Owner Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0c0f14] border border-white/15 text-sm text-white focus:outline-none focus:border-rose-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-300 mb-1">Type DELETE ALL</label>
                <input
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="DELETE ALL"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0c0f14] border border-white/15 text-sm font-mono text-white focus:outline-none focus:border-rose-500"
                  required
                />
              </div>
            </div>

            <div className="flex gap-3">
              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold"
              >
                Permanently Delete Everything
              </button>
              <button
                type="button"
                onClick={() => { setStep('idle'); setPassword(''); setConfirmText(''); setError(null); }}
                className="px-4 py-2.5 rounded-lg bg-[#1a1f29] hover:bg-[#252c3b] text-zinc-200 text-sm"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {step === 'wiping' && (
          <div className="p-4 rounded-xl bg-[#0c0f14] border border-rose-500/30 space-y-2">
            <div className="text-sm font-medium text-rose-200">{progressMsg}</div>
            <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
              <div className="h-full bg-rose-600 w-3/4 animate-pulse rounded-full" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
