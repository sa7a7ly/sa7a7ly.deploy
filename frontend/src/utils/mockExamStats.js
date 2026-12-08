// Score maths shared by the Generate reports page and the report PDFs.

export const GRADE_BANDS = [
  { key: 'excellent', min: 85, color: '#047857' },
  { key: 'veryGood', min: 75, color: '#0e7490' },
  { key: 'good', min: 65, color: '#1d4ed8' },
  { key: 'pass', min: 0, color: '#b45309' },
  { key: 'needsWork', min: -1, color: '#b91c1c' },
];

export const round1 = (n) => Math.round(n * 10) / 10;

export const formatNumber = (n) => {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
  const r = round1(Number(n));
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
};

const isEntered = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

export const bandFor = (pct, passPercent = 50) => {
  if (pct === null || pct === undefined) return null;
  if (pct < passPercent) return GRADE_BANDS[4];
  return GRADE_BANDS.find((b) => b.min >= 0 && pct >= b.min) || GRADE_BANDS[3];
};

// Returns per-student rows (with total, percent, rank, band) and class-level figures.
export const computeExamStats = (exam) => {
  const sections = exam?.sections || [];
  const passPercent = Number.isFinite(Number(exam?.passPercent)) ? Number(exam.passPercent) : 50;
  const totalMarks = sections.reduce((sum, s) => sum + (Number(s.maxMarks) || 0), 0);

  const rows = (exam?.results || []).map((r) => {
    const scores = sections.map((_, i) => (isEntered(r.scores?.[i]) ? Number(r.scores[i]) : null));
    const graded = !r.absent && scores.some((v) => v !== null);
    const total = graded ? scores.reduce((sum, v) => sum + (v || 0), 0) : null;
    const percent = graded && totalMarks > 0 ? (total / totalMarks) * 100 : null;
    return {
      ...r,
      scores,
      graded,
      total,
      percent,
      band: graded ? bandFor(percent, passPercent) : null,
      passed: graded ? percent >= passPercent : null,
      rank: null,
    };
  });

  const graded = rows.filter((r) => r.graded);
  const sorted = [...graded].sort((a, b) => b.percent - a.percent);
  sorted.forEach((row, i) => {
    const prev = sorted[i - 1];
    row.rank = prev && round1(prev.percent) === round1(row.percent) ? prev.rank : i + 1;
  });

  const percents = graded.map((r) => r.percent);
  const average = percents.length ? percents.reduce((a, b) => a + b, 0) / percents.length : null;

  const sectionStats = sections.map((s, i) => {
    const values = graded.map((r) => r.scores[i]).filter((v) => v !== null);
    const avg = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
    return {
      name: s.name,
      maxMarks: Number(s.maxMarks) || 0,
      average: avg,
      averagePercent: avg !== null && s.maxMarks ? (avg / s.maxMarks) * 100 : null,
      highest: values.length ? Math.max(...values) : null,
      lowest: values.length ? Math.min(...values) : null,
    };
  });

  const distribution = GRADE_BANDS.map((band) => ({
    ...band,
    count: graded.filter((r) => r.band?.key === band.key).length,
  }));

  return {
    rows,
    ranked: sorted,
    totalMarks,
    passPercent,
    summary: {
      students: rows.length,
      graded: graded.length,
      absent: rows.filter((r) => r.absent).length,
      average,
      highest: percents.length ? Math.max(...percents) : null,
      lowest: percents.length ? Math.min(...percents) : null,
      passRate: graded.length ? (graded.filter((r) => r.passed).length / graded.length) * 100 : null,
    },
    sectionStats,
    distribution,
  };
};
