#!/usr/bin/env python3
"""Simple test script for ETL functionality using only standard library."""

import json
import os
import sys
import time
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional
from urllib.request import Request, urlopen
from urllib.parse import urlencode, urljoin

from etlpython.core.base_models import (
    BaseFornecedor,
    BaseLegisladorResumo,
    CategoriaInfo,
    AnoInfo,
)
from etlpython.load.sqlite_writer import save_to_sqlite, ExpenseRecord

# Add src to path for imports
sys.path.insert(0, str(Path(__file__).parent / "src"))

# Constants
CAMARA_API_BASE = "https://dadosabertos.camara.leg.br/api/v2"
WAIT_BETWEEN_REQUESTS_MS = 150
MAX_EXPENSES_PER_DEPUTADO = 1200


def get_month_name(mes: int) -> str:
    """Get month name in Portuguese."""
    months = {
        1: 'Janeiro', 2: 'Fevereiro', 3: 'Março', 4: 'Abril',
        5: 'Maio', 6: 'Junho', 7: 'Julho', 8: 'Agosto',
        9: 'Setembro', 10: 'Outubro', 11: 'Novembro', 12: 'Dezembro'
    }
    return months.get(mes, f'Mês {mes}')


def create_year_summary_deputado(despesas: List[dict], ano: int, deputado_info: dict) -> dict:
    """Create a comprehensive summary for a deputado in a specific year."""
    year_despesas = [d for d in despesas if d.get('ano') == ano]

    if not year_despesas:
        return None

    # Group by categories and suppliers
    categorias = defaultdict(list)
    fornecedores = defaultdict(list)
    meses_gastos = defaultdict(float)

    total_gasto = 0.0

    for despesa in year_despesas:
        valor = despesa.get('valorLiquido') or despesa.get('valorDocumento') or 0.0
        categoria = normalize_categoria_despesa(despesa.get('tipoDespesa'))
        fornecedor = despesa.get('nomeFornecedor', 'Sem fornecedor')
        mes = despesa.get('mes', 0)

        total_gasto += valor
        categorias[categoria].append(despesa)
        fornecedores[fornecedor].append(despesa)
        if mes > 0:
            meses_gastos[mes] += valor

    # Build categories summary
    categorias_resumo = []
    for categoria, despesas_cat in categorias.items():
        total_categoria = sum(d.get('valorLiquido', d.get('valorDocumento', 0)) for d in despesas_cat)
        categorias_resumo.append({
            'categoria': categoria,
            'total': round(total_categoria, 2),
            'quantidade_transacoes': len(despesas_cat),
            'porcentagem_do_total': round((total_categoria / total_gasto) * 100, 2) if total_gasto > 0 else 0
        })

    categorias_resumo.sort(key=lambda x: x['total'], reverse=True)

    # Build suppliers summary
    fornecedores_resumo = []
    for fornecedor, despesas_forn in fornecedores.items():
        total_fornecedor = sum(d.get('valorLiquido', d.get('valorDocumento', 0)) for d in despesas_forn)
        cnpj = despesas_forn[0].get('cnpjCpfFornecedor', '') if despesas_forn else ''
        fornecedores_resumo.append({
            'nome': fornecedor,
            'cnpj': cnpj,
            'total': round(total_fornecedor, 2),
            'quantidade_transacoes': len(despesas_forn),
            'porcentagem_do_total': round((total_fornecedor / total_gasto) * 100, 2) if total_gasto > 0 else 0
        })

    fornecedores_resumo.sort(key=lambda x: x['total'], reverse=True)

    # Monthly distribution
    meses_resumo = []
    for mes, total_mes in meses_gastos.items():
        meses_resumo.append({
            'mes': mes,
            'nome_mes': get_month_name(mes),
            'total': round(total_mes, 2),
            'porcentagem_do_total': round((total_mes / total_gasto) * 100, 2) if total_gasto > 0 else 0
        })

    meses_resumo.sort(key=lambda x: x['mes'])

    return {
        'metadata': {
            'deputado': deputado_info,
            'ano': ano,
            'total_despesas': round(total_gasto, 2),
            'quantidade_transacoes': len(year_despesas),
            'quantidade_categorias': len(categorias),
            'quantidade_fornecedores': len(fornecedores),
            'periodo_inicio': min((d.get('dataDocumento') for d in year_despesas if d.get('dataDocumento')), default=None),
            'periodo_fim': max((d.get('dataDocumento') for d in year_despesas if d.get('dataDocumento')), default=None),
            'generatedAt': datetime.now().isoformat()
        },
        'resumo_categorias': categorias_resumo,
        'resumo_fornecedores': fornecedores_resumo,
        'distribuicao_mensal': meses_resumo,
        'despesas_detalhadas': year_despesas
    }


