import * as React from "react";
import D from "./atencaoData";
const { useState, useMemo } = React;

const NIVEL = [{ k: 0, name: "Normal", color: "#64748b" }, { k: 1, name: "Média", color: "#b7791f" }, { k: 2, name: "Alta", color: "#c53030" }];
const AIR = [{ name: "Galeão", color: "#0F9D9A" }, { name: "Santos Dumont", color: "#EA6A0C" }];
const CIA: Record<string, string> = { GLO: "Gol", TAM: "LATAM", AZU: "Azul", ARG: "Aerolíneas" };
const DEST: Record<string, string> = {
  SBSP: "Congonhas", SBGR: "Guarulhos", SBKP: "Viracopos", SBBR: "Brasília", SBCF: "Confins", SBPA: "Porto Alegre", SBRF: "Recife", SBSV: "Salvador", SBFZ: "Fortaleza",
  SBCT: "Curitiba", SBFL: "Florianópolis", SBVT: "Vitória", SBSG: "Natal", SBGO: "Goiânia", SBMO: "Maceió", SBEG: "Manaus", SBBE: "Belém", SBCG: "Campo Grande",
  SBCY: "Cuiabá", SBFI: "Foz do Iguaçu", SBPS: "Porto Seguro", SBNF: "Navegantes", SBJV: "Joinville", SBRP: "Ribeirão Preto", SBUL: "Uberlândia", SBJP: "João Pessoa",
  SBAR: "Aracaju", SBTE: "Teresina", SBSL: "São Luís", SAEZ: "Buenos Aires (Ezeiza)", SABE: "B. Aires Aeroparque", SCEL: "Santiago", SUMU: "Montevidéu",
  SPJC: "Lima", SKBO: "Bogotá", MPTO: "Panamá", LPPT: "Lisboa", LFPG: "Paris", LEMD: "Madri", LIRF: "Roma", KMIA: "Miami", KJFK: "Nova York", EGLL: "Londres", OMDB: "Dubai",
  SBSJ: "São José dos Campos", SBIL: "Ilhéus", SACO: "Córdoba", SAAR: "Rosário", SAME: "Mendoza", SGAS: "Assunção", SLVR: "Santa Cruz de la Sierra",
  LPPR: "Porto", EHAM: "Amsterdã", EDDF: "Frankfurt", KIAH: "Houston", KATL: "Atlanta", KDFW: "Dallas", CYYZ: "Toronto", CYUL: "Montreal",
};
const SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const dia = (s: string) => `${SEM[new Date(s + "T12:00:00").getDay()]}, ${s.slice(8, 10)}/${s.slice(5, 7)}`;
const hora = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const int = (v: number) => v.toLocaleString("pt-BR");
const em100 = (a: number, b: number) => b ? Math.round(100 * a / b) : 0;
const MESN = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const nomeMes = (m: string) => `${MESN[+m.slice(5, 7) - 1]}/${m.slice(2, 4)}`;
const MESES = Array.from(new Set(D.dias.map(x => x.slice(0, 7))));
const MESDODIA = D.dias.map(x => MESES.indexOf(x.slice(0, 7)));
const ALTAS = D.dias.map(() => 0), ALTASMES = MESES.map(() => 0);
D.voos.forEach(v => { if (v[7] === 2) { ALTAS[v[0]]++; ALTASMES[MESDODIA[v[0]]]++; } });
const MAXDIA = Math.max(...ALTAS), MAXMES = Math.max(...ALTASMES);
const PERIODO = `${nomeMes(MESES[0])} a ${nomeMes(MESES[MESES.length - 1])}`;
// desempenho por nível em todo o período com estimativa
const TAXA = NIVEL.map(n => { const g = D.voos.filter(v => v[7] === n.k); return em100(g.filter(v => v[9]).length, g.length); });

