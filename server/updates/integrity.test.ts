import { generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildManifest,
  manifestBytes,
  RELEASE_MANIFEST_FILE,
  RELEASE_SIGNATURE_FILE,
  verifyReleaseIntegrity,
} from './integrity';

const dirs: string[] = [];
function tree(): string {
  const root = mkdtempSync(join(tmpdir(), 'disserohub-integrity-'));
  dirs.push(root);
  writeFileSync(join(root, 'package.json'), '{"version":"1.0.8"}\n');
  mkdirSync(join(root, 'server'));
  writeFileSync(join(root, 'server', 'index.ts'), 'export {};\n');
  mkdirSync(join(root, 'node_modules', 'dep'), { recursive: true });
  writeFileSync(join(root, 'node_modules', 'dep', 'index.js'), 'module.exports = 1;\n');
  return root;
}
function writeManifest(root: string, version = '1.0.8.1'): Buffer {
  const bytes = manifestBytes(buildManifest(root, version));
  writeFileSync(join(root, RELEASE_MANIFEST_FILE), bytes);
  return bytes;
}
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe('verifyReleaseIntegrity', () => {
  it('manifesto válido sem chave embutida confere o hash da árvore', () => {
    const root = tree();
    writeManifest(root);
    expect(verifyReleaseIntegrity(root, '1.0.8.1', '')).toEqual({ status: 'hash-only' });
  });

  it('a referência local de uma worktree não muda o hash de um clone', () => {
    const root = tree();
    const original = buildManifest(root, '1.0.10');
    writeFileSync(join(root, '.git'), 'gitdir: /local/checkout/.git/worktrees/teste\n');
    expect(buildManifest(root, '1.0.10')).toEqual(original);
  });

  it('arquivo adulterado depois do manifesto é recusado', () => {
    const root = tree();
    writeManifest(root);
    writeFileSync(join(root, 'server', 'index.ts'), 'export const adulterado = true;\n');
    expect(() => verifyReleaseIntegrity(root, '1.0.8.1', '')).toThrow('tree hash mismatch');
  });

  it('arquivo novo fora do manifesto é recusado', () => {
    const root = tree();
    writeManifest(root);
    writeFileSync(join(root, 'extra.js'), 'evil();\n');
    expect(() => verifyReleaseIntegrity(root, '1.0.8.1', '')).toThrow('tree hash mismatch');
  });

  it('node_modules e dist não entram no hash', () => {
    const root = tree();
    writeManifest(root);
    writeFileSync(join(root, 'node_modules', 'dep', 'index.js'), 'module.exports = 2;\n');
    mkdirSync(join(root, 'dist'));
    writeFileSync(join(root, 'dist', 'bundle.js'), 'x');
    expect(verifyReleaseIntegrity(root, '1.0.8.1', '')).toEqual({ status: 'hash-only' });
  });

  it('sem manifesto e sem chave preserva o comportamento atual, declarado', () => {
    const root = tree();
    expect(verifyReleaseIntegrity(root, '1.0.8.1', '')).toEqual({ status: 'unverified-legacy' });
  });

  it('versão do manifesto divergente é recusada', () => {
    const root = tree();
    writeManifest(root, '1.0.8.2');
    expect(() => verifyReleaseIntegrity(root, '1.0.8.1', '')).toThrow('version mismatch');
  });

  it('com chave embutida, assinatura válida verifica', () => {
    const root = tree();
    const bytes = writeManifest(root);
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    writeFileSync(join(root, RELEASE_SIGNATURE_FILE), `${cryptoSign(null, bytes, privateKey).toString('base64')}\n`);
    expect(verifyReleaseIntegrity(root, '1.0.8.1', pem)).toEqual({ status: 'verified' });
  });

  it('com chave embutida, manifesto ausente é recusado', () => {
    const root = tree();
    const { publicKey } = generateKeyPairSync('ed25519');
    const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    expect(() => verifyReleaseIntegrity(root, '1.0.8.1', pem)).toThrow('manifest missing');
  });

  it('com chave embutida, assinatura de outra chave é recusada', () => {
    const root = tree();
    const bytes = writeManifest(root);
    const trusted = generateKeyPairSync('ed25519');
    const attacker = generateKeyPairSync('ed25519');
    const pem = trusted.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    writeFileSync(join(root, RELEASE_SIGNATURE_FILE), `${cryptoSign(null, bytes, attacker.privateKey).toString('base64')}\n`);
    expect(() => verifyReleaseIntegrity(root, '1.0.8.1', pem)).toThrow('signature invalid');
  });

  it('com chave embutida, assinatura ausente é recusada', () => {
    const root = tree();
    writeManifest(root);
    const { publicKey } = generateKeyPairSync('ed25519');
    const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    expect(() => verifyReleaseIntegrity(root, '1.0.8.1', pem)).toThrow('signature missing');
  });
});
