import { useEffect, useState } from 'react';
import { Ask, call, L, Modal, sizeText } from './ui';

// 설정 화면: 모델, 도구, API 도구, 메모리, 기본(언어·단위·md 설정 파일), 송신 기록
export type SettingsTab = 'model' | 'tools' | 'api' | 'memory' | 'general' | 'egress';
interface ModelState { id: string | null; loaded: boolean; loading: boolean; vision: boolean; error?: string }

const TAB_NAME = (t: SettingsTab) => ({ model: L('모델', 'Model'), tools: L('도구', 'Tools'), api: L('API 도구', 'API tools'), memory: L('메모리', 'Memory'), general: L('기본', 'General'), egress: L('송신 기록', 'Sent log') })[t];

export function Settings({ tab, onTab, onClose, busy, model }: { tab: SettingsTab; onTab: (t: SettingsTab) => void; onClose: () => void; busy: boolean; model: ModelState }) {
  return (
    <Modal title={TAB_NAME(tab)} onClose={onClose} wide>
      <div className="tabs">
        {(['model', 'tools', 'api', 'memory', 'general', 'egress'] as SettingsTab[]).map((t) => (
          <button key={t} className={t === tab ? 'on' : ''} onClick={() => onTab(t)}>{TAB_NAME(t)}</button>
        ))}
      </div>
      {tab === 'model' ? <ModelPanel busy={busy} model={model} /> : null}
      {tab === 'tools' ? <ToolsPanel api={false} /> : null}
      {tab === 'api' ? <ToolsPanel api /> : null}
      {tab === 'memory' ? <MemoryPanel /> : null}
      {tab === 'general' ? <GeneralPanel /> : null}
      {tab === 'egress' ? <EgressPanel /> : null}
    </Modal>
  );
}

// ---------- 모델 ----------
interface ModelRow { id: string; name: string; description: string; sizeGB: number; license: string; fit: string; recommended: boolean; downloaded: boolean; vision: { sizeMB: number; downloaded: boolean } | null }
interface Progress { got: number; total: number; error?: string }

function useModels(model: ModelState) {
  const [data, setData] = useState<{ spec: { modelName: string; cores: number; totalRamGB: number; freeDiskGB: number }; models: ModelRow[] } | null>(null);
  const [prog, setProg] = useState<Record<string, Progress>>({});
  const refresh = () => void call('models').then(setData);
  useEffect(() => {
    refresh();
    return window.mymy.on('ev', (ev: any) => {
      if (ev.type !== 'download') return;
      setProg((p) => {
        const next = { ...p };
        if (ev.done) {
          if (ev.error) next[ev.key] = { got: 0, total: 0, error: ev.error };
          else delete next[ev.key];
        } else next[ev.key] = { got: ev.got, total: ev.total };
        return next;
      });
      if (ev.done) refresh();
    });
  }, []);
  useEffect(refresh, [model.loaded, model.id, model.vision]);
  return { data, prog, refresh };
}

const FIT = (f: string) => ({ ok: L('이 PC에 맞아요', 'Fits this PC'), recommended: L('권장', 'Recommended'), tight: L('메모리가 빠듯해요', 'Memory is tight'), no: L('이 PC에는 무거워요', 'Too heavy for this PC') })[f] ?? f;