def create_year_summary_fornecedor(all_despesas: List[dict], ano: int, fornecedor_info: dict) -> dict:
    """Create a comprehensive summary for a fornecedor in a specific year."""
    year_despesas = [d for d in all_despesas if d.get('ano') == ano]

    if not year_despesas:
        return None

    # Group by deputado, categories, and months
    deputados_do_ano = defaultdict(list)
    categorias_do_ano = defaultdict(float)
    meses_do_ano = defaultdict(float)

    total_ano = 0.0

    for despesa in year_despesas:
        dep_id = despesa.get('deputado_id')
        valor = despesa.get('valorLiquido') or despesa.get('valorDocumento') or 0.0
        categoria = normalize_categoria_despesa(despesa.get('tipoDespesa'))
        mes = despesa.get('mes', 0)

        deputados_do_ano[dep_id].append(despesa)
        categorias_do_ano[categoria] += valor
        if mes > 0:
            meses_do_ano[mes] += valor
        total_ano += valor

    # Build deputados summary for this year
    deputados_resumo = []
    for dep_id, despesas_dep in deputados_do_ano.items():
        total_deputado = sum(d.get('valorLiquido', d.get('valorDocumento', 0)) for d in despesas_dep)
        deputado_nome = despesas_dep[0].get('deputado_nome', '') if despesas_dep else ''
        deputados_resumo.append({
            'deputado_id': dep_id,
            'deputado_nome': deputado_nome,
            'total': round(total_deputado, 2),
            'quantidade_transacoes': len(despesas_dep),
            'porcentagem_do_total': round((total_deputado / total_ano) * 100, 2) if total_ano > 0 else 0
        })

    deputados_resumo.sort(key=lambda x: x['total'], reverse=True)

    # Build categories summary
    categorias_resumo = []
    for categoria, total_cat in categorias_do_ano.items():
        categorias_resumo.append({
            'categoria': categoria,
            'total': round(total_cat, 2),
            'porcentagem_do_total': round((total_cat / total_ano) * 100, 2) if total_ano > 0 else 0
        })

    categorias_resumo.sort(key=lambda x: x['total'], reverse=True)

    # Monthly distribution
    meses_resumo = []
    for mes, total_mes in meses_do_ano.items():
        meses_resumo.append({
            'mes': mes,
            'nome_mes': get_month_name(mes),
            'total': round(total_mes, 2),
            'porcentagem_do_total': round((total_mes / total_ano) * 100, 2) if total_ano > 0 else 0
        })

    meses_resumo.sort(key=lambda x: x['mes'])

    return {
        'metadata': {
            'fornecedor': fornecedor_info,
            'ano': ano,
            'total_recebido': round(total_ano, 2),
            'quantidade_transacoes': len(year_despesas),
            'quantidade_deputados': len(deputados_do_ano),
            'quantidade_categorias': len(categorias_do_ano),
            'periodo_inicio': min((d.get('dataDocumento') for d in year_despesas if d.get('dataDocumento')), default=None),
            'periodo_fim': max((d.get('dataDocumento') for d in year_despesas if d.get('dataDocumento')), default=None),
            'generatedAt': datetime.now().isoformat()
        },
        'resumo_deputados': deputados_resumo,
        'resumo_categorias': categorias_resumo,
        'distribuicao_mensal': meses_resumo,
        'despesas_detalhadas': year_despesas
    }


def print_info(message: str) -> None:
    """Print info message."""
    print(f"ℹ️  {message}")


def print_success(message: str) -> None:
    """Print success message."""
    print(f"✅ {message}")


def print_error(message: str) -> None:
    """Print error message."""
    print(f"❌ {message}")


def fetch_json(url: str) -> dict:
    """Fetch JSON data from URL."""
    print_info(f"Fetching: {url}")

    req = Request(url)
    req.add_header("Accept", "application/json")
    req.add_header("User-Agent", "a-republica-etl-python/0.1")

    try:
        with urlopen(req, timeout=30) as response:
            if response.status != 200:
                raise Exception(f"HTTP {response.status}")
            return json.loads(response.read().decode())
    except Exception as e:
        print_error(f"Failed to fetch {url}: {e}")
        raise


def fetch_deputados(legislatura: int, limit: Optional[int] = None) -> List[dict]:
    """
    Fetch deputados using API to ensure rich metadata (Party, UF, Photo).
    The Bulk 'deputados.json' lacks critical fields, so API is superior for the Entity list.
    """
    console.print(f"[bold cyan]Hybrid ETL:[/bold cyan] Fetching Deputados list from API (for rich metadata)...")
    
    # We use the legacy API function which is reliable and gives full data
    deputados = fetch_deputados_api_legacy(legislatura, limit)
    
    if deputados:
        console.print(f"[green]✓ Loaded {len(deputados)} deputies from API[/green]")
        return deputados

    # If API fails hard, we *could* fallback to Bulk, but the user emphasized API usage.
    # For now, let's strictly return the API result. 
    # If the user wants robust fallback, we add it later.
    return []

