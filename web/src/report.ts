// Contas do relatório e das tentativas. Funções puras sobre as Answers que a API entrega.
import type { History, HistoryAnswer, HistoryAttempt } from './api'

export const TARGET = 0.8 // espelha metrics.READY_RATIO

export type Period = 'day' | '7' | '15' | 'all'

export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)
export const dayRange = (from: string, to: string) => Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i))
export const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
export const weekday = (iso: string) => ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(`${iso}T00:00:00Z`).getUTCDay()]

export const mmss = (s: number | null) => (s == null ? '–' : `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`)
export function hours(s: number): string {
  const min = Math.floor(s / 60)
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}`
}
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`
/** "Domain 1: Dados" -> "Domain 1". Sem dois-pontos, o nome inteiro. */
export const sectionCode = (s: string) => s.split(':')[0]

export const totalSeconds = (l: HistoryAnswer[]) => l.reduce((n, a) => n + (a.seconds ?? 0), 0)
export function avgSeconds(l: HistoryAnswer[]): number | null {
  const timed = l.filter((a) => a.seconds != null)
  return timed.length ? totalSeconds(timed) / timed.length : null
}
export const rightCount = (l: HistoryAnswer[]) => l.filter((a) => a.correct).length
/** Acerto em % inteiro. */
export const rate = (l: HistoryAnswer[]) => (l.length ? Math.round((100 * rightCount(l)) / l.length) : null)
export const confidentWrong = (l: HistoryAnswer[]) => l.filter((a) => !a.correct && a.confidence === 'confident').length
export const missedQuestions = (l: HistoryAnswer[]) => [...new Set(l.filter((a) => !a.correct).map((a) => a.question_id))]

/** Revisões do dia ou período escolhido: cada uma com as Questions (sem repetir) que tiveram ao menos uma Answer assim. */
export function reviewSets(l: HistoryAnswer[]): { key: string; label: string; ids: number[] }[] {
  const ids = (test: (a: HistoryAnswer) => boolean) => [...new Set(l.filter(test).map((a) => a.question_id))]
  return [
    { key: 'wrong', label: 'Erros', ids: missedQuestions(l) },
    { key: 'guess', label: 'Chutes', ids: ids((a) => a.confidence === 'guess') },
    { key: 'confident_wrong', label: 'Erros com confiança', ids: ids((a) => !a.correct && a.confidence === 'confident') },
    { key: 'educated_guess', label: 'Palpites informados', ids: ids((a) => a.confidence === 'educated_guess') },
  ]
}

export type SectionRow = { section: string; answered: number; right: number; wrong: number; pct: number; avg: number | null }
export function bySection(l: HistoryAnswer[]): SectionRow[] {
  const groups = new Map<string, HistoryAnswer[]>()
  for (const a of l) groups.set(a.section, [...(groups.get(a.section) ?? []), a])
  return [...groups].map(([section, g]) => ({
    section, answered: g.length, right: rightCount(g), wrong: g.length - rightCount(g), pct: rate(g)!, avg: avgSeconds(g),
  }))
}
/** Mais erros primeiro (leitura de um dia). */
export const mostWrong = (rows: SectionRow[]) => [...rows].sort((a, b) => b.wrong - a.wrong || a.section.localeCompare(b.section))
/** Menor acerto primeiro (leitura de um período). */
export const weakest = (rows: SectionRow[]) => [...rows].sort((a, b) => a.pct - b.pct || b.wrong - a.wrong)

/** O dia que o relatório abre: o último estudado nos últimos 14 dias, senão hoje. */
export function defaultDay(h: History): string {
  const oldest = addDays(h.today, -13)
  const last = h.answers.reduce((m, a) => (a.day > m ? a.day : m), '')
  return last >= oldest ? last : h.today
}

export function streakUntil(answers: HistoryAnswer[], day: string): number {
  const studied = new Set(answers.map((a) => a.day))
  let n = 0
  while (studied.has(addDays(day, -n))) n++
  return n
}

