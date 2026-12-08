const mongoose = require('mongoose');

// A mock exam whose grades a teacher enters by hand, used to generate
// per-student report PDFs and a class summary.
const sectionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    maxMarks: { type: Number, required: true, min: 0.5, max: 10000 },
  },
  { _id: false }
);

const resultSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    studentName: { type: String, default: '', trim: true },
    // One entry per section, same order as `sections`; null = not entered.
    scores: [{ type: Number, default: null }],
    absent: { type: Boolean, default: false },
    comment: { type: String, default: '', maxlength: 3000 },
  },
  { _id: false }
);

const mockExamSchema = new mongoose.Schema(
  {
    classroomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Classroom', required: true, index: true },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    subject: { type: String, default: '', trim: true, maxlength: 100 },
    examDate: { type: Date, default: null },
    passPercent: { type: Number, default: 50, min: 0, max: 100 },
    sections: { type: [sectionSchema], default: [] },
    results: { type: [resultSchema], default: [] },
    generalNote: { type: String, default: '', maxlength: 3000 },
  },
  { timestamps: true, collection: 'mockexams' }
);

module.exports = mongoose.model('MockExam', mockExamSchema);