export default function Atencao({ air, cias }: { air?: string[]; cias?: string[] }) {
  const [d, setD] = useState<number | null>(null);          // dia escolhido (null = nenhum)
  const [m, setM] = useState<number | null>(null);          // mês escolhido (null = nenhum)
  const [faixa, setFaixa] = useState(MESES.length - 1);     // mês mostrado na faixa de dias
  const geral = d === null;
  const LIMITE = 200;
  const [niveis, setNiveis] = useState<number[]>([2, 1]);
  const [ver, setVer] = useState(false);
  const [ordem, setOrdem] = useState<"risco" | "hora">("risco");

  const doDia = useMemo(() => D.voos.filter(v => (d !== null ? v[0] === d : m === null || MESDODIA[v[0]] === m) && (!air?.length || air.includes(String(v[2]))) && (!cias?.length || cias.includes(v[3]))), [d, m, air, cias]);
  const lista = useMemo(() => doDia.filter(v => niveis.includes(v[7])).sort((a, b) => ordem === "risco" ? b[6] - a[6] : (a[0] - b[0]) || (a[1] - b[1])), [doDia, niveis, ordem]);
  const de = (k: number) => doDia.filter(v => v[7] === k);
  const flip = (k: number) => setNiveis(p => p.includes(k) ? (p.length > 1 ? p.filter(x => x !== k) : p) : [...p, k]);
  const ult = D.dias.length - 1;
  const dias = useMemo(() => D.dias.map((_, i) => i).filter(i => MESDODIA[i] === faixa), [faixa]);
  const irDia = (n: number) => { const i = Math.max(0, Math.min(ult, n)); setD(i); setFaixa(MESDODIA[i]); if (m !== null) setM(MESDODIA[i]); };
  const clicaMes = (i: number) => { if (m === i && d === null) setM(null); else { setM(i); setD(null); setFaixa(i); } };
  const clicaDia = (i: number) => { if (d === i) { setD(null); setM(null); } else setD(i); };   // 2º clique: volta à visão geral
  const rotulo = d !== null ? dia(D.dias[d]) : m !== null ? nomeMes(MESES[m]) : "Todos os meses";
  const visiveis = geral ? lista.slice(0, LIMITE) : lista;

  return <div className="atencao">
    <section className="card days">
      <header><h3>Escolha o mês ou o dia</h3><span>clique para filtrar · clique de novo para ver tudo ({PERIODO}) · altura = alertas altos (os dois aeroportos)</span></header>
      <div className="mrow">{MESES.map((x, i) => <button key={x} className={(m === i ? "on" : "") + (i === faixa && (m !== null || d !== null) ? " view" : "")} aria-pressed={m === i} title={`${nomeMes(x)}: ${int(ALTASMES[i])} alertas altos`} onClick={() => clicaMes(i)}><i style={{ width: `${100 * ALTASMES[i] / MAXMES}%` }} />{nomeMes(x)}</button>)}</div>
      <div className="daybar">
        <button className="arrow" onClick={() => irDia(d === null ? dias[dias.length - 1] : d - 1)} disabled={d === 0} aria-label="Dia anterior">‹</button>
        <div className={"daystrip" + (geral ? " all" : "")}>{dias.map(i => <button key={i} title={`${dia(D.dias[i])}: ${ALTAS[i]} alertas altos`} className={i === d ? "on" : ""} aria-pressed={i === d} onClick={() => clicaDia(i)}><i style={{ height: Math.max(3, 28 * ALTAS[i] / MAXDIA) }} /><b>{D.dias[i].slice(8)}</b></button>)}</div>
        <button className="arrow" onClick={() => irDia(d === null ? dias[0] : d + 1)} disabled={d === ult} aria-label="Próximo dia">›</button>
        <strong>{rotulo}{m === null && d === null && <small>dias de {nomeMes(MESES[faixa])}</small>}</strong>
      </div>
    </section>

    <div className="levels">
      {[2, 1, 0].map(k => { const g = de(k), atr = g.filter(v => v[9]).length; return <button key={k} className={"level" + (niveis.includes(k) ? " on" : "")} style={{ ["--c" as any]: NIVEL[k].color }} onClick={() => flip(k)} aria-pressed={niveis.includes(k)}>
        <span className="klabel">Atenção {NIVEL[k].name.toLowerCase()}</span>
        <b>{int(g.length)}</b><small>{g.length === 1 ? "voo" : "voos"} {d !== null ? "no dia" : m !== null ? "no mês" : "no período"}{ver && g.length ? ` · ${atr} ${atr === 1 ? "atrasou" : "atrasaram"}` : ""}</small>
        <em>histórico: {TAXA[k]} em cada 100 atrasaram</em>
      </button>; })}
    </div>

    <section className="card flights">
      <header><h3>{int(lista.length)} {lista.length === 1 ? "voo" : "voos"} na lista{lista.length > visiveis.length ? ` · mostrando os ${LIMITE} ${ordem === "risco" ? "de maior risco" : "primeiros"}` : ""}</h3>
        <div className="tools">
          <div className="seg">{(["risco", "hora"] as const).map(o => <button key={o} className={ordem === o ? "on" : ""} onClick={() => setOrdem(o)}>{o === "risco" ? "Maior risco" : "Horário"}</button>)}</div>
          <button className={"pill" + (ver ? " on" : "")} onClick={() => setVer(!ver)} aria-pressed={ver}>{ver ? "Ocultar o resultado" : "Conferir o que aconteceu"}</button>
        </div>
      </header>
      <div className={"fhead" + (geral ? " geral" : "")}>{geral && <span>Dia</span>}<span>Saída</span><span>Voo</span><span>Destino</span><span>Risco estimado</span><span>Sinais 2 h antes</span><span>{ver ? "Resultado" : ""}</span></div>
      <div className="flist" key={`${d}-${m}`}>
        {visiveis.map((v, i) => <div className={"frow" + (geral ? " geral" : "")} key={v[0] + "-" + v[1] + v[3] + v[4] + v[2] + "-" + i} style={{ ["--c" as any]: NIVEL[v[7]].color }}>
          {geral && <span>{dia(D.dias[v[0]])}</span>}
          <span className="fh">{hora(v[1])}</span>
          <span className="fv"><i style={{ background: AIR[v[2]].color }} title={AIR[v[2]].name} />{CIA[v[3]] || v[3]} {v[4]}</span>
          <span>{DEST[v[5]] || v[5]}</span>
          <span className="risk"><span className="rtrack"><i style={{ width: `${Math.min(100, v[6] / 10)}%` }} /></span><em>{Math.round(v[6] / 10)}%</em></span>
          <span className="why" title={D.sinais[v[8]]}>{D.sinais[v[8]] || "nenhum sinal específico"}</span>
          <span className={"res " + (ver ? (v[9] ? "late" : "ok") : "")}>{ver ? (v[9] ? "Atrasou" : "No horário") : ""}</span>
        </div>)}
        {!lista.length && <p className="empty">Nenhum voo com os filtros escolhidos.</p>}
      </div>
    </section>
    <p className="note">Demonstração com voos já realizados: não é alerta ao vivo. Cada mês foi calculado por um modelo treinado só com os meses anteriores; nov/25 fica de fora por não ter passado, e os primeiros meses usam pouco histórico. "Atrasou" = saiu mais de 15 min depois. "Normal" não significa sem risco. Esta aba usa uma lista gravada no visual e não responde aos filtros do Power BI.</p>
  </div>;
}
