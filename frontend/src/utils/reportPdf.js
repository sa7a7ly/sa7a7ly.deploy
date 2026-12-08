// Mock exam report PDFs (per-student reports and class summary), built on the
// shared Sa7a7ly PDF helper so they match the feedback PDF.
import logoSrc from '../images/image.png';
import { createReport, safeFileName, PDF_COLORS } from './pdfReport';
import { computeExamStats, formatNumber } from './mockExamStats';

const BAND_RGB = {
  excellent: [4, 120, 87],
  veryGood: [14, 116, 144],
  good: [29, 78, 216],
  pass: [180, 83, 9],
  needsWork: [185, 28, 28],
};

const STRINGS = {
  en: {
    studentReport: 'Mock Exam Report',
    classSummary: 'Class Summary Report',
    issued: 'Issued',
    student: 'Student',
    classroom: 'Classroom',
    exam: 'Exam',
    subject: 'Subject',
    date: 'Exam date',
    teacher: 'Teacher',
    totalScore: 'Total score',
    percentage: 'Percentage',
    grade: 'Grade',
    classRank: 'Class rank',
    rankOf: '{rank} of {n}',
    classAverage: 'Class average',
    passed: 'Passed',
    notPassed: 'Below the pass mark',
    passMark: 'pass mark {n}%',
    breakdown: 'Score breakdown',
    section: 'Section',
    score: 'Score',
    fullMarks: 'Full marks',
    percent: '%',
    classAvgPct: 'Class avg %',
    teacherComment: "Teacher's comments",
    noComment: 'No comments were added.',
    note: 'Note to all students',
    absentTitle: 'Absent',
    absentBody: 'This student did not sit the exam, so no score was recorded.',
    notGraded: 'No grades have been entered for this student yet.',
    signature: 'Teacher signature',
    parentSignature: 'Parent signature',
    footer: 'Sa7a7ly · Mock exam report',
    footerSummary: 'Sa7a7ly · Class summary',
    students: 'Students',
    sat: 'Sat the exam',
    absent: 'Absent',
    average: 'Average',
    highest: 'Highest',
    lowest: 'Lowest',
    passRate: 'Pass rate',
    overview: 'Overview',
    distribution: 'Grade distribution',
    range: 'Range',
    count: 'Students',
    share: 'Share',
    sectionAverages: 'Section averages',
    avg: 'Average',
    results: 'Results',
    rank: '#',
    total: 'Total',
    bands: {
      excellent: 'Excellent',
      veryGood: 'Very good',
      good: 'Good',
      pass: 'Pass',
      needsWork: 'Needs improvement',
    },
    ranges: {
      excellent: '85 – 100%',
      veryGood: '75 – 84%',
      good: '65 – 74%',
      pass: '{pass} – 64%',
      needsWork: 'Below {pass}%',
    },
  },
  ar: {
    studentReport: 'تقرير الامتحان التجريبي',
    classSummary: 'التقرير المجمّع للفصل',
    issued: 'تاريخ الإصدار',
    student: 'الطالب',
    classroom: 'الفصل',
    exam: 'الامتحان',
    subject: 'المادة',
    date: 'تاريخ الامتحان',
    teacher: 'المدرّس',
    totalScore: 'الدرجة الكلية',
    percentage: 'النسبة المئوية',
    grade: 'التقدير',
    classRank: 'الترتيب في الفصل',
    rankOf: '{rank} من {n}',
    classAverage: 'متوسط الفصل',
    passed: 'ناجح',
    notPassed: 'أقل من درجة النجاح',
    passMark: 'درجة النجاح {n}%',
    breakdown: 'تفاصيل الدرجات',
    section: 'الجزء',
    score: 'الدرجة',
    fullMarks: 'الدرجة النهائية',
    percent: '%',
    classAvgPct: 'متوسط الفصل %',
    teacherComment: 'ملاحظات المدرّس',
    noComment: 'لا توجد ملاحظات.',
    note: 'ملاحظة لكل الطلاب',
    absentTitle: 'غائب',
    absentBody: 'الطالب لم يحضر الامتحان، لذلك لم تُسجَّل له درجة.',
    notGraded: 'لم يتم إدخال درجات لهذا الطالب بعد.',
    signature: 'توقيع المدرّس',
    parentSignature: 'توقيع ولي الأمر',
    footer: 'صحّحلي · تقرير الامتحان التجريبي',
    footerSummary: 'صحّحلي · التقرير المجمّع للفصل',
    students: 'الطلاب',
    sat: 'حضروا الامتحان',
    absent: 'غائب',
    average: 'المتوسط',
    highest: 'أعلى نسبة',
    lowest: 'أقل نسبة',
    passRate: 'نسبة النجاح',
    overview: 'نظرة عامة',
    distribution: 'توزيع التقديرات',
    range: 'النطاق',
    count: 'عدد الطلاب',
    share: 'النسبة',
    sectionAverages: 'متوسط كل جزء',
    avg: 'المتوسط',
    results: 'النتائج',
    rank: '#',
    total: 'المجموع',
    bands: {
      excellent: 'ممتاز',
      veryGood: 'جيد جدًا',
      good: 'جيد',
      pass: 'مقبول',
      needsWork: 'يحتاج إلى تحسين',
    },
    ranges: {
      excellent: '85 – 100%',
      veryGood: '75 – 84%',
      good: '65 – 74%',
      pass: '{pass} – 64%',
      needsWork: 'أقل من {pass}%',
    },
  },
};