function ModelList({ busy, model }: { busy: boolean; model: ModelState }) {
  const { data, prog, refresh } = useModels(model);
  const [ask, setAsk] = useState<{ text: string; run: () => void } | null>(null);
  if (!data) return <div className="sub">…</div>;
  const bar = (key: string) => {
    const p = prog[key];
    if (!p) return null;
    if (p.error) return <div className="bad">{p.error}</div>;
    const pct = p.total ? Math.round((100 * p.got) / p.total) : 0;
    return (
      <div className="progress">
        <div className="progress-bar"><div style={{ width: `${pct}%` }} /></div>
        <span className="sub">{pct}% · {sizeText(p.got)} / {sizeText(p.total)}</span>
        <button onClick={() => void call('cancelDownload', key)}>{L('멈춤', 'Pause')}</button>
      </div>
    );
  };
  return (
    <>
      <div className="sub">{data.spec.modelName} · {L('코어', 'cores')} {data.spec.cores} · RAM {data.spec.totalRamGB}GB · {L('남은 공간', 'free disk')} {data.spec.freeDiskGB}GB</div>
      {data.models.map((m) => {
        const using = model.id === m.id && model.loaded;
        const loading = model.id === m.id && model.loading;
        const down = prog[m.id] && !prog[m.id].error;
        const vdown = prog[`${m.id}:vision`] && !prog[`${m.id}:vision`].error;
        return (
          <div key={m.id} className="box">
            <div className="row between">
              <div>
                <b>{m.name}</b> <span className="sub">{m.sizeGB}GB · {m.license}</span>
                {m.recommended ? <span className="tag good">{L('권장', 'Recommended')}</span> : null}
                {using ? <span className="tag">{L('사용 중', 'In use')}</span> : null}
                {loading ? <span className="tag warn">{L('올리는 중…', 'Loading…')}</span> : null}
              </div>
              <div className="row gap">
                {!m.downloaded && !down ? <button className="primary" onClick={() => void call('download', m.id, 'model')}>{L('받기', 'Download')}</button> : null}
                {m.downloaded && !using ? <button disabled={busy || model.loading} onClick={() => void call('loadModel', m.id)}>{L('이 모델 쓰기', 'Use this model')}</button> : null}
                {m.downloaded ? <button className="danger" disabled={busy || model.loading} onClick={() => setAsk({ text: L(`${m.name} 모델 파일을 지울까요? 다시 쓰려면 다시 받아야 해요.`, `Delete the ${m.name} model file? You will need to download it again to use it.`), run: () => void call('deleteModel', m.id, false).then(refresh) })}>{L('삭제', 'Delete')}</button> : null}
              </div>
            </div>
            <div className="sub">{m.description} · {FIT(m.fit)}</div>
            {bar(m.id)}
            {m.vision ? (
              <div className="row between sub-row">
                <span>🖼️ {L('이미지 이해 파일', 'Image understanding file')} <span className="sub">{m.vision.sizeMB}MB{m.vision.downloaded ? ` · ${L('받음', 'downloaded')}` : ''}{using && model.vision ? ` · ${L('사용 중', 'in use')}` : ''}</span></span>
                <span className="row gap">
                  {!m.vision.downloaded && !vdown ? <button disabled={!m.downloaded} onClick={() => void call('download', m.id, 'vision')}>{L('받기', 'Download')}</button> : null}
                  {m.vision.downloaded ? <button className="danger" disabled={busy || model.loading} onClick={() => setAsk({ text: L('이미지 이해 파일을 지울까요? 지우면 사진을 볼 수 없어요.', 'Delete the image understanding file? Photos cannot be read without it.'), run: () => void call('deleteModel', m.id, true).then(refresh) })}>{L('삭제', 'Delete')}</button> : null}
                </span>
              </div>
            ) : null}
            {bar(`${m.id}:vision`)}
          </div>
        );
      })}
      {model.error ? <div className="bad pre">{model.error}</div> : null}
      <div className="sub">{L('모델 파일은 huggingface.co에서 받고, 받은 기록은 송신 기록에 남아요. 받은 뒤에는 인터넷 없이 이 PC 안에서만 돌아가요.', 'Model files come from huggingface.co and the download is recorded in the sent log. After that it runs only on this PC, without internet.')}</div>
      {ask ? <Ask title={L('삭제', 'Delete')} text={ask.text} yes={L('삭제', 'Delete')} danger onNo={() => setAsk(null)} onYes={() => { const r = ask.run; setAsk(null); r(); }} /> : null}
    </>
  );
}
const ModelPanel = ModelList;

