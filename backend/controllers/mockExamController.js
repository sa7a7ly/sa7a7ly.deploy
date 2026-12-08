const mongoose = require('mongoose');
const MockExam = require('../models/MockExam');
const Classroom = require('../models/Classroom');

function canManageClassroom(classroom, user) {
  const id = user?.userId?.toString();
  if (!id || !classroom) return false;
  if (user.role === 'ADMIN') return true;
  if (user.role === 'TEACHER') return classroom.teacherId?.toString() === id;
  if (user.role === 'ASSISTANT') {
    return (classroom.assistantIds || []).some((a) => a.toString() === id);
  }
  return false;
}

const toNumberOrNull = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

// Validates and normalizes the editable fields of a mock exam.
function sanitizeBody(body, classroom) {
  const errors = [];
  const title = String(body.title || '').trim();
  if (!title) errors.push('Title is required');

  const rawSections = Array.isArray(body.sections) ? body.sections : [];
  const sections = rawSections
    .map((s) => ({ name: String(s?.name || '').trim(), maxMarks: Number(s?.maxMarks) }))
    .filter((s) => s.name || Number.isFinite(s.maxMarks));
  if (!sections.length) errors.push('Add at least one section');
  if (sections.length > 30) errors.push('Too many sections');
  sections.forEach((s, i) => {
    if (!s.name) errors.push(`Section ${i + 1} needs a name`);
    if (!Number.isFinite(s.maxMarks) || s.maxMarks <= 0) {
      errors.push(`Section ${i + 1} needs full marks above 0`);
    }
  });

  const roster = new Set((classroom.studentIds || []).map((id) => id.toString()));
  const seen = new Set();
  const results = [];
  (Array.isArray(body.results) ? body.results : []).forEach((r) => {
    const sid = String(r?.studentId || '');
    if (!mongoose.isValidObjectId(sid) || seen.has(sid)) return;
    // Keep students who have left the roster only if they already had results.
    if (!roster.has(sid) && !r?.keep) return;
    seen.add(sid);
    const scores = sections.map((s, i) => {
      const v = toNumberOrNull(Array.isArray(r.scores) ? r.scores[i] : null);
      if (v === null) return null;
      if (v < 0 || v > s.maxMarks) {
        errors.push(`${r.studentName || 'A student'}: ${s.name} must be between 0 and ${s.maxMarks}`);
      }
      return v;
    });
    results.push({
      studentId: sid,
      studentName: String(r.studentName || '').trim().slice(0, 120),
      scores,
      absent: Boolean(r.absent),
      comment: String(r.comment || '').slice(0, 3000),
    });
  });

  const examDate = body.examDate ? new Date(body.examDate) : null;
  const passPercent = toNumberOrNull(body.passPercent);

  return {
    errors,
    data: {
      title: title.slice(0, 150),
      subject: String(body.subject || '').trim().slice(0, 100),
      examDate: examDate && !Number.isNaN(examDate.getTime()) ? examDate : null,
      passPercent: passPercent === null ? 50 : Math.min(100, Math.max(0, passPercent)),
      sections,
      results,
      generalNote: String(body.generalNote || '').slice(0, 3000),
    },
  };
}

async function loadClassroomFor(req, res, classroomId) {
  if (!mongoose.isValidObjectId(classroomId)) {
    res.status(400).json({ message: 'Invalid classroom' });
    return null;
  }
  const classroom = await Classroom.findById(classroomId).select('teacherId assistantIds studentIds name');
  if (!classroom) {
    res.status(404).json({ message: 'Classroom not found' });
    return null;
  }
  if (!canManageClassroom(classroom, req.user)) {
    res.status(403).json({ message: 'Forbidden' });
    return null;
  }
  return classroom;
}

async function loadExamFor(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(400).json({ message: 'Invalid id' });
    return {};
  }
  const exam = await MockExam.findById(req.params.id);
  if (!exam) {
    res.status(404).json({ message: 'Mock exam not found' });
    return {};
  }
  const classroom = await loadClassroomFor(req, res, exam.classroomId);
  if (!classroom) return {};
  return { exam, classroom };
}

// GET /api/mock-exams?classroomId=
exports.listMockExams = async (req, res) => {
  try {
    const classroom = await loadClassroomFor(req, res, req.query.classroomId);
    if (!classroom) return;
    const exams = await MockExam.find({ classroomId: classroom._id })
      .select('title subject examDate sections results.absent results.scores createdAt updatedAt')
      .sort({ examDate: -1, createdAt: -1 })
      .lean();
    res.json(
      exams.map((e) => ({
        _id: e._id,
        title: e.title,
        subject: e.subject,
        examDate: e.examDate,
        sectionCount: (e.sections || []).length,
        totalMarks: (e.sections || []).reduce((sum, s) => sum + (s.maxMarks || 0), 0),
        gradedCount: (e.results || []).filter(
          (r) => !r.absent && (r.scores || []).some((v) => v !== null && v !== undefined)
        ).length,
        updatedAt: e.updatedAt,
      }))
    );
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// GET /api/mock-exams/:id
exports.getMockExam = async (req, res) => {
  try {
    const { exam } = await loadExamFor(req, res);
    if (!exam) return;
    res.json(exam);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// POST /api/mock-exams
exports.createMockExam = async (req, res) => {
  try {
    const classroom = await loadClassroomFor(req, res, req.body.classroomId);
    if (!classroom) return;
    const { errors, data } = sanitizeBody(req.body, classroom);
    if (errors.length) return res.status(400).json({ message: errors[0], errors });
    const exam = await MockExam.create({
      ...data,
      classroomId: classroom._id,
      teacherId: classroom.teacherId,
      createdBy: req.user.userId,
    });
    res.status(201).json(exam);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

// PUT /api/mock-exams/:id
exports.updateMockExam = async (req, res) => {
  try {
    const { exam, classroom } = await loadExamFor(req, res);
    if (!exam) return;
    const kept = new Set(exam.results.map((r) => r.studentId.toString()));
    const body = {
      ...req.body,
      results: (Array.isArray(req.body.results) ? req.body.results : []).map((r) => ({
        ...r,
        keep: kept.has(String(r?.studentId || '')),
      })),
    };
    const { errors, data } = sanitizeBody(body, classroom);
    if (errors.length) return res.status(400).json({ message: errors[0], errors });
    Object.assign(exam, data);
    await exam.save();
    res.json(exam);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

// DELETE /api/mock-exams/:id
exports.deleteMockExam = async (req, res) => {
  try {
    const { exam } = await loadExamFor(req, res);
    if (!exam) return;
    await exam.deleteOne();
    res.json({ message: 'Deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
