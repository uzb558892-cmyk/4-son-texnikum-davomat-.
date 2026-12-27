import { useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useOrganization } from '../context/OrganizationContext';
import PageHeader from '../components/PageHeader';
import Button from '../components/Button';
import { askAssistant, buildPlan, runPlan, type AiAction, type ChatTurn, type PlanStep } from '../services/assistantService';
import { readTable, type Table } from '../utils/readTable';
import { cx, errorMessage } from '../utils/format';
import { canUseAssistant } from '../utils/aiAccess';

interface Plan { steps: PlanStep[]; actions: AiAction[]; command: string; orgId: string }
// memo: AI'ga suhbat tarixi sifatida boradigan matn (bazadan topilgan ismlarsiz)
interface Message extends ChatTurn { plan?: Plan; memo?: string }

const EXAMPLES = ["Bugun qancha o'quvchi keldi?", '41-guruhni 2-kurs qil', '67 nomli 1-kurs guruh yarat', "Fayldagi o'quvchilarni 67-guruhga qo'sh"];

export default function Assistant() {
  const { user, isReadOnly } = useAuth();
  const { activeOrganizationId, activeOrganization } = useOrganization();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [file, setFile] = useState<{ name: string; table: Table } | null>(null);
  const [pending, setPending] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  // Parollar faqat shu yerda turadi: suhbatga, tarixga va AI'ga tushmaydi
  const [secrets, setSecrets] = useState<Record<number, string>>({});
  const end = useRef<HTMLDivElement>(null);
  const [listening, setListening] = useState(false);
  const rec = useRef<any>(null);
  useEffect(() => () => { rec.current?.abort?.(); }, []);

  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, busy]);
  // Texnikum almashsa, eski suhbat va reja bekor bo'ladi
  useEffect(() => { setMessages([]); setPending(null); }, [activeOrganizationId]);

  if (!canUseAssistant(user)) return <Navigate to="/" replace />;

  const add = (m: Message) => setMessages((list) => [...list, m]);

  function toggleMic() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { add({ role: 'ai', text: 'Bu brauzerda ovoz ishlamaydi. Chrome ishlating.' }); return; }
    if (listening) { rec.current?.stop(); return; }
    const r = new SR();
    r.lang = 'uz-UZ';
    r.interimResults = false;
    r.onresult = (e: any) => { const t = e.results[0]?.[0]?.transcript ?? ''; if (t) setText((v) => (v ? v + ' ' : '') + t); };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r;
    setListening(true);
    r.start();
  }

  async function send(preset?: string) {
    const raw = typeof preset === "string" ? preset : text;
    const command = raw.trim();
    if (!command || busy) return;
    const history = messages.map(({ role, text: t, memo }) => ({ role, text: memo ?? t }));
    add({ role: 'user', text: command });
    if (typeof preset !== "string") setText('');
    setPending(null);
    setSecrets({});
    setBusy(true);
    try {
      const orgId = activeOrganizationId;
      if (!orgId) throw new Error('Texnikum tanlanmagan');
      const table = file?.table ?? null;
      const res = await askAssistant(command, orgId, table, history);
      if (res.actions.length) {
        const plan = { steps: await buildPlan(res.actions, orgId, table), actions: res.actions, command, orgId };
        const needsConfirm = plan.steps.some((s) => !s.info && !s.error);
        const summary = plan.steps.map((s) => s.error ? `${s.title}: ${s.error}` : s.title).join('; ');
        const memo = needsConfirm ? `Reja ko'rsatildi: ${res.actions.map((a) => a.name).join(', ')}` : summary;
        add({ role: 'ai', text: res.reply || (needsConfirm ? `Reja: ${summary}` : summary), memo: res.reply || memo, plan });
        setPending(needsConfirm ? plan : null);
      } else {
        add({ role: 'ai', text: res.reply || 'Tushunmadim, boshqacha yozib ko\'ring.' });
      }
    } catch (e) {
      add({ role: 'ai', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!pending || busy) return;
    const plan = pending;
    setPending(null);
    setBusy(true);
    try {
      // Savol javoblari (info) bajarilmaydi, faqat o'zgartirishlar
      const writes = plan.steps.map((s, k) => ({ s, secret: secrets[k] ?? '' })).filter((x) => !x.s.info);
      setSecrets({});
      await runPlan(writes.map((x) => x.s), plan.command, plan.actions, plan.orgId, writes.map((x) => x.secret));
      setFile(null);
      add({ role: 'ai', text: 'Bajarildi ✅' });
    } catch (e) {
      add({ role: 'ai', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  async function pickFile(input: HTMLInputElement) {
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    setPending(null);
    try {
      setFile({ name: f.name, table: await readTable(f) });
    } catch (e) {
      setFile(null);
      add({ role: 'ai', text: errorMessage(e) });
    }
  }

  return (
    <div className="mx-auto flex min-h-[65vh] max-w-3xl flex-col">
      <PageHeader title="AI yordamchi" subtitle={activeOrganization?.short_name ?? 'Buyruq yozing, tasdiqlang'} />

      <div className="flex flex-1 flex-col gap-3 pb-3">
        {!messages.length && (
          <div className="my-auto text-center">
            <p className="text-lg font-bold text-slate-900">Nima qilib beray?</p>
            <div className="mt-3 flex flex-col items-center gap-2">
              {EXAMPLES.map((x) => (
                <button key={x} type="button" onClick={() => setText(x)} className="card px-4 py-2 text-sm text-slate-700">{x}</button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div
            key={i}
            className={cx(
              'max-w-[88%] whitespace-pre-wrap break-words px-4 py-3 text-sm',
              m.role === 'user' ? 'self-end rounded-2xl bg-gradient-to-r from-sky-600 to-cyan-600 text-white' : 'card self-start text-slate-800'
            )}
          >
            {m.text}
            {m.plan && (
              <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
                {m.plan.steps.map((s, k) => (
                  <div key={k}>
                    <p className="font-semibold text-slate-900">{k + 1}. {s.title}</p>
                    {s.error && <p className="text-rose-700">{s.error}</p>}
                    {s.danger && <p className="text-xs font-semibold text-rose-700">Diqqat: qaytarish qiyin bo&apos;lgan amal.</p>}
                    {s.link && <Link to={s.link} className="font-semibold text-sky-700 underline">Sahifani ochish</Link>}
                    {s.secret && pending === m.plan && (
                      <input
                        type="password"
                        autoComplete="new-password"
                        placeholder={s.secret}
                        value={secrets[k] ?? ''}
                        onChange={(e) => setSecrets((v) => ({ ...v, [k]: e.target.value }))}
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                      />
                    )}
                    {s.details.length > 0 && (
                      <ul className="mt-1 max-h-48 overflow-auto text-xs text-slate-600">
                        {s.details.map((d, j) => <li key={j}>{d}</li>)}
                      </ul>
                    )}
                  </div>
                ))}
                {pending === m.plan && (
                  <div className="flex gap-2 pt-1">
                    <Button
                      variant={m.plan.steps.some((s) => s.danger) ? 'danger' : 'primary'}
                      onClick={confirm}
                      disabled={busy || isReadOnly || !m.plan.steps.every((s, k) => s.info || (s.run && !s.error && (!s.secret || (secrets[k]?.length ?? 0) >= 10)))}
                    >
                      Tasdiqlash
                    </Button>
                    <Button variant="secondary" onClick={() => setPending(null)} disabled={busy}>Bekor qilish</Button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
        {busy && <div className="card self-start px-4 py-3 text-sm text-slate-500">Yozmoqda...</div>}
        <div ref={end} />
      </div>

      <div className="card sticky bottom-0 z-10 p-2">
        <div className="mb-2 flex flex-wrap gap-1.5 px-1">
          <button
            type="button"
            disabled={busy || !activeOrganizationId}
            onClick={() => void send("Xavf guruhidagi o'quvchilarni ko'rsat")}
            className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            ⚠️ Xavf guruhidagi o'quvchilar
          </button>
        </div>
        {file && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
            <span className="truncate">{file.name} · {file.table.rows.length} qator</span>
            <button type="button" aria-label="Faylni olib tashlash" className="px-2 text-base" onClick={() => { setFile(null); setPending(null); }}>×</button>
          </div>
        )}
        <div className="flex items-end gap-2">
          <label className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-200 text-xl text-slate-600" aria-label="Fayl biriktirish">
            +
            <input type="file" accept=".xlsx,.csv" className="hidden" disabled={busy} onChange={(e) => void pickFile(e.currentTarget)} />
          </label>
          <button
            type="button"
            onClick={toggleMic}
            disabled={busy}
            aria-label="Ovoz bilan yozish"
            className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-lg', listening ? 'border-rose-300 bg-rose-50 text-rose-700' : 'border-slate-200 text-slate-600')}
          >
            🎤
          </button>
          <textarea
            className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-1 py-2 text-sm text-slate-900 outline-none"
            rows={Math.min(4, text.split('\n').length)}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Xabar yozing..."
          />
          <Button onClick={() => void send()} disabled={busy || !text.trim()} className="h-10 w-10 shrink-0 !rounded-full !p-0" aria-label="Yuborish">↑</Button>
        </div>
      </div>
    </div>
  );
}
