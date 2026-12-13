// Telemetria de erro tratado e de resultado de atualização do Hub (Fase 2 da
// telemetria do Dissero, desenho de 2026-12-13), sem dependência de runtime.
//
// Privacidade por desenho, mesmo contrato do reporter do Sentry: só código
// fixo sintetizado, categoria de enum fechado, versão, horário e contagem
// saem da máquina. Não existe campo de texto livre nesta API — exceção
// original, caminho, conteúdo de caso, token e dado pessoal não têm por onde
// cruzar. Código/categoria/versão fora do formato são descartados em silêncio.
//
// Transporte: POST /dissero-telemetria no lexops-alerts (bearer dedicado,
// idempotente pelo `id` do evento; cartão por padrão do lado de lá). O Hub
// NÃO embute segredo: o bearer vem só de HABBLAUD_TELEMETRY_TOKEN no
// ambiente. Sem token provisionado o módulo é inerte — nada é enviado nem
// enfileirado. Embutir um segredo novo na distribuição é decisão do Bruno,
// como foi a do DSN do Sentry; até lá, provisionamento é por ambiente.
//
// Interruptor único da banca: HABBLAUD_SENTRY_DSN vazio/"off" (o mesmo que
// desliga o reporter do Sentry) silencia também esta telemetria de erro;
// HABBLAUD_TELEMETRY vazio/"off" silencia só ela. Segurança (acesso interno,
// prova forjada) não passa por este módulo nem por esses interruptores.
//
// Telemetria nunca trava nem atrasa o Hub: envio é fire-and-forget com
// timeout curto, throttle de 10 min por código com contagem acumulada, e
// fila local mínima para evento gerado sem rede (descarta após 5 tentativas
// ou acima de 50 eventos). Nenhuma função daqui lança.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const DEFAULT_URL = 'https://lexops-alerts.bflrepo.workers.dev/dissero-telemetria';
const THROTTLE_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_QUEUE = 50;
const SEND_TIMEOUT_MS = 3000;

export type TelemetryClass = 'erro_tratado' | 'licenca_atualizacao';

/** Categorias fechadas; qualquer outra é descartada. */
const CATEGORIES = new Set(['http', 'atualizacao', 'interno']);
const CODE_PATTERN = /^hub_[a-z0-9_]{1,60}$/;
const VERSION_PATTERN = /^[0-9A-Za-z][0-9A-Za-z.\-+]{0,31}$/;

export interface TelemetryEvent {
  id: string;
  classe: TelemetryClass;
  superficie: 'hub';
  codigo: string;
  categoria: string;
  versao: string;
  versao_alvo?: string;
  horario: string;
  contagem: number;
}

interface QueuedEvent {
  event: TelemetryEvent;
  attempts: number;
  nextAttemptAt: number;
}

export interface TelemetryConfig {
  url: string;
  token: string;
}

function isOff(value: string | undefined): boolean {
  if (value === undefined) return false;
  const normalized = value.trim().toLowerCase();
  return normalized === '' || normalized === 'off' || normalized === '0' || normalized === 'false';
}

/**
 * Resolve a configuração efetiva; undefined = inerte (desligado pelo
 * interruptor da banca, desligado só na telemetria, URL inválida ou sem
 * token provisionado no ambiente).
 */
export function resolveTelemetryConfig(env: NodeJS.ProcessEnv): TelemetryConfig | undefined {
  if (isOff(env.HABBLAUD_SENTRY_DSN)) return undefined;
  if (isOff(env.HABBLAUD_TELEMETRY)) return undefined;
  const token = env.HABBLAUD_TELEMETRY_TOKEN?.trim();
  if (!token) return undefined;
  const rawUrl = env.HABBLAUD_TELEMETRY_URL?.trim();
  if (rawUrl !== undefined && isOff(rawUrl)) return undefined;
  const url = rawUrl || DEFAULT_URL;
  try {
    const parsed = new URL(url);
    const localHttp = parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (parsed.protocol !== 'https:' && !localHttp) return undefined;
    if (parsed.username || parsed.password) return undefined;
  } catch {
    return undefined;
  }
  return { url, token };
}

