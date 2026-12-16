import { useCallback, useEffect, useMemo, useState } from 'react'
import { sb, carregarPerfil, carregarBase, sair, baseDoPeriodo, definirCiclo } from './lib/dados.js'
import { ROLE_LABELS, IMPORTA_ROLES, LINKS } from './lib/config.js'
import { cursosDoEscopo, ehSetor, planosDoEscopo } from './lib/escopo.js'
import { Carregando, Erro } from './components/ui.jsx'
import Login, { TrocarSenha } from './views/Login.jsx'
import SolicitarAcesso from './views/SolicitarAcesso.jsx'
import RetornoPublico from './views/RetornoPublico.jsx'
import PerguntasPublico from './views/PerguntasPublico.jsx'
import PainelPublico from './views/PainelPublico.jsx'
import AoVivoAdmin from './views/AoVivoAdmin.jsx'
import ProfessoresAoVivo from './views/ProfessoresAoVivo.jsx'
import RespostasParciais from './views/RespostasParciais.jsx'
import PrimeiroAcesso from './views/PrimeiroAcesso.jsx'
import Inicio from './views/Inicio.jsx'
import Executiva from './views/Executiva.jsx'
import Curso from './views/Curso.jsx'
import Questionario6 from './views/Questionario6.jsx'
import Questionarios from './views/Questionarios.jsx'
import Professores from './views/Professores.jsx'
import Comentarios from './views/Comentarios.jsx'
import Triagem from './views/Triagem.jsx'
import Planos from './views/Planos.jsx'
import Acompanhar from './views/Acompanhar.jsx'
import MontarPlanos from './views/MontarPlanos.jsx'
import ControleFeedback from './views/ControleFeedback.jsx'
import PlanoMelhoria from './views/PlanoMelhoria.jsx'
import Nucleo from './views/Nucleo.jsx'
import Setores from './views/Setores.jsx'
import MeuSetor from './views/MeuSetor.jsx'
import NucleoSetores from './views/NucleoSetores.jsx'
import Agenda from './views/Agenda.jsx'
import Feedback from './views/Feedback.jsx'
import Importar from './views/Importar.jsx'
import PeriodoCorte from './components/PeriodoCorte.jsx'
import Admin from './views/Admin.jsx'
import ProximaCPA from './views/ProximaCPA.jsx'
import Colaboradores from './views/Colaboradores.jsx'
import CpaDocentes from './views/CpaDocentes.jsx'
import AvaliarColaborador from './views/AvaliarColaborador.jsx'
import PlanoNoQuestionario from './components/PlanoNoQuestionario.jsx'
import { LE_PROPOSTA } from './lib/proxima.js'
import { VE_COLAB, VE_CPA_DOCENTES } from './lib/colaboradores.js'
import { GERE_AO_VIVO } from './lib/aoVivo.js'
import { podeVerAgenda, verificarCumprimentoEntrega } from './lib/agenda.js'
import { CATEGORIAS_PLANO, ESCREVE_PLANO, SEM_PLANO_DO_COORDENADOR } from './lib/planos.js'

// Logo depois do login, o banco às vezes recusa a chave por um ou dois segundos de diferença
// entre os relógios dos servidores ("JWT issued at future"). Espera e tenta de novo.
async function comNovaTentativa(fn, tentativas = 4) {
  for (let i = 0; ; i++) {
    try {
      return await fn()
    } catch (e) {
      if (i >= tentativas || !/issued at future|JWT/i.test(String(e?.message || e))) throw e
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)))
    }
  }
}

