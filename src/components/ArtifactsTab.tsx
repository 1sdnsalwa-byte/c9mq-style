import { useEffect, useState } from 'react';
import { Download, Eye, Search } from 'lucide-react';
import { COPY, type Lang } from '../i18n';
import { parseJsonSafe } from '../lib/api-client';

interface ArtifactItem {
  id: string;
  deliverableNumber: number;
  titleEn: string;
  titleAr: string;
  category: 'architecture' | 'database' | 'accounting' | 'migration' | 'tests';
  relativePath: string;
  mimeType: string;
  exists: boolean;
  sizeBytes: number;
}

interface ArtifactsTabProps {
  lang: Lang;
}

export function ArtifactsTab({ lang }: ArtifactsTabProps) {
  const t = COPY[lang];
  const [artifacts, setArtifacts] = useState<ArtifactItem[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selected, setSelected] = useState<{ item: ArtifactItem; content: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/artifacts', { credentials: 'include' })
      .then((res) => parseJsonSafe<{ artifacts: ArtifactItem[] }>(res, lang))
      .then((data) => {
        if (!active) return;
        setArtifacts(data.artifacts);
        setLoading(false);
        if (data.artifacts.length > 0) {
          void previewArtifact(data.artifacts[0]);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load artifacts');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function previewArtifact(item: ArtifactItem) {
    setPreviewError(null);
    try {
      const res = await fetch(`/api/artifacts/file?id=${encodeURIComponent(item.id)}`, { credentials: 'include' });
      const data = await parseJsonSafe<{ content: string }>(res, lang);
      setSelected({ item, content: data.content });
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : lang === 'ar' ? 'تعذر تحميل معاينة الملف.' : 'Failed to preview file.');
    }
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visible = artifacts.filter((a) => {
    if (filter !== 'all' && a.category !== filter) return false;
    if (!normalizedQuery) return true;
    return [a.titleEn, a.titleAr, a.relativePath, a.category]
      .some((field) => field.toLowerCase().includes(normalizedQuery));
  });

  const categories = [
    { key: 'all', label: t.allCategories },
    { key: 'architecture', label: t.catArchitecture },
    { key: 'database', label: t.catDatabase },
    { key: 'accounting', label: t.catAccounting },
    { key: 'migration', label: t.catMigration },
    { key: 'tests', label: t.catTests },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#101828] dark:text-[#F3EBDD]">{t.artifactsTitle}</h2>
          <p className="mt-1 text-sm text-[#475467] dark:text-[#9BA9BA]">{t.artifactsDesc}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#667085]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={lang === 'ar' ? 'ابحث باسم الملف...' : 'Search filename...'}
              className="min-h-[38px] w-44 rounded-lg border border-[#D0D5DD] bg-white pe-3 ps-8 text-xs text-[#101828] focus:border-[#A87D28] focus:outline-none dark:border-[#29405B] dark:bg-[#0E1C2E] dark:text-[#F3EBDD]"
            />
          </div>

          <div className="flex flex-wrap gap-1 rounded-lg border border-[#D0D5DD] bg-[#EEF2F7] p-1 dark:border-[#29405B] dark:bg-[#0E1C2E]">
            {categories.map((cat) => (
              <button
                key={cat.key}
                type="button"
                onClick={() => setFilter(cat.key)}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  filter === cat.key
                    ? 'bg-[#A87D28] text-white dark:bg-[#D6B36A] dark:text-[#07111F]'
                    : 'text-[#475467] hover:text-[#101828] dark:text-[#9BA9BA] dark:hover:text-[#F3EBDD]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <a
            href="/api/artifacts/bundle.zip"
            className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#A87D28] px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110 dark:bg-[#D6B36A] dark:text-[#07111F]"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span>{t.downloadBundle}</span>
          </a>
        </div>
      </div>

      {loading && (
        <div className="rounded-xl border border-[#D0D5DD] bg-white p-8 text-sm text-[#475467] dark:border-[#29405B] dark:bg-[#0E1C2E] dark:text-[#9BA9BA]">
          Loading Phase 1 deliverables…
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#D34242] bg-white p-6 text-sm text-[#D34242] dark:bg-[#0E1C2E] dark:text-[#FF6B6B]">
          {error}
        </div>
      )}

      {!loading && !error && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-5">
            {visible.length === 0 ? (
              <div className="rounded-xl border border-[#D0D5DD] bg-white p-6 text-center text-xs text-[#667085] dark:border-[#29405B] dark:bg-[#0E1C2E] dark:text-[#8497AE]">
                {lang === 'ar' ? 'لا توجد ملفات مطابقة للبحث.' : 'No matching documents found.'}
              </div>
            ) : (
              visible.map((item) => {
                const isSelected = selected?.item.id === item.id;
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition-colors ${
                      isSelected
                        ? 'border-[#A87D28] bg-[#EEF2F7] dark:border-[#D6B36A] dark:bg-[#13263C]'
                        : 'border-[#D0D5DD] bg-white dark:border-[#29405B] dark:bg-[#0E1C2E]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-[#101828] dark:text-[#F3EBDD]">
                        {String(item.deliverableNumber).padStart(2, '0')}. {lang === 'ar' ? item.titleAr : item.titleEn}
                      </div>
                      <div className="font-code mt-0.5 truncate text-xs text-[#667085] dark:text-[#8497AE]">
                        {item.relativePath} · {(item.sizeBytes / 1024).toFixed(1)} KB
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void previewArtifact(item)}
                        aria-label={`${t.previewFile} ${item.relativePath}`}
                        className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D0D5DD] bg-[#F5F7FA] px-2.5 text-xs font-medium text-[#101828] hover:border-[#A87D28] dark:border-[#29405B] dark:bg-[#07111F] dark:text-[#F3EBDD]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>{t.previewFile}</span>
                      </button>
                      <a
                        href={`/api/artifacts/file?id=${encodeURIComponent(item.id)}&download=1`}
                        className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#A87D28] px-2.5 text-xs font-semibold text-white hover:brightness-110 dark:bg-[#D6B36A] dark:text-[#07111F]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{t.downloadFile}</span>
                      </a>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="space-y-3 lg:col-span-7">
            {previewError && (
              <div role="alert" className="rounded-xl border border-[#D34242] bg-white px-4 py-3 text-xs font-semibold text-[#D34242] dark:bg-[#0E1C2E] dark:text-[#FF6B6B]">
                {previewError}
              </div>
            )}
            {selected && (
              <div className="rounded-xl border border-[#D0D5DD] bg-white dark:border-[#29405B] dark:bg-[#0E1C2E]">
                <div className="flex items-center justify-between gap-3 border-b border-[#E6EAF0] px-4 py-3 dark:border-[#1C3149]">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[#101828] dark:text-[#F3EBDD]">
                      {lang === 'ar' ? selected.item.titleAr : selected.item.titleEn}
                    </div>
                    <div className="font-code truncate text-xs text-[#667085] dark:text-[#8497AE]">
                      {selected.item.relativePath}
                    </div>
                  </div>
                  <a
                    href={`/api/artifacts/file?id=${encodeURIComponent(selected.item.id)}&download=1`}
                    className="whitespace-nowrap rounded-lg border border-[#D0D5DD] px-3 py-1.5 text-xs font-semibold text-[#101828] hover:border-[#A87D28] dark:border-[#29405B] dark:text-[#F3EBDD]"
                  >
                    {t.downloadFile}
                  </a>
                </div>
                <pre
                  dir="ltr"
                  className="font-code max-h-[640px] overflow-auto p-4 text-xs leading-relaxed text-[#101828] dark:text-[#F3EBDD]"
                >
                  {selected.content}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
