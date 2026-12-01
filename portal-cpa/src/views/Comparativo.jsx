// Comparativo entre ciclos da CPA (ex.: 2026/1 × 2026/2): o que melhorou e o que piorou, em todos os cursos,
// por dimensão, curso a curso, setores e pergunta a pergunta. Tudo calculado do mesmo jeito nos dois ciclos.
import { useEffect, useMemo, useState } from 'react'
import { DIMENSOES, SATISFACAO, MODALIDADE_LABEL } from '../lib/config.js'
import { mediasPorDimensao, rotuloCurso } from '../lib/escopo.js'
import { resultadosGerais, rotuloCiclo } from '../lib/dados.js'
import { fmtNota, fmtInt, nomeCurto } from '../lib/cpa.js'
import { Erro } from '../components/ui.jsx'

const LIMIAR = 0.05 // abaixo disso, a variação conta como estável

function Delta({ d, casas = 2 }) {
  if (d == null) return <span className="dlt igual">—</span>
  if (Math.abs(d) < 0.005) return <span className="dlt igual">= 0,00</span>
  return <span className={'dlt ' + (d > 0 ? 'sobe' : 'desce')}>{d > 0 ? '▲ +' : '▼ −'}{fmtNota(Math.abs(d), casas)}</span>
}

const diff = (a, b) => (a == null || b == null ? null : b - a)
const media = (xs) => {
  const v = xs.filter((x) => typeof x === 'number' && !Number.isNaN(x))
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null
}
const classe = (d) => (d == null || Math.abs(d) < LIMIAR ? '' : d > 0 ? 'bg-sobe' : 'bg-desce')

