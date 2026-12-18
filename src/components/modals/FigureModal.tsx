import { assetLabel } from '../../utils/crossReferences';
import React, { useEffect, useRef, useState } from 'react';
import { Upload, X, Info, Image as ImageIcon } from 'lucide-react';
import { FigureWidthMode, TemplateId } from '../../types/paper';
import { getShortcutLabel } from '../../utils/shortcuts';

interface FigureModalProps {
  isOpen: boolean;
  templateId: TemplateId;
  nextFigureNumber: number;
  initialData?: {
    src: string;
    caption: string;
    widthMode: FigureWidthMode;
    alt: string;
  };
  isEditing?: boolean;
  onClose: () => void;
  onConfirm: (data: {
    src: string;
    caption: string;
    widthMode: FigureWidthMode;
    alt: string;
  }) => void;
}

export const FigureModal: React.FC<FigureModalProps> = ({
  isOpen,
  templateId,
  nextFigureNumber,
  initialData,
  isEditing = false,
  onClose,
  onConfirm,
}) => {
  const [src, setSrc] = useState(initialData?.src || '');
  const [caption, setCaption] = useState(initialData?.caption || '');
  const [widthMode, setWidthMode] = useState<FigureWidthMode>(
    initialData?.widthMode || '100%'
  );
  const [alt, setAlt] = useState(initialData?.alt || 'Research figure');
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setSrc(initialData?.src || '');
      setCaption(initialData?.caption || '');
      setWidthMode(initialData?.widthMode || '100%');
      setAlt(initialData?.alt || 'Research figure');
      setError('');
    }
  }, [isOpen, initialData]);

  if (!isOpen) return null;


  async function importPanels(files:FileList|null){
    if(!files?.length)return;
    if(files.length===1)return handleFile(files[0]);
    if(files.length>12)return setError('Select up to 12 panels.');
    const urls=Array.from(files,file=>URL.createObjectURL(file));
    try{
      const images=await Promise.all(urls.map(async url=>{
        const img=new Image();img.src=url;await img.decode();return img;
      }));
      const canvas=document.createElement('canvas');
      const cols=images.length===3||images.length>4?3:2;
      canvas.width=2400;
      const w=canvas.width/cols,h=Math.round(w*.75);
      canvas.height=Math.ceil(images.length/cols)*(h+80);
      const ctx=canvas.getContext('2d')!;
      ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.fillStyle='#111';ctx.font='56px "Times New Roman"';ctx.textAlign='center';
      images.forEach((img,i)=>{
        const x=(i%cols+.5)*w,y=Math.floor(i/cols)*(h+80);
        const ratio=Math.min((w-32)/img.naturalWidth,h/img.naturalHeight);
        const width=ratio*img.naturalWidth,height=ratio*img.naturalHeight;
        ctx.drawImage(img,x-width/2,y+(h-height)/2,width,height);
        ctx.fillText('('+String.fromCharCode(97+i)+')',x,y+h+55);
      });
      setSrc(canvas.toDataURL());setError('');
      setAlt(Array.from(files,(file,i)=>'('+String.fromCharCode(97+i)+') '+file.name).join(', '));
    }catch{setError('Could not read the selected panels. Check the images and try again.')}
    finally{urls.forEach(url=>URL.revokeObjectURL(url))}
  }
  const handleFile = (file: File) => {
    const valid = ['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp'];
    if (!valid.includes(file.type)) {
      setError('Unsupported file format. Please upload PNG, JPG, SVG, or WebP.');
      return;
    }
    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSrc(reader.result);
        if (!alt || alt === 'Research figure') {
          setAlt(file.name.replace(/\.[^.]+$/, ''));
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!src) {
      setError('Please upload an image file before inserting the figure.');
      return;
    }
    onConfirm({
      src,
      caption: caption.trim(),
      widthMode,
      alt: alt.trim() || 'Academic figure',
    });
    onClose();
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-[1px] p-4">
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            {isEditing ? 'Edit Academic Figure' : 'Import Academic Figure'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            data-tooltip="Close"
            data-shortcut={getShortcutLabel('escape')}
            aria-label="Close"
            className="text-slate-400 hover:text-slate-700 p-1 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-xs text-slate-600">Select multiple images together to combine labeled panels (a), (b), … under one caption. Panels are saved as one image.</p>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void importPanels(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-md p-4 text-center cursor-pointer transition-colors ${
              isDragging
                ? 'border-blue-900 bg-blue-50/70'
                : 'border-slate-300 hover:border-blue-900/60 bg-slate-50/60'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file" multiple
              accept="image/png,image/jpeg,image/svg+xml,image/webp"
              onChange={(e) => {
                void importPanels(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            {src ? (
              <div className="space-y-2">
                <img
                  src={src}
                  alt={alt}
                  referrerPolicy="no-referrer"
                  className="max-h-40 mx-auto object-contain border border-slate-200 bg-white p-1"
                />
                <div className="text-xs text-blue-900 font-medium">
                  Click or drop another image to replace
                </div>
              </div>
            ) : (
              <div className="py-4 space-y-1.5">
                <Upload className="w-7 h-7 mx-auto text-slate-400" />
                <div className="text-xs font-medium text-slate-700">
                  Click to upload or drag & drop a chart / diagram
                </div>
                <div className="text-[11px] text-slate-500">
                  Supports PNG, JPG, SVG, or WebP (stored locally)
                </div>
              </div>
            )}
          </div>

          {/* Width Selector */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Column Layout Width
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: '50%', label: '50% Column' },
                  { id: '100%', label: '100% Column' },
                  { id: 'full', label: 'Full Page Span' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setWidthMode(opt.id)}
                  className={`py-2 px-3 rounded border text-xs font-medium transition-colors ${
                    widthMode === opt.id
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Caption Builder */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Figure Caption (placed below image in 8pt Times New Roman)
            </label>
            <div className="border border-slate-200 rounded-md overflow-hidden focus-within:ring-2 focus-within:ring-blue-900/20 focus-within:border-blue-900">
              <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-xs text-slate-700 font-serif">
                <span className="font-bold">{assetLabel('academicFigure', nextFigureNumber, templateId)}.</span>{' '}
                <span className="text-slate-500">
                  {caption || 'Caption text preview...'}
                </span>
              </div>
              <textarea
                rows={2}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Describe the axes, units, or key architectural insight..."
                className="w-full px-3 py-2 text-xs outline-none resize-none"
              />
            </div>
          </div>

          {/* Built-in Reminder */}
          <div className="flex items-start gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-600">
            <Info className="w-4 h-4 text-blue-900 shrink-0 mt-0.5" />
            <span>
              Tip: Ensure chart axes use full words with units in parentheses,
              e.g., <span className="font-medium text-slate-800">Time (s)</span>.
            </span>
          </div>

          {error && (
            <div className="text-xs text-red-600 font-medium">{error}</div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded border border-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              {isEditing ? 'Update Figure' : 'Insert Figure'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
