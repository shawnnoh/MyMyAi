import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Ask, call, Drawing, L, Modal, setUiLang, sizeText, useLang } from './ui';
import { ModelSetup, Settings, type SettingsTab } from './settings';

// PC판 화면. 폰의 채팅 화면과 같은 구성: 왼쪽 채팅 목록, 가운데 대화, 위 오른쪽 새 채팅·종료.
type Item =
  | { key: string; kind: 'user' | 'assistant' | 'note' | 'system'; text: string }
  | { key: string; kind: 'card'; card: { title: string; lines: string[]; note?: string; image?: string; drawing?: any } };
interface Chat { id: string; title: string; instructions: string; summary: string; summary_until: number }
interface Watch { id: string; icon: string; label: string; status?: string; dueAt?: number }
interface ModelState { id: string | null; loaded: boolean; loading: boolean; vision: boolean; error?: string }
interface FileChip { name: string; kind: 'image' | 'file'; size?: number; path: string }
interface Step { key: string; kind: 'think' | 'tool'; round: number; text?: string; name?: string; state?: 'running' | 'ok' | 'fail' }
interface ApiAsk { id: number; question: string; detail?: { tool: string; provider: string; host: string; payload: [string, string][]; sends: string; paid?: boolean; terms?: string } }

const PAYLOAD_LABEL = (k: string) => ({ query: L('검색어', 'Query'), prompt: L('그림 설명', 'Prompt'), size: L('크기', 'Size'), edit: L('사진 고치기', 'Edit photo'), name: L('이름', 'Name') })[k] ?? k;

