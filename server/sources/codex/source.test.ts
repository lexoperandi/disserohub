// Integração da fonte do Codex: um CODEX_HOME temporário (rollouts e locks sintéticos), o AccountsService e o Office.
import { mkdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentInfo, Notice } from '../../../shared/types';
import { AccountsService } from '../../accounts/service';
import { log, setQuiet } from '../../log';
import { NameStore } from '../../model/names';
import { DONE_GRACE_MS, IDLE_PRESENCE_MS, Office } from '../../model/office';
import { codexHome, R, SOURCES, threadId } from '../../test/codex-fixtures';
import { MAX_LINE_BYTES } from '../tail';
import { CodexSource, scanPrefix, WORKING_QUIET_MS } from './source';

setQuiet(true);

const T = threadId(1);
const C = threadId(2);
const KEY = `.codex:${T}`;

let cleanups: Array<() => void> = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
});

function setup(opts: { names?: string[]; noLocks?: boolean; tailBytes?: number; env?: (dirs: string[]) => NodeJS.ProcessEnv } = {}) {
  const homes = (opts.names ?? ['.codex']).map((n) => codexHome(n));
  const home = homes[0];
  cleanups.push(...homes.map((h) => h.cleanup));
  if (opts.noLocks) rmSync(join(home.dir, 'thread-writer-locks'), { recursive: true });
  let clock = Date.now();
  const now = () => clock;
  const late: { office?: Office } = {};
  const accounts = new AccountsService({ dirs: [], home: home.home, env: {}, now, onChange: () => late.office?.markDirty() });
  const office = new Office({
    names: new NameStore(null),
    version: 'teste',
    startedAt: clock,
    accounts: (s) => accounts.list(s),
    sources: () => [],
    accountName: (id) => accounts.find(id)?.detected.name,
    now,
  });
  late.office = office;
  const dirs = homes.map((h) => h.dir);
  const source = new CodexSource({ accounts, office, dirs, env: opts.env?.(dirs) ?? {}, home: home.home, now, watch: false, tailBytes: opts.tailBytes });
  // Para antes de apagar as pastas (nenhum ciclo agendado roda depois).
  cleanups.unshift(() => source.stop());
  const notices: Notice[] = [];
  return {
    home,
    homes,
    accounts,
    office,
    source,
    notices,
    advance(ms: number) {
      clock += ms;
    },
    now,
    poll() {
      source.poll();
      office.tick();
      notices.push(...office.commit().notices);
    },
    agents(): AgentInfo[] {
      return office.commit().snapshot.agents;
    },
    agent(id = KEY): AgentInfo | undefined {
      return office.commit().snapshot.agents.find((a) => a.id === id);
    },
    hook(input: Record<string, unknown>, account?: string, launchedBy?: string): boolean {
      return source.applyHookEvent(account, input, launchedBy);
    },
  };
}

