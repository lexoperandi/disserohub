/** Onde o WSL monta as unidades do Windows (padrão do automount; ver /etc/wsl.conf). */
export const WSL_MOUNTS = '/mnt';

/** `C:\Users\x` -> `/mnt/c/Users/x`. Sem letra de unidade (UNC, POSIX), devolve como veio. */
export function windowsPathToWsl(path: string, mounts: string = WSL_MOUNTS): string {
  const m = /^([A-Za-z]):(?:[\\/]+(.*))?$/.exec(path);
  if (!m) return path;
  const rest = (m[2] ?? '').replace(/[\\/]+/g, '/').replace(/\/$/, '');
  return rest ? `${mounts}/${m[1].toLowerCase()}/${rest}` : `${mounts}/${m[1].toLowerCase()}`;
}

/**
 * Uma pasta do Windows como este computador a abre: a de um pedido (Novo agente) e o cwd de uma sessão do Codex do
 * Windows (a sala dela). Fora do Windows, `C:\x` nunca existe como veio: no WSL, onde o auxiliar abre o Claude Code do
 * Windows, é o caminho montado. Pela plataforma, e não por isWsl: o serviço do systemd que roda o auxiliar não recebe
 * WSL_DISTRO_NAME.
 */
export function hostFolder(folder: string, platform: NodeJS.Platform = process.platform): string {
  return platform === 'win32' ? folder : windowsPathToWsl(folder);
}

/** Caminho montado de uma unidade do Windows (/mnt/c, /mnt/c/...). */
const DRIVE_MOUNT = new RegExp(`^${WSL_MOUNTS}/[a-z](/|$)`, 'i');

/**
 * Chave da pasta: `C:\x`, `c:\x` e `/mnt/c/x` são a mesma pasta (o Habblaud no WSL vê as salas do Windows pelo caminho
 * montado, sources/watcher.ts, e o histórico guarda o cwd como o Claude Code do Windows gravou). Nas unidades do
 * Windows a maiúscula não diferencia; fora delas, sim.
 */
export function folderKey(path: string): string {
  const wsl = windowsPathToWsl(path);
  return DRIVE_MOUNT.test(wsl) ? wsl.toLowerCase() : wsl;
}
