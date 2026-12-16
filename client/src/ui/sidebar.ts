// Barra lateral: busca, filtro por conta e a lista de salas -> agentes -> subagentes.
import type { AccountInfo, AgentInfo } from '../../../shared/types';
import { access } from '../net/access';
import { roomTheme } from '../art';
import type { UiComponent, UiContext } from './context';
import { moveAgent, orderAgents } from './agentorder';
import { contextView } from './context-usage';
import { moveRoom, orderRooms } from './roomorder';
import { h, iconButton, KeyedList, setAttr, setHidden, setStyleVar, setText, setTitle } from './dom';
import { plural, shortPath } from './format';
import { ICONS } from './icons';
import { groupRooms, visibleShells, type AgentNode, type RoomGroup } from './model';
import { officeIsEmpty } from './overlays';
import { createAgentRow, updateAgentRow } from './rows';
import { createAccountChip, createProgress, updateAccountChip, updateProgress } from './widgets';
import { canOpenSpawn } from './spawn';
import { unregisterProject } from './projects';
import { tr } from '../../../shared/i18n';

interface RoomRefs {
  id: string;
  roomPath: string;
  roomName: string;
  head: HTMLButtonElement;
  actions: HTMLElement;
  task: HTMLButtonElement;
  remove: HTMLButtonElement;
  name: HTMLElement;
  count: HTMLElement;
  path: HTMLElement;
  accs: KeyedList<AccountInfo | string>;
  tasks: HTMLElement;
  tasksBar: HTMLElement;
  tasksText: HTMLElement;
  nodes: KeyedList<AgentNode>;
}

interface NodeRefs {
  row: HTMLButtonElement;
  /** Atalho para a janela de terminal do agente. */
  term: HTMLButtonElement;
  /** Linha + atalho: arrastável para reordenar os agentes da sala. */
  head: HTMLElement;
  /** Barrinha do contexto ocupado (ui/context-usage.ts), dentro da coluna de texto do cartão. */
  ctxBar: HTMLElement;
  subsWrap: HTMLElement;
  subsCaption: HTMLElement;
  subs: KeyedList<AgentInfo>;
}

export class Sidebar implements UiComponent {
  readonly el: HTMLElement;
  private input: HTMLInputElement;
  private addProject: HTMLButtonElement;
  private query = '';
  private sessionFilter: 'active' | 'all' = 'all';
  private activeBtn: HTMLButtonElement;
  private allBtn: HTMLButtonElement;
  private filters: HTMLElement;
  private filterList: KeyedList<AccountInfo, HTMLButtonElement>;
  private scroller: HTMLElement;
  private rooms: KeyedList<RoomGroup>;
  private roomRefs = new WeakMap<HTMLElement, RoomRefs>();
  private nodeRefs = new WeakMap<HTMLElement, NodeRefs>();
  /** Agentes de cada sala na ordem mostrada (para arrastar e soltar). */
  private shown = new Map<string, AgentNode[]>();
  private dragging: { id: string; room: string } | null = null;
  /** Sala sendo arrastada (reordenar as salas) e a ordem mostrada agora. */
  private draggingRoom: string | null = null;
  private shownRooms: string[] = [];
  private removingProjects = new Set<string>();
  private empty: HTMLElement;
  private emptyText: HTMLElement;
  private clearBtn: HTMLButtonElement;
  private lastSelKey = '';

