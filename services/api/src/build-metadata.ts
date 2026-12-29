import { spawnSync } from 'node:child_process';
import { VersionSchema, type Version } from '@nexus-cad/unified-kernel';

const UNKNOWN = 'Non vérifié';

interface GitMetadata {
  sha: string;
  branch: string;
  date: string;
  dirty: boolean;
}

function git(args: string[]): string | null {
  const result = spawnSync('git', args, {
    cwd: process.cwd(),
    encoding: 'utf8',
    timeout: 2_000,
  });
  if (result.error || result.status !== 0) return null;
  const value = result.stdout.trim();
  return value.length > 0 ? value : null;
}

function readGitMetadata(): GitMetadata | null {
  const sha = git(['rev-parse', 'HEAD']);
  if (!sha) return null;
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']) ?? UNKNOWN;
  const date = git(['show', '-s', '--format=%cI', 'HEAD']) ?? UNKNOWN;
  const dirty = git(['status', '--porcelain']) !== null;
  return { sha, branch, date, dirty };
}

/**
 * Construit le canari à partir de variables de plateforme ou de Git réel.
 * En l'absence d'information, la valeur reste explicitement Non vérifié.
 */
export function getVersionMetadata(): Version {
  const gitMetadata = readGitMetadata();
  const sha = process.env.NEXUS_BUILD_SHA
    || process.env.VERCEL_GIT_COMMIT_SHA
    || gitMetadata?.sha
    || UNKNOWN;
  const branch = process.env.VERCEL_GIT_COMMIT_REF
    || gitMetadata?.branch
    || UNKNOWN;
  const date = process.env.NEXUS_BUILD_DATE
    || gitMetadata?.date
    || UNKNOWN;
  const usingGitSha = !process.env.NEXUS_BUILD_SHA
    && !process.env.VERCEL_GIT_COMMIT_SHA
    && Boolean(gitMetadata?.sha);
  const dirtySuffix = usingGitSha && gitMetadata?.dirty ? '-dirty' : '';
  return VersionSchema.parse({
    build: `${sha}${dirtySuffix}`,
    sha: `${sha}${dirtySuffix}`,
    branch,
    date,
    env: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? 'development',
  });
}
