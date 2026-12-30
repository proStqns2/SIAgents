import { useState, type FormEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { AlertCircle, ArrowRight, CheckCircle2, LockKeyhole, Mail, LogIn, UserPlus } from 'lucide-react';
import { PlatformShell } from '../../components/PlatformShell';
import { useAuth } from '../../lib/auth';
import './account.css';

export function AuthPage() {
  const { user, loading, configured, signIn, signUp, signOut } = useAuth();
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setMessage(null);
    if (!email.trim() || !email.includes('@')) {
      setError('Saisissez une adresse e-mail valide.');
      return;
    }
    if (password.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }
    setPending(true);
    try {
      const result = mode === 'signIn' ? await signIn(email, password) : await signUp(email, password);
      setError(result.error);
      setMessage(result.message);
      if (!result.error && mode === 'signUp') setPassword('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Le service Supabase est momentanément inaccessible.');
    } finally {
      setPending(false);
    }
  };

  return <PlatformShell active="auth" className="account-shell"><main className="account-page">
    <section className="account-intro">
      <p className="eyebrow"><span className="live-dot" /> RYAD INDUSTRIES · COMPTE</p>
      <h1>Votre atelier,<br /><span>partout.</span></h1>
      <p>Connectez-vous pour retrouver votre espace Supabase personnel et gérer votre compte.</p>
      <div className="account-benefits"><span><CheckCircle2 size={15} /> Session sécurisée</span><span><CheckCircle2 size={15} /> Espace personnel Supabase</span><span><CheckCircle2 size={15} /> Paramètres centralisés</span></div>
    </section>
    <section className="account-card" aria-labelledby="auth-title">
      {loading ? <div className="account-state" role="status">Vérification de la session…</div> : user ? <div className="account-state">
        <span className="account-avatar" aria-hidden="true">{user.email?.slice(0, 1).toUpperCase() ?? 'U'}</span>
        <p className="eyebrow">SESSION ACTIVE</p><h2 id="auth-title">Bonjour {user.email}</h2>
        <p>Votre compte Supabase est connecté à cet atelier.</p>
        <Link to="/settings" className="account-primary">Ouvrir les Paramètres <ArrowRight size={15} /></Link>
        <button type="button" className="account-secondary" onClick={() => void signOut()}>Se déconnecter</button>
      </div> : <>
        <div className="account-card-heading"><p className="eyebrow">{mode === 'signIn' ? 'SIGN IN' : 'SIGN UP'}</p><h2 id="auth-title">{mode === 'signIn' ? 'Heureux de vous revoir.' : 'Créez votre compte.'}</h2><p>{mode === 'signIn' ? 'Utilisez votre e-mail et votre mot de passe.' : 'Un compte Supabase vous permet de conserver vos espaces de travail.'}</p></div>
        {!configured && <div className="account-notice" role="status"><strong>Authentification à configurer</strong><p>Renseignez les variables publiques <code>VITE_SUPABASE_URL</code> et <code>VITE_SUPABASE_ANON_KEY</code> dans Vercel. La clé service reste côté serveur.</p></div>}
        <form className="account-form" onSubmit={(event) => void submit(event)}>
          <label htmlFor="auth-email"><Mail size={14} /> Adresse e-mail</label>
          <input id="auth-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="vous@exemple.com" required />
          <label htmlFor="auth-password"><LockKeyhole size={14} /> Mot de passe</label>
          <input id="auth-password" type="password" autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="6 caractères minimum" required minLength={6} />
          {error && <p className="account-error" role="alert"><AlertCircle size={15} /> {error}</p>}
          {message && <p className="account-success" role="status"><CheckCircle2 size={15} /> {message}</p>}
          <button type="submit" className="account-primary" disabled={pending || !configured}>{pending ? (mode === 'signIn' ? 'Connexion…' : 'Création…') : mode === 'signIn' ? <><LogIn size={15} /> Se connecter</> : <><UserPlus size={15} /> Créer un compte</>}</button>
        </form>
        <div className="account-switch"><span>{mode === 'signIn' ? 'Pas encore de compte ?' : 'Déjà inscrit ?'}</span><button type="button" onClick={() => { setMode(mode === 'signIn' ? 'signUp' : 'signIn'); setError(null); setMessage(null); }}>{mode === 'signIn' ? 'Créer un compte' : 'Se connecter'}</button></div>
        <Link to="/" className="account-back">← Retour au Hub</Link>
      </>}
    </section>
  </main></PlatformShell>;
}
