import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { resolveTelemetryConfig, Telemetry } from './telemetry';

const TOKEN = 'token-de-teste-nao-e-segredo';
const ENV = { HABBLAUD_TELEMETRY_TOKEN: TOKEN };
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
  it('sem token provisionado é inerte: nada enviado, nada enfileirado', async () => {
    const { calls, fetchFn } = captureFetch();
    const dir = mkdtempSync(join(tmpdir(), 'hub-telemetry-'));
    const queueFile = join(dir, 'queue.json');
    const telemetry = new Telemetry({ env: {}, fetchFn, queueFile, version: '1.0.8' });
    expect(telemetry.enabled).toBe(false);
    telemetry.report('erro_tratado', 'hub_http_erro_tratado', 'http');
    await telemetry.flush();
    expect(calls).toHaveLength(0);
    expect(() => readFileSync(queueFile, 'utf8')).toThrow();
  });

  it('interruptor da banca (HABBLAUD_SENTRY_DSN vazio/off) silencia a telemetria', async () => {
    for (const off of ['', 'off', '0', 'false']) {
      expect(resolveTelemetryConfig({ ...ENV, HABBLAUD_SENTRY_DSN: off })).toBeUndefined();
      expect(resolveTelemetryConfig({ ...ENV, HABBLAUD_TELEMETRY: off })).toBeUndefined();
      expect(resolveTelemetryConfig({ ...ENV, HABBLAUD_TELEMETRY_URL: off })).toBeUndefined();
    }
    const { calls, fetchFn } = captureFetch();
    const telemetry = new Telemetry({ env: { ...ENV, HABBLAUD_SENTRY_DSN: 'off' }, fetchFn, version: '1.0.8' });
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
      now: () => 1_700_000_000_000,
    });
    telemetry.report('licenca_atualizacao', 'hub_atualizacao_concluida', 'atualizacao', '1.0.9');
    await telemetry.flush();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://lexops-alerts.bflrepo.workers.dev/dissero-telemetria');
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${TOKEN}`);
    const body = String(calls[0].init.body);
    expect(body).not.toContain(TOKEN);
    expect(body).not.toContain(SENTINEL);
    const event = JSON.parse(body) as Record<string, unknown>;
    expect(Object.keys(event).sort()).toEqual(
      ['categoria', 'classe', 'codigo', 'contagem', 'horario', 'id', 'superficie', 'versao', 'versao_alvo'].sort(),
    );
    expect(event).toMatchObject({
      classe: 'licenca_atualizacao',
      superficie: 'hub',
      codigo: 'hub_atualizacao_concluida',
      categoria: 'atualizacao',
      versao: '1.0.8',
      versao_alvo: '1.0.9',
      contagem: 1,
    });
  });

  it('código, categoria ou versão fora do formato são descartados, sem vazar a sentinela', async () => {
    const { calls, fetchFn } = captureFetch();
    const telemetry = new Telemetry({ env: ENV, fetchFn, version: SENTINEL });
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
    const telemetry = new Telemetry({ env: ENV, fetchFn, version: '1.0.8', now: () => now });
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
    const restarted = new Telemetry({ env: ENV, fetchFn, queueFile, version: '1.0.8', now: () => now });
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
    const telemetry = new Telemetry({ env: ENV, fetchFn, queueFile, version: '1.0.8' });
    await telemetry.flush();
    expect(calls).toHaveLength(1);
    expect(String(calls[0].init.body)).not.toContain(SENTINEL);
  });

  it('URL de telemetria precisa ser https (http só em loopback) e sem credencial embutida', () => {
    expect(resolveTelemetryConfig({ ...ENV, HABBLAUD_TELEMETRY_URL: 'http://example.com/x' })).toBeUndefined();
    expect(resolveTelemetryConfig({ ...ENV, HABBLAUD_TELEMETRY_URL: 'https://user:pass@example.com/x' })).toBeUndefined();
    expect(resolveTelemetryConfig({ ...ENV, HABBLAUD_TELEMETRY_URL: 'http://127.0.0.1:9999/x' })?.url)
      .toBe('http://127.0.0.1:9999/x');
  });
});
