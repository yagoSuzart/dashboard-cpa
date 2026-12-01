import { createClient } from "npm:@supabase/supabase-js@2";

// Versão 4 (01/12/2026), sobre a versão 2:
//  - CORS: responde ao preflight (OPTIONS) sem sincronizar e devolve os cabeçalhos que o
//    navegador exige para o botão "Atualizar base" (aba Polos EAD) ler o resultado.
//  - "Situação e-MEC" gravada padronizada em CAIXA ALTA ("EM ATIVIDADE NO E-MEC ATIVO"):
//    a planilha tem o mesmo texto digitado com maiúsculas/minúsculas misturadas.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SHEET_ID = "1fVH0Yc4Zo6PKcwEpWSgSbAPnSVLXqgaahj9i3HdK92c"; // CONTROLE - RELACIONAMENTO
const SHEET_NAME = "REGULATORIO2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const VALID_SITUACAO = new Set([
  "EM ATIVIDADE NO E-MEC ATIVO",
  "PENDENTE MEMORIAL",
  "PENDENTE CONTRATO INICIAL",
]);

const UF_SET = new Set(["AC","AL","AM","AP","BA","CE","DF","ES","GO","MA","MG","MS","MT","PA","PB","PE","PI","PR","RJ","RN","RO","RR","RS","SC","SE","SP","TO"]);
const UF_TO_REGIAO: Record<string,string> = {
  AC:"Norte",AP:"Norte",AM:"Norte",PA:"Norte",RO:"Norte",RR:"Norte",TO:"Norte",
  AL:"Nordeste",BA:"Nordeste",CE:"Nordeste",MA:"Nordeste",PB:"Nordeste",PE:"Nordeste",PI:"Nordeste",RN:"Nordeste",SE:"Nordeste",
  DF:"Centro-Oeste",GO:"Centro-Oeste",MT:"Centro-Oeste",MS:"Centro-Oeste",
  ES:"Sudeste",MG:"Sudeste",RJ:"Sudeste",SP:"Sudeste",
  PR:"Sul",RS:"Sul",SC:"Sul",
};

function csvUrl(sheetName: string) {
  return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}`;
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
  const v = (r[i] ?? "").trim();
  return v.length ? v : null;
}

function extractUf(nome: string): string | null {
  const m = nome.trim().match(/^([A-Za-z]{2})\b/);
  if (!m) return null;
  const uf = m[1].toUpperCase();
  return UF_SET.has(uf) ? uf : null;
}

// A coluna N ("PASTA") do Google Sheets guarda o link como HYPERLINK, não como texto puro.
// A exportação CSV via gviz NÃO preserva hyperlinks, então usamos a coluna O ("LINK PASTA PRO DASH"),
// que traz a mesma URL em texto simples, como fallback confiável.
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
  const results: Record<string, unknown> = {};
  const errors: string[] = [];

  try {
    const res = await fetch(csvUrl(SHEET_NAME));
    if (!res.ok) throw new Error(`Falha ao buscar planilha: ${res.status}`);
    const text = await res.text();
    if (text.includes("<!DOCTYPE html") || text.includes("accounts.google.com")) {
      throw new Error('A planilha CONTROLE - RELACIONAMENTO retornou página de login — verifique se está publicada como "qualquer pessoa com o link pode visualizar".');
    }
    const rows = parseCSV(text).slice(1); // gviz: 1 linha de cabeçalho

    const seen = new Set<string>();
    const payload: Record<string, unknown>[] = [];
    for (const r of rows) {
      const situacao = cell(r, 1);
      const vinculo = cell(r, 3);
      const nome = cell(r, 4);
      const cnpj = cell(r, 6);
      const status = cell(r, 7);
      const linkDash = cell(r, 14); // coluna O
      if (!nome || vinculo !== "POLO" || !status) continue;
      const statusNorm = status.trim().toUpperCase();
      const situacaoNorm = (situacao || "").replace(/\s+/g, " ").trim().toUpperCase();
      if (statusNorm !== "ATIVO" || !VALID_SITUACAO.has(situacaoNorm)) continue;
      const key = `${nome.trim()}|${(cnpj || "").trim()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const uf = extractUf(nome);
      payload.push({
        nome_polo: nome.trim(),
        uf,
        regiao: uf ? UF_TO_REGIAO[uf] ?? null : null,
        cnpj,
        situacao_emec: situacaoNorm,
        link_pasta_drive: linkDash && linkDash.startsWith("http") ? linkDash : null,
        raw_data: JSON.stringify({ origem: "sync-automatico", sincronizado_em: new Date().toISOString() }),
      });
    }

    if (payload.length > 100) {
      const del = await supabase.from("polos_em_atividade").delete().neq("id", "00000000-0000-0000-0000-000000000000");
      if (del.error) throw del.error;
      const ins = await supabase.from("polos_em_atividade").insert(payload);
      if (ins.error) throw ins.error;
      results.polos_em_atividade = payload.length;
    } else {
      throw new Error(`Número de polos em atividade suspeito (${payload.length}) — sincronização abortada por segurança.`);
    }
  } catch (e) {
    errors.push(`polos_em_atividade: ${e instanceof Error ? e.message : String(e)}`);
  }

  const note = errors.length
    ? `Sincronização Polos EAD (CONTROLE-RELACIONAMENTO) com erros: ${JSON.stringify(results)} | Erros: ${errors.join(" ; ")}`
    : `Sincronização Polos EAD (CONTROLE-RELACIONAMENTO) concluída: ${JSON.stringify(results)}`;
  await supabase.from("sync_log").insert({ note });

  return new Response(JSON.stringify({ ok: errors.length === 0, results, errors }), {
    status: errors.length === 0 ? 200 : 207,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
});
