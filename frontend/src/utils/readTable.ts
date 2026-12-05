// .xlsx va .csv faylni brauzerning o'zida o'qiydi (fayl tashqariga yuborilmaydi).
export interface Table { headers: string[]; rows: string[][] }

const decodeXml = (s: string) =>
  s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[e];
  });

const texts = (xml: string) =>
  decodeXml(Array.from(xml.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g), (m) => m[1]).join(''));

async function unzip(buf: ArrayBuffer): Promise<Map<string, () => Promise<string>>> {
  const v = new DataView(buf);
  let end = buf.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("Fayl .xlsx formatida emas");
  const files = new Map<string, () => Promise<string>>();
  let p = v.getUint32(end + 16, true);
  for (let i = 0; i < v.getUint16(end + 10, true); i++) {
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nameLen));
    files.set(name, async () => {
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const data = new Uint8Array(buf, start, size);
      if (method === 0) return new TextDecoder().decode(data);
      const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(stream).text();
    });
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return files;
}

async function readXlsx(buf: ArrayBuffer): Promise<string[][]> {
  const files = await unzip(buf);
  const sheet = Array.from(files.keys()).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))[0];
  if (!sheet) throw new Error('Faylda varaq topilmadi');
  const sharedXml = await files.get('xl/sharedStrings.xml')?.();
  const shared = Array.from((sharedXml ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g), (m) => texts(m[1]));
  const xml = await files.get(sheet)!();
  return Array.from(xml.matchAll(/<row(?:\s[^>]*?)?(?<!\/)>([\s\S]*?)<\/row>/g), (row) => {
    const cells: string[] = [];
    for (const c of row[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /r="([A-Z]+)\d+"/.exec(c[1])?.[1];
      const col = ref ? [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : cells.length;
      const body = c[2] ?? '';
      const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '';
      const type = /t="(\w+)"/.exec(c[1])?.[1];
      cells[col] = type === 's' ? shared[Number(raw)] ?? '' : type === 'inlineStr' ? texts(body) : decodeXml(raw);
    }
    return Array.from(cells, (x) => (x ?? '').trim());
  });
}

function readCsv(text: string): string[][] {
  const first = text.split('\n')[0];
  const sep = first.includes('\t') ? '\t' : first.split(';').length > first.split(',').length ? ';' : ',';
  const rows: string[][] = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { rows[rows.length - 1].push(cell.trim()); cell = ''; }
    else if (ch === '\n') { rows[rows.length - 1].push(cell.trim()); cell = ''; rows.push([]); }
    else if (ch !== '\r') cell += ch;
  }
  rows[rows.length - 1].push(cell.trim());
  return rows;
}

export function toTable(all: string[][]): Table {
  // Sarlavha qatori topilmasa to'xtaymiz: aks holda ismlar AI'ga sarlavha sifatida ketib qolishi mumkin
  const at = all.findIndex((r) => r.some((c) => /^(f\.?\s*i\.?\s*(o|sh)\.?|familiya.*|ism.*|o.?quvchi(ning)?( f.*| ismi.*)?|фио|ф\.и\.о\.?|фамилия.*|исм.*)$/i.test(c ?? '')));
  if (at < 0) throw new Error("Sarlavha topilmadi. Ismlar ustuniga \"F.I.Sh\" deb sarlavha yozing.");
  const headers = Array.from(all[at], (h, i) => h || `Ustun ${i + 1}`);
  return { headers, rows: all.slice(at + 1).filter((r) => r.some(Boolean)) };
}

export async function readTable(file: File): Promise<Table> {
  if (/\.xlsx$/i.test(file.name)) return toTable(await readXlsx(await file.arrayBuffer()));
  if (/\.csv$/i.test(file.name)) return toTable(readCsv((await file.text()).replace(/^﻿/, '')));
  throw new Error('Faqat .xlsx yoki .csv fayl yuklang');
}
