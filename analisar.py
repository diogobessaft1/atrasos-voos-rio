"""Roda a análise e estima o efeito da chuva comparando voos semelhantes."""
import os
import random
from collections import defaultdict
from pathlib import Path

import duckdb

os.chdir(Path(__file__).resolve().parent)
con = duckdb.connect()
con.execute("SET threads = 1")
con.execute("SET memory_limit = '1GB'")
con.execute(Path("sql/02_analise.sql").read_text(encoding="utf-8"))

for linha in con.execute("SELECT * FROM por_condicao").fetchall():
    print(*linha, sep=" | ")


def diferenca(linhas):
    """Atraso com chuva menos sem chuva, dentro de cada grupo comparável."""
    g = defaultdict(lambda: [0, 0, 0, 0])  # n_seco, atr_seco, n_chuva, atr_chuva
    for chave, chuva, n, atr in linhas:
        i = 2 if chuva else 0
        g[chave][i] += n
        g[chave][i + 1] += atr
    soma = peso = 0
    for ns, a_s, nc, ac in g.values():
        if ns and nc:  # só grupos que têm os dois casos
            soma += nc * (ac / nc - a_s / ns)
            peso += nc
    return 100 * soma / peso, peso


random.seed(42)
print("\nEfeito da chuva entre voos da mesma companhia, hora e mês (pontos percentuais)")
for origem in ("SBGL", "SBRJ"):
    dias = defaultdict(list)
    for emp, hora, mes, dia, chuva, n, atr in con.execute(
        "SELECT empresa, hora, mes, dia, chuva, n, atrasados FROM estratos "
        "WHERE origem = ? ORDER BY ALL", [origem]
    ).fetchall():
        dias[dia].append(((emp, hora, mes), chuva, n, atr))
    lista = list(dias.values())
    valor, peso = diferenca([x for d in lista for x in d])
    # reamostra dias inteiros: voos do mesmo dia não são independentes
    amostras = sorted(
        diferenca([x for d in random.choices(lista, k=len(lista)) for x in d])[0]
        for _ in range(500)
    )
    print(f"{origem}: {valor:.1f} (intervalo de 95%: {amostras[12]:.1f} a {amostras[487]:.1f}); "
          f"{peso} voos com chuva comparados")
