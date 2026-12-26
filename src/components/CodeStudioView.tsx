import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  FolderOpen,
  Maximize2,
  Play,
  Plus,
  RotateCcw,
  Save,
  Square,
  Trash2,
} from 'lucide-react';
import type { CodeProject, CodeRuntimeInfo, ImportedGameRecord } from '../types/hub';
import { apiFetch, uploadWithProgress } from '../lib/api';
import { formatRelativeTime } from '../lib/format';

type LangId = 'html' | 'css' | 'javascript' | 'python' | 'c' | 'cpp';

const TEMPLATES: Record<LangId, string> = {
  html: `<!DOCTYPE html>
<html>
<head>
<style>
  body { margin:0; background:#0d1016; color:#f4f4f5; font-family:system-ui,sans-serif; display:grid; place-items:center; height:100vh; }
  canvas { border:1px solid #27272a; border-radius:12px; background:#141821; }
  .hint { text-align:center; margin-top:10px; font-size:13px; color:#a1a1aa; }
</style>
</head>
<body>
  <div>
    <canvas id="c" width="520" height="320"></canvas>
    <div class="hint">Move mouse to catch glowing targets · Score: <strong id="sc">0</strong></div>
  </div>
<script>
  const c = document.getElementById('c'), ctx = c.getContext('2d');
  let mx = 260, my = 160, tx = 140, ty = 120, score = 0;
  c.addEventListener('mousemove', e => {
    const r = c.getBoundingClientRect();
    mx = e.clientX - r.left; my = e.clientY - r.top;
  });
  function tick() {
    ctx.clearRect(0, 0, c.width, c.height);
    if (Math.hypot(mx - tx, my - ty) < 28) {
      score += 10; document.getElementById('sc').textContent = score;
      tx = 30 + Math.random() * 460; ty = 30 + Math.random() * 260;
      console.log('Target caught! Score:', score);
    }
    ctx.fillStyle = '#e11d48'; ctx.beginPath(); ctx.arc(tx, ty, 14, 0, 6.28); ctx.fill();
    ctx.fillStyle = '#f4f4f5'; ctx.beginPath(); ctx.arc(mx, my, 10, 0, 6.28); ctx.fill();
    requestAnimationFrame(tick);
  }
  tick();
</script>
</body>
</html>`,
  css: `/* Live CSS Animation Showcase */
body { margin:0; height:100vh; display:grid; place-items:center; background:#0c0f15; color:#fff; font-family:system-ui; }
.card {
  width: 240px; height: 240px; border-radius: 28px;
  background: radial-gradient(circle at 30% 30%, #e11d48, #18181b 75%);
  display:grid; place-items:center; font-weight:700; letter-spacing:0.08em;
  animation: pulse 2.4s ease-in-out infinite;
}
@keyframes pulse {
  0%, 100% { transform: scale(1) rotate(0deg); }
  50% { transform: scale(1.08) rotate(3deg); }
}`,
  javascript: `// JavaScript Game Loop Sandbox
const canvas = document.createElement('canvas');
canvas.width = 520; canvas.height = 300;
canvas.style.cssText = 'display:block;margin:24px auto;background:#12161e;border:1px solid #333;border-radius:10px';
document.body.style.background = '#090b0f';
document.body.appendChild(canvas);
const ctx = canvas.getContext('2d');
let x = 260, y = 150, vx = 3.5, vy = 2.6;
console.log('Running sandboxed JS physics demo');
function loop() {
  ctx.fillStyle = 'rgba(18,22,30,0.28)'; ctx.fillRect(0, 0, 520, 300);
  x += vx; y += vy;
  if (x < 14 || x > 506) vx *= -1;
  if (y < 14 || y > 286) vy *= -1;
  ctx.fillStyle = '#e11d48'; ctx.beginPath(); ctx.arc(x, y, 14, 0, Math.PI * 2); ctx.fill();
  requestAnimationFrame(loop);
}
loop();`,
  python: `# Offline Python Sandbox Example
import random

print("Lenovo Offline Code Studio — Python")
nums = [random.randint(10, 99) for _ in range(6)]
print("Generated scores:", nums)
print("Average:", round(sum(nums) / len(nums), 2))`,
  c: `#include <stdio.h>

int main() {
    printf("Hello from Lenovo Offline C Studio!\\n");
    int sum = 0;
    for (int i = 1; i <= 10; i++) sum += i;
    printf("Sum 1..10 = %d\\n", sum);
    return 0;
}`,
  cpp: `#include <iostream>
#include <vector>

int main() {
    std::vector<int> scores = {120, 340, 280, 510};
    int best = 0;
    for (int s : scores) if (s > best) best = s;
    std::cout << "Lenovo C++ Studio | Best score: " << best << std::endl;
    return 0;
}`,
};

