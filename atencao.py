"""Classifica as partidas de set-out/2026 em níveis de atenção, 2 h antes.
Cortes definidos na validação (jul-ago); resultado medido no teste (set-out).
Rodar a partir da pasta do projeto: python atencao.py"""
import sys, numpy as np, pandas as pd
from pathlib import Path
import prever as P

if len(sys.argv) > 1: P.RAIZ = Path(sys.argv[1])
todos, voos, metar = P.carregar()
X, y, v = P.montar(todos, voos, metar)
ok = y.notna().values
X, v, y = X[ok].reset_index(drop=True), v[ok].reset_index(drop=True), y[ok].astype(int).values
tr = (v.pp < "2026-07-01").values; va = ((v.pp >= "2026-07-01") & (v.pp < "2026-09-01")).values; te = (v.pp >= "2026-09-01").values
cols = P.PROG + P.CLIMA + P.RECENTE
modelo = lambda m: P.boosting(cols).fit(X.loc[m, cols], y[m])          # "boosting A", o escolhido na validação
pv = modelo(tr).predict_proba(X.loc[va, cols])[:, 1]
alto, medio = np.quantile(pv, [0.90, 0.70])
p = modelo(tr | va).predict_proba(X.loc[te, cols])[:, 1]

t = v[te][["pp", "origem", "empresa", "numero", "destino"]].reset_index(drop=True)
t["risco"] = p.round(3)
t["nivel"] = np.select([p >= alto, p >= medio], ["Alta", "Média"], "Normal")
x = X[te].reset_index(drop=True)
def sinais(r):
    s = []
    def conta(taxa, n, minimo, texto):          # mostra "3 de 4"; ignora grupos com menos de 3 voos
        if n >= 3 and taxa >= minimo: s.append(f"{texto}: {round(taxa * n)} de {int(n)} atrasaram")
    conta(r.partidas_cia_aeroporto_6h, r.n_partidas_cia_aeroporto_6h, .25, "partidas recentes da companhia")
    conta(r.chegadas_cia_aeroporto_6h, r.n_chegadas_cia_aeroporto_6h, .25, "chegadas recentes da companhia")
    conta(r.partidas_aeroporto_3h, r.n_partidas_3h, .20, "partidas recentes do aeroporto")
    if r.n_historico_voo >= 5 and r.historico_voo >= .25: s.append(f"este voo atrasou em {r.historico_voo:.0%} das vezes (60 dias)")
    if r.clima_trovoada == 1: s.append("trovoada")
    elif r.clima_chuva == 1: s.append("chuva")
    return "; ".join(s)
t["sinais"] = x.apply(sinais, axis=1)
t["atrasou"] = y[te]          # só para conferir depois; não era conhecido 2 h antes

print(f"cortes (validação): alta >= {alto:.3f} | média >= {medio:.3f}")
def resumo(d):
    g = d.groupby("nivel").atrasou.agg(voos="size", atrasados="sum", taxa="mean").reindex(["Alta", "Média", "Normal"])
    g["% dos voos"] = g.voos / g.voos.sum(); g["% dos atrasos"] = g.atrasados / g.atrasados.sum()
    return g.round(3)
print(resumo(t).to_string())
for a, d in t.groupby("origem"):
    print("\n" + a); print(resumo(d).to_string())
for m, d in t.groupby(t.pp.dt.month):
    print("\nmês", m); print(resumo(d).to_string())
dia = t[t.nivel == "Alta"].groupby(t.pp.dt.date).size()
print("\nalertas altos por dia: mediana", dia.median(), "min", dia.min(), "max", dia.max())
print("alertas altos sem nenhum sinal:", round((t[t.nivel == "Alta"].sinais == "").mean(), 3))
# lista completa: cada mês é previsto por um modelo treinado só com os meses anteriores (nov/25 não tem passado)
mes = v.pp.dt.to_period("M").astype(str).values
todas = []
for m_ in sorted(set(mes))[1:]:
    b_ = mes == m_
    pm = modelo(mes < m_).predict_proba(X.loc[b_, cols])[:, 1]
    f = v[b_][["pp", "origem", "empresa", "numero", "destino"]].reset_index(drop=True)
    f["risco"] = pm.round(3)
    f["nivel"] = np.select([pm >= alto, pm >= medio], ["Alta", "Média"], "Normal")
    f["sinais"] = X[b_].reset_index(drop=True).apply(sinais, axis=1)
    f["atrasou"] = y[b_]
    g = f.groupby("nivel").atrasou.mean()
    print(m_, "voos", len(f), "| parte em alta", round((f.nivel == "Alta").mean(), 3), "| taxa alta/média/normal", round(g.get("Alta", np.nan), 3), round(g.get("Média", np.nan), 3), round(g.get("Normal", np.nan), 3))
    todas.append(f)
L = pd.concat(todas, ignore_index=True)
print("\nPERÍODO COMPLETO\n" + resumo(L).to_string())
L.rename(columns={"pp": "partida_prevista"}).to_csv(P.RAIZ / "dados/tratados/lista_atencao.csv", index=False, encoding="utf-8-sig", sep=";", decimal=",")
