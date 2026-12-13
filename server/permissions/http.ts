// Rotas de /api/permissions (responder pelo escritório). A trava (bind local + Host local) já foi
// conferida em http/app.ts; o guard (http/guard.ts) já exigiu JSON e Origin local nos POST (contra CSRF).
//
//   POST /api/permissions                 (hook)    registra o pedido: 201 {id, expiresAt} ou 200 {skip}
//                                                   (o hook do Codex manda também provider: "codex", account e codexHome)
//   GET  /api/permissions/:id/wait        (hook)    long-poll: {status: pending | decided | released}
//   GET  /api/permissions/:id             (página)  detalhe com os argumentos (comando, diff...)
//   POST /api/permissions/:id/decision    (página)  {behavior: allow | deny | terminal | answer, message?, answers?, ...}
import type { IncomingMessage, ServerResponse } from 'node:http';
import { type CodexHookAuth, verifyHookCall } from '../codex/http';
import { HttpError, readJson, sendJson } from '../http/app';
import { reportTelemetry } from '../telemetry';
import { InvalidRequest, parseDecision, WAIT_MAX_MS, type PermissionRegistry } from './registry';
import { tr } from '../../shared/i18n';

const ITEM = /^\/api\/permissions\/([^/]+)(?:\/(wait|decision))?$/;

/** Sem a guarda do processo: só o loopback (nenhuma chave, nenhuma prova vale). */
const LOOPBACK_ONLY: CodexHookAuth = { key: undefined, check: () => false, inDocker: false };
/** Ids do hook do Codex lembrados, bem acima de MAX_PENDING: o mais antigo que sai já não espera nada. */
const CODEX_IDS_MAX = 1_024;

function methodNotAllowed(res: ServerResponse, allow: string): void {
  res.setHeader('Allow', allow);
  sendJson(res, 405, { error: tr('método não permitido') });
}

function fail(res: ServerResponse, err: unknown): void {
  if (res.headersSent) return void res.destroy();
  if (err instanceof HttpError) sendJson(res, err.status, { error: err.message });
  else if (err instanceof InvalidRequest) sendJson(res, 400, { error: err.message });
  else { reportTelemetry('erro_tratado', 'hub_permissoes_erro_tratado', 'http'); sendJson(res, 500, { error: tr('erro interno') }); }
}

/** Tempo de espera pedido em `?timeout=` (segundos), limitado a WAIT_MAX_MS. */
export function waitMs(url: URL): number {
  const raw = Number(url.searchParams.get('timeout'));
  if (!Number.isFinite(raw) || raw <= 0) return WAIT_MAX_MS;
  return Math.min(WAIT_MAX_MS, Math.max(50, raw * 1_000));
}

