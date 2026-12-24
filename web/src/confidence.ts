export type Confidence = 'confident' | 'educated_guess' | 'guess'

export const CONFIDENCE: { key: Confidence; label: string; definition: string }[] = [
  { key: 'confident', label: 'Confiança', definition: 'Acho que sei a resposta, porque me lembro dos estudos, mesmo que elimine alternativas.' },
  { key: 'educated_guess', label: 'Palpite informado', definition: 'Não sei a resposta, mas chego a uma eliminando alternativas e lendo o enunciado com atenção.' },
  { key: 'guess', label: 'Chute', definition: 'Não sei a resposta e só estou chutando.' },
]

export const CONF_LABEL: Record<string, string> = {
  ...Object.fromEntries(CONFIDENCE.map((c) => [c.key, c.label])),
  unmarked: 'Sem marcação',
}
