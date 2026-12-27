import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { History } from '../api'
import { CONF_LABEL, CONFIDENCE } from '../confidence'
import * as r from '../report'
import { card, Chip, errorText, KpiGrid, line, muted, rightFill, Section, selectable, useStartReview, WithHistory, wrongFill } from '../reportUi'

const PERIODS: [r.Period, string][] = [['day', 'Um dia'], ['7', '7 dias'], ['15', '15 dias'], ['all', 'Tudo']]
const FILTERS: [r.QuestionFilter, string][] = [['wrong', 'Erradas'], ['all', 'Todas'], ...CONFIDENCE.map((c) => [c.key, c.label] as [r.QuestionFilter, string])]
const LEVEL: Record<string, string> = { stable: 'Estável', learned: 'Aprendida', unstable: 'Instável', failing: 'Errando', few_data: 'Poucos dados' }
const SHORT_LIST = 6
const LONG_LIST = 30 // no período a lista é por Question e pode passar de centenas
const button = 'min-h-11 rounded-[10px] border px-4 text-sm font-semibold disabled:opacity-40'
const primary = `${button} border-violet-700 bg-violet-700 text-white`
const secondary = `${button} border-zinc-400 dark:border-zinc-600`

function DayStrip({ h, day, pick }: { h: History; day: string; pick: (d: string) => void }) {
  // Do mais novo para o mais antigo com row-reverse: no celular a faixa abre já mostrando os dias recentes.
  const days = r.dayRange(r.addDays(h.today, -13), h.today).reverse()
  return (
    <div role="group" aria-label="Escolher o dia" className="flex flex-row-reverse gap-1.5 overflow-x-auto pb-1">
      {days.map((d) => {
        const l = h.answers.filter((a) => a.day === d), pct = r.rate(l)
        return (
          <button key={d} onClick={() => pick(d)} aria-pressed={d === day} className={`min-h-16 flex-[1_0_66px] rounded-[10px] border px-0.5 py-1.5 text-[13px] ${selectable(d === day)}`}>
            <div className={muted}>{r.weekday(d)} {r.shortDate(d)}</div>
            <div className="text-lg font-bold">{pct == null ? '–' : `${pct}%`}</div>
            <div className={`text-xs ${muted}`}>{l.length ? `${l.length} q.` : 'sem estudo'}</div>
          </button>
        )
      })}
    </div>
  )
}