def fetch_deputados_api_legacy(legislatura: int, limit: Optional[int] = None) -> List[dict]:
    """Fetch deputados for a legislatura."""
    print_info(f"Fetching deputados for legislatura {legislatura}")

    deputados = []
    params = {
        "idLegislatura": legislatura,
        "ordem": "ASC",
        "ordenarPor": "nome",
        "itens": "100"
    }

    url = f"{CAMARA_API_BASE}/deputados?{urlencode(params)}"

    while url:
        data = fetch_json(url)
        deputados.extend(data.get("dados", []))

        if limit and len(deputados) >= limit:
            deputados = deputados[:limit]
            break

        # Find next URL
        next_url = None
        links = data.get("links", [])
        for link in links:
            if link.get("rel") == "next":
                next_url = link.get("href")
                break

        url = next_url

        if url:
            time.sleep(WAIT_BETWEEN_REQUESTS_MS / 1000.0)
    print_success(f"Found {len(deputados)} deputados")
    return deputados


from src.etlpython.sources.congresso_nacional.bulk_loader import BulkLoader
from rich.console import Console

console = Console()

# Initialize Bulk Loader (assuming execution from project root)
PROJECT_ROOT = Path.cwd()
bulk_loader = BulkLoader(PROJECT_ROOT / "bancoDados/Bulk-data")

def fetch_despesas(deputado_id: int, legislatura: int) -> List[dict]:
    "Fetch despesas for a deputado using Hybrid (Bulk First) strategy."
    
    # 1. Try Bulk Data first
    console.print(f"[bold cyan]Hybrid ETL:[/bold cyan] Checking bulk data for expenses...")
    
    # We need to know which years to fetch. 
    # For now, let's assume we want all years for the given legislatura.
    # Legislatura 56 (2019-2022), 57 (2023-2027)
    
    anos = []
    if legislatura == 56:
        anos = [2019, 2020, 2021, 2022]
    elif legislatura == 57:
        anos = [2023, 2024, 2025]
    
    all_despesas = []
    found_in_bulk = False
    
    for ano in anos:
        bulk_expenses = bulk_loader.get_deputy_expenses(deputado_id, legislatura, ano)
        if bulk_expenses:
            all_despesas.extend(bulk_expenses)
        else:
            # 2. Hybrid Fallback (Per Year)
            # User wants "Prefer Bulk". If Bulk is missing, we *should* fetch API.
            console.print(f"[dim]No bulk data for {ano}, skipping (Hybrid MVP)[/dim]")
            
    if all_despesas:
        return all_despesas

    # If absolutely no bulk data found, maybe fallback to full legacy API?
    console.print(f"[yellow]No bulk data found for {deputado_id}, falling back to API...[/yellow]")
    return fetch_despesas_api_legacy(deputado_id, legislatura)

def fetch_despesas_api_legacy(deputado_id: int, legislatura: int) -> List[dict]:
    """Fetch despesas for a deputado from a specific legislatura."""
    print_info(f"Fetching despesas for deputado {deputado_id}")

    all_despesas = []
    params = {
        "idLegislatura": legislatura,
        "itens": "100",
        "ordem": "ASC",
        "ordenarPor": "ano"
    }

    url = f"{CAMARA_API_BASE}/deputados/{deputado_id}/despesas?{urlencode(params)}"

    while url:
        data = fetch_json(url)
        despesas = data.get("dados", [])
        all_despesas.extend(despesas)

        if len(all_despesas) >= MAX_EXPENSES_PER_DEPUTADO:
            all_despesas = all_despesas[:MAX_EXPENSES_PER_DEPUTADO]
            break

        # Find next URL
        next_url = None
        links = data.get("links", [])
        for link in links:
            if link.get("rel") == "next":
                next_url = link.get("href")
                break

        url = next_url

        if url:
            time.sleep(WAIT_BETWEEN_REQUESTS_MS / 1000.0)

    return all_despesas


def normalize_cnpj(value: Optional[str]) -> Optional[str]:
    """Normalize CNPJ."""
    if not value:
        return None
    cleaned = ''.join(c for c in value if c.isdigit())
    return cleaned if cleaned else None


def normalize_categoria_despesa(categoria: Optional[str]) -> str:
    """Normalize expense category by removing trailing dots and extra spaces."""
    if not categoria:
        return "Despesa não especificada"

    # Remove trailing dots and strip whitespace
    normalized = categoria.strip()
    if normalized.endswith('.'):
        normalized = normalized[:-1].strip()

    return normalized if normalized else "Despesa não especificada"


    return normalized if normalized else "Despesa não especificada"


