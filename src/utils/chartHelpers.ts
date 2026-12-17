import Papa from 'papaparse';
import type { ChartConfiguration, Plugin } from 'chart.js';
import type { AcademicTableData, ChartSpec } from '../types/paper';
import { buildHeaderGrid, getHeaderColCount, parseMeasurement } from './tableHelpers';
import { chartAppearance } from './chartStyles';

export function initialChart(table?: AcademicTableData): ChartSpec {
  let data = 'Week,Control,Treatment\n1,22,24\n2,28,35\n3,32,43\n4,39,55\n5,43,62';
  if (table) {
    const count = getHeaderColCount(table.headerRows, table.rows);
    const { matrix } = buildHeaderGrid(table.headerRows, count);
    const header = Array.from({ length: count }, (_, col) => {
      const labels = matrix.map(row => row[col]?.cell.text).filter(Boolean);
      return [...new Set(labels)].join(' / ') || (col === 0 ? 'Category' : `Series ${col}`);
    });
    data = Papa.unparse([header, ...table.rows], { newline: '\n' });
  }
  return { kind: 'bar', style: 'hatched', data, palette: 'accessible', xLabel: '', yLabel: '', series: -1 };
}

export function readChartData(data: string) {
  const { data: cells, errors } = Papa.parse<string[]>(data, {
    skipEmptyLines: 'greedy',
    delimitersToGuess: [',', '\t', ';'],
  });
  const [header, ...rows] = cells;
  if (!header || header.length < 2 || !rows.length) {
    throw new Error('Include a heading row, a label column and at least one column of values.');
  }
  if (errors.length) throw new Error('Check the delimiters and quotation marks in your data.');
  const names = header.map(name => name.trim());
  if (names.some(name => !name)) throw new Error('Give each column a heading.');
  if (new Set(names).size !== names.length) throw new Error('Use a different heading for each column.');
  const labels = rows.map((row, index) => {
    if (row.length !== header.length) throw new Error(`Row ${index + 2} needs ${header.length} columns.`);
    if (!row[0].trim()) throw new Error(`Add a label in row ${index + 2}.`);
    return row[0].trim();
  });
  const series = names.slice(1).map((name, i) => ({
    name,
    values: rows.map(row => row[i + 1]),
  }));
  return { category: names[0], labels, series };
}

type Data = ReturnType<typeof readChartData>;

function measurements(column: Data['series'][number]) {
  const { name } = column;
  const cells = column.values.map((text, i) => {
    const cell = parseMeasurement(text);
    if (!cell) throw new Error(`Enter a number for “${name}” in row ${i + 2}, or select a different series.`);
    return cell;
  });
  const percent = cells[0].percent;
  if (cells.some(cell => cell.percent !== percent)) {
    throw new Error(`Use percentages consistently throughout “${name}”.`);
  }
  return {
    name: percent && !name.includes('%') ? `${name} (%)` : name,
    values: cells.map(cell => cell.value),
    errors: cells.map(cell => cell.error),
  };
}

// Draw the supplied ± distances in axis units. Chart.js provides the center
// of each grouped bar or point, including the offsets for horizontal bars.
function errorBars(series: ReturnType<typeof measurements>[], horizontal: boolean): Plugin {
  return {
    id: 'errorBars',
    afterDatasetsDraw(chart) {
      const ctx = chart.ctx;
      const scale = horizontal ? chart.scales.x : chart.scales.y;
      ctx.save();
      ctx.beginPath();
      series.forEach(({ values, errors }, dataset) => {
        const elements = chart.getDatasetMeta(dataset).data;
        errors.forEach((error, i) => {
          if (!error) return;
          const center = horizontal ? elements[i].y : elements[i].x;
          const low = scale.getPixelForValue(values[i] - error);
          const high = scale.getPixelForValue(values[i] + error);
          if (horizontal) {
            ctx.moveTo(low, center); ctx.lineTo(high, center);
            for (const x of [low, high]) { ctx.moveTo(x, center - 5); ctx.lineTo(x, center + 5); }
          } else {
            ctx.moveTo(center, low); ctx.lineTo(center, high);
            for (const y of [low, high]) { ctx.moveTo(center - 5, y); ctx.lineTo(center + 5, y); }
          }
        });
      });
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = '#17263a';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    },
  };
}

