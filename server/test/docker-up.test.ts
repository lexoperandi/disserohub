// Funções puras de scripts/docker-up.ts (importar o módulo não sobe nada).
import { describe, expect, it } from 'vitest';
import type { DetectedAccount } from '../accounts/detect';
import { legacyEnvWarning } from '../legacy';
import {
  accountsPayload,
  CODEX_MOUNTED_SUBDIRS,
  codexAccountsPayload,
  codexDisabled,
  copyVolumeArgs,
  type DockerState,
  envFileKeys,
  hostTimeZone,
  parseArgs,
  isPrivateGroup,
  keyNeedsGroup,
  planCodexMounts,
  planMounts,
  planUp,
  renderOverride,
  sanitizeCachedUsage,
  yamlString,
} from '../../scripts/docker-up';

const acc = (id: string, extra: Partial<DetectedAccount> = {}): DetectedAccount => ({
  id,
  configDir: `/Users/fulano/${id}`,
  short: id === '.claude' ? 'C' : 'D',
  name: id === '.claude' ? 'Conta C' : 'Conta D',
  color: '#000000',
  ...extra,
});

/** Os caminhos do host aqui são escritos com `/`; no Windows, o join do planMounts os devolve com `\`. */
const slash = (p: string) => p.replaceAll('\\', '/');