export function createPermissionRoutes(
  registry: PermissionRegistry,
): (req: IncomingMessage, res: ServerResponse, path: string, codexHook?: CodexHookAuth) => void {
  /**
   * Pedidos que o hook do Codex registrou: a espera deles passa pela mesma guarda. O registro não serve para saber:
   * o detalhe some assim que há decisão, justamente a resposta que precisa da prova.
   */
  const codexIds = new Set<string>();

  /** Chamada do hook do Codex: false = recusada (já respondeu 403). Com a prova, a resposta já leva a do servidor. */
  const codexAllowed = (req: IncomingMessage, res: ServerResponse, codexHook: CodexHookAuth | undefined): boolean => {
    if (verifyHookCall(req, res, codexHook ?? LOOPBACK_ONLY) !== 'denied') return true;
    sendJson(res, 403, { error: tr('pedidos do hook do Codex só são aceitos pelo próprio computador (no Docker, com a prova da chave do hook)') });
    return false;
  };

  const register = async (req: IncomingMessage, res: ServerResponse, direct: boolean, codexHook: CodexHookAuth | undefined) => {
    const body = await readJson(req);
    // As perguntas diretas do Dissero têm canal próprio e não passam pelo hook do Codex.
    const codex = !direct && !!body && typeof body === 'object' && (body as { provider?: unknown }).provider === 'codex';
    if (codex && !codexAllowed(req, res, codexHook)) return;
    const r = direct ? registry.registerQuestion(body) : registry.register(body);
    if ('skip' in r) return sendJson(res, 200, { skip: r.skip });
    if (codex) {
      codexIds.add(r.id);
      if (codexIds.size > CODEX_IDS_MAX) codexIds.delete(codexIds.values().next().value!);
    }
    sendJson(res, 201, r);
  };

  const wait = (req: IncomingMessage, res: ServerResponse, id: string, codexHook: CodexHookAuth | undefined) => {
    if (codexIds.has(id) && !codexAllowed(req, res, codexHook)) return;
    const w = registry.wait(id, waitMs(new URL(req.url ?? '/', 'http://localhost')));
    if (!w) {
      codexIds.delete(id);
      return sendJson(res, 404, { error: tr('pedido desconhecido') });
    }
    req.socket.setTimeout(0);
    // Conexão fechada antes da resposta (o hook morreu ou desistiu): larga a espera.
    res.on('close', () => {
      if (!res.writableEnded) w.cancel();
    });
    w.result.then(
      (result) => {
        if (result.status !== 'pending') codexIds.delete(id);
        if (!res.destroyed && !res.writableEnded) sendJson(res, 200, result);
      },
      (err) => fail(res, err),
    );
  };

  const decide = async (req: IncomingMessage, res: ServerResponse, id: string) => {
    const d = parseDecision(await readJson(req));
    if (!d) {
      throw new HttpError(400, 'esperado {behavior: "allow" | "deny" | "terminal", message?, interrupt?, suggestion?} ou {behavior: "answer", answers: [{question, options?, other?}]}');
    }
    switch (registry.decide(id, d)) {
      case 'ok':
        return sendJson(res, 200, { ok: true });
      case 'not-found':
        return sendJson(res, 404, { error: tr('pedido desconhecido: já foi respondido, expirou ou foi respondido no terminal') });
      case 'conflict':
        return sendJson(res, 409, { error: tr('este pedido já foi respondido') });
      case 'invalid':
        return sendJson(res, 400, { error: tr('sugestão de regra desconhecida para este pedido') });
      case 'invalid-answer':
        return sendJson(res, 400, { error: tr('resposta que não serve para este pedido: pergunta se responde com "answer" (cada pergunta uma vez, com as opções dela); os outros pedidos, com "allow" ou "deny"') });
      case 'unsupported':
        return sendJson(res, 400, { error: tr('o Codex não aceita interromper nem "sempre permitir" pelo Dissero: aprove, recuse (com um motivo, se quiser) ou responda no terminal') });
    }
  };

  return (req, res, path, codexHook) => {
    const method = req.method ?? 'GET';
    if (path === '/api/permissions' || path === '/api/permissions/questions') {
      if (method !== 'POST') return methodNotAllowed(res, 'POST');
      register(req, res, path === '/api/permissions/questions', codexHook).catch((err) => fail(res, err));
      return;
    }
    const m = ITEM.exec(path);
    if (!m) return sendJson(res, 404, { error: tr('rota desconhecida') });
    let id: string;
    try {
      id = decodeURIComponent(m[1]);
    } catch {
      return sendJson(res, 400, { error: tr('id inválido') });
    }
    if (m[2] === 'wait') {
      if (method !== 'GET') return methodNotAllowed(res, 'GET');
      return wait(req, res, id, codexHook);
    }
    if (m[2] === 'decision') {
      if (method !== 'POST') return methodNotAllowed(res, 'POST');
      decide(req, res, id).catch((err) => fail(res, err));
      return;
    }
    if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed(res, 'GET');
    const detail = registry.detail(id);
    if (detail) sendJson(res, 200, detail);
    else sendJson(res, 404, { error: tr('pedido desconhecido') });
  };
}