function detectLanguage(code: string): LangId {
  const s = code.trim();
  if (/<!doctype html|<html|<canvas|<body|<div/i.test(s)) return 'html';
  if (/#include\s*<iostream>|std::cout|std::vector/.test(s)) return 'cpp';
  if (/#include\s*<stdio\.h>|printf\s*\(/.test(s)) return 'c';
  if (/^\s*(def |import |from .+ import |print\()/m.test(s)) return 'python';
  if (/^\s*(@keyframes|body\s*\{|\.[a-zA-Z_-]+\s*\{)/m.test(s) && !/function\s|const\s|let\s/.test(s)) return 'css';
  return 'javascript';
}

function buildSandboxedDoc(lang: LangId, code: string): string {
  const guardScript = `<script>
    (function(){
      const post = (type, payload) => {
        try { parent.postMessage({ source: 'lenovo-code-studio', type, payload }, '*'); } catch {}
      };
      const origLog = console.log;
      console.log = function(...args) { post('log', args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ')); origLog.apply(console, args); };
      console.error = function(...args) { post('error', args.map(String).join(' ')); };
      window.addEventListener('error', (e) => post('error', e.message + (e.lineno ? ' (line ' + e.lineno + ')' : '')));
    })();
  </script>`;

  if (lang === 'html') {
    if (/<\/head>/i.test(code)) return code.replace(/<\/head>/i, `${guardScript}</head>`);
    return `${guardScript}${code}`;
  }
  if (lang === 'css') {
    return `<!DOCTYPE html><html><head>${guardScript}<style>${code}</style></head><body><div class="card">CSS PREVIEW</div></body></html>`;
  }
  return `<!DOCTYPE html><html><head>${guardScript}</head><body><script>try{${code}}catch(e){console.error(e.message);}</script></body></html>`;
}

interface CodeStudioViewProps {
  projects: CodeProject[];
  onProjectsChange: () => void;
  onGamePublished: (game: ImportedGameRecord) => void;
}

export const CodeStudioView: React.FC<CodeStudioViewProps> = ({
  projects,
  onProjectsChange,
  onGamePublished,
}) => {
  const [language, setLanguage] = useState<LangId>('html');
  const [code, setCode] = useState<string>(TEMPLATES.html);
  const [projectTitle, setProjectTitle] = useState('Untitled Project');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [runtimes, setRuntimes] = useState<CodeRuntimeInfo[]>([]);
  const [running, setRunning] = useState(false);
  const [runKey, setRunKey] = useState(0);
  const [previewDoc, setPreviewDoc] = useState<string>('');
  const [logs, setLogs] = useState<{ kind: 'log' | 'error' | 'info'; text: string }[]>([]);
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const previewWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    apiFetch<{ runtimes: CodeRuntimeInfo[] }>('/api/code/runtimes')
      .then((res) => setRuntimes(res.runtimes))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.data?.source === 'lenovo-code-studio') {
        const { type, payload } = ev.data;
        setLogs((prev) => [...prev.slice(-80), { kind: type === 'error' ? 'error' : 'log', text: String(payload) }]);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2600);
  };

  const handleRun = async () => {
    setLogs([]);
    const detected = detectLanguage(code);
    const activeLang = language;
    const runtime = runtimes.find((r) => r.id === activeLang);

    if (activeLang === 'html' || activeLang === 'css' || activeLang === 'javascript') {
      setPreviewDoc(buildSandboxedDoc(activeLang, code));
      setRunKey((k) => k + 1);
      setRunning(true);
      setLogs([{ kind: 'info', text: `Running ${activeLang.toUpperCase()} inside isolated sandbox iframe${detected !== activeLang ? ` (auto-detected: ${detected})` : ''}.` }]);
      return;
    }

    if (runtime && !runtime.available) {
      setLogs([{ kind: 'error', text: `${runtime.label} runtime is not installed on this computer.` }]);
      return;
    }

    setRunning(true);
    setLogs([{ kind: 'info', text: `Executing ${activeLang.toUpperCase()} in isolated temporary workspace (4s timeout)...` }]);
    try {
      const res = await apiFetch<{
        stdout: string;
        stderr: string;
        exitCode: number | null;
        durationMs: number;
        timedOut: boolean;
        truncated: boolean;
      }>('/api/code/run', {
        method: 'POST',
        body: JSON.stringify({ language: activeLang, code }),
      });
      const next: { kind: 'log' | 'error' | 'info'; text: string }[] = [];
      if (res.stdout) next.push({ kind: 'log', text: res.stdout });
      if (res.stderr) next.push({ kind: 'error', text: res.stderr });
      if (res.timedOut) next.push({ kind: 'error', text: 'Execution stopped: 4-second safety timeout exceeded.' });
      if (res.truncated) next.push({ kind: 'info', text: 'Output truncated at 64 KB safety limit.' });
      next.push({ kind: 'info', text: `Finished in ${res.durationMs} ms (exit code ${res.exitCode ?? 'killed'}).` });
      setLogs(next);
    } catch (err) {
      setLogs([{ kind: 'error', text: err instanceof Error ? err.message : 'Execution failed.' }]);
    } finally {
      setRunning(false);
    }
  };

  const handleStop = () => {
    setRunning(false);
    setPreviewDoc('');
    setLogs((prev) => [...prev, { kind: 'info', text: 'Execution stopped and sandbox reset.' }]);
  };

  const handleSave = async () => {
    try {
      const saved = await apiFetch<CodeProject>('/api/code/projects', {
        method: 'POST',
        body: JSON.stringify({
          id: activeId || undefined,
          title: projectTitle.trim() || 'Untitled Project',
          language,
          code,
          description: `${language.toUpperCase()} project`,
        }),
      });
      setActiveId(saved.id);
      onProjectsChange();
      flash('Project saved to local storage.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const handlePublishToLibrary = async () => {
    if (!['html', 'css', 'javascript'].includes(language)) {
      flash('Only HTML/CSS/JS projects can be added to the Games Library.');
      return;
    }
    const html = buildSandboxedDoc(language, code);
    const fd = new FormData();
    fd.append('title', projectTitle.trim() || 'Code Studio Game');
    fd.append('category', 'Arcade Games');
    fd.append('description', `Created in My Code Studio (${language.toUpperCase()}).`);
    fd.append('htmlCode', html);
    try {
      const added = await uploadWithProgress<ImportedGameRecord>('/api/games/import', fd);
      onGamePublished(added);
      flash('Published to Games Library!');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Publish failed.');
    }
  };

  const handleDeleteProject = async (id: string) => {
    await apiFetch(`/api/code/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (activeId === id) setActiveId(null);
    onProjectsChange();
    flash('Project deleted.');
  };

  const activeRuntime = runtimes.find((r) => r.id === language);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">My Code Studio</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Paste, edit, run, and save your own games and scripts inside a restricted offline sandbox.
          </p>
        </div>
        {notice && (
          <div className="text-xs font-medium text-emerald-400">{notice}</div>
        )}
      </div>

      {/* Toolbar */}
      <div className="surface-panel rounded-xl p-3 flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={projectTitle}
          onChange={(e) => setProjectTitle(e.target.value)}
          placeholder="Project title"
          className="px-3 py-1.5 rounded-lg bg-[#0c0f14] border border-white/10 text-sm text-white w-48 focus:outline-none focus:border-rose-500"
        />

        <select
          value={language}
          onChange={(e) => {
            const next = e.target.value as LangId;
            setLanguage(next);
            if (!activeId) setCode(TEMPLATES[next]);
          }}
          className="px-3 py-1.5 rounded-lg bg-[#0c0f14] border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
        >
          {(['html', 'css', 'javascript', 'python', 'c', 'cpp'] as LangId[]).map((lang) => {
            const rt = runtimes.find((r) => r.id === lang);
            return (
              <option key={lang} value={lang}>
                {lang.toUpperCase()} {rt && !rt.available ? '(Unavailable)' : ''}
              </option>
            );
          })}
        </select>

        <button
          type="button"
          onClick={() => {
            const detected = detectLanguage(code);
            setLanguage(detected);
            flash(`Detected language: ${detected.toUpperCase()}`);
          }}
          className="px-3 py-1.5 rounded-lg bg-[#1a1f29] hover:bg-[#242b38] text-xs font-medium text-zinc-200 whitespace-nowrap"
        >
          Auto-Detect
        </button>

        <div className="flex-1" />

        <button onClick={handleRun} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold whitespace-nowrap">
          <Play className="w-3.5 h-3.5" /> Run
        </button>
        <button onClick={handleStop} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1a1f29] hover:bg-[#242b38] text-zinc-200 text-xs font-medium whitespace-nowrap">
          <Square className="w-3.5 h-3.5" /> Stop
        </button>
        <button onClick={() => { setCode(TEMPLATES[language]); setPreviewDoc(''); setLogs([]); }} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1a1f29] hover:bg-[#242b38] text-zinc-200 text-xs font-medium whitespace-nowrap">
          <RotateCcw className="w-3.5 h-3.5" /> Reset
        </button>
        <button onClick={handleSave} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1a1f29] hover:bg-[#242b38] text-zinc-200 text-xs font-medium whitespace-nowrap">
          <Save className="w-3.5 h-3.5" /> Save
        </button>
        <button onClick={handlePublishToLibrary} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-medium whitespace-nowrap">
          <Plus className="w-3.5 h-3.5" /> Add to Games
        </button>
        <button onClick={() => setShowSavedDrawer((s) => !s)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1a1f29] hover:bg-[#242b38] text-zinc-200 text-xs font-medium whitespace-nowrap">
          <FolderOpen className="w-3.5 h-3.5" /> Saved ({projects.length})
        </button>
      </div>

      {/* Saved Projects Drawer */}
      {showSavedDrawer && (
        <div className="surface-panel rounded-xl p-4">
          <h3 className="text-sm font-semibold text-white mb-3">Saved Code Projects</h3>
          {projects.length === 0 ? (
            <p className="text-xs text-zinc-400">No saved projects yet. Write code and click Save.</p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {projects.map((p) => (
                <div key={p.id} className="p-3 rounded-lg bg-[#0d1016] border border-white/5 flex items-center justify-between gap-2">
                  <button
                    onClick={() => {
                      setActiveId(p.id);
                      setProjectTitle(p.title);
                      setLanguage(p.language);
                      setCode(p.code);
                      setShowSavedDrawer(false);
                    }}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="text-sm font-medium text-white truncate">{p.title}</div>
                    <div className="text-xs text-zinc-400">{p.language.toUpperCase()} · {formatRelativeTime(p.updated_at)}</div>
                  </button>
                  <button
                    onClick={() => handleDeleteProject(p.id)}
                    className="p-1.5 text-zinc-500 hover:text-rose-400"
                    title="Delete project"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Editor + Live Preview Split */}
      <div className="grid lg:grid-cols-2 gap-4 items-stretch">
        <div className="surface-panel rounded-xl overflow-hidden flex flex-col min-h-[460px]">
          <div className="px-4 py-2 border-b border-white/5 flex items-center justify-between text-xs text-zinc-400">
            <span>
              {language.toUpperCase()} Editor · {activeRuntime ? activeRuntime.version : 'Offline'}
            </span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(code).catch(() => undefined);
                  flash('Code copied.');
                }}
                className="inline-flex items-center gap-1 hover:text-white"
              >
                <Copy className="w-3 h-3" /> Copy
              </button>
              <button
                onClick={() => setCode('')}
                className="hover:text-rose-400"
              >
                Clear
              </button>
            </div>
          </div>
          <textarea
            value={code}
            onChange={(e) => setCode(e.target.value)}
            spellCheck={false}
            className="flex-1 w-full p-4 bg-[#0a0c10] font-mono text-xs leading-relaxed text-zinc-100 resize-none focus:outline-none"
            placeholder="Paste your HTML, CSS, JavaScript, Python, C, or C++ code here..."
          />
          <div className="px-4 py-2 border-t border-white/5 text-[11px] text-zinc-500">
            {activeRuntime?.note || 'Executed inside a restricted sandbox.'}
          </div>
        </div>

        <div ref={previewWrapRef} className="surface-panel rounded-xl overflow-hidden flex flex-col min-h-[460px]">
          <div className="px-4 py-2 border-b border-white/5 flex items-center justify-between text-xs text-zinc-400">
            <span>{['html', 'css', 'javascript'].includes(language) ? 'Live Sandbox Preview' : 'Runtime Output Console'}</span>
            <button
              onClick={() => previewWrapRef.current?.requestFullscreen?.().catch(() => undefined)}
              className="inline-flex items-center gap-1 hover:text-white"
            >
              <Maximize2 className="w-3 h-3" /> Fullscreen
            </button>
          </div>

          {['html', 'css', 'javascript'].includes(language) ? (
            <div className="flex-1 bg-[#090b0f] min-h-[280px] relative">
              {running && previewDoc ? (
                <iframe
                  key={runKey}
                  srcDoc={previewDoc}
                  sandbox="allow-scripts allow-pointer-lock"
                  allow="autoplay; fullscreen; gamepad; pointer-lock"
                  title="Code Studio Preview"
                  className="w-full h-full border-0"
                />
              ) : (
                <div className="h-full flex items-center justify-center p-6 text-center text-sm text-zinc-500">
                  Press Run to execute your code inside an isolated offline preview.
                </div>
              )}
            </div>
          ) : null}

          <div
            className={`bg-[#090b10] p-3 font-mono text-xs overflow-y-auto border-t border-white/5 ${
              ['html', 'css', 'javascript'].includes(language) ? 'h-36' : 'flex-1'
            }`}
          >
            {logs.length === 0 ? (
              <div className="text-zinc-600">Console output and errors will appear here.</div>
            ) : (
              logs.map((line, i) => (
                <pre
                  key={i}
                  className={`whitespace-pre-wrap break-words mb-1 ${
                    line.kind === 'error'
                      ? 'text-rose-400'
                      : line.kind === 'info'
                      ? 'text-zinc-400'
                      : 'text-emerald-300'
                  }`}
                >
                  {line.text}
                </pre>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Offline Runtime Availability Table */}
      {runtimes.length > 0 && (
        <div className="surface-panel rounded-xl p-4">
          <h3 className="text-sm font-semibold text-white mb-2.5">Installed Offline Runtimes</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
            {runtimes.map((rt) => (
              <div key={rt.id} className="flex items-center justify-between py-2 px-3 rounded-lg bg-[#0c0f14]">
                <span className="font-medium text-zinc-200">{rt.label}</span>
                <span className={rt.available ? 'text-emerald-400' : 'text-amber-400'}>
                  {rt.available ? rt.version : 'Not Installed'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