function lerRota() {
  const [rota = 'inicio', ...resto] = location.hash.replace(/^#\/?/, '').split('/')
  // raiz: o link do site sem nada depois (abre a página aberta para todos, com ou sem login)
  return { rota: rota || 'inicio', raiz: !rota, param: resto.join('/') ? decodeURIComponent(resto.join('/')) : '' }
}

export default function App() {
  const [sessao, setSessao] = useState(undefined)
  const [perfil, setPerfil] = useState(null)
  const [baseBruta, setBase] = useState(null)
  // Período de corte: '' = todas; senão o ciclo ('2026.2'). Sem escolha salva, todas.
  const [periodo, setPeriodo] = useState(() => { try { return localStorage.getItem('cpa.periodo') } catch { return null } })
  const [erro, setErro] = useState(null)
  const [rota, setRota] = useState(lerRota)
  const [recuperando, setRecuperando] = useState(false)
  const [pedindo, setPedindo] = useState(false)
  const [aviso, setAviso] = useState(null)
  // Grupo do menu aberto pelo clique (no computador abre também ao passar o mouse)
  const [menuAberto, setMenuAberto] = useState(null)

  useEffect(() => {
    const fechar = (e) => !e.target.closest?.('.menu') && setMenuAberto(null)
    const esc = (e) => e.key === 'Escape' && setMenuAberto(null)
    document.addEventListener('click', fechar)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('click', fechar)
      document.removeEventListener('keydown', esc)
    }
  }, [])

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSessao(data.session))
    const { data } = sb.auth.onAuthStateChange((evento, s) => {
      setSessao(s)
      if (evento === 'PASSWORD_RECOVERY') setRecuperando(true)
    })
    const onHash = () => setRota(lerRota())
    window.addEventListener('hashchange', onHash)
    return () => {
      data.subscription.unsubscribe()
      window.removeEventListener('hashchange', onHash)
    }
  }, [])

  const userId = sessao?.user?.id
  useEffect(() => {
    if (!userId) return
    let vivo = true
    comNovaTentativa(() => Promise.all([carregarPerfil(), carregarBase()]))
      .then(([p, b]) => {
        if (!vivo) return
        setPerfil(p)
        setBase(b)
      })
      .catch((e) => vivo && setErro(e))
    return () => {
      vivo = false
    }
  }, [userId])

  // Sem escolha salva (ou "Todas"): todos os ciclos
  const cicloSel = baseBruta ? (baseBruta.ciclos.includes(periodo) ? periodo : baseBruta.ciclos.length > 1 ? null : baseBruta.ciclos[0]) : null
  const base = useMemo(() => {
    if (!baseBruta) return null
    const b = baseDoPeriodo(baseBruta, cicloSel)
    definirCiclo(cicloSel, b.cicloNotas)
    return b
  }, [baseBruta, cicloSel])
  const escolherPeriodo = (c) => {
    setPeriodo(c)
    try { localStorage.setItem('cpa.periodo', c) } catch { /* sem armazenamento: vale só nesta aba */ }
  }

  const recarregarBase = useCallback(() => carregarBase().then((b) => { setBase(b); return b }), [])
  // Depois de enviar um plano: dá baixa na cobrança de entrega pendente (como no sistema anterior)
  const aoEnviarPlano = useCallback(() => perfil && verificarCumprimentoEntrega(perfil), [perfil])

  const escopoIds = useMemo(() => (perfil && base && !perfil.semPerfil ? cursosDoEscopo(perfil, base.cursos) : []), [perfil, base])
  const planos = useMemo(() => (perfil && base && !perfil.semPerfil ? planosDoEscopo(perfil, base.planos, escopoIds) : []), [perfil, base, escopoIds])

  // Link público da CPA dos professores e do corpo técnico-administrativo (não precisa de login)
  if (rota.rota === 'avaliar') return <AvaliarColaborador key={rota.param} codigo={rota.param} />
  // Retorno da CPA aos alunos: página pública por curso e modalidade (QR code / link do card-resumo do feedback)
  if (rota.rota === 'retorno') return <RetornoPublico key={rota.param} param={rota.param} />
  // Resultado da CPA dos docentes com os comentários: página aberta, sem login (link enviado aos coordenadores)
  if (rota.rota === 'docentes')
    return (
      <>
        <header className="top">
          <a href="#/" className="marca" aria-label="UniFECAF · Comissão Própria de Avaliação">
            <img className="logo" src="/logo-unifecaf-branco.png" alt="UniFECAF" />
            <span className="sep" aria-hidden="true" />
            <span className="nome"><b>Comissão Própria de Avaliação</b><span>CPA 2026 · Docentes</span></span>
          </a>
        </header>
        <main className="conteudo"><CpaDocentes aberta /></main>
      </>
    )
  // Perguntas da próxima CPA: página pública para os coordenadores (por modalidade)
  if (rota.rota === 'perguntas') return <PerguntasPublico param={rota.param} />
  // Página aberta da CPA ao vivo: é o que todos veem ao abrir o link do site, com ou sem login.
  // "Entrar" leva ao login (#/entrar); quem já entrou vai direto para o Portal (#/inicio).
  if ((rota.raiz || rota.rota === 'panorama') && sessao !== undefined) return <PainelPublico logado={!!sessao} />
  if (sessao === undefined) return <Carregando texto="Abrindo o Portal…" />
  if (recuperando) return <TrocarSenha onFim={() => setRecuperando(false)} />
  // Sem login: a página aberta (panorama da CPA); o botão "Entrar" leva ao login (#/entrar) sem recarregar
  if (!sessao) {
    if (pedindo) return <SolicitarAcesso onVoltar={() => setPedindo(false)} />
    return <Login onSolicitar={() => setPedindo(true)} />
  }
  if (erro)
    return (
      <div className="conteudo">
        <Erro erro={erro} />
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn escuro" onClick={() => location.reload()}>Tentar de novo</button>
          <button className="btn" onClick={() => sair()}>Sair</button>
        </div>
      </div>
    )
  if (!perfil || !base) return <Carregando texto="Carregando os resultados da CPA…" />
  if (perfil.semPerfil)
    return (
      <div className="centro">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 440 }}>
          <h2>Seu acesso ainda não foi liberado</h2>
          <p className="muted">O e-mail {perfil.email} entrou, mas ainda não tem perfil no Portal. Peça a liberação para a Coordenação da CPA.</p>
          <button className="btn" onClick={() => sair()}>Sair</button>
        </div>
      </div>
    )

  const setor = ehSetor(perfil)
  const r = perfil.role
  const podeImportar = IMPORTA_ROLES.includes(r)
  const temCursos = perfil.cursos.length > 0
  const grupos = setor
    ? [
        {
          g: 'Setor',
          itens: [
            ...(r === 'diretor_nucleo_setor' ? [{ k: 'nucleo-setores', t: 'Núcleo de setores' }] : [{ k: 'meu-setor', t: 'Meu setor' }]),
            { k: 'setores', t: 'Setores' },
            { k: 'planos', t: 'Planos e demandas' },
          ],
        },
      ]
    : [
        {
          g: 'Resultados',
          itens: [
            ...(ESCREVE_PLANO.includes(r) && temCursos ? [{ k: 'montar', t: 'Montar planos' }] : []),
            { k: 'inicio', t: 'Visão geral' },
            { k: 'executiva', t: 'Visão executiva' },
            { k: 'curso', t: 'Cursos' },
            { k: 'q', t: 'Questionários' },
            { k: 'questionarios', t: 'Pergunta por pergunta' },
            ...(r !== 'professor_auxiliar' ? [{ k: 'professores', t: 'Por professor' }] : []),
            { k: 'comentarios', t: 'Comentários' },
            ...(temCursos || perfil.global ? [{ k: 'respostas-parciais', t: 'Respostas · parcial da CPA' }] : []),
            ...(temCursos || perfil.global ? [{ k: 'professores-ao-vivo', t: 'Professores · parcial da CPA' }] : []),
            ...(r === 'diretor_nucleo' || perfil.global ? [{ k: 'nucleo', t: 'Núcleos' }] : []),
            ...(perfil.global ? [{ k: 'setores', t: 'Setores' }] : []),
          ],
        },
        {
          g: 'Planos',
          itens: [
            { k: 'planos', t: 'Planos de ação' },
            ...(temCursos || perfil.global ? [{ k: 'plano-melhoria', t: 'Plano de melhoria (PDF)' }] : []),
            ...(perfil.global ? [{ k: 'acompanhar', t: 'Acompanhar' }] : []),
            ...(r === 'admin' ? [{ k: 'triagem', t: 'Encaminhar aos setores' }] : []),
            ...(podeVerAgenda(perfil) ? [{ k: 'agenda', t: r === 'admin' ? 'Agenda e prazos' : 'Agenda de entregas' }] : []),
            ...(temCursos ? [{ k: 'feedback', t: 'Feedback para os alunos' }] : []),
            ...(perfil.global ? [{ k: 'controle-feedback', t: 'Controle do feedback' }] : []),
          ],
        },
        {
          g: 'CPA',
          itens: [
            ...(GERE_AO_VIVO.includes(r) ? [{ k: 'ao-vivo', t: 'Atualizar números da CPA' }] : []),
            ...(LE_PROPOSTA.includes(r) ? [{ k: 'proxima', t: 'Próxima CPA' }] : []),
            ...(VE_COLAB.includes(r) ? [{ k: 'colaboradores', t: 'CPA Docentes e Administrativo' }] : []),
            ...(VE_CPA_DOCENTES.includes(r) ? [{ k: 'cpa-docentes', t: 'CPA Docentes · resultados e comentários' }] : []),
            ...(podeImportar ? [{ k: 'importar', t: 'Importar respostas' }] : []),
            ...(r === 'admin' ? [{ k: 'admin', t: 'Administração' }] : []),
          ],
        },
      ].filter((g) => g.itens.length)
  const nav = grupos.flatMap((g) => g.itens)
  const atual = nav.some((n) => n.k === rota.rota) ? rota.rota : nav[0].k
  const param = atual === rota.rota ? rota.param : ''
  const props = { perfil, base, escopo: escopoIds, planos, param, recarregarBase, aoEnviarPlano }
  const iniciais = (perfil.nome || perfil.email || '?').split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase()
  const escreve = ESCREVE_PLANO.includes(r) && temCursos
  const [codQ, paramQ = ''] = param.split('/')

  // Formulário do plano dentro de cada questionário (sem rascunho: envia direto para a análise)
  const planoNoQuestionario = (curso, categoria, selecionados, limpar) =>
    escreve && curso && perfil.cursos.includes(curso.id) && SEM_PLANO_DO_COORDENADOR[categoria] ? (
      <div className="aviso" role="note">{SEM_PLANO_DO_COORDENADOR[categoria]}</div>
    ) : escreve && curso && perfil.cursos.includes(curso.id) && CATEGORIAS_PLANO.includes(categoria) ? (
      <PlanoNoQuestionario key={curso.id + categoria} perfil={perfil} base={base} curso={curso} categoria={categoria}
        comentarios={selecionados.map((c) => c.texto)} onEnviado={() => { limpar(); aoEnviarPlano(); recarregarBase() }} />
    ) : null

  return (
    <>
      <header className="top">
        <a href="#/inicio" className="marca" aria-label="UniFECAF · Comissão Própria de Avaliação · início">
          <img className="logo" src="/logo-unifecaf-branco.png" alt="UniFECAF" />
          <span className="sep" aria-hidden="true" />
          <span className="nome"><b>Comissão Própria de Avaliação</b><span>Portal CPA</span></span>
        </a>
        <div className="spacer" />
        <div className="links-top">
          <a href={LINKS.bancoPerguntas} target="_blank" rel="noreferrer">Banco de perguntas ↗</a>
          {LINKS.sistemaAtual && <a href={LINKS.sistemaAtual} target="_blank" rel="noreferrer">Sistema anterior ↗</a>}
        </div>
        <div className="quem">
          <div className="av" aria-hidden="true">{iniciais}</div>
          <div className="nm">
            <b>{perfil.nome}</b>
            <span>{ROLE_LABELS[r] || r}</span>
          </div>
        </div>
        <button className="btn sm" onClick={() => sair()}>Sair</button>
      </header>
      <nav className="menu" aria-label="Áreas do Portal">
        {grupos.map((g, gi) => {
          const ativo = g.itens.find((n) => n.k === atual)
          return (
            <div key={g.g} className={'menu-drop cor-' + ['azul', 'verde', 'roxo'][gi % 3] + (menuAberto === g.g ? ' aberto' : '') + (ativo ? ' ativo' : '')} onMouseLeave={() => menuAberto === g.g && setMenuAberto(null)}>
              <button type="button" className="menu-topo" aria-expanded={menuAberto === g.g} aria-haspopup="true" onClick={() => setMenuAberto((x) => (x === g.g ? null : g.g))}>
                <span className="menu-g">{g.g}</span>
                {ativo && <b>{ativo.t}</b>}
                <span aria-hidden="true">▾</span>
              </button>
              <div className="menu-lista">
                {g.itens.map((n) => (
                  <a key={n.k} href={'#/' + n.k} aria-current={atual === n.k ? 'page' : undefined} onClick={(e) => { setMenuAberto(null); e.currentTarget.blur() }}>{n.t}</a>
                ))}
              </div>
            </div>
          )
        })}
      </nav>
      <PrimeiroAcesso perfil={perfil} onFim={(x) => x?.mensagem && setAviso(x.mensagem)} />
      <PeriodoCorte ciclos={base.ciclos} valor={cicloSel} onEscolher={escolherPeriodo} />
      <main className="conteudo" key={cicloSel || 'todas'}>
        {aviso && <div className="aviso ok" role="status" onClick={() => setAviso(null)}>{aviso}</div>}
        {atual === 'inicio' && <Inicio {...props} />}
        {atual === 'executiva' && <Executiva {...props} />}
        {atual === 'curso' && <Curso {...props} />}
        {atual === 'q' && <Questionario6 {...props} key={codQ || 'cd'} cod={codQ || 'cd'} param={paramQ} renderPlano={planoNoQuestionario} />}
        {atual === 'questionarios' && <Questionarios {...props} />}
        {atual === 'professores' && <Professores {...props} />}
        {atual === 'comentarios' && <Comentarios {...props} />}
        {atual === 'planos' && <Planos {...props} key={param} />}
        {atual === 'montar' && <MontarPlanos {...props} key={param} />}
        {atual === 'acompanhar' && <Acompanhar {...props} />}
        {atual === 'triagem' && <Triagem {...props} />}
        {atual === 'nucleo' && <Nucleo {...props} />}
        {atual === 'setores' && <Setores {...props} />}
        {atual === 'meu-setor' && <MeuSetor {...props} key={param} />}
        {atual === 'nucleo-setores' && <NucleoSetores {...props} key={param} />}
        {atual === 'agenda' && <Agenda {...props} key={param} />}
        {atual === 'feedback' && <Feedback {...props} />}
        {atual === 'controle-feedback' && <ControleFeedback {...props} />}
        {atual === 'plano-melhoria' && <PlanoMelhoria {...props} />}
        {atual === 'ao-vivo' && <AoVivoAdmin {...props} />}
        {atual === 'professores-ao-vivo' && <ProfessoresAoVivo {...props} />}
        {atual === 'respostas-parciais' && <RespostasParciais {...props} />}
        {atual === 'importar' && <Importar {...props} />}
        {atual === 'admin' && <Admin {...props} />}
        {atual === 'proxima' && <ProximaCPA {...props} />}
        {atual === 'colaboradores' && <Colaboradores {...props} />}
        {atual === 'cpa-docentes' && <CpaDocentes {...props} />}
      </main>
    </>
  )
}
