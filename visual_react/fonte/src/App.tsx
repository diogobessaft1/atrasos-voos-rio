import * as React from "react";
import Atencao from "./Atencao";
const { useState, useEffect, useRef, useMemo } = React;

export interface Row { a: number; c: string; d: string; h: number; r: string; t: string; w: string; v: string; n: number; e: number; l: number; x: number }
type Dim = "a" | "c" | "m" | "h" | "r" | "t" | "w" | "v";
type Filters = Partial<Record<Dim, string[]>>;
type Agg = { n: number; e: number; l: number; x: number };

const AIR = [{ k: "0", name: "Galeão", color: "#0F9D9A" }, { k: "1", name: "Santos Dumont", color: "#EA6A0C" }];
const CIA: Record<string, string> = { GLO: "Gol", TAM: "LATAM", AZU: "Azul" };
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const mesNome = (m: string) => `${MES[+m.slice(5, 7) - 1]}/${m.slice(2, 4)}`;
const int = (v: number) => Math.round(v).toLocaleString("pt-BR");
const pct = (v: number | null) => v == null ? "–" : (v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
const val = (d: Row, k: Dim) => k === "m" ? d.d.slice(0, 7) : String((d as any)[k]);
const zero = (): Agg => ({ n: 0, e: 0, l: 0, x: 0 });
const add = (g: Agg, d: Row) => { g.n += d.n; g.e += d.e; g.l += d.l; g.x += d.x; };
type Metric = "atraso" | "cancel";
const rate = (g: Agg, m: Metric) => m === "atraso" ? (g.e ? g.l / g.e : null) : (g.n ? g.x / g.n : null);
const base = (g: Agg, m: Metric) => m === "atraso" ? g.e : g.n;
const SMALL = 100;

function match(d: Row, f: Filters, skip?: Dim) {
  for (const k in f) { if (k !== skip && f[k as Dim]!.length && !f[k as Dim]!.includes(val(d, k as Dim))) return false; }
  return true;
}
/** agrega por dimensão x aeroporto, ignorando o filtro da própria dimensão */
function group(rows: Row[], f: Filters, dim: Dim) {
  const out: Record<string, [Agg, Agg]> = {};
  for (const d of rows) if (match(d, f, dim)) add((out[val(d, dim)] ||= [zero(), zero()])[d.a], d);
  return out;
}

function useTween(target: number[], ms = 650) {
  const [cur, setCur] = useState(() => target.map(() => 0));
  const ref = useRef(cur);
  const key = target.join(",");
  useEffect(() => {
    const from = target.map((_, i) => ref.current[i] ?? 0);
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let raf = 0; const t0 = performance.now();
    const step = (now: number) => {
      const p = reduce ? 1 : Math.min(1, Math.max(0, (now - t0) / ms)), k = 1 - Math.pow(1 - p, 3);
      ref.current = target.map((v, i) => from[i] + (v - from[i]) * k);
      setCur(ref.current);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [key]);
  return cur.length === target.length ? cur : target;
}

function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [s, set] = useState({ w: 400, h: 200 });
  useEffect(() => {
    const el = ref.current!; const measure = () => set({ w: el.clientWidth, h: el.clientHeight });
    measure(); const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect();
  }, []);
  return [ref, s] as const;
}

type Tip = { x: number; y: number; title: string; lines: { color: string; name: string; value: string; sub: string }[] } | null;
type SetTip = (t: Tip) => void;
const tipLines = (p: [Agg, Agg], m: Metric) => AIR.map((a, i) => ({
  color: a.color, name: a.name, value: pct(rate(p[i], m)),
  sub: `${int(m === "atraso" ? p[i].l : p[i].x)} de ${int(base(p[i], m))}${base(p[i], m) && base(p[i], m) < SMALL ? " · amostra pequena" : ""}`,
})).filter((_, i) => p[i].n > 0);

function niceMax(v: number) { const steps = [0.02, 0.04, 0.06, 0.08, 0.1, 0.16, 0.2, 0.28, 0.32, 0.4, 0.5, 0.6, 0.8, 1]; return steps.find(s => s >= v * 1.12) || 1; }

function Grid({ max, w, h, pad }: { max: number; w: number; h: number; pad: number[] }) {
  const [t, , b, l] = pad;
  return <g>{[0, 0.5, 1].map(k => { const y = h - b - (h - t - b) * k; return <g key={k}><line x1={l} x2={w} y1={y} y2={y} className="grid" /><text x={l - 6} y={y + 3.5} textAnchor="end" className="axis">{Math.round(max * k * 100)}%</text></g>; })}</g>;
}

function Bars({ rows, f, dim, cats, metric, toggle, tip }: { rows: Row[]; f: Filters; dim: Dim; cats: string[]; metric: Metric; toggle: (d: Dim, v: string) => void; tip: SetTip }) {
  const [ref, { w, h }] = useSize();
  const g = useMemo(() => group(rows, f, dim), [rows, f, dim]);
  const pairs = cats.map(c => g[c] || [zero(), zero()] as [Agg, Agg]);
  const values = pairs.flatMap(p => [rate(p[0], metric) ?? 0, rate(p[1], metric) ?? 0]);
  const max = niceMax(Math.max(0.01, ...values));
  const t = useTween([...values, max]);
  const m = t[t.length - 1] || max;
  const pad = [18, 0, 22, 34], iw = Math.max(0, w - pad[3]), ih = Math.max(0, h - pad[0] - pad[2]);
  const slot = iw / cats.length, bw = Math.min(42, slot * 0.34);
  const sel = f[dim] || [];
  return <div className="plot" ref={ref}><svg width={w} height={h}>
    <Grid max={m} w={w} h={h} pad={pad} />
    {cats.map((c, ci) => {
      const x0 = pad[3] + slot * ci, on = !sel.length || sel.includes(c);
      return <g key={c} className="hit" style={{ opacity: on ? 1 : 0.28 }} onClick={() => toggle(dim, c)}
        onMouseMove={e => tip({ x: e.clientX, y: e.clientY, title: c, lines: tipLines(pairs[ci], metric) })} onMouseLeave={() => tip(null)}>
        <rect x={x0 + 2} y={0} width={Math.max(0, slot - 4)} height={h} rx={8} className="slot" />
        {[0, 1].map(i => {
          if (!pairs[ci][i].n) return null;
          const bh = Math.max(0, ih * (t[ci * 2 + i] / m)), x = x0 + slot / 2 + (i ? 1 : -bw - 1), y = h - pad[2] - bh, r = Math.min(5, bh);
          return <g key={i}>
            <path d={`M${x},${y + bh}v${-(bh - r)}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}v${bh - r}z`} fill={`url(#g${i})`} />
            <text x={x + bw / 2} y={y - 5} textAnchor="middle" className="lbl">{pct(t[ci * 2 + i])}</text>
          </g>;
        })}
        <text x={x0 + slot / 2} y={h - 6} textAnchor="middle" className="axis">{c}</text>
      </g>;
    })}
  </svg></div>;
}

function Hours({ rows, f, metric, toggle, tip }: { rows: Row[]; f: Filters; metric: Metric; toggle: (d: Dim, v: string) => void; tip: SetTip }) {
  const [ref, { w, h }] = useSize();
  const [hover, setHover] = useState<number | null>(null);
  const g = useMemo(() => group(rows, f, "h"), [rows, f]);
  const pairs = Array.from({ length: 24 }, (_, i) => g[i] || [zero(), zero()] as [Agg, Agg]);
  // horas sem voo ficam em branco; com poucos voos (< 30) também, para não desenhar ruído
  const ok = (hr: number, i: number) => base(pairs[hr][i], metric) >= 30;
  const values = [0, 1].flatMap(i => pairs.map((p, hr) => ok(hr, i) ? rate(p[i], metric)! : 0));
  const max = niceMax(Math.max(0.01, ...values));
  const t = useTween([...values, max]);
  const m = t[48] || max;
  const pad = [12, 8, 22, 34], iw = Math.max(0, w - pad[3] - pad[1]), ih = Math.max(0, h - pad[0] - pad[2]);
  const X = (hr: number) => pad[3] + iw * hr / 23, Y = (v: number) => h - pad[2] - ih * v / m;
  const sel = f.h || [];
  const path = (i: number) => { let d = "", pen = false; for (let hr = 0; hr < 24; hr++) { if (!ok(hr, i)) { pen = false; continue; } d += `${pen ? "L" : "M"}${X(hr)},${Y(t[i * 24 + hr])}`; pen = true; } return d; };
  const at = (e: React.MouseEvent) => Math.max(0, Math.min(23, Math.round((e.clientX - ref.current!.getBoundingClientRect().left - pad[3]) / (iw / 23))));
  return <div className="plot" ref={ref}><svg width={w} height={h} className="hit"
    onMouseMove={e => { const hr = at(e); setHover(hr); tip({ x: e.clientX, y: e.clientY, title: `${hr}h`, lines: tipLines(pairs[hr], metric) }); }}
    onMouseLeave={() => { setHover(null); tip(null); }} onClick={e => toggle("h", String(at(e)))}>
    <Grid max={m} w={w} h={h} pad={pad} />
    {sel.map(s => <rect key={s} x={X(+s) - iw / 46} y={pad[0]} width={iw / 23} height={ih} className="selband" />)}
    {[0, 1].map(i => <path key={i} d={path(i)} fill="none" stroke={AIR[i].color} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" />)}
    {hover != null && <g><line x1={X(hover)} x2={X(hover)} y1={pad[0]} y2={h - pad[2]} className="cross" />
      {[0, 1].map(i => ok(hover, i) && <circle key={i} cx={X(hover)} cy={Y(t[i * 24 + hover])} r={4.5} fill={AIR[i].color} stroke="#fff" strokeWidth={2} />)}</g>}
    {[0, 3, 6, 9, 12, 15, 18, 21, 23].map(hr => <text key={hr} x={X(hr)} y={h - 6} textAnchor="middle" className="axis">{hr}h</text>)}
  </svg></div>;
}

function Months({ rows, f, metric, months, toggle, tip }: { rows: Row[]; f: Filters; metric: Metric; months: string[]; toggle: (d: Dim, v: string) => void; tip: SetTip }) {
  const g = useMemo(() => group(rows, f, "m"), [rows, f]);
  const counts = months.map(m => g[m] ? g[m][0].n + g[m][1].n : 0);
  const max = Math.max(1, ...counts);
  const sel = f.m || [];
  return <div className="months">
    {months.map((m, i) => <button key={m} className={"month" + (sel.includes(m) ? " on" : "") + (sel.length && !sel.includes(m) ? " off" : "")} onClick={() => toggle("m", m)}
      onMouseMove={e => tip({ x: e.clientX, y: e.clientY, title: mesNome(m), lines: tipLines(g[m] || [zero(), zero()], metric) })} onMouseLeave={() => tip(null)}>
      <span className="mbar"><i style={{ height: `${100 * counts[i] / max}%` }} /></span><b>{mesNome(m)}</b>
    </button>)}
  </div>;
}

function Kpi({ label, value, format, pair, hint }: { label: string; value: number; format: (v: number) => string; pair: number[]; hint: string }) {
  const t = useTween([value, ...pair]);
  const max = Math.max(1e-9, t[1], t[2]);
  return <div className="kpi">
    <div className="klabel">{label}</div>
    <div className="kvalue">{format(t[0])}</div>
    <div className="ksplit">{AIR.map((a, i) => <div key={a.k} title={a.name}><span className="ktrack"><i style={{ width: `${100 * t[i + 1] / max}%`, background: a.color }} /></span><em>{format(t[i + 1])}</em></div>)}</div>
    <div className="khint">{hint}</div>
  </div>;
}

const Card = ({ title, sub, children, cls = "", delay = 0 }: any) =>
  <section className={"card " + cls} style={{ animationDelay: `${delay}ms` }}><header><h3>{title}</h3><span>{sub}</span></header>{children}</section>;

export type Tab = "geral" | "visibilidade" | "atencao";
const TABS: [Tab, string][] = [["geral", "Visão geral"], ["visibilidade", "Visibilidade"], ["atencao", "Voos que merecem atenção"]];
export default function App({ rows, initialTab = "geral", onTab, loading }: { rows: Row[]; initialTab?: Tab; onTab?: (t: Tab) => void; loading?: boolean }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [f, setF] = useState<Filters>({});
  const [metric, setMetric] = useState<Metric>("atraso");
  const [tip, setTip] = useState<Tip>(null);
  const [ciaOpen, setCia] = useState(false);
  useEffect(() => setTab(initialTab), [initialTab]);

  const toggle = (d: Dim, v: string) => setF(prev => {
    const cur = prev[d] || [], next = cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v];
    const out = { ...prev, [d]: next }; if (!next.length) delete out[d]; return out;
  });
  const months = useMemo(() => [...new Set(rows.map(d => d.d.slice(0, 7)))].sort(), [rows]);
  const cias = useMemo(() => { const s: Record<string, number> = {}; rows.forEach(d => s[d.c] = (s[d.c] || 0) + d.n); return Object.entries(s).sort((a, b) => b[1] - a[1]); }, [rows]);
  const tot = useMemo(() => { const p: [Agg, Agg] = [zero(), zero()]; for (const d of rows) if (match(d, f)) add(p[d.a], d); return p; }, [rows, f]);
  const all: Agg = { n: tot[0].n + tot[1].n, e: tot[0].e + tot[1].e, l: tot[0].l + tot[1].l, x: tot[0].x + tot[1].x };

  // frase dinâmica: maior diferença entre condição adversa e condição normal, com os filtros atuais
  const insight = useMemo(() => {
    const tests: [Dim, string, string[], string][] = [["r", "Com chuva", ["Sem chuva"], "com chuva"], ["t", "Com trovoada", ["Sem trovoada"], "com trovoada"], ["w", "Acima de 15 nós", ["Abaixo de 10 nós", "10 a 15 nós"], "com vento acima de 15 nós"], ["v", "Menos de 5 km", ["5 a 10 km", "10 km ou mais"], "com visibilidade abaixo de 5 km"]];
    let best: any = null;
    for (const [dim, bad, good, text] of tests) {
      if (f[dim]) continue;
      const g = group(rows, f, dim);
      AIR.forEach((a, i) => {
        const b = g[bad]?.[i], o = zero(); good.forEach(k => { const x = g[k]?.[i]; if (x) { o.n += x.n; o.e += x.e; o.l += x.l; o.x += x.x; } });
        if (!b || base(b, metric) < SMALL || base(o, metric) < SMALL) return;
        const diff = rate(b, metric)! - rate(o, metric)!;
        if (!best || diff > best.diff) best = { diff, a, text, bad: rate(b, metric), good: rate(o, metric), n: base(b, metric) };
      });
    }
    return best;
  }, [rows, f, metric]);

  const what = metric === "atraso" ? "% de atrasos" : "% de cancelamentos";
  const chips = (Object.keys(f) as Dim[]).flatMap(d => f[d]!.map(v => ({ d, v, label: d === "a" ? AIR[+v].name : d === "c" ? CIA[v] || v : d === "m" ? mesNome(v) : d === "h" ? v + "h" : v })));
  const bp = { rows, f, toggle, tip: setTip };

  return <div className="root" onClick={() => ciaOpen && setCia(false)}>
    <svg width="0" height="0" style={{ position: "absolute" }}><defs>{AIR.map((a, i) => <linearGradient key={i} id={"g" + i} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={a.color} /><stop offset="1" stopColor={a.color} stopOpacity=".72" /></linearGradient>)}</defs></svg>
    <header className="hero">
      {tab === "atencao" ? <div><h1>Voos que merecem atenção</h1>
        <p>Risco de atraso estimado 2 h antes da saída · Santos Dumont e Galeão · Fontes: ANAC (VRA) e Iowa State (METAR)</p></div>
      : <div><h1>O clima e os atrasos no Santos Dumont e no Galeão</h1>
        <p>Partidas de {months.length ? mesNome(months[0]) : ""} a {months.length ? mesNome(months[months.length - 1]) : ""} · Associação, não causa · Fontes: ANAC (VRA) e Iowa State (METAR){loading ? " · carregando dados…" : ""}</p></div>}
      <nav className="tabs">{TABS.map(([t, nome]) => <button key={t} className={tab === t ? "on" : ""} onClick={() => { setTab(t); setTip(null); onTab?.(t); }}>{nome}</button>)}<span className="thumb" style={{ transform: `translateX(${100 * TABS.findIndex(x => x[0] === tab)}%)` }} /></nav>
    </header>

    <div className="bar">
      <div className="pills">{AIR.map(a => <button key={a.k} className={"pill" + (f.a?.includes(a.k) ? " on" : "")} style={{ ["--c" as any]: a.color }} onClick={() => toggle("a", a.k)}><i />{a.name}</button>)}</div>
      <div className="dd" onClick={e => e.stopPropagation()}>
        <button className={"pill" + (f.c ? " on" : "")} onClick={() => setCia(!ciaOpen)}>Companhia{f.c ? ` (${f.c.length})` : ""} ▾</button>
        {ciaOpen && <div className="menu">{cias.map(([c, n]) => <button key={c} className={f.c?.includes(c) ? "on" : ""} onClick={() => toggle("c", c)}><span>{CIA[c] ? `${CIA[c]} (${c})` : c}</span><em>{int(n)}</em></button>)}</div>}
      </div>
      {tab !== "atencao" && <div className="seg">{(["atraso", "cancel"] as Metric[]).map(m => <button key={m} className={metric === m ? "on" : ""} onClick={() => setMetric(m)}>{m === "atraso" ? "Atrasos" : "Cancelamentos"}</button>)}</div>}
      <div className="chips">{chips.filter(c => tab !== "atencao" || c.d === "a" || c.d === "c").map(c => <button key={c.d + c.v} className="chip" onClick={() => toggle(c.d, c.v)}>{c.label} ✕</button>)}{chips.some(c => tab !== "atencao" || c.d === "a" || c.d === "c") && <button className="clear" onClick={() => setF({})}>Limpar filtros</button>}</div>
      <div className="legend">{AIR.map(a => <span key={a.k}><i style={{ background: a.color }} />{a.name}</span>)}</div>
    </div>

    {tab === "atencao" ? <Atencao air={f.a} cias={f.c} /> : <>
    <div className="kpis">
      <Kpi label="Voos previstos" value={all.n} format={int} pair={tot.map(p => p.n)} hint="inclui cancelados" />
      <Kpi label="% de atrasos" value={rate(all, "atraso") || 0} format={v => pct(v)} pair={tot.map(p => rate(p, "atraso") || 0)} hint="saída mais de 15 min depois, sobre realizados" />
      <Kpi label="% de cancelamentos" value={rate(all, "cancel") || 0} format={v => pct(v)} pair={tot.map(p => rate(p, "cancel") || 0)} hint="sobre todos os voos" />
      <div className="insight">
        <div className="klabel">Maior contraste com os filtros atuais</div>
        {insight && insight.diff > 0 ? <div key={insight.text + insight.a.k + metric} className="itext"><b style={{ color: insight.a.color }}>{insight.a.name}</b> {insight.text}: <strong>{pct(insight.bad)}</strong> de {metric === "atraso" ? "atrasos" : "cancelamentos"}, contra {pct(insight.good)} fora dessa condição.<small>{int(insight.n)} voos na condição</small></div>
          : <div className="itext">Sem contraste com amostra suficiente (mínimo de {SMALL} voos) nesta seleção.</div>}
      </div>
    </div>

    <Card cls="monthcard" title="Mês a mês" sub="barras = quantidade de voos · clique para filtrar" delay={60}><Months {...bp} metric={metric} months={months} /></Card>

    {tab === "geral" ? <div className="charts" key="geral">
      <Card title={`${what} por chuva`} sub="clique em uma barra para filtrar" delay={80}><Bars {...bp} dim="r" metric={metric} cats={["Sem chuva", "Com chuva"]} /></Card>
      <Card title={`${what} por trovoada`} delay={130}><Bars {...bp} dim="t" metric={metric} cats={["Sem trovoada", "Com trovoada"]} /></Card>
      <Card title={`${what} por vento`} delay={180}><Bars {...bp} dim="w" metric={metric} cats={["Abaixo de 10 nós", "10 a 15 nós", "Acima de 15 nós"]} /></Card>
      <Card cls="wide" title={`${what} ao longo do dia`} sub="hora prevista de partida · horas com menos de 30 voos ficam em branco" delay={230}><Hours {...bp} metric={metric} /></Card>
    </div> : <div className="charts vis" key="vis">
      <Card title="% de cancelamentos por visibilidade" sub="clique em uma barra para filtrar" delay={80}><Bars {...bp} dim="v" metric="cancel" cats={["Menos de 5 km", "5 a 10 km", "10 km ou mais"]} /></Card>
      <Card title="% de atrasos por visibilidade" delay={130}><Bars {...bp} dim="v" metric="atraso" cats={["Menos de 5 km", "5 a 10 km", "10 km ou mais"]} /></Card>
    </div>}

    </>}

    {tip && tip.lines.length > 0 && <div className="tip" style={{ left: Math.min(tip.x + 14, window.innerWidth - 230), top: Math.max(8, Math.min(tip.y + 14, window.innerHeight - 110)) }}>
      <b>{tip.title}</b>{tip.lines.map(l => <div key={l.name}><i style={{ background: l.color }} /><span>{l.name}</span><strong>{l.value}</strong><small>{l.sub}</small></div>)}
    </div>}
  </div>;
}