def process_data(deputados: List[dict], legislatura: int, data_lake_dir: Path) -> tuple:
    """Process deputados and build supplier data with hierarchical storage."""
    # List to collect all normalized expenses for SQLite
    all_expenses_records = []
    
    # Pre-load Bulk Membership Data (Optimization)
    console.print("[bold cyan]Hybrid ETL:[/bold cyan] Pre-loading Bulk Frentes/Orgaos/Grupos indexes...")
    frentes_membros = bulk_loader.get_frentes_membros()
    orgaos_membros = bulk_loader.get_orgaos_membros(legislatura)
    grupos_membros = bulk_loader.get_grupos_membros()
    
    frentes_index = defaultdict(list)
    for membro in frentes_membros:
        # Extract ID from uriDeputado
        uri = membro.get("uriDeputado", "")
        if uri:
            try:
                d_id = int(uri.split("/")[-1])
                frentes_index[d_id].append({
                    "idFrente": membro.get("idFrente"),
                    "titulo": membro.get("titulo"),
                    "cargo": membro.get("cargo")
                })
            except: pass

    # Orgaos Members
    orgaos_index = defaultdict(list)
    for membro in orgaos_membros:
         uri = membro.get("uriDeputado", "")
         if uri:
            try:
                d_id = int(uri.split("/")[-1])
                orgaos_index[d_id].append({
                    "idOrgao": membro.get("idOrgao"),
                    "siglaOrgao": membro.get("siglaOrgao"),
                    "cargo": membro.get("cargo"),
                    "titulo": membro.get("nomeOrgao")
                })
            except: pass

    # Grupos Members
    # Schema: item["membro"]["uri"] -> "https://.../deputados/220599"
    grupos_index = defaultdict(list)
    for grupo in grupos_membros:
        membro = grupo.get("membro", {})
        uri = membro.get("uri", "")
        if uri:
            try:
                d_id = int(uri.split("/")[-1])
                grupos_index[d_id].append({
                    "idGrupo": grupo.get("idGrupo"),
                    "nomeGrupo": grupo.get("nomeGrupo"),
                    "cargo": membro.get("cargo"),
                    "tipo": "Atual"
                })
            except: pass
            
    # Grupos Historico (Challenge: Linking to deputy? Many historical records just have 'presidenteName')
    # Use BulkLoader.get_grupos() for metadata if needed.
    # Logic note: 'gruposHistorico.json' seems to track status changes of the group itself, not member history?
    # Audit result for 'gruposHistorico.json':
    # "presidente": "ÁTILA LINS", "presidenteUri": ".../deputados/74090"
    # This file tracks who was PRESDIENTE at certain times.
    grupos_historico = bulk_loader.get_grupos_historico()
    for hist in grupos_historico:
        uri = hist.get("presidenteUri", "")
        if uri:
            try:
                d_id = int(uri.split("/")[-1])
                grupos_index[d_id].append({
                    "idGrupo": hist.get("id"),
                    "nomeGrupo": hist.get("nome"),
                    "cargo": "Presidente (Histórico)",
                    "dataStatus": hist.get("dataStatus"),
                    "tipo": "Histórico"
                })
            except: pass


    supplier_map = {}
    deputados_resumo = []

    # --- Legislature Dates & Mesas ---
    console.print("[bold cyan]Hybrid ETL:[/bold cyan] Configurando datas e Mesa Diretora...")
    
    # 1. Legislature Dates
    leg_index = bulk_loader.get_legislaturas_index()
    data_inicio_leg = None
    data_fim_leg = None
    
    for leg in leg_index:
        if leg.get("idLegislatura") == legislatura:
            data_inicio_leg = leg.get("dataInicio")
            data_fim_leg = leg.get("dataFim")
            break
            
    if data_inicio_leg:
        console.print(f"   📅 [green]Legislatura {legislatura}: {data_inicio_leg} a {data_fim_leg}[/green]")
    else:
        # Fallback hardcoded for 56/57 if file missing, but user said file IS missing usage, so we use file.
        # But if lookup fails...
        console.print(f"   ⚠️ [yellow]Legislatura {legislatura} não encontrada no índice. Usando filtro apenas por ano.[/yellow]")

    # 2. Mesa Diretora
    mesas_data = bulk_loader.get_mesas()
    mesas_index = defaultdict(list)
    for cargo in mesas_data:
        if str(cargo.get("idLegislatura")) == str(legislatura):
            uri = cargo.get("uriDeputado", "")
            if uri:
                try:
                    d_id = int(uri.split("/")[-1])
                    mesas_index[d_id].append({
                        "idOrgao": cargo.get("idOrgao"),
                        "siglaOrgao": cargo.get("siglaOrgao"),
                        "nomeOrgao": cargo.get("nomeOrgao"),
                        "cargo": cargo.get("cargo"),
                        "dataInicio": cargo.get("dataInicio"),
                        "dataFim": cargo.get("dataFim")
                    })
                except: pass

    # Create base directories
    congresso_dir = data_lake_dir / "monitordespesas" / "congressoNacional"
    deputados_federais_dir = congresso_dir / "camaraDeputados" / "deputadosFederais" / "idDeputados"
    fornecedores_dir = congresso_dir / "fornecedores" / "cnpj"

    for i, deputado in enumerate(deputados, 1):
        print_info(f"({i}/{len(deputados)}) Processing {deputado.get('nome', 'Unknown')} (ID: {deputado.get('id')})")

        deputado_id = deputado.get("id")
        if not deputado_id:
            continue

        # Fetch despesas
        despesas = fetch_despesas(deputado_id, legislatura)

        total_despesas = 0.0
        fornecedores_deputado = set()

        # Create deputado directory
        deputado_dir = deputados_federais_dir / str(deputado_id)
        deputado_dir.mkdir(parents=True, exist_ok=True)

        # Deputado data structure
        deputado_data = {
            "metadata": {
                "deputado": deputado,
                "legislatura": legislatura,
                "generatedAt": datetime.now().isoformat(),
                "totalDespesas": 0.0,
                "quantidadeDespesas": len(despesas)
            },
            "despesas": [],
            "fornecedores": {},
            "categorias": {},
            "anosSumario": {}
        }

        # Process each despesa
        for despesa in despesas:
            # --- STRICT DATE FILTERING ---
            if data_inicio_leg and data_fim_leg:
                data_doc = despesa.get("dataDocumento")
                # Fallback to dataEmissao if needed
                if not data_doc:
                     data_doc = despesa.get("dataEmissao")
                     
                if data_doc:
                    # Compare strings YYYY-MM-DD
                    if not (data_inicio_leg <= data_doc <= data_fim_leg):
                        # Skip expense outside legislature bounds (e.g. Jan before start)
                        continue
        
            valor = despesa.get("valorLiquido") or despesa.get("valorDocumento") or 0.0
            if valor > 0:
                total_despesas += valor

            # Normalize category in the original despesa
            original_categoria = despesa.get("tipoDespesa")
            normalized_categoria = normalize_categoria_despesa(original_categoria)
            despesa["tipoDespesa"] = normalized_categoria

            # Add to deputado's despesas
            deputado_data["despesas"].append(despesa)

            # Process supplier
            cnpj = normalize_cnpj(despesa.get("cnpjCpfFornecedor"))
            nome_fornecedor = (despesa.get("nomeFornecedor") or "").strip()

            if nome_fornecedor:
                key = cnpj if cnpj else nome_fornecedor.lower()
                fornecedores_deputado.add(key)

                # Update deputado's fornecedores summary
                if key not in deputado_data["fornecedores"]:
                    deputado_data["fornecedores"][key] = {
                        "nome": nome_fornecedor,
                        "cnpj": cnpj,
                        "total": 0.0,
                        "transacoes": 0
                    }
                deputado_data["fornecedores"][key]["total"] += valor
                deputado_data["fornecedores"][key]["transacoes"] += 1

                # Update categories for deputado (already normalized)
                categoria = normalized_categoria
                deputado_data["categorias"][categoria] = deputado_data["categorias"].get(categoria, 0.0) + valor

                # Update years for deputado
                ano = despesa.get("ano")
                if ano not in deputado_data["anosSumario"]:
                    deputado_data["anosSumario"][ano] = {"total": 0.0, "transacoes": 0}
                deputado_data["anosSumario"][ano]["total"] += valor
                deputado_data["anosSumario"][ano]["transacoes"] += 1

                # Global supplier map
                if key not in supplier_map:
                    supplier_map[key] = {
                        "id": key,
                        "nome": nome_fornecedor,
                        "cnpj": cnpj,
                        "total": 0.0,
                        "transacoes": 0,
                        "deputados": set(),
                        "categorias": {},
                        "anos": {},
                        "despesas_por_deputado": {}
                    }

                supplier = supplier_map[key]
                supplier["total"] += valor
                supplier["transacoes"] += 1
                supplier["deputados"].add(deputado_id)

                # Track despesas by deputado for this supplier
                if deputado_id not in supplier["despesas_por_deputado"]:
                    supplier["despesas_por_deputado"][deputado_id] = {
                        "deputado": deputado,
                        "total": 0.0,
                        "transacoes": 0,
                        "despesas": []
                    }
                supplier["despesas_por_deputado"][deputado_id]["total"] += valor
                supplier["despesas_por_deputado"][deputado_id]["transacoes"] += 1
                supplier["despesas_por_deputado"][deputado_id]["despesas"].append(despesa)

                # Categories
                supplier["categorias"][categoria] = supplier["categorias"].get(categoria, 0.0) + valor

                # Years
                if ano not in supplier["anos"]:
                    supplier["anos"][ano] = {"total": 0.0, "transacoes": 0, "deputados": set()}
                supplier["anos"][ano]["total"] += valor
                supplier["anos"][ano]["transacoes"] += 1
                supplier["anos"][ano]["deputados"].add(deputado_id)

            # Create ExpenseRecord for SQLite
            try:
                # Handle potential float conversion issues
                val_doc = despesa.get("valorDocumento")
                val_liq = despesa.get("valorLiquido")
                
                exp_record = ExpenseRecord(
                    deputado_id=deputado_id,
                    fornecedor_id=key if nome_fornecedor else None,
                    fornecedor_nome=nome_fornecedor or "Sem Fornecedor",
                    fornecedor_documento=cnpj,
                    ano=despesa.get("ano"),
                    mes=despesa.get("mes"),
                    tipo_despesa=normalized_categoria,
                    valor_documento=float(val_doc) if val_doc is not None else 0.0,
                    valor_liquido=float(val_liq) if val_liq is not None else 0.0,
                    cod_documento=despesa.get("codDocumento"),
                    num_documento=despesa.get("numDocumento"),
                    url_documento=despesa.get("urlDocumento")
                )
                all_expenses_records.append(exp_record)
            except Exception as e:
                print_error(f"Error creating ExpenseRecord: {e}")

        # Update deputado totals
        deputado_data["metadata"]["totalDespesas"] = round(total_despesas, 2)
        
        # Enrich with Frentes & Orgaos (Bulk Data)
        frentes = frentes_index.get(deputado_id, [])
        orgaos = orgaos_index.get(deputado_id, [])
        grupos = grupos_index.get(deputado_id, [])
        
        if frentes:
            deputado_data["metadata"]["frentes"] = frentes
        if orgaos:
            deputado_data["metadata"]["orgaos"] = orgaos
        if grupos:
            deputado_data["metadata"]["grupos"] = grupos
            
        mesas = mesas_index.get(deputado_id, [])
        if mesas:
            deputado_data["metadata"]["mesaDiretora"] = mesas
        
        # Save deputado data (LEGACY JSON REMOVED)
        # write_json(deputado_dir / "dados_completos.json", deputado_data)

        # Create year hierarchies for deputado
        years = set(d.get('ano') for d in despesas if d.get('ano'))
        for ano in sorted(years):
            print_info(f"Creating year summary for deputado {deputado_id}, year {ano}")
            year_summary = create_year_summary_deputado(despesas, ano, deputado)
            if year_summary:
                # Create year directory
                year_dir = deputado_dir / "anos" / str(ano)
                year_dir.mkdir(parents=True, exist_ok=True)

                # Write year summary
                # Write year summary (LEGACY JSON REMOVED)
                # write_json(year_dir / "resumo_anual.json", year_summary)

                # Write simplified summary
                simplified_summary = {
                    'deputado': deputado,
                    'ano': ano,
                    'total_gasto': year_summary['metadata']['total_despesas'],
                    'quantidade_transacoes': year_summary['metadata']['quantidade_transacoes'],
                    'principais_categorias': year_summary['resumo_categorias'][:5],
                    'principais_fornecedores': year_summary['resumo_fornecedores'][:10],
                    'distribuicao_mensal': year_summary['distribuicao_mensal']
                }
                # write_json(year_dir / "resumo_simplificado.json", simplified_summary)

        # Add deputado summary
        deputados_resumo.append({
            "id": deputado_id,
            "nome": deputado.get("nome", ""),
            "siglaPartido": deputado.get("siglaPartido", ""),
            "siglaUf": deputado.get("siglaUf", ""),
            "totalDespesas": round(total_despesas, 2),
            "numeroDespesas": len(despesas),
            "fornecedoresIdentificados": len(fornecedores_deputado)
        })

    # Save supplier data hierarchically (LEGACY JSON REMOVED)
    # save_suppliers_hierarchically(supplier_map, fornecedores_dir)

    return supplier_map, deputados_resumo, all_expenses_records


