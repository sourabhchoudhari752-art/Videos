import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface RuntimeInfo {
  id: 'html' | 'css' | 'javascript' | 'python' | 'c' | 'cpp';
  label: string;
  available: boolean;
  mode: 'browser-sandbox' | 'local-runtime';
  version: string;
  note: string;
}

function probeCommand(cmd: string, args: string[]): { available: boolean; version: string } {
  try {
    const res = spawnSync(cmd, args, {
      timeout: 2000,
      shell: false,
      encoding: 'utf8',
      env: { PATH: '/usr/local/bin:/usr/bin:/bin' },
    });
    if (res.status === 0) {
      const firstLine = `${res.stdout || res.stderr || ''}`.trim().split('\n')[0] || 'Installed';
      return { available: true, version: firstLine.slice(0, 60) };
    }
  } catch {
    // Not installed
  }
  return { available: false, version: 'Unavailable' };
}

export function getAvailableRuntimes(): RuntimeInfo[] {
  const py = probeCommand('python3', ['--version']);
  const gcc = probeCommand('gcc', ['--version']);
  const gpp = probeCommand('g++', ['--version']);

  return [
    {
      id: 'html',
      label: 'HTML',
      available: true,
      mode: 'browser-sandbox',
      version: 'Browser Engine',
      note: 'Runs offline inside an isolated iframe sandbox.',
    },
    {
      id: 'css',
      label: 'CSS',
      available: true,
      mode: 'browser-sandbox',
      version: 'Browser Engine',
      note: 'Runs offline inside an isolated iframe sandbox.',
    },
    {
      id: 'javascript',
      label: 'JavaScript',
      available: true,
      mode: 'browser-sandbox',
      version: 'ES2022 Sandbox',
      note: 'Runs offline inside an isolated iframe sandbox with loop protection.',
    },
    {
      id: 'python',
      label: 'Python',
      available: py.available,
      mode: 'local-runtime',
      version: py.version,
      note: py.available
        ? 'Executes in an isolated temporary directory with a 4s timeout.'
        : 'Local Python runtime is not installed on this computer.',
    },
    {
      id: 'c',
      label: 'C',
      available: gcc.available,
      mode: 'local-runtime',
      version: gcc.version,
      note: gcc.available
        ? 'Compiled with gcc and executed in an isolated temp folder (4s timeout).'
        : 'Local GCC compiler is not installed on this computer.',
    },
    {
      id: 'cpp',
      label: 'C++',
      available: gpp.available,
      mode: 'local-runtime',
      version: gpp.version,
      note: gpp.available
        ? 'Compiled with g++ and executed in an isolated temp folder (4s timeout).'
        : 'Local G++ compiler is not installed on this computer.',
    },
  ];
}

const MAX_OUTPUT_BYTES = 64 * 1024;
const EXEC_TIMEOUT_MS = 4000;

function runProcess(
  command: string,
  args: string[],
  cwd: string
): Promise<{ stdout: string; stderr: string; exitCode: number | null; timedOut: boolean; truncated: boolean }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        PATH: '/usr/local/bin:/usr/bin:/bin',
        HOME: cwd,
        TMPDIR: cwd,
        PYTHONDONTWRITEBYTECODE: '1',
      },
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let truncated = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, EXEC_TIMEOUT_MS);

    const append = (target: 'out' | 'err', chunk: Buffer) => {
      const currentLen = stdout.length + stderr.length;
      if (currentLen >= MAX_OUTPUT_BYTES) {
        truncated = true;
        child.kill('SIGKILL');
        return;
      }
      const text = chunk.toString('utf8').slice(0, MAX_OUTPUT_BYTES - currentLen);
      if (target === 'out') stdout += text;
      else stderr += text;
    };

    child.stdout.on('data', (chunk: Buffer) => append('out', chunk));
    child.stderr.on('data', (chunk: Buffer) => append('err', chunk));

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ stdout, stderr: `${stderr}\n${err.message}`.trim(), exitCode: 1, timedOut, truncated });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, exitCode: code, timedOut, truncated });
    });
  });
}

export interface ExecutionResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
  timedOut: boolean;
  truncated: boolean;
  error?: string;
}

export async function executeLocalCode(
  language: string,
  code: string
): Promise<ExecutionResult> {
  const start = Date.now();
  if (typeof code !== 'string' || code.length > 200_000) {
    return {
      stdout: '',
      stderr: 'Code payload is invalid or exceeds 200 KB limit.',
      exitCode: 1,
      durationMs: 0,
      timedOut: false,
      truncated: false,
      error: 'Payload limit exceeded',
    };
  }

  const runtimes = getAvailableRuntimes();
  const runtime = runtimes.find((r) => r.id === language);
  if (!runtime || !runtime.available) {
    return {
      stdout: '',
      stderr: `Runtime for "${language}" is not installed on this machine.`,
      exitCode: 1,
      durationMs: 0,
      timedOut: false,
      truncated: false,
      error: 'Runtime unavailable',
    };
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lenovo-sandbox-'));
  try {
    if (language === 'python') {
      const scriptPath = path.join(tempDir, 'main.py');
      fs.writeFileSync(scriptPath, code, 'utf8');
      const res = await runProcess('python3', ['-I', '-B', scriptPath], tempDir);
      return { ...res, durationMs: Date.now() - start };
    }

    if (language === 'c' || language === 'cpp') {
      const isCpp = language === 'cpp';
      const srcPath = path.join(tempDir, isCpp ? 'main.cpp' : 'main.c');
      const binPath = path.join(tempDir, 'program');
      fs.writeFileSync(srcPath, code, 'utf8');
      const compiler = isCpp ? 'g++' : 'gcc';
      const compileRes = await runProcess(
        compiler,
        [srcPath, '-O1', '-o', binPath],
        tempDir
      );
      if (compileRes.exitCode !== 0) {
        return {
          stdout: compileRes.stdout,
          stderr: compileRes.stderr || 'Compilation failed.',
          exitCode: compileRes.exitCode,
          durationMs: Date.now() - start,
          timedOut: compileRes.timedOut,
          truncated: compileRes.truncated,
          error: 'Compilation error',
        };
      }
      const runRes = await runProcess(binPath, [], tempDir);
      return { ...runRes, durationMs: Date.now() - start };
    }

    return {
      stdout: '',
      stderr: `Language "${language}" executes in the browser sandbox instead of the backend.`,
      exitCode: 1,
      durationMs: 0,
      timedOut: false,
      truncated: false,
      error: 'Use browser sandbox',
    };
  } finally {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}
