-- Limpeza: partidas de SBGL e SBRJ ligadas ao METAR.
-- Rodar a partir da pasta do projeto: python rodar_limpeza.py

-- 1) VRA: junta os 12 meses e mantém só as partidas dos dois aeroportos.
--    A 1ª linha de cada arquivo ("Atualizado em") é pulada.
CREATE OR REPLACE TABLE voos AS
SELECT DISTINCT                                   -- remove linhas idênticas
    "ICAO Empresa Aérea"      AS empresa,
    "Número Voo"              AS numero_voo,
    "Código Tipo Linha"       AS tipo_linha,
    "ICAO Aeródromo Origem"   AS origem,
    "ICAO Aeródromo Destino"  AS destino,
    "Situação Voo"            AS situacao,
    -- os 19 primeiros caracteres descartam as frações de segundo
    TRY_CAST(left("Partida Prevista", 19) AS TIMESTAMP) AS partida_prevista,
    TRY_CAST(left("Partida Real", 19)     AS TIMESTAMP) AS partida_real
FROM read_csv('dados/brutos/VRA_*.csv',
              skip = 1, header = true, delim = ';', all_varchar = true)
WHERE "ICAO Aeródromo Origem" IN ('SBGL', 'SBRJ')
  -- fora os voos de carga: C = cargueiro doméstico, G = cargueiro internacional
  -- (glossário "Descrição de variáveis" da ANAC)
  AND "Código Tipo Linha" NOT IN ('C', 'G')
  -- só voos regulares: DI 0 (regular) e 4 (inclusão de etapa), pelo mesmo glossário
  AND "Código Autorização (DI)" IN ('0', '4');

-- 1b) Mesmo voo registrado como CANCELADO e REALIZADO: fica o REALIZADO.
CREATE OR REPLACE TABLE voos AS
SELECT * FROM voos
QUALIFY row_number() OVER (
    PARTITION BY empresa, numero_voo, origem, destino, partida_prevista
    ORDER BY (situacao = 'REALIZADO') DESC
) = 1;

-- 2) METAR: converte unidades e marca os fenômenos. 'M' significa ausente.
CREATE OR REPLACE TABLE clima AS
SELECT
    station                                   AS aeroporto,
    valid                                     AS observado_utc,
    TRY_CAST(vsby AS DOUBLE) * 1.60934        AS visibilidade_km,   -- milhas -> km
    TRY_CAST(sknt AS DOUBLE)                  AS vento_nos,
    TRY_CAST(gust AS DOUBLE)                  AS rajada_nos,        -- vazio = sem rajada informada
    regexp_matches(wxcodes, 'RA|DZ')          AS chuva,
    regexp_matches(wxcodes, 'TS')             AS trovoada,
    regexp_matches(wxcodes, 'FG|BR')          AS nevoeiro_ou_nevoa,
    -- teto: camada BKN ou OVC mais baixa, em pés
    least(
      CASE WHEN skyc1 IN ('BKN','OVC') THEN TRY_CAST(skyl1 AS DOUBLE) END,
      CASE WHEN skyc2 IN ('BKN','OVC') THEN TRY_CAST(skyl2 AS DOUBLE) END,
      CASE WHEN skyc3 IN ('BKN','OVC') THEN TRY_CAST(skyl3 AS DOUBLE) END,
      CASE WHEN skyc4 IN ('BKN','OVC') THEN TRY_CAST(skyl4 AS DOUBLE) END
    )                                         AS teto_pes,
    metar                                     AS metar_original
FROM read_csv('dados/brutos/metar_*.csv',
              header = true, all_varchar = false,
              types = {'valid': 'TIMESTAMP', 'vsby': 'VARCHAR', 'sknt': 'VARCHAR',
                       'gust': 'VARCHAR', 'wxcodes': 'VARCHAR',
                       'skyc1': 'VARCHAR', 'skyc2': 'VARCHAR', 'skyc3': 'VARCHAR', 'skyc4': 'VARCHAR',
                       'skyl1': 'VARCHAR', 'skyl2': 'VARCHAR', 'skyl3': 'VARCHAR', 'skyl4': 'VARCHAR'});

-- 3) Cada voo recebe o último METAR emitido ATÉ a partida prevista
--    (nunca um posterior, para não usar informação do futuro).
--    VRA está no horário de Brasília (UTC-3), segundo os metadados da ANAC:
--    https://www.anac.gov.br/acesso-a-informacao/dados-abertos/areas-de-atuacao/voos-e-operacoes-aereas/voo-regular-ativo-vra/62-voo-regular-ativo-vra
CREATE OR REPLACE TABLE partidas_clima AS
WITH v AS (
    SELECT *, partida_prevista + INTERVAL 3 HOUR AS prevista_utc
    FROM voos
    WHERE partida_prevista >= TIMESTAMP '2025-11-01'
      AND partida_prevista <  TIMESTAMP '2026-11-01'
)
SELECT
    v.*,
    date_diff('minute', v.partida_prevista, v.partida_real) AS atraso_min,
    CASE WHEN v.situacao = 'REALIZADO' AND v.partida_real IS NOT NULL
         THEN date_diff('minute', v.partida_prevista, v.partida_real) > 15
    END AS atrasado,                              -- NULL para cancelados
    v.situacao = 'CANCELADO' AS cancelado,
    -- mantidos na base, mas marcados para testar o efeito na análise
    coalesce(date_diff('minute', v.partida_prevista, v.partida_real) < -60
          OR date_diff('minute', v.partida_prevista, v.partida_real) > 720, false) AS atraso_suspeito,
    c.* EXCLUDE (aeroporto, observado_utc, chuva, trovoada, nevoeiro_ou_nevoa),
    c.observado_utc,
    -- sem código de tempo = sem fenômeno; sem METAR recente = desconhecido
    CASE WHEN c.observado_utc IS NOT NULL THEN coalesce(c.chuva, false) END AS chuva,
    CASE WHEN c.observado_utc IS NOT NULL THEN coalesce(c.trovoada, false) END AS trovoada,
    CASE WHEN c.observado_utc IS NOT NULL THEN coalesce(c.nevoeiro_ou_nevoa, false) END AS nevoeiro_ou_nevoa
FROM v
ASOF LEFT JOIN (SELECT * FROM clima) c
  ON v.origem = c.aeroporto AND v.prevista_utc >= c.observado_utc;

-- METAR com mais de 90 minutos não representa o momento do voo.
UPDATE partidas_clima
SET visibilidade_km = NULL, vento_nos = NULL, rajada_nos = NULL, teto_pes = NULL,
    metar_original = NULL, chuva = NULL, trovoada = NULL, nevoeiro_ou_nevoa = NULL,
    observado_utc = NULL
WHERE date_diff('minute', observado_utc, prevista_utc) > 90;

COPY partidas_clima TO 'dados/tratados/partidas_clima.parquet' (FORMAT parquet);
