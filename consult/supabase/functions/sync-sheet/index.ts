import { createClient } from "npm:@supabase/supabase-js@2";

// Baseada na versão 9 em produção (01/12/2026). Mudanças desta versão, só no bloco de CURSOS:
//  1. "Modelo de Oferta" aceita o cabeçalho novo "FORMATO DE OFERTA" (a planilha foi
//     renomeada em 26/11 e a sincronização de cursos estava abortando desde então).
//  2. "Em extinção" passa a ser lida do cabeçalho real "Em processo de extinção".
//  3. Nova coluna "NÚMERO DE VAGAS ATUAIS" -> cursos.vagas_atuais
//     (exige a migration 20261201120000_cursos_vagas_atuais.sql aplicada ANTES).
//  4. CORS: responde ao preflight (OPTIONS) sem sincronizar e devolve os cabeçalhos
//     que o navegador exige para o botão "Atualizar base" ler o resultado.
// Versão 11 (16/12/2026): CURSOS passam a ser lidos pela exportação CSV "de verdade"
//  (/export?format=csv), que traz o texto exatamente como aparece na planilha.
//  A exportação gviz adivinha um tipo por coluna e APAGA as células que não batem
//  com ele: na coluna CC (quase toda numérica) o "S/C" chegava vazio e o site
//  mostrava "—". Se a exportação falhar, cai de volta no gviz (comportamento antigo).

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SHEET_ID = "1DD89aSyCWF9L2pDbyTM5IAkjmkpstnw4VwyB8zjQSzQ";
const HIDDEN_CODES = new Set(["704777", "704778"]); // Física e Matemática ocultos por decisão do usuário

// Planilha própria da Pós-graduação ("GRADE PÓS 2026"), mantida pela gestora do time.
// Trocar aqui sempre que a planilha de referência da pós mudar.
const POS_SHEET_ID = "1WYfC1Xxd1SO9Fj9P7EbW_knADymnyY8BNRQablGhdto";
const POS_GID = "224019920";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function csvUrl(sheetName: string) {
  return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}`;
}

function csvUrlByGid(sheetId: string, gid: string) {
  return `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&gid=${gid}`;
}

function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ',') { row.push(field); field = ""; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ""; }
      else if (c === '\r') { /* ignora */ }
      else field += c;
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function cell(r: string[], i: number): string | null {
  if (i < 0) return null;
  const v = (r[i] ?? "").trim();
  return v.length ? v : null;
}

// Só aceita como link se realmente começar com http — evita gravar nome de
// arquivo ("Curso_Presencial.pdf") quando a célula da planilha tem um
// hyperlink escondido atrás de um texto de exibição (a exportação CSV só lê
// o texto visível, não o link real).
function cellUrl(r: string[], i: number): string | null {
  const v = cell(r, i);
  return v && v.startsWith("http") ? v : null;
}

async function fetchCsv(url: string, label: string): Promise<string[][]> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Falha ao buscar "${label}": ${res.status}`);
  const text = await res.text();
  if (text.includes("<!DOCTYPE html") || text.includes("accounts.google.com")) {
    throw new Error(`"${label}" retornou uma página de login — verifique se a planilha está publicada como "qualquer pessoa com o link pode visualizar".`);
  }
  return parseCSV(text);
}

async function fetchSheet(name: string): Promise<string[][]> {
  return fetchCsv(csvUrl(name), name);
}

// Aba "INFORMAÇÕES CURSOS ATIVOS" (gid fixo da aba; muda só se a aba for apagada e recriada).
const CURSOS_GID = "1325622499";

