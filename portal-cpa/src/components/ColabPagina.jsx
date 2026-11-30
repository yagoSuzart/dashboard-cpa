// Página aberta, aba "Docentes e ADM": só a avaliação dos docentes e do administrativo, ao vivo.
// Link e QR Code para responder, placar Docentes x Administrativo, eixos, dimensões e as perguntas
// mais e menos bem avaliadas. Médias só aparecem com 5+ respostas (no total e em cada público).
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { fmtNum } from '../lib/aoVivo.js'
import { DIMS } from '../lib/proxima.js'
import { deHoje, fmtPctColab, pctDe, quando } from '../lib/colabPublico.js'
import ColabAoVivo from './ColabAoVivo.jsx'

const nota = (v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const corNota = (v) => (v == null ? undefined : v >= 4.3 ? '#8be36a' : v >= 4 ? '#b7f19c' : v >= 3.5 ? '#f0a33a' : '#ff8a5c')
const dm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const COR_DOC = '#2DD483', COR_ADM = '#4F8FF0'

function linkColab(d) {
  return d?.codigo ? `${location.origin}/#/avaliar/${d.codigo}` : null
}

function Responder({ d }) {
  const link = linkColab(d)
  const [qr, setQr] = useState(null)
  const [copiado, setCopiado] = useState(false)
  useEffect(() => {
    if (link) QRCode.toDataURL(link, { margin: 1, width: 520, color: { dark: '#0a1430', light: '#ffffff' } }).then(setQr).catch(() => {})
  }, [link])
  if (!link) return null
  const antes = !d.aberta && d.abre_em && new Date(d.abre_em) > new Date()
  return (
    <section className="pp-s" id="responder">
      <div className="pp-w cp-resp">
        <div>
          <div className="pp-eb">Professor(a) ou colaborador(a) do administrativo?</div>
          <h2>Responda a <span>avaliação institucional.</span></h2>
          <p className="pp-sub">Anônima, leva poucos minutos, no celular ou no computador. Um só link para docentes e administrativo: a primeira pergunta é “você é…”.</p>
          <div className="cp-link">
            <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Link da avaliação" />
            <button className="pp-bt" onClick={() => navigator.clipboard?.writeText(link).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 2000) })}>{copiado ? 'Copiado!' : 'Copiar link'}</button>
          </div>
          <div className="pp-ctas">
            {d.aberta ? <a className="pp-bt pp-lima" href={link}>Responder agora</a> : <span className="pp-mut">{antes ? `A avaliação abre ${quando(d.abre_em)}.` : 'A avaliação está encerrada.'}</span>}
          </div>
          {d.fecha_em && <p className="pp-atual">Aberta até {new Date(d.fecha_em + 'T12:00').toLocaleDateString('pt-BR')}.</p>}
        </div>
        {qr && (
          <div className="cp-qr">
            <img src={qr} alt="QR Code para responder a avaliação" />
            <b>Aponte a câmera e responda</b>
          </div>
        )}
      </div>
    </section>
  )
}

