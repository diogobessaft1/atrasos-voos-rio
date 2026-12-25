"""Baixa o VRA (ANAC) e o METAR de SBGL/SBRJ (Iowa State) para dados/brutos."""
import re
import time
from pathlib import Path
from urllib.parse import quote, unquote, urljoin
from urllib.request import Request, urlopen

DESTINO = Path(__file__).resolve().parent / "dados" / "brutos"
BASE_VRA = "https://sistemas.anac.gov.br/dadosabertos/" + quote(
    "Voos e operações aéreas/Voo Regular Ativo (VRA)/"
)
MESES = [(2025, m) for m in (11, 12)] + [(2026, m) for m in range(1, 11)]
URL_METAR = (
    "https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py"
    "?station=SBGL&station=SBRJ&data=all&tz=Etc/UTC&format=onlycomma"
    "&sts=2025-11-01T00:00:00Z&ets=2026-11-01T06:00:00Z"
)


def ler(url):
    pedido = Request(url, headers={"User-Agent": "projeto-atrasos-voos"})
    with urlopen(pedido, timeout=180) as resposta:
        return resposta.read()


def links(url):
    return re.findall(r'href="([^"]+)"', ler(url).decode("utf-8", "replace"))


def salvar(url, nome):
    arquivo = DESTINO / nome
    if arquivo.exists():
        print(f"já existe: {nome}")
        return
    conteudo = ler(url)
    parcial = arquivo.with_suffix(".parcial")
    parcial.write_bytes(conteudo)
    parcial.replace(arquivo)
    print(f"ok: {nome} ({len(conteudo) / 1e6:.1f} MB)")


def main():
    DESTINO.mkdir(parents=True, exist_ok=True)
    falhas = []
    for ano, mes in MESES:
        try:
            url_ano = f"{BASE_VRA}{ano}/"
            pasta = next(l for l in links(url_ano) if unquote(l).startswith(f"{mes:02d} - "))
            url_mes = urljoin(url_ano, pasta)
            csv = next(l for l in links(url_mes) if l.lower().endswith(".csv"))
            salvar(urljoin(url_mes, csv), unquote(csv))
        except Exception as erro:
            falhas.append(f"VRA {mes:02d}/{ano}: {erro!r}")
            print("FALHOU:", falhas[-1])
        time.sleep(1)
    try:
        salvar(URL_METAR, "metar_SBGL_SBRJ_2025-11_2026-10.csv")
    except Exception as erro:
        falhas.append(f"METAR: {erro!r}")
        print("FALHOU:", falhas[-1])

    print("\nTudo baixado." if not falhas else f"\n{len(falhas)} falha(s). Rode de novo.")


if __name__ == "__main__":
    main()
