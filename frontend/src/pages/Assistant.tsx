import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useOrganization } from '../context/OrganizationContext';
import PageHeader from '../components/PageHeader';
import Button from '../components/Button';
import { askAssistant, buildPlan, runPlan, type AiAction, type PlanStep } from '../services/assistantService';
import { readTable, type Table } from '../utils/readTable';
import { errorMessage } from '../utils/format';
import { isOwner } from '../utils/owner';

export default function Assistant() {
  const { user, isReadOnly } = useAuth();
  const { activeOrganizationId, activeOrganization } = useOrganization();
  const [text, setText] = useState('');
  const [table, setTable] = useState<Table | null>(null);
  const [plan, setPlan] = useState<{ steps: PlanStep[]; actions: AiAction[]; command: string; orgId: string } | null>(null);
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  if (!isOwner(user)) return <Navigate to="/" replace />;

  const reset = () => { setPlan(null); setInfo(''); };

  async function guard(work: () => Promise<void>) {
    setBusy(true);
    try { await work(); } catch (e) { setInfo(errorMessage(e)); } finally { setBusy(false); }
  }

  const ask = () => guard(async () => {
    reset();
    if (!activeOrganizationId) throw new Error('Texnikum tanlanmagan');
    const orgId = activeOrganizationId;
    const res = await askAssistant(text.trim(), orgId, table);
    setInfo(res.reply);
    if (res.actions.length) {
      setPlan({ steps: await buildPlan(res.actions, orgId, table), actions: res.actions, command: text.trim(), orgId });
    }
  });

  const confirm = () => guard(async () => {
    if (!plan) return;
    const current = plan;
    setPlan(null);
    await runPlan(current.steps, current.command, current.actions, current.orgId);
    setText('');
    setInfo('Bajarildi ✅');
  });

  const ready = !!plan && plan.orgId === activeOrganizationId && plan.steps.every((s) => s.run && !s.error);

  return (
    <>
      <PageHeader title="AI yordamchi" subtitle={activeOrganization?.short_name ?? 'Buyruq yozing, tasdiqlang'} />

      <div className="card mb-4 space-y-3 p-4">
        <textarea
          className="w-full rounded-xl border border-slate-200 p-3 text-sm text-slate-900"
          rows={4}
          value={text}
          onChange={(e) => { setText(e.target.value); reset(); }}
          placeholder="Masalan: 41-guruhni 2-kurs qil"
        />
        <input
          type="file"
          accept=".xlsx,.csv"
          className="block w-full text-sm"
          onChange={(e) => {
            const file = e.target.files?.[0];
            reset();
            setTable(null);
            if (file) void guard(async () => setTable(await readTable(file)));
          }}
        />
        {table && <p className="text-xs text-slate-500">Fayl o&apos;qildi: {table.rows.length} qator. Ustunlar: {table.headers.join(', ')}</p>}
        <Button onClick={ask} disabled={busy || !text.trim()}>{busy ? 'Kutilmoqda...' : 'Yuborish'}</Button>
      </div>

      {info && <div className="card mb-4 whitespace-pre-wrap p-4 text-sm text-slate-800">{info}</div>}

      {plan && (
        <div className="card space-y-3 p-4">
          {plan.steps.map((s, i) => (
            <div key={i} className="text-sm">
              <p className="font-semibold text-slate-900">{i + 1}. {s.title}</p>
              {s.error && <p className="text-rose-700">{s.error}</p>}
              {s.details.length > 0 && (
                <ul className="mt-1 max-h-52 overflow-auto text-xs text-slate-600">
                  {s.details.map((d, j) => <li key={j}>{d}</li>)}
                </ul>
              )}
            </div>
          ))}
          <div className="flex gap-2">
            <Button onClick={confirm} disabled={busy || !ready || isReadOnly}>Tasdiqlash</Button>
            <Button variant="secondary" onClick={reset} disabled={busy}>Bekor qilish</Button>
          </div>
        </div>
      )}
    </>
  );
}