const fill = (template, vars) =>
  String(template).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : ''));

const pct = (n) => (n === null || n === undefined ? '—' : `${formatNumber(n)}%`);

const formatDate = (value, lang) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
};

const toneForPercent = (p) =>
  p === null || p === undefined ? PDF_COLORS.muted : p >= 75 ? PDF_COLORS.brand : p >= 50 ? PDF_COLORS.amber : PDF_COLORS.red;

const drawSignatures = (r, s) => {
  const { doc } = r;
  r.ensureSpace(26);
  r.y = Math.max(r.y + 14, r.y);
  const M = r.margin;
  const CW = r.contentWidth;
  const lineW = 62;
  const y = r.y + 10;
  doc.setDrawColor(...PDF_COLORS.muted);
  doc.setLineWidth(0.3);
  doc.line(M, y, M + lineW, y);
  doc.line(M + CW - lineW, y, M + CW, y);
  doc.setLineWidth(0.2);
  const first = r.rtl ? s.parentSignature : s.signature;
  const second = r.rtl ? s.signature : s.parentSignature;
  const save = r.y;
  r.y = y + 1.5;
  r.text(first, { x: M, width: lineW, size: 8, color: PDF_COLORS.muted, align: 'center' });
  r.y = y + 1.5;
  r.text(second, { x: M + CW - lineW, width: lineW, size: 8, color: PDF_COLORS.muted, align: 'center' });
  r.y = Math.max(save, y + 8);
};

