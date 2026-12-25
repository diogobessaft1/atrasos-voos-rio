import powerbi from "powerbi-visuals-api";
import * as React from "react";
import { createRoot, Root } from "react-dom/client";
import App, { Row, Tab } from "./App";
import "./../style/visual.less";

import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisual = powerbi.extensibility.visual.IVisual;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;

const pad = (n: number) => String(n).padStart(2, "0");
const day = (v: any) => v instanceof Date ? `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}` : String(v).slice(0, 10);
const ROLES = ["aeroporto", "companhia", "data", "hora", "chuva", "trovoada", "vento", "visibilidade", "voos", "realizados", "atrasados", "cancelados"];

export class Visual implements IVisual {
    private host: IVisualHost;
    private root: Root;
    private rows: Row[] = [];
    private seen: any = null;
    private seenLength = -1;

    constructor(options: VisualConstructorOptions) {
        this.host = options.host;
        const div = document.createElement("div");
        div.style.width = "100%";
        div.style.height = "100%";
        options.element.appendChild(div);
        this.root = createRoot(div);
    }

    public update(options: VisualUpdateOptions) {
        this.host.eventService.renderingStarted(options);
        try {
            const view = options.dataViews && options.dataViews[0];
            const table = view && view.table;
            const index: { [role: string]: number } = {};
            table?.columns.forEach((c, i) => Object.keys(c.roles || {}).forEach(r => index[r] = i));
            const missing = ROLES.filter(r => index[r] === undefined);
            if (!table || missing.length) {
                this.root.render(<div className="root"><p>Arraste os campos para o visual. Faltam: {missing.join(", ")}.</p></div>);
            } else {
                if (table.rows !== this.seen || table.rows.length !== this.seenLength) {
                    this.seen = table.rows;
                    this.seenLength = table.rows.length;
                    const v = (r: any, k: string) => r[index[k]];
                    this.rows = table.rows.map(r => ({
                        a: v(r, "aeroporto") === "Santos Dumont" ? 1 : 0,
                        c: String(v(r, "companhia")), d: day(v(r, "data")), h: Number(v(r, "hora")),
                        r: String(v(r, "chuva")), t: String(v(r, "trovoada")), w: String(v(r, "vento")), v: String(v(r, "visibilidade")),
                        n: Number(v(r, "voos")) || 0, e: Number(v(r, "realizados")) || 0, l: Number(v(r, "atrasados")) || 0, x: Number(v(r, "cancelados")) || 0
                    }));
                }
                const more = !!view.metadata.segment && this.host.fetchMoreData(true);
                const saved = view.metadata.objects?.state?.tab as Tab | undefined;
                this.root.render(<App rows={this.rows} loading={more} initialTab={saved === "visibilidade" || saved === "atencao" ? saved : "geral"}
                    onTab={tab => this.host.persistProperties({ merge: [{ objectName: "state", selector: null, properties: { tab } }] })} />);
            }
            this.host.eventService.renderingFinished(options);
        } catch (error) {
            this.host.eventService.renderingFailed(options, String(error));
        }
    }

    public destroy() {
        this.root.unmount();
    }
}
