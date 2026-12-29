import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import 'monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import 'monaco-editor/min/vs/editor/editor.main.css';

interface MonacoEnvironment {
  getWorker: (workerId: string, label: string) => Worker;
}

const workerGlobal = self as unknown as { MonacoEnvironment?: MonacoEnvironment };
workerGlobal.MonacoEnvironment = {
  getWorker: () => new EditorWorker(),
};

export { monaco };