const drawStudent = (r, s, { exam, classroomName, teacherName, stats, row, lang }) => {
  r.infoGrid(
    [
      { label: s.student, value: row.studentName },
      { label: s.classroom, value: classroomName },
      { label: s.teacher, value: teacherName },
      { label: s.exam, value: exam.title },
      { label: s.subject, value: exam.subject },
      { label: s.date, value: formatDate(exam.examDate, lang) },
    ],
    { columns: 3 }
  );

  if (row.absent || !row.graded) {
    r.sectionTitle(row.absent ? s.absentTitle : s.totalScore);
    r.callout(row.absent ? s.absentBody : s.notGraded, { tone: PDF_COLORS.amber, soft: PDF_COLORS.amberSoft });
  } else {
    r.scoreCard({
      label: s.totalScore,
      score: formatNumber(row.total),
      total: formatNumber(stats.totalMarks),
      note: `${row.passed ? s.passed : s.notPassed} (${fill(s.passMark, { n: formatNumber(stats.passPercent) })})`,
    });
    r.infoGrid(
      [
        { label: s.percentage, value: pct(row.percent) },
        { label: s.grade, value: s.bands[row.band.key] },
        { label: s.classRank, value: fill(s.rankOf, { rank: row.rank, n: stats.summary.graded }) },
        { label: s.classAverage, value: pct(stats.summary.average) },
      ],
      { columns: 4 }
    );

    r.sectionTitle(s.breakdown);
    const rows = exam.sections.map((section, i) => {
      const v = row.scores[i];
      const sp = v !== null && section.maxMarks ? (v / section.maxMarks) * 100 : null;
      return [
        section.name,
        v === null ? '—' : formatNumber(v),
        formatNumber(section.maxMarks),
        pct(sp),
        pct(stats.sectionStats[i]?.averagePercent),
      ];
    });
    r.table({
      columns: [
        { header: s.section, width: 0.4, bold: true },
        { header: s.score, width: 0.14, align: 'center', bold: true },
        { header: s.fullMarks, width: 0.16, align: 'center' },
        { header: s.percent, width: 0.13, align: 'center', bold: true },
        { header: s.classAvgPct, width: 0.17, align: 'center', color: PDF_COLORS.muted },
      ],
      rows,
      toneColumn: 3,
      rowTone: (cells) => toneForPercent(parseFloat(cells[3])),
    });
  }

  r.sectionTitle(s.teacherComment);
  const comment = String(row.comment || '').trim();
  r.callout(comment || s.noComment);

  if (String(exam.generalNote || '').trim()) {
    r.sectionTitle(s.note);
    r.callout(exam.generalNote.trim(), { tone: PDF_COLORS.muted, soft: PDF_COLORS.zebra });
  }

  drawSignatures(r, s);
};

/**
 * One PDF with a report for each requested student (all when studentIds is empty).
 * Every student starts on a new page with the full header.
 */
export const downloadStudentReports = async ({ exam, classroomName, teacherName, lang = 'en', studentIds = null }) => {
  const s = STRINGS[lang] || STRINGS.en;
  const rtl = lang === 'ar';
  const stats = computeExamStats(exam);
  const wanted = studentIds?.length ? new Set(studentIds.map(String)) : null;
  const rows = stats.rows
    .filter((row) => !wanted || wanted.has(String(row.studentId)))
    .sort((a, b) => String(a.studentName).localeCompare(String(b.studentName)));
  if (!rows.length) return 0;

  const subtitleFor = (row) => [row.studentName, exam.title].filter(Boolean).join(' · ');
  const r = await createReport({
    rtl,
    logoSrc,
    title: s.studentReport,
    subtitle: subtitleFor(rows[0]),
    footerText: s.footer,
    generatedLabel: s.issued,
  });

  rows.forEach((row, i) => {
    if (i > 0) r.startReport({ subtitle: subtitleFor(row) });
    drawStudent(r, s, { exam, classroomName, teacherName, stats, row, lang });
  });

  const base = rows.length === 1 ? `${rows[0].studentName} ${exam.title}` : `${exam.title} reports`;
  r.save(`${safeFileName(base, 'mock-exam-report')}.pdf`);
  return rows.length;
};

