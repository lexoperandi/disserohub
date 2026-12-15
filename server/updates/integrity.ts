import { createHash, createPublicKey, verify as cryptoVerify } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * Integridade da release do disserohub: hash da árvore instalada +
 * assinatura Ed25519 do manifesto.
 *
 * O instalador clona a tag do GitHub; a confiança não pode ser só
 * HTTPS + conta GitHub. Cada release carrega na raiz da árvore:
 * - `release-manifest.json`: versão + hash SHA-256 canônico dos
 *   arquivos da árvore (fora .git, node_modules, dist e os próprios
 *   arquivos do manifesto/assinatura);
 * - `release-manifest.sig`: assinatura Ed25519 (base64) dos bytes do
 *   manifesto, feita com a chave privada do Bruno, fora do GitHub e
 *   fora da CI.
 *
 * Fail-safe declarado enquanto a chave pública não estiver embutida
 * abaixo: manifesto presente é conferido (divergência recusa a
 * instalação) e manifesto ausente preserva o comportamento atual,
 * sem alegar verificação de assinatura. Depois que a chave pública
 * for embutida (PR próprio, após a cerimônia de chave do Bruno),
 * manifesto e assinatura válidos passam a ser exigidos — vale a
 * partir da release seguinte à que embute a chave.
 */
export const RELEASE_MANIFEST_FILE = 'release-manifest.json';
export const RELEASE_SIGNATURE_FILE = 'release-manifest.sig';

/**
 * Chave pública Ed25519 (PEM) das releases. Vazia até a cerimônia de
 * chave do Bruno: ele gera o par fora do GitHub, guarda a privada no
 * PC/cofre e preenche esta constante em PR próprio. Nunca gerar nem
 * guardar a chave privada neste repositório.
 */
export const RELEASE_PUBLIC_KEY_PEM = '';

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist']);
// Em uma worktree vinculada, .git é um arquivo com o caminho local do repositório.
const SKIP_FILES = new Set(['.git', RELEASE_MANIFEST_FILE, RELEASE_SIGNATURE_FILE]);

export interface ReleaseManifest {
  protocol: 1;
  version: string;
  treeHash: string;
  files: number;
}

export type IntegrityResult =
  | { status: 'verified' }
  | { status: 'hash-only' }
  | { status: 'unverified-legacy' };

function listTreeFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(join(dir, entry.name));
      } else if (entry.isFile()) {
        const rel = relative(root, join(dir, entry.name)).split(sep).join('/');
        if (!SKIP_FILES.has(rel)) out.push(rel);
      }
    }
  };
  walk(root);
  return out.sort();
}

/** Hash canônico da árvore: linhas `caminho hash-do-arquivo`, ordenadas. */
export function computeTreeHash(root: string): { treeHash: string; files: number } {
  const files = listTreeFiles(root);
  const hash = createHash('sha256');
  for (const rel of files) {
    const fileHash = createHash('sha256').update(readFileSync(join(root, rel))).digest('hex');
    hash.update(`${rel} ${fileHash}\n`);
  }
  return { treeHash: hash.digest('hex'), files: files.length };
}

export function buildManifest(root: string, version: string): ReleaseManifest {
  const { treeHash, files } = computeTreeHash(root);
  return { protocol: 1, version, treeHash, files };
}

export function manifestBytes(manifest: ReleaseManifest): Buffer {
  return Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

function parseManifest(root: string): { manifest: ReleaseManifest; bytes: Buffer } | undefined {
  const file = join(root, RELEASE_MANIFEST_FILE);
  if (!existsSync(file) || !statSync(file).isFile()) return undefined;
  const bytes = readFileSync(file);
  let parsed: unknown;
  try { parsed = JSON.parse(bytes.toString('utf8')); } catch { throw new Error('Release manifest unreadable'); }
  const m = parsed as Partial<ReleaseManifest>;
  if (m.protocol !== 1 || typeof m.version !== 'string' || typeof m.treeHash !== 'string' || !/^[a-f0-9]{64}$/.test(m.treeHash)) {
    throw new Error('Release manifest invalid');
  }
  return { manifest: m as ReleaseManifest, bytes };
}

/**
 * Confere a árvore clonada antes de instalar. Lança em qualquer
 * divergência; o chamador preserva a instalação atual.
 */
export function verifyReleaseIntegrity(
  root: string,
  version: string,
  publicKeyPem: string = RELEASE_PUBLIC_KEY_PEM,
): IntegrityResult {
  const found = parseManifest(root);
  if (!found) {
    if (publicKeyPem) throw new Error('Release manifest missing');
    return { status: 'unverified-legacy' };
  }
  const { manifest, bytes } = found;
  if (manifest.version !== version) throw new Error('Release manifest version mismatch');
  const { treeHash } = computeTreeHash(root);
  if (treeHash !== manifest.treeHash) throw new Error('Release tree hash mismatch');
  if (!publicKeyPem) return { status: 'hash-only' };
  const sigFile = join(root, RELEASE_SIGNATURE_FILE);
  if (!existsSync(sigFile)) throw new Error('Release signature missing');
  const signature = Buffer.from(readFileSync(sigFile, 'utf8').trim(), 'base64');
  let valid = false;
  try {
    valid = cryptoVerify(null, bytes, createPublicKey(publicKeyPem), signature);
  } catch { valid = false; }
  if (!valid) throw new Error('Release signature invalid');
  return { status: 'verified' };
}
