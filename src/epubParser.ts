import JSZip from 'jszip';

export interface ParsedEpub {
  title: string;
  author: string;
  chapters: { title: string; text: string }[];
}

function stripHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
}

export async function parseEpubBuffer(
  buffer: ArrayBuffer,
  fallbackFileName: string
): Promise<ParsedEpub> {
  const zip = await JSZip.loadAsync(buffer);

  let title = fallbackFileName.replace(/\.epub$/i, '');
  let author = 'Autor desconocido';

  // Intentar leer metadata desde cualquier archivo .opf
  const opfPath = Object.keys(zip.files).find((p) => p.toLowerCase().endsWith('.opf'));
  if (opfPath) {
    const opfXml = await zip.files[opfPath].async('string');
    const xmlDoc = new DOMParser().parseFromString(opfXml, 'application/xml');
    const titleEl = xmlDoc.querySelector('title') || xmlDoc.getElementsByTagName('dc:title')[0];
    const creatorEl =
      xmlDoc.querySelector('creator') || xmlDoc.getElementsByTagName('dc:creator')[0];

    if (titleEl?.textContent?.trim()) title = titleEl.textContent.trim();
    if (creatorEl?.textContent?.trim()) author = creatorEl.textContent.trim();
  }

  // Extraer HTML/XHTML principales para lectura rápida (sin bloquear selección/copiado)
  const htmlPaths = Object.keys(zip.files)
    .filter((p) => /\.(xhtml|html|htm)$/i.test(p) && !zip.files[p].dir)
    .sort();

  const chapters: { title: string; text: string }[] = [];
  for (const path of htmlPaths) {
    const raw = await zip.files[path].async('string');
    const clean = stripHtml(raw);
    if (clean.length > 80) {
      chapters.push({
        title: `Sección ${chapters.length + 1}`,
        text: clean,
      });
    }
  }

  if (chapters.length === 0) {
    chapters.push({
      title: 'Contenido',
      text: 'No se pudo extraer texto legible de este EPUB en el visor básico.',
    });
  }

  return { title, author, chapters };
}