describe('fonte do Codex: presença pelos locks', () => {
  it('lock + rollout: agente principal na sala do projeto, com título, modelo, branch, tokens e status', () => {
    const ctx = setup();
    const t0 = ctx.now();
    const path = ctx.home.rollout(T, [
      R.meta(T, { at: t0 - 50_000, cwd: '/projetos/loja', branch: 'feat/x' }),
      R.turnContext({ at: t0 - 49_000, model: 'gpt-teste-codex' }),
      R.taskStarted('turn1', t0 - 48_000),
      R.user(T, 'turn1', 'u1', 'Rode os testes da loja', t0 - 47_000),
      R.command(T, 'turn1', 'call_1', 'npm test', { at: t0 - 46_000, output: 'ok' }),
      R.tokens({ input: 2_000, cached: 1_500, output: 300, at: t0 - 45_000 }),
    ]);
    ctx.home.lock(T, t0 - 60_000);
    ctx.source.boot();
    const a = ctx.agent()!;
    expect(a).toMatchObject({
      kind: 'main',
      provider: 'codex',
      account: '.codex',
      sessionId: T,
      roomId: '/projetos/loja',
      role: 'Agente principal (Codex)',
      status: 'working',
      title: 'Rode os testes da loja',
      model: 'gpt-teste-codex',
      gitBranch: 'feat/x',
    });
    expect(a.stats).toMatchObject({ tokensIn: 2_000, tokensOut: 300, toolCalls: 1 });
    expect(a.activity?.text).toBe('Rodando testes');
    expect(ctx.source.sources()).toEqual([{ label: '.codex', provider: 'codex', path: ctx.home.dir, sessions: 1, ok: true }]);
    expect(ctx.source.transcriptPathOf(KEY)).toBe(path);
    expect(ctx.source.terminalParser(KEY)).toBeDefined();
    expect(ctx.accounts.list(new Map())[0]).toMatchObject({ id: '.codex', provider: 'codex', name: 'ChatGPT', short: 'X' });

    // Turno concluído: ociosa.
    ctx.advance(1_000);
    ctx.home.append(path, [R.agent(T, 'turn1', 'a1', 'Todos passaram.', ctx.now()), R.taskComplete('turn1', ctx.now() + 1)]);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('idle');
    expect(ctx.agent()?.activity?.kind).toBe('done');

    // Sem lock: fecha (depois da folga).
    ctx.home.unlock(T);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('idle');
    ctx.advance(2_000);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('offline');
    expect(ctx.notices.some((n) => n.text.includes('encerrou'))).toBe(true);
  });

  it('hook de thread revertido troca o rollout aberto e o caminho do terminal na hora', () => {
    const ctx = setup();
    const at = ctx.now() - 10_000;
    const old = ctx.home.rollout(T, [
      R.meta(T, { at }),
      R.taskStarted('t1', at),
      R.user(T, 't1', 'u1', 'Turno antigo', at + 1),
      R.command(T, 't1', 'c1', 'npm test', { at: at + 2 }),
      R.taskComplete('t1', at + 3),
    ], { mtime: at + 3 });
    ctx.home.lock(T, at);
    ctx.source.boot();
    expect(ctx.agent()).toMatchObject({ status: 'idle', title: 'Turno antigo', stats: { toolCalls: 1 } });
    const path = old.replace('.jsonl', `_${C}.jsonl`);
    writeFileSync(path, [
      R.meta(T, { at }),
      R.taskStarted('t2', ctx.now()),
      R.user(T, 't2', 'u2', 'Turno revertido', ctx.now() + 1),
    ].join('\n') + '\n');
    ctx.home.touch(path, ctx.now());
    expect(ctx.hook({ hook_event_name: 'SessionStart', session_id: T, transcript_path: path })).toBe(true);
    expect(ctx.source.transcriptPathOf(KEY)).toBe(realpathSync(path));
    expect(ctx.agent()).toMatchObject({ status: 'working', title: 'Turno revertido', stats: { toolCalls: 0 } });
    // Continua lendo só o novo: a escrita no antigo não encerra o turno revertido.
    ctx.home.append(old, [R.taskComplete('t1', ctx.now() + 2)]);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('working');
    ctx.home.append(path, [R.taskComplete('t2', ctx.now() + 3)]);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('idle');
  });

  it('rollout aberto pelo hook não é recarregado à toa (caminho com symlink, varredura e hook repetido)', () => {
    const ctx = setup();
    const at = ctx.now() - 10_000;
    const path = ctx.home.rollout(T, [R.meta(T, { at }), R.taskStarted('t1', at), R.user(T, 't1', 'u1', 'Turno', at + 1)], { mtime: at + 1 });
    ctx.home.lock(T, at);
    ctx.source.boot();
    // O tmpdir do macOS passa por symlink (/var -> /private/var): o índice guarda um caminho e o hook manda o outro.
    const load = vi.spyOn(ctx.source as unknown as { load: (...a: unknown[]) => void }, 'load');
    ctx.hook({ hook_event_name: 'UserPromptSubmit', session_id: T, transcript_path: path });
    ctx.advance(3_000);
    ctx.poll();
    ctx.hook({ hook_event_name: 'UserPromptSubmit', session_id: T, transcript_path: path });
    ctx.advance(30_000);
    ctx.poll();
    expect(load.mock.calls.length <= 1).toBe(true);
    load.mockRestore();
  });

  it.each([
    { date: '2026/10/09', wait: 3_000 },
    { date: '2026/01/02', wait: 30_000 },
  ])('sem hook, revalida o rollout de thread revertido em $date sem perder as leituras entre varreduras', ({ date, wait }) => {
    const ctx = setup();
    const at = ctx.now() - 10_000;
    const old = ctx.home.rollout(T, [R.meta(T, { at }), R.user(T, 't1', 'u1', 'Turno antigo', at + 1), R.taskComplete('t1', at + 2)], { date, mtime: at + 2 });
    // A pasta antiga fica fora da varredura dos dois dias mais recentes.
    ctx.home.rollout(threadId(3), [], { date: '2026/10/10' });
    ctx.home.rollout(threadId(4), [], { date: '2026/10/09' });
    ctx.home.lock(T, at);
    ctx.source.boot();
    expect(ctx.source.transcriptPathOf(KEY)).toBe(old);
    expect(ctx.agent()).toMatchObject({ status: 'idle', title: 'Turno antigo' });
    const path = old.replace('.jsonl', `_${C}.jsonl`);
    writeFileSync(path, [R.meta(T, { at }), R.taskStarted('t2', ctx.now()), R.user(T, 't2', 'u2', 'Turno revertido', ctx.now() + 1)].join('\n') + '\n');
    ctx.home.touch(path, ctx.now());
    // Antes da próxima varredura, o tail atual ainda recebe linhas normalmente.
    ctx.home.append(old, [R.command(T, 't1', 'c1', 'npm test', { at: at + 3 })]);
    ctx.home.touch(old, at + 3);
    ctx.poll();
    expect(ctx.agent()?.stats.toolCalls).toBe(1);
    expect(ctx.source.transcriptPathOf(KEY)).toBe(old);
    ctx.advance(wait);
    ctx.poll();
    expect(ctx.source.transcriptPathOf(KEY)).toBe(path);
    expect(ctx.agent()).toMatchObject({ status: 'working', title: 'Turno revertido', stats: { toolCalls: 0 } });
  });

  it('mantém o rollout em leitura quando seu mtime atual é mais novo que o de outro arquivo do thread', () => {
    const ctx = setup();
    const at = ctx.now() - 10_000;
    const path = ctx.home.rollout(T, [R.meta(T, { at }), R.user(T, 't1', 'u1', 'Turno atual', at + 1), R.taskComplete('t1', at + 2)], { mtime: at + 2 });
    ctx.home.lock(T, at);
    ctx.source.boot();
    const other = path.replace('.jsonl', `_${C}.jsonl`);
    writeFileSync(other, [R.meta(T, { at }), R.user(T, 't2', 'u2', 'Outro rollout', at + 3), R.taskComplete('t2', at + 4)].join('\n') + '\n');
    ctx.home.touch(other, at + 4);
    ctx.home.append(path, [R.taskStarted('t3', ctx.now())]);
    ctx.home.touch(path, ctx.now());
    ctx.advance(3_000);
    ctx.poll();
    expect(ctx.source.transcriptPathOf(KEY)).toBe(path);
    expect(ctx.agent()).toMatchObject({ status: 'working', title: 'Turno atual' });
  });

  it('lock rápido não vira sessão; lock persistente carrega o histórico sem exibir conversa ociosa antiga', () => {
    const ctx = setup();
    ctx.home.rollout(T, [R.meta(T, { at: ctx.now() - 3_600_000 }), R.user(T, 't', 'u', 'antiga', ctx.now() - 3_600_000)], { mtime: ctx.now() - 3_600_000 });
    ctx.source.boot();
    ctx.home.lock(T, ctx.now());
    ctx.poll();
    ctx.advance(1_000);
    ctx.poll();
    expect(ctx.agent()).toBeUndefined();
    ctx.home.unlock(T);
    ctx.advance(1_000);
    ctx.poll();
    expect(ctx.agent()).toBeUndefined();
    // Carregar uma conversa antiga não conta como trabalho novo.
    ctx.home.lock(T, ctx.now());
    ctx.poll();
    expect(ctx.agent()).toBeUndefined();
    ctx.advance(3_500);
    ctx.poll();
    expect(ctx.office.get(KEY)?.status).toBe('idle');
    expect(ctx.agent()).toBeUndefined();
  });

  it('lock velho de crash (rollout parado há mais de 12 h, sem hook) fica fora; escrita nova reabre', () => {
    const ctx = setup();
    const old = ctx.now() - 13 * 3600_000;
    const path = ctx.home.rollout(T, [R.meta(T, { at: old }), R.taskStarted('t', old), R.user(T, 't', 'u', 'oi', old)], { mtime: old });
    ctx.home.lock(T, old);
    ctx.source.boot();
    expect(ctx.agent()).toBeUndefined();
    ctx.advance(1_000);
    ctx.home.append(path, [R.taskStarted('t2', ctx.now()), R.user(T, 't2', 'u2', 'voltei', ctx.now())]);
    ctx.poll();
    expect(ctx.agent()).toMatchObject({ status: 'working' });
  });

  it('ferramenta ainda pendente não vira ociosidade pelo silêncio do rollout', () => {
    const ctx = setup();
    const at = ctx.now() - 10_000;
    const path = ctx.home.rollout(T, [
      R.meta(T, { at, cwd: '/projetos/api' }), R.taskStarted('long', at),
      R.functionCall('long-command', 'exec_command', { cmd: 'long-running-task' }, at + 1),
    ]);
    ctx.home.lock(T, at);
    ctx.source.boot();
    ctx.advance(WORKING_QUIET_MS + IDLE_PRESENCE_MS + 1_000);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('working');
    ctx.home.append(path, [R.functionOutput('long-command', 'completed', ctx.now()), R.taskComplete('long', ctx.now())]);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('idle');
    ctx.advance(IDLE_PRESENCE_MS);
    ctx.poll();
    expect(ctx.agent()).toBeUndefined();
  });

  it('boot com ferramenta pendente preserva trabalho longo observado no rollout', () => {
    const ctx = setup();
    const at = ctx.now() - WORKING_QUIET_MS - 10_000;
    ctx.home.rollout(T, [
      R.meta(T, { at, cwd: '/projetos/api' }), R.taskStarted('long', at),
      R.functionCall('long-command', 'exec_command', { cmd: 'long-running-task' }, at + 1),
    ], { mtime: at + 1 });
    ctx.home.lock(T, at);
    ctx.source.boot();
    expect(ctx.agent()?.status).toBe('working');
  });

  it('thread antigo carregado (lock novo, rollout parado há dias) só aparece com atividade nova', () => {
    const ctx = setup();
    const old = ctx.now() - 3 * 86_400_000;
    const path = ctx.home.rollout(T, [R.meta(T, { at: old, cwd: '/projetos/velho' }), R.user(T, 't', 'u', 'antigo', old), R.taskComplete('t', old + 10)], { mtime: old });
    ctx.home.lock(T, ctx.now() - 30_000);
    ctx.source.boot();
    expect(ctx.agent()).toBeUndefined();
    expect(ctx.office.get(KEY)).toMatchObject({ roomId: '/projetos/velho', status: 'idle', title: 'antigo', statusSince: old + 10 });
    expect(ctx.office.commit().snapshot.rooms).toEqual([]);
    ctx.home.append(path, [R.taskStarted('t2', ctx.now()), R.user(T, 't2', 'u2', 'voltei', ctx.now())]);
    ctx.poll();
    expect(ctx.agent()).toMatchObject({ roomId: '/projetos/velho', status: 'working', title: 'antigo' });
    // Lock sem rollout esquecido há mais de 12 h (crash antes do primeiro prompt): fora.
    ctx.home.lock(C, ctx.now() - 13 * 3600_000);
    ctx.poll();
    expect(ctx.agent(`.codex:${C}`)).toBeUndefined();
  });

  it('turno concluído sai em 15 min apesar do lock; polling não renova e o próximo prompt reaparece', () => {
    const ctx = setup();
    const at = ctx.now();
    const path = ctx.home.rollout(T, [R.meta(T, { at: at - 60_000 }), R.taskStarted('t', at - 50_000), R.user(T, 't', 'u', 'testar', at - 49_000), R.taskComplete('t', at)]);
    ctx.home.lock(T, at - 60_000);
    ctx.source.boot();
    const original = ctx.agent()!;
    expect(original.statusSince).toBe(at);
    ctx.advance(IDLE_PRESENCE_MS - 1);
    ctx.poll();
    expect(ctx.agent()).toBeDefined();
    ctx.advance(1);
    ctx.poll();
    expect(ctx.agent()).toBeUndefined();
    expect(ctx.office.commit().snapshot.rooms).toEqual([]);
    expect(ctx.source.transcriptPathOf(KEY)).toBe(path);
    ctx.advance(3 * 3600_000);
    ctx.poll();
    expect(ctx.agent()).toBeUndefined();
    ctx.home.append(path, [R.taskStarted('t2', ctx.now()), R.user(T, 't2', 'u2', 'mais testes', ctx.now())]);
    ctx.poll();
    expect(ctx.agent()).toMatchObject({ id: original.id, name: original.name, status: 'working' });
  });

  it('lock sem rollout (CLI aberta, ainda sem mensagem): fica fora até o projeto aparecer e entra direto na sala dele', () => {
    const ctx = setup();
    ctx.home.lock(T, ctx.now() - 20_000);
    ctx.source.boot();
    // O lock não diz a pasta: sem projeto, sem sala (nada de sala provisória).
    expect(ctx.agent()).toBeUndefined();
    expect(ctx.office.commit().snapshot.rooms).toEqual([]);
    ctx.home.rollout(T, [R.meta(T, { at: ctx.now(), cwd: '/projetos/api' }), R.taskStarted('t1', ctx.now()), R.user(T, 't1', 'u1', 'Comece', ctx.now())]);
    ctx.advance(3_100);
    ctx.poll();
    expect(ctx.agent()).toMatchObject({ roomId: '/projetos/api', status: 'working', title: 'Comece' });
    const rooms = ctx.office.commit().snapshot.rooms.map((r) => r.id);
    expect(rooms).toEqual(['/projetos/api']);
  });

  it('lock sem rollout: um hook que diz o projeto faz o agente entrar na hora, já na sala certa', () => {
    const ctx = setup();
    ctx.source.boot();
    ctx.home.lock(T, ctx.now() - 60_000);
    ctx.poll();
    expect(ctx.agent()).toBeUndefined();
    expect(ctx.hook({ hook_event_name: 'SessionStart', session_id: T, cwd: '/projetos/api', transcript_path: null, model: 'gpt-teste-codex', source: 'startup' })).toBe(true);
    expect(ctx.agent()).toMatchObject({ roomId: '/projetos/api', status: 'idle', provider: 'codex' });
  });

  it('threads internos (guardian, revisão) ficam fora', () => {
    const ctx = setup();
    const at = ctx.now() - 5_000;
    ctx.home.rollout(T, [R.meta(T, { at, source: SOURCES.guardian() }), R.taskStarted('t', at)]);
    ctx.home.rollout(C, [R.meta(C, { at, source: SOURCES.review() }), R.taskStarted('t', at)]);
    ctx.home.lock(T, at);
    ctx.home.lock(C, at);
    ctx.source.boot();
    expect(ctx.agents()).toEqual([]);
  });

  it('sem thread-writer-locks/: presença pelo rollout modificado nos últimos 30 min', () => {
    const ctx = setup({ noLocks: true });
    const old = ctx.now() - 2 * 3600_000;
    ctx.home.rollout(T, [R.meta(T, { at: ctx.now() - 60_000 }), R.user(T, 't', 'u', 'recente', ctx.now() - 60_000)]);
    ctx.home.rollout(C, [R.meta(C, { at: old }), R.user(C, 't', 'u', 'velha', old)], { mtime: old });
    ctx.source.boot();
    expect(ctx.agents().map((a) => a.id)).toEqual([KEY]);
  });
});

