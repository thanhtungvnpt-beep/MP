import * as XLSX from 'xlsx';
import type { ContractType, Position, Team } from '../types/workforce';

export function exportRowsToExcel(
  filename: string,
  sheetName: string,
  rows: Array<Record<string, string | number | null | undefined>>
): void {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function downloadDeclarationTemplate(
  vendorName: string,
  weekCode: string,
  positions: Position[],
  teams: Team[]
): void {
  const activePositions = positions.filter((p) => p.status === 'active');
  const activeTeams = teams.filter((t) => t.status === 'active');

  const sampleRows = activePositions.slice(0, 4).map((pos, idx) => ({
    'Mã Chức danh': pos.code,
    'Chức danh': pos.name,
    'Mã Nhóm': activeTeams[idx % activeTeams.length]?.code || 'PROD',
    'Nhóm / Team': activeTeams[idx % activeTeams.length]?.name || 'Sản xuất (Production)',
    'Loại hợp đồng': idx === 3 ? 'Thời vụ' : 'Chính thức',
    'Số lượng': idx === 0 ? 120 : 25,
    'Ghi chú': 'Khai báo mẫu',
  }));

  const workbook = XLSX.utils.book_new();
  const wsMain = XLSX.utils.json_to_sheet(sampleRows);
  XLSX.utils.book_append_sheet(workbook, wsMain, 'KhaiBaoNhanLuc');

  const refRows = [
    ...activePositions.map((p) => ({ Loại: 'Chức danh', Mã: p.code, Tên: p.name })),
    ...activeTeams.map((t) => ({ Loại: 'Nhóm/Team', Mã: t.code, Tên: t.name })),
    { Loại: 'Loại hợp đồng', Mã: 'official', Tên: 'Chính thức' },
    { Loại: 'Loại hợp đồng', Mã: 'seasonal', Tên: 'Thời vụ' },
  ];
  const wsRef = XLSX.utils.json_to_sheet(refRows);
  XLSX.utils.book_append_sheet(workbook, wsRef, 'DanhMucHopLe');

  XLSX.writeFile(workbook, `Mau_KhaiBao_${vendorName.replace(/\s+/g, '_')}_${weekCode}.xlsx`);
}

export interface ParsedDeclarationRow {
  positionId: string;
  teamId: string;
  contractType: ContractType;
  quantity: number;
  note: string;
}

export async function parseDeclarationExcel(
  file: File,
  positions: Position[],
  teams: Team[]
): Promise<{ rows: ParsedDeclarationRow[]; warnings: string[] }> {
  const buf = await file.arrayBuffer();
  const workbook = XLSX.read(buf, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const activePositions = positions.filter((p) => p.status === 'active');
  const activeTeams = teams.filter((t) => t.status === 'active');

  const rows: ParsedDeclarationRow[] = [];
  const warnings: string[] = [];

  rawRows.forEach((raw, index) => {
    const posInput = String(raw['Mã Chức danh'] || raw['Chức danh'] || raw['position'] || '').trim().toLowerCase();
    const teamInput = String(raw['Mã Nhóm'] || raw['Nhóm / Team'] || raw['team'] || '').trim().toLowerCase();
    const contractInput = String(raw['Loại hợp đồng'] || raw['contractType'] || 'Chính thức')
      .trim()
      .toLowerCase();
    const contractType: ContractType =
      contractInput.includes('thời vụ') || contractInput.includes('thoi vu') || contractInput === 'seasonal'
        ? 'seasonal'
        : 'official';
    const qty = Math.round(Number(raw['Số lượng'] ?? raw['quantity'] ?? 0));
    const note = String(raw['Ghi chú'] ?? raw['note'] ?? '').trim();

    if (!posInput && !teamInput) return;

    const matchedPos = activePositions.find(
      (p) => p.code.toLowerCase() === posInput || p.name.toLowerCase() === posInput
    );
    const matchedTeam = activeTeams.find(
      (t) => t.code.toLowerCase() === teamInput || t.name.toLowerCase() === teamInput
    );

    if (!matchedPos) {
      warnings.push(`Dòng ${index + 2}: Không tìm thấy chức danh "${posInput}" trong danh mục Admin.`);
      return;
    }
    if (!matchedTeam) {
      warnings.push(`Dòng ${index + 2}: Không tìm thấy nhóm "${teamInput}" trong danh mục Admin.`);
      return;
    }
    if (!Number.isFinite(qty) || qty < 0) {
      warnings.push(`Dòng ${index + 2}: Số lượng không hợp lệ.`);
      return;
    }

    rows.push({
      positionId: matchedPos.id,
      teamId: matchedTeam.id,
      contractType,
      quantity: qty,
      note,
    });
  });

  return { rows, warnings };
}

export function exportHtmlReportAsPdf(title: string, subtitle: string, htmlBody: string): void {
  const reportHtml = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${title}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #0f172a; padding: 32px; line-height: 1.5; }
    h1 { margin: 0 0 4px; font-size: 20px; color: #0c4a6e; }
    p.sub { margin: 0 0 20px; font-size: 13px; color: #475569; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
    th { background: #f1f5f9; font-weight: 700; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
    .meta { margin-top: 24px; font-size: 11px; color: #64748b; }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <p class="sub">${subtitle}</p>
  ${htmlBody}
  <p class="meta">Xuất từ OOS / ETMS PRO — ${new Date().toLocaleString('vi-VN')}</p>
</body>
</html>`;

  const blob = new Blob([reportHtml], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
