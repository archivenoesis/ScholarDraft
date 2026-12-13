import React, { useEffect, useState } from 'react';
import {
  ListTree,
  BookOpen,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Quote,
  Search,
  FileInput,
  X,
} from 'lucide-react';
import {
  CitationStyle,
  OutlineItem,
  ReadinessCheckItem,
  ReferenceItem,
} from '../types/paper';
import {
  formatReferenceEntry,
  parseBibtexEntries,
} from '../utils/academicHelpers';
import { getShortcutLabel } from '../utils/shortcuts';

interface RightSidebarProps {
  isOpen: boolean;
  activeTab: 'outline' | 'references';
  onChangeTab: (tab: 'outline' | 'references') => void;
  outline: OutlineItem[];
  readinessChecks: ReadinessCheckItem[];
  references: ReferenceItem[];
  citationStyle: CitationStyle;
  highlightedRefId?: string | null;
  onJumpToHeading: (headingText: string) => void;
  onChangeCitationStyle: (style: CitationStyle) => void;
  onAddReference: (ref: Omit<ReferenceItem, 'id'>) => void;
  onAddReferencesBatch: (refs: Omit<ReferenceItem, 'id'>[]) => void;
  onUpdateReference: (id: string, patch: Partial<ReferenceItem>) => void;
  onDeleteReference: (id: string) => void;
  onMoveReference: (id: string, direction: 'up' | 'down') => void;
  onCiteReference: (refId: string) => void;
}

