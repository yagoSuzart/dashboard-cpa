// Período de corte, no topo de todas as telas: "Todas", "2026/2", "2026/1"…
// Escolher um ciclo mostra as notas, comentários e planos só dele; "Todas" mostra as notas do mais recente
// (com a comparação ao anterior) e junta comentários e planos de todos os ciclos.
import { rotuloCiclo } from '../lib/dados.js'

export default function PeriodoCorte({ ciclos, valor, onEscolher }) {
  const opcoes = ciclos.length > 1 ? [null, ...ciclos] : ciclos
  return (
    <div className="periodo-corte">
      <span className="pc-rot">Período de corte</span>
      <div className="pc-ops" role="group" aria-label="Período de corte">
        {opcoes.map((c) => (
          <button key={c || 'todas'} type="button" aria-pressed={valor === c} onClick={() => onEscolher(c || '')}>
            {rotuloCiclo(c)}
          </button>
        ))}
      </div>
      <span className="pc-info">
        {ciclos.length === 1
          ? `Por enquanto só ${rotuloCiclo(ciclos[0])} está no Portal. O próximo ciclo aparece aqui assim que as respostas forem importadas em CPA → Importar respostas.`
          : valor
          ? `Notas, comentários e planos de ${rotuloCiclo(valor)}.`
          : `Notas de ${rotuloCiclo(ciclos[0])} comparadas a ${rotuloCiclo(ciclos[1])}; comentários e planos de todos os ciclos.`}
      </span>
    </div>
  )
}
