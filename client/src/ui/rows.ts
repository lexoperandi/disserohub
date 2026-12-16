// Linha de agente (avatar, nome, conta, papel, status e atividade), usada na barra lateral e na gaveta.
import type { AccountInfo, AgentInfo } from '../../../shared/types';
import { createAvatar, updateAvatar, type AvatarSize } from './avatar';
import { h, setAttr, setHidden, setStyleVar, setText, setTitle, setVariant } from './dom';
import { formatDuration } from './format';
import { activityFallback, agentNameTip, sessionStateLabel, shellLine, shellWaitIn, statusLabel } from './model';
import { activityDisplayText } from './feed-policy';
import {
  createAccountChip,
  createActivityLine,
  createRoleBadge,
  createStatusDot,
  updateAccountChip,
  updateActivityLine,
  updateRoleBadge,
  updateShellActivityLine,
  updateStatusDot,
} from './widgets';
import { tr } from '../../../shared/i18n';

interface RowRefs {
  avatar: HTMLElement;
  name: HTMLElement;
  chip: HTMLElement;
  role: HTMLElement;
  dot: HTMLElement;
  activity: HTMLElement;
  /** Título da sessão (do que se trata), como no hover do personagem. */
  task: HTMLElement;
  /** Há quanto tempo está ocioso (no lugar do "Principal"). */
  since: HTMLElement;
  state: HTMLElement;
  size: AvatarSize;
}

const refs = new WeakMap<HTMLElement, RowRefs>();

export function createAgentRow(agent: AgentInfo, onPick: (id: string) => void, size: AvatarSize = 'md'): HTMLButtonElement {
  const avatar = createAvatar(agent, size);
  const name = h('span', { class: 'ui-agent__name' });
  const chip = createAccountChip('sm');
  const role = createRoleBadge();
  const dot = createStatusDot();
  const activity = createActivityLine();
  const task = h('span', { class: 'ui-agent__task', hidden: true });
  const since = h('span', { class: 'ui-agent__since', hidden: true });
  const state = h('span', { class: 'ui-agent__state' });
  const row = h(
    'button',
    { class: 'ui-agent', type: 'button' },
    avatar,
    h('span', { class: 'ui-agent__main' }, h('span', { class: 'ui-agent__top' }, name, chip, since, role), task, state, activity),
    dot,
  );
  row.dataset.id = agent.id;
  row.addEventListener('click', () => onPick(row.dataset.id!));
  refs.set(row, { avatar, name, chip, role, dot, activity, task, since, state, size });
  return row;
}

/**
 * `now` = relógio do servidor (cronômetro do shell e limiar dos comandos longos em primeiro plano);
 * `agents` = agentes do escritório (shells que um subagente deixou rodando contam para o principal).
 */
export function updateAgentRow(
  row: HTMLElement,
  agent: AgentInfo,
  account: AccountInfo | undefined,
  selected: boolean,
  now: number,
  agents: readonly AgentInfo[] = [],
): void {
  const r = refs.get(row);
  if (!r) return;
  row.dataset.id = agent.id;
  updateAvatar(r.avatar, agent, r.size);
  setStyleVar(row, '--acc', account?.color ?? '#8b98b3');
  const name = agent.codexProfileName ?? agent.name;
  setText(r.name, name);
  setTitle(r.name, agentNameTip(agent));
  r.name.classList.toggle('ui-agent__name--profile', !!agent.codexProfileName);
  updateAccountChip(r.chip, account, agent.account, agent.provider);
  updateRoleBadge(r.role, agent);
  const title = agent.title?.trim() ?? '';
  setText(r.task, title);
  setTitle(r.task, title);
  setHidden(r.task, !title);
  // Agente principal ocioso há 1 min ou mais: o tempo aparece no lugar do "Principal".
  const idleFor = agent.kind === 'main' && agent.status === 'idle' && agent.statusSince ? now - agent.statusSince : 0;
  const showIdle = idleFor >= 60_000;
  setText(r.since, showIdle ? tr('ocioso {0}', [formatDuration(idleFor)]) : '');
  setTitle(r.since, showIdle ? tr('Ocioso há {0}', [formatDuration(idleFor)]) : '');
  setHidden(r.since, !showIdle);
  setHidden(r.role, showIdle || (agent.kind === 'sub' && !!agent.codexProfileName && !agent.background));
  // Esperando um shell (ou parado num comando longo): ampulheta no ponto e o cronômetro na linha de atividade.
  const wait = shellWaitIn(agent, agents, now);
  const status = wait ? 'shell' : agent.status;
  const state = wait ? 'Comando em execução' : sessionStateLabel(agent, agents);
  const elapsed = Math.max(0, now - (wait?.since ?? agent.statusSince));
  const label = state === 'Em andamento' ? tr('Trabalhando') : state === 'Subagentes ativos' ? tr('Equipe ativa') : wait ? tr('Em comando') : state;
  setText(r.state, `${label}${(status === 'working' || status === 'waiting') && elapsed >= 1000 ? ` · ${formatDuration(elapsed)}` : ''}`);
  setTitle(r.state, state === 'Concluída' && agent.status === 'idle' ? 'Último turno concluído. A sessão continua aberta para novas instruções.' : state);
  setVariant(r.state, 'is-', state === 'Subagentes ativos' ? 'working' : state === 'Concluída' ? 'done' : status);
  updateStatusDot(r.dot, status);
  if (wait) updateShellActivityLine(r.activity, wait, now);
  else updateActivityLine(r.activity, agent.activity, activityFallback(agent));
  setVariant(row, 'is-', status);
  row.classList.toggle('is-selected', selected);
  setAttr(row, 'aria-current', selected ? 'true' : null);
  // Para leitores de tela, o tempo em minutos (o cronômetro mudaria o rótulo a cada segundo).
  const doing = wait ? tr('{0}, há {1}', [shellLine(wait, now).label, formatDuration(now - wait.since)]) : agent.activity ? activityDisplayText(agent.activity) : undefined;
  setAttr(
    row,
    'aria-label',
    `${agentNameTip(agent)}, ${agent.kind === 'main' ? tr('agente principal') : agent.codexProfileName ? tr('Subagente') : tr('subagente {0}', [agent.role])}, ${account?.name ?? agent.account}${agent.provider === 'codex' ? ' (ChatGPT)' : ''}, ${state}, ${statusLabel(status)}${doing ? `: ${doing}` : ''}`,
  );
}
