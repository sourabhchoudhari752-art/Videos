import React, { useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';

interface LoginViewProps {
  onSuccess: (username: string) => void;
  deletedMessage?: string | null;
}

export const LoginView: React.FC<LoginViewProps> = ({ onSuccess, deletedMessage }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Enter both username and password.');
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: { username: string } }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });
      setAuthToken(data.token);
      setPassword('');
      onSuccess(data.user.username);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0D10] text-zinc-100 grid lg:grid-cols-12">
      {/* Left Hardware Showcase Panel */}
      <div className="relative hidden lg:flex lg:col-span-7 flex-col justify-between p-12 overflow-hidden border-r border-white/5">
        <img
          src="/src/assets/images/login_backdrop_1798106299147.jpg"
          alt="Lenovo brushed dark hardware surface"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D10] via-[#0B0D10]/55 to-[#0B0D10]/35" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-rose-600 flex items-center justify-center font-display font-bold text-white text-lg">
            L
          </div>
          <span className="font-display font-semibold tracking-wide text-white text-lg">
            LENOVO OFFLINE HUB
          </span>
        </div>

        <div className="relative z-10 max-w-xl">
          <h1 className="text-4xl xl:text-5xl font-semibold text-white tracking-tight leading-tight">
            Private Entertainment Without Internet
          </h1>
          <p className="text-zinc-300 mt-4 text-base leading-relaxed">
            350 playable local games, a sandboxed multi-language code studio, personal video and music libraries, and managed local storage on your own machine.
          </p>
          <div className="mt-8 flex items-center gap-6 text-xs text-zinc-400">
            <span>350 Built-in Games</span>
            <span aria-hidden="true">·</span>
            <span>Local SQLite Library</span>
            <span aria-hidden="true">·</span>
            <span>100 GB Target Budget</span>
          </div>
        </div>
      </div>

      {/* Right Single-Account Login Form */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-12 bg-[#0E1015]">
        <div className="w-full max-w-md">
          <div className="flex lg:hidden items-center gap-2.5 mb-8">
            <div className="w-8 h-8 rounded-lg bg-rose-600 flex items-center justify-center font-display font-bold text-white">
              L
            </div>
            <span className="font-display font-semibold text-white tracking-wide">
              LENOVO OFFLINE HUB
            </span>
          </div>

          <div className="mb-8">
            <div className="inline-flex items-center gap-2 text-xs text-zinc-400 mb-3">
              <Lock className="w-3.5 h-3.5 text-rose-500" />
              <span>Private Owner Sign-In</span>
            </div>
            <h2 className="text-2xl font-semibold text-white">Sign in to continue</h2>
            <p className="text-sm text-zinc-400 mt-1.5">
              This hub is locked to a single private local account.
            </p>
          </div>

          {deletedMessage && (
            <div className="mb-5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{deletedMessage}</span>
            </div>
          )}

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="hub-user" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Username
              </label>
              <input
                id="hub-user"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                className="w-full px-4 py-3 rounded-xl bg-[#151921] border border-white/10 text-white placeholder-zinc-500 text-sm focus:outline-none focus:border-rose-500 transition-colors"
                required
              />
            </div>

            <div>
              <label htmlFor="hub-pass" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="hub-pass"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full px-4 py-3 pr-11 rounded-xl bg-[#151921] border border-white/10 text-white placeholder-zinc-500 text-sm focus:outline-none focus:border-rose-500 transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200 p-1"
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {loading ? 'Verifying...' : 'Unlock Entertainment Hub'}
            </button>
          </form>

          <p className="mt-8 text-xs text-zinc-500 leading-relaxed">
            No registration, guest access, or cloud accounts are enabled. Sessions remain strictly in memory and are cleared immediately upon logout.
          </p>
        </div>
      </div>
    </div>
  );
};