describe('docker-up', () => {
  it('argumentos', () => {
    expect(parseArgs([])).toEqual({ down: false, build: true, help: false });
    expect(parseArgs(['--no-build'])).toEqual({ down: false, build: false, help: false });
    expect(parseArgs(['--down'])).toMatchObject({ down: true });
    expect(() => parseArgs(['--xyz'])).toThrow(/opção desconhecida/);
  });

  it('monta só projects/ e sessions/ que existem', () => {
    const dirs = ['/Users/fulano/.claude', '/Users/fulano/.claude-conta2'];
    const exists = new Set(['/Users/fulano/.claude/projects', '/Users/fulano/.claude/sessions', '/Users/fulano/.claude-conta2/sessions']);
    const mounts = planMounts(dirs, [acc('.claude'), acc('.claude-conta2')], (p) => (exists.has(slash(p)) ? `/real${slash(p)}` : undefined));
    expect(mounts.map((m) => m.binds)).toEqual([
      [
        { source: '/real/Users/fulano/.claude/projects', target: '/claude/.claude/projects' },
        { source: '/real/Users/fulano/.claude/sessions', target: '/claude/.claude/sessions' },
      ],
      [{ source: '/real/Users/fulano/.claude-conta2/sessions', target: '/claude/.claude-conta2/sessions' }],
    ]);
  });

  it('cache de uso: só data e percentuais/reinícios das janelas exibidas', () => {
    expect(sanitizeCachedUsage(null)).toBeUndefined();
    expect(
      sanitizeCachedUsage({
        fetchedAtMs: 5,
        accountUuid: 'nao',
        utilization: { five_hour: { utilization: 10, resets_at: null }, seven_day: { utilization: 20, resets_at: 'x' }, extra_usage: { monthly_limit: 99 } },
      }),
    ).toEqual({ fetchedAtMs: 5, utilization: { five_hour: { utilization: 10 }, seven_day: { utilization: 20, resets_at: 'x' } } });
  });

  it('override: somente leitura, sem criar pastas no host, `$` escapado e a pasta do statusline em /usage', () => {
    const mounts = planMounts(['/Users/fu$lano/.claude'], [acc('.claude', { email: 'a@b.c', cachedUsage: { fetchedAtMs: 1, utilization: {} } })], slash);
    const yml = renderOverride(mounts, new Date('2026-10-06T00:00:00Z'), '/Users/fulano/.habblaud/usage');
    expect(yml).toContain('source: "/Users/fu$$lano/.claude/projects"');
    expect(yml).toContain('HABBLAUD_USAGE_DIR: "/usage"');
    expect(yml).toContain('source: "/Users/fulano/.habblaud/usage"\n        target: "/usage"\n        read_only: true');
    const binds = yml.split('- type: bind').length - 1;
    expect(binds).toBe(3);
    expect(yml.match(/read_only: true/g)).toHaveLength(3);
    expect(yml.match(/create_host_path: false/g)).toHaveLength(3);
    // Payload das contas: sem cache vazio, sem campos que não existem.
    expect(accountsPayload(mounts)).toEqual([{ id: '.claude', configDir: '/Users/fulano/.claude', mountDir: '/claude/.claude', short: 'C', name: 'Conta C', color: '#000000', email: 'a@b.c' }]);
    // Sem a pasta do statusline: nada de /usage.
    expect(renderOverride(mounts)).not.toContain('/usage');
    expect(yamlString('a"b$c')).toBe('"a\\"b$$c"');
  });

  it('Codex: monta SÓ sessions/, archived_sessions/ e thread-writer-locks/ (somente leitura) e passa as contas com a pasta do host', () => {
    expect([...CODEX_MOUNTED_SUBDIRS]).toEqual(['sessions', 'archived_sessions', 'thread-writer-locks']);
    const host = '/Users/fulano/.codex';
    // Existem no host também auth.json, config.toml, history.jsonl, shell_snapshots/, logs e SQLite: nada disso entra.
    const exists = new Set([`${host}/sessions`, `${host}/thread-writer-locks`, `${host}/auth.json`, `${host}/config.toml`, `${host}/shell_snapshots`, `${host}/history.jsonl`]);
    const codexAcc: DetectedAccount = { id: '.codex', provider: 'codex', configDir: host, short: 'CX', name: 'Codex', color: '#5cc97b', plan: 'Plus' };
    const codex = planCodexMounts([host, '/Users/fulano/.codex-vazia'], [codexAcc, { ...codexAcc, id: '.codex-vazia' }], (p) => (exists.has(slash(p)) ? `/real${slash(p)}` : undefined));
    expect(codex.map((m) => m.binds)).toEqual([
      [
        { source: `/real${host}/sessions`, target: '/codex/.codex/sessions' },
        { source: `/real${host}/thread-writer-locks`, target: '/codex/.codex/thread-writer-locks' },
      ],
    ]);
    expect(codexAccountsPayload(codex)).toEqual([
      { id: '.codex', provider: 'codex', configDir: host, mountDir: '/codex/.codex', short: 'CX', name: 'Codex', color: '#5cc97b', plan: 'Plus' },
    ]);
    const claude = planMounts(['/Users/fulano/.claude'], [acc('.claude')], slash);
    const yml = renderOverride(claude, new Date(0), undefined, undefined, codex);
    expect(yml).toContain('HABBLAUD_CODEX_DIRS: "/codex/.codex"');
    expect(yml).toContain(`source: "/real${host}/thread-writer-locks"\n        target: "/codex/.codex/thread-writer-locks"\n        read_only: true`);
    expect(yml.match(/read_only: true/g)).toHaveLength(4);
    for (const secret of ['auth.json', 'config.toml', 'history.jsonl', 'shell_snapshots', 'sqlite', 'logs_']) expect(yml).not.toContain(secret);
    const accounts = JSON.parse(JSON.parse(/HABBLAUD_ACCOUNTS: (".*")/.exec(yml)![1]) as string) as Array<Record<string, unknown>>;
    expect(accounts.map((a) => [a.id, a.provider, a.configDir])).toEqual([
      ['.claude', undefined, '/Users/fulano/.claude'],
      ['.codex', 'codex', host],
    ]);
    // Sem Codex: nada de HABBLAUD_CODEX_DIRS.
    expect(renderOverride(claude)).not.toContain('HABBLAUD_CODEX_DIRS');
    expect(codexDisabled({ HABBLAUD_CODEX: '0' })).toBe(true);
    expect(codexDisabled({ HABBLAUD_CODEX: 'off' })).toBe(true);
    expect(codexDisabled({ HABBLAUD_CODEX: '1' })).toBe(false);
    expect(codexDisabled({})).toBe(false);
    expect(codexDisabled({}, 'HABBLAUD_CODEX=0')).toBe(true);
    expect(codexDisabled({ HABBLAUD_CODEX: '1' }, 'HABBLAUD_CODEX=0')).toBe(false);
  });

  it('fuso do host vai para o container como TZ', () => {
    const mounts = planMounts(['/Users/fulano/.claude'], [acc('.claude')], slash);
    expect(renderOverride(mounts, new Date(0), undefined, 'America/Sao_Paulo')).toContain('TZ: "America/Sao_Paulo"');
    expect(renderOverride(mounts)).not.toContain('TZ:');
    expect(hostTimeZone({ TZ: 'America/Sao_Paulo' })).toBe('America/Sao_Paulo');
    expect(hostTimeZone({ TZ: ':Europe/Lisbon' })).toBe('Europe/Lisbon');
    expect(hostTimeZone({ TZ: 'x"; rm -rf' })).toBeUndefined();
    expect(hostTimeZone({})).toMatch(/^[A-Za-z]/);
  });
});