export type Slice = {
  from: string; to: string
  answers: HistoryAnswer[]
  previous: HistoryAnswer[] // um dia: o mesmo dia da semana anterior; 7/15 dias: o período anterior
}
export function slice(h: History, period: Period, day: string): Slice {
  const first = h.answers.reduce((m, a) => (a.day < m ? a.day : m), h.today)
  const to = period === 'day' ? day : h.today
  const from = period === 'day' ? day : period === 'all' ? first : addDays(h.today, 1 - Number(period))
  const within = (a: string, b: string) => h.answers.filter((x) => x.day >= a && x.day <= b)
  const previous = period === 'day' ? within(addDays(day, -7), addDays(day, -7))
    : period === 'all' ? [] : within(addDays(from, -Number(period)), addDays(from, -1))
  return { from, to, answers: within(from, to), previous }
}

/** Acerto na primeira e na última semana do histórico; null se não houver duas semanas separadas. */
export function firstLastWeek(s: Slice): { first: number; last: number } | null {
  if (daysBetween(s.from, s.to) < 13) return null
  const first = rate(s.answers.filter((a) => a.day <= addDays(s.from, 6)))
  const last = rate(s.answers.filter((a) => a.day >= addDays(s.to, -6)))
  return first == null || last == null ? null : { first, last }
}

export function story(period: Period, s: Slice): { headline: string; context: string } {
  const { answers, previous } = s
  const acc = rate(answers)
  if (acc == null) {
    return period === 'day'
      ? { headline: 'Você não estudou neste dia.', context: 'Escolha outro dia acima.' }
      : { headline: 'Você não estudou neste período.', context: 'Escolha um período maior.' }
  }
  const right = rightCount(answers), prev = rate(previous)
  if (period === 'day') {
    const wrong = answers.length - right, top = mostWrong(bySection(answers))[0]
    const errors = !wrong ? 'Nenhum erro.' : wrong === 1 ? `O único erro foi em ${top.section}.`
      : `${top.wrong} dos ${wrong} erros foram em ${top.section}.`
    const context = prev == null ? 'Sem o mesmo dia da semana anterior para comparar.'
      : `${acc === prev ? 'Igual ao' : `${plural(Math.abs(acc - prev), 'ponto', 'pontos')} ${acc > prev ? 'acima' : 'abaixo'} do`} mesmo dia da semana anterior (${prev}% em ${plural(previous.length, 'questão', 'questões')}).`
    return { headline: `Você acertou ${right} de ${answers.length} (${acc}%). ${errors}`, context }
  }
  const lead = period === 'all' ? `Desde ${shortDate(s.from)}` : `Nos últimos ${period} dias`
  const headline = `${lead} você acertou ${acc}% (${right} de ${answers.length}). ${weakest(bySection(answers))[0].section} é onde você tem o menor acerto.`
  if (period === 'all') {
    const w = firstLastWeek(s)
    return { headline, context: w ? `Na primeira semana você acertava ${w.first}%; na última, ${w.last}%.` : 'Ainda não há duas semanas para comparar.' }
  }
  const context = prev == null ? `Sem estudo nos ${period} dias anteriores para comparar.`
    : acc === prev ? `Igual aos ${period} dias anteriores.`
      : `${plural(Math.abs(acc - prev), 'ponto', 'pontos')} ${acc > prev ? 'acima' : 'abaixo'} dos ${period} dias anteriores (${prev}%).`
  return { headline, context }
}

