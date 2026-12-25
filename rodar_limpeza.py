from pathlib import Path
import os
import duckdb

os.chdir(Path(__file__).resolve().parent)
con = duckdb.connect()
con.execute("SET threads = 1")
con.execute("SET memory_limit = '1GB'")
con.execute(Path("sql/01_limpeza.sql").read_text(encoding="utf-8"))
con.sql("SET enable_progress_bar = false")
print(con.sql("""
    SELECT origem,
           count(*) AS voos,
           count(*) FILTER (cancelado) AS cancelados,
           round(100 * avg(atrasado::INT), 1) AS pct_atrasados,
           count(*) FILTER (observado_utc IS NULL) AS sem_clima,
           count(*) FILTER (atraso_suspeito) AS atraso_suspeito,
           round(100 * avg(atrasado::INT) FILTER (NOT atraso_suspeito), 1) AS pct_sem_suspeitos,
           round(100 * avg(atrasado::INT) FILTER (NOT chuva), 1) AS pct_sem_chuva,
           round(100 * avg(atrasado::INT) FILTER (chuva), 1) AS pct_com_chuva
    FROM partidas_clima GROUP BY origem ORDER BY origem
"""))