def save_suppliers_hierarchically(supplier_map: Dict, fornecedores_dir: Path) -> None:
    """Save suppliers data hierarchically by CNPJ."""
    for key, supplier in supplier_map.items():
        cnpj = supplier.get("cnpj")
        if cnpj:
            # Use CNPJ as directory name
            supplier_dir = fornecedores_dir / cnpj
        else:
            # Use sanitized name for suppliers without CNPJ
            safe_name = supplier.get("nome", "unknown").replace("/", "_").replace("\\", "_")[:50]
            supplier_dir = fornecedores_dir / "sem_cnpj" / safe_name

        supplier_dir.mkdir(parents=True, exist_ok=True)

        # Build supplier data structure
        supplier_data = {
            "metadata": {
                "fornecedor": {
                    "nome": supplier["nome"],
                    "cnpj": supplier["cnpj"],
                    "total_recebido": round(supplier["total"], 2),
                    "numero_transacoes": supplier["transacoes"],
                    "numero_deputados": len(supplier["deputados"])
                },
                "generatedAt": datetime.now().isoformat()
            },
            "categorias": {
                cat: round(total, 2)
                for cat, total in sorted(supplier["categorias"].items(), key=lambda x: x[1], reverse=True)
            },
            "anos": {
                str(ano): {
                    "total": round(info["total"], 2),
                    "transacoes": info["transacoes"],
                    "deputados": len(info["deputados"])
                }
                for ano, info in sorted(supplier["anos"].items())
            },
            "deputados": {}
        }

        # Add deputados data for this supplier
        for deputado_id, dep_data in supplier["despesas_por_deputado"].items():
            supplier_data["deputados"][str(deputado_id)] = {
                "deputado": dep_data["deputado"],
                "total": round(dep_data["total"], 2),
                "transacoes": dep_data["transacoes"],
                "despesas": dep_data["despesas"]
            }

        # Save supplier data (LEGACY JSON REMOVED)
        # write_json(supplier_dir / "dados_completos.json", supplier_data)

        # Create year hierarchies for fornecedor
        # Collect all despesas from all deputados for this supplier
        all_despesas = []
        for dep_id, dep_data in supplier["despesas_por_deputado"].items():
            despesas = dep_data["despesas"]
            for despesa in despesas:
                despesa_copy = despesa.copy()
                despesa_copy['deputado_id'] = dep_id
                despesa_copy['deputado_nome'] = dep_data["deputado"].get('nome', '')
                all_despesas.append(despesa_copy)

        # Group by year
        years = set(d.get('ano') for d in all_despesas if d.get('ano'))

        for ano in sorted(years):
            print_info(f"Creating year summary for fornecedor {supplier['nome']}, year {ano}")
            year_summary = create_year_summary_fornecedor(all_despesas, ano, {
                "nome": supplier["nome"],
                "cnpj": supplier["cnpj"],
                "total_recebido": supplier["total"],
                "numero_transacoes": supplier["transacoes"],
                "numero_deputados": len(supplier["deputados"])
            })

            if year_summary:
                # Create year directory
                year_dir = supplier_dir / "anos" / str(ano)
                year_dir.mkdir(parents=True, exist_ok=True)

                # Write year summary
                # Write year summary (LEGACY JSON REMOVED)
                # write_json(year_dir / "resumo_anual.json", year_summary)

                # Simplified summary
                simplified_summary = {
                    'fornecedor': {
                        "nome": supplier["nome"],
                        "cnpj": supplier["cnpj"],
                        "total_recebido": supplier["total"],
                        "numero_transacoes": supplier["transacoes"],
                        "numero_deputados": len(supplier["deputados"])
                    },
                    'ano': ano,
                    'total_recebido': year_summary['metadata']['total_recebido'],
                    'quantidade_transacoes': year_summary['metadata']['quantidade_transacoes'],
                    'principais_deputados': year_summary['resumo_deputados'][:5],
                    'principais_categorias': year_summary['resumo_categorias'][:5],
                    'distribuicao_mensal': year_summary['distribuicao_mensal']
                }
                # write_json(year_dir / "resumo_simplificado.json", simplified_summary)


