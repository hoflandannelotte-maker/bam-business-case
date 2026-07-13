"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import {
  Chart,
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Filler,
  Tooltip,
  type Chart as ChartType,
  type Plugin,
} from "chart.js"

Chart.register(LineController, LineElement, PointElement, LinearScale, CategoryScale, Filler, Tooltip)

// --- Model constants ---
const O_P = 214286 // omzet per project
const K_FTE = 320513 // all-in kosten per FTE vandaag (kostenbasis / workforce)
const STEP = 20
const P_MAX_AXIS = 1400
const MILESTONES = [140, 280, 1400] as const
const MILESTONE_LABELS: Record<number, string> = { 140: "nu", 280: "volgend jaar", 1400: "doel" }

const RED = "#d03b3b"
const GREEN = "#008300"
const CURRENT_FP = 0.78
const CURRENT_WF = 110
const CURRENT_P = 140
// Realistisch plafond voor de workforce over vier jaar: ~2x vandaag. Meer dan dit
// is niet haalbaar qua werving/organisatie, dus de groei moet uit efficiency komen.
const WF_CEILING = 250

// Totale kostenbasis vandaag (~€35,0 mln): 140 projecten x 0,78 FTE x €320.513.
// Dit is het ijkpunt voor de opsplitsing in vaste en workforce-gedreven kosten.
const BASE_COST = CURRENT_FP * K_FTE * CURRENT_P
// Aandeel van de kostenbasis dat vast is (overhead, huisvesting, IT, management,
// engineering-basis) en NIET meegroeit met de workforce. Standaard 35%.
const DEFAULT_FIXED_SHARE = 0.35

const Ps: number[] = []
for (let p = 0; p <= P_MAX_AXIS; p += STEP) Ps.push(p)

// Vaste kosten per jaar (constant, onafhankelijk van P en workforce).
const fixedCostOf = (phi: number) => phi * BASE_COST
// Kosten per FTE in dienst. Gekalibreerd zodat de huidige situatie
// (110 FTE, phi = gekozen aandeel) optelt tot de kostenbasis van €35,0 mln.
const kWfOf = (phi: number) => ((1 - phi) * BASE_COST) / CURRENT_WF
// Totale jaarkosten: vast + workforce. Elke FTE in dienst kost geld,
// óók als die niet volledig benut wordt.
const totalCostOf = (wf: number, phi: number) => fixedCostOf(phi) + wf * kWfOf(phi)
// Capaciteit: hoeveel projecten kan deze workforce aan bij deze efficiency?
const capacityOf = (wf: number, fp: number) => Math.floor(wf / fp)
// Netto resultaat bij vraag P: omzet is gemaximeerd op de capaciteit
// (projecten die je niet kunt bemensen, lever je niet), kosten staan vast.
const netOf = (p: number, fp: number, wf: number, phi: number) =>
  O_P * Math.min(p, capacityOf(wf, fp)) - totalCostOf(wf, phi)

const seriesWithin = (fp: number, wf: number, phi: number) => {
  const cap = capacityOf(wf, fp)
  return Ps.map((p) => (p <= cap ? netOf(p, fp, wf, phi) / 1e6 : null))
}
const seriesBeyond = (fp: number, wf: number, phi: number) => {
  const cap = capacityOf(wf, fp)
  return Ps.map((p) => (p >= cap ? netOf(p, fp, wf, phi) / 1e6 : null))
}

const nlEur = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 })
const nlNum = new Intl.NumberFormat("nl-NL")
const fmtMln = (v: number) =>
  (v < 0 ? "\u2212" : "") + "\u20ac" + (Math.abs(v) / 1e6).toFixed(1).replace(".", ",") + " mln"
const fmtFp = (fp: number) => fp.toFixed(2).replace(".", ",")

