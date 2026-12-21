// PC판 백엔드: 폰 앱의 ChatScreen이 하던 일(방 열기, 보내기, 저장, 요약)을 화면 없이 한다.
// 화면(renderer)은 여기에 요청을 보내고 이벤트를 받아 그리기만 한다. Electron에 기대지 않아서 Node만으로도 시험할 수 있다.
import { readFileSync, statSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import './commands';
import promptsPc from '../../config/prompts.md';
import toolsPc from '../../config/tools.md';
import settingsPc from '../../config/settings.md';
import { runTurn, summarizeHistory, historyKeep, summarizeAt } from '../../../src/agent/loop';
import { sensorCatalog } from '../../../src/agent/capabilities';
import { attachmentSummary, MAX_ATTACHMENTS, type Attachment } from '../../../src/attach/attachments';
import { CONFIG_FILES, checkConfig, configText, isConfigOverridden, loadConfigOverrides, setConfigOverride, setPlatformDefaults, type ConfigFile } from '../../../src/config/config';
import type { ChatMessage } from '../../../src/engine/types';
import { L } from '../../../src/i18n';
import { addNote, deleteNote, getMemory, loadMemory, resetMemory, setNoteType, setProfile, updateNote, type ProfileKey } from '../../../src/memory/memory';
import { listCommands, toolName } from '../../../src/registry/registry';
import { loadSensorPolicy } from '../../../src/registry/sensorPolicy';
import { ALIAS_RE, BUILTIN_TOOLS, DESCRIPTION_MAX, getApiKey, getOverride, isToolEnabled, loadApiKeys, loadToolConfig, resetTool, setApiKey, setToolOverride } from '../../../src/registry/toolConfig';
import type { Card, CommandContext, ConfirmDetail } from '../../../src/registry/types';
import { getLang, getLangPref, loadLang, setLangPref, type LangPref } from '../../../src/settings/language';
import { getUnitPrefs, loadUnits, setUnitPrefs, type UnitPrefs } from '../../../src/settings/units';
import { defaultTitle, deleteChat, draftChat, getChat, lastTalkedChat, listChats, removeEmptyChats, saveDraft, setChatSummary, titleFrom, updateChat, type Chat } from '../../../src/store/chats';
import { clearConversation, kvGet, kvSet, listEgress, loadMessages, saveMessage } from '../../../src/store/db';
import { cancelAllWatches, cancelWatch, listWatches, onWatchFired, onWatchesChange } from '../../../src/watch/watches';
import type { ServerEngine } from './engine';
import { cancelDownload, deleteModelFiles, downloadModelFile, downloadVisionFile, findModel, hasModel, hasVision, modelFile, modelList, visionFile } from './models';

export type Item =
  | { key: string; kind: 'user' | 'assistant' | 'note' | 'system'; text: string }
  | { key: string; kind: 'card'; card: Card };

export type BackendEvent =
  | { type: 'reasoning'; round: number; text: string }
  | { type: 'content'; text: string }
  | { type: 'reset' }
  | { type: 'item'; chat: string; item: Item }
  | { type: 'tool'; round: number; name: string; state: 'running' | 'ok' | 'fail' }
  | { type: 'status'; text: string }
  | { type: 'busy'; busy: boolean }
  | { type: 'chat'; chat: Chat; draft: boolean }
  | { type: 'chats'; chats: Chat[] }
  | { type: 'watches'; watches: ReturnType<typeof listWatches> }
  | { type: 'fired'; title: string; body: string }
  | { type: 'model'; model: ModelState }
  | { type: 'download'; key: string; got: number; total: number; done?: boolean; error?: string }
  | { type: 'lang'; lang: string };

export interface ModelState {
  id: string | null;
  loaded: boolean;
  loading: boolean;
  vision: boolean;
  error?: string;
}

export interface Host {
  send(ev: BackendEvent): void;
  confirm(question: string, detail?: ConfirmDetail): Promise<boolean>;
}

const ACTIVE_CHAT_KEY = 'chat.active';
const MODEL_KEY = 'model.selected';
const TEXT_LIMIT = 3000; // 텍스트 파일은 앞 3000자만 메시지에 넣는다(폰과 같음)
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp']);
const TEXT_EXT = new Set(['.txt', '.md', '.csv', '.tsv', '.json', '.xml', '.yaml', '.yml', '.log', '.ini', '.html', '.css', '.js', '.ts', '.tsx', '.jsx', '.py', '.java', '.kt', '.c', '.cpp', '.h', '.cs', '.go', '.rs', '.rb', '.php', '.sh', '.ps1', '.sql', '.toml']);

let keySeq = 0;
const nextKey = () => `k${Date.now().toString(36)}_${keySeq++}`;

// 카드의 그림 파일(file://)은 화면에서 바로 못 여니 데이터 주소로 바꿔서 보낸다
function cardForView(card: Card): Card {
  if (!card.image || !card.image.startsWith('file:')) return card;
  try {
    const p = fileURLToPath(card.image);
    const mime = extname(p).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg';
    return { ...card, image: `data:${mime};base64,${readFileSync(p).toString('base64')}` };
  } catch {
    return { ...card, image: undefined };
  }
}

export class Backend {
  private chat: Chat | null = null;
  private draftId: string | null = null; // 아직 저장 안 한 새 채팅(첫 메시지 때 저장)
  private items: Item[] = [];
  private history: ChatMessage[] = [];
  private turnRows: number[] = [];
  private busy = false;
  private model: ModelState = { id: null, loaded: false, loading: false, vision: false };

  constructor(private host: Host, private engine: ServerEngine) {}

  // ---------- 시작 ----------
  async init() {
    setPlatformDefaults({ prompts: promptsPc, tools: toolsPc, settings: settingsPc });
    await loadSensorPolicy();
    await loadConfigOverrides();
    await loadToolConfig();
    await loadApiKeys();
    await loadUnits();
    await loadLang();
    await loadMemory();
    onWatchesChange((w) => this.host.send({ type: 'watches', watches: w }));
    // 걸어 둔 알림이 울리면 대화에 남기고 알림을 띄운다
    onWatchFired((w) => {
      const text = `${w.icon} ${w.message}`;
      this.host.send({ type: 'fired', title: 'MyMyAI', body: text });
      void (async () => {
        await this.keepDraft();
        const cid = this.chat?.id ?? 'main';
        this.push({ key: nextKey(), kind: 'assistant', text }, cid);
        await saveMessage({ conversation: cid, role: 'assistant', content: text });
        await this.sendChats();
      })();
    });
    await removeEmptyChats();
    const list = await listChats();
    const talked = await lastTalkedChat();
    const last = await kvGet(ACTIVE_CHAT_KEY);
    const start = talked ?? list.find((c) => c.id === last) ?? list[0];
    if (start) await this.open(start);
    else await this.openDraft();
    return this.state();
  }

  async state() {
    return {
      lang: getLang(),
      chat: this.chat,
      draft: this.chat?.id === this.draftId,
      items: this.items,
      chats: await listChats(),
      busy: this.busy,
      watches: listWatches(),
      model: this.model,
      maxAttachments: MAX_ATTACHMENTS,
    };
  }

  private push(item: Item, chatId = this.chat?.id ?? '') {
    const view = item.kind === 'card' ? { ...item, card: cardForView(item.card) } : item;
    if (chatId === this.chat?.id) this.items.push(view);
    this.host.send({ type: 'item', chat: chatId, item: view });
  }
  private async sendChats() {
    this.host.send({ type: 'chats', chats: await listChats() });
  }
  private sendChat() {
    if (this.chat) this.host.send({ type: 'chat', chat: this.chat, draft: this.chat.id === this.draftId });
  }
  private setBusy(b: boolean) {
    this.busy = b;
    this.host.send({ type: 'busy', busy: b });
  }

  // ---------- 채팅방 ----------
  private async open(c: Chat) {
    if (this.draftId !== c.id) this.draftId = null; // 저장 안 한 새 채팅을 떠나면 버린다
    this.chat = c;
    void kvSet(ACTIVE_CHAT_KEY, c.id);
    const rows = await loadMessages(c.id);
    const items: Item[] = [];
    const hist: ChatMessage[] = [];
    const rowsOfTurns: number[] = [];
    let pendingUser: ChatMessage | null = null;
    for (const r of rows) {
      if (r.card) items.push({ key: `c${r.id}`, kind: 'card', card: cardForView(JSON.parse(r.card)) });
      if (r.content) items.push({ key: `r${r.id}`, kind: r.role, text: r.content });
      // 모델에게 넘길 기록: 도구 호출까지 저장된 답만 질문과 짝지어 넘긴다(폰과 같음)
      if (r.role === 'user') pendingUser = { role: 'user', content: r.content };
      else if (r.role === 'assistant' && r.content) {
        if (pendingUser && r.tools !== null && r.id > (c.summary_until ?? 0)) {
          let tools: ChatMessage[] = [];
          try {
            tools = JSON.parse(r.tools);
          } catch {
            tools = [];
          }
          hist.push(pendingUser, ...tools, { role: 'assistant', content: r.content });
          rowsOfTurns.push(r.id);
        }
        pendingUser = null;
      }
    }
    this.items = items;
    this.history = hist;
    this.turnRows = rowsOfTurns;
  }
  private async openDraft() {
    const c = draftChat();
    this.draftId = c.id;
    await this.open(c);
  }
  private async keepDraft() {
    const c = this.chat;
    if (!c || this.draftId !== c.id) return;
    this.draftId = null;
    await saveDraft(c);
  }

  async newChat() {
    if (this.busy) return this.state();
    if (!(this.items.length === 0 && this.chat)) await this.openDraft();
    return this.state();
  }
  async selectChat(id: string) {
    if (this.busy || id === this.chat?.id) return this.state();
    const c = await getChat(id);
    if (c) await this.open(c);
    return this.state();
  }
  async updateChatSettings(id: string, title: string, instructions: string) {
    if (id === this.draftId && this.chat?.id === id) {
      // 아직 저장 안 한 새 채팅이면 화면에만 반영해 두고, 첫 메시지 때 같이 저장한다
      this.chat = { ...this.chat, title: title.trim() || defaultTitle(), instructions: instructions.trim() };
    } else {
      await updateChat(id, { title, instructions });
      const c = await getChat(id);
      if (c && c.id === this.chat?.id) this.chat = c;
    }
    return this.state();
  }
  async clearChat(id: string) {
    if (this.busy) return this.state();
    await clearConversation(id);
    await setChatSummary(id, '', 0);
    if (id === this.chat?.id) {
      this.history = [];
      this.turnRows = [];
      this.items = [];
      this.chat = { ...this.chat, summary: '', summary_until: 0 };
    }
    return this.state();
  }
  async clearSummary(id: string) {
    const c0 = await getChat(id);
    if (c0) await setChatSummary(id, '', c0.summary_until ?? 0); // 이미 요약에 들어간 옛 대화는 다시 넣지 않는다
    const c = await getChat(id);
    if (c && c.id === this.chat?.id) this.chat = c;
    return this.state();
  }
  // 방과 대화 내용을 지운다(화면에서 확인을 받고 부른다). 지금 방을 지우면 새 채팅으로 간다
  async removeChat(id: string) {
    if (this.busy) return this.state();
    if (id !== this.draftId) await deleteChat(id);
    if (id === this.chat?.id) await this.openDraft();
    return this.state();
  }

  // ---------- 첨부 ----------
  describeFiles(paths: string[]): Attachment[] {
    const out: Attachment[] = [];
    for (const p of paths.slice(0, MAX_ATTACHMENTS)) {
      try {
        const ext = extname(p).toLowerCase();
        const size = statSync(p).size;
        const base = { id: nextKey(), uri: pathToFileURL(p).href, name: basename(p), size };
        if (IMAGE_EXT.has(ext)) out.push({ ...base, kind: 'image', mime: `image/${ext.slice(1).replace('jpg', 'jpeg')}` });
        else if (TEXT_EXT.has(ext) && size < 5 * 1024 * 1024) {
          const text = readFileSync(p, 'utf8');
          out.push({ ...base, kind: 'file', mime: 'text/plain', text: text.slice(0, TEXT_LIMIT), truncated: text.length > TEXT_LIMIT });
        } else out.push({ ...base, kind: 'file', mime: ext.slice(1) || undefined, text: null });
      } catch {
        // 못 읽는 파일은 건너뛴다
      }
    }
    return out;
  }

  // ---------- 보내기 ----------
  async send(raw: string, files: Attachment[] = []) {
    const text = raw.trim();
    if ((!text && !files.length) || this.busy) return;
    if (!this.engine.isLoaded()) {
      this.push({ key: nextKey(), kind: 'system', text: L('모델이 아직 준비되지 않았어요. 설정 > 모델에서 받아 주세요.', 'The model is not ready yet. Download it in Settings > Model.') });
      return;
    }
    this.setBusy(true);
    const first = this.items.length === 0;
    const stored = [text, attachmentSummary(files)].filter(Boolean).join('\n');
    this.push({ key: nextKey(), kind: 'user', text: stored });
    await this.keepDraft(); // 새 채팅은 첫 메시지를 보낼 때 저장한다
    const cid = this.chat?.id ?? 'main';
    await saveMessage({ conversation: cid, role: 'user', content: stored });
    // 첫 메시지로 방 이름을 정한다(이름을 직접 바꾸지 않았을 때만)
    if (this.chat && this.chat.title === defaultTitle() && first) {
      const title = titleFrom(text || attachmentSummary(files));
      await updateChat(cid, { title });
      this.chat = { ...this.chat, title };
    }
    this.sendChat();
    void this.sendChats();

    const ctx: CommandContext = {
      openLiveView: () => {},
      confirm: (q, d) => this.host.confirm(q, d),
    };
    try {
      const result = await runTurn(
        this.engine,
        this.history,
        text,
        ctx,
        {
          onReasoning: (round, t) => this.host.send({ type: 'reasoning', round, text: t }),
          onContent: (t) => this.host.send({ type: 'content', text: t }),
          onResetStream: () => this.host.send({ type: 'reset' }),
          onToolStart: (round, name) => this.host.send({ type: 'tool', round, name, state: 'running' }),
          onToolEnd: (round, name, ok) => this.host.send({ type: 'tool', round, name, state: ok ? 'ok' : 'fail' }),
          onCard: (card) => {
            this.push({ key: nextKey(), kind: 'card', card }, cid);
            void saveMessage({ conversation: cid, role: 'assistant', content: '', card });
          },
        },
        files,
        this.chat?.instructions ?? '',
        this.chat?.summary ?? '',
      );
      const answer = result.text || L('(답변이 비어 있어요)', '(The reply was empty)');
      this.push({ key: nextKey(), kind: 'assistant', text: answer }, cid);
      for (const f of result.footnotes) {
        this.push({ key: nextKey(), kind: 'note', text: f }, cid);
        void saveMessage({ conversation: cid, role: 'note', content: f });
      }
      this.history.push({ role: 'user', content: stored }, ...result.toolMessages, { role: 'assistant', content: answer });
      const rowId = await saveMessage({ conversation: cid, role: 'assistant', content: answer, engine: this.engine.id, tools: result.toolMessages });
      this.turnRows.push(rowId);
      void this.sendChats();
      await this.maybeSummarize(cid);
    } catch (e) {
      this.push({ key: nextKey(), kind: 'system', text: L(`오류: ${e instanceof Error ? e.message : String(e)}`, `Error: ${e instanceof Error ? e.message : String(e)}`) });
    } finally {
      this.host.send({ type: 'reset' });
      this.host.send({ type: 'status', text: '' });
      this.setBusy(false);
    }
  }
  async stop() {
    await this.engine.stop();
  }

  // 세션 메모리: 기록이 길어지면 오래된 턴을 요약해 방의 요약에 합치고 기록에서 뺀다(폰과 같음)
  private async maybeSummarize(cid: string) {
    const h = this.history;
    if (h.length <= summarizeAt() || this.chat?.id !== cid) return;
    const starts = h.map((m, i) => (m.role === 'user' ? i : -1)).filter((i) => i >= 0);
    if (starts.length !== this.turnRows.length || starts.length < 2) return;
    let drop = 0;
    while (drop < starts.length - 1 && h.length - starts[drop] > historyKeep()) drop++;
    if (drop === 0) return;
    const cut = starts[drop];
    this.host.send({ type: 'status', text: L('지난 대화를 요약해서 기억하는 중…', 'Summarizing earlier messages…') });
    const next = await summarizeHistory(this.engine, this.chat?.summary ?? '', h.slice(0, cut));
    if (!next || this.chat?.id !== cid) return;
    const until = this.turnRows[drop - 1];
    await setChatSummary(cid, next, until);
    this.chat = { ...this.chat, summary: next, summary_until: until };
    this.history = h.slice(cut);
    this.turnRows = this.turnRows.slice(drop);
    this.sendChat();
  }

  // ---------- 알림 ----------
  cancelWatch(id: string) {
    cancelWatch(id);
  }

  // ---------- 모델 ----------
  private setModel(patch: Partial<ModelState>) {
    this.model = { ...this.model, ...patch };
    this.host.send({ type: 'model', model: this.model });
  }
  async models() {
    return { ...(await modelList()), selected: (await kvGet(MODEL_KEY)) ?? null, state: this.model };
  }
  // 시작할 때: 고른 모델(없으면 받아 둔 것 중 하나)을 올린다
  async autoLoad() {
    const saved = await kvGet(MODEL_KEY);
    const list = await modelList();
    const pick = list.models.find((m) => m.id === saved && m.downloaded) ?? list.models.find((m) => m.downloaded);
    if (pick) await this.loadModel(pick.id);
    return this.model;
  }
  async loadModel(id: string) {
    const m = findModel(id);
    if (!m || !hasModel(m) || this.busy || this.model.loading) return this.model;
    this.setModel({ id, loading: true, loaded: false, vision: false, error: undefined });
    try {
      await this.engine.load(modelFile(m));
      let vision = false;
      if (hasVision(m)) vision = await this.engine.loadVision(visionFile(m));
      await kvSet(MODEL_KEY, id);
      this.setModel({ loading: false, loaded: this.engine.isLoaded(), vision });
    } catch (e) {
      this.setModel({ loading: false, loaded: false, error: e instanceof Error ? e.message : String(e) });
    }
    return this.model;
  }
  // 모델이나 이미지 이해 파일을 받는다(허용 주소: huggingface.co, 송신 기록에 남음)
  async download(id: string, what: 'model' | 'vision') {
    const m = findModel(id);
    if (!m) return;
    const key = what === 'vision' ? `${id}:vision` : id;
    const onProgress = (got: number, total: number) => this.host.send({ type: 'download', key, got, total });
    try {
      if (what === 'vision') await downloadVisionFile(m, onProgress);
      else await downloadModelFile(m, onProgress);
      this.host.send({ type: 'download', key, got: 1, total: 1, done: true });
      // 처음 받은 모델이면 바로 올린다. 지금 쓰는 모델의 이미지 이해 파일이면 다시 올려서 붙인다
      if (what === 'model' && !this.model.loaded) await this.loadModel(id);
      if (what === 'vision' && this.model.id === id && this.model.loaded && !this.busy) await this.loadModel(id);
    } catch (e) {
      const aborted = e instanceof Error && e.name === 'AbortError';
      this.host.send({ type: 'download', key, got: 0, total: 0, done: true, error: aborted ? L('받기를 멈췄어요. 다시 누르면 이어서 받아요.', 'Download paused. Press again to resume.') : e instanceof Error ? e.message : String(e) });
    }
  }
  cancelDownload(key: string) {
    cancelDownload(key);
  }
  async deleteModel(id: string, visionOnly: boolean) {
    const m = findModel(id);
    if (!m || this.busy) return;
    if (this.model.id === id) {
      await this.engine.unload();
      this.setModel({ loaded: false, vision: false, id: visionOnly ? id : null });
    }
    deleteModelFiles(m, visionOnly);
    if (visionOnly && hasModel(m)) await this.loadModel(id);
  }

  // ---------- 메모리 ----------
  memory() {
    return getMemory();
  }
  async memorySetProfile(key: ProfileKey, value: string) {
    await setProfile(key, value);
    return getMemory();
  }
  async memoryAdd(text: string, type: 'rule' | 'fact') {
    await addNote(text, 'user', type);
    return getMemory();
  }
  async memoryUpdate(id: string, text: string) {
    await updateNote(id, text);
    return getMemory();
  }
  async memorySetType(id: string, type: 'rule' | 'fact') {
    await setNoteType(id, type);
    return getMemory();
  }
  async memoryDelete(id: string) {
    await deleteNote(id);
    return getMemory();
  }
  async memoryReset(keepNotes: boolean) {
    await resetMemory(keepNotes);
    return getMemory();
  }

  // ---------- 도구 / API 도구 ----------
  tools() {
    return listCommands()
      .filter((c) => !c.hidden && !BUILTIN_TOOLS.has(c.name))
      .map((c) => {
        const o = getOverride(c.name);
        return {
          id: c.name,
          name: toolName(c.name),
          description: o.description || c.description,
          defaultDescription: c.description,
          changed: Object.keys(o).length > 0,
          enabled: isToolEnabled(c.name),
          api: c.api
            ? { provider: c.api.provider, host: c.api.host, sends: L(c.api.sends[0], c.api.sends[1]), keyRequired: c.api.keyRequired, keyHint: c.api.keyHint ? L(c.api.keyHint[0], c.api.keyHint[1]) : '', terms: c.api.terms ? L(c.api.terms[0], c.api.terms[1]) : '', paid: !!c.api.paid, hasKey: !!getApiKey(c.name) }
            : null,
        };
      });
  }
  async toolSet(id: string, patch: { enabled?: boolean; alias?: string; description?: string }) {
    const clean: { enabled?: boolean; alias?: string; description?: string } = {};
    if (patch.enabled !== undefined) clean.enabled = patch.enabled;
    if (patch.alias !== undefined) {
      const a = patch.alias.trim();
      if (a && a !== id) {
        if (!ALIAS_RE.test(a)) return { error: L('호출 이름은 영문으로 시작하고 영문·숫자·_만 쓸 수 있어요.', 'The call name must start with a letter and use only letters, digits and _.') };
        if (listCommands().some((c) => c.name !== id && (c.name === a || getOverride(c.name).alias === a))) return { error: L('다른 도구가 쓰는 이름이에요.', 'Another tool already uses that name.') };
        clean.alias = a;
      } else clean.alias = undefined;
    }
    if (patch.description !== undefined) {
      const d = patch.description.trim().slice(0, DESCRIPTION_MAX);
      const cmd = listCommands().find((c) => c.name === id);
      clean.description = d && d !== cmd?.description ? d : undefined;
    }
    await setToolOverride(id, clean);
    return { tools: this.tools() };
  }
  async toolReset(id: string) {
    await resetTool(id);
    return { tools: this.tools() };
  }
  // 키는 이 PC의 앱 데이터에만 저장한다. 화면으로 다시 보내지 않는다(있는지만 알려 줌)
  async toolSetKey(id: string, key: string) {
    await setApiKey(id, key);
    return { tools: this.tools() };
  }

  // ---------- 설정 ----------
  settings() {
    return { lang: getLang(), langPref: getLangPref(), units: getUnitPrefs(), sensors: sensorCatalog().length };
  }
  async setLang(p: LangPref) {
    await setLangPref(p);
    this.host.send({ type: 'lang', lang: getLang() });
    return this.settings();
  }
  async setUnits(patch: Partial<UnitPrefs>) {
    await setUnitPrefs(patch);
    return this.settings();
  }
  configFiles() {
    return CONFIG_FILES.map((f) => ({ file: f, imported: isConfigOverridden(f) }));
  }
  // 내보내는 파일에는 PC판에서 바꾼 덩어리도 뒤에 붙인다(같은 이름은 뒤의 것이 이긴다). 그래야 그대로 다시 가져와도 PC용 문구가 남는다
  configExport(file: ConfigFile) {
    const pc = ({ prompts: promptsPc, tools: toolsPc, settings: settingsPc } as Partial<Record<ConfigFile, string>>)[file];
    if (isConfigOverridden(file) || !pc) return configText(file);
    const from = pc.search(/^## /m);
    return `${configText(file).trimEnd()}\n\n<!-- ===================== PC판에서 바꾼 것(같은 이름은 아래 것이 쓰인다) ===================== -->\n\n${from < 0 ? '' : pc.slice(from)}`;
  }
  // 가져온 md는 이 PC의 앱 데이터에만 저장되고, 덩어리 단위로 기본값을 덮는다
  async configImport(file: ConfigFile, text: string) {
    const why = checkConfig(file, text);
    if (why) return { error: why };
    await setConfigOverride(file, text);
    return { files: this.configFiles() };
  }
  async configReset(file: ConfigFile) {
    await setConfigOverride(file, null);
    return { files: this.configFiles() };
  }
  egress() {
    return listEgress(200);
  }

  async shutdown() {
    cancelAllWatches();
    await this.engine.unload();
  }
}
