import { useEffect, useRef, useState } from 'react';
import type { PixelStreaming as PixelStreamingClient } from '@epicgames-ps/lib-pixelstreamingfrontend-ue5.8';
import { Play, X } from '@nexus-cad/icons';
import { browserSignalingUrl } from './catalog';
import { saveEngineRuntime } from './engine-runtime';
import { useEngineRuntimeUrl } from './use-engine-runtime';

type StreamStatus = 'Déconnecté' | 'Connexion' | 'Connecté';

export function PixelStream({ onLog }: { onLog?: (message: string, kind?: 'info' | 'error' | 'success') => void }) {
  const configuredUrl = useEngineRuntimeUrl('unreal');
  const [url, setUrl] = useState(() => configuredUrl ?? '');
  const [status, setStatus] = useState<StreamStatus>('Déconnecté');
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<PixelStreamingClient | null>(null);
  const connectionRef = useRef(0);
  const activeRef = useRef(false);
  const logRef = useRef(onLog);
  logRef.current = onLog;

  const log = (message: string, kind: 'info' | 'error' | 'success' = 'info') => logRef.current?.(message, kind);

  useEffect(() => {
    if (configuredUrl) setUrl(configuredUrl);
  }, [configuredUrl]);

  useEffect(() => () => {
    connectionRef.current += 1;
    activeRef.current = false;
    const stream = streamRef.current;
    streamRef.current = null;
    stream?.disconnect();
  }, []);

  const connect = async () => {
    const safeUrl = browserSignalingUrl(url);
    if (!safeUrl) {
      setError('URL de signalisation invalide. Utilisez une URL wss:// publique ou passez par un proxy WebSocket.');
      return;
    }
    const persistence = saveEngineRuntime('unreal', safeUrl);
    if (!persistence.ok) {
      setError(persistence.error);
      return;
    }
    const connectionId = ++connectionRef.current;
    activeRef.current = false;
    const previousStream = streamRef.current;
    streamRef.current = null;
    previousStream?.disconnect();
    containerRef.current?.replaceChildren();
    activeRef.current = true;
    setStatus('Connexion');
    setError(null);
    try {
      const { Config, PixelStreaming, TextParameters } = await import('@epicgames-ps/lib-pixelstreamingfrontend-ue5.8');
      if (connectionRef.current !== connectionId || !activeRef.current || !containerRef.current) return;
      const config = new Config({
        initialSettings: {
          AutoConnect: false,
          AutoPlayVideo: true,
          StartVideoMuted: true,
          WaitForStreamer: true,
        },
      });
      config.setTextSetting(TextParameters.SignallingServerUrl, safeUrl);
      const stream = new PixelStreaming(config, { videoElementParent: containerRef.current });
      streamRef.current = stream;
      const isCurrentStream = () => connectionRef.current === connectionId && activeRef.current && streamRef.current === stream;
      stream.addEventListener('webRtcConnecting', () => {
        if (isCurrentStream()) setStatus('Connexion');
      });
      stream.addEventListener('webRtcConnected', () => {
        if (!isCurrentStream()) return;
        setStatus('Connecté');
        log('WebRTC Pixel Streaming connecté.', 'success');
      });
      stream.addEventListener('playStreamRejected', () => {
        if (isCurrentStream()) setError('Lecture automatique refusée par le navigateur. Interagissez avec le lecteur puis réessayez.');
      });
      stream.addEventListener('webRtcFailed', () => {
        if (!isCurrentStream()) return;
        setStatus('Déconnecté');
        setError('La connexion WebRTC a échoué. Vérifiez le serveur, le streamer Unreal et les ports.');
        log('Échec WebRTC Pixel Streaming.', 'error');
      });
      stream.addEventListener('webRtcDisconnected', (event) => {
        if (!isCurrentStream()) return;
        setStatus('Déconnecté');
        setError(event.data.eventString || 'WebRTC déconnecté.');
        log(`WebRTC déconnecté : ${event.data.eventString}`, 'error');
      });
      log(`Connexion Pixel Streaming demandée vers ${safeUrl}.`, 'info');
      stream.connect();
    } catch (caught) {
      if (connectionRef.current !== connectionId || !activeRef.current) return;
      activeRef.current = false;
      const failedStream = streamRef.current;
      streamRef.current = null;
      failedStream?.disconnect();
      setStatus('Déconnecté');
      setError(caught instanceof Error ? caught.message : 'Initialisation Pixel Streaming impossible.');
      log('Initialisation Pixel Streaming impossible.', 'error');
    }
  };

  const disconnect = () => {
    connectionRef.current += 1;
    activeRef.current = false;
    const stream = streamRef.current;
    streamRef.current = null;
    stream?.disconnect();
    containerRef.current?.replaceChildren();
    setStatus('Déconnecté');
    setError(null);
    log('Connexion Pixel Streaming fermée par l’utilisateur.', 'info');
  };

  return (
    <div className="pixel-stream">
      <div className="pixel-stream-video" ref={containerRef} data-testid="unreal-webrtc-viewport" />
      {status !== 'Connecté' && <div className="pixel-stream-overlay"><span className={`stream-status-dot stream-status-${status === 'Connexion' ? 'connecting' : 'disconnected'}`} /><strong>{status}</strong><p>{status === 'Connexion' ? 'Négociation WebRTC en cours…' : 'Aucun flux Unreal affiché.'}</p></div>}
      <div className="pixel-stream-controls"><label htmlFor="unreal-signaling-url">Signalling URL</label><input id="unreal-signaling-url" type="text" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="wss://signaling.example.com" disabled={status === 'Connexion'} /><button type="button" className="engine-button engine-button-primary" onClick={() => void connect()} disabled={status === 'Connexion'}><Play size={13} />{status === 'Connexion' ? 'Connexion…' : 'Connecter'}</button><button type="button" className="engine-button engine-button-ghost" onClick={disconnect} disabled={status === 'Déconnecté'}><X size={13} />Déconnecter</button></div>
      <div className="pixel-stream-status" role="status"><span>Statut WebRTC</span><strong className={status === 'Connecté' ? 'stream-connected' : status === 'Connexion' ? 'stream-connecting' : ''}>{status}</strong><span>{url ? 'URL de signalisation renseignée · connexion à demander' : 'NEXT_PUBLIC_UNREAL_SIGNALING_URL non renseigné'}</span></div>
      {error && <p className="pixel-stream-error" role="alert">{error}</p>}
    </div>
  );
}
