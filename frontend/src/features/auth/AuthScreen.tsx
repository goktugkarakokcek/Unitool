import { useState } from 'react';
import { Download, LogIn, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import {
  downloadLegacyBackupJSON,
  getLegacySummaryCounts,
  hasPendingLegacyData,
} from '../../lib/legacyStorage';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

export function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const hasLegacy = hasPendingLegacyData();
  const legacySummary = hasLegacy ? getLegacySummaryCounts() : null;

  function formatAuthError(rawMessage: string): string {
    const lower = rawMessage.toLowerCase();
    if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('load failed')) {
      return 'Kimlik doğrulama sunucusuna ulaşılamadı. İnternet bağlantını veya Supabase proje durumunu kontrol et.';
    }
    if (lower.includes('invalid login credentials')) {
      return 'E-posta veya şifre hatalı.';
    }
    if (lower.includes('email not confirmed')) {
      return 'Giriş yapmadan önce e-posta kutundaki doğrulama bağlantısını onaylamalısın.';
    }
    if (lower.includes('user already registered')) {
      return 'Bu e-posta adresi zaten kayıtlı. "Giriş Yap" sekmesini kullanabilirsin.';
    }
    return rawMessage;
  }

  async function handleEmailAuth(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);

    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) setErrorMsg(formatAuthError(error.message));
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) {
          setErrorMsg(formatAuthError(error.message));
        } else if (!data.session) {
          setInfoMsg('Kayıt oluşturuldu! E-posta kutundaki doğrulama bağlantısına tıklayıp giriş yapabilirsin.');
        }
      }
    } catch {
      setErrorMsg('Kimlik doğrulama servisine ulaşılamadı. İnternet bağlantını kontrol et.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setErrorMsg(null);
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
        },
      });
      if (error) {
        setErrorMsg(error.message);
        setLoading(false);
      }
    } catch {
      setErrorMsg('Google girişi başlatılamadı.');
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#090d16] px-4 py-8 text-slate-50">
      <div className="mx-auto max-w-md space-y-5">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center pt-4">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-xl font-black text-white shadow-lg shadow-indigo-950/60">
            UT
          </div>
          <h1 className="text-2xl font-black tracking-tight text-white">UniTool</h1>
          <p className="mt-1 text-xs text-slate-400">
            Bulut senkronizasyonlu akademik kontrol asistanı (Web & Mobil uyumlu)
          </p>
        </div>

        {/* Pending Legacy Data Notice */}
        {hasLegacy && legacySummary && (
          <div className="rounded-2xl border border-indigo-500/40 bg-gradient-to-br from-indigo-950/70 to-slate-900 p-4 shadow-lg space-y-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <div>
                <h2 className="text-sm font-bold text-white">
                  Mevcut verilerini hesabına aktarmak için giriş yap
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  Bu cihazda önceki UniTool sürümünden kayıtlı verilerin tespit edildi. Giriş yaptığında tüm derslerin ve devamsızlık kayıtların güvenle bulut hesabına aktarılacak.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-slate-950/80 p-2.5 text-center text-[11px]">
              <div>
                <span className="block text-slate-400">Ders</span>
                <strong className="text-sm text-white">{legacySummary.courses}</strong>
              </div>
              <div>
                <span className="block text-slate-400">Program</span>
                <strong className="text-sm text-indigo-300">{legacySummary.scheduleItems}</strong>
              </div>
              <div>
                <span className="block text-slate-400">GPA / Sınav</span>
                <strong className="text-sm text-emerald-400">
                  {legacySummary.gpaCourses + legacySummary.savedExams}
                </strong>
              </div>
            </div>

            <button
              type="button"
              onClick={downloadLegacyBackupJSON}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-400/30 bg-slate-900 px-3 py-2.5 text-xs font-semibold text-indigo-300 transition active:scale-98 hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              Verilerimi JSON Olarak İndir (Yedek)
            </button>
          </div>
        )}

        {/* Supabase Env Warning */}
        {!isSupabaseConfigured && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
            <strong>Yapılandırma Eksik:</strong> <code>frontend/.env</code> dosyasında{' '}
            <code>VITE_SUPABASE_URL</code> ve <code>VITE_SUPABASE_ANON_KEY</code> tanımlı olmalıdır.
          </div>
        )}

        {/* Auth Card */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl space-y-4">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`rounded-lg py-2 text-xs font-bold transition ${
                mode === 'login' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400'
              }`}
            >
              Giriş Yap
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMsg(null);
              }}
              className={`rounded-lg py-2 text-xs font-bold transition ${
                mode === 'signup' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400'
              }`}
            >
              Hesap Oluştur
            </button>
          </div>

          <button
            type="button"
            disabled={loading || !isSupabaseConfigured}
            onClick={handleGoogleLogin}
            className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-700 bg-white px-4 py-3 text-xs font-bold text-slate-900 shadow transition active:scale-98 disabled:opacity-50"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            Google ile Devam Et
          </button>

          <div className="flex items-center gap-3 text-[11px] text-slate-500">
            <div className="h-px flex-1 bg-slate-800" />
            <span>veya E-posta ile</span>
            <div className="h-px flex-1 bg-slate-800" />
          </div>

          <form onSubmit={handleEmailAuth} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">E-posta</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ornek@uni.edu.tr"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 py-2.5 pr-3.5 pl-9 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Şifre</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="En az 6 karakter"
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {errorMsg && (
              <p className="rounded-xl border border-rose-500/30 bg-rose-950/40 px-3 py-2 text-xs text-rose-300">
                {errorMsg}
              </p>
            )}
            {infoMsg && (
              <p className="rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-300">
                {infoMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || !isSupabaseConfigured}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 text-xs font-bold text-white shadow-lg transition active:scale-98 disabled:opacity-50"
            >
              {mode === 'login' ? <LogIn className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
              {loading
                ? 'İşleniyor...'
                : mode === 'login'
                  ? 'E-posta ile Giriş Yap'
                  : 'Kayıt Ol ve Başla'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
