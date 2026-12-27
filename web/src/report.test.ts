import { describe, expect, it } from 'vitest'
import type { History, HistoryAnswer } from './api'
import { attemptStats, bars, changedQuestions, defaultDay, kpis, missedQuestions, questionRows, reviewSets, slice, story, streakUntil } from './report'

const answer = (question_id: number, day: string, correct: boolean, over: Partial<HistoryAnswer> = {}): HistoryAnswer =>
  ({ attempt_id: 1, question_id, section: 'Domain 1: Dados', correct, confidence: 'confident', seconds: 60, day, ...over })

const history = (answers: HistoryAnswer[], over: Partial<History> = {}): History => ({
  today: '2026-12-24', answers, questions: {}, attempts: [], queue: [], review_counts: { any_wrong: 0, lucky_guess: 0 }, projection: null,
  readiness: { ready: false, streak: 0, needed: 3, attempts: 0, recent_mean: null }, ...over,
})

const h = history([
  answer(1, '2026-12-16', true),
  answer(1, '2026-12-23', false, { section: 'Domain 2: Apps' }),
  answer(2, '2026-12-23', true, { confidence: 'guess', seconds: null }),
  answer(3, '2026-12-23', false, { confidence: 'educated_guess', seconds: 120 }),
  answer(4, '2026-12-23', false),
])

describe('um dia', () => {
  it('abre no último dia estudado e conta a história dele', () => {
    expect(defaultDay(h)).toBe('2026-12-23')
    const s = slice(h, 'day', '2026-12-23')
    expect(story('day', s)).toEqual({
      headline: 'Você acertou 1 de 4 (25%). 2 dos 3 erros foram em Domain 1: Dados.',
      context: '75 pontos abaixo do mesmo dia da semana anterior (100% em 1 questão).',
    })
    const k = Object.fromEntries(kpis(h, 'day', s).map((x) => [x.label, x.value]))
    expect(k['Média por questão']).toBe('1:20') // a resposta sem tempo não entra na média
    expect(k['Erros com confiança']).toBe('2')
    expect(k['Domínio mais fraco']).toBe('Domain 1')
    expect(missedQuestions(s.answers)).toEqual([1, 3, 4])
  })

  it('diz quando não houve estudo, e hoje sem estudo não quebra a sequência dos dias anteriores', () => {
    expect(story('day', slice(h, 'day', '2026-12-24')).headline).toBe('Você não estudou neste dia.')
    expect(defaultDay(history([]))).toBe('2026-12-24')
    expect(streakUntil(h.answers, '2026-12-23')).toBe(1)
    expect(streakUntil(h.answers, '2026-12-24')).toBe(0)
  })

  it('põe o erro com confiança no topo', () => {
    const rows = questionRows('day', slice(h, 'day', '2026-12-23').answers, 'all')
    expect(rows.map((x) => x.question_id)).toEqual([1, 4, 3, 2])
  })
})

describe('revisões do período', () => {
  it('separa erros, chutes, erros com confiança e palpites só com o que está no período', () => {
    const sets = (period: 'day' | 'all', day: string) => reviewSets(slice(h, period, day).answers).map((x) => [x.key, x.ids])
    expect(sets('day', '2026-12-23')).toEqual([['wrong', [1, 3, 4]], ['guess', [2]], ['confident_wrong', [1, 4]], ['educated_guess', [3]]])
    expect(sets('day', '2026-12-16')).toEqual([['wrong', []], ['guess', []], ['confident_wrong', []], ['educated_guess', []]])
    expect(sets('all', '2026-12-23')[0]).toEqual(['wrong', [1, 3, 4]]) // a mesma Question errada duas vezes conta uma
  })
})

describe('período', () => {
  it('compara com os dias anteriores do mesmo tamanho', () => {
    const s = slice(h, '7', '2026-12-23')
    expect([s.from, s.to, s.answers.length, s.previous.length]).toEqual(['2026-12-18', '2026-12-24', 4, 1])
    expect(story('7', s).context).toBe('75 pontos abaixo dos 7 dias anteriores (100%).')
    expect(bars('7', s)).toHaveLength(7)
  })

  it('em Tudo agrupa as barras por semana e as questões por Question', () => {
    const s = slice(h, 'all', '2026-12-23')
    expect(s.from).toBe('2026-12-16')
    expect(bars('all', s)).toEqual([{ from: '2026-12-16', pct: 100 }, { from: '2026-12-23', pct: 25 }])
    const rows = questionRows('all', s.answers, 'wrong')
    expect(rows.map((x) => [x.question_id, x.answers.length, x.wrong])).toEqual([[1, 2, 1], [4, 1, 1], [3, 1, 1]])
    expect(story('all', s).context).toBe('Ainda não há duas semanas para comparar.')
  })

  it('não quebra sem nenhuma resposta', () => {
    const s = slice(history([]), 'all', '2026-12-24')
    expect(story('all', s).headline).toBe('Você não estudou neste período.')
    expect(kpis(history([]), 'all', s)).toHaveLength(10)
  })
})

describe('tentativas', () => {
  const attempt = (id: number, correct: number) => ({ id, exam_id: 10, title: 'c / S1', mode: 'exam', day: '2026-12-20', total: 3, correct, questions: [[1, 'A'], [2, 'A'], [3, 'B']] as [number, string][] })
  const data = history([
    answer(1, '2026-12-20', true, { section: 'A' }), answer(2, '2026-12-20', false, { section: 'A' }),
    answer(1, '2026-12-20', false, { section: 'A', attempt_id: 2 }), answer(2, '2026-12-20', true, { section: 'A', attempt_id: 2 }),
    answer(3, '2026-12-20', true, { section: 'B', attempt_id: 2 }),
  ])

  it('conta a pulada como erro', () => {
    const s = attemptStats(data, attempt(1, 1))
    expect([s.score, s.missing, s.answers.length]).toEqual([33, 2, 2])
    expect(s.sections.map((x) => [x.section, x.right, x.total, x.pct])).toEqual([['A', 1, 2, 50], ['B', 0, 1, 0]])
  })

  it('mostra o que mudou entre duas tentativas', () => {
    expect(changedQuestions(attemptStats(data, attempt(2, 2)), attemptStats(data, attempt(1, 1)))).toEqual({ common: 3, gained: 2, lost: 1 })
  })
})