export function chartConfig(spec: ChartSpec, data: Data, mini = false): ChartConfiguration {
  const { labels, category } = data;
  const { kind } = spec;
  const horizontal = kind === 'horizontal';
  const stacked = kind === 'stacked';
  const scatter = kind === 'scatter';
  const circular = kind === 'pie' || kind === 'doughnut';
  const look = chartAppearance(spec, mini);
  const selected = data.series[spec.series] ?? (circular ? data.series[0] : null);
  const series = (selected ? [selected] : data.series).map(measurements);
  const chosen = series[0];
  const hasErrors = series.some(column => column.errors.some(Boolean));
  if (hasErrors && (stacked || circular)) {
    throw new Error('Use column, bar, line, area or scatter to show ± error bars.');
  }
  if (circular && (chosen.values.some(n => n < 0) || !chosen.values.some(n => n > 0))) {
    throw new Error('Pie and doughnut charts need nonnegative values and a positive total.');
  }
  const x = scatter ? measurements({ name: category, values: labels }) : null;
  if (x?.errors.some(Boolean)) throw new Error('Scatter plots need single X values without ±.');
  const range: { suggestedMin?: number; suggestedMax?: number } = {};
  if (hasErrors) {
    for (const { values, errors } of series) {
      values.forEach((value, i) => {
        range.suggestedMin = Math.min(range.suggestedMin ?? Infinity, value - errors[i]);
        range.suggestedMax = Math.max(range.suggestedMax ?? -Infinity, value + errors[i]);
      });
    }
  }
  const { font, ink } = look;
  const axis = (title: string, categorical: boolean) => ({
    display: !mini,
    title: { text: title, display: Boolean(title), color: ink, font: { ...font, size: 21 } },
    stacked,
    beginAtZero: !scatter && !categorical,
    border: look.axisBorder,
    grid: { display: !categorical && spec.style !== 'outline', color: look.gridColor },
    ticks: { font, color: look.axisColor, maxTicksLimit: 10, maxRotation: 40 },
    ...(scatter ? { grace: mini ? '15%' : '6%' } : {}),
  });
  const groupLabel = spec.xLabel.trim() || x?.name || category;
  const valueLabel = spec.yLabel.trim() || (series.length === 1 ? series[0].name : '');

  return {
    type: circular || scatter ? kind : kind === 'line' || kind === 'area' ? 'line' : 'bar',
    plugins: hasErrors ? [look.paint, errorBars(series, horizontal)] : [look.paint],
    data: {
      labels: scatter ? undefined : labels,
      datasets: circular ? [{
        label: chosen.name, data: chosen.values,
        ...look.sliceStyle(labels),
      }] : series.map(({ name, values }, i) => ({
        label: name,
        data: x ? values.map((y, r) => ({ x: x.values[r], y })) : values,
        ...look.seriesStyle(i, values.length),
      })),
    },
    options: {
      animation: false,
      responsive: false,
      devicePixelRatio: mini ? 2 : 3,
      events: [],
      layout: { padding: mini ? 4 : 12 },
      indexAxis: horizontal ? 'y' : 'x',
      plugins: {
        title: { display: !mini && circular, text: chosen.name, font, color: ink },
        legend: {
          display: !mini && (circular || series.length > 1),
          position: circular ? 'right' : look.legendAbove ? 'top' : 'bottom',
          align: look.legendAbove && !circular ? 'end' : 'center',
          labels: {
            color: ink, font, padding: 16, usePointStyle: true, boxHeight: 14, pointStyleWidth: 14,
            pointStyle: !scatter && look.legendAbove ? 'rectRounded' : undefined,
          },
        },
        tooltip: { enabled: false },
      },
      scales: circular ? {} : {
        x: { ...axis(horizontal ? valueLabel : groupLabel, !horizontal && !scatter), ...(horizontal && range) },
        y: { ...axis(horizontal ? groupLabel : valueLabel, horizontal), ...(!horizontal && range) },
      },
    },
  };
}
