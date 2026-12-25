"""Margem de incerteza das diferenças por clima (bootstrap de dias inteiros)."""
import sys, numpy as np, pandas as pd, duckdb
P = sys.argv[1] if len(sys.argv) > 1 else "dados/tratados/partidas_clima.parquet"
d = duckdb.sql(f"""select origem, empresa, cast(partida_prevista as date) dia, hour(partida_prevista) hora,
  month(partida_prevista) mes, cancelado, atrasado, chuva, trovoada, vento_nos, visibilidade_km from '{P}'""").df()
rng = np.random.default_rng(42)
B = 4000
CONDS = {  # nome: (com a condição, sem a condição)
 "visibilidade < 5 km vs >= 10 km": (d.visibilidade_km < 5, d.visibilidade_km >= 9.9),
 "chuva vs sem chuva": (d.chuva == True, d.chuva == False),
 "trovoada vs sem trovoada": (d.trovoada == True, d.trovoada == False),
 "vento > 15 nós vs <= 15": (d.vento_nos > 15, d.vento_nos <= 15),
}
days = np.sort(d.dia.unique()); D = len(days)
W = rng.multinomial(D, np.ones(D) / D, size=B)          # quantas vezes cada dia entra em cada reamostra
out = []
for origem in ("SBRJ", "SBGL"):
    for nome, (com, sem) in CONDS.items():
        for metrica in ("cancelamento", "atraso"):
            base = d.origem.eq(origem) & (com | sem).fillna(False).astype(bool)
            if metrica == "atraso": base &= d.atrasado.notna()
            x = d[base].copy()
            x["g"] = com[base].fillna(False).astype(bool).astype(int)
            x["y"] = (x.cancelado if metrica == "cancelamento" else x.atrasado).astype(float)
            di = np.searchsorted(days, x.dia.values)
            # 1) diferença bruta
            n = np.zeros((D, 2)); s = np.zeros((D, 2))
            np.add.at(n, (di, x.g.values), 1); np.add.at(s, (di, x.g.values), x.y.values)
            N, S = W @ n, W @ s
            boot = 100 * (S[:, 1] / N[:, 1] - S[:, 0] / N[:, 0])
            bruto = 100 * (s[:, 1].sum() / n[:, 1].sum() - s[:, 0].sum() / n[:, 0].sum())
            # 2) comparando só voos da mesma companhia, hora e mês
            k = x.groupby(["empresa", "hora", "mes"]).ngroup().values; K = k.max() + 1
            idx = (k * 2 + x.g.values)
            nn = np.zeros((D, K * 2), np.float32); ss = np.zeros_like(nn)
            np.add.at(nn, (di, idx), 1); np.add.at(ss, (di, idx), x.y.values)
            def ajustada(w):
                a = (w @ nn).reshape(-1, K, 2); b = (w @ ss).reshape(-1, K, 2)
                ok = (a[:, :, 0] > 0) & (a[:, :, 1] > 0)
                dif = b[:, :, 1] / np.maximum(a[:, :, 1], 1) - b[:, :, 0] / np.maximum(a[:, :, 0], 1)
                peso = a[:, :, 1] * ok
                return 100 * (dif * peso).sum(1) / peso.sum(1)
            aj = ajustada(np.ones((1, D), np.float32))[0]
            bj = ajustada(W.astype(np.float32))
            a1 = nn.sum(0).reshape(K, 2); comparados = int(a1[(a1[:, 0] > 0), 1].sum())
            out.append(dict(aeroporto=origem, condicao=nome, metrica=metrica,
                voos_na_condicao=int(n[:, 1].sum()), dias_na_condicao=int((n[:, 1] > 0).sum()),
                dif_bruta_pp=round(bruto, 1), ic95_bruta=f"{np.percentile(boot,2.5):.1f} a {np.percentile(boot,97.5):.1f}",
                dif_ajustada_pp=round(float(aj), 1), ic95_ajustada=f"{np.percentile(bj,2.5):.1f} a {np.percentile(bj,97.5):.1f}",
                voos_comparados=comparados,
                separa_de_zero="sim" if np.percentile(bj, 2.5) > 0 or np.percentile(bj, 97.5) < 0 else "não"))
r = pd.DataFrame(out)
r.to_csv(sys.argv[2] if len(sys.argv) > 2 else "dados/tratados/incerteza.csv", index=False, encoding="utf-8-sig")
print(r.to_string(index=False))
