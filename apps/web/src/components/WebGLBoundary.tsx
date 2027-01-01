import { Component, useCallback, useMemo, useState, type ReactNode } from 'react';

/**
 * Détecte WebGL sans afficher d'erreur de console ou de canvas fantôme.
 * Le contexte de test est libéré immédiatement ; le canvas de rendu n'est pas
 * créé tant que cette vérification n'a pas réussi.
 */
export function webglSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const canvas = document.createElement('canvas');
  try {
    const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!context) return false;
    const loseContext = (context as WebGLRenderingContext).getExtension?.('WEBGL_lose_context');
    loseContext?.loseContext();
    return true;
  } catch {
    return false;
  }
}

interface ErrorBoundaryProps {
  children: ReactNode;
  onError: (message: string) => void;
}

interface ErrorBoundaryState {
  failed: boolean;
}

class WebGLErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: Error): void {
    // L'erreur reste visible dans l'UI ; elle n'est pas masquée par un
    // fallback silencieux. Aucun secret ou détail de configuration n'est journalise ici.
    this.props.onError(error.message || 'Le rendu WebGL a échoué.');
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

export interface WebGLBoundaryProps {
  children: ReactNode;
  fallback: (message: string, retry: () => void) => ReactNode;
  onError?: (message: string) => void;
}

/**
 * Boundary réutilisable pour les viewports 3D. Il couvre la détection de
 * WebGL et les erreurs de rendu React ; les pertes de contexte sont gérées par
 * le viewport via l'événement natif `webglcontextlost`.
 */
export function WebGLBoundary({ children, fallback, onError }: WebGLBoundaryProps) {
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const supported = useMemo(() => webglSupported(), [attempt]);
  const retry = useCallback(() => {
    setError(null);
    setAttempt((value) => value + 1);
  }, []);
  const reportError = useCallback((message: string) => {
    setError(message);
    onError?.(message);
  }, [onError]);

  if (!supported) {
    return <>{fallback('WebGL est indisponible dans ce navigateur ou sur cet appareil.', retry)}</>;
  }
  if (error) return <>{fallback(error, retry)}</>;
  return <WebGLErrorBoundary key={attempt} onError={reportError}>{children}</WebGLErrorBoundary>;
}