export type Kpi = { label: string; value: string; hint: string; bad?: boolean }
export function kpis(h: History, period: Period, s: Slice): Kpi[] {
  const { answers, previous } = s
  const acc = rate(answers), prev = rate(previous), right = rightCount(answers)
  const cw = confidentWrong(answers), guesses = answers.filter((a) => a.confidence === 'guess')
  const time = answers.some((a) => a.seconds != null) ? hours(totalSeconds(answers)) : '–'
  const p = h.projection
  const projection: Kpi = p
    ? { label: 'Nota projetada', value: `${Math.round(p.predicted * 100)}%`, hint: `faixa ${Math.round(p.low * 100)}–${Math.round(p.high * 100)}% · meta ${TARGET * 100}%`, bad: p.predicted < TARGET }
    : { label: 'Nota projetada', value: '–', hint: 'precisa de 3 simulados finalizados' }
  const r = h.readiness
  const readiness: Kpi = { label: 'Prontidão', value: r.ready ? 'Pronto' : 'Ainda não', hint: `${r.streak} de ${r.needed} simulados na meta`, bad: !r.ready }
  const sections = bySection(answers)
  const confident: Kpi = { label: 'Erros com confiança', value: String(cw), hint: 'achava que sabia', bad: cw > 0 }
  const avg: Kpi = { label: 'Média por questão', value: mmss(avgSeconds(answers)), hint: 'minutos:segundos' }

  if (period === 'day') {
    const top = mostWrong(sections)[0]
    const lucky = rightCount(guesses)
    return [
      { label: 'Acerto no dia', value: acc == null ? '–' : `${acc}%`, hint: acc == null || prev == null ? 'sem dia para comparar' : `${signed(acc - prev)} pts vs. semana passada` },
      { label: 'Questões no dia', value: String(answers.length), hint: `${plural(right, 'certa', 'certas')} · ${plural(answers.length - right, 'errada', 'erradas')}` },
      { label: 'Tempo total', value: time, hint: 'no dia' },
      avg, confident,
      { label: 'Chutes', value: String(guesses.length), hint: plural(lucky, 'deu certo', 'deram certo') },
      { label: 'Dias seguidos', value: String(streakUntil(h.answers, s.to)), hint: 'estudando até este dia' },
      projection, readiness,
      top?.wrong
        ? { label: 'Domínio mais fraco', value: sectionCode(top.section), hint: `${plural(top.wrong, 'erro', 'erros')} no dia`, bad: true }
        : { label: 'Domínio mais fraco', value: '–', hint: answers.length ? 'sem erros no dia' : 'sem estudo' },
    ]
  }

  let delta = 'sem período anterior para comparar'
  if (period === 'all') {
    const w = firstLastWeek(s)
    delta = w ? `${signed(w.last - w.first)} pts da 1ª à última semana` : 'menos de duas semanas de estudo'
  } else if (acc != null && prev != null) delta = `${signed(acc - prev)} ${Math.abs(acc - prev) === 1 ? 'pt' : 'pts'} vs. período anterior`
  const studied = new Set(answers.map((a) => a.day)).size
  const weak = weakest(sections)[0]
  return [
    { label: 'Acerto no período', value: acc == null ? '–' : `${acc}%`, hint: delta },
    { label: 'Questões', value: String(answers.length), hint: studied ? `${Math.round(answers.length / studied)} por dia estudado` : 'sem estudo' },
    { label: 'Tempo total', value: time, hint: 'no período' },
    avg, confident,
    { label: 'Chutes', value: String(guesses.length), hint: answers.length ? `${Math.round((100 * guesses.length) / answers.length)}% das respostas` : 'sem estudo' },
    { label: 'Dias estudados', value: String(studied), hint: `de ${plural(daysBetween(s.from, s.to) + 1, 'dia', 'dias')}` },
    projection, readiness,
    weak ? { label: 'Domínio mais fraco', value: sectionCode(weak.section), hint: `${weak.pct}% de acerto`, bad: true }
      : { label: 'Domínio mais fraco', value: '–', hint: 'sem estudo' },
  ]
}

/** Uma barra por dia; em "Tudo", uma por semana a partir do primeiro dia. */
export function bars(period: Period, s: Slice): { from: string; pct: number | null }[] {
  const size = period === 'all' ? 7 : 1
  const days = dayRange(s.from, s.to)
  return days.filter((_, i) => i % size === 0).map((from) => {
    const to = addDays(from, size - 1)
    return { from, pct: rate(s.answers.filter((a) => a.day >= from && a.day <= to)) }
  })
}

export function certaintyMessage(key: string, right: number, wrong: number): string {
  if (!right && !wrong) return 'Nenhuma questão marcada assim.'
  if (key === 'confident') {
    return wrong ? `${plural(wrong, 'vez você achava que sabia e errou. Revise o conceito', 'vezes você achava que sabia e errou. Revise esses conceitos')}: é o erro mais perigoso na prova.`
      : 'Tudo o que você achava que sabia estava certo.'
  }
  if (key === 'educated_guess') return `Sua eliminação funcionou em ${right} de ${right + wrong}. Vale estudar o tema para virar confiança.`
  return right ? `Acertos no chute: ${right}. Não conte como sabido; revise também.` : 'Nenhum chute deu certo. São temas para estudar do começo.'
}