// 모델이 없을 때 대화 화면 가운데에 보이는 첫 안내
export function ModelSetup({ error }: { error?: string }) {
  return (
    <div className="setup">
      <div className="empty-title">{L('먼저 AI 모델을 받아 주세요', 'First, download an AI model')}</div>
      <div className="sub">{L('한 번 받으면 이 PC 안에서만 돌아가요. 다른 프로그램이나 계정은 필요 없어요.', 'Once downloaded it runs only on this PC. No other program or account is needed.')}</div>
      <ModelList busy={false} model={{ id: null, loaded: false, loading: false, vision: false, error }} />
    </div>
  );
}

// ---------- 도구 / API 도구 ----------
interface Tool { id: string; name: string; description: string; defaultDescription: string; changed: boolean; enabled: boolean; api: { provider: string; host: string; sends: string; keyRequired: boolean; keyHint: string; terms: string; paid: boolean; hasKey: boolean } | null }

function ToolsPanel({ api }: { api: boolean }) {
  const [tools, setTools] = useState<Tool[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => void call('tools').then(setTools), []);
  const done = (r: any) => {
    if (r?.error) setErr(r.error);
    else {
      setErr('');
      setTools(r.tools);
    }
  };
  const list = tools.filter((t) => !!t.api === api);
  return (
    <>
      <div className="sub">
        {api
          ? L('밖의 서비스를 부르는 도구예요. 기본은 꺼져 있고, 켜도 부를 때마다 무엇을 어디로 보내는지 보여주고 승인을 받아요.', 'These tools call outside services. They are off by default, and even when on, each call shows what is sent where and asks for approval.')
          : L('AI가 쓸 수 있는 기능이에요. 끄면 AI에게 보이지 않아요. PC판에는 폰 센서 도구가 없어요.', 'Features the AI can use. Turned-off tools are hidden from the AI. The PC version has no phone sensor tools.')}
      </div>
      {err ? <div className="bad">{err}</div> : null}
      {list.map((t) => (
        <div key={t.id} className="box">
          <div className="row between">
            <button className="link" onClick={() => setOpen(open === t.id ? null : t.id)}><b className="mono">{t.name}</b>{t.api ? <span className="sub"> · {t.api.provider}</span> : null}{t.api?.paid ? <span className="tag warn">{L('유료', 'Paid')}</span> : null}</button>
            <label className="switch"><input type="checkbox" checked={t.enabled} onChange={(e) => void call('toolSet', t.id, { enabled: e.target.checked }).then(done)} /><span>{t.enabled ? L('사용함', 'On') : L('사용 안 함', 'Off')}</span></label>
          </div>
          {t.api ? (
            <>
              <div className="kv"><span>{L('연결 주소', 'Host')}</span><b className="mono">{t.api.host}</b></div>
              <div className="kv"><span>{L('밖으로 나가는 것', 'What goes out')}</span><b>{t.api.sends}</b></div>
              {t.api.terms ? <div className="sub">{t.api.terms}</div> : null}
              {t.api.keyRequired ? <KeyField tool={t} onDone={done} /> : <div className="sub">{L('키가 필요 없어요.', 'No key needed.')}</div>}
            </>
          ) : null}
          {open === t.id ? <ToolEdit tool={t} onDone={done} /> : <div className="sub clamp">{t.description}</div>}
        </div>
      ))}
    </>
  );
}