describe('fonte do Codex: subagentes', () => {
  it('subagente entra como sub do pai enquanto trabalha e entrega ao concluir o turno', () => {
    const ctx = setup();
    const at = ctx.now() - 10_000;
    ctx.home.rollout(T, [R.meta(T, { at }), R.taskStarted('p1', at), R.user(T, 'p1', 'u', 'Investigue com ajuda', at)]);
    const sub = ctx.home.rollout(C, [
      R.meta(C, { at: at + 1_000, sessionId: T, source: SOURCES.sub(T, 'explorer') }),
      R.taskStarted('s1', at + 1_000),
      R.user(C, 's1', 'su', 'Procure onde o login é validado', at + 1_100),
    ]);
    ctx.home.lock(T, at);
    ctx.home.lock(C, at + 1_000);
    ctx.source.boot();
    expect(ctx.agent(`.codex:${C}`)).toMatchObject({
      kind: 'sub',
      provider: 'codex',
      parentId: KEY,
      sessionId: C,
      role: 'Explorer',
      title: 'Procure onde o login é validado',
      status: 'working',
      roomId: '/projetos/loja',
    });
    ctx.advance(1_000);
    ctx.home.append(sub, [R.agent(C, 's1', 'sa', 'Está em auth.ts', ctx.now()), R.taskComplete('s1', ctx.now() + 1)]);
    ctx.poll();
    expect(ctx.agent(`.codex:${C}`)?.status).toBe('done');
    expect(ctx.notices.some((n) => n.text.includes('entregou'))).toBe(true);
    // Volta a trabalhar (o pai mandou outra tarefa).
    ctx.advance(1_000);
    ctx.home.append(sub, [R.taskStarted('s2', ctx.now())]);
    ctx.poll();
    expect(ctx.agent(`.codex:${C}`)?.status).toBe('working');
    // Lock sumiu: entrega e sai.
    ctx.home.unlock(C);
    ctx.poll();
    expect(ctx.agent(`.codex:${C}`)?.status).toBe('working');
    ctx.advance(2_000);
    ctx.poll();
    expect(ctx.agent(`.codex:${C}`)?.status).toBe('done');
    expect(ctx.agent()?.status).toBe('working');
  });

  it('subagente já ocioso ao subir não aparece', () => {
    const ctx = setup();
    const at = ctx.now() - 10_000;
    ctx.home.rollout(T, [R.meta(T, { at })]);
    ctx.home.rollout(C, [R.meta(C, { at, sessionId: T, source: SOURCES.sub(T) }), R.taskStarted('s', at), R.taskComplete('s', at + 10)]);
    ctx.home.lock(T, at);
    ctx.home.lock(C, at);
    ctx.source.boot();
    expect(ctx.agents().map((a) => a.id)).toEqual([KEY]);
  });

  it('lock antigo não traz de volta o subagente após sair e expirar no escritório; turno novo restaura a identidade', () => {
    const ctx = setup();
    const at = ctx.now() - 10_000;
    ctx.home.rollout(T, [R.meta(T, { at, cwd: '/projetos/loja' }), R.taskStarted('parent', at)]);
    const child = ctx.home.rollout(C, [
      R.meta(C, { at: at + 1_000, sessionId: T, source: SOURCES.sub(T, 'explorer') }),
      R.taskStarted('child-1', at + 1_000),
      R.user(C, 'child-1', 'u-child', 'Investigue o fluxo', at + 1_100),
    ]);
    const childId = `.codex:${C}`;
    ctx.home.lock(T, at);
    ctx.home.lock(C, at + 1_000);
    ctx.source.boot();
    const original = ctx.agent(childId)!;
    expect(original).toMatchObject({ kind: 'sub', parentId: KEY, status: 'working' });
    expect(ctx.agent()?.status).toBe('working');

    ctx.home.unlock(C);
    ctx.poll();
    ctx.advance(2_000);
    ctx.poll();
    expect(ctx.agent(childId)?.status).toBe('done');
    expect(ctx.agent()?.status).toBe('working');

    // Reabrir o mesmo lock/rollout antigo não é prova de uma tarefa nova.
    ctx.home.lock(C, at + 1_000);
    ctx.poll();
    expect(ctx.agent(childId)?.status).toBe('done');
    expect(ctx.agent()?.status).toBe('working');
    ctx.advance(DONE_GRACE_MS);
    ctx.poll();
    expect(ctx.agent(childId)).toBeUndefined();
    expect(ctx.agent()?.status).toBe('working');
    ctx.poll();
    expect(ctx.agent(childId)).toBeUndefined();

    // Um marcador de turno novo no mesmo rollout restaura o mesmo personagem.
    ctx.home.append(child, [R.taskStarted('child-2', ctx.now())]);
    ctx.poll();
    expect(ctx.agent(childId)).toMatchObject({ id: original.id, name: original.name, kind: 'sub', status: 'working' });
    ctx.advance(1_000);
    ctx.poll();
    expect(ctx.agent(childId)?.status).toBe('working');
    expect(ctx.agent()?.status).toBe('working');
  });

  it('turno concluído com o lock ainda presente não reaparece quando o registro do escritório expira', () => {
    const ctx = setup();
    const at = ctx.now() - 10_000;
    ctx.home.rollout(T, [R.meta(T, { at, cwd: '/projetos/loja' }), R.taskStarted('parent', at)]);
    const child = ctx.home.rollout(C, [
      R.meta(C, { at: at + 1_000, sessionId: T, source: SOURCES.sub(T, 'explorer') }),
      R.taskStarted('child-1', at + 1_000),
      R.user(C, 'child-1', 'u-child', 'Investigue o fluxo', at + 1_100),
    ]);
    const childId = `.codex:${C}`;
    ctx.home.lock(T, at);
    ctx.home.lock(C, at + 1_000);
    ctx.source.boot();
    const original = ctx.agent(childId)!;
    expect(original.status).toBe('working');

    ctx.home.append(child, [R.taskComplete('child-1', ctx.now())]);
    ctx.poll();
    expect(ctx.agent(childId)?.status).toBe('done');
    expect(ctx.agent()?.status).toBe('working');
    ctx.advance(DONE_GRACE_MS);
    ctx.poll();
    expect(ctx.agent(childId)).toBeUndefined();
    expect(ctx.agent()?.status).toBe('working');
    ctx.poll();
    expect(ctx.agent(childId)).toBeUndefined();
  });

  it('início novo já no rollout quando a conclusão é lida reabre o mesmo subagente', () => {
    const ctx = setup();
    const at = ctx.now() - 10_000;
    ctx.home.rollout(T, [R.meta(T, { at, cwd: '/projetos/loja' }), R.taskStarted('parent', at)]);
    const child = ctx.home.rollout(C, [
      R.meta(C, { at: at + 1_000, sessionId: T, source: SOURCES.sub(T, 'explorer') }),
      R.taskStarted('child-1', at + 1_000),
      R.user(C, 'child-1', 'u-child', 'Investigue o fluxo', at + 1_100),
    ]);
    const childId = `.codex:${C}`;
    ctx.home.lock(T, at);
    ctx.home.lock(C, at + 1_000);
    ctx.source.boot();
    const original = ctx.agent(childId)!;
    expect(original.status).toBe('working');

    // Both source events arrive in one poll; the new task is newer than completion,
    // even though the Office delivery activity is timestamped at read time.
    const completedAt = ctx.now() - 10;
    const startedAt = completedAt + 5;
    ctx.home.append(child, [R.taskComplete('child-1', completedAt), R.taskStarted('child-2', startedAt)]);
    ctx.poll();
    expect(ctx.agent(childId)).toMatchObject({ id: original.id, name: original.name, kind: 'sub', status: 'working' });
    expect(ctx.agent()?.status).toBe('working');
    ctx.poll();
    expect(ctx.agent(childId)?.status).toBe('working');
    expect(ctx.agent()?.status).toBe('working');
  });
});

