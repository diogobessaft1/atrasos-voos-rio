# Atrasos em Santos Dumont (SBRJ) e Galeão (SBGL): incerteza e previsão

Dados: VRA (ANAC) e METAR (Iowa State), nov/2025 a out/2026. Atraso = partida mais de 15 min após o previsto.

## 1. A diferença por clima é acaso?

Intervalos de 95% por reamostragem de dias inteiros (4.000 vezes). "Ajustada" compara só voos da mesma companhia, hora e mês.
Valores em pontos percentuais (p.p.), diferença entre ter e não ter a condição.

| Aeroporto | Condição | Cancelamento (ajustada) | Atraso (ajustada) |
|---|---|---|---|
| SDU | Visibilidade < 5 km (contra 10 km ou mais) | +3,8 (0,9 a 7,2) | +8,4 (3,6 a 13,8) |
| SDU | Chuva | +1,4 (0,3 a 2,4) | +4,8 (2,3 a 7,4) |
| SDU | Trovoada | +3,3 (0,8 a 6,0) | +11,8 (5,4 a 18,9) |
| SDU | Vento > 15 nós | +5,9 (3,0 a 9,3) | +6,0 (0,1 a 13,0) no limite |
| GIG | Visibilidade < 5 km | +0,6 (-0,0 a 1,4) **não separa de zero** | +5,5 (2,5 a 9,3) |
| GIG | Chuva | +0,2 (-0,2 a 0,6) **não separa de zero** | +3,9 (2,0 a 6,1) |
| GIG | Trovoada | +0,4 (-0,5 a 1,4) **não separa de zero** | +9,1 (3,1 a 15,5) |
| GIG | Vento > 15 nós | +0,2 (-0,7 a 1,1) **não separa de zero** | +8,7 (3,8 a 14,4) |

Leitura: atrasos sobem com mau tempo nos dois aeroportos; cancelamentos só mostram aumento claro no Santos Dumont.

Cuidados: é associação, não prova de causa. São 16 comparações, então resultados no limite (vento x atraso no SDU) são fracos.
A visibilidade baixa no SDU ocorre em só 68 dias. A reamostragem trata os dias como independentes.
Na diferença bruta, a visibilidade x atraso no GIG fica no limite (+3,2; 0,0 a 7,0). Detalhes em `dados/tratados/incerteza.csv`.

## 2. Previsão de atraso, 2 horas antes

Regra: só entra o que já se sabe 2 h antes do horário previsto. Teste automático: apagar o futuro não muda as variáveis (passou).

Divisão no tempo: treino nov/25 a jun/26; validação (escolha do modelo) jul e ago/26; teste set e out/26 (14.931 voos, 13,0% atrasados).

| Modelo | AUC | AP | Acerto nos 10% de maior risco |
|---|---|---|---|
| Linha de base (taxa por aeroporto, companhia e hora) | 0,646 | 0,219 | 27% |
| Programação + histórico | 0,671 | 0,253 | 31% |
| + clima | 0,675 | 0,255 | 31% |
| + atrasos recentes (sem clima) | 0,725 | 0,347 | 40% |
| Completo | 0,724 | 0,344 | 40% |

Modelo: gradient boosting (scikit-learn HistGradientBoostingClassifier). AP do completo: 0,310 a 0,376 (95%).

**O que significa:** nos 10% de voos que o modelo marca como mais arriscados, 40% atrasam, contra 13% na média (cerca de 3 vezes).
Esses alertas pegam 31% de todos os atrasos. **De cada 10 alertas, 6 são falsos**, e a maioria dos atrasos fica fora deles.
É um modelo útil para priorizar, não para afirmar que um voo vai atrasar. As probabilidades são bem calibradas.

**O que mais importa:** os atrasos das últimas horas. O clima quase não acrescenta nada depois que eles entram
(a diferença em AP entre ter e não ter clima vai de -0,007 a +0,001). Isso não contradiz a parte 1: o efeito do tempo
provavelmente já aparece nos atrasos recentes. Essa explicação é uma hipótese, não foi testada.

| Antecedência | AUC | AP |
|---|---|---|
| 1 h | 0,744 | 0,378 |
| 2 h | 0,724 | 0,344 |
| 6 h | 0,698 | 0,285 |
| 24 h | 0,681 | 0,265 |

Mês a mês (mar a out/26, treinando só com o passado), o AUC ficou entre 0,71 e 0,75.

## Limitações

- Só 12 meses: não há como saber se o padrão se repete em outro ano.
- O VRA não traz a matrícula do avião, então não dá para acompanhar o atraso da aeronave que está chegando para aquele voo.
- O clima é o observado 2 h antes (METAR), não a previsão do tempo (TAF).
- O modelo supõe que os horários reais de partida e chegada estariam disponíveis na hora. O VRA é publicado depois;
  para usar ao vivo seria preciso outra fonte, em tempo real.
- O conjunto de teste foi rodado mais de uma vez: corrigi um erro nas variáveis de chegada (apontado pelo teste de vazamento
  e que contava voos sem horário previsto como pontuais) e acrescentei as antecedências. Nenhuma escolha de modelo usou o teste.

## Como rodar

    pip install pandas duckdb scikit-learn
    python incerteza.py
    python prever.py

## 3. Níveis de atenção (2 h antes)

Os cortes foram definidos na validação (jul-ago) e o resultado foi medido no teste (set-out).

| Nível | Voos | Atrasaram | Parte de todos os atrasos |
|---|---|---|---|
| Alta | 13% (mediana de 23 por dia, nos dois aeroportos) | 37 em cada 100 | 37% |
| Média | 22% | 16 em cada 100 | 28% |
| Normal | 65% | 7 em cada 100 | 35% |

Os níveis mantiveram a mesma ordem nos dois aeroportos e nos dois meses. "Normal" não quer dizer sem risco.
Os "sinais" da lista são fatos observados no momento do alerta; não são a explicação exata do cálculo do modelo.
Parte dos alertas altos não tem nenhum desses sinais (cerca de 11 em cada 100). Lista em `dados/tratados/lista_atencao.csv`.

    python atencao.py

A lista (e a aba do Power BI) cobre dez/25 a out/26. Cada mês é previsto por um modelo treinado só com os meses anteriores;
os cortes são os mesmos acima. No período todo: alta 37, média 17 e normal 7 atrasos em cada 100 voos.
A ordem dos níveis se manteve em todos os meses. Dez/25 foi treinado só com nov/25 e marcou 32% dos voos como alta.
Nov/25 não tem estimativa por não haver meses anteriores.