function KeyField({ tool, onDone }: { tool: Tool; onDone: (r: any) => void }) {
  const [key, setKey] = useState('');
  return (
    <div className="keyrow">
      <input type="password" autoComplete="off" value={key} placeholder={tool.api!.hasKey ? L('키가 저장돼 있어요 (바꾸려면 새로 입력)', 'A key is saved (type a new one to replace)') : L('API 키', 'API key')} onChange={(e) => setKey(e.target.value)} />
      <button disabled={!key.trim()} onClick={() => void call('toolSetKey', tool.id, key).then((r) => { setKey(''); onDone(r); })}>{L('저장', 'Save')}</button>
      {tool.api!.hasKey ? <button className="danger" onClick={() => void call('toolSetKey', tool.id, '').then(onDone)}>{L('키 지우기', 'Remove key')}</button> : null}
      {tool.api!.keyHint ? <div className="sub">{tool.api!.keyHint}</div> : null}
      <div className="sub">{L('키는 이 PC의 앱 데이터에만 저장돼요(아직 암호화 전). 프롬프트·대화·송신 기록에는 들어가지 않아요.', 'The key is stored only in this PC\'s app data (not encrypted yet). It never goes into prompts, chats or the sent log.')}</div>
    </div>
  );
}

function ToolEdit({ tool, onDone }: { tool: Tool; onDone: (r: any) => void }) {
  const [name, setName] = useState(tool.name);
  const [desc, setDesc] = useState(tool.description);
  return (
    <div className="edit">
      <label>{L('호출 이름 (AI에게 보이는 이름)', 'Call name (what the AI sees)')}<input className="mono" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
      <label>{L('설명 (AI에게 보이는 설명)', 'Description (what the AI sees)')}<textarea rows={6} value={desc} maxLength={2000} onChange={(e) => setDesc(e.target.value)} /></label>
      <div className="row gap">
        <button className="primary" onClick={() => void call('toolSet', tool.id, { alias: name, description: desc }).then(onDone)}>{L('저장', 'Save')}</button>
        {tool.changed ? <button onClick={() => void call('toolReset', tool.id).then((r) => { onDone(r); const t = r.tools?.find((x: Tool) => x.id === tool.id); if (t) { setName(t.name); setDesc(t.description); } })}>{L('기본값으로', 'Reset')}</button> : null}
      </div>
    </div>
  );
}

// ---------- 메모리 ----------
interface Memory { profile: { agent_name: string; user_name: string; tone: string }; notes: { id: string; text: string; type?: 'rule' | 'fact' }[] }

function MemoryPanel() {
  const [mem, setMem] = useState<Memory | null>(null);
  const [text, setText] = useState('');
  const [type, setType] = useState<'rule' | 'fact'>('fact');
  const [ask, setAsk] = useState(false);
  useEffect(() => void call('memory').then(setMem), []);
  if (!mem) return <div className="sub">…</div>;
  const field = (key: 'agent_name' | 'user_name' | 'tone', label: string) => (
    <label>{label}<input defaultValue={mem.profile[key]} maxLength={60} onBlur={(e) => e.target.value !== mem.profile[key] && void call('memorySetProfile', key, e.target.value).then(setMem)} /></label>
  );
  return (
    <>
      <div className="sub">{L('모든 채팅방이 같이 쓰는 기억이에요. 대화할 때마다 AI에게 전달돼요. 이 PC에만 저장돼요.', 'Memory shared by all chats. It is given to the AI in every turn and stored only on this PC.')}</div>
      {field('agent_name', L('AI 이름', 'AI name'))}
      {field('user_name', L('내 이름', 'My name'))}
      {field('tone', L('말투', 'Tone'))}
      <div className="kv-head">{L('기억한 내용', 'Remembered notes')} ({mem.notes.length})</div>
      {mem.notes.map((n) => (
        <div key={n.id} className="note-row">
          <button className="tag" onClick={() => void call('memorySetType', n.id, n.type === 'rule' ? 'fact' : 'rule').then(setMem)} title={L('눌러서 규칙/사실 바꾸기', 'Click to switch rule/fact')}>{n.type === 'rule' ? L('규칙', 'Rule') : L('사실', 'Fact')}</button>
          <input defaultValue={n.text} maxLength={200} onBlur={(e) => e.target.value.trim() && e.target.value !== n.text && void call('memoryUpdate', n.id, e.target.value).then(setMem)} />
          <button className="icon small" onClick={() => void call('memoryDelete', n.id).then(setMem)} aria-label={L('지우기', 'Delete')}>✕</button>
        </div>
      ))}
      <div className="note-row">
        <select value={type} onChange={(e) => setType(e.target.value as 'rule' | 'fact')}><option value="fact">{L('사실', 'Fact')}</option><option value="rule">{L('규칙', 'Rule')}</option></select>
        <input value={text} maxLength={200} placeholder={L('새로 기억할 내용', 'Something new to remember')} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && text.trim()) void call('memoryAdd', text, type).then((m) => { setMem(m); setText(''); }); }} />
        <button disabled={!text.trim()} onClick={() => void call('memoryAdd', text, type).then((m) => { setMem(m); setText(''); })}>{L('추가', 'Add')}</button>
      </div>
      <button className="danger" onClick={() => setAsk(true)}>{L('메모리 초기화', 'Reset memory')}</button>
      {ask ? <Ask title={L('메모리 초기화', 'Reset memory')} text={L('이름·말투를 기본값으로 돌리고 기억한 내용을 모두 지울까요? 되돌릴 수 없어요.', 'Reset names and tone to defaults and delete all notes? This cannot be undone.')} yes={L('초기화', 'Reset')} danger onNo={() => setAsk(false)} onYes={() => { setAsk(false); void call('memoryReset', false).then(setMem); }} /> : null}
    </>
  );
}

