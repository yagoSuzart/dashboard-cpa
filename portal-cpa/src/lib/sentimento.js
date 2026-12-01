// Classificação simples do tom de um comentário (good | warn | bad), usada nos comentários importados de ciclos novos.
// É só uma triagem para os filtros da tela: quem decide o que vira plano é a leitura do coordenador.
import { normalizarTexto } from './criticos.js'

const FORTE = ['pessim', 'horrivel', 'horrend', 'ridicul', 'absurd', 'descaso', 'desrespeit', 'nao recomendo', 'vergonh', 'lament', 'decepcion', 'sucatead', 'precari', 'odeio', 'pior ', 'nunca responde', 'falta de respeito', 'abandon']
const ALERTA = ['ruim', 'fraco', 'fraca', 'insuficiente', 'demora', 'demorad', 'falta', 'faltam', 'faltou', 'trava', 'travando', 'dificil', 'dificuldade', 'problema', 'melhorar', 'melhoria', 'poderia', 'deveria', 'precisa', 'nao gost', 'reclam', 'atras', 'confus', 'caro', 'cara ', 'quebrad', 'sujo', 'suja', 'calor', 'barulho', 'lento', 'lenta', 'nao funciona', 'erro', 'deixa a desejar', 'mas ']
const BOM = ['otim', 'excelent', 'muito bom', 'muito boa', 'bom', 'boa', 'parabens', 'gosto', 'gostei', 'adoro', 'amo ', 'satisfeit', 'maravilh', 'incrivel', 'perfeit', 'nota 10', 'top', 'atencios', 'dedicad', 'competent', 'obrigad', 'recomendo', 'excepcional', 'show']

// Comentários vazios de conteúdo ("nada", "ok", "-") não entram
const VAZIOS = new Set(['nada', 'nenhum', 'nenhuma', 'nao', 'n', 'ok', 'na', 'n/a', 'sem comentarios', 'sem comentario', 'nada a declarar', 'nada a acrescentar', 'nao tenho', 'sem sugestoes', 'sem sugestao', 'tudo certo', 'x', '.', '-', '--', '...'])

export function comentarioVazio(texto) {
  const t = normalizarTexto(texto).replace(/[!.,;:]+$/g, '').trim()
  return t.length < 3 || VAZIOS.has(t)
}

export function classificarSentimento(texto) {
  const t = ' ' + normalizarTexto(texto) + ' '
  if (FORTE.some((k) => t.includes(k))) return 'bad'
  if (ALERTA.some((k) => t.includes(k))) return 'warn'
  if (BOM.some((k) => t.includes(k))) return 'good'
  return 'warn'
}
