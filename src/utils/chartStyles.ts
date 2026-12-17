import type { Chart, Plugin } from 'chart.js';
import type { ChartSpec, ChartStyle } from '../types/paper';

export const chartStyles: Record<ChartStyle, string> = {
  minimal: 'Minimal',
  classic: 'Classic',
  outline: 'Outline',
  gradient: 'Gradient',
  hatched: 'Hatched',
  midnight: 'Midnight',
};

export const palettes: Record<ChartSpec['palette'], string[]> = {
  // Darker subset of the Okabe–Ito palette for a white paper background.
  // https://jfly.uni-koeln.de/color/index.html
  accessible: ['#0072b2', '#d55e00', '#009e73', '#cc79a7', '#000000'],
  journal: ['#214b86', '#148478', '#ca601f', '#824886', '#8a7320', '#9f334a'],
  contrast: ['#004488', '#bb5566', '#dda329', '#28785b', '#70378e', '#2786a0'],
  mono: ['#171e29', '#6a7280', '#adb3bc', '#414954', '#8c939b', '#cbd0d5'],
  lagoon: ['#1662cb', '#009a92', '#5c4bb7', '#e38428', '#2c83a5', '#b94778'],
  orchid: ['#6741bd', '#d5437a', '#3581bf', '#e48347', '#338575', '#924573'],
  clay: ['#b74b32', '#36566e', '#cf9126', '#568575', '#7d415e', '#956341'],
};

function tint(hex: string, amount: number) {
  return '#' + [1, 3, 5].map(offset => {
    const n = parseInt(hex.slice(offset, offset + 2), 16);
    return Math.round(n + (255 - n) * amount).toString(16).padStart(2, '0');
  }).join('');
}

