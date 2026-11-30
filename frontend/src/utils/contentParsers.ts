export function getInitials(title: string): string {
  const clean = title.replace(/^(Dr\.|Prof\.|Mr\.|Ms\.|Mrs\.)\s+/i, '').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'CS';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

function parseKeyValueBody(body: string) {
  const fields: Record<string, string> = {};
  const extraLines: string[] = [];

  for (const rawLine of body.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(/^([A-Za-z &]+):\s*(.+)$/);
    if (match) {
      fields[match[1].toLowerCase()] = match[2].trim();
    } else {
      extraLines.push(line);
    }
  }
  return { fields, extraLines };
}

export function parseFacultyDetails(body: string) {
  const { fields, extraLines } = parseKeyValueBody(body);
  return {
    designation: fields['designation'] || '',
    qualification: fields['higher education'] || fields['qualification'] || '',
    experience: fields['experience'] || '',
    specialization: fields['specialization']
      ? fields['specialization'].split(',').map((s) => s.trim()).filter(Boolean)
      : [],
    publications: fields['publications'] || '',
    email: fields['email'] || '',
    phone: fields['phone'] || '',
    office: fields['office'] || '',
    photo: fields['photo'] || '',
    bio: fields['bio'] || extraLines.join(' '),
  };
}

export function parseAcademicDetails(body: string) {
  const { fields, extraLines } = parseKeyValueBody(body);
  return {
    type: fields['type'] || '',
    semester: fields['semester'] || '',
    updated: fields['updated'] || fields['date'] || '',
    image: fields['image'] || fields['img'] || '',
    pdf: fields['pdf'] || '',
    pdfLabel: fields['pdf label'] || '',
    summary: fields['summary'] || extraLines.join('\n'),
  };
}

export function parseAboutVisionMission(body: string) {
  const visionMatch = body.match(/Vision:\s*([^\n]+)/i);
  const missionMatch = body.match(/Mission:\s*([^\n]+)/i);
  return {
    vision: visionMatch ? visionMatch[1].trim() : '',
    mission: missionMatch ? missionMatch[1].trim() : '',
  };
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
