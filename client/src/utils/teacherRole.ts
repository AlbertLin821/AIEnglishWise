export function getTeacherRole(): 'admin' | 'teacher' | 'viewer' | string {
  try {
    const raw = localStorage.getItem('teacher');
    if (!raw) return 'teacher';
    const t = JSON.parse(raw) as { role?: string };
    return t.role || 'teacher';
  } catch {
    return 'teacher';
  }
}

export function getTeacherEmail(): string {
  try {
    const raw = localStorage.getItem('teacher');
    if (!raw) return '';
    const t = JSON.parse(raw) as { email?: string };
    return String(t.email || '').trim().toLowerCase();
  } catch {
    return '';
  }
}

export function canViewAiQueue(): boolean {
  return getTeacherEmail() === 'albertlin94821@gmail.com';
}