// ---------- 기본 ----------
const FILE_NAME = (f: string) => ({ prompts: L('내장 프롬프트', 'Built-in prompts'), profile: L('기본 프로필', 'Default profile'), tools: L('도구 설명', 'Tool descriptions'), settings: L('앱 기본값', 'App defaults') })[f] ?? f;
const IMPORT_ERR = (e: string) => ({ too_long: L('파일이 너무 길어요(20만 자까지).', 'The file is too long (up to 200,000 characters).'), no_sections: L('"## 이름" 덩어리가 하나도 없어요.', 'No "## name" sections were found.'), wrong_file: L('이 종류의 설정 파일이 아닌 것 같아요.', 'This does not look like this kind of config file.') })[e] ?? e;

function GeneralPanel() {
  const [st, setSt] = useState<{ lang: string; langPref: string; units: { length: string; temp: string } } | null>(null);
  const [files, setFiles] = useState<{ file: string; imported: boolean }[]>([]);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    void call('settings').then(setSt);
    void call('configFiles').then(setFiles);
  }, []);
  if (!st) return <div className="sub">…</div>;
  return (
    <>
      <label>{L('언어', 'Language')}
        <select value={st.langPref} onChange={(e) => void call('setLang', e.target.value).then(setSt)}>
          <option value="system">{L('PC 설정 따르기', 'Follow PC setting')}</option><option value="ko">한국어</option><option value="en">English</option>
        </select>
      </label>
      <label>{L('길이 단위', 'Length units')}
        <select value={st.units.length} onChange={(e) => void call('setUnits', { length: e.target.value }).then(setSt)}>
          <option value="system">{L('PC 설정 따르기', 'Follow PC setting')}</option><option value="metric">{L('미터법 (km, m)', 'Metric (km, m)')}</option><option value="imperial">{L('야드파운드법 (mi, ft)', 'Imperial (mi, ft)')}</option>
        </select>
      </label>
      <label>{L('온도 단위', 'Temperature units')}
        <select value={st.units.temp} onChange={(e) => void call('setUnits', { temp: e.target.value }).then(setSt)}>
          <option value="system">{L('PC 설정 따르기', 'Follow PC setting')}</option><option value="C">{L('섭씨 (°C)', 'Celsius (°C)')}</option><option value="F">{L('화씨 (°F)', 'Fahrenheit (°F)')}</option>
        </select>
      </label>

      <div className="kv-head">{L('초기 설정 파일 (md)', 'Config files (md)')}</div>
      <div className="sub">{L('프롬프트·프로필·도구 설명·기본값을 파일로 내보내서 고친 뒤 가져올 수 있어요. 가져온 파일에 없는 항목은 기본값을 써요. 문구와 숫자만 바뀌고, 도구를 새로 만들거나 승인 절차를 없앨 수는 없어요.', 'Export prompts, profile, tool descriptions and defaults to a file, edit it, and import it back. Entries missing from an imported file keep their defaults. Only wording and numbers change; it cannot add tools or remove approvals.')}</div>
      {files.map((f) => (
        <div key={f.file} className="box row between">
          <span><b>{FILE_NAME(f.file)}</b> <span className="sub mono">{f.file}.md</span> <span className={`tag${f.imported ? ' warn' : ''}`}>{f.imported ? L('가져온 파일', 'Imported') : L('기본값', 'Default')}</span></span>
          <span className="row gap">
            <button onClick={() => void call('configExport', f.file).then((r) => setMsg(r.saved ? L(`저장했어요: ${r.path}`, `Saved: ${r.path}`) : ''))}>{L('내보내기', 'Export')}</button>
            <button onClick={() => void call('configImport', f.file).then((r) => { if (r.cancelled) return; if (r.error) setMsg(IMPORT_ERR(r.error)); else { setFiles(r.files); setMsg(L('가져왔어요. 다음 대화부터 반영돼요.', 'Imported. It applies from the next message.')); } })}>{L('가져오기', 'Import')}</button>
            {f.imported ? <button onClick={() => void call('configReset', f.file).then((r) => { setFiles(r.files); setMsg(L('기본값으로 되돌렸어요.', 'Reset to default.')); })}>{L('기본값으로', 'Reset')}</button> : null}
          </span>
        </div>
      ))}
      {msg ? <div className="sub">{msg}</div> : null}

      <div className="kv-head">{L('정보', 'About')}</div>
      <div className="sub pre">{L(
        'MyMyAI PC판 0.1 · Apache-2.0\nAI 모델은 앱에 같이 들어 있는 llama.cpp(MIT)가 이 PC 안에서 돌려요. 화면은 Electron(MIT)과 React(MIT)로 만들었어요.\n모델: Gemma 4 (Google, Apache-2.0), ggml-org가 변환한 GGUF 파일.',
        'MyMyAI for PC 0.1 · Apache-2.0\nThe AI model runs on this PC with the bundled llama.cpp (MIT). The UI is built with Electron (MIT) and React (MIT).\nModel: Gemma 4 (Google, Apache-2.0), GGUF files converted by ggml-org.',
      )}</div>
    </>
  );
}

