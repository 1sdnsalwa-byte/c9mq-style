import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  OCTOBER_2026_HISTORICAL_RULE,
  OCTOBER_2026_PDF_HEADLINE,
  aedToFils,
  filsToAedString,
  reconcileCodTransaction,
  reconcileOrders,
  round1,
  verifyOctober2026,
} from '../packages/accounting/src/index.ts';

export interface StagedImportRow {
  sourceFile: string;
  sourceRow: number;
  workDate: string;
  dayType: 'workday' | 'leave';
  ordersReceived: number;
  ordersDelivered: number;
  ordersReturned: number;
  statedRatePct: number | null;
  statedNetAed: string;
  validationStatus: 'ok' | 'warning' | 'error';
  warnings: string[];
  errors: string[];
}

export interface ExtractedOctoberBundle {
  batchCode: string;
  sourceFile: string;
  fileSha256: string;
  extractedAt: string;
  courier: { employeeCode: string; nameEn: string; nameAr: string };
  ruleId: string;
  rows: StagedImportRow[];
  codBaselineSummary: {
    txDate: string;
    codCollectedAed: string;
    cancelCashAed: string;
    isSummaryBaseline: true;
    note: string;
  };
  verification: {
    passedCount: number;
    totalCount: number;
    allPassed: boolean;
  };
}

export function extractOctoberFromHtml(htmlPath: string): ExtractedOctoberBundle {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const fileSha256 = crypto.createHash('sha256').update(html).digest('hex');

  const rawMatch = /var RAW\s*=\s*(\[[\s\S]*?\]);/.exec(html);
  if (!rawMatch) {
    throw new Error(`Could not locate RAW array in ${htmlPath}`);
  }

  // Parse the numeric/null JSON-compatible array literal safely
  const parsedRaw = JSON.parse(rawMatch[1]) as Array<
    [number, number, number, number, number, number | null, number]
  >;
  if (parsedRaw.length !== 31) {
    throw new Error(`Expected 31 October rows, found ${parsedRaw.length}`);
  }

  const pdfMatch = /cod:\s*([0-9.]+)\s*,\s*cancelled:\s*([0-9.]+)/.exec(html);
  if (!pdfMatch) {
    throw new Error('Could not locate COD / cancelled cash baseline scalars in HTML');
  }
  const codFils = aedToFils(pdfMatch[1]);
  const cancelCashFils = aedToFils(pdfMatch[2]);

  if (
    codFils !== OCTOBER_2026_PDF_HEADLINE.codCollectedFils ||
    cancelCashFils !== OCTOBER_2026_PDF_HEADLINE.cancelCashFils
  ) {
    throw new Error('Extracted COD / Cancel Cash scalars do not match verified PDF baseline');
  }

  const codCheck = reconcileCodTransaction(
    {
      txDate: '2026-10-31',
      codExpectedFils: codFils,
      codCollectedFils: codFils,
      codDepositedFils: 0,
      cancelCashFils,
      codAdjustmentFils: 0,
      isSummaryBaseline: true,
    },
    OCTOBER_2026_HISTORICAL_RULE.cancelCashPolicy,
  );
  if (!codCheck.valid) {
    throw new Error(`COD baseline check failed: ${codCheck.errors.join('; ')}`);
  }

  const sourceFile = path.basename(htmlPath);
  const rows: StagedImportRow[] = parsedRaw.map(([day, work, recv, deliv, ret, statedRate, statedNet], idx) => {
    const workDate = `2026-10-${String(day).padStart(2, '0')}`;
    const orderResult = reconcileOrders(
      {
        ordersReceived: recv,
        ordersDelivered: deliv,
        ordersReturned: ret,
      },
      'strict',
    );
    const computedRate = work === 1 && recv > 0 ? round1((deliv / recv) * 100) : null;
    const errors = [...orderResult.errors];
    if (computedRate !== statedRate) {
      errors.push(`Rate mismatch on ${workDate}: computed ${computedRate} vs stated ${statedRate}`);
    }

    return {
      sourceFile,
      sourceRow: idx + 1,
      workDate,
      dayType: work === 1 ? 'workday' : 'leave',
      ordersReceived: recv,
      ordersDelivered: deliv,
      ordersReturned: ret,
      statedRatePct: statedRate,
      statedNetAed: filsToAedString(aedToFils(statedNet)),
      validationStatus: errors.length > 0 ? 'error' : orderResult.warnings.length > 0 ? 'warning' : 'ok',
      warnings: orderResult.warnings,
      errors,
    };
  });

  const verification = verifyOctober2026(OCTOBER_2026_HISTORICAL_RULE);
  if (!verification.allPassed) {
    const failed = verification.checks.filter((c) => !c.ok).map((c) => c.id);
    throw new Error(`27-check October verification failed on: ${failed.join(', ')}`);
  }

  return {
    batchCode: 'MIG-OCT-2026-HTML-001',
    sourceFile,
    fileSha256,
    extractedAt: new Date().toISOString(),
    courier: {
      employeeCode: 'DRV-001',
      nameEn: 'Mahmoud Saber',
      nameAr: 'محمود صابر',
    },
    ruleId: OCTOBER_2026_HISTORICAL_RULE.id,
    rows,
    codBaselineSummary: {
      txDate: '2026-10-31',
      codCollectedAed: filsToAedString(codFils),
      cancelCashAed: filsToAedString(cancelCashFils),
      isSummaryBaseline: true,
      note: 'Imported as summary baseline only; daily COD breakdown was not present in source HTML.',
    },
    verification: {
      passedCount: verification.checks.filter((c) => c.ok).length,
      totalCount: verification.checks.length,
      allPassed: verification.allPassed,
    },
  };
}

// Run when invoked directly via tsx tools/extract-october.ts
const isMain = process.argv[1]?.endsWith('extract-october.ts');
if (isMain) {
  const defaultHtml = path.resolve(
    process.cwd(),
    'packages/accounting/fixtures/Itejahat_Delivery_Performance_Intelligence_5a47176f.html',
  );
  const inputPath = process.argv[2] ? path.resolve(process.argv[2]) : defaultHtml;
  const bundle = extractOctoberFromHtml(inputPath);
  console.log(JSON.stringify(bundle, null, 2));
}