def build_fornecedores_output(supplier_map: Dict) -> List[dict]:
    """Build final fornecedores output."""
    fornecedores = []

    # Sort by total amount
    sorted_suppliers = sorted(supplier_map.values(), key=lambda x: x["total"], reverse=True)

    for i, supplier in enumerate(sorted_suppliers, 1):
        # Build categories
        categorias = [
            {"categoria": cat, "total": round(total, 2)}
            for cat, total in sorted(supplier["categorias"].items(), key=lambda x: x[1], reverse=True)
        ]

        principal_categoria = categorias[0]["categoria"] if categorias else None

        # Build years
        anos = [
            {
                "ano": ano,
                "total": round(info["total"], 2),
                "numeroTransacoes": info["transacoes"],
                "numeroDeputados": len(info["deputados"])
            }
            for ano, info in sorted(supplier["anos"].items())
        ]

        fornecedor = {
            "id": supplier.get("id") or supplier["cnpj"] or supplier["nome"],
            "nome": supplier["nome"],
            "cnpj_cpf": supplier["cnpj"],
            "tipo_fornecedor": None,
            "tipo_despesa_principal": principal_categoria,
            "total_recebido": round(supplier["total"], 2),
            "numero_transacoes": supplier["transacoes"],
            "numero_deputados": len(supplier["deputados"]),
            "score_suspeicao": None,
            "categorias": categorias,
            "anos": anos,
            "ranking": i,
            "created_at": datetime.now().isoformat()
        }

        fornecedores.append(fornecedor)

    return fornecedores


