/** Petit fallback pour GLTFExporter sous Node, où FileReader n’existe pas. */
class NodeFileReader {
  result: ArrayBuffer | string | null = null;
  onloadend: (() => void) | null = null;
  onerror: (() => void) | null = null;

  readAsArrayBuffer(blob: Blob): void {
    void blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    }).catch(() => this.onerror?.());
  }

  readAsDataURL(blob: Blob): void {
    void blob.arrayBuffer().then((buffer) => {
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      this.result = `data:${blob.type || 'application/octet-stream'};base64:${btoa(binary)}`;
      this.onloadend?.();
    }).catch(() => this.onerror?.());
  }
}

/** Ne remplace jamais le FileReader natif du navigateur ou d’un test. */
export function ensureFileReader(): void {
  if (typeof globalThis.FileReader !== 'undefined' || typeof Blob === 'undefined') return;
  Object.defineProperty(globalThis, 'FileReader', {
    value: NodeFileReader,
    configurable: true,
    writable: true,
  });
}
