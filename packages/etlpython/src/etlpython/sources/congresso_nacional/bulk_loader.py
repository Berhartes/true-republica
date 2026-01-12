"""
Bulk Data Loader for Congresso Nacional.
Reads data from local 'bancoDados/Bulk-data' hierarchical JSONs.
"""

import json
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Generator

from rich.console import Console

console = Console()

class BulkLoader:
    def __init__(self, data_root: Path):
        self.data_root = data_root
        self.congresso_root = data_root / "congressoFederal"
        self._cache = {} # (legislatura, ano) -> dict[deputy_id, list[expenses]]
        
    def _read_json(self, path: Path) -> Any:
        if not path.exists():
            return None
        try:
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            console.print(f"[red]Error reading {path}: {e}[/red]")
            return None

    def load_year_cache(self, legislatura: int, ano: int) -> Dict[int, List[Dict[str, Any]]]:
        """Loads and indexes an entire year of expenses by deputy ID."""
        cache_key = (legislatura, ano)
        if cache_key in self._cache:
            return self._cache[cache_key]

        legislaturas_dir = self.congresso_root / "deputadosFederais" / "Legislaturas-e-despesas" / "camara"
        target_dir = None
        
        if not legislaturas_dir.exists():
            console.print(f"[yellow]Legislaturas dir not found: {legislaturas_dir}[/yellow]")
            return {}

        for path in legislaturas_dir.iterdir():
            if path.is_dir() and f"Legis {legislatura}" in path.name:
                target_dir = path
                break
        
        if not target_dir:
            return {}

        file_path = target_dir / f"Ano-{ano}.json"
        if not file_path.exists():
            return {}

        console.print(f"[bold blue]⚡ Loading bulk data for {ano} into memory (200MB+)...[/bold blue]")
        
        year_index = {}
        try:
            with open(file_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                
            if "dados" in data:
                for item in data["dados"]:
                    dep_id = item.get("idDeputado")
                    if not dep_id:
                        continue
                        
                    mapped = self._map_despesa(item)
                    if dep_id not in year_index:
                        year_index[dep_id] = []
                    year_index[dep_id].append(mapped)
            
            self._cache[cache_key] = year_index
            console.print(f"[green]✓ Loaded {len(year_index)} deputies from bulk {ano}[/green]")
            return year_index
                    
        except Exception as e:
            console.print(f"[red]Error loading {file_path}: {e}[/red]")
            return {}

    def get_deputy_expenses(self, deputy_id: int, legislatura: int, ano: int) -> List[Dict[str, Any]]:
        """Get expenses for a specific deputy from bulk cache."""
        index = self.load_year_cache(legislatura, ano)
        return index.get(deputy_id, [])

    def get_deputados(self) -> List[Dict[str, Any]]:
        """
        Reads deputados from 'deputadosfederais/deputados.json'.
        Returns list of dicts mapped to DeputadoApi-like structure.
        """
        target_path = self.congresso_root / "deputadosFederais" / "deputados.json"
        
        console.print(f"[dim]Reading bulk deputados from {target_path}[/dim]")
        
        data = self._read_json(target_path)
        if not data or "dados" not in data:
            console.print("[yellow]Bulk deputados not found or invalid format.[/yellow]")
            return []
        
        enhanced_data = []
        for dep in data["dados"]:
            # Extract ID from URI
            # uri: https://dadosabertos.camara.leg.br/api/v2/deputados/220593
            uri = dep.get("uri", "")
            if uri:
                try:
                    dep_id = int(uri.split("/")[-1])
                    dep["id"] = dep_id
                except ValueError:
                    dep["id"] = None
            
            enhanced_data.append(dep)
            
        return enhanced_data

    def _map_despesa(self, raw: Dict[str, Any]) -> Dict[str, Any]:
        """Maps Bulk-data expense schema to internal DespesaApi schema."""
        
        # Cleaning amounts (sometimes empty strings or strings with commas)
        def clean_float(val: Any) -> float:
            if isinstance(val, (float, int)):
                return float(val)
            if isinstance(val, str) and val.strip():
                try:
                    return float(val.replace(",", "."))
                except ValueError:
                    return 0.0
            return 0.0

        return {
            "ano": raw.get("ano") if raw.get("ano") else raw.get("legislatura"), # Fallback
            "mes": raw.get("mes"), 
            "tipoDespesa": raw.get("descricao"),
            "codDocumento": raw.get("numero"), 
            "tipoDocumento": raw.get("tipoDocumento"),
            "codTipoDocumento": raw.get("tipoDocumento"),
            "dataDocumento": raw.get("dataEmissao"),
            "numDocumento": raw.get("numero"),
            "valorDocumento": clean_float(raw.get("valorDocumento")),
            "urlDocumento": raw.get("urlDocumento"),
            "nomeFornecedor": raw.get("fornecedor"),
            "cnpjCpfFornecedor": raw.get("cnpjCPF", "").replace(".", "").replace("-", "").replace("/", "").strip(),
            "valorLiquido": clean_float(raw.get("valorLiquido")) or clean_float(raw.get("valorDocumento")),
            "valorGlosa": clean_float(raw.get("valorGlosa")),
            "numRessarcimento": raw.get("numeroRestituicao"), 
            "codLote": raw.get("lote"),
            "parcela": raw.get("parcela"),
            # Metadata for backfilling deputy info
            "siglaPartido": raw.get("siglaPartido"),
            "siglaUf": raw.get("siglaUF")
        }

    def get_frentes(self) -> List[Dict[str, Any]]:
        """Reads 'frentes.json'."""
        path = self.congresso_root / "deputadosFederais" / "Grupos-Frentes-Orgaos" / "Camara" / "frentes.json"
        console.print(f"[dim]Reading bulk frentes from {path}[/dim]")
        data = self._read_json(path)
        return data.get("dados", []) if data else []

    def get_orgaos(self) -> List[Dict[str, Any]]:
        """Reads 'orgaos.json' (Comissões)."""
        path = self.congresso_root / "deputadosFederais" / "Grupos-Frentes-Orgaos" / "Camara" / "orgaos.json"
        console.print(f"[dim]Reading bulk orgaos from {path}[/dim]")
        data = self._read_json(path)
        return data.get("dados", []) if data else []

    def get_frentes_membros(self) -> List[Dict[str, Any]]:
        """Reads members of frentes."""
        path = self.congresso_root / "deputadosFederais" / "Grupos-Frentes-Orgaos" / "Camara" / "frentesDeputados.json"
        console.print(f"[dim]Reading bulk frentes members from {path}[/dim]")
        data = self._read_json(path)
        return data.get("dados", []) if data else []

    def get_orgaos_membros(self, legislatura: int) -> List[Dict[str, Any]]:
        """Reads members of organs for a specific legislature."""
        # Note: File pattern is orgaosDeputados-L{XX}.json
        path = self.congresso_root / "deputadosFederais" / "Grupos-Frentes-Orgaos" / "Camara" / f"orgaosDeputados-L{legislatura}.json"
        if not path.exists():
             console.print(f"[yellow]No bulk organ members for L{legislatura}[/yellow]")
             return []
             
        console.print(f"[dim]Reading bulk orgaos members from {path}[/dim]")
        data = self._read_json(path)
        return data.get("dados", []) if data else []

    def get_grupos(self) -> List[Dict[str, Any]]:
        """Reads 'grupos.json' (Metadata for groups)."""
        path = self.congresso_root / "deputadosFederais" / "Grupos-Frentes-Orgaos" / "Camara" / "grupos.json"
        console.print(f"[dim]Reading bulk grupos metadata from {path}[/dim]")
        data = self._read_json(path)
        return data.get("dados", []) if data else []

    def get_grupos_membros(self) -> List[Dict[str, Any]]:
        """Reads members of grupos (Grupos Parlamentares)."""
        path = self.congresso_root / "deputadosFederais" / "Grupos-Frentes-Orgaos" / "Camara" / "gruposMembros.json"
        console.print(f"[dim]Reading bulk grupos members from {path}[/dim]")
        data = self._read_json(path)
        return data.get("dados", []) if data else []

    def get_grupos_historico(self) -> List[Dict[str, Any]]:
        """Reads 'gruposHistorico.json'."""
        path = self.congresso_root / "deputadosFederais" / "Grupos-Frentes-Orgaos" / "Camara" / "gruposHistorico.json"
        console.print(f"[dim]Reading bulk grupos historico from {path}[/dim]")
        data = self._read_json(path)
        return data.get("dados", []) if data else []

    def get_legislaturas_index(self) -> List[Dict[str, Any]]:
        """Reads 'indice-legislaturas.json'."""
        path = self.congresso_root / "deputadosFederais" / "Legislaturas-e-despesas" / "indice-legislaturas.json"
        console.print(f"[dim]Reading bulk legislaturas index from {path}[/dim]")
        data = self._read_json(path)
        return data.get("dados", []) if data else []

    def get_mesas(self) -> List[Dict[str, Any]]:
        """Reads 'legislaturasMesas.json'."""
        path = self.congresso_root / "deputadosFederais" / "Legislaturas-e-despesas" / "legislaturasMesas.json"
        console.print(f"[dim]Reading bulk mesas from {path}[/dim]")
        data = self._read_json(path)
        return data.get("dados", []) if data else []
