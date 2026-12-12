// Favoritas do Dissero. O navegador só guarda os identificadores necessários para
// reconhecer uma sessão. O histórico autorizado continua sendo a única fonte da lista.
import type { AgentInfo, RecentSession } from '../../../shared/types';

export const FAVORITES_KEY = 'disserohub.history.favoriteIds';
export const MAX_FAVORITES = 100;
export type Favorite = Pick<RecentSession, 'account' | 'sessionId'>;

export function sessionKey(s: Favorite): string {
  return JSON.stringify([s.account, s.sessionId]);
}

export function parseFavorites(raw: unknown): Favorite[] {
  const seen = new Set<string>();
  const out: Favorite[] = [];
  if (!Array.isArray(raw)) return out;
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const { account, sessionId } = item;
    if (typeof account !== 'string' || !account.trim() || typeof sessionId !== 'string' || !sessionId.trim()) continue;
    const key = sessionKey({ account, sessionId });
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ account, sessionId });
    if (out.length === MAX_FAVORITES) break;
  }
  return out;
}

export function splitFavorites(saved: readonly Favorite[], sessions: readonly RecentSession[]) {
  const keys = new Set(saved.map(sessionKey));
  const favorites: RecentSession[] = [];
  const rest: RecentSession[] = [];
  for (const s of sessions) (keys.has(sessionKey(s)) ? favorites : rest).push(s);
  return { favorites, rest };
}

export function agentSession(agent: Pick<AgentInfo, 'kind' | 'account' | 'sessionId'>, available: boolean): Favorite | null {
  if (!available || agent.kind !== 'main' || !agent.account || !agent.sessionId) return null;
  return { account: agent.account, sessionId: agent.sessionId };
}

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export class FavoritesStore {
  private list: Favorite[] | undefined;
  private listeners = new Set<() => void>();
  private watching = false;

  constructor(private storage: () => StorageLike | undefined) {}

  /** Identificadores salvos (carrega do armazenamento na primeira leitura). */
  all(): readonly Favorite[] {
    return (this.list ??= this.load());
  }

  has(key: string): boolean {
    return this.all().some((f) => sessionKey(f) === key);
  }

  /** Liga/desliga a sessão e avisa os assinantes. */
  toggle(s: Favorite): void {
    const key = sessionKey(s);
    const saved = this.all();
    this.list = this.has(key)
      ? saved.filter((f) => sessionKey(f) !== key)
      : [{ account: s.account, sessionId: s.sessionId }, ...saved].slice(0, MAX_FAVORITES);
    this.save();
    this.notify();
  }

  /** Assina as mudanças (toggle aqui ou em outra aba); devolve o cancelamento. */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    this.watch();
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of [...this.listeners]) fn();
  }

  private watch(): void {
    if (this.watching || typeof window === 'undefined') return;
    this.watching = true;
    window.addEventListener('storage', (e) => {
      if (e.key !== FAVORITES_KEY && e.key !== null) return;
      this.list = this.load();
      this.notify();
    });
  }

  private load(): Favorite[] {
    try {
      return parseFavorites(JSON.parse(this.storage()?.getItem(FAVORITES_KEY) ?? '[]'));
    } catch {
      return [];
    }
  }

  private save(): void {
    try {
      this.storage()?.setItem(FAVORITES_KEY, JSON.stringify(this.list ?? []));
    } catch {
      // sem armazenamento: as favoritas valem só até recarregar
    }
  }
}

/** As favoritas do navegador. */
export const favorites = new FavoritesStore(() => (typeof localStorage === 'undefined' ? undefined : localStorage));
