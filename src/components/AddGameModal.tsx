import React, { useState } from 'react';
import { Code2, Upload, X } from 'lucide-react';
import { GAME_CATEGORIES, type ImportedGameRecord } from '../types/hub';
import { uploadFileChunked, uploadWithProgress } from '../lib/api';

interface AddGameModalProps {
  onClose: () => void;
  onAdded: (game: ImportedGameRecord) => void;
}

const ACCENTS = ['#E11D48', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6', '#EC4899'];

export const AddGameModal: React.FC<AddGameModalProps> = ({ onClose, onAdded }) => {
  const [mode, setMode] = useState<'upload' | 'paste'>('upload');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>('Arcade Games');
  const [description, setDescription] = useState('');
  const [accent, setAccent] = useState(ACCENTS[0]);
  const [file, setFile] = useState<File | null>(null);
  const [htmlCode, setHtmlCode] = useState(
    `<!DOCTYPE html>\n<html>\n<head><style>body{margin:0;background:#111;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;font-family:sans-serif}</style></head>\n<body>\n<div><h1>My Custom Game</h1><p>Click to score: <span id="s">0</span></p></div>\n<script>let s=0;document.body.onclick=()=>{s++;document.getElementById('s').textContent=s;}</script>\n</body>\n</html>`
  );
  const [progress, setProgress] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('Please enter a game title.');
      return;
    }
    if (mode === 'upload' && !file) {
      setError('Select an .html or .htm game file.');
      return;
    }
    if (mode === 'paste' && !htmlCode.trim()) {
      setError('Paste valid HTML5 game code.');
      return;
    }

    const fd = new FormData();
    fd.append('title', title.trim());
    fd.append('category', category);
    fd.append('description', description.trim() || 'Custom added offline HTML5 game.');
    fd.append('accent', accent);
    if (mode === 'upload' && file) fd.append('file', file);
    else fd.append('htmlCode', htmlCode);

    setSubmitting(true);
    try {
      let added: ImportedGameRecord;
      if (mode === 'upload' && file) {
        added = await uploadFileChunked<ImportedGameRecord>(
          'game',
          file,
          {
            title: title.trim(),
            category,
            description: description.trim() || 'Custom added offline HTML5 game.',
            accent,
          },
          setProgress
        );
      } else {
        added = await uploadWithProgress<ImportedGameRecord>('/api/games/import', fd, setProgress);
      }
      onAdded(added);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add game.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#12161e] border border-white/10 rounded-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="text-lg font-semibold text-white">Add Offline Game</h2>
            <p className="text-xs text-zinc-400">Import a single-file HTML5 game or paste code directly into local storage.</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
          <div className="flex gap-1 p-1 rounded-xl bg-[#0c0f14] border border-white/5 w-fit">
            <button
              type="button"
              onClick={() => setMode('upload')}
              className={`flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                mode === 'upload' ? 'bg-rose-600 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              Upload HTML5 File
            </button>
            <button
              type="button"
              onClick={() => setMode('paste')}
              className={`flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                mode === 'paste' ? 'bg-rose-600 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              Paste Game Code
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Game Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Retro Tank Arena"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0d1016] border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0d1016] border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
              >
                {GAME_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description and controls"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0d1016] border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-2">Card Accent</label>
            <div className="flex gap-2">
              {ACCENTS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setAccent(hex)}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    accent === hex ? 'border-white scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Select accent ${hex}`}
                />
              ))}
            </div>
          </div>

          {mode === 'upload' ? (
            <div className="p-6 rounded-xl border border-dashed border-white/15 bg-[#0d1016] text-center">
              <input
                type="file"
                accept=".html,.htm"
                id="game-file-input"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setFile(f);
                  if (f && !title.trim()) setTitle(f.name.replace(/\.(html|htm)$/i, ''));
                }}
                className="hidden"
              />
              <label htmlFor="game-file-input" className="cursor-pointer block">
                <Upload className="w-7 h-7 text-zinc-400 mx-auto mb-2" />
                <p className="text-sm text-zinc-200 font-medium">
                  {file ? file.name : 'Choose an .html or .htm game file'}
                </p>
                <p className="text-xs text-zinc-500 mt-1">
                  Copied permanently into managed storage and executed in a restricted sandbox.
                </p>
              </label>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">HTML5 / CSS / JS Source Code</label>
              <textarea
                value={htmlCode}
                onChange={(e) => setHtmlCode(e.target.value)}
                rows={9}
                spellCheck={false}
                className="w-full p-3.5 rounded-xl bg-[#0a0c10] border border-white/10 font-mono text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
              />
            </div>
          )}

          {submitting && progress > 0 && (
            <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
              <div className="h-full bg-rose-600 transition-all" style={{ width: `${progress}%` }} />
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm text-zinc-300 hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-sm font-semibold text-white"
            >
              {submitting ? 'Saving Game...' : 'Add to Library'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
