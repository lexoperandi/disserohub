// Telemetria de erro tratado e de resultado de atualização do Hub (Fase 2 da
// telemetria do Dissero, desenho de 2026-12-13), sem dependência de runtime.
//
// Privacidade por desenho, mesmo contrato do reporter do Sentry: só código
// fixo sintetizado, categoria de enum fechado, versão, horário e contagem
// saem da máquina. Não existe campo de texto livre nesta API — exceção
// original, caminho, conteúdo de caso, token e dado pessoal não têm por onde
// cruzar. Código/categoria/versão fora do formato são descartados em silêncio.
//
// Transporte (decisão do Bruno, 13/12/2026): POST /telemetria-hub no Worker
// dissero-release, como o plugin — sem segredo novo embutido. Quem autentica
// é o token de máquina da banca, o mesmo do gate de licença, lido do cofre do
// sistema pelo auxiliar que o plugin já instala em ~/.dissero (cabecalho.ps1
// no Windows, cabecalho.sh no macOS/Linux; o mesmo comando que o Claude Code
// roda como headersHelper). O Worker resolve a banca/pessoa pelo token e
// repassa à rota /dissero-telemetria do lexops-alerts com o bearer dele —
// esse segredo nunca entra no Hub. A origem é FIXA, sem override por
// ambiente, pela mesma regra do gate: o token da máquina não vai a endereço
// arbitrário. Sem token no cofre (máquina não ativada) o evento fica na fila
// local, sem gastar tentativa, até a ativação existir.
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
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const DEFAULT_URL = 'https://dissero.bfldevlabs.studio/telemetria-hub';
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,200}$/;
const HELPER_TIMEOUT_MS = 5000;
const THROTTLE_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_QUEUE = 50;
const SEND_TIMEOUT_MS = 3000;

export type TelemetryClass = 'erro_tratado' | 'licenca_atualizacao';

/** Categorias fechadas; qualquer outra é descartada. */
const CATEGORIES = new Set(['http', 'atualizacao', 'interno']);
const CODE_PATTERN = /^hub_[a-z0-9_]{1,60}$/;
const VERSION_PATTERN = /^[0-9A-Za-z][0-9A-Za-z.\-+]{0,31}$/;

/** Classe no fio: o contrato fechado da rota /dissero-telemetria. Erro
 * tratado do Hub é erro nomeado retornado (não exceção — exceção fatal é do
 * Sentry), então sai como `erro_ferramenta` com a categoria em `ferramenta`;
 * o Worker só acrescenta banca/pessoa (código curto) e repassa. */
export type WireClass = 'erro_ferramenta' | 'licenca_atualizacao';

export interface TelemetryEvent {
  id: string;
  classe: WireClass;
  superficie: 'hub';
  ferramenta: string;
  codigo: string;
  versao: string;
  versao_alvo?: string;
  ocorrido_em: string;
  contagem: number;
}

interface QueuedEvent {
  event: TelemetryEvent;
  attempts: number;
  nextAttemptAt: number;
}

export interface TelemetryConfig {
  url: string;
}

function isOff(value: string | undefined): boolean {
  if (value === undefined) return false;
  const normalized = value.trim().toLowerCase();
  return normalized === '' || normalized === 'off' || normalized === '0' || normalized === 'false';
}

/**
 * Resolve a configuração efetiva; undefined = inerte (desligado pelo
 * interruptor da banca ou só na telemetria). A URL é sempre a origem fixa do
 * Worker: HABBLAUD_TELEMETRY_URL só vale como interruptor (vazio/"off"
 * silencia); qualquer outro valor é ignorado, para o token da máquina nunca
 * ser desviado a um endereço arbitrário.
 */
export function resolveTelemetryConfig(env: NodeJS.ProcessEnv): TelemetryConfig | undefined {
  if (isOff(env.HABBLAUD_SENTRY_DSN)) return undefined;
  if (isOff(env.HABBLAUD_TELEMETRY)) return undefined;
  if (env.HABBLAUD_TELEMETRY_URL !== undefined && isOff(env.HABBLAUD_TELEMETRY_URL)) return undefined;
  return { url: DEFAULT_URL };
}

/** Extrai o token da saída do auxiliar do cofre (`{"Authorization":"Bearer …"}`). */
export function parseHelperOutput(stdout: string): string | undefined {
  try {
    const parsed = JSON.parse(stdout) as { Authorization?: unknown };
    const match = typeof parsed.Authorization === 'string'
      ? /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(parsed.Authorization.trim())
      : null;
    return match?.[1];
  } catch {
    return undefined;
  }
}

export interface MachineTokenOptions {
  platform?: NodeJS.Platform;
  home?: string;
  execFn?: typeof execFile;
}