// ---------- 송신 기록 ----------
interface Egress { id: number; at: number; host: string; purpose: string; description: string; bytes_out: number; contains_personal: number }

function EgressPanel() {
  const [rows, setRows] = useState<Egress[] | null>(null);
  useEffect(() => void call('egress').then(setRows), []);
  if (!rows) return <div className="sub">…</div>;
  return (
    <>
      <div className="sub">{L('앱이 밖으로 보낸 것의 기록이에요. 대화와 AI 답은 이 PC 안에서만 처리되고 여기 없는 것은 나가지 않았어요.', 'A record of everything the app sent out. Chats and AI answers are processed only on this PC; anything not listed here was not sent.')}</div>
      {!rows.length ? <div className="box sub">{L('아직 밖으로 나간 것이 없어요.', 'Nothing has been sent out yet.')}</div> : null}
      {rows.map((r) => (
        <div key={r.id} className="box">
          <div className="row between"><b className="mono">{r.host}</b><span className="sub">{new Date(r.at).toLocaleString()}</span></div>
          <div className="sub">{r.purpose} · {r.description}{r.bytes_out ? ` · ${sizeText(r.bytes_out)}` : ''}{r.contains_personal ? ` · ${L('개인 정보 포함', 'contains personal data')}` : ''}</div>
        </div>
      ))}
    </>
  );
}
