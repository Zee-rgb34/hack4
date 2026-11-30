import React, { useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FolderArchive,
  Globe,
  Lock,
  MessageCircle,
  Play,
  Share2,
  Unlock,
  Users,
} from 'lucide-react';
import { getLearningLevelMeta } from '../constants/learningLevels.ts';
import type { LessonPlan } from '../types/lesson.ts';

interface ProjectInfo {
  name: string;
  developmentUrl: string;
  sharedPreviewUrl: string;
  exportFileCount: number;
  filesPreview: string[];
}

interface ShareExportViewProps {
  activeLesson: LessonPlan | null;
}

type ShareVisibility = 'public' | 'unlisted' | 'private';

export const ShareExportView: React.FC<ShareExportViewProps> = ({ activeLesson }) => {
  const [info, setInfo] = useState<ProjectInfo | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<ShareVisibility>('unlisted');
  const [shareUrl, setShareUrl] = useState('');
  const [createdShareId, setCreatedShareId] = useState<string | null>(null);
  const [creatingShare, setCreatingShare] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/project/info')
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load project info.');
        if (active) setInfo(data);
      })
      .catch((error: unknown) => {
        if (active) {
          setInfoError(error instanceof Error ? error.message : 'Unable to load preview details.');
        }
      })
      .finally(() => {
        if (active) setLoadingInfo(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const lessonUrl =
    activeLesson?.source === 'sample'
      ? `${window.location.origin}/?sample=${encodeURIComponent(activeLesson.id)}`
      : '';

  const duration = activeLesson
    ? activeLesson.scenes.reduce((total, scene) => total + (scene.durationSec || 0), 0)
    : 0;

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      textarea.remove();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const createLessonShare = async () => {
    if (!activeLesson) {
      setShareError('Open a lesson before creating a share link.');
      return;
    }
    setCreatingShare(true);
    setShareError(null);
    try {
      const response = await fetch('/api/shares', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lesson: activeLesson, visibility }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not create the share link.');
      const url =
        visibility === 'private'
          ? `${window.location.origin}/?lesson=${encodeURIComponent(data.id)}&owner=${encodeURIComponent(data.ownerToken)}`
          : `${window.location.origin}/?lesson=${encodeURIComponent(data.id)}`;
      setCreatedShareId(data.id);
      setShareUrl(url);
    } catch (error: unknown) {
      setShareError(error instanceof Error ? error.message : 'Could not create the share link.');
    } finally {
      setCreatingShare(false);
    }
  };

  const handleNativeShare = async () => {
    const url = shareUrl || lessonUrl;
    if (!url) return;
    if (navigator.share) {
      await navigator.share({
        title: activeLesson?.title,
        text: activeLesson?.learningObjective,
        url,
      }).catch(() => undefined);
    } else {
      await copyText(url);
    }
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    setDownloadError(null);
    try {
      const response = await fetch('/api/project/export');
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to generate ZIP archive.');
      }
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = 'visuallearn-source.zip';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(blobUrl);
    } catch (error: unknown) {
      setDownloadError(error instanceof Error ? error.message : 'Export failed.');
    } finally {
      setDownloading(false);
    }
  };

  const levelMeta = activeLesson ? getLearningLevelMeta(activeLesson.learningLevel) : null;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="space-y-2">
        <p className="text-sm font-semibold text-indigo-800">Lesson Sharing & Project Export</p>
        <h1 className="text-3xl font-bold text-slate-900 tracking-tight">Share a Visual Lesson</h1>
        <p className="text-sm sm:text-base text-slate-600 max-w-3xl">
          Create a clean lesson preview, choose who can open it, and share through a direct link,
          WhatsApp or another installed sharing app.
        </p>
      </div>

      {infoError && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800">
          {infoError}
        </div>
      )}

      {activeLesson ? (
        <section className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="h-2 bg-gradient-to-r from-indigo-700 via-sky-500 to-emerald-500" />
            <div className="p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span className="text-indigo-800">{activeLesson.detectedSubject}</span>
                    <span className="text-slate-300">•</span>
                    <span className="text-slate-600">{levelMeta?.label}</span>
                  </div>
                  <h2 className="mt-2 text-2xl font-bold text-slate-900">{activeLesson.title}</h2>
                </div>
                {duration > 0 && (
                  <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
                    {duration} sec lesson
                  </span>
                )}
              </div>

              <p className="text-sm leading-relaxed text-slate-700">{activeLesson.overview}</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
                  <div className="text-xs font-bold text-slate-500">Topic</div>
                  <div className="mt-1 text-sm font-semibold text-slate-900">{activeLesson.question}</div>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
                  <div className="text-xs font-bold text-slate-500">Scenes</div>
                  <div className="mt-1 text-sm font-semibold text-slate-900">
                    {activeLesson.scenes.length} animated scenes
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-4">
                <div className="text-xs font-bold text-indigo-800">Learning objective</div>
                <p className="mt-1.5 text-sm text-slate-800">{activeLesson.learningObjective}</p>
              </div>

              <div>
                <div className="text-xs font-bold text-slate-500 mb-2">Lesson preview</div>
                <div className="space-y-2">
                  {activeLesson.scenes.slice(0, 3).map((scene, index) => (
                    <div key={scene.id} className="flex gap-3 rounded-lg border border-slate-200 p-3">
                      <div className="h-7 w-7 shrink-0 rounded-md bg-slate-900 text-white flex items-center justify-center text-xs font-bold">
                        {index + 1}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900">{scene.title}</div>
                        <div className="mt-1 text-xs text-slate-600 line-clamp-2">{scene.shortExplanation}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <aside className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-5 h-fit">
            <div>
              <h3 className="text-base font-bold text-slate-900">Sharing options</h3>
              <p className="mt-1 text-xs text-slate-600">
                Private links require the secret owner token. Public and unlisted links use lesson access records.
              </p>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-xs font-bold text-slate-600 mb-2">Who can open this lesson</legend>
              {[
                { id: 'public' as const, label: 'Public', icon: Globe, note: 'Discoverable if the lesson URL is indexed or shared.' },
                { id: 'unlisted' as const, label: 'Unlisted', icon: Unlock, note: 'Anyone with the link can open it.' },
                { id: 'private' as const, label: 'Private', icon: Lock, note: 'Only the owner link containing the secret token.' },
              ].map((option) => {
                const Icon = option.icon;
                return (
                  <label
                    key={option.id}
                    className={`flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors ${
                      visibility === option.id
                        ? 'border-indigo-300 bg-indigo-50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="share-visibility"
                      value={option.id}
                      checked={visibility === option.id}
                      onChange={() => setVisibility(option.id)}
                      className="sr-only"
                    />
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700" />
                    <span>
                      <span className="block text-sm font-semibold text-slate-900">{option.label}</span>
                      <span className="block mt-0.5 text-xs text-slate-600">{option.note}</span>
                    </span>
                  </label>
                );
              })}
            </fieldset>

            {shareError && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
                {shareError}
              </div>
            )}

            <button
              type="button"
              onClick={createLessonShare}
              disabled={creatingShare}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-800 hover:bg-indigo-900 disabled:opacity-50 px-4 py-3 text-sm font-semibold text-white"
            >
              <Share2 className="h-4 w-4" />
              {creatingShare ? 'Creating link...' : 'Create shareable lesson link'}
            </button>

            {(shareUrl || lessonUrl) && (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-xs font-bold text-slate-500">Share link</div>
                <div className="max-h-20 overflow-auto break-all rounded border border-slate-200 bg-white p-2 font-mono text-[11px] text-slate-700">
                  {shareUrl || lessonUrl}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => copyText(shareUrl || lessonUrl)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(`${activeLesson.title} — ${activeLesson.learningObjective}\n${shareUrl || lessonUrl}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    Other apps
                  </button>
                  <a
                    href={shareUrl || lessonUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Preview
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            )}

            <div className="flex items-start gap-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
              <Users className="h-4 w-4 shrink-0 text-slate-500" />
              <p>
                Registered-member permissions require authentication and member accounts, which are not present in this project.
                Private links provide owner-only protection now; it is not a substitute for account-based member access.
              </p>
            </div>
          </aside>
        </section>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-sm font-semibold text-slate-800">No lesson is open</p>
          <p className="mt-1 text-xs text-slate-600">Open or generate a lesson before creating a lesson-specific share link.</p>
        </div>
      )}

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-slate-900 text-white shrink-0">
            <FolderArchive className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Export Complete Source Code</h2>
            <p className="text-sm text-slate-600 mt-1">
              Download the frontend, backend, configuration and project files without packaging secrets.
            </p>
          </div>
        </div>

        {downloadError && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
            {downloadError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={downloading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold"
          >
            {downloading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <Download className="h-4 w-4" />}
            {downloading ? 'Packaging ZIP...' : 'Download Project ZIP'}
          </button>
          {info && (
            <span className="text-xs font-mono text-slate-500">
              {info.exportFileCount} files · <Code2 className="inline h-3.5 w-3.5" />
            </span>
          )}
        </div>
      </section>
    </div>
  );
};
