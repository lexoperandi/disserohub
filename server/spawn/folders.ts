// Pastas sugeridas no "Novo agente": os projetos em que você trabalhou por último, para escolher com um toque em vez de
// lembrar o caminho. Vêm do histórico de sessões (o `cwd` dos transcripts, de todas as contas e ferramentas) e das salas
// do escritório. Worktrees de agentes (<projeto>/.claude/worktrees/<nome>) contam como o projeto; pastas temporárias
// (e as scratch-workspaces do app do Claude) ficam de fora. Node puro: só junta e ordena (quem lê os transcripts é
// sources/history.ts).
import { folderKey } from '../wsl';

export interface SpawnFolder {
  /** Caminho absoluto no computador do app do Claude. */
  path: string;
  /** Nome curto (última parte do caminho). */
  name: string;
  /** Atividade mais recente (epoch ms; 0 = só a sala, sem horário). */
  lastAt: number;
  /** Sessões recentes nesta pasta. */
  sessions: number;
}

export const FOLDERS_LIMIT = 15;

const TEMP = /^(\/private)?\/(tmp|var\/folders|var\/tmp)(\/|$)/;
/** Pastas descartáveis que o app desktop do Claude cria para sessões sem projeto. */
const SCRATCH = /\/Application Support\/Claude\/scratch-workspaces\//;
const WORKTREE = /^(.*?)\/\.(claude|codex)\/worktrees\/[^/]+(\/.*)?$/;

function absolute(p: string): boolean {
  return p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p);
}

/** A pasta do projeto para um caminho de sessão (worktree vira o projeto; temporária ou relativa = undefined). */
export function projectFolder(raw: string | undefined): string | undefined {
  const p = raw?.trim().replace(/[\\/]+$/, '');
  if (!p || !absolute(p) || TEMP.test(p) || SCRATCH.test(p)) return undefined;
  const wt = WORKTREE.exec(p);
  return wt ? wt[1] || undefined : p;
}

/**
 * Junta sessões e salas em pastas únicas, da atividade mais recente para a mais antiga. O caminho mostrado é o da
 * sessão mais recente naquela pasta (é o que o computador da sessão entende, e é para ele que o Novo agente vai); a
 * sala só dá o caminho quando a pasta não tem sessão.
 */
export function recentFolders(
  sessions: ReadonlyArray<{ project?: string; lastAt: number }>,
  rooms: ReadonlyArray<{ path?: string; lastAt?: number }>,
  limit = FOLDERS_LIMIT,
): SpawnFolder[] {
  const byKey = new Map<string, { folder: SpawnFolder; pathAt: number }>();
  const add = (raw: string | undefined, lastAt: number, session: boolean) => {
    const path = projectFolder(raw);
    if (!path) return;
    const key = folderKey(path);
    // Caminho vindo de sala nunca vence o de uma sessão.
    const pathAt = session ? lastAt : -Infinity;
    const cur = byKey.get(key);
    if (!cur) {
      const folder = { path, name: path.split(/[\\/]/).pop() || path, lastAt, sessions: session ? 1 : 0 };
      byKey.set(key, { folder, pathAt });
      return;
    }
    cur.folder.lastAt = Math.max(cur.folder.lastAt, lastAt);
    if (session) cur.folder.sessions++;
    if (pathAt > cur.pathAt) {
      cur.folder.path = path;
      cur.folder.name = path.split(/[\\/]/).pop() || path;
      cur.pathAt = pathAt;
    }
  };
  for (const s of sessions) add(s.project, s.lastAt, true);
  for (const r of rooms) add(r.path, r.lastAt ?? 0, false);
  return [...byKey.values()]
    .map((e) => e.folder)
    .sort((a, b) => b.lastAt - a.lastAt || a.path.localeCompare(b.path))
    .slice(0, limit);
}