describe('fonte do Codex: uso do plano', () => {
  it('o rate_limits mais recente entre as sessões vai para a conta, com o plano; sem cota', () => {
    const ctx = setup();
    const at = ctx.now() - 60_000;
    ctx.home.rollout(T, [R.meta(T, { at }), R.tokens({ input: 1, output: 1, at, rateLimits: { primary: { used: 30 }, plan: 'pro' } })]);
    ctx.home.rollout(C, [R.meta(C, { at: at - 1_000 }), R.tokens({ input: 1, output: 1, at: at - 1_000, rateLimits: { primary: { used: 99 } } })]);
    ctx.home.lock(T, at);
    ctx.home.lock(C, at);
    ctx.source.boot();
    const acc = ctx.accounts.list(new Map())[0];
    expect(acc).toMatchObject({ id: '.codex', plan: 'Pro', usageStatus: 'ok', usage: { source: 'codex', fetchedAt: at, fiveHour: { utilization: 30 } } });
    const path = ctx.home.rollout(T, []);
    ctx.home.append(path, [R.tokens({ input: 1, output: 1, at: ctx.now(), rateLimits: { primary: null, secondary: null, reached: 'workspace_owner_credits_depleted' } })]);
    ctx.poll();
    expect(ctx.accounts.list(new Map())[0].usage).toEqual({ source: 'codex', fetchedAt: ctx.now(), noQuota: true });
  });

  it('conta sem sessão aberta: o uso do último rollout (com a idade dele)', () => {
    const ctx = setup();
    const at = ctx.now() - 2 * 3600_000;
    ctx.home.rollout(T, [R.meta(T, { at }), R.tokens({ input: 1, output: 1, at, rateLimits: { plan: 'plus' } })], { mtime: at });
    ctx.source.boot();
    expect(ctx.agents()).toEqual([]);
    expect(ctx.accounts.list(new Map())[0]).toMatchObject({ plan: 'Plus', usageStatus: 'stale', usage: { fetchedAt: at } });
  });

  it('conta sem sessão aberta: pula o rollout mais recente sem números e acha o uso numa pasta de data antiga', () => {
    const ctx = setup();
    const at = ctx.now() - 5 * 3600_000;
    // Sessão retomada: o arquivo fica na pasta da criação (antiga), mas foi mexido há pouco.
    ctx.home.rollout(T, [R.meta(T, { at }), R.tokens({ input: 1, output: 1, at, rateLimits: { plan: 'team' } })], { date: '2026/01/02', mtime: at });
    // Arquivada depois, sem nenhum token_count: é a mais recente, mas não diz nada do uso.
    const T3 = threadId(3);
    ctx.home.rollout(T3, [R.meta(T3, { at: at + 60_000 })], { archived: true, mtime: at + 60_000 });
    ctx.source.boot();
    expect(ctx.accounts.list(new Map())[0]).toMatchObject({ plan: 'Team', usageStatus: 'stale', usage: { source: 'codex', fetchedAt: at } });
  });
});

