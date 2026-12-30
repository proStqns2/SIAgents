import { Link } from '@tanstack/react-router';
import { useAuth } from '../lib/auth';
import { SiteIcon } from './SiteIcon';

export function AccountButton({ compact = false }: { compact?: boolean }) {
  const { user, loading } = useAuth();
  const label = loading ? 'Compte…' : user ? 'Paramètres' : 'Sign in';
  return <Link
    to={user ? '/settings' : '/auth'}
    className="account-entry-link"
    aria-label={user ? 'Ouvrir les Paramètres du compte' : 'Se connecter ou créer un compte'}
    title={user?.email ?? 'Sign in / Sign up'}
  >
    <SiteIcon name="profile" size={compact ? 15 : 17} />
    {!compact && <span>{label}</span>}
  </Link>;
}