describe('docker-up: migração do nome antigo (CodeTown)', () => {
  const none: DockerState = { legacyContainer: false, legacyNetwork: false, legacyVolume: false, legacyImage: false, dataVolume: false };
  const upBuild = { kind: 'compose', args: ['up', '-d', '--build'] };

  it('sem nada do CodeTown: só o compose up de sempre', () => {
    expect(planUp(none, true)).toEqual({ steps: [upBuild], cleanup: [] });
    expect(planUp(none, false)).toEqual({ steps: [{ kind: 'compose', args: ['up', '-d'] }], cleanup: [] });
  });

  it('primeira subida depois do rename: tira container e rede, o Compose cria o volume e os dados são copiados', () => {
    const plan = planUp({ legacyContainer: true, legacyNetwork: true, legacyVolume: true, legacyImage: true, dataVolume: false }, true);
    expect(plan.steps).toEqual([
      { kind: 'remove-container', name: 'codetown' },
      { kind: 'remove-network', name: 'codetown_default' },
      { kind: 'compose', args: ['up', '--no-start', '--build'] },
      { kind: 'copy-volume', from: 'codetown_codetown-data', to: 'habblaud_habblaud-data' },
      { kind: 'compose', args: ['up', '-d'] },
    ]);
    // O volume antigo nunca é apagado: só vira dica no fim, junto com a imagem.
    expect(plan.cleanup).toEqual(['docker volume rm codetown_codetown-data', 'docker image rm codetown:local']);
  });

  it('--no-build e container antigo já derrubado: cria parado sem reconstruir, copia e sobe', () => {
    expect(planUp({ ...none, legacyVolume: true }, false)).toEqual({
      steps: [
        { kind: 'compose', args: ['up', '--no-start'] },
        { kind: 'copy-volume', from: 'codetown_codetown-data', to: 'habblaud_habblaud-data' },
        { kind: 'compose', args: ['up', '-d'] },
      ],
      cleanup: ['docker volume rm codetown_codetown-data'],
    });
  });

  it('volume novo já existe: não copia por cima', () => {
    // Já migrado antes: o volume antigo ficou, mas não há o que fazer nem lembrar.
    expect(planUp({ ...none, legacyVolume: true, legacyImage: true, dataVolume: true }, true)).toEqual({ steps: [upBuild], cleanup: [] });
    // Container antigo de pé com os dois volumes: sai o container, sem cópia.
    expect(planUp({ ...none, legacyContainer: true, legacyVolume: true, dataVolume: true }, true)).toEqual({
      steps: [{ kind: 'remove-container', name: 'codetown' }, upBuild],
      cleanup: ['docker volume rm codetown_codetown-data'],
    });
  });

  it('sobra só a rede ou a imagem: tira a rede, sem dica', () => {
    expect(planUp({ ...none, legacyNetwork: true, legacyImage: true }, true)).toEqual({
      steps: [{ kind: 'remove-network', name: 'codetown_default' }, upBuild],
      cleanup: [],
    });
  });

  it('cópia: imagem do Habblaud como root, sem rede, volume antigo só leitura', () => {
    const args = copyVolumeArgs('velho', 'novo');
    expect(args[0]).toBe('run');
    expect(args).toContain('--rm');
    expect(args.join(' ')).toContain('--user 0:0 --entrypoint sh');
    expect(args.join(' ')).toContain('--network none');
    expect(args.join(' ')).toContain('-v velho:/from:ro -v novo:/to habblaud:local -c ');
    const script = args.at(-1)!;
    expect(script).toMatch(/^set -e; cp -a \/from\/\. \/to\/;/);
    expect(script).toContain('chown "$(stat -c %u:%g /from)" /to');
  });

  it('.env: só os nomes das variáveis, nunca os valores', () => {
    const text = [
      '# CODETOWN_COMENTADA=1',
      'CODETOWN_BIND=0.0.0.0',
      '  export CODETOWN_PORT = 4848',
      'HABBLAUD_DEMO=1',
      '',
      'SEM_IGUAL',
      '1INVALIDA=x',
      'SEGREDO=CODETOWN_X=y\r',
    ].join('\n');
    const keys = envFileKeys(text);
    expect(keys).toEqual(['CODETOWN_BIND', 'CODETOWN_PORT', 'HABBLAUD_DEMO', 'SEGREDO']);
    const msg = legacyEnvWarning(keys, 'no .env');
    expect(msg).toBe('variáveis do nome antigo ignoradas no .env: CODETOWN_BIND → HABBLAUD_BIND, CODETOWN_PORT → HABBLAUD_PORT. Renomeie para valer de novo.');
    expect(msg).not.toContain('0.0.0.0');
    expect(envFileKeys('')).toEqual([]);
  });
});

