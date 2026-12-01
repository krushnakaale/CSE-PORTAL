import { AuthWorkspace } from './AuthWorkspace';
import { User } from '../../types';

/** Backward-compatible export preserving `/login` consumers onto the unified `/auth` UI. */
export function LoginPage({ onLogin }: { onLogin: (user: User) => void }) {
  return <AuthWorkspace onLogin={onLogin} defaultMode="login" />;
}