export interface TelemetryOptions {
  env?: NodeJS.ProcessEnv;
  fetchFn?: typeof fetch;
  now?: () => number;
  /** Arquivo da fila local; ausente = fila só em memória. */
  queueFile?: string;
  version?: string;
}

interface PendingCount {
  classe: TelemetryClass;
  categoria: string;
  versaoAlvo?: string;
  count: number;
  since: number;
}

export class Telemetry {
  private readonly config: TelemetryConfig | undefined;
  private readonly fetchFn: typeof fetch;
  private readonly now: () => number;
  private readonly queueFile: string | undefined;
  private readonly version: string;
  private readonly lastSent = new Map<string, number>();
  private readonly pending = new Map<string, PendingCount>();
  private queue: QueuedEvent[] = [];
  private flushing: Promise<void> | undefined;

  constructor(options: TelemetryOptions = {}) {
    this.config = resolveTelemetryConfig(options.env ?? process.env);
    this.fetchFn = options.fetchFn ?? fetch;
    this.now = options.now ?? Date.now;
    this.queueFile = options.queueFile;
    this.version = options.version && VERSION_PATTERN.test(options.version) ? options.version : '0.0.0';
    if (this.config) this.loadQueue();
  }

  /** true quando há token provisionado e o interruptor está ligado. */
  get enabled(): boolean {
    return this.config !== undefined;
  }

  /**
   * Registra um evento de código fixo. Nunca lança e nunca espera rede:
   * dentro da janela de throttle só acumula a contagem; fora dela, dispara o
   * envio em segundo plano (com fila local se a rede falhar).
   */
  report(classe: TelemetryClass, codigo: string, categoria: string, versaoAlvo?: string): void {
    try {
      if (!this.config) return;
      if (!CODE_PATTERN.test(codigo) || !CATEGORIES.has(categoria)) return;
      if (versaoAlvo !== undefined && !VERSION_PATTERN.test(versaoAlvo)) versaoAlvo = undefined;
      const now = this.now();
      const previous = this.lastSent.get(codigo);
      if (previous !== undefined && now - previous < THROTTLE_MS) {
        const pending = this.pending.get(codigo);
        if (pending) pending.count += 1;
        else this.pending.set(codigo, { classe, categoria, versaoAlvo, count: 1, since: now });
        return;
      }
      this.lastSent.set(codigo, now);
      this.enqueue(this.buildEvent(classe, codigo, categoria, versaoAlvo, 1, now));
      void this.flush();
    } catch {
      // Telemetria nunca derruba o Hub.
    }
  }

  /** Envia contagens acumuladas cuja janela de throttle já venceu e tenta a fila. */
  flush(): Promise<void> {
    if (!this.config) return Promise.resolve();
    // Quem chama durante um envio em andamento espera a mesma rodada terminar.
    if (this.flushing) return this.flushing;
    this.flushing = this.flushOnce().finally(() => { this.flushing = undefined; });
    return this.flushing;
  }

  private async flushOnce(): Promise<void> {
    try {
      const now = this.now();
      for (const [codigo, pending] of [...this.pending]) {
        const previous = this.lastSent.get(codigo) ?? 0;
        if (now - previous < THROTTLE_MS) continue;
        this.pending.delete(codigo);
        this.lastSent.set(codigo, now);
        this.enqueue(this.buildEvent(pending.classe, codigo, pending.categoria, pending.versaoAlvo, pending.count, pending.since));
      }
      // Laço: evento enfileirado enquanto um envio estava em andamento também sai nesta rodada.
      for (;;) {
        const item = this.queue.find((queued) => queued.nextAttemptAt <= this.now());
        if (!item) break;
        const ok = await this.send(item.event);
        if (ok) {
          this.queue = this.queue.filter((queued) => queued !== item);
        } else {
          item.attempts += 1;
          if (item.attempts >= MAX_ATTEMPTS) {
            this.queue = this.queue.filter((queued) => queued !== item);
          } else {
            item.nextAttemptAt = this.now() + Math.min(2 ** item.attempts, 30) * 60 * 1000;
          }
        }
        this.saveQueue();
      }
    } catch {
      // Telemetria nunca derruba o Hub.
    }
  }

