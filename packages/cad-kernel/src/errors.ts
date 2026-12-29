export class CadKernelError extends Error {
  readonly code: string;
  readonly line?: number;
  readonly column?: number;

  constructor(code: string, message: string, line?: number, column?: number) {
    super(message);
    this.name = 'CadKernelError';
    this.code = code;
    this.line = line;
    this.column = column;
  }
}
