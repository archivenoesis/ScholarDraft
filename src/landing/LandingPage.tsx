import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  HardDrive,
  Laptop,
  Monitor,
  Terminal,
} from 'lucide-react';
import { TemplateId } from '../types/paper';
import { TEMPLATE_METADATA } from '../utils/academicHelpers';

type DetectedOS = 'windows' | 'macos' | 'linux';

interface ReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface GithubReleaseInfo {
  tag_name: string;
  published_at: string;
  html_url: string;
  assets: ReleaseAsset[];
}

interface LandingPageProps {
  onOpenEditor?: (templateId?: TemplateId) => void;
  editorHref?: string;
}

function detectVisitorOS(): DetectedOS {
  if (typeof navigator === 'undefined') return 'windows';
  const ua = `${navigator.userAgent} ${navigator.platform}`.toLowerCase();
  if (ua.includes('mac')) return 'macos';
  if (ua.includes('linux') && !ua.includes('android')) return 'linux';
  return 'windows';
}

function inferGithubRepo(): string {
  const envRepo = (import.meta.env.VITE_GITHUB_REPO as string | undefined)?.trim();
  if (envRepo && envRepo.includes('/')) return envRepo;

  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    const parts = window.location.pathname.split('/').filter(Boolean);
    if (host.endsWith('.github.io')) {
      const owner = host.replace(/\.github\.io$/, '');
      const repo = parts[0] || `${owner}.github.io`;
      return `${owner}/${repo}`;
    }
  }
  return 'archivenoesis/ScholarDraft';
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenEditor,
  editorHref = './editor/',
}) => {
  const [visitorOS] = useState<DetectedOS>(() => detectVisitorOS());
  const [previewTemplate, setPreviewTemplate] = useState<TemplateId>('ieee');
  const [previewTab, setPreviewTab] = useState<'paper' | 'storage'>('paper');
  const [repoSlug, setRepoSlug] = useState<string>(() => inferGithubRepo());
  const [release, setRelease] = useState<GithubReleaseInfo | null>(null);
  const [releaseStatus, setReleaseStatus] = useState<
    'idle' | 'loading' | 'loaded' | 'none'
  >('idle');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  useEffect(() => {
    const cleanRepo = repoSlug.trim();
    if (!cleanRepo || !cleanRepo.includes('/')) {
      setRelease(null);
      setReleaseStatus('none');
      return;
    }

    let cancelled = false;
    setReleaseStatus('loading');
    fetch(`https://api.github.com/repos/${cleanRepo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    })
      .then(async (res) => {
        if (res.ok) return res.json();
        const listRes = await fetch(
          `https://api.github.com/repos/${cleanRepo}/releases?per_page=1`,
          { headers: { Accept: 'application/vnd.github+json' } }
        );
        if (!listRes.ok) return null;
        const arr = await listRes.json();
        return Array.isArray(arr) && arr[0] ? arr[0] : null;
      })
      .then((data) => {
        if (cancelled) return;
        if (data && data.tag_name && Array.isArray(data.assets)) {
          setRelease(data as GithubReleaseInfo);
          setReleaseStatus('loaded');
        } else {
          setRelease(null);
          setReleaseStatus('none');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRelease(null);
          setReleaseStatus('none');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [repoSlug]);

  const resolvedAssets = useMemo(() => {
    const assets = release?.assets || [];
    const findAsset = (pred: (name: string) => boolean) =>
      assets.find((a) => pred(a.name.toLowerCase()));

    return {
      winInstaller: findAsset(
        (n) => n.endsWith('.exe') && !n.includes('portable')
      ),
      winPortable: findAsset((n) => n.endsWith('.exe') && n.includes('portable')),
      macDmgArm: findAsset((n) => n.endsWith('.dmg') && n.includes('arm64')),
      macDmgIntel: findAsset(
        (n) => n.endsWith('.dmg') && !n.includes('arm64')
      ),
      macZip: findAsset(
        (n) => n.endsWith('.zip') && (n.includes('mac') || n.includes('darwin'))
      ),
      linuxAppImage: findAsset((n) => n.endsWith('.appimage')),
      linuxDeb: findAsset((n) => n.endsWith('.deb')),
      linuxTarGz: findAsset((n) => n.endsWith('.tar.gz')),
    };
  }, [release]);

  const releasesBaseUrl = repoSlug.trim()
    ? `https://github.com/${repoSlug.trim()}/releases/latest`
    : '#guide';

  const primaryDownload = useMemo(() => {
    if (visitorOS === 'macos') {
      const asset = resolvedAssets.macDmgArm || resolvedAssets.macDmgIntel;
      return {
        label: 'Download for macOS (.dmg)',
        sub: asset
          ? `${asset.name} · ${formatBytes(asset.size)}`
          : 'Universal DMG · Apple Silicon & Intel',
        url: asset?.browser_download_url || releasesBaseUrl,
      };
    }
    if (visitorOS === 'linux') {
      const asset = resolvedAssets.linuxAppImage || resolvedAssets.linuxDeb;
      return {
        label: 'Download for Linux (.AppImage)',
        sub: asset
          ? `${asset.name} · ${formatBytes(asset.size)}`
          : 'x64 AppImage & .deb packages',
        url: asset?.browser_download_url || releasesBaseUrl,
      };
    }
    const asset = resolvedAssets.winInstaller || resolvedAssets.winPortable;
    return {
      label: 'Download for Windows (.exe)',
      sub: asset
        ? `${asset.name} · ${formatBytes(asset.size)}`
        : 'Windows 10 & 11 x64 Installer & Portable',
      url: asset?.browser_download_url || releasesBaseUrl,
    };
  }, [visitorOS, resolvedAssets, releasesBaseUrl]);

  const handleLaunchEditor = (tpl?: TemplateId) => {
    if (onOpenEditor) {
      onOpenEditor(tpl);
      return;
    }
    const target = tpl ? `${editorHref}?template=${tpl}` : editorHref;
    window.location.href = target;
  };

  const copyText = (id: string, txt: string) => {
    navigator.clipboard?.writeText(txt);
    setCopiedCmd(id);
    setTimeout(() => setCopiedCmd(null), 1600);
  };

  const activeMeta = TEMPLATE_METADATA[previewTemplate];

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-slate-900 overflow-y-auto">
      {/* 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-[#FAFAFA]/95 backdrop-blur-sm border-b border-slate-200/80">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display font-bold text-lg tracking-tight text-slate-950 whitespace-nowrap shrink-0"
          >
            ScholarDraft
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#overview"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Overview
            </a>
            <a
              href="#preview"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Preview
            </a>
            <a
              href="#downloads"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Downloads
            </a>
            <a
              href="#guide"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Release Guide
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => handleLaunchEditor()}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {onOpenEditor ? 'Back to Editor' : 'Launch Editor'}
            </button>
          </div>
        </div>
      </header>

      {/* 1. Hero Section */}
      <section id="top" className="max-w-[1200px] mx-auto px-6 pt-14 pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="text-xs font-medium text-slate-500 flex flex-wrap items-center gap-2">
              <span>Desktop &amp; Web Manuscript Studio</span>
              <span aria-hidden="true">·</span>
              <span>Windows, macOS &amp; Linux</span>
              {release?.tag_name && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-blue-900 font-semibold">
                    {release.tag_name}
                  </span>
                </>
              )}
            </div>

            <h1
              className="font-display font-bold text-slate-950 tracking-tight leading-[1.08]"
              style={{
                fontSize: 'clamp(2.25rem, 3.8vw, 3.45rem)',
                textWrap: 'balance',
              }}
            >
              Write publication-ready research papers with direct device storage.
            </h1>

            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Format directly on true A4 and Letter sheets for IEEE, IMRaD, APA
              7th, and Systematic Reviews. Install the desktop app to save papers,
              Word documents, and PDFs straight to your hard drive without browser
              limits.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href={primaryDownload.url}
                target={primaryDownload.url.startsWith('http') ? '_blank' : undefined}
                rel="noreferrer"
                className="inline-flex items-center gap-2.5 px-5 py-3 rounded-lg text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>{primaryDownload.label}</span>
              </a>

              <button
                type="button"
                onClick={() => handleLaunchEditor()}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:border-slate-400 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <span>{onOpenEditor ? 'Return to Workspace' : 'Try Web Preview'}</span>
                <ArrowRight className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{primaryDownload.sub}</span>
              <span aria-hidden="true">·</span>
              <a
                href="#downloads"
                className="text-blue-900 hover:underline font-medium"
              >
                All platforms (.exe, .dmg, .AppImage, .deb)
              </a>
            </div>
          </div>

          {/* Right Hero Focal Visual: Crisp Desktop App & Paper Frame */}
          <div className="lg:col-span-6">
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              {/* Simulated Desktop Title Bar */}
              <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
                <span className="font-medium text-slate-800 truncate">
                  IEEE_Conf_Track (VANCE, Elena).scholardraft.json
                </span>
                <span className="font-mono-tabular text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                  ~/Documents/ScholarDraft
                </span>
              </div>

              {/* Miniature WYSIWYG Paper Sheet */}
              <div className="p-6 bg-slate-100/70">
                <div
                  className="bg-white border border-slate-200 shadow-xs p-6 mx-auto max-w-[460px] text-slate-900"
                  style={{
                    fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
                  }}
                >
                  <div className="text-center text-[15px] leading-snug font-normal mb-1.5">
                    Adaptive Edge-Cloud Task Offloading for Low-Latency Digital Twins
                  </div>
                  <div className="text-center text-[10px] text-slate-700 mb-3">
                    Elena M. Vance<sup>1,a*</sup>, Kenji Takahashi<sup>2,b</sup>
                  </div>
                  <div className="grid grid-cols-2 gap-4 text-[8.5px] leading-[1.35] text-justify border-t border-slate-100 pt-3">
                    <div className="space-y-1.5">
                      <p className="indent-2 font-bold">
                        <span className="italic">Abstract—</span>We formulate
                        multi-tier task offloading as a topology-aware MDP
                        minimizing latency across edge gateways.
                      </p>
                      <p className="indent-2 italic">
                        <span className="font-bold">Keywords—</span>IIoT, Digital
                        Twin, MEC, GAT-PPO
                      </p>
                      <div className="text-center uppercase tracking-wide pt-1 text-[8px]">
                        I. INTRODUCTION
                      </div>
                      <p className="indent-2 text-slate-700">
                        Industrial IoT deployments depend on bounded telemetry
                        synchronization below 30 ms deadlines [1].
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-center uppercase tracking-wide text-[8px]">
                        TABLE I · LATENCY
                      </div>
                      <table className="w-full border-t border-b border-slate-900 text-[7.5px] font-mono-tabular">
                        <thead>
                          <tr className="border-b border-slate-400">
                            <th className="text-left py-0.5">Method</th>
                            <th className="text-right py-0.5">ms</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td>Cloud-Only</td>
                            <td className="text-right">76.8</td>
                          </tr>
                          <tr>
                            <td>DQN</td>
                            <td className="text-right">43.6</td>
                          </tr>
                          <tr className="font-bold bg-blue-50/70">
                            <td>GAT-PPO</td>
                            <td className="text-right">24.1</td>
                          </tr>
                        </tbody>
                      </table>
                      <div className="flex items-center justify-between pt-1 text-[8.5px] italic text-slate-800">
                        <span className="mx-auto">J(π) = E[Σ γᵗ Lᵢ(t)]</span>
                        <span className="not-italic">(1)</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Interactive Template & Storage Preview Section */}
      <section
        id="preview"
        className="border-t border-b border-slate-200 bg-white py-16"
      >
        <div className="max-w-[1200px] mx-auto px-6 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="font-display font-bold text-2xl sm:text-3xl tracking-tight text-slate-950">
                Interactive Manuscript Preview
              </h2>
              <p className="text-sm text-slate-600 mt-1.5 max-w-2xl">
                Switch between all four built-in academic standards or inspect how
                the desktop app stores papers directly on your device.
              </p>
            </div>

            {/* Interactive Segmented Tab Control */}
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
              <button
                type="button"
                onClick={() => setPreviewTab('paper')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  previewTab === 'paper'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Template Layouts
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('storage')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  previewTab === 'storage'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Device Storage Power
              </button>
            </div>
          </div>

          {previewTab === 'paper' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Template Selector List */}
              <div className="lg:col-span-4 space-y-2.5">
                {(Object.keys(TEMPLATE_METADATA) as TemplateId[]).map((id) => {
                  const meta = TEMPLATE_METADATA[id];
                  const active = previewTemplate === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPreviewTemplate(id)}
                      className={`w-full text-left p-4 rounded-lg border transition-colors ${
                        active
                          ? 'bg-blue-50/60 border-blue-900/40'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="text-sm font-semibold text-slate-950">
                        {meta.name}
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        {meta.description}
                      </p>
                      <div className="text-[11px] text-slate-500 mt-2 flex items-center gap-2">
                        <span>{meta.defaultPaperSize.toUpperCase()}</span>
                        <span aria-hidden="true">·</span>
                        <span>{meta.twoColumn ? 'Two-Column' : 'Single-Column'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{meta.defaultCitationStyle.toUpperCase()} Citations</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Live Preview Canvas */}
              <div className="lg:col-span-8 bg-slate-100 border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200/80 mb-5">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      {activeMeta.name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Exact WYSIWYG margins, auto-numbered tables &amp; .docx parity
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleLaunchEditor(previewTemplate)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 whitespace-nowrap"
                  >
                    <span>Open {activeMeta.shortName} in Editor</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div
                  className="bg-white border border-slate-200 shadow-xs p-7 sm:p-9 mx-auto w-full max-w-[600px] min-h-[340px] text-slate-950"
                  style={{
                    fontFamily:
                      previewTemplate === 'slr'
                        ? 'Georgia, "Source Serif 4", serif'
                        : '"Times New Roman", "Source Serif 4", Georgia, serif',
                  }}
                >
                  {previewTemplate === 'ieee' && (
                    <div>
                      <div className="text-center text-lg leading-tight mb-1">
                        Paper Title
                      </div>
                      <div className="text-center text-[11px] text-slate-700 mb-4">
                        First Author<sup>1,a*</sup>, Second Author<sup>2,b</sup>
                      </div>
                      <div className="grid grid-cols-2 gap-5 text-[10.5px] leading-[1.35] text-justify">
                        <div className="space-y-2">
                          <p className="indent-3 font-bold">
                            <span className="italic">Abstract—</span>Replace this text
                            with your 150–250 word abstract summarizing your problem,
                            methodology, results, and conclusion.
                          </p>
                          <p className="indent-3 italic">
                            <span className="font-bold">Keywords—</span>component,
                            formatting, styling, insert (key words)
                          </p>
                          <div className="text-center text-[10px] tracking-wide pt-1">
                            I. INTRODUCTION
                          </div>
                          <p className="text-slate-800">
                            All IEEE margins, two-column widths, line spacing, and
                            bracket citations [1] are configured automatically.
                          </p>
                        </div>
                        <div className="space-y-2">
                          <div className="text-center text-[10px] tracking-wide">
                            II. METHODOLOGY
                          </div>
                          <div className="italic text-[10px]">
                            A. Equations &amp; Tables
                          </div>
                          <div className="flex items-center justify-between py-1 text-[11px]">
                            <span className="mx-auto italic">a + b = c</span>
                            <span>(1)</span>
                          </div>
                          <div className="text-center text-[9px] pt-1">
                            TABLE I · TABLE TYPES STYLE
                          </div>
                          <div className="border border-slate-400 text-[9px]">
                            <div className="grid grid-cols-3 bg-slate-100 border-b border-slate-400 font-bold text-center py-0.5">
                              <span>Head</span>
                              <span>Col 1</span>
                              <span>Col 2</span>
                            </div>
                            <div className="grid grid-cols-3 text-center py-0.5 text-slate-500">
                              <span>copy</span>
                              <span>—</span>
                              <span>—</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {previewTemplate === 'imrad' && (
                    <div className="space-y-2.5 text-[11.5px] leading-relaxed text-justify">
                      <div className="text-base font-bold text-slate-950">
                        Empirical Research Study Title
                      </div>
                      <div className="text-[10.5px] text-slate-600 italic">
                        1 Department, Institution, City, Country
                      </div>
                      <div className="border-t border-b border-slate-300 py-2 text-[10.5px] space-y-1">
                        <div className="font-bold uppercase tracking-wide text-[10px]">
                          Structured Abstract
                        </div>
                        <p>
                          <strong className="italic">Background:</strong> State study
                          context and objective.
                        </p>
                        <p>
                          <strong className="italic">Methods:</strong> Describe design,
                          sample size, and statistical procedures.
                        </p>
                        <p>
                          <strong className="italic">Results:</strong> Report primary
                          quantitative outcomes.
                        </p>
                      </div>
                      <div className="font-bold text-xs border-b border-slate-200 pb-0.5">
                        1. Introduction
                      </div>
                      <p className="text-slate-700 text-[11px]">
                        Single-column empirical layout with 1.5 line spacing and decimal
                        headings ready for Word (.docx) export.
                      </p>
                    </div>
                  )}

                  {previewTemplate === 'apa' && (
                    <div className="space-y-2.5 text-[11.5px] leading-[1.7] text-left">
                      <div className="flex justify-between text-[10px] text-slate-700 mb-3">
                        <span>SHORTENED TITLE IN ALL CAPS</span>
                        <span className="tabular-nums">1</span>
                      </div>
                      <div className="text-center font-bold">
                        Full Title of the Manuscript in Title Case
                      </div>
                      <div className="text-center text-[10.5px] text-slate-700">
                        Author First M. Last · University Name
                      </div>
                      <div className="text-center font-bold pt-2">Abstract</div>
                      <p className="text-[11px] text-slate-800">
                        Single unindented paragraph summarizing purpose, participants,
                        and key outcomes in 12pt double-spaced typography.
                      </p>
                      <div className="pl-[0.5in] text-[11px]">
                        <span className="italic font-bold">Keywords:</span>{' '}
                        manuscript, APA 7th, academic writing
                      </div>
                    </div>
                  )}

                  {previewTemplate === 'slr' && (
                    <div className="space-y-2.5 text-[11px] leading-relaxed text-justify">
                      <div className="text-base font-bold text-slate-950">
                        Systematic Literature Review Title
                      </div>
                      <div className="border-t border-b border-slate-300 py-2 text-[10.5px]">
                        <span className="font-bold italic">Abstract—</span>Summarize
                        review scope, PRISMA 2020 search protocol, databases queried, and
                        thematic taxonomy.
                      </div>
                      <div className="font-bold text-blue-950 border-b border-slate-200 pb-0.5">
                        4. Literature Gap Matrix
                      </div>
                      <table className="w-full border border-slate-300 text-[9.5px]">
                        <thead>
                          <tr className="bg-slate-100 border-b border-slate-300">
                            <th className="text-left p-1">Study</th>
                            <th className="text-center p-1">Criterion 1</th>
                            <th className="text-center p-1">Criterion 2</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="border-b border-slate-200">
                            <td className="p-1">Baseline [1]</td>
                            <td className="text-center text-slate-400">✗</td>
                            <td className="text-center text-emerald-700 font-bold">✓</td>
                          </tr>
                          <tr className="bg-blue-50/70 font-bold">
                            <td className="p-1">Proposed</td>
                            <td className="text-center text-emerald-700">✓</td>
                            <td className="text-center text-emerald-700">✓</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* Desktop Storage Comparison View */
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="p-6 rounded-xl border border-blue-900/30 bg-blue-50/30 space-y-4">
                <div className="flex items-center gap-2.5 text-sm font-bold text-blue-950">
                  <HardDrive className="w-4 h-4 text-blue-900" />
                  <span>Desktop App (Windows · macOS · Linux)</span>
                </div>
                <ul className="space-y-2.5 text-sm text-slate-700">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                    <span>
                      Press <strong>Ctrl+S / Cmd+S</strong> to save directly back to
                      your local file path without re-downloading.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                    <span>
                      Dedicated{' '}
                      <span className="font-mono-tabular text-xs">
                        Documents/ScholarDraft
                      </span>{' '}
                      folder on your hard drive with OS file associations for{' '}
                      <span className="font-mono-tabular text-xs">
                        .scholardraft.json
                      </span>
                      .
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                    <span>
                      Native OS save dialogs for editable Word (
                      <span className="font-mono-tabular text-xs">.docx</span>) and
                      exact vector PDF export.
                    </span>
                  </li>
                </ul>
              </div>

              <div className="p-6 rounded-xl border border-slate-200 bg-white space-y-4">
                <div className="flex items-center gap-2.5 text-sm font-bold text-slate-900">
                  <FolderOpen className="w-4 h-4 text-slate-600" />
                  <span>Browser Edition (GitHub Pages)</span>
                </div>
                <ul className="space-y-2.5 text-sm text-slate-600">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                    <span>
                      Zero installation required — try all templates and export{' '}
                      <span className="font-mono-tabular text-xs">.docx</span> or PDF
                      immediately.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                    <span>
                      Auto-saves drafts inside browser storage and exports portable
                      project files you can reopen in the desktop app.
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 3. Core Capabilities Overview (#overview) */}
      <section id="overview" className="max-w-[1200px] mx-auto px-6 py-16 space-y-8">
        <div className="max-w-2xl">
          <h2 className="font-display font-bold text-2xl sm:text-3xl tracking-tight text-slate-950">
            Built for academic workflows, offline or online
          </h2>
          <p className="text-sm text-slate-600 mt-1.5">
            Every layout rule, citation format, and export routine matches what
            journals and conferences expect.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 p-6 rounded-xl border border-slate-200 bg-white space-y-2.5">
            <div className="text-xs font-semibold text-blue-900">
              01. Direct Device Filesystem Access
            </div>
            <h3 className="text-lg font-bold text-slate-950">
              Save, reopen, and edit real files on your drive
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
              Instead of living solely inside browser cache, the desktop release
              reads and writes directly to your computer&apos;s storage. Double-click
              a <span className="font-mono-tabular text-xs">.scholardraft.json</span>{' '}
              manuscript to open it, hit Save to overwrite in place, or write clean{' '}
              <span className="font-mono-tabular text-xs">.docx</span> and{' '}
              <span className="font-mono-tabular text-xs">.pdf</span> outputs straight
              to your project folder.
            </p>
          </div>

          <div className="p-6 rounded-xl border border-slate-200 bg-white space-y-2.5">
            <div className="text-xs font-semibold text-blue-900">
              02. Word &amp; Docs Parity
            </div>
            <h3 className="text-lg font-bold text-slate-950">
              Editable .docx export
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Exports two-column IEEE layouts, flush-right equation numbers, black
              headings, author emails, and non-splitting tables ready for co-authors
              in Microsoft Word or Google Docs.
            </p>
          </div>

          <div className="p-6 rounded-xl border border-slate-200 bg-white space-y-2.5">
            <div className="text-xs font-semibold text-blue-900">
              03. KaTeX &amp; Figures
            </div>
            <h3 className="text-lg font-bold text-slate-950">
              Auto-numbered math &amp; media
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Insert inline and display KaTeX equations with automatic numbering,
              drag-and-drop figures, and switch between Booktabs, Gap Matrix, and
              Full-Grid tables.
            </p>
          </div>

          <div className="md:col-span-2 p-6 rounded-xl border border-slate-200 bg-white space-y-2.5">
            <div className="text-xs font-semibold text-blue-900">
              04. Submission Readiness &amp; Citations
            </div>
            <h3 className="text-lg font-bold text-slate-950">
              Live outline, BibTeX import, and pre-submission checks
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
              Paste BibTeX entries or add references manually to sync IEEE{' '}
              <span className="font-mono-tabular text-xs">[1]</span> and APA{' '}
              <span className="font-mono-tabular text-xs">(Author, Year)</span>{' '}
              citations automatically while checking abstract length, caption
              placement, and undefined acronyms.
            </p>
          </div>
        </div>
      </section>

      {/* 4. Multi-Platform Downloads (#downloads) */}
      <section
        id="downloads"
        className="border-t border-slate-200 bg-white py-16"
      >
        <div className="max-w-[1200px] mx-auto px-6 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-display font-bold text-2xl sm:text-3xl tracking-tight text-slate-950">
                Download ScholarDraft Desktop
              </h2>
              <div className="text-xs text-slate-500 mt-1.5 flex flex-wrap items-center gap-2">
                {releaseStatus === 'loaded' && release ? (
                  <>
                    <span>Latest Release: {release.tag_name}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Published{' '}
                      {new Date(release.published_at).toLocaleDateString()}
                    </span>
                  </>
                ) : releaseStatus === 'loading' ? (
                  <span>Checking latest GitHub Release...</span>
                ) : (
                  <span>
                    Builds automatically via GitHub Actions for Windows, macOS &amp;
                    Linux
                  </span>
                )}
              </div>
            </div>

            {repoSlug.trim() && (
              <a
                href={`https://github.com/${repoSlug.trim()}/releases`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-900 hover:underline whitespace-nowrap"
              >
                <span>View all GitHub Releases</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Windows Card */}
            <div
              className={`p-6 rounded-xl border bg-white flex flex-col justify-between space-y-5 ${
                visitorOS === 'windows'
                  ? 'border-blue-900/50 ring-1 ring-blue-900/20'
                  : 'border-slate-200'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Monitor className="w-5 h-5 text-blue-900" />
                  <span className="text-[11px] font-medium text-slate-500">
                    Windows 10 / 11 · x64
                  </span>
                </div>
                <h3 className="text-lg font-bold text-slate-950">Windows</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Includes desktop shortcut, Start Menu entry, and direct{' '}
                  <span className="font-mono-tabular">.scholardraft.json</span> file
                  association.
                </p>
              </div>
              <div className="space-y-2">
                <a
                  href={
                    resolvedAssets.winInstaller?.browser_download_url ||
                    releasesBaseUrl
                  }
                  target={releasesBaseUrl.startsWith('http') ? '_blank' : undefined}
                  rel="noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Installer (.exe)</span>
                </a>
                <a
                  href={
                    resolvedAssets.winPortable?.browser_download_url ||
                    releasesBaseUrl
                  }
                  target={releasesBaseUrl.startsWith('http') ? '_blank' : undefined}
                  rel="noreferrer"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
                >
                  <span>Portable Executable (.exe)</span>
                </a>
              </div>
            </div>

            {/* macOS Card */}
            <div
              className={`p-6 rounded-xl border bg-white flex flex-col justify-between space-y-5 ${
                visitorOS === 'macos'
                  ? 'border-blue-900/50 ring-1 ring-blue-900/20'
                  : 'border-slate-200'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Laptop className="w-5 h-5 text-blue-900" />
                  <span className="text-[11px] font-medium text-slate-500">
                    macOS 12+ · Apple Silicon &amp; Intel
                  </span>
                </div>
                <h3 className="text-lg font-bold text-slate-950">macOS</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Native builds for both M-series (arm64) and Intel (x64) Macs with
                  Finder integration.
                </p>
              </div>
              <div className="space-y-2">
                <a
                  href={
                    resolvedAssets.macDmgArm?.browser_download_url ||
                    resolvedAssets.macDmgIntel?.browser_download_url ||
                    releasesBaseUrl
                  }
                  target={releasesBaseUrl.startsWith('http') ? '_blank' : undefined}
                  rel="noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Apple Silicon (.dmg)</span>
                </a>
                <a
                  href={
                    resolvedAssets.macDmgIntel?.browser_download_url ||
                    resolvedAssets.macZip?.browser_download_url ||
                    releasesBaseUrl
                  }
                  target={releasesBaseUrl.startsWith('http') ? '_blank' : undefined}
                  rel="noreferrer"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
                >
                  <span>Intel x64 (.dmg)</span>
                </a>
              </div>
            </div>

            {/* Linux Card */}
            <div
              className={`p-6 rounded-xl border bg-white flex flex-col justify-between space-y-5 ${
                visitorOS === 'linux'
                  ? 'border-blue-900/50 ring-1 ring-blue-900/20'
                  : 'border-slate-200'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Terminal className="w-5 h-5 text-blue-900" />
                  <span className="text-[11px] font-medium text-slate-500">
                    Ubuntu, Debian, Fedora, Arch · x64
                  </span>
                </div>
                <h3 className="text-lg font-bold text-slate-950">Linux</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Universal AppImage (runs on any distro without root) plus native
                  Debian/Ubuntu package.
                </p>
              </div>
              <div className="space-y-2">
                <a
                  href={
                    resolvedAssets.linuxAppImage?.browser_download_url ||
                    releasesBaseUrl
                  }
                  target={releasesBaseUrl.startsWith('http') ? '_blank' : undefined}
                  rel="noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download AppImage</span>
                </a>
                <a
                  href={
                    resolvedAssets.linuxDeb?.browser_download_url ||
                    releasesBaseUrl
                  }
                  target={releasesBaseUrl.startsWith('http') ? '_blank' : undefined}
                  rel="noreferrer"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
                >
                  <span>Debian / Ubuntu (.deb)</span>
                </a>
              </div>
            </div>
          </div>

          {/* Fast VS Code + GitHub Actions Release Guide */}
          <div
            id="guide"
            className="mt-8 p-6 rounded-xl border border-slate-200 bg-slate-50/70 space-y-4"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-950">
                  Fastest GitHub Release &amp; Pages Workflow (VS Code)
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Push a version tag from VS Code — GitHub Actions builds Windows,
                  macOS, and Linux installers in the cloud and attaches them to
                  GitHub Releases automatically.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                  GitHub Repo:
                </label>
                <input
                  type="text"
                  value={repoSlug}
                  onChange={(e) => setRepoSlug(e.target.value)}
                  placeholder="username/scholardraft"
                  className="px-2.5 py-1 text-xs font-mono-tabular bg-white border border-slate-300 rounded-md w-48 outline-none focus:border-blue-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-lg bg-white border border-slate-200 space-y-2">
                <div className="font-semibold text-slate-900">
                  1. Enable GitHub Pages &amp; Permissions
                </div>
                <p className="text-slate-600 leading-relaxed">
                  In your GitHub repo: <strong>Settings → Pages → Source</strong>{' '}
                  choose <strong>GitHub Actions</strong>. Under{' '}
                  <strong>Settings → Actions → General</strong>, allow{' '}
                  <em>Read and write permissions</em>.
                </p>
              </div>

              <div className="p-4 rounded-lg bg-white border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">
                    2. Release All 3 OS Installers
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        'tag',
                        'git tag v1.0.0\ngit push origin v1.0.0'
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] text-blue-900 hover:underline"
                  >
                    {copiedCmd === 'tag' ? (
                      <>
                        <Check className="w-3 h-3" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" /> Copy
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-2.5 rounded bg-slate-900 text-slate-100 font-mono-tabular text-[11px] overflow-x-auto">
{`git tag v1.0.0
git push origin v1.0.0`}
                </pre>
              </div>

              <div className="p-4 rounded-lg bg-white border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">
                    3. Or Run Locally in VS Code
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      copyText('local', 'npm install\nnpm run desktop:dev')
                    }
                    className="inline-flex items-center gap-1 text-[11px] text-blue-900 hover:underline"
                  >
                    {copiedCmd === 'local' ? (
                      <>
                        <Check className="w-3 h-3" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" /> Copy
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-2.5 rounded bg-slate-900 text-slate-100 font-mono-tabular text-[11px] overflow-x-auto">
{`npm install
npm run desktop:dev`}
                </pre>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-[#FAFAFA] py-8">
        <div className="max-w-[1200px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-900" />
            <span className="font-display font-bold text-slate-900">
              ScholarDraft
            </span>
            <span aria-hidden="true">·</span>
            <span>Academic Research Paper Studio</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#overview" className="hover:text-slate-900">
              Overview
            </a>
            <a href="#preview" className="hover:text-slate-900">
              Preview
            </a>
            <a href="#downloads" className="hover:text-slate-900">
              Downloads
            </a>
            <button
              type="button"
              onClick={() => handleLaunchEditor()}
              className="text-blue-900 font-medium hover:underline"
            >
              Open Web Editor
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
