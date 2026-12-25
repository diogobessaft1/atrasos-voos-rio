-- Análise: atrasos (> 15 min) e cancelamentos por condição do tempo.
CREATE OR REPLACE TABLE base AS
SELECT *,
    hour(partida_prevista)  AS hora,
    month(partida_prevista) AS mes,
    CAST(partida_prevista AS DATE) AS dia
FROM 'dados/tratados/partidas_clima.parquet'
WHERE observado_utc IS NOT NULL;

-- 1) Cada condição separada, por aeroporto
CREATE OR REPLACE TABLE por_condicao AS
WITH c AS (
    SELECT *, unnest([
        {'fator': 'chuva',    'faixa': CASE WHEN chuva THEN 'sim' ELSE 'não' END},
        {'fator': 'trovoada', 'faixa': CASE WHEN trovoada THEN 'sim' ELSE 'não' END},
        {'fator': 'nevoeiro/névoa', 'faixa': CASE WHEN nevoeiro_ou_nevoa THEN 'sim' ELSE 'não' END},
        -- 10 km aparece no METAR convertido como 9,99 km
        {'fator': 'visibilidade', 'faixa': CASE WHEN visibilidade_km < 5 THEN '1) menos de 5 km'
                                                WHEN visibilidade_km < 9.9 THEN '2) 5 a 10 km'
                                                ELSE '3) 10 km ou mais' END},
        {'fator': 'teto', 'faixa': CASE WHEN teto_pes < 1500 THEN '1) abaixo de 1500 pés'
                                        WHEN teto_pes <= 5000 THEN '2) 1500 a 5000 pés'
                                        ELSE '3) acima ou sem teto' END},
        {'fator': 'vento', 'faixa': CASE WHEN vento_nos > 15 THEN '3) acima de 15 nós'
                                         WHEN vento_nos >= 10 THEN '2) 10 a 15 nós'
                                         ELSE '1) abaixo de 10 nós' END}
    ]) AS x
    FROM base
)
SELECT origem, x.fator AS fator, x.faixa AS faixa,
       count(*) AS voos,
       round(100 * avg(atrasado::INT), 1)  AS pct_atrasados,
       round(100 * avg(cancelado::INT), 1) AS pct_cancelados
FROM c GROUP BY ALL ORDER BY origem, fator, faixa;

COPY por_condicao TO 'dados/tratados/por_condicao.csv' (HEADER, DELIMITER ';');

-- 2) Contagens por dia e grupo comparável (mesma companhia, hora e mês)
CREATE OR REPLACE TABLE estratos AS
SELECT origem, empresa, hora, mes, dia, chuva,
       count(atrasado) AS n,
       count(*) FILTER (atrasado) AS atrasados
FROM base GROUP BY ALL HAVING count(atrasado) > 0;