// Draw a seamless tile at the same resolution as the destination canvas.
function hatch(chart: Chart, color: string, index: number, mini: boolean, area: boolean) {
  const tile = document.createElement('canvas');
  const step = mini ? 5 : 10;
  const ratio = chart.currentDevicePixelRatio;
  tile.width = tile.height = step * ratio;
  const ctx = tile.getContext('2d')!;
  ctx.scale(ratio, ratio);
  ctx.fillStyle = color + (area ? '0c' : '19');
  ctx.fillRect(0, 0, step, step);
  ctx.fillStyle = ctx.strokeStyle = color + (area ? '85' : 'cf');
  ctx.lineWidth = mini ? 1 : 1.7;
  const pattern = index % 6;
  if (pattern === 1) {
    ctx.beginPath();
    ctx.arc(step / 2, step / 2, step / 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (pattern === 5) {
    ctx.fillRect(step / 2, 0, ctx.lineWidth, step);
  } else if (pattern === 3) {
    ctx.fillRect(0, step / 2, step, ctx.lineWidth);
  } else {
    if (pattern === 2) {
      ctx.translate(step, 0);
      ctx.scale(-1, 1);
    }
    for (const offset of [-step, 0, step]) {
      ctx.moveTo(offset, step);
      ctx.lineTo(offset + step, 0);
      if (pattern === 4) {
        ctx.moveTo(offset, 0);
        ctx.lineTo(offset + step, step);
      }
    }
    ctx.stroke();
  }
  const fill = chart.ctx.createPattern(tile, 'repeat');
  fill?.setTransform(new DOMMatrix().scale(1 / ratio));
  return fill ?? color;
}

function gradient(chart: Chart, color: string, kind: ChartSpec['kind']) {
  const { left, right, top, bottom } = chart.chartArea;
  const horizontal = kind === 'horizontal' || kind === 'line';
  const fill = horizontal
    ? chart.ctx.createLinearGradient(left, 0, right, 0)
    : chart.ctx.createLinearGradient(0, top, 0, bottom);
  if (kind === 'area') {
    fill.addColorStop(0, color + 'aa');
    fill.addColorStop(1, color + '09');
  } else {
    fill.addColorStop(0, horizontal ? color : tint(color, 0.48));
    fill.addColorStop(1, horizontal ? tint(color, 0.42) : color);
  }
  return fill;
}

export function chartAppearance(spec: ChartSpec, mini: boolean) {
  // Saved figures created before the style picker have no style field.
  const { style = 'classic', kind } = spec;
  const dark = style === 'midnight';
  const minimal = style === 'minimal';
  const outline = style === 'outline';
  const hatched = style === 'hatched';
  const shaded = style === 'gradient';
  const classic = style === 'classic';
  const circular = kind === 'pie' || kind === 'doughnut';
  const line = kind === 'line' || kind === 'area';
  const scatter = kind === 'scatter';
  const area = kind === 'area';
  const paper = dark ? '#101c33' : '#ffffff';
  const ink = dark ? '#f1f6ff' : '#17263a';
  const colors = palettes[spec.palette] ?? palettes.journal;
  const color = (index: number) => {
    const hex = colors[index % colors.length];
    return dark ? tint(hex, 0.46) : hex;
  };
  const size = (n: number) => mini ? n * 0.4 : n;
  const symbols = ['circle', 'rectRot', 'triangle', 'rect'] as const;
  const dashes = [[], [10, 6], [2, 5], [10, 4, 2, 4], [5, 4], [14, 4, 4, 4]];

  // The backdrop is part of the image so the same contrast survives PNG,
  // print and Word export. Brushes need the final plot bounds after layout.
  const paint: Plugin = {
    id: 'figurePaint',
    beforeDraw({ ctx, width, height }) {
      ctx.save();
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    },
    beforeDatasetsUpdate(chart) {
      if (!shaded && !hatched) return;
      const brush = (i: number) => shaded
        ? gradient(chart, color(i), kind)
        : hatch(chart, color(i), i, mini, area);
      chart.data.datasets.forEach((dataset, i) => {
        if (circular) dataset.backgroundColor = dataset.data.map((_, j) => brush(j));
        else if (kind === 'line') {
          if (shaded) dataset.borderColor = brush(i);
        } else dataset.backgroundColor = brush(i);
      });
    },
  };

  function seriesStyle(i: number, count: number) {
    const hue = color(i);
    const marker = hatched && scatter
      ? (['crossRot', 'cross', 'star', 'rect'] as const)[i % 4]
      : symbols[i % symbols.length];
    const radius = count > 70 ? (scatter ? 3 : 0) :
      scatter ? (shaded ? 8 : minimal ? 4.5 : 6) : minimal && count > 1 ? 0 : 5;
    const dash = hatched ? dashes[i % dashes.length] : classic && i % 2 ? [9, 5] : [];
    return {
      borderColor: hue,
      backgroundColor: area ? hue + (outline ? '13' : dark ? '40' : '30') :
        outline ? hue + '12' : hue,
      borderWidth: size(line ? (shaded || dark ? 4 : hatched ? 2.5 : 3) :
        outline ? 2.5 : minimal || shaded || dark ? 0 : 1),
      borderRadius: size(minimal ? 7 : shaded ? 10 : dark ? 4 : 0),
      borderSkipped: outline ? (false as const) : ('start' as const),
      barPercentage: minimal ? 0.72 : outline ? 0.8 : 0.9,
      borderDash: line ? dash.map(size) : [],
      fill: area,
      pointStyle: marker,
      pointRadius: size(classic && count <= 70 ? 5 : radius),
      pointBorderColor: line && (dark || shaded) ? paper : hue,
      pointBorderWidth: size(outline || hatched ? 2.5 : classic && line ? 3 : shaded || dark ? 2 : 1),
      pointBackgroundColor: outline || hatched ? paper : scatter && shaded ? undefined : hue,
    };
  }

  function sliceStyle(labels: string[]) {
    return {
      backgroundColor: labels.map((_, i) => color(i) + (outline ? '16' : '')),
      borderColor: outline || hatched ? labels.map((_, i) => color(i)) : paper,
      borderWidth: size(outline ? 3 : hatched ? 1.5 : classic ? 2 : 3),
      borderRadius: size(shaded ? 9 : minimal ? 5 : dark ? 4 : 0),
      spacing: size(minimal ? 5 : dark || shaded ? 3 : 0),
      cutout: kind === 'pie' ? 0 : minimal ? '72%' : dark ? '64%' : shaded ? '59%' : '50%',
    };
  }

  return {
    paint, ink, seriesStyle, sliceStyle,
    font: { family: hatched ? 'Georgia, serif' : 'Arial, sans-serif', size: hatched ? 18 : 19 },
    axisColor: dark ? '#d1def5' : '#27384c',
    gridColor: dark ? '#2a3b58' : minimal || shaded ? '#e7ecf3' : '#dbe1e9',
    axisBorder: { display: classic || outline || hatched, color: classic ? '#c3c8d1' : '#64748b',
      dash: minimal || dark ? [4, 5] : hatched ? [2, 4] : [] },
    legendAbove: minimal || shaded || dark,
  };
}