function Evolution({ period, s }: { period: r.Period; s: r.Slice }) {
  const list = r.bars(period, s)
  // Com muitas barras o número e a data não cabem em cada uma: mostra só de tantas em tantas.
  const step = Math.ceil(list.length / 16)
  return (
    <Section title="Sua evolução" sub="Acerto ao longo do período. A linha tracejada é a meta de 80%.">
      <div className="relative h-44" role="img" aria-label={list.map((b) => `${r.shortDate(b.from)}: ${b.pct == null ? 'sem estudo' : `${b.pct}%`}`).join(', ')}>
        <div className="absolute inset-x-0 border-t-2 border-dashed border-zinc-500" style={{ bottom: `${r.TARGET * 90}%` }} />
        <div className="flex h-full gap-1">
          {list.map((b) => (
            <div key={b.from} className="relative h-full min-w-0 flex-1" title={`${r.shortDate(b.from)}: ${b.pct == null ? 'sem estudo' : `${b.pct}%`}`}>
              <div className="absolute inset-x-0 bottom-0 rounded-t bg-violet-500" style={{ height: `${(b.pct ?? 0) * 0.9}%` }} />
              {step === 1 && <div className="absolute inset-x-0 text-center text-[11px] font-bold" style={{ bottom: `${(b.pct ?? 0) * 0.9}%` }}>{b.pct ?? '–'}</div>}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1.5 flex gap-1">
        {list.map((b, i) => <div key={b.from} className={`min-w-0 flex-1 whitespace-nowrap text-[11px] ${muted}`}>{i % step ? '' : period === '15' ? b.from.slice(8) : r.shortDate(b.from)}</div>)}
      </div>
      <p className={`mt-2.5 text-[13px] ${muted}`}>{period === 'all' ? 'Uma barra por semana, pela data de início.' : 'Uma barra por dia.'} A altura é o acerto em %.</p>
    </Section>
  )
}

function Review({ h, certId, period, answers }: { h: History; certId: number; period: r.Period; answers: r.Slice['answers'] }) {
  const go = useStartReview(certId)
  const [all, setAll] = useState(false)
  const queue = all ? h.queue : h.queue.slice(0, 5)
  return (
    <Section title="Revisar">
      <h3 className="mb-1 text-[15px] font-semibold">{period === 'day' ? 'Só deste dia' : 'Só deste período'}</h3>
      <p className={`mb-2.5 text-[13px] ${muted}`}>Chutes e palpites informados entram mesmo quando você acertou.</p>
      <div className="flex flex-wrap gap-2.5">
        {r.reviewSets(answers).map((set) => (
          <button key={set.key} className={set.key === 'wrong' ? primary : secondary} disabled={!set.ids.length || go.isPending} onClick={() => go.mutate({ question_ids: set.ids })}>
            {set.label} ({set.ids.length})
          </button>
        ))}
      </div>
      <h3 className="mb-2.5 mt-5 text-[15px] font-semibold">De todo o histórico</h3>
      <div className="flex flex-wrap gap-2.5">
        <button className={secondary} disabled={!h.queue.length || go.isPending} onClick={() => go.mutate({ filter: 'priority', n: h.queue.length })}>Fila por risco ({h.queue.length})</button>
        <button className={secondary} disabled={!h.review_counts.any_wrong || go.isPending} onClick={() => go.mutate({ filter: 'any_wrong' })}>Erradas ({h.review_counts.any_wrong})</button>
        <button className={secondary} disabled={!h.review_counts.lucky_guess || go.isPending} onClick={() => go.mutate({ filter: 'lucky_guess' })}>Acertos com chute ({h.review_counts.lucky_guess})</button>
      </div>
      {go.error && <p className={`mt-2 text-sm ${errorText}`} role="alert">{(go.error as Error).message}</p>}
      {h.queue.length > 0 && <h3 className="mb-1.5 mt-5 text-[15px] font-semibold">Fila de revisão, por risco</h3>}
      {queue.map((q) => (
        <div key={q.question_id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 ${line}`}>
          <div className="min-w-0 flex-[1_1_280px]">
            <div className="text-[15px]">{h.questions[q.question_id]?.title}</div>
            <div className={`text-[13px] ${muted}`}>{q.section}</div>
          </div>
          <div className="flex-[0_0_96px] text-[13px]">{LEVEL[q.level] ?? q.level}</div>
          <div className={`flex-[0_0_200px] text-[13px] ${muted}`}>{r.plural(q.wrong, 'erro', 'erros')} em {q.answers} · {r.plural(q.lucky, 'chute certo', 'chutes certos')}</div>
          <div className="flex-[0_0_72px] text-right text-sm">risco <b className={errorText}>{q.score.toFixed(1).replace('.', ',')}</b></div>
        </div>
      ))}
      {h.queue.length > 5 && <button className={`${secondary} mt-2`} onClick={() => setAll(!all)}>{all ? 'Mostrar menos' : `Ver as ${h.queue.length} da fila`}</button>}
    </Section>
  )
}

function Certainty({ s }: { s: r.Slice }) {
  const unmarked = s.answers.filter((a) => !a.confidence).length
  return (
    <Section title="Sua certeza e o resultado" sub="O quanto você sabia o que estava fazendo, e o que aconteceu">
      {CONFIDENCE.map((c) => {
        const l = s.answers.filter((a) => a.confidence === c.key), right = r.rightCount(l), wrong = l.length - right
        return (
          <div key={c.key} className={`flex flex-wrap items-center gap-x-6 gap-y-3 py-4 ${line}`}>
            <div className="flex-[1_1_280px]">
              <div className="text-base font-bold">{c.label}</div>
              <div className={`mt-0.5 text-[13px] ${muted}`}>{c.definition}</div>
            </div>
            <div className="flex-[1_1_220px]">
              <div className="text-sm"><b>{r.plural(right, 'certa', 'certas')}</b> · <b className={errorText}>{r.plural(wrong, 'errada', 'erradas')}</b> · média {r.mmss(r.avgSeconds(l))}</div>
              <div className="mt-2 flex h-3 gap-0.5" aria-hidden="true">
                <div className={`rounded-sm ${rightFill}`} style={{ flex: `${right} 1 0` }} />
                <div className={`rounded-sm ${wrongFill}`} style={{ flex: `${wrong} 1 0` }} />
              </div>
            </div>
            <div className="flex-[1_1_280px] text-sm">{r.certaintyMessage(c.key, right, wrong)}</div>
          </div>
        )
      })}
      {unmarked > 0 && <p className={`text-[13px] ${muted}`}>{r.plural(unmarked, 'resposta sem marcação fica', 'respostas sem marcação ficam')} de fora.</p>}
    </Section>
  )
}

function Domains({ period, s }: { period: r.Period; s: r.Slice }) {
  const rows = (period === 'day' ? r.mostWrong : r.weakest)(r.bySection(s.answers))
  if (!rows.length) return null
  return (
    <Section title="Por domínio" sub="Acertos, erros e tempo médio">
      {rows.map((m) => (
        <div key={m.section} className={`flex flex-wrap items-center gap-x-6 gap-y-2 py-3 ${line}`}>
          <div className="flex-[1_1_330px] text-sm">{m.section}</div>
          <div className="flex h-3 flex-[1_1_220px] gap-0.5" aria-hidden="true">
            <div className={`rounded-sm ${wrongFill}`} style={{ flex: `${m.wrong} 1 0` }} />
            <div className={`rounded-sm ${rightFill}`} style={{ flex: `${m.right} 1 0` }} />
          </div>
          <div className="flex-[0_0_130px] text-sm"><b className={errorText}>{r.plural(m.wrong, 'erro', 'erros')}</b> de {m.answered}</div>
          <div className="flex-[0_0_100px] text-sm">{r.mmss(m.avg)} por q.</div>
        </div>
      ))}
    </Section>
  )
}

function Questions({ h, period, s }: { h: History; period: r.Period; s: r.Slice }) {
  const [filter, setFilter] = useState<r.QuestionFilter>('wrong')
  const [more, setMore] = useState(false)
  const rows = r.questionRows(period, s.answers, filter)
  const cap = period === 'day' ? rows.length : Math.min(rows.length, LONG_LIST)
  return (
    <Section title="Questão por questão" sub={period === 'day' ? 'Resultado, certeza e tempo de cada uma' : 'Questões do período, das mais erradas para as menos, com o tempo médio'}>
      <div role="group" aria-label="Filtrar questões" className="mb-2 flex flex-wrap gap-2">
        {FILTERS.map(([k, label]) => <Chip key={k} selected={filter === k} onClick={() => { setFilter(k); setMore(false) }}>{label} ({r.questionRows(period, s.answers, k).length})</Chip>)}
      </div>
      {!rows.length && <p className={`py-3 text-sm ${muted}`}>Nenhuma questão neste filtro.</p>}
      {rows.slice(0, more ? cap : SHORT_LIST).map((q, i) => {
        const a = q.answers[0]
        return (
          <div key={`${q.question_id}-${i}`} className={`flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 ${line}`}>
            <div className="min-w-0 flex-[1_1_300px]">
              <div className="text-[15px]">{h.questions[q.question_id]?.title}</div>
              <div className={`text-[13px] ${muted}`}>{q.section}</div>
            </div>
            <div className="flex-[0_0_130px] text-[13px]">{period === 'day' ? CONF_LABEL[a.confidence ?? 'unmarked'] : r.plural(q.answers.length, 'resposta', 'respostas')}</div>
            <div className={`flex-[0_0_66px] text-[13px] font-bold ${q.wrong ? errorText : ''}`}>{period === 'day' ? (a.correct ? 'Certa' : 'Errada') : r.plural(q.wrong, 'erro', 'erros')}</div>
            <div className="flex-[0_0_52px] text-right text-sm">{r.mmss(q.avg)}</div>
          </div>
        )
      })}
      {cap > SHORT_LIST && <button className={`${secondary} mt-2`} onClick={() => setMore(!more)}>{more ? 'Mostrar menos' : `Ver ${cap < rows.length ? `${cap} de ${rows.length}` : `as ${rows.length}`} questões`}</button>}
      <p className={`mt-3.5 text-[13px] ${muted}`}>O tempo é o que o app mede: para quando você fica 90 segundos sem interagir ou sai da tela.</p>
    </Section>
  )
}

function Body({ h, certId }: { h: History; certId: number }) {
  const [period, setPeriod] = useState<r.Period>('day')
  const [picked, setPicked] = useState<string | null>(null)
  const day = picked ?? r.defaultDay(h)
  const s = r.slice(h, period, day)
  const { headline, context } = r.story(period, s)
  const view = `${period}-${day}` // troca de período ou dia zera o filtro e o "ver mais"
  return (
    <>
      <h1 className="text-[22px] font-bold">{period === 'day' ? 'Relatório do dia' : 'Relatório do período'}</h1>
      <div role="group" aria-label="Período" className="flex flex-wrap items-center gap-2">
        {PERIODS.map(([k, label]) => <Chip key={k} selected={period === k} onClick={() => setPeriod(k)}>{label}</Chip>)}
      </div>
      {period === 'day' && <DayStrip h={h} day={day} pick={setPicked} />}
      <section className={`${card} !border-violet-300 !bg-violet-50 dark:!border-violet-900 dark:!bg-violet-950/40`}>
        <p className={`text-sm ${muted}`}>{period === 'day' ? `${r.weekday(day)}, ${r.shortDate(day)}` : `${r.shortDate(s.from)} a ${r.shortDate(s.to)}`}</p>
        <p className="mt-2 max-w-[820px] text-2xl font-bold leading-snug md:text-[28px]">{headline}</p>
        <p className={`mt-2.5 text-base ${muted}`}>{context}</p>
      </section>
      <KpiGrid items={r.kpis(h, period, s)} />
      {period !== 'day' && <Evolution period={period} s={s} />}
      <Review h={h} certId={certId} period={period} answers={s.answers} />
      <Certainty s={s} />
      <Domains period={period} s={s} />
      <Questions key={view} h={h} period={period} s={s} />
      <section className={`${card} flex flex-wrap items-center justify-between gap-5`}>
        <div className="flex-[1_1_420px]">
          <h2 className="text-lg font-semibold">Suas tentativas anteriores</h2>
          <p className={`mt-1.5 text-[15px] ${muted}`}>Reveja cada simulado e compare um com outro.</p>
        </div>
        <Link to="/tentativas" className={`${primary} inline-flex items-center`}>Ver tentativas</Link>
      </section>
      <Link to="/analise" className={`self-start py-2 text-sm underline ${muted}`}>Análise detalhada (fila completa, calibração, consistência e temas)</Link>
    </>
  )
}

export default function Report() {
  return <WithHistory>{(h, certId) => <Body h={h} certId={certId} />}</WithHistory>
}
