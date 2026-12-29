import { getVersionMetadata } from '../services/api/src/build-metadata.js';
type Version = ReturnType<typeof getVersionMetadata>;

interface ServerlessResponse {
  status(code: number): {
    json(body: Version): void;
  };
}

/** Adaptateur Vercel : la logique du canari reste dans services/api. */
export default function handler(_request: unknown, response: ServerlessResponse): void {
  response.status(200).json(getVersionMetadata());
}
