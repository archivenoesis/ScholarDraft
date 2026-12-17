import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import {
  ChartArea, ChartBar, ChartColumn, ChartColumnStacked, ChartLine, ChartNoAxesCombined,
  ChartPie, ChartScatter, Donut, Download, Upload, X,
} from 'lucide-react';
import type { AcademicFigureData, AcademicTableData, ChartSpec, ChartStyle, FigureWidthMode } from '../../types/paper';
import { chartConfig, initialChart, readChartData } from '../../utils/chartHelpers';
import { chartStyles, palettes } from '../../utils/chartStyles';

const types = [
  ['bar', 'Column', ChartColumn], ['horizontal', 'Bar', ChartBar],
  ['stacked', 'Stacked', ChartColumnStacked], ['line', 'Line', ChartLine],
  ['area', 'Area', ChartArea], ['scatter', 'Scatter', ChartScatter],
  ['pie', 'Pie', ChartPie], ['doughnut', 'Doughnut', Donut],
] as const;
const field = 'mt-1 block w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs font-normal bg-white outline-none focus:border-blue-800 focus:ring-2 focus:ring-blue-100';
type Figure = Omit<AcademicFigureData, 'id'>;

// Keep samples comparable and inexpensive even when editing a large spreadsheet.
const sample = { ...initialChart(), data: 'X,A,B\n1,5,2\n2,8,4\n3,6,3\n4,10,7' };
const sampleData = readChartData(sample.data);

function StyleSample({ kind, palette, style }: Required<Pick<ChartSpec, 'kind' | 'palette' | 'style'>>) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const config = chartConfig({ ...sample, kind, palette, style }, sampleData, true);
    const chart = new Chart(ref.current!, config);
    return () => chart.destroy();
  }, [kind, palette, style]);

  return <canvas ref={ref} width="84" height="44" aria-hidden="true" className="!w-full !h-auto max-w-[90px] rounded" />;
}

interface Props {
  initial?: Figure;
  table?: AcademicTableData;
  onConfirm: (figure: Figure) => void;
  onClose: () => void;
}