function App() {
  useLang();
  const [ready, setReady] = useState(false);
  const [chat, setChat] = useState<Chat | null>(null);
  const [draft, setDraft] = useState(false);
  const [chats, setChats] = useState<Chat[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [streaming, setStreaming] = useState('');
  const [steps, setSteps] = useState<Step[]>([]);
  const [status, setStatus] = useState('');
  const [watches, setWatches] = useState<Watch[]>([]);
  const [model, setModel] = useState<ModelState>({ id: null, loaded: false, loading: false, vision: false });
  const [input, setInput] = useState('');
  const [files, setFiles] = useState<FileChip[]>([]);
  const [maxFiles, setMaxFiles] = useState(4);
  const [settings, setSettings] = useState<SettingsTab | null>(null);
  const [editing, setEditing] = useState<Chat | null>(null);
  const [ask, setAsk] = useState<{ title: string; text: string; yes: string; run: () => void } | null>(null);
  const [apiAsk, setApiAsk] = useState<ApiAsk | null>(null);
  const [, tick] = useState(0);
  const chatId = useRef('');
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const apply = useCallback((st: any) => {
    setUiLang(st.lang);
    setChat(st.chat);
    chatId.current = st.chat?.id ?? '';
    setDraft(st.draft);
    setChats(st.chats);
    setItems(st.items);
    setBusy(st.busy);
    setWatches(st.watches);
    setModel(st.model);
    setMaxFiles(st.maxAttachments ?? 4);
    stick.current = true;
  }, []);

  useEffect(() => {
    void call('state').then((st) => {
      apply(st);
      setReady(true);
    });
    const offEv = window.mymy.on('ev', (ev: any) => {
      switch (ev.type) {
        case 'reasoning':
          setSteps((prev) => {
            const i = prev.findIndex((s) => s.kind === 'think' && s.round === ev.round);
            if (i < 0) return [...prev, { key: `t${ev.round}`, kind: 'think', round: ev.round, text: ev.text }];
            const next = prev.slice();
            next[i] = { ...prev[i], text: ev.text };
            return next;
          });
          break;
        case 'content': setStreaming(ev.text); break;
        case 'reset': setStreaming(''); break;
        case 'item': if (ev.chat === chatId.current) setItems((p) => [...p, ev.item]); break;
        case 'tool':
          setSteps((prev) =>
            ev.state === 'running'
              ? [...prev, { key: `x${ev.round}_${prev.length}`, kind: 'tool', round: ev.round, name: ev.name, state: 'running' }]
              : prev.map((s) => (s.kind === 'tool' && s.round === ev.round && s.name === ev.name && s.state === 'running' ? { ...s, state: ev.state } : s)),
          );
          break;
        case 'status': setStatus(ev.text); break;
        case 'busy':
          setBusy(ev.busy);
          if (!ev.busy) {
            setSteps([]);
            setStreaming('');
          }
          break;
        case 'chat': setChat(ev.chat); setDraft(ev.draft); break;
        case 'chats': setChats(ev.chats); break;
        case 'watches': setWatches(ev.watches); break;
        case 'model': setModel(ev.model); break;
        case 'lang': setUiLang(ev.lang); break;
      }
    });
    const offConfirm = window.mymy.on('confirm', (a: ApiAsk) => setApiAsk(a));
    const t = setInterval(() => tick((n) => n + 1), 1000); // 타이머 남은 시간 표시
    return () => {
      offEv();
      offConfirm();
      clearInterval(t);
    };
  }, [apply]);

  // 새 글이 오면 맨 아래로(사용자가 위로 올려 보고 있으면 그대로 둔다)
  useEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [items, streaming, steps, status]);

  const send = async () => {
    const text = input.trim();
    if ((!text && !files.length) || busy) return;
    const paths = files.map((f) => f.path);
    setInput('');
    setFiles([]);
    stick.current = true;
    await call('send', text, paths);
    inputRef.current?.focus();
  };
  const addFiles = (more: FileChip[]) => setFiles((p) => [...p, ...more].slice(0, maxFiles));
  const pick = async () => addFiles(await call('pickFiles'));
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    const paths = [...e.dataTransfer.files].map((f) => window.mymy.pathOf(f)).filter(Boolean);
    if (paths.length) addFiles(await call('describeFiles', paths));
  };
  const endChat = () => {
    if (!chat || busy || draft) return;
    setAsk({
      title: L('대화 종료', 'End chat'),
      text: L(`"${chat.title}" 방과 대화 내용을 모두 지울까요? 되돌릴 수 없어요.`, `Delete "${chat.title}" and all its messages? This cannot be undone.`),
      yes: L('종료하고 삭제', 'End and delete'),
      run: () => void call('removeChat', chat.id).then(apply),
    });
  };
  const answerApi = (ok: boolean) => {
    if (apiAsk) void call('confirmAnswer', apiAsk.id, ok);
    setApiAsk(null);
  };

  if (!ready) return <div className="center sub">MyMyAI…</div>;
  const needModel = !model.loaded && !model.loading;

  return (
    <div className="app" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <aside className="side">
        <div className="brand">
          <div className="brand-name">{L('마이마이AI', 'MyMyAI')}</div>
          <div className="brand-slogan">Free AI in my pocket</div>
        </div>
        <button className="new" disabled={busy} onClick={() => void call('newChat').then(apply)}>＋ {L('새 채팅', 'New chat')}</button>
        <div className="chat-list">
          {chats.map((c) => (
            <div key={c.id} className={`chat-row${c.id === chat?.id ? ' on' : ''}`}>
              <button className="chat-title" disabled={busy} onClick={() => void call('selectChat', c.id).then(apply)} title={c.title}>{c.title}</button>
              <button className="icon small" onClick={() => setEditing(c)} aria-label={L('방 설정', 'Chat settings')}>⋯</button>
            </div>
          ))}
          {!chats.length ? <div className="sub pad">{L('아직 저장된 대화가 없어요.', 'No saved chats yet.')}</div> : null}
        </div>
        <nav className="menu">
          <button onClick={() => setSettings('model')}>{L('모델', 'Model')}</button>
          <button onClick={() => setSettings('tools')}>{L('도구', 'Tools')}</button>
          <button onClick={() => setSettings('api')}>{L('API 도구', 'API tools')}</button>
          <button onClick={() => setSettings('memory')}>{L('메모리', 'Memory')}</button>
          <button onClick={() => setSettings('general')}>{L('기본', 'General')}</button>
          <button onClick={() => setSettings('egress')}>{L('송신 기록', 'Sent log')}</button>
        </nav>
      </aside>

      <main className="main">
        <header className="head">
          <button className="title" onClick={() => chat && setEditing(chat)} title={L('방 설정', 'Chat settings')}>{chat?.title ?? ''}</button>
          <div className="head-right">
            <span className={`dot ${model.loaded ? 'ok' : model.loading ? 'wait' : 'off'}`} title={model.loaded ? L('모델 준비됨', 'Model ready') : model.loading ? L('모델 올리는 중', 'Loading model') : L('모델 없음', 'No model')} />
            <button className="icon" disabled={busy} onClick={() => void call('newChat').then(apply)} aria-label={L('새 채팅', 'New chat')}>＋</button>
            <button className="end" disabled={busy || draft} onClick={endChat}>{L('종료', 'End')}</button>
          </div>
        </header>

        {watches.length ? (
          <div className="watchbar">
            {watches.map((w) => (
              <span key={w.id} className="watch">
                {w.icon} {w.label}
                {w.dueAt ? ` · ${Math.max(0, Math.ceil((w.dueAt - Date.now()) / 1000))}s` : w.status ? ` · ${w.status}` : ''}
                <button className="icon small" onClick={() => void call('cancelWatch', w.id)} aria-label={L('알림 취소', 'Cancel alert')}>✕</button>
              </span>
            ))}
          </div>
        ) : null}

        <div className="list" ref={listRef} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
          {needModel ? <ModelSetup error={model.error} /> : null}
          {!needModel && !items.length && !busy ? (
            <div className="empty">
              <div className="empty-title">{L('무엇을 도와드릴까요?', 'How can I help?')}</div>
              <div className="sub">{L('이 대화는 이 PC 안에서만 처리돼요. 첫 메시지를 보내면 저장돼요.', 'This chat is processed only on this PC. It is saved when you send the first message.')}</div>
            </div>
          ) : null}
          {items.map((it) =>
            it.kind === 'card' ? (
              <div key={it.key} className="card">
                <div className="card-title">{it.card.title}</div>
                {it.card.lines.map((l, i) => <div key={i} className="card-line">{l}</div>)}
                {it.card.drawing ? <Drawing drawing={it.card.drawing} /> : null}
                {it.card.image ? <img className="card-image" src={it.card.image} alt={it.card.title} /> : null}
                {it.card.note ? <div className="card-note">{it.card.note}</div> : null}
              </div>
            ) : (
              <div key={it.key} className={`msg ${it.kind}`}><div className="bubble pre">{it.text}</div></div>
            ),
          )}
          {steps.length || status ? (
            <div className="steps">
              {steps.map((s) =>
                s.kind === 'think' ? (
                  <details key={s.key} className="think"><summary>{L('생각하는 중…', 'Thinking…')}</summary><div className="pre">{s.text}</div></details>
                ) : (
                  <div key={s.key} className={`tool ${s.state}`}>{s.state === 'running' ? '⏳' : s.state === 'ok' ? '✓' : '✕'} {s.name}</div>
                ),
              )}
              {status ? <div className="tool running">⏳ {status}</div> : null}
            </div>
          ) : null}
          {streaming ? <div className="msg assistant"><div className="bubble pre">{streaming}</div></div> : null}
          {busy && !streaming && !steps.length && !status ? <div className="msg assistant"><div className="bubble sub">…</div></div> : null}
        </div>

        <footer className="composer">
          {files.length ? (
            <div className="chips">
              {files.map((f, i) => (
                <span key={i} className="chip">{f.kind === 'image' ? '🖼️' : '📎'} {f.name} <span className="sub">{sizeText(f.size)}</span>
                  <button className="icon small" onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} aria-label={L('첨부 빼기', 'Remove attachment')}>✕</button>
                </span>
              ))}
            </div>
          ) : null}
          <div className="row">
            <button className="icon attach" disabled={busy || files.length >= maxFiles} onClick={() => void pick()} title={L('사진·파일 첨부', 'Attach photos or files')}>＋</button>
            <textarea
              ref={inputRef}
              value={input}
              rows={Math.min(6, Math.max(1, input.split('\n').length))}
              placeholder={needModel ? L('먼저 모델을 받아 주세요', 'Download a model first') : L('메시지를 입력하세요 (Enter 전송, Shift+Enter 줄바꿈)', 'Type a message (Enter to send, Shift+Enter for a new line)')}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
              autoFocus
            />
            {busy ? <button className="stop" onClick={() => void call('stop')}>{L('멈춤', 'Stop')}</button> : <button className="primary" disabled={needModel || (!input.trim() && !files.length)} onClick={() => void send()}>{L('전송', 'Send')}</button>}
          </div>
        </footer>
      </main>

      {settings ? <Settings tab={settings} onTab={setSettings} onClose={() => setSettings(null)} busy={busy} model={model} /> : null}
      {editing ? (
        <ChatSettings
          chat={editing}
          busy={busy}
          isDraft={draft && editing.id === chat?.id}
          onClose={() => setEditing(null)}
          onSave={(t, i) => void call('updateChat', editing.id, t, i).then((st) => { apply(st); setEditing(null); })}
          onClearSummary={() => void call('clearSummary', editing.id).then((st) => { apply(st); setEditing(null); })}
          onClear={() => setAsk({ title: L('대화 지우기', 'Clear messages'), text: L('이 방의 대화 내용을 모두 지울까요? 되돌릴 수 없어요.', 'Delete all messages in this chat? This cannot be undone.'), yes: L('지우기', 'Clear'), run: () => void call('clearChat', editing.id).then((st) => { apply(st); setEditing(null); }) })}
          onDelete={() => setAsk({ title: L('방 삭제', 'Delete chat'), text: L(`"${editing.title}" 방과 대화 내용을 모두 지울까요? 되돌릴 수 없어요.`, `Delete "${editing.title}" and all its messages? This cannot be undone.`), yes: L('삭제', 'Delete'), run: () => void call('removeChat', editing.id).then((st) => { apply(st); setEditing(null); }) })}
        />
      ) : null}
      {ask ? <Ask title={ask.title} text={ask.text} yes={ask.yes} danger onNo={() => setAsk(null)} onYes={() => { const r = ask.run; setAsk(null); r(); }} /> : null}

      {apiAsk ? (
        apiAsk.detail ? (
          // API 도구 확인 창: 무엇을 어디로 보내는지 보여주고 부를 때마다 승인을 받는다
          <Modal title={`🌐 ${L('밖으로 보내기 확인', 'Confirm sending out')}`} onClose={() => answerApi(false)} footer={<><button onClick={() => answerApi(false)}>{L('취소', 'Cancel')}</button><button className="primary" onClick={() => answerApi(true)}>{L('보내기', 'Send')}</button></>}>
            <div className="sub mono">{apiAsk.detail.tool}</div>
            <p className="pre">{apiAsk.question}</p>
            <div className="kv"><span>{L('받는 곳', 'Goes to')}</span><b>{apiAsk.detail.provider} · {apiAsk.detail.host}</b></div>
            <div className="kv-head">{L('보낼 내용', 'What is sent')}</div>
            {apiAsk.detail.payload.length ? apiAsk.detail.payload.map(([k, v], i) => <div key={i} className="kv"><span>{PAYLOAD_LABEL(k)}</span><b className="pre">{v}</b></div>) : <div className="sub">{L('(입력 값 없음)', '(no input values)')}</div>}
            <div className="kv"><span>{L('함께 나가는 것', 'Also sent')}</span><b>{apiAsk.detail.sends}</b></div>
            <div className="tags">
              {apiAsk.detail.paid ? <span className="tag warn">{L('요금이 나갈 수 있어요', 'May cost money')}</span> : null}
              <span className="tag">{L('송신 기록에 남아요', 'Recorded in the sent log')}</span>
            </div>
            {apiAsk.detail.terms ? <div className="sub">{apiAsk.detail.terms}</div> : null}
          </Modal>
        ) : (
          <Ask title={L('확인', 'Confirm')} text={apiAsk.question} yes={L('실행', 'Run')} onNo={() => answerApi(false)} onYes={() => answerApi(true)} />
        )
      ) : null}
    </div>
  );
}