def write_json(file_path: Path, data) -> None:
    """Write data to JSON file."""
    file_path.parent.mkdir(parents=True, exist_ok=True)
    with open(file_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=2, ensure_ascii=False, default=str)
    print_success(f"Written: {file_path}")


def main():
    """Main ETL function."""
    import sys

    # Parse arguments
    legislatura = int(sys.argv[1]) if len(sys.argv) > 1 else 57
    limit = int(sys.argv[2]) if len(sys.argv) > 2 else None

    print(f"🐍 ETL Python - Despesas dos Deputados")
    print(f"Legislature: {legislatura}")
    if limit:
        print(f"Limit: {limit} deputados")

    print(f"Processing all years for legislatura {legislatura}")

    try:
        # Get project root (4 levels up from this file)
        project_root = Path(__file__).resolve().parents[2]
        data_lake_dir = project_root / "bancoDados"
        monitor_dir = data_lake_dir / "monitordespesas"

        print_info(f"Project root: {project_root}")

        # Extract deputados
        deputados = fetch_deputados(legislatura, limit)

        if not deputados:
            print_error("No deputados found")
            return

        # Process data
        supplier_map, deputados_resumo, all_expenses_records = process_data(deputados, legislatura, data_lake_dir)

        # Build output
        fornecedores = build_fornecedores_output(supplier_map)

        # Calculate stats
        total_despesas = sum(f["total_recebido"] for f in fornecedores)

        # Write consolidated files in congressoNacional structure (LEGACY JSON REMOVED)
        congresso_dir = data_lake_dir / "monitordespesas" / "congressoNacional"
        # write_json(congresso_dir / "fornecedores" / "fornecedores.json", fornecedores)
        # write_json(congresso_dir / "camaraDeputados" / "deputadosFederais" / "deputados.json", deputados_resumo)

        # Get unique years from processed data
        anos_processados = sorted(set(
            ano for fornecedor in supplier_map.values()
            for ano in fornecedor.get("anos", {}).keys()
        ))

        # Write manifest
        manifest = {
            "generatedAt": datetime.now().isoformat(),
            "legislatura": legislatura,
            "anos": anos_processados,
            "totalDeputados": len(deputados_resumo),
            "totalFornecedores": len(fornecedores),
            "totalDespesas": round(total_despesas, 2)
        }
        # write_json(monitor_dir / "manifest.json", manifest)

        # --- SQLite Generation ---
        print("\n📦 Generating SQLite database...")
        
        # 1. Convert Deputados to objects
        deputados_objects = []
        for d in deputados_resumo:
            # Add required fields using available data
            d_copy = d.copy()
            d_copy["partido"] = d.get("siglaPartido", "")
            d_copy["uf"] = d.get("siglaUf", "")
            deputados_objects.append(BaseLegisladorResumo(**d_copy))

        # 2. Convert Fornecedores to objects
        fornecedores_objects = []
        for f in fornecedores:
            # Convert nested lists to typed objects
            cats_objs = [CategoriaInfo(**c) for c in f.get("categorias", [])]
            
            years_objs = []
            for y_dict in f.get("anos", []):
                # Ensure keys match AnoInfo
                y_copy = y_dict.copy()
                if "numeroTransacoes" in y_copy:
                    y_copy["numero_transacoes"] = y_copy.pop("numeroTransacoes")
                if "numeroDeputados" in y_copy:
                    y_copy["numero_legisladores"] = y_copy.pop("numeroDeputados")
                years_objs.append(AnoInfo(**y_copy))

            f_copy = f.copy()
            f_copy["categorias"] = cats_objs
            f_copy["anos"] = years_objs
            
            # Map numero_deputados to numero_legisladores
            if "numero_deputados" in f_copy:
                 val = f_copy["numero_deputados"]
                 f_copy["numero_legisladores"] = val
            
            fornecedores_objects.append(BaseFornecedor(**f_copy))

        # 3. Save to SQLite
        try:
            sqlite_path = monitor_dir / "monitordespesas.db"
            
            data_payload = {
                "deputados": deputados_objects,
                "fornecedores": fornecedores_objects,
                "despesas": all_expenses_records,
                "manifest": manifest
            }
            
            save_to_sqlite(data_payload, sqlite_path)
            print_success(f"Database generated at: {sqlite_path}")
            
        except Exception as e:
            print_error(f"Failed to generate SQLite database: {e}")
            import traceback
            traceback.print_exc()



        # Print summary
        print()
        print_success("ETL completed successfully!")
        print_success(f"📊 Fornecedores consolidated: {len(fornecedores)}")
        print_success(f"🏛️  Deputados processed: {len(deputados_resumo)}")
        print_success(f"💰 Total expenses: R$ {total_despesas:,.2f}")

    except Exception as e:
        print_error(f"ETL failed: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()