import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { History } from '../api'
import { CONF_LABEL } from '../confidence'
import * as r from '../report'
import { card, Chip, KpiGrid, line, muted, rightFill, Section, selectable, WithHistory, wrongFill } from '../reportUi'

const examName = (title: string) => title.split(' / ').slice(1).join(' / ') || title
const gap = (a: number | null, b: number | null, unit: string) => (a == null || b == null ? '–' : `${r.signed(a - b)}${unit}`)
const timeGap = (a: number | null, b: number | null) => (a == null || b == null ? '–' : `${a > b ? '+' : a < b ? '−' : ''}${r.mmss(Math.abs(a - b))}`)

function extremes(s: r.AttemptStats) {
  const byPct = [...s.sections].sort((a, b) => a.pct - b.pct)
  return { weak: byPct[0], strong: byPct[byPct.length - 1] }
}

function kpis(s: r.AttemptStats): r.Kpi[] {
  const { weak, strong } = extremes(s)
  return [
    { label: 'Nota', value: `${s.score}%`, hint: `meta ${r.TARGET * 100}%`, bad: s.score < r.TARGET * 100 },
    { label: 'Certas', value: `${s.attempt.correct}/${s.attempt.total}`, hint: r.plural(s.attempt.total - s.answers.length, 'pulada', 'puladas') },
    { label: 'Faltam para a meta', value: String(s.missing), hint: s.missing ? 'questões certas' : 'meta atingida', bad: s.missing > 0 },
    { label: 'Tempo total', value: s.avg == null ? '–' : r.hours(s.seconds), hint: 'somando as respostas' },
    { label: 'Média por questão', value: r.mmss(s.avg), hint: 'minutos:segundos' },
    { label: 'Domínio mais forte', value: strong ? r.sectionCode(strong.section) : '–', hint: strong ? `${strong.pct}% de acerto` : '' },
    { label: 'Domínio mais fraco', value: weak ? r.sectionCode(weak.section) : '–', hint: weak ? `${weak.pct}% de acerto` : '', bad: true },
    { label: 'Erros com confiança', value: String(s.confidentWrong), hint: 'achava que sabia', bad: s.confidentWrong > 0 },
    { label: CONF_LABEL.educated_guess, value: s.informed == null ? '–' : `${s.informed}%`, hint: 'de acerto' },
    { label: 'Chutes', value: String(s.guesses), hint: s.guessRate == null ? 'nenhum' : `${s.guessRate}% deram certo` },
  ]
}

function diffs(a: r.AttemptStats, b: r.AttemptStats): string[] {
  const x = extremes(a), y = extremes(b)
  return [
    gap(a.score, b.score, ' pts'),
    gap(a.attempt.correct, b.attempt.correct, ' certas'),
    gap(a.missing, b.missing, ''),
    a.avg == null || b.avg == null ? '–' : `${a.seconds >= b.seconds ? '+' : '−'}${r.hours(Math.abs(a.seconds - b.seconds))}`,
    timeGap(a.avg, b.avg),
    `outra: ${y.strong ? r.sectionCode(y.strong.section) : '–'}`,
    `outra: ${y.weak ? r.sectionCode(y.weak.section) : '–'}`,
    gap(a.confidentWrong, b.confidentWrong, ''),
    gap(a.informed, b.informed, ' pts'),
    gap(a.guesses, b.guesses, ''),
  ].map((d) => (x.weak && y.weak ? d : '–'))
}

function headline(s: r.AttemptStats, other: r.AttemptStats | null): string {
  const { weak } = extremes(s)
  if (!other) {
    return `Você fez ${s.score}% (${s.attempt.correct} de ${s.attempt.total}). ${s.missing ? `Faltaram ${r.plural(s.missing, 'certa', 'certas')} para a meta.` : 'Meta atingida.'}${weak ? ` O menor acerto foi em ${weak.section}.` : ''}`
  }
  const d = s.score - other.score
  return `${d === 0 ? 'Mesma nota' : `${r.plural(Math.abs(d), 'ponto', 'pontos')} ${d > 0 ? 'acima' : 'abaixo'}`} em relação a ${examName(other.attempt.title)} de ${r.shortDate(other.attempt.day)} (${other.score}% → ${s.score}%).`
}