export function BusinessCaseDashboard() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const chartRef = useRef<ChartType | null>(null)
  const capacityRef = useRef<number>(capacityOf(CURRENT_WF, CURRENT_FP))

  const [fp, setFp] = useState(CURRENT_FP)
  const [wf, setWf] = useState(CURRENT_WF)
  const [phi, setPhi] = useState(DEFAULT_FIXED_SHARE)

  const derived = useMemo(() => {
    const fixedCost = fixedCostOf(phi)
    const totalCost = totalCostOf(wf, phi)
    const capacity = capacityOf(wf, fp)
    const result280 = netOf(280, fp, wf, phi)
    const result1400 = netOf(1400, fp, wf, phi)
    // Winstgevend op het doel van 1.400 projecten? Dat is de beslissende vraag.
    const positive = result1400 >= 0
    const fteAt1400 = Math.ceil(1400 * fp)
    // Break-even: hoeveel geleverde projecten nodig om de totale kosten te dekken.
    // Alleen haalbaar als de capaciteit dat aantal toelaat.
    const breakEvenP = Math.ceil(totalCost / O_P)
    const breakEvenReachable = breakEvenP <= capacity
    return {
      fixedCost,
      totalCost,
      capacity,
      positive,
      color: positive ? GREEN : RED,
      result280,
      result1400,
      fteAt1400,
      breakEvenP,
      breakEvenReachable,
      // Blijft de benodigde workforce binnen het realistische plafond?
      wfRealistic: fteAt1400 <= WF_CEILING,
    }
  }, [fp, wf, phi])

  // Keep a ref in sync for the chart plugin (drawn on each update)
  capacityRef.current = derived.capacity

  // Init chart once
  useEffect(() => {
    if (!canvasRef.current) return

    const overlays: Plugin<"line"> = {
      id: "overlays",
      afterDatasetsDraw(chart) {
        const {
          ctx,
          chartArea: { top, bottom },
          scales: { x },
        } = chart
        ctx.save()

        // Milestones
        ctx.strokeStyle = "#c9c8c0"
        ctx.fillStyle = "#898781"
        ctx.font = "10px ui-sans-serif, system-ui, sans-serif"
        ctx.lineWidth = 1
        MILESTONES.forEach((m) => {
          const xPos = x.getPixelForValue(m / STEP)
          if (xPos < x.left - 1 || xPos > x.right + 1) return
          ctx.setLineDash([1, 3])
          ctx.beginPath()
          ctx.moveTo(xPos, top)
          ctx.lineTo(xPos, bottom)
          ctx.stroke()
          ctx.setLineDash([])
          ctx.textAlign = m === 1400 ? "right" : "left"
          const tx = m === 1400 ? xPos - 4 : xPos + 4
          ctx.fillText(MILESTONE_LABELS[m], tx, bottom - 6)
        })

        // Capacity line (dynamic)
        const capacity = capacityRef.current
        if (capacity <= P_MAX_AXIS) {
          const xPos = x.getPixelForValue(capacity / STEP)
          if (xPos >= x.left && xPos <= x.right) {
            ctx.strokeStyle = "#6b6a63"
            ctx.lineWidth = 1.5
            ctx.setLineDash([2, 4])
            ctx.beginPath()
            ctx.moveTo(xPos, top)
            ctx.lineTo(xPos, bottom)
            ctx.stroke()
            ctx.setLineDash([])
            ctx.fillStyle = "#6b6a63"
            ctx.font = "11px ui-sans-serif, system-ui, sans-serif"
            ctx.textAlign = xPos > x.right - 130 ? "right" : "left"
            const tx = xPos > x.right - 130 ? xPos - 6 : xPos + 6
            ctx.fillText("Capaciteit: " + nlNum.format(capacity), tx, top + 14)
          }
        }
        ctx.restore()
      },
    }

    const chart = new Chart(canvasRef.current, {
      type: "line",
      plugins: [overlays],
      data: {
        labels: Ps,
        datasets: [
          {
            label: "Huidig",
            data: seriesWithin(CURRENT_FP, CURRENT_WF, DEFAULT_FIXED_SHARE).map((v, i) =>
              v === null ? netOf(Ps[i], CURRENT_FP, CURRENT_WF, DEFAULT_FIXED_SHARE) / 1e6 : v,
            ),
            borderColor: "#A32D2D",
            borderDash: [6, 5],
            borderWidth: 2,
            pointRadius: 0,
            tension: 0,
          },
          {
            label: "Gekozen",
            data: seriesWithin(CURRENT_FP, CURRENT_WF, DEFAULT_FIXED_SHARE),
            borderColor: RED,
            backgroundColor: "rgba(208,59,59,0.10)",
            borderWidth: 2.5,
            pointRadius: 0,
            fill: "origin",
            tension: 0,
          },
          {
            label: "Boven capaciteit (niet leverbaar)",
            data: seriesBeyond(CURRENT_FP, CURRENT_WF, DEFAULT_FIXED_SHARE),
            borderColor: "rgba(208,59,59,0.25)",
            borderWidth: 2.5,
            pointRadius: 0,
            tension: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 150 },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (it) => it[0].label + " projecten (vraag)",
              label: (it) => fmtMln((it.parsed.y as number) * 1e6),
            },
          },
        },
        scales: {
          x: {
            title: { display: true, text: "Aantal projecten per jaar (P)", color: "#898781" },
            grid: { display: false },
            ticks: {
              color: "#898781",
              autoSkip: false,
              callback(value) {
                const val = Number(this.getLabelForValue(value as number))
                return val % 280 === 0 || val === 140 ? nlNum.format(val) : ""
              },
            },
          },
          y: {
            suggestedMin: -45,
            suggestedMax: 30,
            title: { display: true, text: "Netto resultaat (W)", color: "#898781" },
            grid: {
              color: (c) => (c.tick.value === 0 ? "#888780" : "#e1e0d9"),
              lineWidth: (c) => (c.tick.value === 0 ? 1.5 : 1),
            },
            ticks: {
              color: "#898781",
              callback: (v) => (Number(v) < 0 ? "\u2212" : "") + "\u20ac" + Math.abs(Number(v)) + " mln",
            },
          },
        },
      },
    })

    chartRef.current = chart
    return () => {
      chart.destroy()
      chartRef.current = null
    }
  }, [])

  // Update chart data when sliders change
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    const { positive, color } = derived
    // Referentielijn: huidige werkwijze, met hetzelfde vaste-kostenaandeel,
    // doorgetrokken over de hele as (vlak boven de eigen capaciteit van 141).
    chart.data.datasets[0].data = Ps.map((p) => netOf(p, CURRENT_FP, CURRENT_WF, phi) / 1e6)
    chart.data.datasets[1].data = seriesWithin(fp, wf, phi)
    chart.data.datasets[1].borderColor = color
    chart.data.datasets[1].backgroundColor = positive ? "rgba(0,131,0,0.10)" : "rgba(208,59,59,0.10)"
    chart.data.datasets[2].data = seriesBeyond(fp, wf, phi)
    chart.data.datasets[2].borderColor = positive ? "rgba(0,131,0,0.25)" : "rgba(208,59,59,0.25)"
    chart.update()
  }, [fp, wf, phi, derived])

  const scenarioStyle = { color: derived.color } as const

  return (
    <div className="mx-auto max-w-4xl px-5 pb-16 pt-8 md:pt-12">
      <header className="mb-6">
        <p className="mb-2 font-mono text-xs uppercase tracking-widest text-muted-foreground">BAM Wood Concepts</p>
        <h1 className="text-balance text-3xl font-semibold tracking-tight md:text-4xl">Business Case voor AI</h1>
        <p className="mt-3 max-w-2xl text-pretty leading-relaxed text-muted-foreground">
          Vandaag: <b className="font-semibold text-foreground">140 projecten</b> per jaar met{" "}
          <b className="font-semibold text-foreground">110 FTE</b>. Het doel is 1.400 projecten in vier jaar &mdash;
          een vertienvoudiging. Dat kan niet door de workforce te vertienvoudigen: elke FTE kost geld en meer dan ~2x
          de huidige bezetting werven is niet realistisch. De groei moet uit{" "}
          <b className="font-semibold text-foreground">efficiency</b> komen: minder FTE per project, gedreven door
          AI. Sleep de schuiven om te zien welke combinatie van efficiency en workforce het doel haalbaar én
          winstgevend maakt.
        </p>
      </header>

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Kpi label="Netto resultaat (huidig, 140)" value={"\u2212\u20ac5,0 mln"} valueClass="text-danger" />
        <Kpi label="Huidige FTE / project" value="0,78" />
        <Kpi label="Huidige kosten (totaal)" value={"\u20ac35,0 mln"} />
        <Kpi label="Workforce nu / plafond" value={`110 / ${WF_CEILING} FTE`} />
        <Kpi label="Groeipad projecten" value={"140 \u2192 280 \u2192 1.400"} className="col-span-2 md:col-span-1" />
      </div>

      {/* Chart legend */}
      <div className="mt-8 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <LegendItem>
          <span className="inline-block h-0 w-4 border-t-2 border-dashed" style={{ borderColor: "#A32D2D" }} />
          Huidig (0,78 FTE, 110 FTE workforce)
        </LegendItem>
        <LegendItem>
          <span className="inline-block h-3 w-3 rounded-sm" style={{ background: derived.color }} />
          Gekozen scenario
        </LegendItem>
        <LegendItem>
          <span className="inline-block h-0 w-4 border-t-2 border-dotted" style={{ borderColor: "#6b6a63" }} />
          Capaciteitsgrens (workforce)
        </LegendItem>
        <LegendItem>
          <span className="inline-block h-0 w-4 border-t" style={{ borderColor: "#888780" }} />
          Break-even (W = 0)
        </LegendItem>
      </div>

      {/* Chart */}
      <div className="mt-3 h-80 w-full">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="Lijngrafiek van netto resultaat tegen aantal projecten, met markeringen bij 140, 280 en 1.400 projecten en een verticale capaciteitsgrens op basis van de gekozen workforce. Voorbij de capaciteitsgrens vlakt het resultaat af."
        />
      </div>

      {/* Controls */}
      <div className="mt-6 rounded-xl border border-border bg-card p-5">
        <SliderRow
          id="fp"
          label="FTE per project (efficiency)"
          min={0.1}
          max={0.9}
          step={0.01}
          value={fp}
          display={fmtFp(fp)}
          onChange={setFp}
        />
        <SliderRow
          id="wf"
          label="Workforce (totaal FTE)"
          min={80}
          max={WF_CEILING}
          step={5}
          value={wf}
          display={nlNum.format(wf)}
          onChange={(v) => setWf(Math.round(v))}
        />
        <SliderRow
          id="phi"
          label="Vaste kosten (aandeel)"
          min={0}
          max={0.6}
          step={0.05}
          value={phi}
          display={Math.round(phi * 100) + "%"}
          onChange={setPhi}
        />

        <div className="mt-2 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
          <Out label="Netto resultaat bij 1.400 (doel)" value={fmtMln(derived.result1400)} style={scenarioStyle} />
          <Out label="Netto resultaat bij 280" value={fmtMln(derived.result280)} />
          <Out
            label="Totale jaarkosten (deze workforce)"
            value={fmtMln(derived.totalCost)}
          />
          <Out
            label="Break-even (geleverde projecten)"
            value={
              derived.breakEvenReachable
                ? nlNum.format(derived.breakEvenP)
                : nlNum.format(derived.breakEvenP) + " (boven capaciteit)"
            }
            style={{ color: derived.breakEvenReachable ? GREEN : RED }}
          />
          <Out
            label={`Workforce nodig voor 1.400 (max ${WF_CEILING})`}
            value={derived.fteAt1400 + " FTE"}
            style={{ color: derived.wfRealistic ? GREEN : RED }}
          />
        </div>

        <p className="mt-4 text-pretty text-xs leading-relaxed text-muted-foreground">
          De kosten bestaan uit een vast deel van <B>{fmtMln(derived.fixedCost)}</B> ({Math.round(phi * 100)}% van
          de huidige kostenbasis van €35,0 mln) plus de workforce: elke FTE in dienst kost geld, óók als die niet
          volledig benut wordt. Bij <B>{nlNum.format(wf)} FTE</B> zijn de totale jaarkosten{" "}
          <B>{fmtMln(derived.totalCost)}</B>.{" "}
          {derived.breakEvenReachable ? (
            <>
              Vanaf <b className="font-medium text-success">{nlNum.format(derived.breakEvenP)} geleverde projecten</b>{" "}
              zijn die kosten gedekt. Op het doel van 1.400 levert dit scenario{" "}
              <b className="font-medium" style={scenarioStyle}>
                {fmtMln(derived.result1400)}
              </b>{" "}
              op.
            </>
          ) : (
            <>
              Break-even ligt op <B>{nlNum.format(derived.breakEvenP)} projecten</B>, maar deze workforce kan er
              maximaal <B>{nlNum.format(derived.capacity)}</B> aan. Dit scenario kan dus nooit winstgevend worden:
              verhoog de efficiency (minder FTE per project) of pas de workforce aan.
            </>
          )}
        </p>
      </div>

      {/* Parameter legend */}
      <section className="mt-8 rounded-xl border border-border bg-card p-6">
        <h2 className="mb-4 text-base font-semibold">Parameters in dit model</h2>
        <dl className="divide-y divide-border">
          <Param
            k="P"
            desc="Aantal projecten per jaar (de vraag). De x-as loopt van 0 tot 1.400, het groeidoel over vier jaar. Vandaag: 140. Volgend jaar: 280. Projecten boven de capaciteit worden niet geleverd en tellen niet mee in de omzet."
          />
          <Param
            k="FTE/project"
            desc={
              <>
                De belangrijkste schuif &mdash; de efficiency. Hoeveel FTE-inzet gemiddeld per project nodig is,
                tussen <B>0,10</B> en <B>0,90</B>. Vandaag: 0,78. AI moet dit omlaag brengen: bij lagere inzet per
                project kan dezelfde workforce meer projecten aan.
              </>
            }
          />
          <Param
            k="F"
            desc={
              <>
                Tweede schuif: de totale workforce in FTE, tussen <B>80</B> en <B>{WF_CEILING}</B>. Het plafond van{" "}
                <B>{WF_CEILING}</B> is bewust: meer dan ~2x vandaag werven is niet realistisch. De workforce werkt
                twee kanten op: elke FTE kost geld (zie K_fte) én bepaalt de capaciteitsgrens{" "}
                <B>F ÷ FTE/project</B>. Vandaag: 110 FTE, goed voor 141 projecten bij de huidige werkwijze.
              </>
            }
          />
          <Param
            k="O_p"
            desc={
              <>
                Omzet per project, vast op <B>€214.286</B>. Telt alleen mee voor projecten die daadwerkelijk geleverd
                kunnen worden (binnen de capaciteit).
              </>
            }
          />
          <Param
            k="K_fte"
            desc={
              <>
                Kosten per FTE in dienst. Gekalibreerd op de huidige situatie: het niet-vaste deel van de
                kostenbasis (€35,0 mln) gedeeld door 110 FTE. Bij 35% vaste kosten is dat circa <B>€207.000</B> per
                FTE per jaar. Meer mensen aannemen verhoogt de kosten direct, ook als ze nog geen projecten draaien.
              </>
            }
          />
          <Param
            k="φ (vaste kosten)"
            desc={
              <>
                Derde schuif: het aandeel van de kostenbasis (€35,0 mln) dat <B>vast</B> is &mdash; overhead,
                huisvesting, IT, management, engineering-basis. Deze kosten hangen niet af van workforce of volume.
                Standaard 35%. Hoe hoger dit aandeel, hoe sterker het schaalvoordeel bij opschalen.
              </>
            }
          />
          <Param
            k="W"
            desc={
              <>
                Netto resultaat: <B>O_p × geleverde projecten − vaste kosten − workforce × K_fte</B>. De y-as van de
                grafiek, in miljoenen euro&apos;s. De lijn start onder nul (vaste kosten plus workforce-kosten),
                stijgt per geleverd project, en vlakt af op de capaciteitsgrens: meer vraag levert niets op als de
                mensen er niet zijn.
              </>
            }
          />
        </dl>
      </section>

      <p className="mt-6 text-pretty text-xs leading-relaxed text-muted-foreground">
        Twee mechanismen bepalen samen de business case.{" "}
        <b className="font-medium text-foreground">Efficiency</b> (FTE per project) bepaalt hoeveel projecten een
        gegeven workforce aankan &mdash; 1.400 projecten binnen het plafond van {WF_CEILING} FTE vraagt om ~
        {fmtFp(WF_CEILING / 1400)} FTE per project. <b className="font-medium text-foreground">Workforce</b> is nu
        een echte kostenpost: uitbreiden verhoogt de capaciteit, maar drukt het resultaat zolang die extra capaciteit
        niet gevuld wordt met geleverde projecten. Overcapaciteit is dus zichtbaar als verlies, en dat is precies hoe
        het in het echt werkt.
      </p>
    </div>
  )
}