export const RightSidebar: React.FC<RightSidebarProps> = ({
  isOpen,
  activeTab,
  onChangeTab,
  outline,
  readinessChecks,
  references,
  citationStyle,
  highlightedRefId,
  onJumpToHeading,
  onChangeCitationStyle,
  onAddReference,
  onAddReferencesBatch,
  onDeleteReference,
  onMoveReference,
  onCiteReference,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [showBibtex, setShowBibtex] = useState(false);
  const [bibtexInput, setBibtexInput] = useState('');

  // New reference form state
  const [authors, setAuthors] = useState('');
  const [year, setYear] = useState('2026');
  const [title, setTitle] = useState('');
  const [venue, setVenue] = useState('');
  const [details, setDetails] = useState('');
  const [refType, setRefType] = useState<ReferenceItem['type']>('journal');

  useEffect(() => {
    if (highlightedRefId) {
      const el = document.getElementById(`ref-card-${highlightedRefId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightedRefId]);

  if (!isOpen) return null;

  const passedCount = readinessChecks.filter((c) => c.passed).length;

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!authors.trim() || !title.trim()) return;
    onAddReference({
      authors: authors.trim(),
      year: year.trim() || '2026',
      title: title.trim(),
      venue: venue.trim(),
      details: details.trim(),
      type: refType,
    });
    setAuthors('');
    setTitle('');
    setVenue('');
    setDetails('');
    setShowAddForm(false);
  };

  const handleBibtexImport = () => {
    const parsed = parseBibtexEntries(bibtexInput);
    if (parsed.length > 0) {
      onAddReferencesBatch(parsed);
      setBibtexInput('');
      setShowBibtex(false);
    }
  };

  const filteredRefs = references.filter((r) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      r.authors.toLowerCase().includes(q) ||
      r.title.toLowerCase().includes(q) ||
      r.venue.toLowerCase().includes(q) ||
      r.year.includes(q)
    );
  });

  return (
    <aside className="no-print w-72 xl:w-80 bg-white border-l border-slate-200 flex flex-col shrink-0 h-full overflow-hidden z-20">
      {/* Tabs */}
      <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 p-1 gap-1 shrink-0">
        <button
          type="button"
          onClick={() => onChangeTab('outline')}
          data-tooltip="Outline & Readiness Check"
          data-shortcut={getShortcutLabel('sidebarOutline')}
          className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded text-xs font-medium transition-colors whitespace-nowrap ${
            activeTab === 'outline'
              ? 'bg-white text-blue-950 shadow-2xs border border-slate-200/80'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ListTree className="w-3.5 h-3.5" />
          <span>Outline & Check</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('references')}
          data-tooltip="References & Citations"
          data-shortcut={getShortcutLabel('sidebarReferences')}
          className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded text-xs font-medium transition-colors whitespace-nowrap ${
            activeTab === 'references'
              ? 'bg-white text-blue-950 shadow-2xs border border-slate-200/80'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>References ({references.length})</span>
        </button>
      </div>

      {/* Tab 1: Outline & Submission Readiness Checker */}
      {activeTab === 'outline' ? (
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {/* Document Section Tree */}
          <div className="p-4">
            <h3 className="font-display text-xs font-semibold text-slate-900 mb-2.5">
              Document Outline
            </h3>
            {outline.length === 0 ? (
              <p className="text-xs text-slate-500">
                Add section headings using the ribbon to build your paper outline.
              </p>
            ) : (
              <nav className="space-y-1">
                {outline.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onJumpToHeading(item.text)}
                    className={`w-full text-left px-2 py-1.5 rounded text-xs hover:bg-slate-100 transition-colors truncate block ${
                      item.level >= 3
                        ? 'pl-5 text-slate-600'
                        : 'font-medium text-slate-800'
                    }`}
                  >
                    {item.text}
                  </button>
                ))}
              </nav>
            )}
          </div>

          {/* Interactive Submission Readiness Checker */}
          <div className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-xs font-semibold text-slate-900">
                Submission Readiness
              </h3>
              <span className="text-xs font-mono-tabular text-slate-600">
                {passedCount}/{readinessChecks.length} checks
              </span>
            </div>

            <div className="space-y-2.5">
              {readinessChecks.map((check) => (
                <div
                  key={check.id}
                  className="p-2.5 rounded-md border border-slate-200 bg-slate-50/70"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      {check.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="text-xs font-medium text-slate-900 leading-snug">
                          {check.label}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                          {check.detail}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-medium shrink-0 ${
                        check.passed ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {check.statusText}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* Tab 2: Reference Manager */
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Style Switcher & Actions */}
          <div className="p-3 border-b border-slate-200 space-y-2.5 bg-slate-50/60 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-600">
                Citation Style
              </span>
              <div className="flex bg-slate-200/70 p-0.5 rounded border border-slate-200 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => onChangeCitationStyle('ieee')}
                  data-tooltip="Numeric IEEE Citation Style [1]"
                  className={`px-2 py-0.5 rounded ${
                    citationStyle === 'ieee'
                      ? 'bg-white text-blue-950 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  IEEE [1]
                </button>
                <button
                  type="button"
                  onClick={() => onChangeCitationStyle('apa')}
                  data-tooltip="Author-Year APA Citation Style"
                  className={`px-2 py-0.5 rounded ${
                    citationStyle === 'apa'
                      ? 'bg-white text-blue-950 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  APA (Year)
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setShowAddForm((v) => !v);
                  setShowBibtex(false);
                }}
                data-tooltip="Add Reference Entry"
                className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2.5 bg-blue-900 hover:bg-blue-800 text-white rounded text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" /> Add Reference
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowBibtex((v) => !v);
                  setShowAddForm(false);
                }}
                className="inline-flex items-center gap-1 py-1.5 px-2.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded text-xs font-medium"
                data-tooltip="Import BibTeX Entries"
              >
                <FileInput className="w-3.5 h-3.5" /> BibTeX
              </button>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by author, title, year..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded outline-none focus:border-blue-900"
              />
            </div>
          </div>

          {/* Add Reference Form */}
          {showAddForm && (
            <form
              onSubmit={handleAddSubmit}
              className="p-3 bg-blue-50/50 border-b border-slate-200 space-y-2 shrink-0"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">
                  New Citation Entry
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <input
                type="text"
                required
                value={authors}
                onChange={(e) => setAuthors(e.target.value)}
                placeholder="Authors (e.g., Smith, J., & Doe, A.)"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  placeholder="Year"
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded tabular-nums"
                />
                <select
                  value={refType}
                  onChange={(e) =>
                    setRefType(e.target.value as ReferenceItem['type'])
                  }
                  className="col-span-2 px-2 py-1.5 text-xs bg-white border border-slate-200 rounded"
                >
                  <option value="journal">Journal Article</option>
                  <option value="conference">Conference Paper</option>
                  <option value="book">Book / Chapter</option>
                  <option value="web">Preprint / Web</option>
                </select>
              </div>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Paper or Book Title"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
              />
              <input
                type="text"
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                placeholder="Journal / Conference Venue"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
              />
              <input
                type="text"
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Vol., No., Pages, DOI"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
              />
              <button
                type="submit"
                className="w-full py-1.5 bg-blue-900 hover:bg-blue-800 text-white rounded text-xs font-medium"
              >
                Save to Bibliography
              </button>
            </form>
          )}

          {/* BibTeX Import Drawer */}
          {showBibtex && (
            <div className="p-3 bg-slate-50 border-b border-slate-200 space-y-2 shrink-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">
                  Paste BibTeX Entries
                </span>
                <button
                  type="button"
                  onClick={() => setShowBibtex(false)}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <textarea
                rows={4}
                value={bibtexInput}
                onChange={(e) => setBibtexInput(e.target.value)}
                placeholder="@article{key, author={...}, title={...}, journal={...}, year={2025}}"
                className="w-full p-2 text-[11px] font-mono-tabular bg-white border border-slate-200 rounded resize-none"
              />
              <button
                type="button"
                onClick={handleBibtexImport}
                className="w-full py-1.5 bg-blue-900 hover:bg-blue-800 text-white rounded text-xs font-medium"
              >
                Parse & Add BibTeX
              </button>
            </div>
          )}

          {/* Reference List */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {filteredRefs.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-500">
                No matching references found.
              </div>
            ) : (
              filteredRefs.map((ref) => {
                const actualIdx = references.findIndex((r) => r.id === ref.id);
                const isHighlighted = highlightedRefId === ref.id;
                return (
                  <div
                    key={ref.id}
                    id={`ref-card-${ref.id}`}
                    className={`p-2.5 rounded-md border transition-colors ${
                      isHighlighted
                        ? 'border-blue-900 bg-blue-50/70'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="text-[11px] text-slate-800 leading-relaxed">
                      {formatReferenceEntry(ref, actualIdx, citationStyle)}
                    </div>
                    <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => onCiteReference(ref.id)}
                        data-tooltip="Insert Citation at Editor Cursor"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-900/10 hover:bg-blue-900 text-blue-950 hover:text-white text-[11px] font-medium transition-colors"
                      >
                        <Quote className="w-3 h-3" /> Cite at Cursor
                      </button>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onMoveReference(ref.id, 'up')}
                          disabled={actualIdx === 0}
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                          data-tooltip="Move Reference Up"
                          aria-label="Move Up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveReference(ref.id, 'down')}
                          disabled={actualIdx === references.length - 1}
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                          data-tooltip="Move Reference Down"
                          aria-label="Move Down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteReference(ref.id)}
                          className="p-1 text-slate-400 hover:text-red-600"
                          data-tooltip="Delete Reference"
                          aria-label="Delete Reference"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
