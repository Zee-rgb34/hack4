import React, { useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FolderArchive,
  Globe,
  Loader2,
  LockOpen,
} from 'lucide-react';
import { SAMPLE_LESSONS } from '../data/sampleLessons.ts';

interface ProjectInfo {
  name: string;
  developmentUrl: string;
  sharedPreviewUrl: string;
  exportFileCount: number;
  filesPreview: string[];
}

export const ShareExportView: React.FC = () => {
  const [info, setInfo] = useState<ProjectInfo | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedSampleId, setCopiedSampleId] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/project/info')
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not load project info.');
        if (active) setInfo(data);
      })
      .catch((err: unknown) => {
        if (active) {
          setInfoError(err instanceof Error ? err.message : 'Unable to load preview details.');
        }
      })
      .finally(() => {
        if (active) setLoadingInfo(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const sharedUrl =
    info?.sharedPreviewUrl ??
    (typeof window !== 'undefined'
      ? window.location.origin.replace('://ais-dev-', '://ais-pre-')
      : '');

  const handleCopyPreview = async () => {
    if (!sharedUrl) return;
    try {
      await navigator.clipboard.writeText(sharedUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleCopySampleLink = async (sampleId: string) => {
    if (!sharedUrl) return;
    const url = `${sharedUrl}/?sample=${encodeURIComponent(sampleId)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSampleId(sampleId);
      setTimeout(() => setCopiedSampleId(null), 2000);
    } catch {
      // ignore
    }
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    setDownloadError(null);
    try {
      const res = await fetch('/api/project/export');
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to generate ZIP archive.');
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = 'visuallearn-source.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch (err: unknown) {
      setDownloadError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="space-y-2">
        <p className="text-sm font-semibold text-indigo-800">Collaboration & Code Ownership</p>
        <h1 className="text-3xl font-bold text-slate-900 tracking-tight">
          Share Preview & Export Source Code
        </h1>
        <p className="text-sm sm:text-base text-slate-600 max-w-3xl">
          Share a live preview link with teammates and hackathon judges at any stage of development,
          or download the full source code archive to continue editing in Visual Studio Code—without
          locking or modifying your Google AI Studio workspace.
        </p>
      </div>

      {infoError && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800">
          {infoError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Card 1: Share Live Preview Link */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-lg bg-indigo-50 text-indigo-800 shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">Share Live Preview Link</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Anyone with this link can open and test VisualLearn without needing access to your
                  Google AI Studio account. It automatically serves your latest saved changes.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2">
              <div className="text-xs font-semibold text-slate-500">Shared Preview URL</div>
              {loadingInfo ? (
                <div className="flex items-center gap-2 text-xs text-slate-500 py-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Loading preview address...
                </div>
              ) : (
                <div className="font-mono text-xs sm:text-sm text-slate-900 break-all select-all">
                  {sharedUrl}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleCopyPreview}
                disabled={!sharedUrl}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-800 hover:bg-indigo-900 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {copiedUrl ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedUrl ? 'Copied Preview Link' : 'Copy Preview Link'}
              </button>

              {sharedUrl && (
                <a
                  href={sharedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors"
                >
                  Open in New Tab
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-start gap-2.5 text-xs text-slate-600">
            <LockOpen className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              <strong>Non-blocking workflow:</strong> You can continue editing files and generating
              new features in Google AI Studio after sharing—your workspace stays fully editable.
            </span>
          </div>
        </section>

        {/* Card 2: Export Complete Source Code ZIP */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-lg bg-indigo-50 text-indigo-800 shrink-0">
                <FolderArchive className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">Export Complete Source Code</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Download a complete, non-destructive ZIP archive of all frontend, backend,
                  configuration, and VS Code workspace files at any point in development.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2 text-xs text-slate-700">
              <div className="flex items-center justify-between font-semibold text-slate-900">
                <span>Archive Contents</span>
                {info && (
                  <span className="font-mono text-indigo-800 tabular-nums">
                    {info.exportFileCount} files included
                  </span>
                )}
              </div>
              <p className="text-slate-600 leading-relaxed">
                Includes <span className="font-mono">src/</span>,{' '}
                <span className="font-mono">server.ts</span>,{' '}
                <span className="font-mono">package.json</span>,{' '}
                <span className="font-mono">tsconfig.json</span>,{' '}
                <span className="font-mono">vite.config.ts</span>,{' '}
                <span className="font-mono">README.md</span>,{' '}
                <span className="font-mono">.vscode/</span>, and{' '}
                <span className="font-mono">.env.example</span>. Private keys are never packaged.
              </p>
            </div>

            {downloadError && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
                {downloadError}
              </div>
            )}

            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={downloading}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {downloading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Packaging ZIP...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Download Project ZIP
                </>
              )}
            </button>
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <Code2 className="w-4 h-4 text-indigo-700" />
              Continue in Visual Studio Code
            </div>
            <div className="font-mono bg-slate-100 rounded-md px-3 py-2 text-[11px] text-slate-800">
              npm install &amp;&amp; cp .env.example .env &amp;&amp; npm run dev
            </div>
          </div>
        </section>
      </div>

      {/* Direct Deep Links to Sample Demonstrations for Judges */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900">Direct Lesson Links for Judges</h2>
          <p className="text-sm text-slate-600">
            Copy a direct link that opens VisualLearn straight into a specific interactive lesson.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {SAMPLE_LESSONS.map((lesson) => {
            const copied = copiedSampleId === lesson.id;
            return (
              <div
                key={lesson.id}
                className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-slate-200 bg-slate-50"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-indigo-800">
                    {lesson.detectedSubject}
                  </div>
                  <div className="text-sm font-semibold text-slate-900 truncate">{lesson.title}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopySampleLink(lesson.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 text-xs font-semibold text-slate-700 shrink-0 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy Link'}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
