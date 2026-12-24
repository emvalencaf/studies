import { useMutation, useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, post, type Certification, type History } from './api'
import type { Kpi } from './report'
import { ErrorBox, Skeleton } from './ui'

export const card = 'min-w-0 rounded-xl border border-zinc-200 bg-white p-4 md:p-6 dark:border-zinc-800 dark:bg-zinc-900/60'
export const muted = 'text-zinc-600 dark:text-zinc-400'
export const errorText = 'text-orange-700 dark:text-orange-400'
export const line = 'border-t border-zinc-200 dark:border-zinc-800'
export const rightFill = 'bg-zinc-300 dark:bg-zinc-600'
export const wrongFill = 'bg-orange-700 dark:bg-orange-500'
const on = 'border-violet-700 bg-violet-100 ring-1 ring-violet-700 dark:border-violet-400 dark:bg-violet-950 dark:ring-violet-400'
const off = 'border-zinc-300 dark:border-zinc-700'
export const selectable = (selected: boolean) => (selected ? on : off)

export function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return <button onClick={onClick} aria-pressed={selected} className={`min-h-11 rounded-full border px-3.5 text-[13px] font-semibold ${selectable(selected)}`}>{children}</button>
}

export function Section({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {sub && <p className={`mt-1 text-sm ${muted}`}>{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

export function KpiGrid({ items, diffs }: { items: Kpi[]; diffs?: string[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(160px,1fr))]">
      {items.map((k, i) => (
        <div key={k.label} className={`${card} !p-4`}>
          <div className={`text-[13px] ${muted}`}>{k.label}</div>
          <div className={`mt-1 break-words text-[28px] font-bold leading-tight ${k.bad ? errorText : ''}`}>{k.value}</div>
          <div className={`mt-0.5 text-[13px] ${muted}`}>{k.hint}</div>
          {diffs && <div className={`mt-2 pt-2 text-[13px] font-bold ${line}`}>{diffs[i]}</div>}
        </div>
      ))}
    </div>
  )
}

export function useStartReview(certId: number) {
  const nav = useNavigate()
  return useMutation({
    mutationFn: (body: { question_ids?: number[]; filter?: string; n?: number }) =>
      post<{ attempt_id: number }>('/attempts', { kind: 'review', certification_id: certId, ...body }),
    onSuccess: (r) => nav(`/attempts/${r.attempt_id}`),
  })
}

/** Carrega o histórico da primeira Certification e mostra carregando, erro ou vazio no lugar da página. */
export function WithHistory({ children }: { children: (h: History, certId: number) => ReactNode }) {
  const certs = useQuery({ queryKey: ['certifications'], queryFn: () => api<Certification[]>('/certifications') })
  const certId = certs.data?.[0]?.id
  const history = useQuery({ queryKey: ['history', certId], enabled: certId != null, queryFn: () => api<History>(`/history/${certId}`) })
  const error = (certs.error || history.error) as Error | null
  if (error) return <ErrorBox error={error} retry={() => { certs.refetch(); history.refetch() }} />
  if (certs.data && !certs.data.length) return <div className={`p-6 ${muted}`}>Nenhuma Certification carregada.</div>
  return (
    <div className="p-3 font-sans md:p-6">
      <div className="mx-auto flex max-w-[1120px] flex-col gap-5">
        {history.data && certId != null ? children(history.data, certId) : <><Skeleton className="h-24" /><Skeleton className="h-40" /><Skeleton className="h-64" /></>}
      </div>
    </div>
  )
}