function Kpi({
  label,
  value,
  valueClass = "",
  className = "",
}: {
  label: string
  value: string
  valueClass?: string
  className?: string
}) {
  return (
    <div className={`rounded-lg bg-card p-4 ${className}`}>
      <div className="mb-1.5 text-xs text-muted-foreground">{label}</div>
      <div className={`text-xl font-medium tabular-nums md:text-2xl ${valueClass}`}>{value}</div>
    </div>
  )
}

function LegendItem({ children }: { children: React.ReactNode }) {
  return <span className="flex items-center gap-1.5">{children}</span>
}

function SliderRow({
  id,
  label,
  min,
  max,
  step,
  value,
  display,
  onChange,
}: {
  id: string
  label: string
  min: number
  max: number
  step: number
  value: number
  display: string
  onChange: (v: number) => void
}) {
  return (
    <div className="mb-4 flex items-center gap-3">
      <label htmlFor={id} className="min-w-32 shrink-0 text-sm text-muted-foreground">
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-border accent-foreground"
      />
      <span className="min-w-14 text-right text-base font-medium tabular-nums">{display}</span>
    </div>
  )
}

function Out({ label, value, style }: { label: string; value: string; style?: React.CSSProperties }) {
  return (
    <div>
      <div className="mb-1 text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-medium tabular-nums" style={style}>
        {value}
      </div>
    </div>
  )
}

function Param({ k, desc }: { k: string; desc: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-2 text-sm">
      <dt className="min-w-24 shrink-0 font-mono font-semibold">{k}</dt>
      <dd className="leading-relaxed text-muted-foreground">{desc}</dd>
    </div>
  )
}

function B({ children }: { children: React.ReactNode }) {
  return <b className="font-medium text-foreground">{children}</b>
}
