import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { parseHelperOutput, readMachineToken, resolveTelemetryConfig, Telemetry } from './telemetry';

const TOKEN = 'token-de-teste-nao-e-segredo-0123456789';
const ENV = {};
const withToken = async () => TOKEN;
const withoutToken = async () => undefined;
const SENTINEL = 'SENTINELA-CASO-1234567-C:\\banca\\cliente';

function captureFetch(status = 200) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchFn = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response('{}', { status });
  });
  return { calls, fetchFn: fetchFn as unknown as typeof fetch };
}

describe('telemetria do Hub (Fase 2)', () => {
  it('sem token no cofre nada sai, mas o evento espera na fila sem gastar tentativa', async () => {
    const { calls, fetchFn } = captureFetch();
    const dir = mkdtempSync(join(tmpdir(), 'hub-telemetry-'));
    const queueFile = join(dir, 'queue.json');
    const telemetry = new Telemetry({ env: {}, fetchFn, queueFile, version: '1.0.8', tokenProvider: withoutToken });
    expect(telemetry.enabled).toBe(true);
    telemetry.report('erro_tratado', 'hub_http_erro_tratado', 'http');
    await telemetry.flush();
    await telemetry.flush();
    expect(calls).toHaveLength(0);
    const queued = JSON.parse(readFileSync(queueFile, 'utf8')) as Array<{ attempts: number }>;
    expect(queued).toHaveLength(1);
    expect(queued[0].attempts).toBe(0);
    // Máquina ativada depois: o mesmo evento sai, com o token só no cabeçalho.
    const activated = new Telemetry({ env: {}, fetchFn, queueFile, version: '1.0.8', tokenProvider: withToken });
    await activated.flush();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://dissero.bfldevlabs.studio/telemetria-hub');
    expect(JSON.parse(readFileSync(queueFile, 'utf8'))).toHaveLength(0);
  });

  it('interruptor da banca (HABBLAUD_SENTRY_DSN vazio/off) silencia a telemetria', async () => {
    for (const off of ['', 'off', '0', 'false']) {
      expect(resolveTelemetryConfig({ ...ENV, HABBLAUD_SENTRY_DSN: off })).toBeUndefined();
      expect(resolveTelemetryConfig({ ...ENV, HABBLAUD_TELEMETRY: off })).toBeUndefined();
      expect(resolveTelemetryConfig({ ...ENV, HABBLAUD_TELEMETRY_URL: off })).toBeUndefined();
    }
    const { calls, fetchFn } = captureFetch();
    const telemetry = new Telemetry({ env: { ...ENV, HABBLAUD_SENTRY_DSN: 'off' }, fetchFn, version: '1.0.8', tokenProvider: withToken });
    telemetry.report('erro_tratado', 'hub_http_erro_tratado', 'http');
    await telemetry.flush();
    expect(calls).toHaveLength(0);
    // DSN customizado (reporter ligado) não desliga a telemetria.
    expect(resolveTelemetryConfig({ ...ENV, HABBLAUD_SENTRY_DSN: 'https://k@h/1' })).toBeDefined();
  });

  it('envia só código fixo, categoria, versão, horário e contagem — sentinelas não cruzam', async () => {
    const { calls, fetchFn } = captureFetch();
    const telemetry = new Telemetry({
      env: ENV,
      fetchFn,
      version: '1.0.8',
      tokenProvider: withToken,
      now: () => 1_700_000_000_000,
    });
    telemetry.report('licenca_atualizacao', 'hub_atualizacao_concluida', 'atualizacao', '1.0.9');
    await telemetry.flush();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://dissero.bfldevlabs.studio/telemetria-hub');
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${TOKEN}`);
    const body = String(calls[0].init.body);
    expect(body).not.toContain(TOKEN);
    expect(body).not.toContain(SENTINEL);
    const event = JSON.parse(body) as Record<string, unknown>;
    expect(Object.keys(event).sort()).toEqual(
      ['classe', 'codigo', 'contagem', 'ferramenta', 'id', 'ocorrido_em', 'superficie', 'versao', 'versao_alvo'].sort(),
    );
    expect(event).toMatchObject({
      classe: 'licenca_atualizacao',
      superficie: 'hub',
      codigo: 'hub_atualizacao_concluida',
      ferramenta: 'atualizacao',
      versao: '1.0.8',
      versao_alvo: '1.0.9',
      contagem: 1,
    });
  });

  it('código, categoria ou versão fora do formato são descartados, sem vazar a sentinela', async () => {
    const { calls, fetchFn } = captureFetch();
    const telemetry = new Telemetry({ env: ENV, fetchFn, version: SENTINEL, tokenProvider: withToken });
    telemetry.report('erro_tratado', SENTINEL, 'http');
    telemetry.report('erro_tratado', 'hub_ok', SENTINEL);
    telemetry.report('erro_tratado', 'hub_codigo_valido', 'http', SENTINEL);
    await telemetry.flush();
    // Só o terceiro é válido, e mesmo ele sai sem a versão-alvo sentinela e com versão saneada.
    expect(calls).toHaveLength(1);
    const body = String(calls[0].init.body);
    expect(body).not.toContain(SENTINEL);
    const event = JSON.parse(body) as Record<string, unknown>;
    expect(event.versao).toBe('0.0.0');
    expect(event).not.toHaveProperty('versao_alvo');
  });

  it('throttle de 10 min por código acumula contagem em vez de enviar evento a evento', async () => {
    const { calls, fetchFn } = captureFetch();
    let now = 1_700_000_000_000;
    const telemetry = new Telemetry({ env: ENV, fetchFn, version: '1.0.8', tokenProvider: withToken, now: () => now });
    telemetry.report('erro_tratado', 'hub_tick_erro', 'interno');
    telemetry.report('erro_tratado', 'hub_tick_erro', 'interno');
    telemetry.report('erro_tratado', 'hub_tick_erro', 'interno');
    await telemetry.flush();
    expect(calls).toHaveLength(1);
    expect(JSON.parse(String(calls[0].init.body)).contagem).toBe(1);
    now += 10 * 60 * 1000 + 1;
    await telemetry.flush();
    expect(calls).toHaveLength(2);
    expect(JSON.parse(String(calls[1].init.body)).contagem).toBe(2);
  });

  it('sem rede enfileira local, tenta de novo com o mesmo id e descarta após 5 tentativas', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hub-telemetry-'));
    const queueFile = join(dir, 'queue.json');
    let now = 1_700_000_000_000;
    const failing = vi.fn(async () => { throw new Error('rede fora'); });
    const telemetry = new Telemetry({
      env: ENV,
      fetchFn: failing as unknown as typeof fetch,
      queueFile,
      version: '1.0.8',
      tokenProvider: withToken,
      now: () => now,
    });
    telemetry.report('erro_tratado', 'hub_http_erro_tratado', 'http');
    await telemetry.flush();
    expect(failing).toHaveBeenCalledTimes(1);
    const queued = JSON.parse(readFileSync(queueFile, 'utf8')) as Array<{ event: { id: string }; attempts: number }>;
    expect(queued).toHaveLength(1);
    expect(queued[0].attempts).toBe(1);

    // Reinício do Hub: a fila é relida e o evento sai com o mesmo id (idempotência).
    const { calls, fetchFn } = captureFetch();
    const restarted = new Telemetry({ env: ENV, fetchFn, queueFile, version: '1.0.8', tokenProvider: withToken, now: () => now });
    now += 3 * 60 * 1000;
    await restarted.flush();
    expect(calls).toHaveLength(1);
    expect(JSON.parse(String(calls[0].init.body)).id).toBe(queued[0].event.id);
    expect(JSON.parse(readFileSync(queueFile, 'utf8'))).toHaveLength(0);

    // Descarte após o teto de tentativas: a fila não cresce para sempre.
    const doomed = new Telemetry({
      env: ENV,
      fetchFn: failing as unknown as typeof fetch,
      queueFile,
      version: '1.0.8',
      tokenProvider: withToken,
      now: () => now,
    });
    doomed.report('erro_tratado', 'hub_tick_erro', 'interno');
    for (let attempt = 0; attempt < 6; attempt += 1) {
      now += 31 * 60 * 1000;
      await doomed.flush();
    }
    expect(JSON.parse(readFileSync(queueFile, 'utf8'))).toHaveLength(0);
  });

  it('fila adulterada no disco não faz sair campo fora do contrato', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hub-telemetry-'));
    const queueFile = join(dir, 'queue.json');
    writeFileSync(queueFile, JSON.stringify([
      {
        event: {
          id: 'id-fixo', classe: 'erro_tratado', superficie: 'hub', codigo: 'hub_tick_erro',
          categoria: 'interno', versao: '1.0.8', horario: '2026-12-13T00:00:00.000Z', contagem: 3,
          detalhe: SENTINEL, versao_alvo: SENTINEL,
        },
        attempts: 0, nextAttemptAt: 0,
      },
      { event: { codigo: SENTINEL }, attempts: 0, nextAttemptAt: 0 },
    ]));
    const { calls, fetchFn } = captureFetch();
    const telemetry = new Telemetry({ env: ENV, fetchFn, queueFile, version: '1.0.8', tokenProvider: withToken });
    await telemetry.flush();
    expect(calls).toHaveLength(1);
    expect(String(calls[0].init.body)).not.toContain(SENTINEL);
  });

  it('origem é fixa: override de URL é ignorado e o token nunca desvia', async () => {
    expect(resolveTelemetryConfig({ HABBLAUD_TELEMETRY_URL: 'https://example.com/x' })?.url)
      .toBe('https://dissero.bfldevlabs.studio/telemetria-hub');
    expect(resolveTelemetryConfig({ HABBLAUD_TELEMETRY_URL: 'http://127.0.0.1:9999/x' })?.url)
      .toBe('https://dissero.bfldevlabs.studio/telemetria-hub');
    const { calls, fetchFn } = captureFetch();
    const telemetry = new Telemetry({
      env: { HABBLAUD_TELEMETRY_URL: 'https://example.com/rouba-token' },
      fetchFn, version: '1.0.8', tokenProvider: withToken,
    });
    telemetry.report('erro_tratado', 'hub_tick_erro', 'interno');
    await telemetry.flush();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://dissero.bfldevlabs.studio/telemetria-hub');
    const event = JSON.parse(String(calls[0].init.body)) as Record<string, unknown>;
    expect(event.classe).toBe('erro_ferramenta');
    expect(event.ferramenta).toBe('interno');
  });

  it('endpoint ainda não implantado (404/503) espera na fila sem gastar tentativa', async () => {
    for (const status of [404, 503]) {
      const { calls, fetchFn } = captureFetch(status);
      const dir = mkdtempSync(join(tmpdir(), 'hub-telemetry-'));
      const queueFile = join(dir, 'queue.json');
      const telemetry = new Telemetry({ env: ENV, fetchFn, queueFile, version: '1.0.8', tokenProvider: withToken });
      telemetry.report('erro_tratado', 'hub_tick_erro', 'interno');
      await telemetry.flush();
      expect(calls).toHaveLength(1);
      const queued = JSON.parse(readFileSync(queueFile, 'utf8')) as Array<{ attempts: number }>;
      expect(queued).toHaveLength(1);
      expect(queued[0].attempts).toBe(0);
    }
  });

  it('token vem do auxiliar do cofre em ~/.dissero, validado e sem vazar', async () => {
    expect(parseHelperOutput(`{"Authorization":"Bearer ${TOKEN}"}`)).toBe(TOKEN);
    expect(parseHelperOutput(`{"Authorization":"Bearer ${SENTINEL}"}`)).toBeUndefined();
    expect(parseHelperOutput('lixo')).toBeUndefined();
    const seen: Array<{ command: string; args: string[] }> = [];
    const execFn = ((command: string, args: string[], _opts: unknown, cb: (e: Error | null, out: string) => void) => {
      seen.push({ command, args });
      cb(null, `{"Authorization":"Bearer ${TOKEN}"}`);
    }) as never;
    await expect(readMachineToken({ platform: 'win32', home: 'C:\\Users\\banca', execFn })).resolves.toBe(TOKEN);
    expect(seen[0].command).toBe('powershell.exe');
    expect(seen[0].args.join(' ')).toContain('cabecalho.ps1');
    await expect(readMachineToken({ platform: 'linux', home: '/home/banca', execFn })).resolves.toBe(TOKEN);
    expect(seen[1].command).toBe('sh');
    expect(seen[1].args[0]).toBe(join('/home/banca', '.dissero', 'cabecalho.sh'));
    const failing = ((_c: string, _a: string[], _o: unknown, cb: (e: Error | null, out: string) => void) => {
      cb(new Error('sem cofre'), '');
    }) as never;
    await expect(readMachineToken({ platform: 'linux', home: '/home/banca', execFn: failing })).resolves.toBeUndefined();
  });
});
