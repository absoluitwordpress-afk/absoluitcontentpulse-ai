import React, { useState } from 'react';
import { Sparkles, KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ErrorBanner, Notice, inputCls, btnPrimary } from '../components/ui';

export const SetupScreen: React.FC = () => (
  <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
    <div className="max-w-lg bg-white border border-slate-200 rounded-2xl shadow-sm p-8 space-y-3 text-sm text-slate-700">
      <h1 className="text-lg font-bold text-slate-900">Supabase is not configured</h1>
      <p>Set these environment variables in your hosting provider (or a local <code className="bg-slate-100 px-1 rounded">.env</code> file) and rebuild:</p>
      <pre className="bg-slate-900 text-slate-100 text-xs rounded-lg p-3 overflow-x-auto">{`VITE_SUPABASE_URL=https://xxxx.supabase.co\nVITE_SUPABASE_ANON_KEY=eyJ...`}</pre>
      <p className="text-xs text-slate-500">See DEPLOY.md for the full step-by-step.</p>
    </div>
  </div>
);

export const Login: React.FC = () => {
  const { signIn, signUp, resetPassword, recovering, updatePassword } = useAuth();
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in');
  const [email, setEmail] = useState(import.meta.env.VITE_DEMO === 'true' ? 'demo@absoluit.com' : '');
  const [password, setPassword] = useState(import.meta.env.VITE_DEMO === 'true' ? 'demo-password' : '');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null); setMsg(null);
    try {
      if (recovering) { await updatePassword(password); setMsg('Password updated.'); }
      else if (mode === 'in') await signIn(email, password);
      else if (mode === 'up') {
        const r = await signUp(email, password, name);
        if (r.needsConfirmation) setMsg('Account created. Check your email to confirm, then sign in.');
      } else { await resetPassword(email); setMsg('Password reset link sent — check your email.'); }
    } catch (e: any) {
      setErr(e?.message || 'Something went wrong');
    } finally { setBusy(false); }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 p-6">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl p-7 space-y-5">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-violet-500 flex items-center justify-center text-white"><Sparkles className="w-5 h-5" /></div>
          <div>
            <div className="font-bold text-slate-900 leading-none">Absoluit</div>
            <div className="text-[11px] text-blue-600 font-medium">ContentPulse AI</div>
          </div>
        </div>
        <div>
          <h1 className="text-lg font-bold text-slate-900">{recovering ? 'Set a new password' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create your account' : 'Reset password'}</h1>
          <p className="text-xs text-slate-500">Turn your marketing data into smarter content decisions.</p>
        </div>
        <form onSubmit={submit} className="space-y-3">
          {mode === 'up' && !recovering && <input className={inputCls} placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} required />}
          {!recovering && <input type="email" className={inputCls} placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />}
          {(mode !== 'reset' || recovering) && (
            <input type="password" className={inputCls} placeholder={recovering ? 'New password' : 'Password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} />
          )}
          <ErrorBanner message={err} />
          <Notice message={msg} />
          <button disabled={busy} className={`${btnPrimary} w-full py-2.5`}>
            <KeyRound className="w-4 h-4" />
            {busy ? 'Please wait…' : recovering ? 'Update password' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}
          </button>
        </form>
        {!recovering && (
          <div className="flex justify-between text-xs text-blue-600">
            {mode !== 'in' ? <button onClick={() => { setMode('in'); setErr(null); setMsg(null); }}>Back to sign in</button> : <button onClick={() => { setMode('up'); setErr(null); }}>Create account</button>}
            {mode === 'in' && <button onClick={() => { setMode('reset'); setErr(null); }}>Forgot password?</button>}
          </div>
        )}
      </div>
    </div>
  );
};
