import { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  MessageCircle,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Store,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, parseJsonSafe } from '../../lib/api-client';
import { trackActivityEvent } from '../../lib/activity-tracker';
import {
  PIPELINE_STAGES,
  normalizeUaePhone,
  parseFreeformOrCsvContacts,
  sanitizeSpreadsheetCell,
  type PipelineStage,
} from '../../lib/merchant-utils';
import type { Lang } from '../../i18n';
import { formatAedNum, type MerchantRow } from './types';

interface MerchantsTabProps {
  lang: Lang;
  onChanged?: () => void;
}

interface ImportPreviewItem {
  rowIndex: number;
  name: string;
  phoneRaw: string;
  phoneE164: string | null;
  phoneType: string;
  category: string;
  emirate: string;
  status: 'ready' | 'duplicate' | 'error';
  statusReason: string;
  raw: Record<string, string>;
}

export function MerchantsTab({ lang, onChanged }: MerchantsTabProps) {
  const [merchants, setMerchants] = useState<MerchantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [emirateFilter, setEmirateFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    merchant: MerchantRow;
    activities: Array<{ id: string; activity_type: string; subject: string; body: string; due_date: string | null; completed: boolean; created_at: string }>;
    orders: Array<{ id: string; tracking_no: string; order_date: string; area: string | null; cod_amount_fils: number; order_status: string }>;
  } | null>(null);

  // Add merchant form
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmirate, setNewEmirate] = useState('Dubai');
  const [newCity, setNewCity] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newNotes, setNewNotes] = useState('');

  // Import state
  const [importText, setImportText] = useState('');
  const [importFilename, setImportFilename] = useState('pasted-contacts.csv');
  const [importSourceType, setImportSourceType] = useState<'csv' | 'xlsx' | 'vcf' | 'paste'>('paste');
  const [importRows, setImportRows] = useState<Array<Record<string, string>>>([]);
  const [importPreview, setImportPreview] = useState<{
    totalRows: number;
    readyCount: number;
    duplicateCount: number;
    errorCount: number;
    preview: ImportPreviewItem[];
  } | null>(null);
  const [importing, setImporting] = useState(false);

  // Activity form inside detail drawer
  const [actType, setActType] = useState<'note' | 'call' | 'whatsapp' | 'task'>('note');
  const [actSubject, setActSubject] = useState('');
  const [actDue, setActDue] = useState('');

  async function loadMerchants() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/merchants', { lang });
      const json = await parseJsonSafe<{ merchants: MerchantRow[] }>(res, lang);
      setMerchants(json.merchants ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load merchants');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadMerchants();
  }, []);

  async function openDetail(id: string) {
    setSelectedId(id);
    try {
      const res = await apiFetch(`/api/merchants/${id}`, { lang });
      const json = await parseJsonSafe<NonNullable<typeof detail>>(res, lang);
      setDetail(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load merchant details');
    }
  }

  const emirates = useMemo(() => {
    const s = new Set(merchants.map((m) => m.emirate).filter(Boolean));
    return Array.from(s).sort();
  }, [merchants]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return merchants.filter((m) => {
      if (emirateFilter !== 'all' && m.emirate !== emirateFilter) return false;
      if (stageFilter !== 'all' && m.pipeline_stage !== stageFilter) return false;
      if (typeFilter !== 'all' && m.phone_type !== typeFilter) return false;
      if (!q) return true;
      return [m.name, m.phone_e164, m.phone_raw, m.category, m.emirate, m.city, m.neighborhood, m.notes]
        .some((v) => String(v ?? '').toLowerCase().includes(q));
    });
  }, [merchants, search, emirateFilter, stageFilter, typeFilter]);

  const summary = useMemo(() => {
    let businessCount = 0;
    let activeCount = 0;
    let ordersSum = 0;
    for (const m of merchants) {
      if (m.phone_type === 'business') businessCount++;
      if (
        m.pipeline_stage === 'active_merchant' ||
        m.pipeline_stage === 'registered_partner' ||
        m.pipeline_stage === 'registration_in_progress' ||
        m.pipeline_stage === 'interested'
      ) {
        activeCount++;
      }
      ordersSum += Number(m.order_count ?? 0);
    }
    return {
      total: merchants.length,
      businessCount,
      activeCount,
      ordersSum,
    };
  }, [merchants]);

  const hasActiveFilters =
    search.trim().length > 0 || emirateFilter !== 'all' || stageFilter !== 'all' || typeFilter !== 'all';

  function resetFilters() {
    setSearch('');
    setEmirateFilter('all');
    setStageFilter('all');
    setTypeFilter('all');
  }

  function handleCopyPhone(id: string, phone: string) {
    if (!phone) return;
    void navigator.clipboard?.writeText(phone).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    });
  }

  async function handleCreateMerchant(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/merchants', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          phoneRaw: newPhone || undefined,
          emirate: newEmirate,
          city: newCity || undefined,
          category: newCategory || undefined,
          notes: newNotes || undefined,
        }),
      });
      await parseJsonSafe(res, lang);
      setNewName('');
      setNewPhone('');
      setNewCity('');
      setNewCategory('');
      setNewNotes('');
      setShowAdd(false);
      setNotice(lang === 'ar' ? 'تمت إضافة التاجر بنجاح.' : 'Merchant added successfully.');
      await loadMerchants();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add merchant');
    }
  }

  async function handleFileUpload(file: File) {
    setError(null);
    setImportFilename(file.name);
    const lower = file.name.toLowerCase();
    try {
      let rows: Array<Record<string, string>> = [];
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        setImportSourceType('xlsx');
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
        rows = rawJson.map((r) => {
          const out: Record<string, string> = {};
          for (const [k, v] of Object.entries(r)) out[k] = String(v ?? '').trim();
          return out;
        });
      } else {
        const text = await file.text();
        setImportSourceType(lower.endsWith('.vcf') ? 'vcf' : 'csv');
        rows = parseFreeformOrCsvContacts(text);
      }
      setImportRows(rows);
      if (rows.length === 0) {
        setError(lang === 'ar' ? 'لم يتم العثور على صفوف صالحة في الملف.' : 'No valid rows detected in file.');
        return;
      }
      const res = await apiFetch('/api/merchants/import/preview', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, sourceType: lower.endsWith('.xlsx') ? 'xlsx' : lower.endsWith('.vcf') ? 'vcf' : 'csv', rows }),
      });
      const preview = await parseJsonSafe<NonNullable<typeof importPreview>>(res, lang);
      setImportPreview(preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import preview failed');
    }
  }

  async function handlePreviewPaste() {
    setError(null);
    const rows = parseFreeformOrCsvContacts(importText);
    setImportRows(rows);
    if (rows.length === 0) {
      setError(lang === 'ar' ? 'الرجاء لصق بيانات صالحة.' : 'Please paste valid contact rows.');
      return;
    }
    try {
      const res = await apiFetch('/api/merchants/import/preview', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: importFilename, sourceType: 'paste', rows }),
      });
      const preview = await parseJsonSafe<NonNullable<typeof importPreview>>(res, lang);
      setImportPreview(preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview failed');
    }
  }

  async function handleCommitImport() {
    if (importRows.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      const res = await apiFetch('/api/merchants/import/commit', {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: importFilename, sourceType: importSourceType, rows: importRows }),
      });
      const out = await parseJsonSafe<{ importedCount: number; duplicateCount: number; errorCount: number }>(res, lang);
      setNotice(
        lang === 'ar'
          ? `تم الاستيراد: ${out.importedCount} جديد · ${out.duplicateCount} مكرر · ${out.errorCount} خطأ.`
          : `Import completed: ${out.importedCount} added · ${out.duplicateCount} duplicates · ${out.errorCount} errors.`,
      );
      setImportPreview(null);
      setImportRows([]);
      setImportText('');
      setShowImport(false);
      await loadMerchants();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Commit failed');
    } finally {
      setImporting(false);
    }
  }

  function handleExportExcel() {
    const data = filtered.map((m) => ({
      Name: sanitizeSpreadsheetCell(m.name),
      Phone_E164: sanitizeSpreadsheetCell(m.phone_e164 ?? m.phone_raw ?? ''),
      Type: m.phone_type,
      Category: sanitizeSpreadsheetCell(m.category),
      Confidence: m.category_confidence,
      Emirate: sanitizeSpreadsheetCell(m.emirate),
      City: sanitizeSpreadsheetCell(m.city ?? ''),
      Stage: m.pipeline_stage,
      Priority: m.priority,
      Orders: m.order_count ?? 0,
      Eligible_Orders: m.eligible_order_count ?? 0,
      Consent: m.consent_status,
      Suppressed: m.is_suppressed ? 'YES' : 'NO',
      Source: sanitizeSpreadsheetCell(m.lead_source),
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Merchants');
    XLSX.writeFile(wb, `merchants-export-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  async function handleStageUpdate(merchantId: string, nextStage: PipelineStage) {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/merchants/${merchantId}`, {
        method: 'PATCH',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pipelineStage: nextStage }),
      });
      await parseJsonSafe(res, lang);
      await loadMerchants();
      if (selectedId === merchantId) await openDetail(merchantId);
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update stage');
    }
  }

  async function handleAddActivity(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !actSubject.trim()) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/merchants/${selectedId}/activities`, {
        method: 'POST',
        lang,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activityType: actType,
          subject: actSubject.trim(),
          dueDate: actType === 'task' && actDue ? actDue : null,
        }),
      });
      await parseJsonSafe(res, lang);
      setActSubject('');
      setActDue('');
      await openDetail(selectedId);
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log activity');
    }
  }

  return (
    <div className="space-y-5">
      {/* Live Summary KPI Strip */}
      <section className="grid grid-cols-2 divide-y divide-[#E4E7EC] overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white dark:divide-[#232733] dark:border-[#232733] dark:bg-[#12151C] lg:grid-cols-4 lg:divide-x lg:divide-y-0 lg:rtl:divide-x-reverse">
        {[
          { labelAr: 'إجمالي التجار', labelEn: 'Total Merchants', value: summary.total },
          { labelAr: 'جهات تجارية موثقة', labelEn: 'Business Contacts', value: summary.businessCount },
          { labelAr: 'مهتمون / قيد التفعيل', labelEn: 'Interested / Active', value: summary.activeCount },
          { labelAr: 'إجمالي الطلبات المرتبطة', labelEn: 'Linked Orders', value: summary.ordersSum },
        ].map((kpi, idx) => (
          <div key={idx} className="p-4 sm:px-5">
            <div className="text-xs text-[#667085] dark:text-[#98A2B3]">{lang === 'ar' ? kpi.labelAr : kpi.labelEn}</div>
            <div className="font-num mt-1 text-2xl font-extrabold tracking-tight text-[#14171D] dark:text-white">
              {kpi.value}
            </div>
          </div>
        ))}
      </section>

      {/* Toolbar */}
      <section className="flex flex-col gap-3 rounded-2xl border border-[#E4E7EC] bg-white p-4 dark:border-[#232733] dark:bg-[#12151C] lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[210px] flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8683]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'ar' ? 'بحث بالاسم، الرقم، النشاط، الإمارة...' : 'Search name, phone, category, city...'}
              className="min-h-[40px] w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] pe-3 ps-9 text-xs text-[#231F20] focus:border-[#D4202A] focus:outline-none dark:border-[#343846] dark:bg-[#0D0E12] dark:text-[#F4F1EF]"
            />
          </div>
          <select
            value={emirateFilter}
            onChange={(e) => setEmirateFilter(e.target.value)}
            className="min-h-[40px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]"
          >
            <option value="all">{lang === 'ar' ? 'كل الإمارات' : 'All Emirates'}</option>
            {emirates.map((em) => <option key={em} value={em}>{em}</option>)}
          </select>
          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            className="min-h-[40px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]"
          >
            <option value="all">{lang === 'ar' ? 'كل المراحل' : 'All Stages'}</option>
            {PIPELINE_STAGES.map((s) => (
              <option key={s.code} value={s.code}>{lang === 'ar' ? s.labelAr : s.labelEn}</option>
            ))}
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="min-h-[40px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]"
          >
            <option value="all">{lang === 'ar' ? 'كل التصنيفات' : 'All Types'}</option>
            <option value="business">{lang === 'ar' ? 'تجاري' : 'Business'}</option>
            <option value="personal">{lang === 'ar' ? 'شخصي/وسيط' : 'Personal/Review'}</option>
            <option value="unknown">{lang === 'ar' ? 'غير محدد' : 'Unknown'}</option>
          </select>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#C81D25] transition-colors hover:bg-[#C81D25]/10 dark:text-[#F05259]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{lang === 'ar' ? 'مسح الفلاتر' : 'Reset'}</span>
            </button>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DCD2CE] px-3 text-xs font-semibold hover:border-[#D4202A] dark:border-[#343846]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{lang === 'ar' ? 'تصدير Excel' : 'Export Excel'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowImport((v) => !v)}
            className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D4202A]/40 bg-[#D4202A]/10 px-3 text-xs font-semibold text-[#8F1017] hover:bg-[#D4202A]/15 dark:text-[#FF8A8E]"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{lang === 'ar' ? 'استيراد XLSX/CSV/VCF' : 'Import XLSX/CSV/VCF'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#D4202A] px-3.5 text-xs font-bold text-white hover:bg-[#B81922]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{lang === 'ar' ? 'إضافة تاجر' : 'Add Merchant'}</span>
          </button>
        </div>
      </section>

      {error && <div role="alert" className="rounded-lg border border-[#D4202A] bg-[#D4202A]/10 px-4 py-2.5 text-xs font-semibold text-[#8F1017] dark:text-[#FF8A8E]">{error}</div>}
      {notice && <div className="rounded-lg border border-[#1FA855] bg-[#1FA855]/10 px-4 py-2.5 text-xs font-semibold text-[#146B37] dark:text-[#6EE7A0]">{notice}</div>}

      {/* Add Merchant Inline Panel */}
      {showAdd && (
        <form onSubmit={handleCreateMerchant} className="grid grid-cols-1 gap-3 rounded-xl border border-[#D4202A]/40 bg-white p-5 dark:bg-[#15171E] sm:grid-cols-3">
          <div className="sm:col-span-3 flex items-center justify-between">
            <h3 className="text-sm font-bold">{lang === 'ar' ? 'إضافة تاجر جديد يدوياً' : 'Add New Merchant Manually'}</h3>
            <button type="button" onClick={() => setShowAdd(false)} className="text-[#8E8683] hover:text-[#D4202A]"><X className="h-4 w-4" /></button>
          </div>
          <input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={lang === 'ar' ? 'اسم المتجر / التاجر *' : 'Merchant / Business Name *'} className="min-h-[40px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
          <input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} dir="ltr" placeholder="05XXXXXXXX / +971..." className="font-code min-h-[40px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
          <select value={newEmirate} onChange={(e) => setNewEmirate(e.target.value)} className="min-h-[40px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]">
            {['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Ras Al Khaimah', 'Fujairah', 'Umm Al Quwain'].map((e) => <option key={e} value={e}>{e}</option>)}
          </select>
          <input value={newCity} onChange={(e) => setNewCity(e.target.value)} placeholder={lang === 'ar' ? 'المنطقة / الحي (اختياري)' : 'City / Area (optional)'} className="min-h-[40px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
          <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder={lang === 'ar' ? 'التصنيف (عطور، عبايات...)' : 'Category (Perfumes, Fashion...)'} className="min-h-[40px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
          <input value={newNotes} onChange={(e) => setNewNotes(e.target.value)} placeholder={lang === 'ar' ? 'ملاحظات' : 'Notes'} className="min-h-[40px] rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-3 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button type="submit" className="min-h-[40px] rounded-lg bg-[#D4202A] px-5 text-xs font-bold text-white hover:bg-[#B81922]">{lang === 'ar' ? 'حفظ التاجر' : 'Save Merchant'}</button>
          </div>
        </form>
      )}

      {/* Import Center Panel */}
      {showImport && (
        <section className="space-y-4 rounded-xl border border-[#D4202A]/40 bg-white p-5 dark:bg-[#15171E]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-[#D4202A]" />
              <h3 className="text-sm font-bold">
                {lang === 'ar' ? 'مركز استيراد البيانات مع التوحيد وكشف التكرار' : 'Data Import Center (UAE E.164 Normalization & Dedup)'}
              </h3>
            </div>
            <button type="button" onClick={() => setShowImport(false)} className="text-[#8E8683] hover:text-[#D4202A]"><X className="h-4 w-4" /></button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#5A4F4B] dark:text-[#BDB4B0]">
                {lang === 'ar' ? 'رفع ملف Excel (.xlsx) أو CSV أو جهات اتصال (.vcf)' : 'Upload Excel (.xlsx), CSV, or vCard (.vcf)'}
              </label>
              <input
                type="file"
                accept=".xlsx,.xls,.csv,.vcf,.txt"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileUpload(f);
                }}
                className="block w-full rounded-lg border border-dashed border-[#DCD2CE] p-3 text-xs dark:border-[#343846]"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#5A4F4B] dark:text-[#BDB4B0]">
                {lang === 'ar' ? 'أو الصق قائمة الأسماء والأرقام مباشرة (سطر لكل تاجر)' : 'Or paste bulk rows (one merchant per line)'}
              </label>
              <textarea
                rows={4}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={'Al Noor Perfumes, 0501234567, Perfumes, Dubai\nSharjah Abaya House\t+971551234567'}
                className="font-code w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] p-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]"
              />
              <button
                type="button"
                onClick={() => void handlePreviewPaste()}
                className="rounded-lg border border-[#DCD2CE] px-3 py-1.5 text-xs font-semibold hover:border-[#D4202A] dark:border-[#343846]"
              >
                {lang === 'ar' ? 'معاينة قبل الحفظ' : 'Preview Before Saving'}
              </button>
            </div>
          </div>

          {importPreview && (
            <div className="space-y-3 border-t border-[#E5DCD9] pt-4 dark:border-[#2A2D37]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-num space-x-4 rtl:space-x-reverse">
                  <span>{lang === 'ar' ? 'الإجمالي:' : 'Total:'} <strong>{importPreview.totalRows}</strong></span>
                  <span className="text-[#1FA855]">{lang === 'ar' ? 'جاهز للاستيراد:' : 'Ready:'} <strong>{importPreview.readyCount}</strong></span>
                  <span className="text-[#D97706]">{lang === 'ar' ? 'مكرر:' : 'Duplicates:'} <strong>{importPreview.duplicateCount}</strong></span>
                  <span className="text-[#D4202A]">{lang === 'ar' ? 'أخطاء:' : 'Errors:'} <strong>{importPreview.errorCount}</strong></span>
                </div>
                <button
                  type="button"
                  disabled={importing || importPreview.readyCount === 0}
                  onClick={() => void handleCommitImport()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1FA855] px-4 text-xs font-bold text-white hover:bg-[#178744] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{importing ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : (lang === 'ar' ? `اعتماد واستيراد ${importPreview.readyCount} تاجر` : `Commit ${importPreview.readyCount} Ready Rows`)}</span>
                </button>
              </div>
              <div className="max-h-56 overflow-auto rounded-lg border border-[#E5DCD9] dark:border-[#2A2D37]">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-[#F8F6F5] dark:bg-[#0D0E12]">
                    <tr>
                      <th className="px-2.5 py-2 text-start">#</th>
                      <th className="px-2.5 py-2 text-start">{lang === 'ar' ? 'الاسم' : 'Name'}</th>
                      <th className="px-2.5 py-2 text-start">{lang === 'ar' ? 'الهاتف الموحد' : 'Normalized E.164'}</th>
                      <th className="px-2.5 py-2 text-start">{lang === 'ar' ? 'التصنيف' : 'Category'}</th>
                      <th className="px-2.5 py-2 text-start">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE8E5] dark:divide-[#232630]">
                    {importPreview.preview.slice(0, 60).map((p) => (
                      <tr key={p.rowIndex}>
                        <td className="font-num px-2.5 py-1.5">{p.rowIndex}</td>
                        <td className="px-2.5 py-1.5 font-medium">{p.name}</td>
                        <td className="font-code px-2.5 py-1.5" dir="ltr">{p.phoneE164 ?? p.phoneRaw ?? '—'}</td>
                        <td className="px-2.5 py-1.5">{p.category}</td>
                        <td className={`px-2.5 py-1.5 font-semibold ${p.status === 'ready' ? 'text-[#1FA855]' : p.status === 'duplicate' ? 'text-[#D97706]' : 'text-[#D4202A]'}`}>
                          {p.status} {p.statusReason ? `— ${p.statusReason}` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Main Merchants Table + Detail Drawer Split */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className={`overflow-hidden rounded-xl border border-[#E5DCD9] bg-white dark:border-[#2A2D37] dark:bg-[#15171E] ${selectedId ? 'xl:col-span-8' : 'xl:col-span-12'}`}>
          <div className="flex items-center justify-between border-b border-[#E5DCD9] px-4 py-3 text-xs text-[#6B5F5C] dark:border-[#2A2D37] dark:text-[#A49B98]">
            <span className="font-num">
              {lang === 'ar' ? `عرض ${filtered.length} من أصل ${merchants.length} تاجر` : `Showing ${filtered.length} of ${merchants.length} merchants`}
            </span>
          </div>
          <div className="max-h-[560px] overflow-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-[#F8F6F5] text-[#5A4F4B] dark:bg-[#0D0E12] dark:text-[#BDB4B0]">
                <tr>
                  <th className="px-3 py-2.5 text-start font-semibold">{lang === 'ar' ? 'التاجر' : 'Merchant'}</th>
                  <th className="px-3 py-2.5 text-start font-semibold">{lang === 'ar' ? 'الهاتف' : 'Phone'}</th>
                  <th className="px-3 py-2.5 text-start font-semibold">{lang === 'ar' ? 'التصنيف' : 'Category'}</th>
                  <th className="px-3 py-2.5 text-start font-semibold">{lang === 'ar' ? 'الإمارة / المنطقة' : 'Location'}</th>
                  <th className="px-3 py-2.5 text-start font-semibold">{lang === 'ar' ? 'المرحلة' : 'Stage'}</th>
                  <th className="px-3 py-2.5 text-end font-semibold">{lang === 'ar' ? 'طلبات' : 'Orders'}</th>
                  <th className="px-3 py-2.5 text-end font-semibold">{lang === 'ar' ? 'إجراء' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE8E5] dark:divide-[#232630]">
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={`skel-${i}`}>
                      <td colSpan={7} className="px-4 py-3.5">
                        <div className="h-4 w-full animate-pulse rounded bg-[#EAECF0] dark:bg-[#1F2430]" />
                      </td>
                    </tr>
                  ))
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-14 text-center">
                      <div className="mx-auto flex max-w-sm flex-col items-center gap-3">
                        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#F2F4F7] text-[#667085] dark:bg-[#191D27] dark:text-[#98A2B3]">
                          <Store className="h-5 w-5" />
                        </div>
                        <div className="space-y-1">
                          <div className="text-sm font-bold text-[#14171D] dark:text-white">
                            {hasActiveFilters
                              ? lang === 'ar' ? 'لا توجد نتائج مطابقة للفلاتر' : 'No merchants match your filters'
                              : lang === 'ar' ? 'لا يوجد تجار مسجلون بعد' : 'No merchants yet'}
                          </div>
                          <p className="text-xs text-[#667085] dark:text-[#98A2B3]">
                            {hasActiveFilters
                              ? lang === 'ar' ? 'جرّب تعديل البحث أو مسح الفلاتر لعرض جميع السجلات.' : 'Try clearing your search or filters to view all merchants.'
                              : lang === 'ar' ? 'ابدأ بإضافة تاجر يدوياً أو استيراد قائمة Excel / CSV / VCF.' : 'Add a merchant manually or import an Excel, CSV, or vCard list.'}
                          </p>
                        </div>
                        <div className="flex flex-wrap justify-center gap-2 pt-1">
                          {hasActiveFilters ? (
                            <button
                              type="button"
                              onClick={resetFilters}
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#D0D5DD] px-3.5 text-xs font-semibold hover:border-[#C81D25] dark:border-[#2C3242]"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>{lang === 'ar' ? 'مسح الفلاتر' : 'Clear Filters'}</span>
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setShowAdd(true)}
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#C81D25] px-3.5 text-xs font-bold text-white hover:bg-[#A9161D]"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                <span>{lang === 'ar' ? 'إضافة تاجر' : 'Add Merchant'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setShowImport(true)}
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#D0D5DD] px-3.5 text-xs font-semibold hover:border-[#C81D25] dark:border-[#2C3242]"
                              >
                                <Upload className="h-3.5 w-3.5" />
                                <span>{lang === 'ar' ? 'استيراد ملف' : 'Import File'}</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filtered.map((m) => {
                    const wa = normalizeUaePhone(m.phone_e164 ?? m.phone_raw).waDigits;
                    const displayPhone = m.phone_e164 ?? m.phone_raw ?? '';
                    return (
                      <tr
                        key={m.id}
                        onClick={() => void openDetail(m.id)}
                        className={`cursor-pointer transition-colors hover:bg-[#F9FAFB] dark:hover:bg-[#191D27] ${
                          selectedId === m.id ? 'bg-[#C81D25]/6 dark:bg-[#C81D25]/12' : ''
                        }`}
                      >
                        <td className="px-3.5 py-3">
                          <div className="font-semibold text-[#14171D] dark:text-[#F4F5F7]">{m.name}</div>
                          <div className="text-[11px] text-[#667085] dark:text-[#98A2B3]">
                            {m.phone_type} · {m.lead_source}
                            {m.is_suppressed ? (lang === 'ar' ? ' · موقوف (Opt-Out)' : ' · Suppressed') : ''}
                          </div>
                        </td>
                        <td className="px-3.5 py-3" onClick={(e) => e.stopPropagation()}>
                          {displayPhone ? (
                            <div className="inline-flex items-center gap-1.5" dir="ltr">
                              <span className="font-code text-xs">{displayPhone}</span>
                              <button
                                type="button"
                                onClick={() => handleCopyPhone(m.id, displayPhone)}
                                aria-label={lang === 'ar' ? 'نسخ الرقم' : 'Copy phone'}
                                className="rounded p-1 text-[#667085] transition-colors hover:bg-[#EAECF0] hover:text-[#14171D] dark:hover:bg-[#232733] dark:hover:text-white"
                              >
                                {copiedId === m.id ? <Check className="h-3.5 w-3.5 text-[#179A4B]" /> : <Copy className="h-3.5 w-3.5" />}
                              </button>
                            </div>
                          ) : '—'}
                        </td>
                        <td className="px-3.5 py-3">
                          <div>{m.category}</div>
                          {m.category_confidence === 'estimated' && (
                            <div className="text-[10px] text-[#B45309] dark:text-[#FBBF24]">{lang === 'ar' ? 'تقديري' : 'estimated'}</div>
                          )}
                        </td>
                        <td className="px-3.5 py-3">{m.emirate}{m.neighborhood ? ` · ${m.neighborhood}` : ''}</td>
                        <td className="px-3.5 py-3" onClick={(e) => e.stopPropagation()}>
                          <select
                            value={m.pipeline_stage}
                            onChange={(e) => void handleStageUpdate(m.id, e.target.value as PipelineStage)}
                            className="rounded-lg border border-[#D0D5DD] bg-transparent px-2 py-1 text-[11px] font-medium focus:border-[#C81D25] focus:outline-none dark:border-[#2C3242]"
                          >
                            {PIPELINE_STAGES.map((s) => (
                              <option key={s.code} value={s.code} className="bg-white text-[#14171D] dark:bg-[#12151C] dark:text-[#F4F5F7]">
                                {lang === 'ar' ? s.labelAr : s.labelEn}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="font-num px-3.5 py-3 text-end font-semibold">{m.order_count ?? 0}</td>
                        <td className="px-3.5 py-3 text-end" onClick={(e) => e.stopPropagation()}>
                          {wa && !m.is_suppressed ? (
                            <div className="inline-flex items-center gap-1">
                              <a
                                href={`https://wa.me/${wa}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={lang === 'ar' ? 'فتح واتساب' : 'Open WhatsApp'}
                                title={lang === 'ar' ? 'فتح واتساب' : 'Open WhatsApp'}
                                onClick={() =>
                                  trackActivityEvent({
                                    eventType: 'whatsapp_opened',
                                    merchantId: m.id,
                                    merchantName: m.name,
                                    channel: 'whatsapp',
                                    page: 'merchants',
                                  })
                                }
                                className="rounded-lg p-1.5 text-[#179A4B] transition-colors hover:bg-[#179A4B]/10"
                              >
                                <MessageCircle className="h-4 w-4" />
                              </a>
                              <a
                                href={`tel:+${wa}`}
                                aria-label={lang === 'ar' ? 'اتصال' : 'Call'}
                                onClick={() =>
                                  trackActivityEvent({
                                    eventType: 'call_clicked',
                                    merchantId: m.id,
                                    merchantName: m.name,
                                    channel: 'phone',
                                    page: 'merchants',
                                  })
                                }
                                className="rounded-lg p-1.5 text-[#667085] transition-colors hover:bg-[#EAECF0] dark:text-[#98A2B3] dark:hover:bg-[#232733]"
                              >
                                <Phone className="h-4 w-4" />
                              </a>
                            </div>
                          ) : '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Merchant Detail Drawer */}
        {selectedId && detail && (
          <aside className="space-y-4 rounded-xl border border-[#E5DCD9] bg-white p-5 dark:border-[#2A2D37] dark:bg-[#15171E] xl:col-span-4">
            <div className="flex items-start justify-between gap-2 border-b border-[#E5DCD9] pb-3 dark:border-[#2A2D37]">
              <div>
                <h3 className="text-base font-bold text-[#231F20] dark:text-[#F4F1EF]">{detail.merchant.name}</h3>
                <p className="font-code text-xs text-[#6B5F5C] dark:text-[#A49B98]" dir="ltr">
                  {detail.merchant.phone_e164 ?? detail.merchant.phone_raw ?? 'No phone'}
                </p>
              </div>
              <button type="button" onClick={() => { setSelectedId(null); setDetail(null); }} className="text-[#8E8683] hover:text-[#D4202A]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div><span className="text-[#8E8683]">{lang === 'ar' ? 'الإمارة:' : 'Emirate:'}</span> <strong>{detail.merchant.emirate}</strong></div>
              <div><span className="text-[#8E8683]">{lang === 'ar' ? 'النشاط:' : 'Category:'}</span> <strong>{detail.merchant.category}</strong></div>
              <div><span className="text-[#8E8683]">{lang === 'ar' ? 'المصدر:' : 'Source:'}</span> <span className="break-all">{detail.merchant.lead_source}</span></div>
              <div><span className="text-[#8E8683]">{lang === 'ar' ? 'الموافقة:' : 'Consent:'}</span> <strong>{detail.merchant.consent_status}</strong></div>
            </div>

            {detail.merchant.notes && (
              <p className="rounded-lg bg-[#F8F6F5] p-3 text-xs leading-relaxed text-[#5A4F4B] dark:bg-[#0D0E12] dark:text-[#BDB4B0]">
                {detail.merchant.notes}
              </p>
            )}

            {/* Quick Log Activity / Task */}
            <form onSubmit={handleAddActivity} className="space-y-2 border-t border-[#E5DCD9] pt-3 dark:border-[#2A2D37]">
              <div className="text-xs font-bold">{lang === 'ar' ? 'تسجيل ملاحظة / مكالمة / مهمة متابعة' : 'Log Note / Call / Follow-Up Task'}</div>
              <div className="flex gap-2">
                <select value={actType} onChange={(e) => setActType(e.target.value as typeof actType)} className="rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2 text-xs dark:border-[#343846] dark:bg-[#0D0E12]">
                  <option value="note">{lang === 'ar' ? 'ملاحظة' : 'Note'}</option>
                  <option value="call">{lang === 'ar' ? 'مكالمة' : 'Call'}</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="task">{lang === 'ar' ? 'مهمة' : 'Task'}</option>
                </select>
                <input required value={actSubject} onChange={(e) => setActSubject(e.target.value)} placeholder={lang === 'ar' ? 'تفاصيل مختصرة...' : 'Summary...'} className="min-h-[36px] flex-1 rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
              </div>
              {actType === 'task' && (
                <input type="date" value={actDue} onChange={(e) => setActDue(e.target.value)} className="min-h-[34px] w-full rounded-lg border border-[#DCD2CE] bg-[#F8F6F5] px-2.5 text-xs dark:border-[#343846] dark:bg-[#0D0E12]" />
              )}
              <button type="submit" className="min-h-[34px] w-full rounded-lg bg-[#231F20] text-xs font-semibold text-white hover:bg-[#3A3436] dark:bg-[#D4202A]">
                {lang === 'ar' ? 'إضافة للسجل' : 'Add to Timeline'}
              </button>
            </form>

            {/* Orders linked to merchant */}
            {detail.orders.length > 0 && (
              <div className="space-y-2 border-t border-[#E5DCD9] pt-3 dark:border-[#2A2D37]">
                <div className="text-xs font-bold">{lang === 'ar' ? `الطلبات المرتبطة (${detail.orders.length})` : `Linked Orders (${detail.orders.length})`}</div>
                <div className="max-h-36 space-y-1 overflow-auto text-[11px]">
                  {detail.orders.map((o) => (
                    <div key={o.id} className="flex items-center justify-between rounded bg-[#F8F6F5] px-2.5 py-1.5 dark:bg-[#0D0E12]">
                      <span className="font-code">{o.tracking_no}</span>
                      <span className="font-num">{formatAedNum(o.cod_amount_fils)} · {o.order_status}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Activity Timeline */}
            <div className="space-y-2 border-t border-[#E5DCD9] pt-3 dark:border-[#2A2D37]">
              <div className="text-xs font-bold">{lang === 'ar' ? 'سجل التواصل والمهام' : 'Activity Timeline'}</div>
              <div className="max-h-48 space-y-2 overflow-auto">
                {detail.activities.map((a) => (
                  <div key={a.id} className="rounded-lg border border-[#EFE8E5] p-2.5 text-[11px] dark:border-[#232630]">
                    <div className="flex items-center justify-between font-semibold">
                      <span>{a.activity_type.toUpperCase()} — {a.subject}</span>
                      {a.due_date && <span className="font-num text-[#D97706]">{a.due_date.slice(0, 10)}</span>}
                    </div>
                    {a.body && <div className="mt-1 text-[#6B5F5C] dark:text-[#A49B98]">{a.body}</div>}
                  </div>
                ))}
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
