"""Gera fonte/src/atencaoData.ts (dados da aba 3) a partir de dados/tratados/lista_atencao.csv.
Rodar depois de atencao.py, a partir de qualquer pasta."""
import json
from pathlib import Path

import pandas as pd

AQUI = Path(__file__).resolve().parent
d = pd.read_csv(AQUI.parent / "dados/tratados/lista_atencao.csv", sep=";", decimal=",",
                encoding="utf-8-sig", dtype={"numero": str}, keep_default_na=False)
d["partida_prevista"] = pd.to_datetime(d.partida_prevista)
sinais = sorted(d.sinais.unique()); si = {s: i for i, s in enumerate(sinais)}
dias = sorted(d.partida_prevista.dt.strftime("%Y-%m-%d").unique()); di = {s: i for i, s in enumerate(dias)}
nivel = {"Alta": 2, "Média": 1, "Normal": 0}
voos = [[di[r.partida_prevista.strftime("%Y-%m-%d")], r.partida_prevista.hour * 60 + r.partida_prevista.minute,
         1 if r.origem == "SBRJ" else 0, r.empresa, r.numero, r.destino, round(float(r.risco) * 1000),
         nivel[r.nivel], si[r.sinais], int(r.atrasou)] for r in d.itertuples()]
js = json.dumps({"dias": dias, "sinais": sinais, "voos": voos}, ensure_ascii=False, separators=(",", ":"))
(AQUI / "fonte/src/atencaoData.ts").write_text(
    "// gerado a partir de dados/tratados/lista_atencao.csv\n"
    "const D: { dias: string[]; sinais: string[]; voos: any[][] } = JSON.parse("
    + json.dumps(js, ensure_ascii=False) + ");\nexport default D;\n", encoding="utf-8", newline="\n")
print(len(voos), "voos gravados")