function Placar({ d }) {
  const doc = d.respostas?.docente || 0, tec = d.respostas?.tecnico || 0
  const el = d.elegiveis || {}
  const pd = pctDe(doc, el.docente), pt = pctDe(tec, el.tecnico)
  // Quem está na frente: pela % dos elegíveis quando houver; senão, pelo número de respostas
  const usarPct = pd != null && pt != null
  const vd = usarPct ? pd : doc, vt = usarPct ? pt : tec
  const frente = vd === vt ? null : vd > vt ? 'Docentes' : 'Administrativo'
  const max = Math.max(vd, vt, 1)
  const hoje = deHoje(d)
  const dias = [...new Set((d.por_dia || []).map((x) => x.dia))].sort()
  const porDia = dias.map((dia) => ({ dia, doc: d.por_dia.find((x) => x.dia === dia && x.publico === 'docente')?.n || 0, tec: d.por_dia.find((x) => x.dia === dia && x.publico === 'tecnico')?.n || 0 }))
  const maxDia = Math.max(...porDia.map((x) => x.doc + x.tec), 1)
  return (
    <section className="pp-s pp-escuro" id="placar-colab">
      <div className="pp-w">
        <div className="pp-eb">Placar ao vivo</div>
        <h2>Docentes x <span>Administrativo</span></h2>
        <p className="pp-sub">{frente ? `${frente} na frente ${usarPct ? 'em % de participação' : 'em número de respostas'}.` : 'Empate por enquanto.'}{hoje > 0 ? ` Hoje já chegaram ${fmtNum(hoje)} avaliações.` : ''}</p>
        <div className="cp-placar">
          {[['Docentes', doc, pd, el.docente, vd, COR_DOC, d.nps?.docente], ['Administrativo', tec, pt, el.tecnico, vt, COR_ADM, d.nps?.tecnico]].map(([t, n, p, e, v, cor, nps]) => (
            <div key={t} className={'pp-card cp-lado' + (frente === t ? ' frente' : '')} style={{ borderTopColor: cor }}>
              <small>{t}{frente === t ? ' · na frente' : ''}</small>
              <b>{fmtNum(n)}</b>
              <span>{e ? `${fmtPctColab(p)} de ${fmtNum(e)} ${t === 'Docentes' ? 'professores' : 'colaboradores'}` : n === 1 ? 'avaliação enviada' : 'avaliações enviadas'}</span>
              <div className="cp-trilho"><i style={{ width: (v / max) * 100 + '%', background: cor }} /></div>
              <em>{nps != null ? `NPS ${nps > 0 ? '+' : ''}${nps} · recomendaria como lugar para trabalhar` : 'NPS aparece com 5 respostas'}</em>
            </div>
          ))}
        </div>
        {porDia.length > 0 && (
          <div className="pp-card cp-dias">
            <h4>Avaliações por dia <small><i style={{ background: COR_DOC }} />Docentes <i style={{ background: COR_ADM }} />Administrativo</small></h4>
            <div className="cp-barras">
              {porDia.map((x) => (
                <div key={x.dia} className="cp-b" title={`${dm(x.dia)}: ${x.doc} docentes, ${x.tec} administrativo`}>
                  <span>{fmtNum(x.doc + x.tec)}</span>
                  <div style={{ height: ((x.doc + x.tec) / maxDia) * 100 + '%' }}>
                    <i style={{ flex: x.tec, background: COR_ADM }} />
                    <i style={{ flex: x.doc, background: COR_DOC }} />
                  </div>
                  <small>{dm(x.dia)}</small>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

function Linha({ t, sub, v, doc, tec }) {
  return (
    <div className="cp-linha">
      <p>{t}{sub && <span>{sub}</span>}</p>
      <b style={{ color: corNota(v) }}>{nota(v)}</b>
      <div className="cp-mini">
        <span><i style={{ background: COR_DOC }} />{nota(doc)}</span>
        <span><i style={{ background: COR_ADM }} />{nota(tec)}</span>
      </div>
    </div>
  )
}

function Notas({ d }) {
  const [todas, setTodas] = useState(false)
  const pergs = d.perguntas || []
  const dims = [...(d.dimensoes || [])].sort((a, b) => (b.todos ?? 0) - (a.todos ?? 0))
  if (!pergs.length)
    return (
      <section className="pp-s" id="notas-colab">
        <div className="pp-w">
          <div className="pp-eb">Como está sendo avaliado</div>
          <h2>As notas aparecem com <span>5 avaliações.</span></h2>
          <p className="pp-sub">Com menos que isso, alguém poderia ser reconhecido. Assim que chegarem, esta parte mostra as dimensões e as perguntas mais e menos bem avaliadas, separando docentes e administrativo.</p>
        </div>
      </section>
    )
  const top = pergs.slice(0, 5)
  const baixo = [...pergs].reverse().slice(0, 5)
  return (
    <section className="pp-s" id="notas-colab">
      <div className="pp-w">
        <div className="pp-eb">Como está sendo avaliado · média de 1 a 5</div>
        <h2>O que está melhor e o que <span>precisa melhorar.</span></h2>
        <p className="pp-legenda"><i style={{ background: COR_DOC }} />Docentes <i style={{ background: COR_ADM }} />Administrativo · “—” = menos de 5 respostas daquele público</p>
        <div className="cp-duas">
          <div className="pp-card"><h4>Mais bem avaliadas</h4>{top.map((p) => <Linha key={p.id} t={p.texto} sub={p.titulo} v={p.todos} doc={p.docente} tec={p.tecnico} />)}</div>
          <div className="pp-card"><h4>Menos bem avaliadas</h4>{baixo.map((p) => <Linha key={p.id} t={p.texto} sub={p.titulo} v={p.todos} doc={p.docente} tec={p.tecnico} />)}</div>
        </div>
        {dims.length > 0 && (
          <div className="pp-card cp-dim">
            <h4>Por dimensão do SINAES</h4>
            {dims.map((x) => <Linha key={x.dim} t={`D${x.dim} · ${DIMS[x.dim] || ''}`} v={x.todos} doc={x.docente} tec={x.tecnico} />)}
          </div>
        )}
        <button className="pp-mais" onClick={() => setTodas((v) => !v)}>{todas ? 'Esconder a lista completa' : `Ver as ${pergs.length} perguntas, da maior para a menor nota →`}</button>
        {todas && <div className="pp-card cp-dim">{pergs.map((p) => <Linha key={p.id} t={p.texto} sub={p.titulo} v={p.todos} doc={p.docente} tec={p.tecnico} />)}</div>}
      </div>
    </section>
  )
}

export default function ColabPagina({ d }) {
  if (d === undefined) return <section className="pp-s"><div className="pp-w"><p className="pp-mut">Carregando…</p></div></section>
  if (!d) return <section className="pp-s"><div className="pp-w"><p className="pp-mut">Não foi possível carregar os números agora.</p></div></section>
  return (
    <>
      <Responder d={d} />
      <Placar d={d} />
      <ColabAoVivo d={d} />
      <Notas d={d} />
    </>
  )
}
