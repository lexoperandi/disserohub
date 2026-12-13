// Publica a versão pública derivada do package.json: confere o CHANGELOG e cria a tag vX.Y.Z[.N] e a
// release com o texto dessa seção como notas (é o que o Habblaud abre em Configurações › Sobre › Ver o que mudou).
//   npm run release                -> publica (precisa do gh autenticado)
//   npm run release -- --dry-run   -> só confere e mostra as notas
//   npm run release -- --check-ci  -> confere somente a elegibilidade CI da main remota, sem criar refs
// Antes: revise a release oficial, alinhe package.json/shared/distribution.ts e os manifests, escreva o CHANGELOG
// e faça o merge na main (docs/UPSTREAM-VERSIONING.md).
import { execFileSync } from 'node:child_process';
import { createPrivateKey, sign as cryptoSign } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DISSERO_REPOSITORY, distributionVersion, UPSTREAM_BASE_VERSION, UPSTREAM_REFERENCE_VERSION, UPSTREAM_REPOSITORY } from '../shared/distribution';
import { parseGithubRepo } from '../server/updates/checker';
import { buildManifest, manifestBytes, RELEASE_MANIFEST_FILE, RELEASE_SIGNATURE_FILE, verifyReleaseIntegrity } from '../server/updates/integrity';
import { checkCircleCi, type CiQuery } from './release-ci';
export { assertSuccessfulCi } from './release-ci';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** A fork's gh default can point upstream; all writes must use the distribution repository explicitly. */
export function assertReleaseTarget(repository: unknown, origin: string): void {
  if (parseGithubRepo(repository) !== DISSERO_REPOSITORY || parseGithubRepo(origin) !== DISSERO_REPOSITORY) {
    throw new Error(`A publicação exige package.json e origin apontando para ${DISSERO_REPOSITORY}.`);
  }
}

interface ReleasePackage {
  version: string;
  repository?: unknown;
  disserohub?: { revision?: number; upstreamRepository?: string; upstreamVersion?: string; upstreamReferenceVersion?: string };
}

/** Follow the reviewed official number while retaining the actual engine baseline separately. */
export function assertVersionAlignment(pkg: ReleasePackage): void {
  distributionVersion(pkg);
  if (!/^\d+\.\d+\.\d+$/.test(pkg.version) || pkg.version !== UPSTREAM_REFERENCE_VERSION
    || pkg.disserohub?.upstreamReferenceVersion !== UPSTREAM_REFERENCE_VERSION) {
    throw new Error('A versão do DisseroHub deve acompanhar a referência oficial revisada em package.json e shared/distribution.ts.');
  }
  if (pkg.disserohub.upstreamRepository !== UPSTREAM_REPOSITORY || pkg.disserohub.upstreamVersion !== UPSTREAM_BASE_VERSION) {
    throw new Error('A base técnica efetiva deve permanecer registrada separadamente da referência de numeração.');
  }
}

export interface ReleaseArgs {
  dryRun: boolean;
  help: boolean;
  checkCi?: boolean;
  manifest?: boolean;
}

export function parseReleaseArgs(argv: string[]): ReleaseArgs {
  const args: ReleaseArgs = { dryRun: false, help: false };
  for (const a of argv) {
    if (a === '--dry-run') args.dryRun = true;
    else if (a === '--check-ci') args.checkCi = true;
    else if (a === '--manifest') args.manifest = true;
    else if (a === '--help' || a === '-h') args.help = true;
    else throw new Error(`opção desconhecida: ${a}`);
  }
  if ([args.dryRun, args.checkCi, args.manifest].filter(Boolean).length > 1) throw new Error('Use --dry-run, --check-ci ou --manifest separadamente.');
  return args;
}

/**
 * Texto da seção `## [versão]` do CHANGELOG (sem o título e sem os links do fim), ou undefined se não houver
 * seção ou se ela estiver vazia.
 */
export function changelogSection(changelog: string, version: string): string | undefined {
  const lines = changelog.split(/\r?\n/);
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const head = new RegExp(`^## \\[?v?${escaped}\\]?(?:\\s|$)`);
  const start = lines.findIndex((l) => head.test(l));
  if (start < 0) return undefined;
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^## /.test(line) || /^\[[^\]]+\]:\s/.test(line)) break;
    body.push(line);
  }
  const text = body.join('\n').trim();
  return text || undefined;
}

/**
 * Junta as linhas quebradas só para caber em 120 colunas: nas notas da release o GitHub mostra cada quebra de linha,
 * e as frases apareceriam cortadas no meio. Títulos, itens novos, citações, tabelas e blocos de código ficam como estão.
 */
