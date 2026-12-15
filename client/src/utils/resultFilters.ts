type Filters = {
  classIds: number[];
  examIds: number[];
  date: string;
  historyScope: 'current' | 'all';
  attemptNumber: string;
};

function readIds(params: URLSearchParams, name: 'examId' | 'classId') {
  // Older links contain both forms. The multiselect determined the displayed rows.
  const key = params.has(name + 's') ? name + 's' : name;
  const ids = params.getAll(key).flatMap(value => value.split(','))
    .filter(value => /^\d+$/.test(value)).map(Number)
    .filter(id => Number.isSafeInteger(id) && id > 0 && id <= 2147483647);
  return [...new Set(ids)];
}

export function resultFilterParams(filters: Filters) {
  const params = new URLSearchParams();
  for (const [name, ids] of [['classId', filters.classIds], ['examId', filters.examIds]] as const) {
    if (ids.length) params.set(ids.length === 1 ? name : name + 's', ids.join(','));
  }
  if (filters.historyScope === 'all') params.set('history', 'all');
  if (filters.attemptNumber) params.set('attemptNo', filters.attemptNumber);
  if (filters.date) params.set('date', filters.date);
  return params;
}

export function readResultFilters(
  params: URLSearchParams,
  state: { owner?: string; search?: string; row?: string } | null,
  storage: Pick<Storage, 'getItem'>,
) {
  let owner: string | null = null;
  let source = params;
  try {
    const teacher = JSON.parse(storage.getItem('teacher') || 'null');
    if (Number.isSafeInteger(teacher?.id) && teacher.id > 0) {
      owner = 'teacher-results-filter:' + teacher.id;
      if (!params.size && state?.owner !== owner) source = new URLSearchParams(storage.getItem(owner) ?? '');
    }
  } catch {
    // Browser storage can be unavailable. A shared link still defines its own filters.
  }
  const date = source.get('date') ?? '';
  const attempt = params.get('attemptNo') ?? '';
  const filters: Filters = {
    classIds: readIds(source, 'classId'),
    examIds: readIds(source, 'examId'),
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
    historyScope: params.get('history') === 'all' ? 'all' : 'current',
    attemptNumber: /^[1-9]\d{0,3}$/.test(attempt) && Number(attempt) <= 1000 ? attempt : '',
  };
  const restored = owner && state?.owner === owner ? state : null;
  return {
    filters,
    owner,
    search: params.get('student') ?? (typeof restored?.search === 'string' ? restored.search : ''),
    row: params.get('row') ?? (typeof restored?.row === 'string' ? restored.row : null),
  };
}
