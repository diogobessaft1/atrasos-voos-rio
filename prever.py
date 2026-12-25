"""Prevê, 2 h antes do horário previsto, se uma partida de SBGL/SBRJ atrasará mais de 15 min.
Rodar a partir da pasta do projeto: python prever.py"""
import sys, json
from pathlib import Path
import numpy as np, pandas as pd, duckdb
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler, OrdinalEncoder
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.metrics import average_precision_score as AP, roc_auc_score as AUC, brier_score_loss as BRIER

RAIZ = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
ANTECEDENCIA = pd.Timedelta(hours=2)
AER = ("SBGL", "SBRJ")

def carregar():
    con = duckdb.connect(config={"memory_limit":"600MB","threads":1})
    nomes = {"ICAO Empresa Aérea": "empresa", "Número Voo": "numero", "ICAO Aeródromo Origem": "origem", "ICAO Aeródromo Destino": "destino",
             "Situação Voo": "situacao", "Partida Prevista": "pp", "Partida Real": "pr", "Chegada Prevista": "cp", "Chegada Real": "cr"}
    extra = ["Código Tipo Linha", "Código Autorização (DI)"]
    partes = []
    for f in sorted((RAIZ / "dados/brutos").glob("VRA_*.csv")):   # um mês por vez, para caber na memória
        x = pd.read_csv(f, sep=";", skiprows=1, dtype=str, usecols=list(nomes) + extra, encoding="utf-8-sig")
        x = x[~x[extra[0]].isin(["C", "G"]) & x[extra[1]].isin(["0", "4"])].drop(columns=extra).rename(columns=nomes)
        for c in ["pp", "pr", "cp", "cr"]:
            x[c] = pd.to_datetime(x[c].str[:19], format="%Y-%m-%d %H:%M:%S", errors="coerce")
        partes.append(x)
    todos = pd.concat(partes, ignore_index=True).drop_duplicates()
    voos = con.execute(f"""SELECT empresa, numero_voo numero, tipo_linha, origem, destino, partida_prevista pp, partida_real pr, atrasado, cancelado
        FROM '{RAIZ / "dados/tratados/partidas_clima.parquet"}'""").df()
    metar = con.execute(f"""SELECT station origem, CAST(valid AS TIMESTAMP) utc, TRY_CAST(vsby AS DOUBLE)*1.60934 vis_km,
        TRY_CAST(sknt AS DOUBLE) vento, TRY_CAST(gust AS DOUBLE) rajada,
        CAST(regexp_matches(wxcodes,'RA|DZ') AS INT) chuva, CAST(regexp_matches(wxcodes,'TS') AS INT) trovoada,
        CAST(regexp_matches(wxcodes,'FG|BR') AS INT) nevoa,
        least(CASE WHEN skyc1 IN ('BKN','OVC') THEN TRY_CAST(skyl1 AS DOUBLE) END, CASE WHEN skyc2 IN ('BKN','OVC') THEN TRY_CAST(skyl2 AS DOUBLE) END,
              CASE WHEN skyc3 IN ('BKN','OVC') THEN TRY_CAST(skyl3 AS DOUBLE) END) teto
        FROM read_csv('{RAIZ / "dados/brutos/metar_SBGL_SBRJ_2025-11_2026-10.csv"}', header=true, all_varchar=true)""").df()
    return todos, voos, metar

class Janela:
    """Soma e contagem de eventos de um grupo numa janela de tempo (a, b]."""
    def __init__(self, df, chaves, tempo, valor):
        self.g = {}
        for k, x in df.dropna(subset=[tempo, valor]).sort_values(tempo).groupby(chaves, sort=False):
            self.g[k] = (x[tempo].values.astype("datetime64[s]").astype("int64"), np.concatenate([[0.0], np.cumsum(x[valor].values.astype(float))]))
    def __call__(self, chaves, a, b):
        n = np.zeros(len(a)); s = np.zeros(len(a))
        for k, idx in chaves.groupby(list(chaves.columns), sort=False).indices.items():
            k = k if len(chaves.columns) > 1 else (k[0] if isinstance(k, tuple) else k)
            item = self.g.get(k, self.g.get((k,)))
            if item is None: continue
            t, c = item
            i, j = np.searchsorted(t, a[idx], "right"), np.searchsorted(t, b[idx], "right")
            n[idx] = j - i; s[idx] = c[j] - c[i]
        with np.errstate(invalid="ignore", divide="ignore"):
            return np.where(n > 0, s / n, np.nan), n