export const downloadClassSummary = async ({ exam, classroomName, teacherName, lang = 'en' }) => {
  const s = STRINGS[lang] || STRINGS.en;
  const rtl = lang === 'ar';
  const stats = computeExamStats(exam);
  const sum = stats.summary;
  const passLabel = formatNumber(stats.passPercent);

  const r = await createReport({
    rtl,
    logoSrc,
    title: s.classSummary,
    subtitle: [classroomName, exam.title].filter(Boolean).join(' · '),
    footerText: s.footerSummary,
    generatedLabel: s.issued,
  });

  r.infoGrid(
    [
      { label: s.classroom, value: classroomName },
      { label: s.teacher, value: teacherName },
      { label: s.date, value: formatDate(exam.examDate, lang) },
      { label: s.exam, value: exam.title },
      { label: s.subject, value: exam.subject },
      { label: s.fullMarks, value: `${formatNumber(stats.totalMarks)} (${fill(s.passMark, { n: passLabel })})` },
    ],
    { columns: 3 }
  );

  r.sectionTitle(s.overview);
  r.infoGrid(
    [
      { label: s.students, value: String(sum.students) },
      { label: s.sat, value: String(sum.graded) },
      { label: s.absent, value: String(sum.absent) },
      { label: s.average, value: pct(sum.average) },
      { label: s.highest, value: pct(sum.highest) },
      { label: s.lowest, value: pct(sum.lowest) },
      { label: s.passRate, value: pct(sum.passRate) },
      { label: s.fullMarks, value: formatNumber(stats.totalMarks) },
    ],
    { columns: 4 }
  );

  r.sectionTitle(s.distribution);
  r.table({
    columns: [
      { header: s.grade, width: 0.34, bold: true },
      { header: s.range, width: 0.26, align: 'center' },
      { header: s.count, width: 0.2, align: 'center', bold: true },
      { header: s.share, width: 0.2, align: 'center' },
    ],
    rows: stats.distribution.map((d) => [
      s.bands[d.key],
      fill(s.ranges[d.key], { pass: passLabel }),
      String(d.count),
      sum.graded ? pct((d.count / sum.graded) * 100) : '—',
    ]),
    toneColumn: 0,
    rowTone: (_, i) => BAND_RGB[stats.distribution[i].key],
  });

  r.sectionTitle(s.sectionAverages);
  r.table({
    columns: [
      { header: s.section, width: 0.34, bold: true },
      { header: s.fullMarks, width: 0.14, align: 'center' },
      { header: s.avg, width: 0.14, align: 'center', bold: true },
      { header: s.percent, width: 0.12, align: 'center', bold: true },
      { header: s.highest, width: 0.13, align: 'center' },
      { header: s.lowest, width: 0.13, align: 'center' },
    ],
    rows: stats.sectionStats.map((sec) => [
      sec.name,
      formatNumber(sec.maxMarks),
      formatNumber(sec.average),
      pct(sec.averagePercent),
      formatNumber(sec.highest),
      formatNumber(sec.lowest),
    ]),
    toneColumn: 3,
    rowTone: (_, i) => toneForPercent(stats.sectionStats[i].averagePercent),
  });

  // Ranked results; per-section columns only when they fit.
  const sections = exam.sections;
  const showSections = sections.length <= 5;
  const sectionShare = showSections ? 0.1 : 0;
  const nameW = 1 - 0.06 - 0.13 - 0.1 - 0.17 - sectionShare * (showSections ? sections.length : 0);
  const columns = [
    { header: s.rank, width: 0.06, align: 'center', bold: true },
    { header: s.student, width: nameW, bold: true },
    ...(showSections ? sections.map((sec) => ({ header: sec.name, width: sectionShare, align: 'center' })) : []),
    { header: s.total, width: 0.13, align: 'center' },
    { header: s.percent, width: 0.1, align: 'center', bold: true },
    { header: s.grade, width: 0.17, align: 'center', bold: true },
  ];
  const gradeCol = columns.length - 1;
  const ordered = [
    ...stats.ranked,
    ...stats.rows
      .filter((row) => !row.graded)
      .sort((a, b) => String(a.studentName).localeCompare(String(b.studentName))),
  ];
  r.sectionTitle(s.results);
  r.table({
    columns,
    rows: ordered.map((row) => [
      row.graded ? String(row.rank) : '—',
      row.studentName || '—',
      ...(showSections
        ? sections.map((_, i) => (row.graded && row.scores[i] !== null ? formatNumber(row.scores[i]) : '—'))
        : []),
      row.graded ? `${formatNumber(row.total)} / ${formatNumber(stats.totalMarks)}` : '—',
      row.graded ? pct(row.percent) : '—',
      row.graded ? s.bands[row.band.key] : row.absent ? s.absent : '—',
    ]),
    toneColumn: gradeCol,
    rowTone: (_, i) => {
      const row = ordered[i];
      return row.graded ? BAND_RGB[row.band.key] : PDF_COLORS.muted;
    },
  });

  if (String(exam.generalNote || '').trim()) {
    r.sectionTitle(s.note);
    r.callout(exam.generalNote.trim(), { tone: PDF_COLORS.muted, soft: PDF_COLORS.zebra });
  }

  r.save(`${safeFileName(`${classroomName} ${exam.title} summary`, 'class-summary')}.pdf`);
};