/**
 * O token de máquina da banca, pelo auxiliar que o plugin instala em
 * ~/.dissero (o mesmo headersHelper do marketplace: lê o cofre do sistema —
 * Gerenciador de Credenciais, Keychain ou chaveiro/reserva cifrada). O token
 * só vive nesta chamada e no cabeçalho para a origem fixa: nunca é gravado,
 * logado nem entra no corpo do evento. Sem auxiliar ou sem token: undefined.
 * Nunca lança.
 */
export function readMachineToken(options: MachineTokenOptions = {}): Promise<string | undefined> {
  const platform = options.platform ?? process.platform;
  const helper = join(options.home ?? homedir(), '.dissero', platform === 'win32' ? 'cabecalho.ps1' : 'cabecalho.sh');
  const [command, args] = platform === 'win32'
    ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', helper]]
    : ['sh', [helper]];
  const exec = options.execFn ?? execFile;
  return new Promise((resolve) => {
    try {
      exec(command, args, { timeout: HELPER_TIMEOUT_MS, maxBuffer: 4096, windowsHide: true }, (error, stdout) => {
        resolve(error ? undefined : parseHelperOutput(String(stdout)));
      });
    } catch {
      resolve(undefined);
    }
  });
}

export interface TelemetryOptions {
  env?: NodeJS.ProcessEnv;
  fetchFn?: typeof fetch;
  now?: () => number;
  /** Arquivo da fila local; ausente = fila só em memória. */
  queueFile?: string;
  version?: string;
  /** Fonte do token de máquina; padrão: o auxiliar do cofre (~/.dissero). */
  tokenProvider?: () => Promise<string | undefined>;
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
  private readonly tokenProvider: () => Promise<string | undefined>;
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
    this.tokenProvider = options.tokenProvider ?? (() => readMachineToken());
    if (this.config) this.loadQueue();
  }

  /** true quando o interruptor está ligado (o token é lido a cada envio). */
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
        const outcome = await this.send(item.event);
        if (outcome === 'wait') {
          // Sem token no cofre ou endpoint ainda indisponível: o evento espera
          // na fila sem gastar tentativa (a ativação da máquina ou o Worker
          // resolve); o teto da fila continua valendo.
          this.saveQueue();
          break;
        }
        if (outcome === 'ok') {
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
      classe: classe === 'licenca_atualizacao' ? 'licenca_atualizacao' : 'erro_ferramenta',
      superficie: 'hub',
      ferramenta: categoria,
      codigo,
      versao: this.version,
      ocorrido_em: new Date(at).toISOString(),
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

  private async send(event: TelemetryEvent): Promise<'ok' | 'retry' | 'wait'> {
    if (!this.config) return 'wait';
    let token: string | undefined;
    try {
      token = await this.tokenProvider();
    } catch {
      token = undefined;
    }
    if (!token || !TOKEN_PATTERN.test(token)) return 'wait';
    try {
      const response = await this.fetchFn(this.config.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(event),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      if (response.ok) return 'ok';
      // Endpoint ainda não implantado ou conferência indisponível: espera na
      // fila. Recusa definitiva (401/403/400) gasta tentativa e descarta no teto.
      if (response.status === 404 || response.status === 501 || response.status === 503) return 'wait';
      return 'retry';
    } catch {
      return 'retry';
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
          // Aceita também o formato anterior da fila (classe erro_tratado,
          // categoria, horario): o sanitize migra para o contrato atual.
          const raw = event as Partial<TelemetryEvent> & { categoria?: unknown; horario?: unknown };
          const ferramenta = raw.ferramenta ?? raw.categoria;
          const ocorridoEm = raw.ocorrido_em ?? raw.horario;
          return (
            !!event &&
            typeof event.id === 'string' &&
            (event.classe === 'erro_ferramenta' || event.classe === 'licenca_atualizacao' ||
              (event.classe as string) === 'erro_tratado') &&
            event.superficie === 'hub' &&
            typeof event.codigo === 'string' &&
            CODE_PATTERN.test(event.codigo) &&
            typeof ferramenta === 'string' &&
            CATEGORIES.has(ferramenta) &&
            typeof event.versao === 'string' &&
            VERSION_PATTERN.test(event.versao) &&
            typeof ocorridoEm === 'string' &&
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
    const raw = event as TelemetryEvent & { categoria?: string; horario?: string };
    const clean: TelemetryEvent = {
      id: event.id,
      classe: event.classe === 'licenca_atualizacao' ? 'licenca_atualizacao' : 'erro_ferramenta',
      superficie: 'hub',
      ferramenta: raw.ferramenta ?? raw.categoria ?? 'interno',
      codigo: event.codigo,
      versao: event.versao,
      ocorrido_em: raw.ocorrido_em ?? raw.horario ?? new Date(0).toISOString(),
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