export default function ChartModal({ initial, table, onConfirm, onClose }: Props) {
  const [spec, setSpec] = useState<ChartSpec>(() => initial?.chart
    ? { style: 'classic', ...initial.chart }
    : initialChart(table));
  const [width, setWidth] = useState<FigureWidthMode>(initial?.widthMode ?? (table?.span === 'full' ? 'full' : '100%'));
  const [caption, setCaption] = useState(initial?.caption ?? table?.title ?? '');
  const [alt, setAlt] = useState(initial?.alt ?? '');
  const [fileError, setFileError] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const update = (patch: Partial<ChartSpec>) => setSpec(prev => ({ ...prev, ...patch }));
  const changeData = (data: string, newFile = false) => {
    setFileError('');
    update(newFile ? { data, series: -1 } : { data });
  };

  const circular = spec.kind === 'pie' || spec.kind === 'doughnut';
  const parsed = useMemo(() => {
    try {
      return { data: readChartData(spec.data) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [spec.data]);
  const selectedSeries = parsed.data?.series[spec.series] ? spec.series : circular ? 0 : -1;
  const preview = useMemo(() => {
    if (!parsed.data) return { error: parsed.error };
    try {
      return { config: chartConfig(spec, parsed.data) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [parsed, spec]);

  useLayoutEffect(() => {
    if (!canvas.current || !preview.config) return;
    const chart = new Chart(canvas.current, preview.config);
    return () => chart.destroy();
  }, [preview]);

  const image = () => canvas.current!.toDataURL('image/png');
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!preview.config || fileError) return;
    const label = types.find(([kind]) => kind === spec.kind)?.[1] ?? 'Data';
    onConfirm({ src: image(), caption: caption.trim(), widthMode: width, chart: { ...spec, series: selectedSeries },
      alt: alt.trim() || caption.trim() || `${label} chart` });
    onClose();
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-[1px] p-3">
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="chart-editor-title"
        className="flex flex-col w-full max-w-[990px] max-h-[94vh] bg-white shadow-2xl border border-slate-200 rounded-xl overflow-hidden text-slate-800">
        <header className="flex items-center justify-between px-5 py-3 border-b border-slate-200">
          <h2 id="chart-editor-title" className="flex items-center gap-2 font-display text-sm font-semibold">
            <ChartNoAxesCombined className="w-5 h-5 text-blue-900" />
            {initial ? 'Edit Chart' : 'Insert Chart'}
          </h2>
          <button type="button" aria-label="Close" onClick={onClose} className="p-1 rounded hover:bg-slate-100"><X size={17} /></button>
        </header>
        <div className="min-h-0 overflow-y-auto">
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 px-5 py-2 border-b border-slate-200">
            {types.map(([kind, label, Icon]) => (
              <button type="button" key={kind} aria-pressed={kind === spec.kind}
                onClick={() => update({ kind })}
                className={`flex flex-col items-center gap-1 py-2 rounded-md text-xs font-medium border ${kind === spec.kind
                  ? 'border-blue-800 bg-blue-50 text-blue-900' : 'border-transparent hover:bg-slate-100 text-slate-600'}`}>
                <Icon size={21} strokeWidth={1.8} />{label}
              </button>
            ))}
          </div>
          <div className="grid md:grid-cols-[40%_60%] text-xs font-medium">
            <section className="space-y-4 px-5 py-4 border-r border-slate-200">
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label htmlFor="chart-data" className="font-semibold">Chart data</label>
                  <input ref={file} type="file" accept=".csv,.tsv,.txt" hidden onChange={async event => {
                    const selected = event.target.files?.[0];
                    event.target.value = '';
                    if (!selected) return;
                    try { changeData(await selected.text(), true); }
                    catch { setFileError('Could not read this file. Try pasting the data below.'); }
                  }} />
                  <button type="button" onClick={() => file.current?.click()} className="flex items-center gap-1 text-blue-900 hover:underline">
                    <Upload size={13} /> Import CSV / TSV
                  </button>
                </div>
                <textarea id="chart-data" rows={6} wrap="off" spellCheck={false}
                  className="block w-full resize-y border border-slate-300 rounded-md bg-slate-50 p-3 font-mono text-[13px] leading-6 font-normal outline-none focus:border-blue-800 focus:ring-2 focus:ring-blue-100"
                  value={spec.data} onChange={event => changeData(event.target.value)} />
                <p className="mt-2 text-[11px] font-normal leading-relaxed text-slate-600">
                  {table ? 'This is a copy of the table. ' : !initial ? 'Replace the example with your measurements. ' : ''}
                  Paste cells with headings. {spec.kind === 'scatter' ? 'Use numeric X values in the first column.' : 'Use labels in the first column and numbers in the rest.'}
                  {!circular && spec.kind !== 'stacked' && ' Use 24.1 ± 1.8 for error bars.'}
                </p>
              </div>
              {parsed.data && parsed.data.series.length > 1 && (
                <label className="block">Value series
                  <select aria-label="Value series" className={field} value={selectedSeries} onChange={e => update({ series: Number(e.target.value) })}>
                    {!circular && <option value="-1">All series</option>}
                    {parsed.data?.series.map(({ name }, i) => <option value={i} key={name}>{name}</option>)}
                  </select>
                </label>
              )}
              {!circular && (
                <div className="grid grid-cols-2 gap-3">
                  <label>{spec.kind === 'horizontal' ? 'Y axis' : 'X axis'}
                    <input className={field} value={spec.xLabel} placeholder={parsed.data?.category ?? 'Category'}
                      onChange={e => update({ xLabel: e.target.value })} />
                  </label>
                  <label>{spec.kind === 'horizontal' ? 'X axis' : 'Y axis'}
                    <input className={field} value={spec.yLabel}
                      placeholder={parsed.data?.series[selectedSeries]?.name ??
                        (parsed.data?.series.length === 1 ? parsed.data.series[0].name : 'Measure (unit)')}
                      onChange={e => update({ yLabel: e.target.value })} />
                  </label>
                </div>
              )}
              <fieldset>
                <legend className="mb-2 font-semibold">Color palette</legend>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(palettes) as ChartSpec['palette'][]).map(key => (
                    <button type="button" key={key} aria-pressed={key === spec.palette}
                      onClick={() => update({ palette: key })}
                      className={`rounded-md border p-2 capitalize text-[11px] ${key === spec.palette ? 'border-blue-800 bg-blue-50 text-blue-900' : 'border-slate-200 hover:bg-slate-50'}`}>
                      <span className="flex mb-1.5 gap-0.5 overflow-hidden rounded-sm">
                        {palettes[key].map(color => <span key={color} className="h-2.5 flex-1" style={{ backgroundColor: color }} />)}
                      </span>
                      {key}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-slate-600">For grayscale printing, use Hatched to distinguish series by pattern, line style or marker.</p>
              </fieldset>
            </section>
            <section className="min-w-0 bg-slate-50 px-5 py-4 space-y-3">
              <fieldset>
                <legend className="mb-2 flex items-center justify-between w-full font-semibold">
                  Chart style
                  {parsed.data && <span className="text-[11px] font-normal text-slate-500">{parsed.data.labels.length} rows · {selectedSeries < 0 ? parsed.data.series.length : 1} series</span>}
                </legend>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {(Object.keys(chartStyles) as ChartStyle[]).map(style => (
                    <button key={style} type="button" aria-pressed={spec.style === style}
                      onClick={() => update({ style })}
                      className={`flex flex-col items-center gap-1 px-1 py-1.5 rounded-lg border text-[11px] transition-colors ${spec.style === style
                        ? 'bg-blue-50 border-blue-800 ring-1 ring-blue-800 text-blue-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-600 hover:text-blue-900 hover:border-blue-400'}`}>
                      <StyleSample kind={spec.kind} palette={spec.palette} style={style} />
                      {chartStyles[style]}
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="relative flex items-center justify-center aspect-[680/404] overflow-hidden bg-white rounded-md border border-slate-200 shadow-sm">
                <canvas ref={canvas} width="680" height="404" aria-label="Chart preview" role="img"
                  className={`!w-full !h-auto ${preview.error || fileError ? 'invisible' : ''}`} />
                {(preview.error || fileError) && <p role="alert" className="absolute px-8 text-center text-amber-800 leading-5">{fileError || preview.error}</p>}
              </div>
              <div className="grid sm:grid-cols-[1fr_135px] gap-3">
                <label>Figure caption
                  <input className={field} placeholder="Describe the result shown" value={caption} onChange={e => setCaption(e.target.value)} />
                </label>
                <label>Width
                  <select className={field} value={width} onChange={e => setWidth(e.target.value as FigureWidthMode)}>
                    <option value="50%">Half column</option>
                    <option value="100%">One column</option>
                    <option value="full">Full page width</option>
                  </select>
                </label>
              </div>
              <label className="block">Alternative text
                <input className={field} placeholder="Summarize the trend for screen readers" value={alt} onChange={e => setAlt(e.target.value)} />
              </label>
            </section>
          </div>
        </div>
        <footer className="flex items-center gap-2 py-3 px-5 border-t border-slate-200 text-xs font-medium">
          <button type="button" className="inline-flex items-center gap-1.5 text-blue-900 hover:underline disabled:opacity-40"
            disabled={!preview.config || Boolean(fileError)}
            onClick={() => {
              const a = document.createElement('a');
              a.href = image();
              a.download = `scholardraft-${spec.kind}.png`;
              a.click();
            }}><Download size={14} /> Save PNG</button>
          <button type="button" className="ml-auto rounded-md border border-slate-200 px-4 py-2 hover:bg-slate-50" onClick={onClose}>Cancel</button>
          <button type="submit" disabled={!preview.config || Boolean(fileError)}
            className="bg-blue-900 text-white px-4 py-2 rounded-md hover:bg-blue-800 disabled:opacity-40">
            {initial ? 'Update Chart' : 'Insert Chart'}
          </button>
        </footer>
      </form>
    </div>
  );
}
