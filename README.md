# Atrasos de voos x clima: Santos Dumont e Galeão

Quanto o clima pesa nos atrasos dos dois aeroportos do Rio? E dá para indicar, 2 horas antes, quais voos merecem atenção?

**[Abrir o dashboard](https://diogobessaft1.github.io/atrasos-voos-rio/)**

![Visão geral](docs/imagens/visao_geral.png)

## O que descobrimos

- Os atrasos sobem com mau tempo nos dois aeroportos. No Santos Dumont, o efeito do vento forte sobre os atrasos fica no limite.
- Aumento claro de cancelamentos ligado ao clima só aparece no Santos Dumont.
- No teste (set e out/2026), 40% dos voos entre os 10% de maior risco atrasaram, contra 13% na média.
- O clima quase não melhora a previsão depois que entram os atrasos das últimas horas.
  A hipótese é que o efeito do tempo já aparece neles, mas isso não foi testado.

Intervalos, tabelas e método: [RELATORIO_previsao.md](RELATORIO_previsao.md).

| Visibilidade | Voos que merecem atenção |
|---|---|
| ![Visibilidade](docs/imagens/visibilidade.png) | ![Atenção](docs/imagens/atencao.png) |

## Dados

- Voos: VRA, da ANAC. Clima: METAR, arquivo da Iowa State University.
- Novembro de 2025 a outubro de 2026. Atraso = partida mais de 15 minutos após o previsto.
- Voos de carga (tipos C e G) excluídos e só voos regulares (DI 0 e 4), conforme o
  [glossário da ANAC](https://www.gov.br/anac/pt-br/assuntos/regulados/empresas-aereas/Instrucoes-para-a-elaboracao-e-apresentacao-das-demonstracoes-contabeis/descricao-de-variaveis).
- O VRA usa o horário de Brasília e o METAR usa UTC.
- Atrasos acima de 12 h ou adiantamentos acima de 1 h são marcados em `atraso_suspeito`, não apagados.

## Limitações

- É associação, não prova de causa.
- São só 12 meses.
- A base não traz a matrícula do avião, e o clima é o observado, não a previsão do tempo.
- Não funciona ao vivo: o VRA é publicado depois dos voos.
- Os alertas servem para priorizar: cerca de 6 em cada 10 no grupo de maior risco não atrasam.

## Como rodar

```
pip install -r requirements.txt
python baixar_dados.py
python rodar_limpeza.py
python analisar.py
python incerteza.py
python prever.py
python atencao.py
```

### Visual do Power BI (React)

```
python visual_react/gerar_lista.py
npm install -g powerbi-visuals-tools
cd visual_react/fonte
npm ci
pbiviz package
```

O visual pronto está em [`visual_react/voos_rj_react.pbiviz`](visual_react/voos_rj_react.pbiviz).

## Tecnologias

Python (pandas, scikit-learn), SQL (DuckDB), Power BI, React e TypeScript.

## Autor

Diogo Bessa Almeida França de Oliveira