export default function Comparativo({ perfil, base, escopo }) {
  const ciclos = base.ciclos
  const [b, setB] = useState(ciclos[0])
  const [a, setA] = useState(ciclos[1] || null)
  const [alcance, setAlcance] = useState('todos') // todos | meus
  const [mod, setMod] = useState('')
  const [busca, setBusca] = useState('')
  const [ordem, setOrdem] = useState('pior')
  const [geraisCarregados, setGerais] = useState(null)
  const [erro, setErro] = useState(null)

  const A = a ? base.porCiclo[a] : null
  const B = base.porCiclo[b]
  const ids = useMemo(() => {
    const todos = base.cursos.map((c) => c.id)
    return alcance === 'meus' && !perfil.global ? escopo : todos
  }, [alcance, base.cursos, escopo, perfil.global])

  useEffect(() => {
    if (!a) return
    let vivo = true
    Promise.all([resultadosGerais(a), resultadosGerais(b)])
      .then(([ga, gb]) => vivo && setGerais({ chave: a + '|' + b, a: ga, b: gb }))
      .catch((e) => vivo && setErro(e))
    return () => { vivo = false }
  }, [a, b])

  const gerais = geraisCarregados?.chave === a + '|' + b ? geraisCarregados : null

  const dados = useMemo(() => {
    if (!A || !B) return null
    const porId = Object.fromEntries(base.cursos.map((c) => [c.id, c]))
    const nos2 = ids.filter((id) => A.notas[id] && B.notas[id])
    const ma = mediasPorDimensao(A.notas, nos2)
    const mb = mediasPorDimensao(B.notas, nos2)
    const linhas = ids
      .filter((id) => porId[id] && (A.notas[id] || B.notas[id]))
      .map((id) => {
        const na = A.notas[id] || {}, nb = B.notas[id] || {}
        const ga = media(DIMENSOES.map((d) => na[d])), gb = media(DIMENSOES.map((d) => nb[d]))
        return {
          id, c: porId[id], na, nb, ga, gb, dg: diff(ga, gb),
          ra: A.respondentes[id], rb: B.respondentes[id],
          so: !A.notas[id] ? b : !B.notas[id] ? a : null,
        }
      })
    const comp = linhas.filter((l) => l.dg != null)
    const subiram = comp.filter((l) => l.dg >= LIMIAR).length
    const desceram = comp.filter((l) => l.dg <= -LIMIAR).length
    // Curso × dimensão: maiores avanços e quedas
    const pares = []
    // Só as 5 dimensões de 1 a 5 (Satisfação Geral, de 0 a 10, distorceria o ranking)
    for (const l of comp) for (const d of DIMENSOES) {
      const x = diff(l.na[d], l.nb[d])
      if (x != null) pares.push({ l, d, x })
    }
    pares.sort((p, q) => q.x - p.x)
    const porDim = [...DIMENSOES, SATISFACAO].map((d) => {
      const ds = comp.map((l) => diff(l.na[d], l.nb[d])).filter((x) => x != null)
      return { d, a: ma[d], b: mb[d], x: diff(ma[d], mb[d]), sobe: ds.filter((x) => x >= LIMIAR).length, desce: ds.filter((x) => x <= -LIMIAR).length }
    })
    const respA = nos2.reduce((s, id) => s + (A.respondentes[id] || 0), 0)
    const respB = nos2.reduce((s, id) => s + (B.respondentes[id] || 0), 0)
    return { linhas, comp, subiram, desceram, pares, porDim, ma, mb, respA, respB }
  }, [A, B, a, b, base.cursos, ids])

  // Setores e perguntas: média de cada pergunta nos dois ciclos (mesma regra nos dois)
  const perguntas = useMemo(() => {
    if (!gerais) return null
    const chave = (r) => r.survey_id + '|' + String(r.pergunta || '').replace(/\s+/g, ' ').trim().toLowerCase()
    const mapa = new Map()
    for (const r of gerais.a) if (r.n > 0) mapa.set(chave(r), { r, va: r.soma / r.n })
    const out = []
    for (const r of gerais.b) {
      const x = mapa.get(chave(r))
      if (x && r.n > 0) out.push({ pesquisa: r.pesquisa, pergunta: r.pergunta, escala: r.escala, va: x.va, vb: r.soma / r.n, d: r.soma / r.n - x.va })
    }
    return out
  }, [gerais])

  const setores = useMemo(() => {
    if (!perguntas) return null
    const lista = base.porCiclo['2026.1']?.setorPerguntas || []
    const porPerg = new Map(perguntas.map((p) => [String(p.pergunta).replace(/\s+/g, ' ').trim().toLowerCase(), p]))
    return base.setores.map((s) => {
      const ps = lista.filter((p) => p.setor_id === s.id).map((p) => porPerg.get(p.pergunta.replace(/\s+/g, ' ').trim().toLowerCase())).filter(Boolean)
      const va = media(ps.map((p) => p.va)), vb = media(ps.map((p) => p.vb))
      return { s, va, vb, d: diff(va, vb), n: ps.length }
    }).filter((x) => x.n > 0).sort((p, q) => p.d - q.d)
  }, [perguntas, base.porCiclo, base.setores])

  if (ciclos.length < 2 || !a)
    return (
      <>
        <div className="cab"><div className="txt">
          <div className="eyebrow">Comparativo entre ciclos</div>
          <h1>O comparativo aparece quando o segundo ciclo for importado.</h1>
          <p className="muted">Hoje o Portal tem só {rotuloCiclo(ciclos[0])}. Importe as respostas de 2026/2 em CPA → Importar respostas: as notas de 2026/1, os comentários e os planos continuam exatamente como estão, e esta página passa a mostrar o que melhorou e o que piorou em cada curso.</p>
        </div></div>
      </>
    )

  const modalidades = [...new Set(base.cursos.map((c) => c.modalidade))].sort()
  const t = busca.trim().toLowerCase()
  const linhas = (dados?.linhas || [])
    .filter((l) => (!mod || l.c.modalidade === mod) && (!t || rotuloCurso(l.c).toLowerCase().includes(t)))
    .sort((p, q) => (ordem === 'nome' ? rotuloCurso(p.c).localeCompare(rotuloCurso(q.c), 'pt-BR') : ordem === 'melhor' ? (q.dg ?? -9) - (p.dg ?? -9) : (p.dg ?? 9) - (q.dg ?? 9)))
  const opcoes = ciclos.map((c) => <option key={c} value={c}>{rotuloCiclo(c)}</option>)
  const sobePerg = perguntas ? [...perguntas].sort((p, q) => q.d - p.d).filter((p) => p.d > 0).slice(0, 8) : []
  const descePerg = perguntas ? [...perguntas].sort((p, q) => p.d - q.d).filter((p) => p.d < 0).slice(0, 8) : []

  return (
    <>
      <div className="cab">
        <div className="txt">
          <div className="eyebrow">Comparativo entre ciclos · todos os cursos</div>
          <h1>{rotuloCiclo(a)} × {rotuloCiclo(b)}: o que melhorou e o que precisa de atenção.</h1>
          <p className="muted">Mesma regra de cálculo nos dois ciclos: média de 1 a 5 de cada dimensão, só com o questionário do modelo de oferta do curso e sem o “Não sei / Não utilizo”. Satisfação Geral vai de 0 a 10. Variações menores que {fmtNota(LIMIAR)} contam como estáveis.</p>
        </div>
      </div>

      <div className="cmp-filtros">
        <label>De <select value={a} onChange={(e) => setA(e.target.value)}>{opcoes}</select></label>
        <label>para <select value={b} onChange={(e) => setB(e.target.value)}>{opcoes}</select></label>
        {!perfil.global && escopo.length > 0 && (
          <div className="seg" role="group" aria-label="Cursos">
            <button aria-pressed={alcance === 'todos'} onClick={() => setAlcance('todos')}>Todos os cursos</button>
            <button aria-pressed={alcance === 'meus'} onClick={() => setAlcance('meus')}>Meus cursos</button>
          </div>
        )}
      </div>

      {a === b ? <p className="aviso">Escolha dois ciclos diferentes.</p> : dados && (
        <>
          <div className="cmp-kpis">
            <div><b>{fmtInt(dados.comp.length)}</b><span>cursos avaliados nos dois ciclos</span></div>
            <div className="sobe"><b>{fmtInt(dados.subiram)}</b><span>melhoraram na média das 5 dimensões</span></div>
            <div className="desce"><b>{fmtInt(dados.desceram)}</b><span>pioraram na média das 5 dimensões</span></div>
            <div><b>{fmtInt(dados.comp.length - dados.subiram - dados.desceram)}</b><span>ficaram estáveis</span></div>
            <div><b>{fmtNota(dados.mb[SATISFACAO])}</b><span>Satisfação Geral em {rotuloCiclo(b)} <Delta d={diff(dados.ma[SATISFACAO], dados.mb[SATISFACAO])} /></span></div>
            <div><b>{fmtInt(dados.respB)}</b><span>alunos responderam em {rotuloCiclo(b)} ({fmtInt(dados.respA)} em {rotuloCiclo(a)})</span></div>
          </div>

          <section className="card">
            <div className="card-h"><div className="t">
              <h2>Por dimensão</h2>
              <p className="muted small">Média simples dos cursos avaliados nos dois ciclos.</p>
            </div></div>
            <div className="rolagem">
              <table className="tabela cmp-tab">
                <thead><tr><th>Dimensão</th><th className="n">{rotuloCiclo(a)}</th><th className="n">{rotuloCiclo(b)}</th><th className="n">Variação</th><th className="n">Cursos que melhoraram</th><th className="n">Cursos que pioraram</th></tr></thead>
                <tbody>
                  {dados.porDim.map((x) => (
                    <tr key={x.d}>
                      <td>{x.d}{x.d === SATISFACAO && <small className="muted"> (0 a 10)</small>}</td>
                      <td className="n">{fmtNota(x.a)}</td><td className="n"><b>{fmtNota(x.b)}</b></td>
                      <td className={'n ' + classe(x.x)}><Delta d={x.x} /></td>
                      <td className="n">{fmtInt(x.sobe)}</td><td className="n">{fmtInt(x.desce)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="cmp-duas">
            <div className="card">
              <div className="card-h"><div className="t"><h2>Maiores avanços</h2><p className="muted small">Curso e dimensão que mais subiram.</p></div></div>
              <ul className="cmp-lista">
                {dados.pares.filter((p) => p.x >= LIMIAR).slice(0, 10).map((p) => (
                  <li key={p.l.id + p.d}><span>{rotuloCurso(p.l.c)}<small>{p.d}: {fmtNota(p.l.na[p.d])} → {fmtNota(p.l.nb[p.d])}</small></span><Delta d={p.x} /></li>
                ))}
              </ul>
            </div>
            <div className="card">
              <div className="card-h"><div className="t"><h2>Maiores quedas</h2><p className="muted small">Onde vale começar os planos de melhoria.</p></div></div>
              <ul className="cmp-lista">
                {[...dados.pares].reverse().filter((p) => p.x <= -LIMIAR).slice(0, 10).map((p) => (
                  <li key={p.l.id + p.d}><span>{rotuloCurso(p.l.c)}<small>{p.d}: {fmtNota(p.l.na[p.d])} → {fmtNota(p.l.nb[p.d])}</small></span><Delta d={p.x} /></li>
                ))}
              </ul>
            </div>
          </section>

          <section className="card">
            <div className="card-h">
              <div className="t">
                <h2>Curso a curso</h2>
                <p className="muted small">Nota de {rotuloCiclo(b)} em cada dimensão, com a variação em relação a {rotuloCiclo(a)}. Verde: melhorou; laranja: piorou.</p>
              </div>
              <div className="spacer" />
              <div className="cmp-filtros">
                <input type="search" placeholder="Buscar curso" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar curso" />
                <select value={mod} onChange={(e) => setMod(e.target.value)} aria-label="Modalidade">
                  <option value="">Todas as modalidades</option>
                  {modalidades.map((m) => <option key={m} value={m}>{MODALIDADE_LABEL[m] || m}</option>)}
                </select>
                <select value={ordem} onChange={(e) => setOrdem(e.target.value)} aria-label="Ordem">
                  <option value="pior">Mais queda primeiro</option>
                  <option value="melhor">Mais avanço primeiro</option>
                  <option value="nome">Nome do curso</option>
                </select>
              </div>
            </div>
            <div className="rolagem">
              <table className="tabela cmp-tab">
                <thead>
                  <tr>
                    <th>Curso</th><th className="n">Alunos</th>
                    {DIMENSOES.map((d) => <th key={d} className="n">{d}</th>)}
                    <th className="n">{SATISFACAO} (0 a 10)</th><th className="n">Média das 5 dimensões</th>
                  </tr>
                </thead>
                <tbody>
                  {linhas.map((l) => (
                    <tr key={l.id}>
                      <td><a href={'#/curso/' + l.id}>{rotuloCurso(l.c)}</a>{l.so && <small className="muted"> · só em {rotuloCiclo(l.so)}</small>}</td>
                      <td className="n"><div className="cmp-cel"><b>{l.rb != null ? fmtInt(l.rb) : '—'}</b><small>{l.ra != null ? fmtInt(l.ra) : '—'} antes</small></div></td>
                      {[...DIMENSOES, SATISFACAO].map((d) => {
                        const x = diff(l.na[d], l.nb[d])
                        return (
                          <td key={d} className={'n ' + classe(x)} title={`${rotuloCiclo(a)}: ${fmtNota(l.na[d])} · ${rotuloCiclo(b)}: ${fmtNota(l.nb[d])}`}>
                            <div className="cmp-cel"><b>{fmtNota(l.nb[d])}</b><Delta d={x} /></div>
                          </td>
                        )
                      })}
                      <td className={'n ' + classe(l.dg)}><div className="cmp-cel"><b>{fmtNota(l.gb)}</b><Delta d={l.dg} /></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {erro && <Erro erro={erro} />}

      {a !== b && setores?.length > 0 && (
        <section className="card">
          <div className="card-h"><div className="t">
            <h2>Setores</h2>
            <p className="muted small">Média das perguntas de cada setor no questionário de Infraestrutura e Atendimento, calculada direto das respostas importadas nos dois ciclos.</p>
          </div></div>
          <div className="rolagem">
            <table className="tabela cmp-tab">
              <thead><tr><th>Setor</th><th className="n">{rotuloCiclo(a)}</th><th className="n">{rotuloCiclo(b)}</th><th className="n">Variação</th></tr></thead>
              <tbody>
                {setores.map((x) => (
                  <tr key={x.s.id}><td>{x.s.nome}</td><td className="n">{fmtNota(x.va)}</td><td className="n"><b>{fmtNota(x.vb)}</b></td><td className={'n ' + classe(x.d)}><Delta d={x.d} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {a !== b && perguntas && (sobePerg.length > 0 || descePerg.length > 0) && (
        <section className="cmp-duas">
          <div className="card">
            <div className="card-h"><div className="t"><h2>Perguntas que mais subiram</h2><p className="muted small">Média institucional, mesma pergunta nos dois ciclos.</p></div></div>
            <ul className="cmp-lista">
              {sobePerg.map((p, i) => <li key={i}><span>{p.pergunta}<small>{nomeCurto(p.pesquisa)}: {fmtNota(p.va)} → {fmtNota(p.vb)}</small></span><Delta d={p.d} /></li>)}
            </ul>
          </div>
          <div className="card">
            <div className="card-h"><div className="t"><h2>Perguntas que mais caíram</h2><p className="muted small">Média institucional, mesma pergunta nos dois ciclos.</p></div></div>
            <ul className="cmp-lista">
              {descePerg.map((p, i) => <li key={i}><span>{p.pergunta}<small>{nomeCurto(p.pesquisa)}: {fmtNota(p.va)} → {fmtNota(p.vb)}</small></span><Delta d={p.d} /></li>)}
            </ul>
          </div>
        </section>
      )}
    </>
  )
}