function ChatSettings({ chat, busy, isDraft, onClose, onSave, onClear, onClearSummary, onDelete }: { chat: Chat; busy: boolean; isDraft: boolean; onClose: () => void; onSave: (title: string, instructions: string) => void; onClear: () => void; onClearSummary: () => void; onDelete: () => void }) {
  const [title, setTitle] = useState(chat.title);
  const [instructions, setInstructions] = useState(chat.instructions);
  return (
    <Modal title={L('방 설정', 'Chat settings')} onClose={onClose} footer={<><button onClick={onClose}>{L('취소', 'Cancel')}</button><button className="primary" onClick={() => onSave(title, instructions)}>{L('저장', 'Save')}</button></>}>
      <label>{L('이름', 'Name')}<input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>{L('이 방에서 지킬 지시', 'Instructions for this chat')}
        <textarea rows={5} value={instructions} maxLength={2000} placeholder={L('예: 영어 선생님처럼 답해 줘', 'e.g. Answer like an English teacher')} onChange={(e) => setInstructions(e.target.value)} />
      </label>
      <div className="sub">{L('이 방에서만 적용되고, 메모리의 말투·규칙보다 우선해요.', 'Applies only in this chat and overrides the tone and rules in memory.')}</div>
      {chat.summary ? (
        <div className="box">
          <div className="kv-head">{L('이전 대화 요약 (세션 메모리)', 'Summary of earlier messages')}</div>
          <div className="pre sub">{chat.summary}</div>
          <button disabled={busy} onClick={onClearSummary}>{L('요약 지우기', 'Clear summary')}</button>
        </div>
      ) : null}
      {!isDraft ? (
        <div className="row gap">
          <button className="danger" disabled={busy} onClick={onClear}>{L('대화 지우기', 'Clear messages')}</button>
          <button className="danger" disabled={busy} onClick={onDelete}>{L('방 삭제', 'Delete chat')}</button>
        </div>
      ) : null}
    </Modal>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