export type QuestionFilter = 'wrong' | 'all' | 'confident' | 'educated_guess' | 'guess'
export const matches = (f: QuestionFilter) => (a: HistoryAnswer) => (f === 'all' ? true : f === 'wrong' ? !a.correct : a.confidence === f)
const rank = (a: HistoryAnswer) => (a.correct ? 2 : a.confidence === 'confident' ? 0 : 1)

export type QuestionRow = { question_id: number; section: string; answers: HistoryAnswer[]; wrong: number; avg: number | null }
/** Um dia: uma linha por Answer, erro com confiança primeiro. Período: uma linha por Question, mais erradas primeiro. */
export function questionRows(period: Period, answers: HistoryAnswer[], filter: QuestionFilter): QuestionRow[] {
  const row = (g: HistoryAnswer[]): QuestionRow => ({
    question_id: g[0].question_id, section: g[0].section, answers: g, wrong: g.length - rightCount(g), avg: avgSeconds(g),
  })
  if (period === 'day') return [...answers].filter(matches(filter)).sort((a, b) => rank(a) - rank(b)).map((a) => row([a]))
  const groups = new Map<number, HistoryAnswer[]>()
  for (const a of answers) groups.set(a.question_id, [...(groups.get(a.question_id) ?? []), a])
  return [...groups.values()].filter((g) => g.some(matches(filter)))
    .sort((a, b) => Math.min(...a.map(rank)) - Math.min(...b.map(rank)))
    .map(row).sort((a, b) => b.wrong - a.wrong)
}

// ---- Tentativas ----

export type AttemptItem = { position: number; question_id: number; section: string; answer: HistoryAnswer | null }
export type AttemptStats = {
  attempt: HistoryAttempt; items: AttemptItem[]; answers: HistoryAnswer[]
  score: number; missing: number; seconds: number; avg: number | null; confidentWrong: number
  informed: number | null; guesses: number; guessRate: number | null
  sections: { section: string; total: number; right: number; pct: number; avg: number | null; confidentWrong: number }[]
}
/** A pulada conta como erro, como na prova real. */
export function attemptStats(h: History, attempt: HistoryAttempt): AttemptStats {
  const answers = h.answers.filter((a) => a.attempt_id === attempt.id)
  const byQuestion = new Map(answers.map((a) => [a.question_id, a]))
  const items = attempt.questions.map(([question_id, section], i) => ({ position: i + 1, question_id, section, answer: byQuestion.get(question_id) ?? null }))
  const names = [...new Set(items.map((i) => i.section))].sort()
  const sections = names.map((section) => {
    const mine = items.filter((i) => i.section === section)
    const got = mine.flatMap((i) => (i.answer ? [i.answer] : []))
    return { section, total: mine.length, right: rightCount(got), pct: Math.round((100 * rightCount(got)) / mine.length), avg: avgSeconds(got), confidentWrong: confidentWrong(got) }
  })
  const guesses = answers.filter((a) => a.confidence === 'guess')
  return {
    attempt, items, answers, sections,
    score: attempt.total ? Math.round((100 * attempt.correct) / attempt.total) : 0,
    missing: Math.max(Math.ceil(TARGET * attempt.total - 1e-9) - attempt.correct, 0),
    seconds: totalSeconds(answers), avg: avgSeconds(answers), confidentWrong: confidentWrong(answers),
    informed: rate(answers.filter((a) => a.confidence === 'educated_guess')),
    guesses: guesses.length, guessRate: rate(guesses),
  }
}

/** Entre duas tentativas, quantas Questions em comum mudaram de resultado. */
export function changedQuestions(a: AttemptStats, b: AttemptStats): { common: number; gained: number; lost: number } {
  const other = new Map(b.items.map((i) => [i.question_id, !!i.answer?.correct]))
  const common = a.items.filter((i) => other.has(i.question_id))
  return {
    common: common.length,
    gained: common.filter((i) => i.answer?.correct && !other.get(i.question_id)).length,
    lost: common.filter((i) => !i.answer?.correct && other.get(i.question_id)).length,
  }
}