export function unwrapMarkdown(text: string): string {
  const out: string[] = [];
  let fence = false;
  let joinable = false;
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (/^(```|~~~)/.test(t)) {
      fence = !fence;
      out.push(line);
      joinable = false;
      continue;
    }
    const startsBlock = !t || fence || /^(#{1,6}\s|[-*+]\s|\d+[.)]\s|>|\|)/.test(t);
    if (joinable && !startsBlock) out[out.length - 1] += ` ${t}`;
    else out.push(line);
    joinable = !fence && !!t && !/^(#{1,6}\s|\|)/.test(t);
  }
  return out.join('\n');
}

function run(cmd: string, args: string[], opts: { quiet?: boolean } = {}): string {
  return execFileSync(cmd, cmd === 'git' ? ['--no-pager', ...args] : args, {
    cwd: ROOT, encoding: 'utf8', timeout: 60_000, maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, GIT_PAGER: 'cat', PAGER: 'cat', GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'Never' },
    stdio: opts.quiet ? ['ignore', 'pipe', 'ignore'] : ['ignore', 'pipe', 'inherit'],
  }).trim();
}

/** CIRCLECI_CLI is an executable path only; credentials stay in the CLI's own store. */
const ciQuery: CiQuery = (tool, args) => run(tool === 'circleci' ? (process.env.CIRCLECI_CLI || 'circleci') : 'gh', args, { quiet: true });

export function remoteMainSha(output: string): string {
  const match = /^([a-f0-9]{40})\trefs\/heads\/main$/.exec(output.trim());
  if (!match) throw new Error('origin não retornou um único SHA completo para refs/heads/main.');
  return match[1];
}

function readRemoteMain(): string {
  return remoteMainSha(run('git', ['ls-remote', 'origin', 'refs/heads/main']));
}

function fail(msg: string): never {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

function main(argv: string[]): void {
  let args: ReleaseArgs;
  try {
    args = parseReleaseArgs(argv);
  } catch (err) {
    fail((err as Error).message);
  }
  if (args.help) {
    console.log('Uso: npm run release [-- --dry-run | --check-ci | --manifest]\n--check-ci consulta somente a CI da main remota, sem publicar nem criar refs.\n--manifest gera release-manifest.json da árvore atual e, com DISSERO_RELEASE_SIGNING_KEY apontando para a chave privada Ed25519 fora do GitHub, assina em release-manifest.sig. Commite os dois antes de publicar.\nPublica a versão do package.json no GitHub com as notas do CHANGELOG.md.');
    return;
  }

  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as ReleasePackage;
  assertReleaseTarget(pkg.repository, run('git', ['remote', 'get-url', 'origin']));
  if (args.checkCi) {
    const sha = readRemoteMain();
    const proof = checkCircleCi(sha, ciQuery);
    if (readRemoteMain() !== sha) fail('origin/main mudou durante a consulta de CI; obtenha uma prova nova.');
    console.log(JSON.stringify({ mode: 'check-ci', ...proof, published: false }));
    return;
  }
  assertVersionAlignment(pkg);
  const version = distributionVersion(pkg);
  if (args.manifest) {
    const bytes = manifestBytes(buildManifest(ROOT, version));
    writeFileSync(join(ROOT, RELEASE_MANIFEST_FILE), bytes);
    const keyFile = process.env.DISSERO_RELEASE_SIGNING_KEY;
    if (keyFile) {
      if (!existsSync(keyFile)) fail('DISSERO_RELEASE_SIGNING_KEY não aponta para um arquivo existente.');
      const signature = cryptoSign(null, bytes, createPrivateKey(readFileSync(keyFile, 'utf8')));
      writeFileSync(join(ROOT, RELEASE_SIGNATURE_FILE), `${signature.toString('base64')}\n`);
      console.log(`✓ Manifesto e assinatura gerados para ${version}. Commite os dois antes de publicar.`);
    } else {
      console.log(`✓ Manifesto gerado para ${version} (sem assinatura: DISSERO_RELEASE_SIGNING_KEY não definida). Commite antes de publicar.`);
    }
    return;
  }
  // Publicar exige manifesto conferindo com a árvore; com a chave pública
  // embutida, assinatura válida também. Fail-safe declarado até lá.
  try {
    const result = verifyReleaseIntegrity(ROOT, version);
    if (result.status === 'unverified-legacy') console.log('⚠ Sem manifesto de integridade: rode npm run release -- --manifest e commite antes de publicar.');
  } catch (err) {
    fail(`manifesto de integridade não confere: ${(err as Error).message}. Regenere com npm run release -- --manifest.`);
  }
  const tag = `v${version}`;
  const section = changelogSection(readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8'), version);
  if (!section) fail(`o CHANGELOG.md não tem a seção "## [${version}]" (ou ela está vazia): escreva o que entrou nesta versão.`);

  const branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (branch !== 'main') fail(`publique a partir da main (você está em ${branch}).`);
  if (run('git', ['status', '--porcelain'])) fail('há mudanças não commitadas.');
  run('git', ['fetch', '--quiet', '--tags', 'origin']);
  if (run('git', ['rev-parse', 'HEAD']) !== run('git', ['rev-parse', 'origin/main'])) fail('a main local não está igual à origin/main (faça git pull ou git push).');
  let tagExists = true;
  try {
    run('git', ['rev-parse', '--quiet', '--verify', `refs/tags/${tag}`], { quiet: true });
  } catch {
    tagExists = false;
  }
  if (tagExists) fail(`a tag ${tag} já existe: suba a versão no package.json antes.`);
  const notes = unwrapMarkdown(section);

  console.log(`Dissero ${tag}\n\n${notes}\n`);
  if (args.dryRun) {
    console.log('(--dry-run: nada foi publicado; CI não consultada. Use --check-ci para conferir a main remota.)');
    return;
  }

  const sha = run('git', ['rev-parse', 'HEAD']);
  checkCircleCi(sha, ciQuery);
  if (readRemoteMain() !== sha) fail('origin/main mudou durante a verificação de CI; não crie uma tag com prova antiga.');

  const dir = mkdtempSync(join(tmpdir(), 'habblaud-release-'));
  try {
    const file = join(dir, 'notas.md');
    writeFileSync(file, `${notes}\n`);
    run('git', ['tag', '-a', tag, '-m', `Dissero ${tag}`]);
    run('git', ['push', 'origin', tag]);
    const url = run('gh', ['release', 'create', tag, '--repo', DISSERO_REPOSITORY, '--verify-tag', '--latest', '--title', `Dissero ${tag}`, '--notes-file', file]);
    console.log(`✓ Release publicada: ${url}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2));
}