describe('fonte do Codex: eventos de hook', () => {
  const ev = (name: string, extra: Record<string, unknown> = {}) => ({
    hook_event_name: name,
    session_id: T,
    cwd: '/projetos/api',
    transcript_path: null,
    model: 'gpt-teste-codex',
    permission_mode: 'default',
    turn_id: 'turn1',
    ...extra,
  });

  it('SessionStart: o agente aparece já, na sala do cwd do evento, antes do lock e do rollout', () => {
    const ctx = setup();
    ctx.source.boot();
    expect(ctx.hook(ev('SessionStart', { source: 'startup' }))).toBe(true);
    expect(ctx.agent()).toMatchObject({ roomId: '/projetos/api', provider: 'codex', status: 'idle' });
  });

  it('prompt, ferramenta (sem duplicar com o item concluído), aprovação e fim do turno', () => {
    const ctx = setup();
    ctx.source.boot();
    expect(ctx.hook(ev('UserPromptSubmit', { prompt: 'rode os testes' }))).toBe(true);
    expect(ctx.agent()?.status).toBe('working');
    expect(ctx.hook(ev('PreToolUse', { tool_name: 'Bash', tool_use_id: 'call_7', tool_input: { command: 'npm test' } }))).toBe(true);
    expect(ctx.agent()?.activity).toMatchObject({ id: `${KEY}#call_7`, text: 'Rodando testes', tool: 'Bash' });
    expect(ctx.hook(ev('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'npm test', description: 'x' } }))).toBe(true);
    expect(ctx.agent()).toMatchObject({ status: 'waiting', waitingFor: 'aprovar um comando' });
    // O rollout aparece com a linha antiga do turno: não desfaz a espera.
    ctx.advance(10);
    const path = ctx.home.rollout(T, [R.meta(T, { at: ctx.now() - 5_000, cwd: '/projetos/api' }), R.taskStarted('turn1', ctx.now() - 4_000)]);
    ctx.home.lock(T, ctx.now() - 5_000);
    ctx.advance(3_100);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('waiting');
    // Aprovou no terminal: o comando concluiu (mesmo call_id: não duplica a atividade).
    ctx.home.append(path, [R.command(T, 'turn1', 'call_7', 'npm test', { at: ctx.now(), output: 'ok' })]);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('working');
    const recent = ctx.office.detail(KEY)!.history.filter((a) => a.id === `${KEY}#call_7`);
    expect(recent).toHaveLength(1);
    expect(ctx.hook(ev('PostToolUse', { tool_name: 'Bash', tool_use_id: 'call_7', tool_input: {}, tool_response: {} }))).toBe(true);
    expect(ctx.hook(ev('Stop', { stop_hook_active: false, last_assistant_message: 'ok' }))).toBe(true);
    expect(ctx.agent()?.status).toBe('idle');
  });

  it('apply_patch e MCP: as mesmas atividades do Claude Code', () => {
    const ctx = setup();
    ctx.source.boot();
    ctx.hook(ev('PreToolUse', { tool_name: 'apply_patch', tool_use_id: 'c1', tool_input: { command: '*** Begin Patch\n*** Update File: src/app.ts\n@@\n-a\n+b\n*** End Patch' } }));
    expect(ctx.agent()?.activity).toMatchObject({ text: 'Editando app.ts', tool: 'Edit' });
    ctx.hook(ev('PreToolUse', { tool_name: 'mcp__github__merge_pull_request', tool_use_id: 'c2', tool_input: { pullNumber: 3 } }));
    expect(ctx.agent()?.activity).toMatchObject({ text: 'GitHub: merge pull request', tool: 'mcp__github__merge_pull_request' });
  });

  it('agent_id vs session_id: o evento de subagente vai para o filho, que entra como sub do pai', () => {
    const ctx = setup();
    ctx.source.boot();
    ctx.hook(ev('SessionStart'));
    expect(ctx.hook(ev('SubagentStart', { agent_id: C, agent_type: 'worker' }))).toBe(true);
    expect(ctx.agent(`.codex:${C}`)).toMatchObject({ kind: 'sub', parentId: KEY, role: 'Worker', status: 'working' });
    expect(ctx.hook(ev('PreToolUse', { agent_id: C, agent_type: 'worker', tool_name: 'Bash', tool_use_id: 'c9', tool_input: { command: 'ls' } }))).toBe(true);
    expect(ctx.agent(`.codex:${C}`)?.activity?.id).toBe(`.codex:${C}#c9`);
    expect(ctx.agent()?.activity?.id).not.toBe(`${KEY}#c9`);
    expect(ctx.hook(ev('PermissionRequest', { agent_id: C, tool_name: 'Bash', tool_input: { command: 'rm x' } }))).toBe(true);
    expect(ctx.agent(`.codex:${C}`)?.status).toBe('waiting');
    expect(ctx.agent()?.status).not.toBe('waiting');
    expect(ctx.hook(ev('SubagentStop', { agent_id: C, agent_type: 'worker', stop_hook_active: false, agent_transcript_path: null }))).toBe(true);
    expect(ctx.agent(`.codex:${C}`)?.status).toBe('done');
  });

  it('sub concluído não retorna por PostToolUse/compactação atrasados, antes ou depois de sair', () => {
    const ctx = setup();
    ctx.source.boot();
    ctx.hook(ev('SessionStart'));
    ctx.hook(ev('SubagentStart', { agent_id: C, agent_type: 'worker' }));
    ctx.hook(ev('SubagentStop', { agent_id: C }));
    for (const delay of [1_000, 30_000]) {
      ctx.advance(delay);
      ctx.poll();
      for (const event of ['PostToolUse', 'PreCompact', 'PostCompact']) {
        ctx.hook(ev(event, { agent_id: C, tool_name: 'Bash', tool_use_id: 'late', tool_response: {} }));
        expect(ctx.agent(`.codex:${C}`)?.status).not.toBe('working');
      }
    }
    expect(ctx.agent(`.codex:${C}`)).toBeUndefined();
    ctx.hook(ev('SubagentStart', { agent_id: C, agent_type: 'worker' }));
    expect(ctx.agent(`.codex:${C}`)?.status).toBe('working');
  });

  it('sub já concluído ao iniciar ignora eventos tardios e aceita uma ferramenta nova', () => {
    const ctx = setup();
    const at = ctx.now() - 10_000;
    ctx.home.rollout(T, [R.meta(T, { at, cwd: '/projetos/api' }), R.taskStarted('parent', at)]);
    ctx.home.rollout(C, [
      R.meta(C, { at, sessionId: T, source: SOURCES.sub(T, 'worker') }),
      R.taskStarted('old', at + 1_000),
      R.taskComplete('old', at + 2_000),
    ]);
    ctx.home.lock(T, at);
    ctx.home.lock(C, at);
    ctx.source.boot();
    expect(ctx.agent(`.codex:${C}`)).toBeUndefined();
    for (const event of ['PostToolUse', 'PreCompact', 'PostCompact']) {
      ctx.advance(1_000);
      ctx.hook(ev(event, { agent_id: C, tool_name: 'Bash', tool_use_id: 'old' }));
      expect(ctx.agent(`.codex:${C}`)).toBeUndefined();
    }
    ctx.advance(1_000);
    ctx.hook(ev('PreToolUse', { agent_id: C, tool_name: 'Bash', tool_use_id: 'fresh', tool_input: { command: 'npm test' } }));
    expect(ctx.agent(`.codex:${C}`)).toMatchObject({ status: 'working', parentId: KEY });
    ctx.poll();
    expect(ctx.agent(`.codex:${C}`)?.status).toBe('working');
  });

  it('sub descoberto durante aprovação continua trabalhando quando o comando termina', () => {
    const ctx = setup();
    ctx.source.boot();
    ctx.hook(ev('SessionStart'));
    // O hook inicial não chegou: aprovação e resultado bastam para acompanhar trabalho real.
    ctx.hook(ev('PermissionRequest', { agent_id: C, tool_name: 'Bash', tool_input: { command: 'npm test' } }));
    expect(ctx.agent(`.codex:${C}`)?.status).toBe('waiting');
    ctx.hook(ev('PostToolUse', { agent_id: C, tool_name: 'Bash', tool_use_id: 'approved', tool_response: {} }));
    expect(ctx.agent(`.codex:${C}`)?.status).toBe('working');
  });

  it.each([
    ['Revisão', 'Revisão'],
    ['A'.repeat(41), undefined],
    ['Teste\u202eabc', undefined],
    ['Teste\u0000abc', undefined],
    ['sk-proj-0123456789abcdef', 'sk-***'],
  ])('valida o perfil do hook antes de exibir %s', (agentType, expected) => {
    const ctx = setup();
    ctx.source.boot();
    ctx.hook(ev('SessionStart'));
    expect(ctx.hook(ev('SubagentStart', { agent_id: C, agent_type: agentType }))).toBe(true);
    const child = ctx.agent('.codex:' + C);
    expect(child).toBeDefined();
    expect(child?.codexProfileName).toBe(expected);
  });

  it('atualiza o papel do subagente quando o rollout chega depois do hook', () => {
    const ctx = setup();
    ctx.source.boot();
    ctx.hook(ev('SessionStart'));
    expect(ctx.hook(ev('SubagentStart', { agent_id: C }))).toBe(true);

    const id = `.codex:${C}`;
    const initial = ctx.agent(id);
    expect(initial).toMatchObject({ parentId: KEY, role: 'Subagente (Codex)' });
    expect(initial?.codexProfileName).toBeUndefined();

    const now = ctx.now();
    ctx.home.rollout(C, [
      R.meta(C, { at: now, sessionId: T, source: SOURCES.sub(T, 'revisor') }),
      R.taskStarted('child-turn', now),
    ]);
    ctx.advance(3_100);
    ctx.poll();

    expect(ctx.agent(id)).toMatchObject({ parentId: KEY, name: initial?.name, role: 'Revisor', codexProfileName: 'revisor' });
    expect(ctx.agent()?.role).toBe('Agente principal (Codex)');
  });

  it('evento desconhecido, sessão inválida ou sem conta que case: false', () => {
    const ctx = setup({ names: ['.codex', '.codex-trabalho'] });
    ctx.source.boot();
    expect(ctx.hook(ev('Desconhecido'))).toBe(false);
    expect(ctx.hook(ev('SessionStart', { session_id: 'nao-e-uuid' }))).toBe(false);
    // Duas contas e nada que diga qual: não casa.
    expect(ctx.hook(ev('SessionStart'))).toBe(false);
    // Pelo id da conta, pela pasta ou pelo transcript_path.
    expect(ctx.hook(ev('SessionStart'), '.codex-trabalho')).toBe(true);
    expect(ctx.agent(`.codex-trabalho:${T}`)?.account).toBe('.codex-trabalho');
    expect(ctx.hook(ev('SessionStart', { session_id: C }), ctx.homes[0].dir)).toBe(true);
    expect(ctx.agent(`.codex:${C}`)).toBeDefined();
    const T3 = threadId(3);
    const tp = join(ctx.homes[1].dir, 'sessions', '2026', '10', '09', `rollout-2026-10-09T09-00-00-${T3}.jsonl`);
    expect(ctx.hook(ev('SessionStart', { session_id: T3, transcript_path: tp }))).toBe(true);
    expect(ctx.agent(`.codex-trabalho:${T3}`)).toBeDefined();
    // SessionEnd de sessão que ninguém conhece: false.
    expect(ctx.hook(ev('SessionEnd', { session_id: threadId(4), reason: 'other' }), '.codex')).toBe(false);
  });

  it('subagente cujo primeiro evento é um pedido de aprovação entra já esperando', () => {
    const ctx = setup();
    ctx.source.boot();
    ctx.hook(ev('SessionStart'));
    expect(ctx.hook(ev('PermissionRequest', { agent_id: C, agent_type: 'worker', tool_name: 'Bash', tool_input: { command: 'rm -rf build' } }))).toBe(true);
    expect(ctx.agent(`.codex:${C}`)).toMatchObject({ kind: 'sub', parentId: KEY, status: 'waiting', waitingFor: 'aprovar um comando' });
  });

  it('Docker: o hook roda no host e casa a conta pela pasta do HOST (configDir) ou pelo transcript_path de lá', () => {
    const ctx = setup({
      names: ['.codex', '.codex-b'],
      env: (dirs) => ({
        HABBLAUD_ACCOUNTS: JSON.stringify([
          { id: '.codex', provider: 'codex', configDir: '/Users/host/.codex', mountDir: dirs[0], short: 'CX', name: 'Codex CX', color: '#111111' },
          { id: '.codex-b', provider: 'codex', configDir: '/Users/host/.codex-b', mountDir: dirs[1], short: 'CB', name: 'Codex CB', color: '#222222' },
        ]),
      }),
    });
    ctx.source.boot();
    expect(ctx.accounts.list(new Map()).map((a) => [a.id, a.configDir, a.short])).toEqual([
      ['.codex', '/Users/host/.codex', 'CX'],
      ['.codex-b', '/Users/host/.codex-b', 'CB'],
    ]);
    expect(ctx.source.sources().map((s) => s.path)).toEqual(['/Users/host/.codex', '/Users/host/.codex-b']);
    expect(ctx.hook(ev('SessionStart'), '/Users/host/.codex-b')).toBe(true);
    expect(ctx.agent(`.codex-b:${T}`)).toBeDefined();
    const tp = `/Users/host/.codex/sessions/2026/10/09/rollout-2026-10-09T09-00-00-${C}.jsonl`;
    expect(ctx.hook(ev('SessionStart', { session_id: C, transcript_path: tp }))).toBe(true);
    expect(ctx.agent(`.codex:${C}`)).toBeDefined();
  });

  it('a presença do hook dura 60 s sem lock; SessionEnd fecha', () => {
    const ctx = setup();
    ctx.source.boot();
    ctx.hook(ev('SessionStart'));
    ctx.advance(30_000);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('idle');
    ctx.advance(31_000);
    ctx.poll();
    ctx.advance(2_000);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('offline');
    // De novo, agora com lock: SessionEnd fecha quando o lock some (ou depois de 5 s).
    ctx.advance(30_000);
    ctx.poll();
    ctx.hook(ev('SessionStart'));
    ctx.home.lock(T, ctx.now() - 10_000);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('idle');
    expect(ctx.hook(ev('SessionEnd', { reason: 'other' }))).toBe(true);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('idle');
    ctx.advance(6_000);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('offline');
  });

  it('resultado ou compactação atrasados não reabrem uma sessão principal encerrada', () => {
    const ctx = setup();
    ctx.source.boot();
    ctx.hook(ev('UserPromptSubmit', { prompt: 'Trabalhe no projeto' }));
    ctx.hook(ev('SessionEnd'));
    expect(ctx.agent()?.status).toBe('offline');
    for (const event of ['PostToolUse', 'PreCompact', 'PostCompact']) {
      ctx.advance(1_000);
      ctx.hook(ev(event, { tool_name: 'Bash', tool_use_id: 'old' }));
      expect(ctx.agent()?.status).toBe('offline');
    }
    ctx.advance(1_000);
    ctx.hook(ev('UserPromptSubmit', { prompt: 'Tarefa realmente nova' }));
    expect(ctx.agent()?.status).toBe('working');
  });

  it.each(['Stop', 'Interrupt'])('%s não é desfeito por resultado ou compactação atrasados', (endEvent) => {
    const ctx = setup();
    ctx.source.boot();
    ctx.hook(ev('UserPromptSubmit', { prompt: 'Primeira tarefa' }));
    ctx.advance(1_000);
    ctx.hook(ev(endEvent));
    expect(ctx.agent()?.status).toBe('idle');
    for (const event of ['PostToolUse', 'PreCompact', 'PostCompact']) {
      ctx.advance(1_000);
      ctx.hook(ev(event, { tool_name: 'Bash', tool_use_id: 'old' }));
      expect(ctx.agent()?.status).toBe('idle');
    }
    ctx.hook(ev('PreToolUse', { tool_name: 'Bash', tool_use_id: 'new', tool_input: { command: 'new-command' } }));
    expect(ctx.agent()?.status).toBe('working');
  });

  it.each(['SessionEnd', 'Stop', 'Interrupt'].flatMap((endEvent) => [false, true].map((newTool) => ({ endEvent, newTool }))))('$endEvent descarta ferramenta antiga sem perder ferramenta nova ($newTool)', ({ endEvent, newTool }) => {
    const ctx = setup();
    const at = ctx.now() - 10_000;
    const path = ctx.home.rollout(T, [
      R.meta(T, { at, cwd: '/projetos/api' }),
      R.taskStarted('old', at),
      R.functionCall('abandoned', 'exec_command', { cmd: 'old-command' }, at + 1),
    ]);
    ctx.home.lock(T, at);
    ctx.source.boot();
    ctx.hook(ev(endEvent));
    ctx.advance(6_000);
    ctx.poll();
    expect(ctx.agent()?.status).toBe(endEvent === 'SessionEnd' ? 'offline' : 'idle');
    ctx.advance(1_000);
    ctx.hook(ev('UserPromptSubmit', { prompt: 'Próxima tarefa' }));
    if (newTool) {
      ctx.advance(1);
      ctx.home.append(path, [R.functionCall('new-command', 'exec_command', { cmd: 'new-command' }, ctx.now())]);
      ctx.poll();
    }
    ctx.advance(WORKING_QUIET_MS + 1_000);
    ctx.poll();
    expect(ctx.agent()?.status).toBe(newTool ? 'working' : 'idle');
  });

  it('chamada antiga lida depois do encerramento não contamina a tarefa retomada', () => {
    const ctx = setup();
    const at = ctx.now() - 10_000;
    const path = ctx.home.rollout(T, [R.meta(T, { at, cwd: '/projetos/api' }), R.taskStarted('old', at)]);
    ctx.home.lock(T, at);
    ctx.source.boot();
    ctx.hook(ev('SessionEnd'));
    ctx.advance(6_000);
    ctx.poll();
    ctx.advance(1_000);
    ctx.hook(ev('UserPromptSubmit', { prompt: 'Tarefa nova sem ferramenta' }));
    ctx.home.append(path, [R.functionCall('late-old', 'exec_command', { cmd: 'old-command' }, at + 1)]);
    ctx.poll();
    ctx.advance(WORKING_QUIET_MS + 1_000);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('idle');
  });

  it('hooks acompanham comando longo e encerram somente a chamada correspondente', () => {
    const ctx = setup();
    const at = ctx.now() - 10_000;
    ctx.home.rollout(T, [R.meta(T, { at, cwd: '/projetos/api' }), R.taskStarted('turn', at)]);
    ctx.home.lock(T, at);
    ctx.source.boot();
    for (const id of ['first', 'second']) ctx.hook(ev('PreToolUse', { tool_use_id: id, tool_name: 'Bash', tool_input: { command: 'long-command' } }));
    ctx.advance(WORKING_QUIET_MS + 1_000);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('working');
    ctx.hook(ev('PostToolUse', { tool_use_id: 'first', tool_response: {} }));
    ctx.advance(WORKING_QUIET_MS + 1_000);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('working');
    ctx.hook(ev('PostToolUse', { tool_use_id: 'second', tool_response: {} }));
    ctx.advance(WORKING_QUIET_MS + 1_000);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('idle');
  });

  it('início explícito no mesmo milissegundo retoma a sessão encerrada', () => {
    const ctx = setup();
    ctx.source.boot();
    ctx.hook(ev('UserPromptSubmit', { prompt: 'Primeira tarefa' }));
    ctx.hook(ev('SessionEnd'));
    expect(ctx.agent()?.status).toBe('offline');
    ctx.hook(ev('UserPromptSubmit', { prompt: 'Próxima tarefa' }));
    expect(ctx.agent()?.status).toBe('working');
  });

  it('evento tardio do filho não recria o pai encerrado após expirar os registros', () => {
    const ctx = setup();
    ctx.source.boot();
    ctx.hook(ev('UserPromptSubmit', { prompt: 'Trabalhe no projeto' }));
    ctx.hook(ev('SubagentStart', { agent_id: C }));
    ctx.hook(ev('SessionEnd'));
    ctx.advance(61_000);
    ctx.poll();
    ctx.advance(30_000);
    ctx.poll();
    expect(ctx.agent()).toBeUndefined();
    ctx.hook(ev('PostToolUse', { agent_id: C, tool_name: 'Bash', tool_use_id: 'old' }));
    expect(ctx.agent()).toBeUndefined();
    expect(ctx.agent(`.codex:${C}`)).toBeUndefined();
  });

  it('lock recriado sem tarefa nova não desfaz SessionEnd', () => {
    const ctx = setup();
    const at = ctx.now() - 10_000;
    const path = ctx.home.rollout(T, [R.meta(T, { at, cwd: '/projetos/api' }), R.taskStarted('old', at)]);
    ctx.home.lock(T, at);
    ctx.source.boot();
    ctx.hook(ev('SessionEnd'));
    ctx.advance(6_000);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('offline');
    ctx.home.unlock(T);
    ctx.home.lock(T, ctx.now());
    ctx.advance(4_000);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('offline');
    ctx.home.append(path, [R.taskStarted('fresh', ctx.now())]);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('working');
  });

  it('Docker sem a pasta de locks montada: o hook dá presença; sem eventos por 60 s, sai', () => {
    const ctx = setup({ noLocks: true });
    ctx.source.boot();
    ctx.hook(ev('UserPromptSubmit', { prompt: 'x' }));
    expect(ctx.agent()?.status).toBe('working');
    ctx.advance(61_000);
    ctx.poll();
    ctx.advance(2_000);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('offline');
  });
});

describe('fonte do Codex: perguntas', () => {
  const ev = (name: string, extra: Record<string, unknown> = {}) => ({ hook_event_name: name, session_id: T, cwd: '/projetos/api', ...extra });
  const input = { questions: [{ title: 'Pode verificar o navegador?', options: ['Pronto', 'Preciso de tempo'] }] };
  const answer = (callId: string) => `<send_user_message_question_reply>\n${JSON.stringify([{ questionItemId: JSON.stringify(['request_user_input_async', callId, 0]), answer: 'Pronto' }])}\n</send_user_message_question_reply>`;

  it('pergunta ao vivo gera chamada, contador e conteúdo, permanecendo durante trabalho até a resposta', () => {
    const ctx = setup();
    const at = ctx.now();
    const path = ctx.home.rollout(T, [R.meta(T, { at: at - 60_000 }), R.taskStarted('turn', at - 50_000)]);
    ctx.home.lock(T, at - 60_000);
    ctx.source.boot();
    ctx.advance(100);
    ctx.home.append(path, [R.functionCall('ask', 'request_user_input_async', input, ctx.now()), R.functionOutput('ask', '{"accepted":true}', ctx.now() + 1)]);
    ctx.poll();
    expect(ctx.agent()).toMatchObject({ status: 'waiting', waitingFor: 'responder uma pergunta no Codex', pendingQuestions: [{ questions: [{ question: 'Pode verificar o navegador?' }] }] });
    expect(ctx.agents().filter((a) => a.status === 'waiting')).toHaveLength(1);
    expect(ctx.notices.some((n) => n.level === 'alert' && n.agentId === KEY && n.text.includes('precisa de você'))).toBe(true);
    ctx.advance(3 * 3600_000);
    ctx.home.append(path, [R.command(T, 'turn', 'other', 'npm test', { at: ctx.now() })]);
    ctx.poll();
    expect(ctx.agent()).toMatchObject({ status: 'waiting', pendingQuestions: [{ id: `${KEY}#ask` }] });
    ctx.advance(100);
    ctx.home.append(path, [R.message('user', answer('ask'), ctx.now()), R.user(T, 'turn', 'reply-duplicate', answer('ask'), ctx.now() + 1), R.taskComplete('turn', ctx.now() + 2)]);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('idle');
    expect(ctx.agent()?.pendingQuestions).toBeUndefined();
    expect(ctx.agents().filter((a) => a.status === 'waiting')).toHaveLength(0);
    expect(ctx.office.detail(KEY)?.history.some((a) => a.detail?.includes('send_user_message_question_reply'))).toBe(false);
    ctx.advance(IDLE_PRESENCE_MS - 1);
    ctx.poll();
    expect(ctx.agent()).toBeDefined();
    ctx.advance(1);
    ctx.poll();
    expect(ctx.agent()).toBeUndefined();
  });

  it('reconstrói a pergunta pendente no boot e não confunde accepted com resposta', () => {
    const ctx = setup();
    const at = ctx.now();
    ctx.home.rollout(T, [R.meta(T, { at: at - 60_000 }), R.taskStarted('turn', at - 50_000), R.functionCall('ask', 'request_user_input_async', input, at - 40_000), R.functionOutput('ask', '{"accepted":true}', at - 39_000), R.command(T, 'turn', 'other', 'npm test', { at: at - 30_000 })]);
    ctx.home.lock(T, at - 60_000);
    ctx.source.boot();
    expect(ctx.agent()).toMatchObject({ status: 'waiting', pendingQuestions: [{ questions: [{ question: 'Pode verificar o navegador?' }] }] });
  });

  it('fim do turno retira alerta e pergunta; novo turno não ressuscita o cartão antigo', () => {
    const ctx = setup();
    const at = ctx.now();
    const path = ctx.home.rollout(T, [R.meta(T, { at: at - 60_000 }), R.taskStarted('turn', at - 50_000), R.functionCall('ask', 'request_user_input_async', input, at - 40_000), R.functionOutput('ask', '{"accepted":true}', at - 39_000)]);
    ctx.home.lock(T, at - 60_000);
    ctx.source.boot();
    expect(ctx.agent()?.status).toBe('waiting');
    ctx.advance(100);
    ctx.home.append(path, [R.taskComplete('turn', ctx.now())]);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('idle');
    expect(ctx.agent()?.pendingQuestions).toBeUndefined();
    ctx.advance(100);
    ctx.home.append(path, [R.taskStarted('next', ctx.now()), R.command(T, 'next', 'other', 'npm test', { at: ctx.now() + 1 })]);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('working');
    expect(ctx.agent()?.pendingQuestions).toBeUndefined();
  });

  it('hook com resposta ao cartão retira imediatamente a pendência sem aguardar o rollout', () => {
    const ctx = setup();
    ctx.source.boot();
    ctx.hook(ev('PreToolUse', { tool_name: 'request_user_input_async', tool_use_id: 'ask', tool_input: input }));
    ctx.hook(ev('PostToolUse', { tool_name: 'request_user_input_async', tool_use_id: 'ask', tool_response: { accepted: true } }));
    expect(ctx.agent()?.status).toBe('waiting');
    ctx.hook(ev('UserPromptSubmit', { prompt: answer('ask') }));
    expect(ctx.agent()?.status).toBe('working');
    expect(ctx.agent()?.pendingQuestions).toBeUndefined();
  });

  it('hook de resposta preserva aprovação de comando e não reabre turno encerrado', () => {
    const ctx = setup();
    ctx.source.boot();
    ctx.hook(ev('PreToolUse', { tool_name: 'request_user_input_async', tool_use_id: 'ask', tool_input: input }));
    ctx.hook(ev('PermissionRequest', { tool_name: 'Bash', tool_use_id: 'command' }));
    ctx.hook(ev('UserPromptSubmit', { prompt: answer('ask') }));
    expect(ctx.agent()).toMatchObject({ status: 'waiting', waitingFor: 'aprovar um comando' });
    expect(ctx.agent()?.pendingQuestions).toBeUndefined();
    ctx.hook(ev('Stop'));
    ctx.hook(ev('UserPromptSubmit', { prompt: answer('ask') }));
    expect(ctx.agent()?.status).toBe('idle');
    expect(ctx.agent()?.pendingQuestions).toBeUndefined();
  });

  it('boot de rollout grande ignora cartões de turnos encerrados no prefixo', async () => {
    const ctx = setup({ tailBytes: 800 });
    const at = ctx.now();
    ctx.home.rollout(T, [R.meta(T, { at: at - 60_000 }), R.taskStarted('old', at - 50_000), R.functionCall('old-ask', 'request_user_input_async', input, at - 40_000), R.functionOutput('old-ask', '{"accepted":true}', at - 39_000), R.taskComplete('old', at - 38_000), R.taskStarted('next', at - 37_000), R.customToolCall('padding', 'exec', '// ' + 'x'.repeat(4000), at - 35_000), R.command(T, 'next', 'other', 'npm test', { at: at - 10_000 })]);
    ctx.home.lock(T, at - 60_000);
    ctx.source.boot();
    await ctx.source.idle();
    expect(ctx.agent()?.status).toBe('working');
    expect(ctx.agent()?.pendingQuestions).toBeUndefined();
  });

  it('resposta encontrada no prefixo não transforma um turno parado em trabalho novo', async () => {
    const ctx = setup({ tailBytes: 800 });
    const at = ctx.now();
    const minutes = 60_000;
    const path = ctx.home.rollout(T, [R.meta(T, { at: at - 50 * minutes }), R.taskStarted('turn', at - 45 * minutes), R.functionCall('ask', 'request_user_input_async', input, at - 40 * minutes), R.functionOutput('ask', '{"accepted":true}', at - 39 * minutes), R.message('user', answer('ask'), at - 38 * minutes), R.customToolCall('padding', 'exec', '// ' + 'x'.repeat(4000), at - 35 * minutes), R.functionCall('ask', 'request_user_input_async', input, at - 40 * minutes), R.command(T, 'turn', 'other', 'npm test', { at: at - 31 * minutes })]);
    utimesSync(path, new Date(at - 31 * minutes), new Date(at - 31 * minutes));
    ctx.home.lock(T, at - 50 * minutes);
    ctx.source.boot();
    await ctx.source.idle();
    expect(ctx.agent()?.status).toBe('idle');
    expect(ctx.agent()?.pendingQuestions).toBeUndefined();
  });

  it.each([false, true])('prefixo fora da janela final respeita resposta já lida: respondeu=%s', async (answered) => {
    const ctx = setup({ tailBytes: 800 });
    const at = ctx.now();
    ctx.home.rollout(T, [R.meta(T, { at: at - 60_000 }), R.taskStarted('turn', at - 50_000), R.functionCall('ask', 'request_user_input_async', input, at - 40_000), R.customToolCall('padding', 'exec', '// ' + 'x'.repeat(4000), at - 35_000), R.functionOutput('ask', '{"accepted":true}', at - 30_000), ...(answered ? [R.message('user', answer('ask'), at - 20_000)] : []), R.command(T, 'turn', 'other', 'npm test', { at: at - 10_000 })]);
    ctx.home.lock(T, at - 60_000);
    ctx.source.boot();
    await ctx.source.idle();
    expect(ctx.agent()?.status).toBe(answered ? 'working' : 'waiting');
    expect(ctx.agent()?.pendingQuestions?.length ?? 0).toBe(answered ? 0 : 1);
  });

  it('hooks de pergunta bloqueante e assíncrona preservam perguntas ao concluir outra ferramenta', () => {
    const ctx = setup();
    ctx.source.boot();
    ctx.hook(ev('PreToolUse', { tool_name: 'request_user_input', tool_use_id: 'sync', tool_input: { questions: [{ question: 'Continuar?' }] } }));
    expect(ctx.agent()?.status).toBe('waiting');
    ctx.hook(ev('PostToolUse', { tool_name: 'request_user_input', tool_use_id: 'sync', tool_response: { answers: {} } }));
    expect(ctx.agent()?.status).toBe('working');
    ctx.hook(ev('PreToolUse', { tool_name: 'request_user_input_async', tool_use_id: 'async', tool_input: input }));
    ctx.hook(ev('PostToolUse', { tool_name: 'request_user_input_async', tool_use_id: 'async', tool_response: { accepted: true } }));
    ctx.hook(ev('PreToolUse', { tool_name: 'Bash', tool_use_id: 'other', tool_input: { command: 'npm test' } }));
    ctx.hook(ev('PostToolUse', { tool_name: 'Bash', tool_use_id: 'other', tool_response: {} }));
    expect(ctx.agent()).toMatchObject({ status: 'waiting', pendingQuestions: [{ id: `${KEY}#async` }] });
  });

  it('responder a pergunta não aprova um comando que ainda está esperando autorização', () => {
    const ctx = setup();
    const at = ctx.now();
    const path = ctx.home.rollout(T, [R.meta(T, { at: at - 60_000 }), R.taskStarted('turn', at - 50_000), R.functionCall('ask', 'request_user_input_async', input, at - 40_000), R.functionOutput('ask', '{"accepted":true}', at - 39_000)]);
    ctx.home.lock(T, at - 60_000);
    ctx.source.boot();
    ctx.hook(ev('PermissionRequest', { tool_name: 'Bash', tool_use_id: 'command' }));
    ctx.advance(100);
    ctx.home.append(path, [R.message('user', answer('ask'), ctx.now())]);
    ctx.poll();
    expect(ctx.agent()).toMatchObject({ status: 'waiting', waitingFor: 'aprovar um comando' });
    expect(ctx.agent()?.pendingQuestions).toBeUndefined();
    ctx.advance(100);
    ctx.home.append(path, [R.command(T, 'turn', 'command', 'npm test', { at: ctx.now() })]);
    ctx.poll();
    expect(ctx.agent()?.status).toBe('working');
  });
});

describe('fonte do Codex: contas', () => {
  it('duas contas: nomes "ChatGPT X", letras e cores sem colidir; ids devolvidos pelo AccountsService', () => {
    const ctx = setup({ names: ['.codex', '.codex-trabalho'] });
    const list = ctx.accounts.list(new Map());
    expect(list.map((a) => [a.id, a.provider, a.short, a.name])).toEqual([
      ['.codex', 'codex', 'X', 'ChatGPT X'],
      ['.codex-trabalho', 'codex', 'T', 'ChatGPT T'],
    ]);
    expect(new Set(list.map((a) => a.color)).size).toBe(2);
    expect(ctx.source.accountEntries().map((e) => e.id)).toEqual(['.codex', '.codex-trabalho']);
  });

  it('rollout compactado (.zst) sozinho: ignorado (com aviso no log), a sessão fica fora por falta de projeto', () => {
    const ctx = setup();
    const dir = join(ctx.home.dir, 'sessions', '2026', '10', '01');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `rollout-2026-10-01T09-00-00-${T}.jsonl.zst`), Buffer.from([0x28, 0xb5, 0x2f, 0xfd, 0, 1, 2]));
    ctx.home.lock(T, ctx.now() - 60_000);
    ctx.source.boot();
    // Sem o rollout legível não há projeto: fica fora (um hook com o cwd o traria).
    expect(ctx.agent()).toBeUndefined();
    expect(ctx.source.transcriptPathOf(KEY)).toBeUndefined();
  });
});

describe('scanPrefix do Codex', () => {
  it('ignora linha acima do teto e lê as vizinhas', async () => {
    const dir = join(tmpdir(), `habblaud-codex-prefix-${process.pid}`);
    mkdirSync(dir, { recursive: true });
    const warn = vi.spyOn(log, 'warnOnce').mockImplementation(() => {});
    try {
      const file = join(dir, 'rollout.jsonl');
      const body = Buffer.concat([
        Buffer.from(`${R.turnContext({ model: 'antes' })}\n`),
        Buffer.from('{"timestamp":"2026-10-10T00:00:00.000Z","type":"turn_context","payload":{"model":"'),
        Buffer.alloc(MAX_LINE_BYTES, 0x6e),
        Buffer.from('"}}\n'),
        Buffer.from(`${R.taskStarted('t1')}\n`),
      ]);
      writeFileSync(file, body);
      const { state } = await scanPrefix(file, body.length, 'codex:teste', 0);
      // Booleano de propósito: o valor errado seria a linha gigante, e o diff não pode imprimi-la.
      expect(state.model === 'antes').toBe(true);
      expect(state.turnOpen).toBe(true);
      expect(warn).toHaveBeenCalledWith(`oversize-line:${file}`, expect.stringContaining('8 MiB'));
    } finally {
      warn.mockRestore();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('fonte do Codex: sala de quem lançou (launchedBy do hook)', () => {
  const CLAUDE = 'sessao-do-claude';
  const launcher = (ctx: ReturnType<typeof setup>) =>
    ctx.office.addMain({ id: '.claude:1', account: '.claude', sessionId: CLAUDE, cwd: '/projetos/loja', role: 'x', startedAt: ctx.now(), status: 'working' });
  const start = { hook_event_name: 'SessionStart', session_id: T, cwd: '/tmp/copia/h1', transcript_path: null, source: 'exec' };

  it('lançado por uma sessão que está no escritório: entra na sala dela, não na da cópia', () => {
    const ctx = setup();
    ctx.source.boot();
    launcher(ctx);
    ctx.home.lock(T, ctx.now() - 60_000);
    ctx.poll();
    expect(ctx.hook(start, undefined, CLAUDE)).toBe(true);
    expect(ctx.agent()).toMatchObject({ roomId: '/projetos/loja', provider: 'codex' });
    expect(ctx.office.commit().snapshot.rooms.map((r) => r.id)).toEqual(['/projetos/loja']);
  });

  it('quem lançou não está no escritório: fica na sala da própria pasta', () => {
    const ctx = setup();
    ctx.source.boot();
    ctx.home.lock(T, ctx.now() - 60_000);
    ctx.poll();
    ctx.hook(start, undefined, 'outra-sessao');
    expect(ctx.agent()).toMatchObject({ roomId: '/tmp/copia/h1' });
  });

  it('já no escritório pelo rollout: o primeiro hook com quem lançou o leva para a sala dela', () => {
    const ctx = setup();
    const t0 = ctx.now();
    ctx.home.rollout(T, [
      R.meta(T, { at: t0 - 50_000, cwd: '/tmp/copia/h1' }),
      R.taskStarted('turn1', t0 - 48_000),
      R.user(T, 'turn1', 'u1', 'Revise a especificação', t0 - 47_000),
    ]);
    ctx.home.lock(T, t0 - 60_000);
    ctx.source.boot();
    launcher(ctx);
    expect(ctx.agent()).toMatchObject({ roomId: '/tmp/copia/h1' });
    ctx.hook({ hook_event_name: 'UserPromptSubmit', session_id: T, cwd: '/tmp/copia/h1', transcript_path: null, prompt: 'Revise' }, undefined, CLAUDE);
    expect(ctx.agent()).toMatchObject({ roomId: '/projetos/loja' });
    expect(ctx.office.commit().snapshot.rooms.map((r) => r.id)).toEqual(['/projetos/loja']);
  });
});

it('agrupa caminhos do Windows e do WSL sem misturar projetos POSIX diferentes', () => {
  const ctx = setup();
  ctx.source.boot();
  ctx.office.addMain({ id: '.claude:1', account: '.claude', sessionId: 'main', cwd: '/mnt/c/Projeto', role: 'x', startedAt: ctx.now(), status: 'working' });
  ctx.hook({ hook_event_name: 'SessionStart', session_id: T, cwd: 'C:/projeto', source: 'exec' });
  expect(ctx.agent()?.roomId).toBe('/mnt/c/Projeto');
  expect(ctx.office.registerProject('/home/Projeto')).not.toBe(ctx.office.registerProject('/home/projeto'));
});

describe('fonte do Codex: nome do perfil principal', () => {
  it('exibe o perfil TOML indicado pelo VS Code sem trocar o nome do personagem', () => {
    const ctx = setup();
    const at = ctx.now() - 60_000;
    const path = ctx.home.rollout(T, [R.meta(T, { at }), R.taskStarted('t1', at)]);
    ctx.home.lock(T, at);
    ctx.source.boot();
    const name = ctx.agent()?.name;
    expect(name).toBeTruthy();

    const settings = { developer_instructions: 'Siga developer_instructions do [perfil Revisão](../../.codex/agents/revisao.toml).' };
    ctx.home.append(path, [JSON.stringify({
      timestamp: new Date(ctx.now()).toISOString(),
      type: 'event_msg',
      payload: { type: 'thread_settings_applied', thread_settings: { collaboration_mode: { settings } } },
    })]);
    ctx.poll();
    expect(ctx.agent()).toMatchObject({ name, codexProfileName: 'Revisão' });
  });

  it.each([
    [undefined, undefined],
    ['Connect Monitor', 'Connect Monitor'],
    ['A'.repeat(40), 'A'.repeat(40)],
    ['A'.repeat(41), undefined],
    ['Teste\u202eabc', undefined],
    ['Teste\u0000abc', undefined],
    ['sk-proj-0123456789abcdef', 'sk-***'],
  ])('publica o perfil da sessão quando o Codex informa %s', (agentRole, expected) => {
    const ctx = setup();
    const at = ctx.now() - 60_000;
    ctx.home.rollout(T, [
      R.meta(T, { at, agentRole }),
      R.taskStarted('t1', at),
      R.user(T, 't1', 'u1', 'Validar agentes', at),
    ]);
    ctx.home.lock(T, at);
    ctx.source.boot();

    const main = ctx.agent();
    expect(main).toMatchObject({ kind: 'main', provider: 'codex', role: 'Agente principal (Codex)' });
    expect(main?.codexProfileName).toBe(expected);
    expect(main?.name).toBeTruthy();
    expect(main?.name).not.toBe(agentRole);
  });
});