  private buildEvent(
    classe: TelemetryClass,
    codigo: string,
    categoria: string,
    versaoAlvo: string | undefined,
    contagem: number,
    at: number,
  ): TelemetryEvent {
    const event: TelemetryEvent = {
      id: globalThis.crypto.randomUUID(),
      classe,
      superficie: 'hub',
      codigo,
      categoria,
      versao: this.version,
      horario: new Date(at).toISOString(),
      contagem,
    };
    if (versaoAlvo !== undefined) event.versao_alvo = versaoAlvo;
    return event;
  }

  private enqueue(event: TelemetryEvent): void {
    this.queue.push({ event, attempts: 0, nextAttemptAt: 0 });
    if (this.queue.length > MAX_QUEUE) this.queue = this.queue.slice(-MAX_QUEUE);
    this.saveQueue();
  }

  private async send(event: TelemetryEvent): Promise<boolean> {
    if (!this.config) return false;
    try {
      const response = await this.fetchFn(this.config.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.token}`,
        },
        body: JSON.stringify(event),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  private loadQueue(): void {
    if (!this.queueFile) return;
    try {
      const raw = JSON.parse(readFileSync(this.queueFile, 'utf8')) as unknown;
      if (!Array.isArray(raw)) return;
      this.queue = raw
        .filter((item): item is QueuedEvent => {
          if (!item || typeof item !== 'object') return false;
          const { event, attempts, nextAttemptAt } = item as Partial<QueuedEvent>;
          return (
            !!event &&
            typeof event.id === 'string' &&
            (event.classe === 'erro_tratado' || event.classe === 'licenca_atualizacao') &&
            event.superficie === 'hub' &&
            typeof event.codigo === 'string' &&
            CODE_PATTERN.test(event.codigo) &&
            typeof event.categoria === 'string' &&
            CATEGORIES.has(event.categoria) &&
            typeof event.versao === 'string' &&
            VERSION_PATTERN.test(event.versao) &&
            typeof event.horario === 'string' &&
            typeof event.contagem === 'number' &&
            typeof attempts === 'number' &&
            typeof nextAttemptAt === 'number'
          );
        })
        .slice(-MAX_QUEUE)
        // Reconstrói o evento só com os campos do contrato: nada além disso
        // que por acaso esteja no arquivo volta a sair da máquina.
        .map((item) => ({ event: this.sanitize(item.event), attempts: item.attempts, nextAttemptAt: item.nextAttemptAt }));
    } catch {
      this.queue = [];
    }
  }

  private sanitize(event: TelemetryEvent): TelemetryEvent {
    const clean: TelemetryEvent = {
      id: event.id,
      classe: event.classe,
      superficie: 'hub',
      codigo: event.codigo,
      categoria: event.categoria,
      versao: event.versao,
      horario: event.horario,
      contagem: event.contagem,
    };
    if (typeof event.versao_alvo === 'string' && VERSION_PATTERN.test(event.versao_alvo)) {
      clean.versao_alvo = event.versao_alvo;
    }
    return clean;
  }

  private saveQueue(): void {
    if (!this.queueFile) return;
    try {
      mkdirSync(dirname(this.queueFile), { recursive: true });
      writeFileSync(this.queueFile, JSON.stringify(this.queue), { mode: 0o600 });
    } catch {
      // Fila é melhor esforço; sem disco, o evento se perde em silêncio.
    }
  }
}

// Instância do processo, configurada uma vez na subida (server/index.ts).
// Sem initTelemetry, reportTelemetry é no-op — testes e módulos não dependem
// de ordem de importação.
let instance: Telemetry | undefined;
let timer: NodeJS.Timeout | undefined;

export function initTelemetry(options: TelemetryOptions = {}): Telemetry {
  instance = new Telemetry(options);
  if (timer) clearInterval(timer);
  timer = undefined;
  if (instance.enabled) {
    void instance.flush();
    timer = setInterval(() => void instance?.flush(), 60 * 1000);
    timer.unref();
  }
  return instance;
}

/** Atalho fire-and-forget usado pelos pontos de erro tratado e atualização. */
export function reportTelemetry(
  classe: TelemetryClass,
  codigo: string,
  categoria: string,
  versaoAlvo?: string,
): void {
  instance?.report(classe, codigo, categoria, versaoAlvo);
}