def montar(todos, voos, metar):
    v = voos.sort_values("pp").reset_index(drop=True)
    corte = v.pp - ANTECEDENCIA
    seg = lambda s: s.values.astype("datetime64[s]").astype("int64")
    c = seg(corte); H = 3600
    X = pd.DataFrame(index=v.index)
    # programação: conhecida com antecedência
    X["aeroporto"] = v.origem; X["empresa"] = v.empresa; X["destino"] = v.destino; X["tipo_linha"] = v.tipo_linha
    X["minuto_do_dia"] = v.pp.dt.hour * 60 + v.pp.dt.minute; X["dia_semana"] = v.pp.dt.dayofweek
    hora = v.pp.dt.floor("h")
    X["partidas_na_hora"] = v.groupby([v.origem, hora]).pp.transform("size")
    # METAR: último emitido até o corte (no máximo 90 min antes dele)
    q = pd.DataFrame({"origem": v.origem, "utc": (corte + pd.Timedelta(hours=3)).astype("datetime64[us]"), "i": v.index})
    m = metar.assign(utc=metar.utc.astype("datetime64[us]")).sort_values("utc")
    w = pd.merge_asof(q.sort_values("utc"), m, on="utc", by="origem", tolerance=pd.Timedelta(minutes=90)).set_index("i").sort_index()
    for col in ["vis_km", "vento", "rajada", "teto", "chuva", "trovoada", "nevoa"]: X["clima_" + col] = w[col]
    # atrasos já conhecidos no corte
    t = todos.copy()
    t["marco"] = t.pp + pd.Timedelta(minutes=15)                    # a partir daqui já se sabe se atrasou
    t["atr"] = np.where(t.pr.notna(), (t.pr > t.marco).astype(float), np.nan)
    a = t[(t.situacao == "REALIZADO")]
    dep = a[a.origem.isin(AER)]
    X["partidas_aeroporto_3h"], X["n_partidas_3h"] = Janela(dep, ["origem"], "marco", "atr")(v[["origem"]], c - 3*H, c)
    X["partidas_cia_aeroporto_6h"], X["n_partidas_cia_aeroporto_6h"] = Janela(dep, ["origem", "empresa"], "marco", "atr")(v[["origem", "empresa"]], c - 6*H, c)
    X["partidas_cia_brasil_3h"], _ = Janela(a, ["empresa"], "marco", "atr")(v[["empresa"]], c - 3*H, c)
    cheg = a[a.destino.isin(AER) & a.cr.notna() & a.cp.notna()].copy()   # sem horário previsto não dá para saber se atrasou
    cheg["atr_cheg"] = (cheg.cr > cheg.cp + pd.Timedelta(minutes=15)).astype(float)
    # chegada: só conta depois de acontecer
    X["chegadas_aeroporto_3h"], X["n_chegadas_aeroporto_3h"] = Janela(cheg, ["destino"], "cr", "atr_cheg")(v[["origem"]].rename(columns={"origem": "destino"}), c - 3*H, c)
    X["chegadas_cia_aeroporto_6h"], X["n_chegadas_cia_aeroporto_6h"] = Janela(cheg, ["destino", "empresa"], "cr", "atr_cheg")(v[["origem", "empresa"]].rename(columns={"origem": "destino"}), c - 6*H, c)
    # histórico do mesmo voo (só dias anteriores já encerrados no corte)
    X["historico_voo"], X["n_historico_voo"] = Janela(dep, ["origem", "empresa", "numero"], "marco", "atr")(v[["origem", "empresa", "numero"]], c - 60*24*H, c - 12*H)
    y = v.atrasado
    return X, y, v

PROG = ["aeroporto", "empresa", "destino", "tipo_linha", "minuto_do_dia", "dia_semana", "partidas_na_hora", "historico_voo", "n_historico_voo"]
CLIMA = ["clima_" + c for c in ["vis_km", "vento", "rajada", "teto", "chuva", "trovoada", "nevoa"]]
RECENTE = ["partidas_aeroporto_3h", "n_partidas_3h", "partidas_cia_aeroporto_6h", "partidas_cia_brasil_3h", "chegadas_aeroporto_3h", "chegadas_cia_aeroporto_6h"]
CAT = ["aeroporto", "empresa", "destino", "tipo_linha"]

def boosting(cols, **kw):
    cat = [c for c in cols if c in CAT]; num = [c for c in cols if c not in CAT]
    pre = ColumnTransformer([("c", OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1, min_frequency=20), cat)], remainder="passthrough", verbose_feature_names_out=False)
    p = dict(learning_rate=0.03, max_iter=400, max_leaf_nodes=15, min_samples_leaf=200, l2_regularization=1.0, early_stopping=False, random_state=0); p.update(kw)
    return make_pipeline(pre, HistGradientBoostingClassifier(categorical_features=list(range(len(cat))), **p))