function Domains({ s, other }: { s: r.AttemptStats; other: r.AttemptStats | null }) {
  const th = `px-1.5 py-2 text-right text-xs font-semibold first:text-left ${muted}`
  const td = `px-1.5 py-2.5 text-right first:text-left ${line}`
  const theirs = new Map(other?.sections.map((x) => [x.section, x]))
  const changed = other && other.attempt.exam_id === s.attempt.exam_id ? r.changedQuestions(s, other) : null
  return (
    <Section title="Por domínio" sub="Acertos e tempo médio por questão. Pulada conta como erro.">
      <table className="w-full text-[13px] md:text-sm">
        <thead><tr>
          {(other ? ['Domínio', 'Acerto: esta', 'Acerto: outra', 'Diferença', 'Tempo: esta', 'Tempo: outra'] : ['Domínio', 'Certas', 'Acerto', 'Tempo médio', 'Erros com confiança'])
            .map((c, i) => <th key={c} scope="col" className={`${th} ${other && i === 5 ? 'max-md:hidden' : ''}`}>{c}</th>)}
        </tr></thead>
        <tbody>
          {s.sections.map((x) => {
            const o = theirs.get(x.section)
            const name = <td className={td}><span className="md:hidden" title={x.section}>{r.sectionCode(x.section)}</span><span className="max-md:hidden">{x.section}</span></td>
            return other ? (
              <tr key={x.section}>{name}
                <td className={`${td} font-bold`}>{x.pct}%</td><td className={td}>{o ? `${o.pct}%` : '–'}</td>
                <td className={`${td} font-bold`}>{gap(x.pct, o?.pct ?? null, ' pts')}</td>
                <td className={`${td} font-bold`}>{r.mmss(x.avg)}</td><td className={`${td} max-md:hidden`}>{r.mmss(o?.avg ?? null)}</td>
              </tr>
            ) : (
              <tr key={x.section}>{name}
                <td className={td}>{x.right} de {x.total}</td><td className={`${td} font-bold`}>{x.pct}%</td>
                <td className={td}>{r.mmss(x.avg)}</td><td className={td}>{x.confidentWrong}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {changed && changed.common > 0 && (
        <p className="mt-4 rounded-[10px] bg-zinc-100 p-3 text-sm dark:bg-zinc-800">
          É o mesmo simulado: {r.plural(changed.gained, 'questão que você acertou aqui estava errada lá', 'questões que você acertou aqui estavam erradas lá')}, e {r.plural(changed.lost, 'fez o caminho contrário', 'fizeram o caminho contrário')}.
        </p>
      )}
    </Section>
  )
}

function Times({ h, s }: { h: History; s: r.AttemptStats }) {
  const [picked, setPicked] = useState(0)
  const max = Math.max(...s.items.map((i) => i.answer?.seconds ?? 0), 1)
  const item = s.items[picked]
  const describe = (i: r.AttemptItem) => `Questão ${i.position} · ${r.sectionCode(i.section)} · ${i.answer ? `${i.answer.correct ? 'certa' : 'errada'} · ${r.mmss(i.answer.seconds)} · ${CONF_LABEL[i.answer.confidence ?? 'unmarked']}` : 'pulada'}`
  return (
    <Section title="Tempo em cada questão" sub="Uma barra por questão da tentativa escolhida. Toque em uma barra.">
      <div role="group" aria-label="Tempo por questão" className="flex h-36 items-end gap-0.5 overflow-x-auto">
        {s.items.map((i, k) => (
          <button key={i.position} onClick={() => setPicked(k)} aria-label={describe(i)} aria-pressed={k === picked}
            className={`min-w-2 flex-1 rounded-t-sm ${i.answer?.correct ? rightFill : wrongFill} ${k === picked ? 'ring-2 ring-violet-700 dark:ring-violet-400' : ''}`}
            style={{ height: `${Math.max(((i.answer?.seconds ?? 0) / max) * 100, 3)}%` }} />
        ))}
      </div>
      <div className={`mt-2 flex gap-4 text-xs ${muted}`}><span>Cinza: certa</span><span>Laranja: errada ou pulada</span><span>Altura: tempo</span></div>
      {item && (
        <div className="mt-3.5" role="status">
          <p className="text-[15px] font-semibold">{describe(item)}</p>
          {h.questions[item.question_id] && <p className={`text-sm ${muted}`}>{h.questions[item.question_id].title}</p>}
          <Link to={`/attempts/${s.attempt.id}`} className="inline-block py-2 text-sm underline">Abrir esta tentativa</Link>
        </div>
      )}
    </Section>
  )
}

function Body({ h }: { h: History }) {
  const [id, setId] = useState<number | null>(null)
  const [comparing, setComparing] = useState(false)
  const [otherId, setOtherId] = useState<number | null>(null)
  const attempt = h.attempts.find((a) => a.id === id) ?? h.attempts[0]
  const others = h.attempts.filter((a) => a.id !== attempt?.id)
  const otherAttempt = comparing ? others.find((a) => a.id === otherId) ?? others[0] : undefined
  const s = attempt ? r.attemptStats(h, attempt) : null
  const other = otherAttempt ? r.attemptStats(h, otherAttempt) : null
  return (
    <>
      <Link to="/dashboard" className="self-start py-1 text-sm underline">‹ Voltar ao relatório</Link>
      <h1 className="text-[22px] font-bold">Tentativas</h1>
      {!s ? <p className={muted}>Nenhum simulado finalizado ainda.</p> : (
        <>
          <Section title="Escolha a tentativa" sub="Simulados finalizados, do mais recente ao mais antigo">
            <div className="flex max-h-[340px] flex-wrap gap-2.5 overflow-y-auto p-0.5">
              {h.attempts.map((a) => (
                <button key={a.id} aria-pressed={a.id === s.attempt.id} onClick={() => setId(a.id)} className={`flex-[1_1_200px] rounded-xl border p-3.5 text-left text-sm ${selectable(a.id === s.attempt.id)}`}>
                  <div className="font-bold">{examName(a.title)}</div>
                  <div className={`text-[13px] ${muted}`}>{r.shortDate(a.day)}</div>
                  <div className="mt-1.5 text-[22px] font-bold">{a.total ? Math.round((100 * a.correct) / a.total) : 0}%</div>
                  <div className={`text-[13px] ${muted}`}>{r.hours(r.totalSeconds(h.answers.filter((x) => x.attempt_id === a.id)))}</div>
                </button>
              ))}
            </div>
            {others.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button aria-pressed={comparing} onClick={() => setComparing(!comparing)} className="min-h-11 rounded-[10px] border border-zinc-400 px-4 text-sm font-semibold dark:border-zinc-600">
                  {comparing ? 'Fechar comparação' : 'Comparar com outra tentativa'}
                </button>
                {comparing && others.map((a) => <Chip key={a.id} selected={a.id === otherAttempt?.id} onClick={() => setOtherId(a.id)}>{examName(a.title)} ({r.shortDate(a.day)})</Chip>)}
              </div>
            )}
          </Section>
          <section className={`${card} !border-violet-300 !bg-violet-50 dark:!border-violet-900 dark:!bg-violet-950/40`}>
            <p className="text-xl font-bold leading-snug md:text-2xl">{headline(s, other)}</p>
          </section>
          <KpiGrid items={kpis(s)} diffs={other ? diffs(s, other) : undefined} />
          <Domains s={s} other={other} />
          <Times key={s.attempt.id} h={h} s={s} />
        </>
      )}
    </>
  )
}

export default function Attempts() {
  return <WithHistory>{(h) => <Body h={h} />}</WithHistory>
}
