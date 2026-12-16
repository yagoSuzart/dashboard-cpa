// CPA Docentes para a coordenação: números dos professores e todos os comentários deles, anônimos.
// Página com login; os dados vêm da função colab_docentes_coordenacao (sem data, sem perfil, ordem embaralhada).
import { useEffect, useMemo, useState } from 'react'
import { sb } from '../lib/dados.js'
import { fmtInt, fmtNota } from '../lib/cpa.js'
import { DIMS } from '../lib/proxima.js'
import { Carregando, Erro, Vazio } from '../components/ui.jsx'

const cor = (v) => (v == null ? undefined : v >= 4.3 ? 'var(--green-ink)' : v >= 4 ? 'var(--blue-ink)' : 'var(--ember)')
const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export default function CpaDocentes({ aberta = false }) {
  const [d, setD] = useState(null)
  const [erro, setErro] = useState(null)
  const [pergunta, setPergunta] = useState('')
  const [busca, setBusca] = useState('')
  const [todas, setTodas] = useState(false)

  useEffect(() => {
    sb.rpc(aberta ? 'colab_docentes_publico' : 'colab_docentes_coordenacao').then(({ data, error }) => (error ? setErro(error) : setD(data)))
  }, [aberta])

  const grupos = useMemo(() => {
    const m = new Map()
    for (const c of d?.comentarios || []) m.set(c.pergunta, (m.get(c.pergunta) || 0) + 1)
    return [...m.entries()]
  }, [d])
  const lista = useMemo(() => {
    const t = sem(busca.trim())
    return (d?.comentarios || []).filter((c) => (!pergunta || c.pergunta === pergunta) && (!t || t.split(',').map((x) => x.trim()).filter(Boolean).some((x) => sem(c.texto).includes(x))))
  }, [d, pergunta, busca])

  if (erro) return <Erro erro={erro} />
  if (!d) return <Carregando texto="Carregando a CPA dos docentes…" />
  const pergs = d.perguntas || []
  const top = pergs.slice(0, 5)
  const baixo = [...pergs].reverse().slice(0, 5)
  const porPergunta = pergunta ? [[pergunta, lista]] : grupos.map(([p]) => [p, lista.filter((c) => c.pergunta === p)]).filter(([, xs]) => xs.length)

  return (
    <>
      <div className="cab">
        <div className="txt">
          <div className="eyebrow">CPA 2026 · Docentes</div>
          <h1>O que os professores disseram</h1>
          <p className="muted" style={{ fontSize: 15 }}>
            Resultado da avaliação institucional respondida pelos docentes. A avaliação é anônima: os comentários aparecem exatamente como foram escritos, sem data, sem curso e sem nada que identifique quem escreveu, em ordem aleatória.
          </p>
        </div>
      </div>

      <div className="grid3">
        <div className="card"><div className="eyebrow">Avaliações</div><div className="num" style={{ fontSize: 40 }}>{fmtInt(d.respostas)}</div><div className="small muted">professores responderam</div></div>
        <div className="card"><div className="eyebrow">NPS</div><div className="num" style={{ fontSize: 40 }}>{d.nps != null ? (d.nps > 0 ? '+' : '') + d.nps : '—'}</div><div className="small muted">recomendariam a UniFECAF como lugar para trabalhar</div></div>
        <div className="card"><div className="eyebrow">Recomendação</div><div className="num" style={{ fontSize: 40 }}>{d.media_recomenda != null ? String(d.media_recomenda).replace('.', ',') : '—'}</div><div className="small muted">nota média de 0 a 10</div></div>
      </div>

      <section className="grid2">
        <div className="card">
          <div className="card-h"><div className="t"><h2>Nota por eixo</h2><p className="muted small">Média de 1 a 5, sem o “Não sei”.</p></div></div>
          <table className="tabela">
            <tbody>
              {(d.eixos || []).map((e) => (
                <tr key={e.titulo}><td>{e.titulo}</td><td className="n" style={{ fontWeight: 700, color: cor(e.media) }}>{fmtNota(e.media)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card">
          <div className="card-h"><div className="t"><h2>Nota por dimensão do SINAES</h2><p className="muted small">Média de 1 a 5 das perguntas de cada dimensão avaliadas pelos docentes.</p></div></div>
          <table className="tabela">
            <tbody>
              {(d.dimensoes || []).map((x) => (
                <tr key={x.dim}><td><b>D{x.dim}</b> · {DIMS[x.dim] || ''}</td><td className="n" style={{ fontWeight: 700, color: cor(x.media) }}>{fmtNota(x.media)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid2">
        <div className="card">
          <div className="card-h"><div className="t"><h2>Mais bem avaliadas</h2></div></div>
          <table className="tabela"><tbody>{top.map((p) => <tr key={p.texto}><td>{p.texto}<div className="small muted">{p.titulo}</div></td><td className="n" style={{ fontWeight: 700, color: cor(p.media) }}>{fmtNota(p.media)}</td></tr>)}</tbody></table>
        </div>
        <div className="card">
          <div className="card-h"><div className="t"><h2>Pedem atenção</h2></div></div>
          <table className="tabela"><tbody>{baixo.map((p) => <tr key={p.texto}><td>{p.texto}<div className="small muted">{p.titulo}</div></td><td className="n" style={{ fontWeight: 700, color: cor(p.media) }}>{fmtNota(p.media)}</td></tr>)}</tbody></table>
        </div>
      </section>

      <section className="card">
        <div className="card-h">
          <div className="t"><h2>Todas as perguntas</h2><p className="muted small">Da maior para a menor nota.</p></div>
          <div className="spacer" />
          <button className="btn sm" onClick={() => setTodas((v) => !v)}>{todas ? 'Esconder' : `Ver as ${pergs.length} perguntas`}</button>
        </div>
        {todas && (
          <table className="tabela">
            <thead><tr><th>Pergunta</th><th className="n">Respostas</th><th className="n">Média</th></tr></thead>
            <tbody>{pergs.map((p) => <tr key={p.texto}><td>{p.texto}<div className="small muted">{p.titulo}</div></td><td className="n">{fmtInt(p.n)}</td><td className="n" style={{ fontWeight: 700, color: cor(p.media) }}>{fmtNota(p.media)}</td></tr>)}</tbody>
          </table>
        )}
      </section>

      <section className="card">
        <div className="card-h">
          <div className="t"><h2>Comentários dos professores</h2><p className="muted small">{fmtInt(lista.length)} de {fmtInt(d.comentarios.length)} comentários. Busque várias palavras separadas por vírgula.</p></div>
        </div>
        <div className="filtros">
          <select className="input" value={pergunta} onChange={(e) => setPergunta(e.target.value)} aria-label="Pergunta">
            <option value="">Todas as perguntas</option>
            {grupos.map(([p, n]) => <option key={p} value={p}>{p} ({n})</option>)}
          </select>
          <input className="input" type="search" placeholder="Buscar nos comentários" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar nos comentários" />
        </div>
        {!lista.length && <Vazio>Nenhum comentário com esses filtros.</Vazio>}
        {porPergunta.map(([p, xs]) => (
          <div key={p} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 style={{ marginTop: 8 }}>{p} <span className="small muted">({fmtInt(xs.length)})</span></h3>
            {xs.map((c, i) => <div key={i} className="coment"><p>{c.texto}</p></div>)}
          </div>
        ))}
      </section>
    </>
  )
}