describe('docker-up: chave local do hook do Codex', () => {
  const codex = planCodexMounts(['/Users/fulano/.codex'], [{ id: '.codex', provider: 'codex', configDir: '/Users/fulano/.codex', short: 'CX', name: 'Codex', color: '#5cc97b' }], (p) =>
    slash(p).endsWith('/sessions') ? slash(p) : undefined,
  );

  it('monta SÓ o arquivo da chave, somente leitura e sem criar nada no host, em /keys/codex-hook.key, e passa o caminho em HABBLAUD_CODEX_HOOK_KEY', () => {
    const yml = renderOverride([], new Date(0), undefined, undefined, codex, undefined, [], '/Users/fu$lano/.habblaud/codex-hook.key');
    expect(yml).toContain('HABBLAUD_CODEX_HOOK_KEY: "/keys/codex-hook.key"');
    expect(yml).toContain(
      '      - type: bind\n        source: "/Users/fu$$lano/.habblaud/codex-hook.key"\n        target: "/keys/codex-hook.key"\n        read_only: true\n        bind:\n          create_host_path: false',
    );
    expect(yml.match(/read_only: true/g)).toHaveLength(2);
    expect(yml.match(/create_host_path: false/g)).toHaveLength(2);
    // Nunca a pasta ~/.habblaud inteira (lá ficam nomes, uso e linha do tempo).
    expect(yml).not.toContain('source: "/Users/fu$$lano/.habblaud"');
  });

  it('sem a chave (Codex desligado, sem contas do Codex ou falha ao criar): nada de chave no override', () => {
    for (const yml of [renderOverride([], new Date(0), undefined, undefined, codex), renderOverride([], new Date(0))]) {
      expect(yml).not.toContain('HABBLAUD_CODEX_HOOK_KEY');
      expect(yml).not.toContain('codex-hook.key');
      expect(yml).not.toContain('group_add');
    }
  });

  it('com o grupo da chave: group_add com esse gid (o usuário do container lê a chave 0640); sem ele, nada', () => {
    const yml = renderOverride([], new Date(0), undefined, undefined, codex, undefined, [], '/home/fulano/.habblaud/codex-hook.key', 1001);
    expect(yml).toContain('    group_add:\n      - "1001"\n    volumes:');
    expect(renderOverride([], new Date(0), undefined, undefined, codex, undefined, [], '/home/fulano/.habblaud/codex-hook.key')).not.toContain('group_add');
    // O grupo só existe junto da chave.
    expect(renderOverride([], new Date(0), undefined, undefined, codex, undefined, [], undefined, 1001)).not.toContain('group_add');
  });

  it('isPrivateGroup: o grupo só serve à chave se for só do usuário (nenhum outro membro nem outro usuário com ele como primário)', () => {
    const passwd = 'root:x:0:0::/root:/bin/sh\nfulano:x:1001:1001::/home/fulano:/bin/bash\nciclano:x:1002:100::/home/ciclano:/bin/bash\n';
    const group = 'root:x:0:\nusers:x:100:fulano\nfulano:x:1001:\nequipe:x:1003:fulano,beltrano\nproprio:x:1004:fulano\n';
    expect(isPrivateGroup(1001, 1001, group, passwd)).toBe(true);
    // O próprio usuário listado como membro não conta.
    expect(isPrivateGroup(1004, 1001, group, passwd)).toBe(true);
    // users: outro usuário (ciclano) tem como primário; equipe: outro membro.
    expect(isPrivateGroup(100, 1001, group, passwd)).toBe(false);
    expect(isPrivateGroup(1003, 1001, group, passwd)).toBe(false);
    // Grupo ou usuário fora dos arquivos (LDAP, arquivos ilegíveis): na dúvida, não.
    expect(isPrivateGroup(2000, 1001, group, passwd)).toBe(false);
    expect(isPrivateGroup(1001, 1001, '', '')).toBe(false);
    expect(isPrivateGroup(1001, 1001, 'fulano:x:1001:\r\n', 'fulano:x:1001:1001::/home/fulano:/bin/bash\r\n')).toBe(true);
  });

  it('keyNeedsGroup: só no Docker Engine em Linux com o uid do host diferente do usuário do container (1000)', () => {
    expect(keyNeedsGroup('linux', 1001, false)).toBe(true);
    expect(keyNeedsGroup('linux', 0, false)).toBe(true);
    expect(keyNeedsGroup('linux', 1000, false)).toBe(false);
    // Docker Desktop: o compartilhamento de arquivos cuida do dono.
    expect(keyNeedsGroup('linux', 1001, true)).toBe(false);
    expect(keyNeedsGroup('darwin', 501, false)).toBe(false);
    expect(keyNeedsGroup('win32', undefined, false)).toBe(false);
    expect(keyNeedsGroup('linux', undefined, false)).toBe(false);
  });
});