// Exportação CSV sem inferência de tipo: preserva "S/C", "-" e outros textos em
// colunas majoritariamente numéricas. Fallback para o gviz se algo der errado.
async function fetchCursosSheet(): Promise<{ rows: string[][]; fonte: string }> {
  try {
    const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${CURSOS_GID}`;
    return { rows: await fetchCsv(url, "INFORMAÇÕES CURSOS ATIVOS (export)"), fonte: "export" };
  } catch (_e) {
    return { rows: await fetchSheet("INFORMAÇÕES CURSOS ATIVOS"), fonte: "gviz" };
  }
}

// Encontra a linha de cabeçalho procurando a célula exata informada (robusto a linhas em branco no topo)
function findHeaderIdx(rows: string[][], headerCell: string): number {
  return rows.findIndex((r) => r.some((c) => (c ?? "").trim().toUpperCase() === headerCell.toUpperCase()));
}

// Normaliza texto de cabeçalho: sem quebras de linha/espaços repetidos, caixa alta
const norm = (s: string) => (s ?? "").replace(/\s+/g, " ").trim().toUpperCase();

// Extrai nome, e-mail e telefone de um campo de coordenador que pode conter os três misturados
function parseCoordenador(raw: string | null): { nome: string | null; email: string | null; telefone: string | null } {
  if (!raw) return { nome: null, email: null, telefone: null };
  let text = raw;
  const phoneMatch = text.match(/\(?\d{2}\)?\s*\d{4,5}-?\d{4}/);
  const telefone = phoneMatch ? phoneMatch[0].trim() : null;
  if (phoneMatch) text = text.replace(phoneMatch[0], " ");
  const emailMatch = text.match(/[\w.\-]+@[\w.\-]+/);
  let email = emailMatch ? emailMatch[0] : null;
  if (emailMatch) text = text.replace(emailMatch[0], " ");
  text = text.replace(/[\w.\-]*fecaf\.com\.br/gi, " ");
  if (email && /\.$/.test(email)) email = email + "fecaf.com.br";
  const nome = text.replace(/[:\n]/g, " ").replace(/\s+/g, " ").trim() || null;
  return { nome, email, telefone };
}

// Reaplica links reais extraídos manualmente (via Excel/Drive) que a planilha
// guarda como hyperlink escondido atrás de um texto de exibição — a
// exportação CSV nunca consegue ler esses links, então eles vivem numa tabela
// de "overrides" e são reaplicados depois de cada delete+insert automático.
// Sem isso, a sincronização agendada (2x/dia) apaga esses links de novo.
async function reapplyLinkOverrides(
  supabase: ReturnType<typeof createClient>,
  table: "pos_graduacao" | "cursos",
  matchCol: "curso" | "codigo_emec",
  targetCol: "link_curso_emec" | "link_guia_curso",
  overrideTable: "link_overrides_pos_emec" | "link_overrides_curso_guia",
  overrideMatchCol: "curso" | "codigo_emec",
): Promise<number> {
  const overrides = await supabase.from(overrideTable).select(`${overrideMatchCol},link`);
  if (overrides.error) throw overrides.error;
  let applied = 0;
  for (const row of overrides.data ?? []) {
    const matchVal = (row as Record<string, unknown>)[overrideMatchCol];
    const link = (row as Record<string, unknown>)["link"];
    const upd = await supabase.from(table).update({ [targetCol]: link }).eq(matchCol, matchVal).eq("status", "ativo");
    if (!upd.error) applied++;
  }
  return applied;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
  const results: Record<string, unknown> = {};
  const errors: string[] = [];

  // ---------- CURSOS ATIVOS ----------
  // A leitura é feita PELO NOME DA COLUNA (não pela posição), assim inserir/mover
  // colunas na planilha não embaralha mais os dados. Se alguma coluna essencial
  // sumir ou os dados vierem claramente trocados, a sincronização ABORTA antes
  // de apagar qualquer coisa e a base atual é preservada.
  try {
    const { rows: all, fonte } = await fetchCursosSheet();
    const hi = all.findIndex((r) => r.some((c) => norm(c) === "HABILITAÇÃO") && r.some((c) => norm(c) === "CURSO"));
    if (hi === -1) throw new Error('Cabeçalho (CURSO / HABILITAÇÃO) não encontrado na planilha de cursos — sincronização abortada.');
    const h = all[hi].map(norm);
    const exact = (name: string) => h.indexOf(norm(name));
    const starts = (p: string) => h.findIndex((x) => x.startsWith(norm(p)));
    const has = (p: string) => h.findIndex((x) => x.includes(norm(p)));
    // Aceita nomes alternativos de cabeçalho (a planilha já foi renomeada mais de uma vez).
    const anyOf = (...names: string[]) => names.map(exact).find((i) => i >= 0) ?? -1;
    const need = (idx: number, label: string) => {
      if (idx < 0) throw new Error(`Coluna "${label}" não encontrada na planilha de cursos — sincronização abortada para não gravar dados trocados.`);
      return idx;
    };
    const C = {
      codigo: need(exact("CÓDIGO DO CURSO e-MEC"), "CÓDIGO DO CURSO e-MEC"),
      areaGeral: has("ÁREA GERAL"),
      areaEsp: exact("ÁREA ESPECÍFICA"),
      areaDet: exact("ÁREA DETALHADA"),
      rotulo: exact("RÓTULO"),
      curso: need(exact("CURSO"), "CURSO"),
      habilitacao: need(exact("HABILITAÇÃO"), "HABILITAÇÃO"),
      emExtincao: has("EXTINÇÃO"),
      modelo: need(anyOf("FORMATO DE OFERTA", "MODELO DE OFERTA"), "FORMATO DE OFERTA (ou MODELO DE OFERTA)"),
      inicio: exact("INÍCIO DO FUNCIONAMENTO"),
      duracao: exact("TEMPO DE DURAÇÃO"),
      portaria: starts("PORTARIA DE AUTORIZA"),
      mercado: exact("MERCADO DE TRABALHO"),
      vagasAtuais: starts("NÚMERO DE VAGAS ATUAIS"),
      vagasAnuais: need(exact("VAGAS ANUAIS AUTORIZADAS"), "VAGAS ANUAIS AUTORIZADAS"),
      cc: need(exact("CC"), "CC"),
      cpc: need(exact("CPC"), "CPC"),
      enade: exact("ÚLTIMO CONCEITO ENADE"),
      chTotal: exact("CARGA HORÁRIA TOTAL DO CURSO"),
      chAC: exact("CARGA HORÁRIA DE ATIVIDADES COMPLEMENTARES"),
      tcc: starts("POSSUI TRABALHO DE CONCLUSÃO"),
      coord: need(exact("COORDENADOR/E-MAIL"), "COORDENADOR/E-MAIL"),
      chEstagio: exact("CARGA HORÁRIA TOTAL DE ESTÁGIO (HORAS)"),
      semEstagio: starts("SEMESTRES EM QUE OCORREM"),
      conselho: starts("CONSELHO DE CLASSE"),
      linkPortaria: starts("ACESSOS - PORTARIA"),
      linkGuia: exact("LINK PARA O GUIA DE CURSO"),
      linkEmec: exact("LINK DO CURSO NO E-MEC"),
      dataInicio: exact("DATA DE INICIO DO FUNC. DO CURSO"),
      aberturaReconhecimento: exact("ABERTURA DO PROCESSO DE RECONHECIMENTO"),
      situacaoProcesso: exact("SITUAÇÃO ATUAL PROCESSOS EM ANDAMENTO"),
      ppc: exact("PPC"),
    };
    const rows = all.slice(hi + 1);
    const payload: Record<string, unknown>[] = [];
    for (const r of rows) {
      const curso = cell(r, C.curso);
      if (!curso) continue;
      const codigo = cell(r, C.codigo);
      if (codigo && HIDDEN_CODES.has(codigo)) continue;
      const { nome: coordNome, email: coordEmail, telefone: coordTelefone } = parseCoordenador(cell(r, C.coord));
      payload.push({
        codigo_emec: codigo,
        curso,
        habilitacao: cell(r, C.habilitacao),
        // CINE Brasil: classificação oficial do curso, usada em pesquisas
        area_geral: cell(r, C.areaGeral),
        area_especifica: cell(r, C.areaEsp),
        area_detalhada: cell(r, C.areaDet),
        rotulo: cell(r, C.rotulo),
        em_extincao: cell(r, C.emExtincao),
        modalidade: cell(r, C.modelo),
        inicio_funcionamento: cell(r, C.inicio),
        tempo_duracao: cell(r, C.duracao),
        portaria_autorizacao: cell(r, C.portaria),
        mercado_trabalho: cell(r, C.mercado),
        vagas_atuais: cell(r, C.vagasAtuais),
        vagas_anuais_autorizadas: cell(r, C.vagasAnuais),
        cc: cell(r, C.cc),
        cpc: cell(r, C.cpc),
        ultimo_conceito_enade: cell(r, C.enade),
        carga_horaria_total: cell(r, C.chTotal),
        carga_horaria_atividades_complementares: cell(r, C.chAC),
        possui_tcc: cell(r, C.tcc),
        coordenador: coordNome,
        coordenador_email: coordEmail,
        coordenador_telefone: coordTelefone,
        carga_horaria_estagio: cell(r, C.chEstagio),
        semestres_estagio: cell(r, C.semEstagio),
        conselho_classe: cell(r, C.conselho),
        link_portaria_pdf: cellUrl(r, C.linkPortaria),
        // Fica null aqui de propósito quando a célula tem hyperlink escondido;
        // o valor real é restaurado logo abaixo via link_overrides_curso_guia.
        link_guia_curso: cellUrl(r, C.linkGuia),
        link_emec: cellUrl(r, C.linkEmec),
        data_inicio_funcionamento: cell(r, C.dataInicio),
        abertura_processo_reconhecimento: cell(r, C.aberturaReconhecimento),
        situacao_processo_andamento: cell(r, C.situacaoProcesso),
        link_ppc: cellUrl(r, C.ppc),
        status: "ativo",
        raw_data: JSON.stringify({ origem: "sync-automatico", sincronizado_em: new Date().toISOString() }),
      });
    }
    if (payload.length <= 50) {
      throw new Error(`Número de cursos ativos suspeito (${payload.length}) — sincronização abortada por segurança.`);
    }
    // Trava de sanidade: o modelo de oferta tem que ser um valor conhecido na grande maioria das linhas.
    const okModelo = payload.filter((p) => /presencial|distância|distancia|ead|semi/i.test(String(p.modalidade ?? ""))).length;
    if (okModelo < payload.length * 0.8) {
      throw new Error(`Dados de "Modelo de Oferta" parecem trocados (${okModelo}/${payload.length} válidos) — sincronização abortada, base atual preservada.`);
    }
    const del = await supabase.from("cursos").delete().eq("status", "ativo");
    if (del.error) throw del.error;
    const ins = await supabase.from("cursos").insert(payload);
    if (ins.error) throw ins.error;
    const guiaRestaurados = await reapplyLinkOverrides(supabase, "cursos", "codigo_emec", "link_guia_curso", "link_overrides_curso_guia", "codigo_emec");
    results.cursos_ativos = payload.length;
    results.cursos_fonte = fonte;
    results.cursos_guias_restaurados = guiaRestaurados;
  } catch (e) {
    errors.push(`cursos_ativos: ${e instanceof Error ? e.message : String(e)}`);
  }

  // ---------- POLOS ATIVOS ----------
  // ATENÇÃO (dívida técnica): ainda lê por POSIÇÃO de coluna.
  try {
    const rows = (await fetchSheet("POLOS EAD ATIVOS eMEC")).slice(1);
    const payload: Record<string, unknown>[] = [];
    for (const r of rows) {
      const nome = cell(r, 3);
      if (!nome || nome === "POLO") continue;
      if (cell(r, 0) === "REGIÃO") continue;
      payload.push({
        regiao: cell(r, 0),
        estado: cell(r, 1),
        cidade: cell(r, 2),
        nome_polo: nome.replace(/\n/g, " ").replace(/\s+/g, " ").trim(),
        endereco: cell(r, 4),
        representante: cell(r, 5),
        nome_fantasia_parceiro: cell(r, 6),
        razao_social_parceiro: cell(r, 7),
        cnpj: cell(r, 8),
        data_cadastro: cell(r, 9),
        ato_cadastro: cell(r, 10),
        situacao: "ativo",
        raw_data: JSON.stringify({ origem: "sync-automatico", sincronizado_em: new Date().toISOString() }),
      });
    }
    if (payload.length > 200) {
      const del = await supabase.from("polos").delete().eq("situacao", "ativo");
      if (del.error) throw del.error;
      const ins = await supabase.from("polos").insert(payload);
      if (ins.error) throw ins.error;
      results.polos_ativos = payload.length;
    } else {
      throw new Error(`Número de polos ativos suspeito (${payload.length}) — sincronização abortada por segurança.`);
    }
  } catch (e) {
    errors.push(`polos_ativos: ${e instanceof Error ? e.message : String(e)}`);
  }

  // ---------- PÓS-GRADUAÇÃO ----------
  // Fonte: planilha própria "GRADE PÓS 2026", mantida com a gestora do time de pós.
  // Substitui TODA a base ativa a cada sync (delete + insert), assim cursos novos
  // aparecem e cursos removidos da planilha somem — não é mais update-only.
  // ATENÇÃO (dívida técnica): ainda lê por POSIÇÃO de coluna.
  try {
    const allRows = await fetchCsv(csvUrlByGid(POS_SHEET_ID, POS_GID), "GRADE PÓS 2026");
    const headerIdx = findHeaderIdx(allRows, "CURSO");
    if (headerIdx === -1) throw new Error('Cabeçalho "CURSO" não encontrado na planilha de pós-graduação.');
    const rows = allRows.slice(headerIdx + 1);
    const payload: Record<string, unknown>[] = [];
    for (const r of rows) {
      const curso = cell(r, 1);
      if (!curso) continue;
      payload.push({
        area_conhecimento: cell(r, 0),
        curso,
        numero_vagas: cell(r, 2),
        data_cadastro: cell(r, 3),
        modalidade: cell(r, 4),
        coordenador: cell(r, 5),
        duracao_meses: cell(r, 6),
        carga_horaria: cell(r, 7),
        ato_criacao: cell(r, 8),
        enderecos_vinculados: cell(r, 9),
        responsavel_pos: cell(r, 10),
        nome_parceiro: cell(r, 11),
        // Fica null aqui de propósito (hyperlink escondido); restaurado abaixo
        // via link_overrides_pos_emec.
        link_curso_emec: cellUrl(r, 12),
        estagio: cell(r, 13),
        status: "ativo",
        raw_data: JSON.stringify({ origem: "sync-automatico", planilha: "GRADE PÓS 2026", sincronizado_em: new Date().toISOString() }),
      });
    }
    if (payload.length > 30) {
      const del = await supabase.from("pos_graduacao").delete().eq("status", "ativo");
      if (del.error) throw del.error;
      const ins = await supabase.from("pos_graduacao").insert(payload);
      if (ins.error) throw ins.error;
      const posRestaurados = await reapplyLinkOverrides(supabase, "pos_graduacao", "curso", "link_curso_emec", "link_overrides_pos_emec", "curso");
      results.pos_graduacao = payload.length;
      results.pos_links_restaurados = posRestaurados;
    } else {
      throw new Error(`Número de pós-graduações suspeito (${payload.length}) — sincronização abortada por segurança.`);
    }
  } catch (e) {
    errors.push(`pos_graduacao: ${e instanceof Error ? e.message : String(e)}`);
  }

  const note = errors.length
    ? `Sincronização automática com erros: ${JSON.stringify(results)} | Erros: ${errors.join(" ; ")}`
    : `Sincronização automática concluída: ${JSON.stringify(results)}`;
  await supabase.from("sync_log").insert({ note });

  return new Response(JSON.stringify({ ok: errors.length === 0, results, errors }), {
    status: errors.length === 0 ? 200 : 207,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
});