  constructor(private ctx: UiContext) {
    this.input = h('input', {
      class: 'ui-search__input',
      type: 'search',
      attrs: { placeholder: tr('Buscar projeto ou agente'), 'aria-label': tr('Buscar agente, projeto ou conta'), autocomplete: 'off', spellcheck: 'false' },
    });
    this.input.addEventListener('input', () => {
      this.query = this.input.value;
      this.ctx.invalidate();
    });
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (this.input.value) {
          this.input.value = '';
          this.query = '';
          this.ctx.invalidate();
        } else {
          this.input.blur();
        }
      }
    });
    const searchIcon = h('span', { class: 'ui-search__icon', attrs: { 'aria-hidden': 'true' } });
    searchIcon.innerHTML = ICONS.search;
    const search = h('label', { class: 'ui-search' }, searchIcon, this.input, h('kbd', { class: 'ui-kbd', text: '/', title: tr('Atalho: /') }));
    this.addProject = iconButton(ICONS.folderPlus, tr('Adicionar projeto'), () => ctx.openProject?.(this.addProject));
    this.addProject.setAttribute('aria-haspopup', 'dialog');
    const searchRow = h('div', { class: 'ui-search-row' }, search, this.addProject);

    this.activeBtn = h('button', { class: 'ui-session-filter', type: 'button', text: tr('Em andamento'), title: tr('Sessões trabalhando, aguardando você ou com comandos em execução'), on: { click: () => this.setSessionFilter('active') } });
    this.allBtn = h('button', { class: 'ui-session-filter', type: 'button', text: tr('Recentes'), title: tr('Sessões em andamento e agentes descansando por 15 minutos após a pausa'), on: { click: () => this.setSessionFilter('all') } });
    const sessions = h('div', { class: 'ui-session-filters', role: 'group', attrs: { 'aria-label': tr('Filtrar sessões por estado') } }, this.allBtn, this.activeBtn);

    this.filters = h('div', { class: 'ui-acc-filters', role: 'group', attrs: { 'aria-label': tr('Filtrar por conta') } });
    this.filterList = new KeyedList<AccountInfo, HTMLButtonElement>(this.filters, {
      animate: false,
      key: (a) => a.id,
      create: (a) => {
        const chip = createAccountChip('sm');
        const b = h('button', { class: 'ui-acc-filter', type: 'button' }, chip, h('span', { class: 'ui-acc-filter__name' }));
        b.addEventListener('click', () => this.toggleAccount(a.id));
        return b;
      },
      update: (b, a) => {
        const hidden = this.ctx.prefs.hiddenAccounts.includes(a.id);
        updateAccountChip(b.firstElementChild as HTMLElement, a);
        setText(b.lastElementChild!, a.name);
        setAttr(b, 'aria-pressed', String(!hidden));
        setTitle(b, hidden ? tr('Mostrar a {0} na lista, no feed e nos avisos', [a.name]) : tr('Ocultar a {0} na lista, no feed e nos avisos (o escritório continua mostrando todos)', [a.name]));
        b.classList.toggle('is-off', hidden);
      },
    });

    this.scroller = h('div', { class: 'ui-side__scroll' });
    const list = h('div', { class: 'ui-rooms', role: 'list', attrs: { 'aria-label': tr('Salas') } });
    this.scroller.append(list);
    this.rooms = new KeyedList<RoomGroup>(list, {
      key: (g) => g.room.id,
      create: (g) => this.createRoom(g),
      update: (el, g) => this.updateRoom(el, g),
    });

    this.emptyText = h('p');
    this.clearBtn = h('button', {
      class: 'ui-link-btn',
      type: 'button',
      text: tr('Limpar filtros'),
      on: {
        click: () => {
          this.input.value = '';
          this.query = '';
          this.ctx.updatePrefs({ hiddenAccounts: [] });
        },
      },
    });
    this.empty = h('div', { class: 'ui-side__empty', hidden: true }, this.emptyText, this.clearBtn);
    this.scroller.append(this.empty);

    const close = iconButton(ICONS.close, tr('Fechar painel lateral'), () => ctx.togglePanel('sidebar', false), 'ui-side__close');
    this.el = h(
      'aside',
      { class: 'ui-panel ui-sidebar', attrs: { 'aria-label': tr('Salas e agentes'), id: 'ui-sidebar' } },
      h('div', { class: 'ui-side__head' }, h('div', { class: 'ui-side__title' }, h('h2', { text: tr('Escritório') }), close), searchRow, sessions, this.filters),
      this.scroller,
    );
  }

  focusSearch(): void {
    this.input.focus();
    this.input.select();
  }

  showProjects(): void {
    this.query = '';
    this.input.value = '';
    this.sessionFilter = 'all';
    this.ctx.invalidate();
  }

  render(): void {
    setHidden(this.addProject, !access().projects || this.ctx.store.mock || this.ctx.store.replaying);
    const snap = this.ctx.store.snapshot;
    const registered = new Set((snap?.rooms ?? []).filter((room) => room.registered).map((room) => room.id));
    for (const id of this.removingProjects) if (!registered.has(id)) this.removingProjects.delete(id);
    const accounts = snap?.accounts ?? [];
    const hidden = new Set(this.ctx.prefs.hiddenAccounts);
    this.filterList.sync(accounts.length > 1 ? accounts : []);
    setHidden(this.filters, accounts.length <= 1);

    // Ordem das salas escolhida pelo usuário (arrastando o cabeçalho da sala).
    const filter = { query: this.query, hiddenAccounts: hidden };
    const activeGroups = groupRooms(snap, { ...filter, sessions: 'active' });
    const allGroups = groupRooms(snap, { ...filter, sessions: 'all' });
    setText(this.activeBtn, `Em andamento · ${activeGroups.reduce((n, g) => n + g.nodes.length, 0)}`);
    setText(this.allBtn, `Recentes · ${allGroups.reduce((n, g) => n + g.nodes.length, 0)}`);
    setAttr(this.activeBtn, 'aria-pressed', String(this.sessionFilter === 'active'));
    setAttr(this.allBtn, 'aria-pressed', String(this.sessionFilter === 'all'));
    const groups = orderRooms(this.sessionFilter === 'active' ? activeGroups : allGroups, (g) => g.room.id);
    this.shownRooms = groups.map((g) => g.room.id);
    this.rooms.sync(groups);

    const filtering = this.query.trim().length > 0 || hidden.size > 0;
    const total = snap?.agents.length ?? 0;
    // Escritório vazio sem filtro: o cartão central já explica; a lista não repete o aviso.
    const showEmpty = groups.length === 0 && (filtering || this.sessionFilter === 'active' || !officeIsEmpty(this.ctx));
    setHidden(this.empty, !showEmpty);
    if (showEmpty) {
      setText(
        this.emptyText,
        filtering && total > 0
          ? this.query.trim()
            ? tr('Nenhuma sessão{0} encontrada para “{1}”.', [this.sessionFilter === 'active' ? tr(' em andamento') : '', this.query.trim()])
            : tr('Nenhuma sessão{0} nas contas selecionadas.', [this.sessionFilter === 'active' ? tr(' em andamento') : ''])
          : this.sessionFilter === 'active' ? tr('Nenhuma sessão em andamento no momento.') : tr('Nenhuma sessão aberta no momento.'),
      );
      setHidden(this.clearBtn, !(filtering && total > 0));
    }

    // Ao mudar a seleção (ex.: clique no canvas), traz o item para a área visível.
    const sel = this.ctx.selection();
    const selKey = sel ? `${sel.type}:${sel.id}` : '';
    if (selKey !== this.lastSelKey) {
      this.lastSelKey = selKey;
      if (sel) {
        const target =
          sel.type === 'agent'
            ? this.el.querySelector<HTMLElement>(`.ui-agent[data-id="${CSS.escape(sel.id)}"]`)
            : this.el.querySelector<HTMLElement>(`.ui-room[data-key="${CSS.escape(sel.id)}"] .ui-room__head`);
        target?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }

  private toggleAccount(id: string): void {
    const set = new Set(this.ctx.prefs.hiddenAccounts);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    this.ctx.updatePrefs({ hiddenAccounts: [...set] });
  }

  private setSessionFilter(filter: 'active' | 'all'): void {
    this.sessionFilter = filter;
    this.ctx.invalidate();
  }

  // ---------------------------------------------------------------- salas

  private createRoom(g: RoomGroup): HTMLElement {
    const name = h('span', { class: 'ui-room__name' });
    const count = h('span', { class: 'ui-room__count' });
    const accsEl = h('span', { class: 'ui-room__accs' });
    const path = h('span', { class: 'ui-room__path' });
    const tasksBar = createProgress(tr('Progresso das tarefas da sala'));
    const tasksText = h('span', { class: 'ui-room__tasks-text' });
    const tasks = h('span', { class: 'ui-room__tasks' }, tasksBar, tasksText);
    const swatch = h('span', { class: 'ui-room__swatch', attrs: { 'aria-hidden': 'true' } });
    const head = h(
      'button',
      { class: 'ui-room__head', type: 'button' },
      swatch,
      h('span', { class: 'ui-room__line' }, name, count, accsEl),
      path,
      tasks,
    );
    head.addEventListener('click', () => this.ctx.select({ type: 'room', id: g.room.id }, { focus: true }));
    this.wireRoomDrag(head, g.room.id);
    // Botão direito: renomear a sala (ui/roomrename.ts).
    head.addEventListener('contextmenu', (e) => {
      if (!this.ctx.renameRoom) return;
      e.preventDefault();
      const r = head.getBoundingClientRect();
      this.ctx.renameRoom(g.room.id, { x: r.left + 12, y: r.bottom + 4 });
    });
    let section: HTMLElement | null = null;
    const taskIcon = h('span', { class: 'ui-px-icon', attrs: { 'aria-hidden': 'true' } });
    taskIcon.innerHTML = ICONS.newAgent;
    const task = h(
      'button',
      { class: 'ui-btn ui-room__task', type: 'button', attrs: { 'aria-label': tr('Nova tarefa: {0}', [g.room.name]), 'aria-haspopup': 'dialog', 'aria-controls': 'ui-spawn', 'aria-expanded': 'false' }, on: { click: () => {
        const refs = section && this.roomRefs.get(section);
        if (!refs || task.disabled || !canOpenSpawn(access().spawn, this.ctx.store.mock, this.ctx.store.replaying)) return;
        this.ctx.openNewAgent?.(refs.roomPath, task);
      } } },
      taskIcon,
      h('span', { text: tr('Nova tarefa') }),
    );
    const remove = iconButton(ICONS.close, tr('Tirar {0}', [g.room.name]), () => {
      const refs = section && this.roomRefs.get(section);
      if (!refs || remove.disabled || !access().projects || this.ctx.store.mock || this.ctx.store.replaying || this.removingProjects.has(refs.id)) return;
      this.removingProjects.add(refs.id);
      this.ctx.invalidate();
      void unregisterProject(refs.roomPath).then(() => {
        this.ctx.announce(tr('Projeto {0} removido do escritório.', [refs.roomName]));
      }).catch((error) => {
        this.removingProjects.delete(refs.id);
        this.ctx.announce(error instanceof Error ? error.message : tr('Não foi possível remover o projeto.'));
      }).finally(() => this.ctx.invalidate());
    }, 'ui-icon-btn--sm ui-room__remove');
    const actions = h('div', { class: 'ui-room__actions' }, task, remove);
    try {
      setStyleVar(head, '--room', roomTheme(g.room.seed).accent);
    } catch {
      // Sem tema: mantém a cor padrão do CSS.
    }
    const agentsEl = h('ul', { class: 'ui-nodes' });
    section = h('section', { class: 'ui-room', role: 'listitem' }, head, actions, agentsEl);
    const accs = new KeyedList<AccountInfo | string>(accsEl, {
      animate: false,
      key: (a) => (typeof a === 'string' ? a : a.id),
      create: () => createAccountChip('sm'),
      update: (chip, a) => (typeof a === 'string' ? updateAccountChip(chip, undefined, a) : updateAccountChip(chip, a)),
    });
    const nodes = new KeyedList<AgentNode>(agentsEl, {
      key: (n) => n.agent.id,
      create: (n) => this.createNode(n),
      update: (el, n) => this.updateNode(el, n),
    });
    this.roomRefs.set(section, { id: g.room.id, roomPath: g.room.path, roomName: g.room.name, head, actions, task, remove, name, count, path, accs, tasks, tasksBar, tasksText, nodes });
    return section;
  }

  private updateRoom(section: HTMLElement, g: RoomGroup): void {
    const r = this.roomRefs.get(section)!;
    const sel = this.ctx.selection();
    r.id = g.room.id;
    r.roomPath = g.room.path;
    r.roomName = g.room.name;
    setText(r.name, g.room.name);
    const present = g.nodes.reduce((n, node) => n + 1 + node.subs.length, 0);
    setText(r.count, String(present));
    setTitle(r.count, plural(present, tr('agente'), tr('agentes')));
    setText(r.path, shortPath(g.room.path));
    setTitle(r.head, tr('{0}\nClique para ver a sala', [g.room.path]));
    setAttr(r.head, 'aria-label', tr('Sala {0}, {1}', [g.room.name, plural(present, tr('agente'), tr('agentes'))]));
    r.accs.sync(g.accounts.map((id) => this.ctx.account(id) ?? id));
    const selected = sel?.type === 'room' && sel.id === g.room.id;
    r.head.classList.toggle('is-selected', selected);
    setAttr(r.head, 'aria-current', selected ? 'true' : null);
    section.classList.toggle('is-empty', present === 0);
    const mockOrReplay = this.ctx.store.mock || this.ctx.store.replaying;
    const canStart = canOpenSpawn(access().spawn, this.ctx.store.mock, this.ctx.store.replaying);
    const canManageProjects = !!access().projects && !mockOrReplay;
    const taskLabel = tr('Nova tarefa: {0}', [g.room.name]);
    setAttr(r.task, 'aria-label', taskLabel);
    setTitle(r.task, canStart ? taskLabel : `${taskLabel}. ${tr('novo agente pelo escritório desligado')}`);
    setAttr(r.task, 'aria-description', canStart ? null : tr('novo agente pelo escritório desligado'));
    r.task.disabled = !canStart;
    setHidden(r.task, mockOrReplay);
    setHidden(r.remove, !g.room.registered || !canManageProjects);
    setAttr(r.remove, 'aria-label', tr('Tirar {0} do escritório', [g.room.name]));
    setTitle(r.remove, tr('Tirar {0} do escritório; a pasta e as sessões continuam no computador.', [g.room.name]));
    setAttr(r.remove, 'aria-description', tr('A pasta e as sessões continuam no computador.'));
    r.remove.disabled = this.removingProjects.has(g.room.id);
    setHidden(r.actions, mockOrReplay);

    const t = g.tasks;
    setHidden(r.tasks, t.total === 0);
    if (t.total > 0) {
      updateProgress(r.tasksBar, t.completed, t.total, t.inProgress);
      setText(r.tasksText, tr('{0}/{1} tarefas', [t.completed, t.total]));
    }
    // Ordem escolhida pelo usuário (arrastando as linhas), guardada no navegador.
    const ordered = orderAgents(g.room.id, g.nodes, (n) => n.agent.sessionId);
    this.shown.set(g.room.id, ordered);
    r.nodes.sync(ordered);
  }

  /** Arrastar o cabeçalho de uma sala reordena as salas da lista. */
  private wireRoomDrag(head: HTMLElement, roomId: string): void {
    head.draggable = true;
    const after = (e: DragEvent) => {
      const rect = head.getBoundingClientRect();
      return e.clientY > rect.top + rect.height / 2;
    };
    const clear = () => {
      for (const el of this.el.querySelectorAll('.ui-room__head.is-drop-before, .ui-room__head.is-drop-after')) el.classList.remove('is-drop-before', 'is-drop-after');
    };
    head.addEventListener('dragstart', (e) => {
      this.draggingRoom = roomId;
      head.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', roomId);
      }
    });
    head.addEventListener('dragend', () => {
      this.draggingRoom = null;
      head.classList.remove('is-dragging');
      clear();
    });
    head.addEventListener('dragover', (e) => {
      const from = this.draggingRoom;
      if (!from || from === roomId) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      clear();
      head.classList.add(after(e) ? 'is-drop-after' : 'is-drop-before');
    });
    head.addEventListener('dragleave', () => head.classList.remove('is-drop-before', 'is-drop-after'));
    head.addEventListener('drop', (e) => {
      const from = this.draggingRoom;
      clear();
      if (!from || from === roomId) return;
      e.preventDefault();
      if (moveRoom(this.shownRooms, from, roomId, after(e))) this.ctx.invalidate();
    });
  }

  /** Arrastar a linha de um agente principal reordena os agentes da mesma sala. */
  private wireDrag(head: HTMLElement): void {
    head.draggable = true;
    const id = () => head.dataset.id ?? '';
    const room = () => head.dataset.room ?? '';
    const after = (e: DragEvent) => {
      const rect = head.getBoundingClientRect();
      return e.clientY > rect.top + rect.height / 2;
    };
    const clear = () => {
      for (const el of this.el.querySelectorAll('.ui-node__head.is-drop-before, .ui-node__head.is-drop-after')) el.classList.remove('is-drop-before', 'is-drop-after');
    };
    head.addEventListener('dragstart', (e) => {
      this.dragging = { id: id(), room: room() };
      head.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', id());
      }
    });
    head.addEventListener('dragend', () => {
      this.dragging = null;
      head.classList.remove('is-dragging');
      clear();
    });
    head.addEventListener('dragover', (e) => {
      const d = this.dragging;
      if (!d || d.room !== room() || d.id === id()) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      clear();
      head.classList.add(after(e) ? 'is-drop-after' : 'is-drop-before');
    });
    head.addEventListener('dragleave', () => head.classList.remove('is-drop-before', 'is-drop-after'));
    head.addEventListener('drop', (e) => {
      const d = this.dragging;
      clear();
      if (!d || d.room !== room() || d.id === id()) return;
      e.preventDefault();
      const shown = this.shown.get(d.room) ?? [];
      if (moveAgent(d.room, shown, (n) => n.agent.id, (n) => n.agent.sessionId, d.id, id(), after(e))) this.ctx.invalidate();
    });
  }

  // ---------------------------------------------------------------- agentes

  private createNode(n: AgentNode): HTMLElement {
    const row = createAgentRow(n.agent, (id) => this.pick(id));
    // Barrinha do contexto ocupado, embaixo do texto do cartão (só principais do Claude Code com a janela conhecida).
    const ctxFill = h('span', { class: 'ui-ctxbar__fill' });
    const ctxBar = h('span', { class: 'ui-ctxbar', hidden: true, attrs: { role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': '100' } }, ctxFill);
    row.querySelector('.ui-agent__main')?.append(ctxBar);
    const subsCaption = h('div', { class: 'ui-subs__caption' });
    const subsList = h('ul', { class: 'ui-subs__list' });
    subsList.id = `ui-team-${n.agent.id}`;
    const subsWrap = h('div', { class: 'ui-subs', hidden: true }, subsCaption, subsList);
    // Botão irmão da linha (não dentro dela: botão dentro de botão não vale), sobre o status à direita: aparece com
    // o mouse em cima (ou foco) e fica aceso enquanto o terminal do agente estiver aberto.
    const term = h('button', { class: 'ui-node__term', type: 'button' });
    term.innerHTML = ICONS.terminal;
    term.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = row.dataset.id;
      if (id) this.ctx.terminals?.toggle(id, term);
    });
    const head = h('div', { class: 'ui-node__head' }, row, term);
    this.wireDrag(head);
    const li = h('li', { class: 'ui-node' }, head, subsWrap);
    const subs = new KeyedList<AgentInfo>(subsList, {
      key: (a) => a.id,
      create: (a) => h('li', { class: 'ui-subs__item' }, createAgentRow(a, (id) => this.pick(id), 'sm')),
      update: (li2, a) => this.updateRow(li2.firstElementChild as HTMLElement, a),
    });
    this.nodeRefs.set(li, { row, head, term, ctxBar, subsWrap, subsCaption, subs });
    return li;
  }

  private updateNode(li: HTMLElement, n: AgentNode): void {
    const r = this.nodeRefs.get(li)!;
    this.updateRow(r.row, n.agent);
    this.updateContextBar(r.ctxBar, n.agent);
    r.head.dataset.id = n.agent.id;
    r.head.dataset.room = n.agent.roomId;
    const router = this.ctx.terminals;
    const a = n.agent;
    const canTerm = !!router?.available && a.status !== 'offline';
    setHidden(r.term, !canTerm);
    if (canTerm && router) {
      const open = router.openAgentId === a.id;
      const live = router.interactive(a.id);
      r.term.classList.toggle('is-on', open);
      r.term.classList.toggle('is-live', live);
      const what = live ? tr('interativo') : tr('ao vivo');
      setTitle(r.term, open ? tr('Fechar o terminal') : tr('Abrir o terminal de {0} ({1})', [a.name, what]));
      setAttr(r.term, 'aria-label', open ? tr('Fechar o terminal de {0}', [a.name]) : tr('Abrir o terminal de {0}', [a.name]));
    }
    const has = n.subs.length > 0;
    setHidden(r.subsWrap, !has);
    if (has) {
      const shown = n.subs.length;
      const count = shown === n.subTotal ? plural(n.subTotal, tr('subagente'), tr('subagentes')) : `${shown} de ${plural(n.subTotal, tr('subagente'), tr('subagentes'))}`;
      const commands = n.subs.filter((sub) => visibleShells(sub, this.ctx.now()).length > 0).length;
      const working = n.subs.filter((sub) => sub.status === 'working' && !visibleShells(sub, this.ctx.now()).length).length;
      const waiting = n.subs.filter((sub) => sub.status === 'waiting' || !!sub.permission || !!sub.pendingQuestions?.length).length;
      const summary = [count, working ? `${working} trabalhando` : '', commands ? `${commands} em comando` : '', waiting ? `${waiting} precisa${waiting > 1 ? 'm' : ''} de você` : ''].filter(Boolean).join(' · ');
      setText(r.subsCaption, summary);
    }
    r.subs.sync(n.subs);
  }

  private updateContextBar(bar: HTMLElement, a: AgentInfo): void {
    const v = contextView(a, this.ctx.prefs.contextUsage);
    const show = v?.pct !== undefined;
    setHidden(bar, !show);
    if (!v || v.pct === undefined) return;
    setStyleVar(bar, '--pct', String(v.pct));
    bar.classList.toggle('is-ok', v.level === 'ok');
    bar.classList.toggle('is-warn', v.level === 'warn');
    bar.classList.toggle('is-crit', v.level === 'crit');
    const label = tr('Contexto: {0}', [v.text]);
    setTitle(bar, label);
    setAttr(bar, 'aria-label', label);
    setAttr(bar, 'aria-valuenow', String(v.pct));
  }

  private updateRow(row: HTMLElement, a: AgentInfo): void {
    const sel = this.ctx.selection();
    updateAgentRow(row, a, this.ctx.account(a.account), sel?.type === 'agent' && sel.id === a.id, this.ctx.now(), this.ctx.store.snapshot?.agents);
  }

  private pick(id: string): void {
    this.ctx.select({ type: 'agent', id }, { focus: true });
    // Com um terminal aberto, clicar noutro agente troca o terminal para o dele.
    const t = this.ctx.terminals;
    if (t && t.openAgentId !== null && t.openAgentId !== id && this.ctx.agent(id)) t.open(id);
    if (this.ctx.isNarrow()) this.ctx.togglePanel('sidebar', false);
  }
}