def logistica(cols):
    cat = [c for c in cols if c in CAT]; num = [c for c in cols if c not in CAT]
    pre = ColumnTransformer([("c", OneHotEncoder(handle_unknown="ignore", min_frequency=20), cat),
                             ("n", make_pipeline(SimpleImputer(strategy="median", add_indicator=True), StandardScaler()), num)])
    return make_pipeline(pre, LogisticRegression(C=0.3, max_iter=3000))

def base_historica(v, y, tr, te):
    d = pd.DataFrame({"a": v.origem, "e": v.empresa, "h": v.pp.dt.hour, "y": y.astype(float)})
    p0 = d.y[tr].mean(); g = d[tr].groupby(["a", "e", "h"]).y.agg(["sum", "size"])
    s = d[te].join(g, on=["a", "e", "h"])
    return ((s["sum"].fillna(0) + 20 * p0) / (s["size"].fillna(0) + 20)).values

def metricas(y, p):
    top = np.argsort(-p)[: max(1, len(p)//10)]
    return dict(AUC=AUC(y, p), AP=AP(y, p), Brier=BRIER(y, p), acerto_top10=y[top].mean(), captura_top10=y[top].sum()/y.sum())

def main():
    global ANTECEDENCIA
    todos, voos, metar = carregar()
    X, y, v = montar(todos, voos, metar)

    # teste de vazamento: apagar tudo o que acontece depois de um instante não pode mudar as variáveis anteriores
    lim = pd.Timestamp("2026-06-15 12:00")
    t2 = todos.copy(); futuro = t2.pr > lim; t2.loc[futuro, "pr"] = t2.loc[futuro, "pp"] + pd.Timedelta(hours=9)
    t2.loc[t2.cr > lim, "cr"] = pd.NaT
    X2, _, _ = montar(t2[~(t2.pp > lim + pd.Timedelta(days=1))], voos, metar[metar.utc <= lim + pd.Timedelta(hours=3)])
    antes = (v.pp - ANTECEDENCIA) <= lim - pd.Timedelta(minutes=1)
    cols = RECENTE + CLIMA + ["historico_voo", "n_historico_voo"]
    dif = [c for c in cols if not np.allclose(X.loc[antes, c].astype(float), X2.loc[antes, c].astype(float), equal_nan=True)]
    print("teste de vazamento:", "OK" if not dif else f"FALHOU em {dif}")

    ok = y.notna().values
    X, v, y = X[ok].reset_index(drop=True), v[ok].reset_index(drop=True), y[ok].astype(int).reset_index(drop=True)
    tr = (v.pp < "2026-07-01").values; va = ((v.pp >= "2026-07-01") & (v.pp < "2026-09-01")).values; te = (v.pp >= "2026-09-01").values
    yv = y.values
    print(f"treino {tr.sum()} ({yv[tr].mean():.1%} atrasados) | validação {va.sum()} ({yv[va].mean():.1%}) | teste {te.sum()} ({yv[te].mean():.1%})")

    # escolha feita SÓ na validação
    todas = PROG + CLIMA + RECENTE
    cand = {"logística": lambda: logistica(todas)}
    for nome, kw in {"boosting A": {}, "boosting B": dict(max_leaf_nodes=31, min_samples_leaf=100), "boosting C": dict(learning_rate=0.015, max_iter=600, max_leaf_nodes=7)}.items():
        cand[nome] = (lambda kw=kw: boosting(todas, **kw))
    val = {}
    for nome, f in cand.items():
        p = f().fit(X.loc[tr, todas], yv[tr]).predict_proba(X.loc[va, todas])[:, 1]; val[nome] = metricas(yv[va], p)
    val["linha de base"] = metricas(yv[va], base_historica(v, y, tr, va))
    print("\nVALIDAÇÃO (jul-ago)\n", pd.DataFrame(val).T.round(4).to_string())
    melhor = max(cand, key=lambda n: val[n]["AP"]); print("escolhido:", melhor)

    # teste final: retreina com nov-ago e mede em set-out
    fit = tr | va
    preds = {"linha de base": base_historica(v, y, fit, te)}
    conjuntos = {"só programação e histórico": PROG, "+ clima": PROG + CLIMA, "+ atrasos recentes (sem clima)": PROG + RECENTE, "completo": todas}
    fazer = (lambda c: logistica(c)) if melhor == "logística" else (lambda c: boosting(c, **{"boosting A": {}, "boosting B": dict(max_leaf_nodes=31, min_samples_leaf=100), "boosting C": dict(learning_rate=0.015, max_iter=600, max_leaf_nodes=7)}[melhor]))
    for nome, c in conjuntos.items():
        preds[nome] = fazer(c).fit(X.loc[fit, c], yv[fit]).predict_proba(X.loc[te, c])[:, 1]
    yt = yv[te]; res = pd.DataFrame({n: metricas(yt, p) for n, p in preds.items()}).T
    print("\nTESTE (set-out, nunca usado nas escolhas)\n", res.round(4).to_string())

    # incerteza: reamostra dias inteiros do teste
    dias = v.pp[te].dt.date.values; grupos = [np.flatnonzero(dias == d) for d in np.unique(dias)]
    rng = np.random.default_rng(42); bs = {n: [] for n in preds}
    for _ in range(600):
        i = np.concatenate([grupos[k] for k in rng.integers(0, len(grupos), len(grupos))])
        for n, p in preds.items(): bs[n].append((AUC(yt[i], p[i]), AP(yt[i], p[i])))
    bs = {n: np.array(a) for n, a in bs.items()}
    ic = lambda a: f"{np.percentile(a,2.5):.3f} a {np.percentile(a,97.5):.3f}"
    print("\nintervalos de 95% (AUC | AP)")
    for n in preds: print(f"  {n}: {ic(bs[n][:,0])} | {ic(bs[n][:,1])}")
    print("diferenças em AP (IC 95%)")
    for a_, b_ in [("completo", "linha de base"), ("completo", "+ atrasos recentes (sem clima)"), ("+ clima", "só programação e histórico")]:
        print(f"  {a_} - {b_}: {ic(bs[a_][:,1]-bs[b_][:,1])}")

    pf = preds["completo"]
    print("\nPor aeroporto:"); 
    for a_ in AER:
        s = (v.origem[te] == a_).values; print(" ", a_, {k: round(float(x), 3) for k, x in metricas(yt[s], pf[s]).items()}, "taxa", round(float(yt[s].mean()), 3))
    q = pd.qcut(pf, 10, labels=False, duplicates="drop")
    cal = pd.DataFrame({"faixa": q + 1, "previsto": pf, "observado": yt}).groupby("faixa").mean()
    print("\nCalibração por décimo de risco\n", cal.round(3).to_string())
    # estabilidade: treina no passado, mede no mês seguinte
    print("\nMês a mês (treino só com meses anteriores): AUC | AP | taxa")
    mes = v.pp.dt.to_period("M").astype(str).values; est = []
    for m_ in sorted(set(mes))[4:]:
        a_, b_ = mes < m_, mes == m_
        p = fazer(todas).fit(X.loc[a_, todas], yv[a_]).predict_proba(X.loc[b_, todas])[:, 1]
        est.append(dict(mes=m_, AUC=AUC(yv[b_], p), AP=AP(yv[b_], p), taxa=yv[b_].mean())); print(f"  {m_}: {est[-1]['AUC']:.3f} | {est[-1]['AP']:.3f} | {est[-1]['taxa']:.3f}")
    # importância: quanto o AP cai ao embaralhar um bloco de variáveis
    mod = fazer(todas).fit(X.loc[fit, todas], yv[fit]); Xt = X.loc[te, todas].reset_index(drop=True); ap0 = AP(yt, mod.predict_proba(Xt)[:, 1])
    print("\nQueda no AP ao embaralhar cada bloco")
    for nome, c in {"programação e histórico": PROG, "clima": CLIMA, "atrasos recentes": RECENTE}.items():
        quedas = []
        for s in range(5):
            Z = Xt.copy(); Z[c] = Xt[c].sample(frac=1, random_state=s).values
            Z = Z.astype(Xt.dtypes.to_dict()); quedas.append(ap0 - AP(yt, mod.predict_proba(Z)[:, 1]))
        print(f"  {nome}: {np.mean(quedas):.3f}")
    print("\nOutras antecedências (mesmo modelo, mesmo teste): AUC | AP")

    for h in (1, 2, 6, 24):
        ANTECEDENCIA = pd.Timedelta(hours=h)
        Xh = montar(todos, voos, metar)[0][ok].reset_index(drop=True)
        p = fazer(todas).fit(Xh.loc[fit, todas], yv[fit]).predict_proba(Xh.loc[te, todas])[:, 1]
        print(f"  {h:>2} h antes: {AUC(yt, p):.3f} | {AP(yt, p):.3f}")
    ANTECEDENCIA = pd.Timedelta(hours=2)
    out = RAIZ / "dados/tratados"
    res.round(4).to_csv(out / "previsao_teste.csv", encoding="utf-8-sig")
    pd.DataFrame(est).round(4).to_csv(out / "previsao_mensal.csv", index=False)
    cal.round(4).to_csv(out / "previsao_calibracao.csv")

if __name__ == "__main__": main()
